# Corre el pipeline en este equipo y sube data/ al repositorio; el push dispara la publicación en Pages.
# D99: es el respaldo. Desde el 26-dic-2026 los datos los actualiza GitHub cada hora en el minuto 20
# (.github/workflows/actualizar.yml, con la API de SENAMHI por el relevo de Cloudflare); este equipo corre en el minuto 50
# y solo si data/latest.json tiene más de 45 minutos (pipeline/frescura.py). Aquí se consulta a SENAMHI directo, sin
# relevo. De 30-nov a 26-dic fue la vía principal: SENAMHI no responde desde GitHub Actions (docs/publicar.md, D43).
# Programarlo cada hora en el minuto 50 (una sola vez, en PowerShell):
#   $a = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\60_Observatorio_Rio_Piura\pipeline\actualizar_local.ps1"
#   $t = New-ScheduledTaskTrigger -Once -At (Get-Date -Minute 50 -Second 0) -RepetitionInterval (New-TimeSpan -Hours 1)
#   $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -WakeToRun -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
#   Register-ScheduledTask -TaskName "ObservatorioRioPiura" -Action $a -Trigger $t -Settings $s
# Para quitarlo: Unregister-ScheduledTask -TaskName "ObservatorioRioPiura"
#
# Registro: data\cache\actualizar_local.log, en UTF-8. Al pasar de 1 MB se renombra a actualizar_local.1.log.
# Código de salida: 0 si terminó bien o no había nada que hacer; distinto de 0 si falló git o el pipeline
# (el Programador de tareas lo muestra en «Último resultado»).
# Si git pull choca, el script deshace el rebase y no corre el pipeline: el repositorio nunca queda a medias.
# Si git pull falla sin chocar (al despertar el equipo la red tarda en volver), reintenta hasta 3 veces, con 30 s
# entre un intento y otro, y anota cada intento en el registro.
# Solo hace commit de data/ (sin data/schema.md), aunque haya otros cambios preparados en el repositorio.
#
# Este archivo va sin BOM y Windows PowerShell 5.1 lo lee como cp1252: los textos entre comillas, sin tildes.
# En Windows PowerShell 5.1, la salida de error de Python y de git, redirigida desde PowerShell, se convierte en
# errores de PowerShell. Por eso python y git corren por cmd, con su salida al registro.

$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
if (-not $env:OBSERVATORIO_PUBLIC_URL) {
    $env:OBSERVATORIO_PUBLIC_URL = "https://luiseduardovalverderamos.github.io/observatorio-rio-piura/"
}
# Sin esto, Python escribe el registro en cp1252 al no tener consola.
$env:PYTHONIOENCODING = "utf-8"

$cache = Join-Path $repo "data\cache"
$log = Join-Path $cache "actualizar_local.log"
$utf8 = New-Object System.Text.UTF8Encoding $false
$dataPaths = "data `":(exclude)data/schema.md`""
New-Item -ItemType Directory -Force $cache | Out-Null

function Write-Log([string]$level, [string]$message) {
    $line = "{0} {1} actualizar_local: {2}`n" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss,fff"), $level, $message
    $bytes = $utf8.GetBytes($line)
    $fs = [System.IO.File]::Open($log, "Append", "Write", "ReadWrite")
    try { $fs.Write($bytes, 0, $bytes.Length) } finally { $fs.Dispose() }
}

# Corre un comando por cmd con su salida al registro y devuelve su código de salida.
function Invoke-Logged([string]$command) {
    cmd /c "$command >> `"$log`" 2>&1"
    return $LASTEXITCODE
}

function Test-GitOperation {
    foreach ($name in "rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD") {
        if (Test-Path (git rev-parse --git-path $name)) { return $true }
    }
    return $false
}

# Una corrida a la vez (tarea programada y corrida a mano). El archivo queda tomado mientras el proceso
# vive y Windows lo suelta aunque el proceso se corte.
try {
    $lock = [System.IO.File]::Open((Join-Path $cache "actualizar_local.lock"), "OpenOrCreate", "ReadWrite", "None")
} catch {
    Write-Log "INFO" "Otra corrida en curso: esta termina sin hacer nada."
    exit 0
}

if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) {
    Move-Item -Force $log (Join-Path $cache "actualizar_local.1.log")
}
Write-Log "INFO" "Inicio (PID $PID)."

$branch = git rev-parse --abbrev-ref HEAD
if ($branch -ne "main") {
    Write-Log "ERROR" "La rama actual es '$branch', no main: no se consulta ni se sube nada."
    exit 1
}
if (Test-GitOperation) {
    Write-Log "ERROR" "Hay un rebase, merge o cherry-pick sin terminar: no se toca el repositorio. Hay que resolverlo a mano."
    exit 1
}

# --autostash: que un cambio a medio hacer en el repositorio no impida traer lo remoto.
# Al despertar el equipo la red puede no estar lista (pasó el 10-dic a las 07:29 y a las 09:04): hasta 3 intentos.
$pullAttempts = 3
for ($attempt = 1; $attempt -le $pullAttempts; $attempt++) {
    $code = Invoke-Logged "git pull --rebase --autostash --quiet"
    if ($code -eq 0) {
        if ($attempt -gt 1) { Write-Log "INFO" "git pull bien en el intento $attempt de $pullAttempts." }
        break
    }
    if (Test-GitOperation) {
        Invoke-Logged "git rebase --abort" | Out-Null
        # D99 (revisión): si lo que choca es un commit de datos que este equipo no pudo subir (GitHub subió los suyos
        # antes), se queda con los de main: sin esto, el respaldo chocaría cada hora para siempre.
        $local = @(git diff --name-only "@{u}...HEAD")
        if ($local.Count -gt 0 -and -not ($local | Where-Object { $_ -notlike "data/*" })) {
            Invoke-Logged "git reset --keep `"@{u}`"" | Out-Null
            Write-Log "WARNING" "git pull --rebase chocaba con un commit de datos local, sin subir (main ya tiene datos de GitHub): se deja el de main."
            break
        }
        Write-Log "ERROR" "git pull --rebase choca con cambios locales: se deshace el rebase y no se corre el pipeline."
        exit 1
    }
    if ($attempt -lt $pullAttempts) {
        Write-Log "WARNING" "git pull da error $code en el intento $attempt de $pullAttempts (sin red o sin acceso a GitHub): se reintenta en 30 s."
        Start-Sleep -Seconds 30
    } else {
        Write-Log "ERROR" "git pull da error $code en el intento $attempt de $pullAttempts (sin red o sin acceso a GitHub): no se corre el pipeline."
        exit 1
    }
}

# D99: de respaldo. Con los datos de 45 minutos o menos (los actualizó GitHub, con caudales), no se corre el pipeline.
# Código 3: datos recientes; cualquier otro (un error) cuenta como «actualizar».
$code = Invoke-Logged "python -m pipeline.frescura --minimo 45"
if ($code -eq 3) {
    Write-Log "INFO" "Fin: datos recientes (los trajo GitHub); este equipo no corre el pipeline."
    # Latido (D78): también aquí, si la última consulta de caudales tiene menos de 2 horas.
    Invoke-Logged "python -m pipeline.latido" | Out-Null
    $lock.Dispose()
    exit 0
}

$code = Invoke-Logged "python pipeline\run.py"
if ($code -ne 0) {
    Write-Log "ERROR" "run.py da error ${code}: no se hace commit."
    exit $code
}

$code = Invoke-Logged "git add -- $dataPaths"
if ($code -ne 0) {
    Write-Log "ERROR" "git add da error $code."
    exit 1
}
$code = Invoke-Logged "git diff --cached --quiet -- $dataPaths"
if ($code -ne 0) {
    $message = "Actualizar datos " + (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mmZ")
    # Con rutas, git commit toma solo esas rutas y deja fuera lo que otra persona tenga preparado.
    $code = Invoke-Logged "git commit --quiet -m `"$message`" -- $dataPaths"
    if ($code -ne 0) {
        Write-Log "ERROR" "git commit da error $code."
        exit 1
    }
}

# Sube lo pendiente, también un commit que no se pudo subir en una corrida anterior.
$ahead = git rev-list --count "@{u}..HEAD"
if ([int]$ahead -gt 0) {
    $code = Invoke-Logged "git push --quiet"
    if ($code -ne 0) {
        Write-Log "ERROR" "git push da error ${code}: el commit queda en este equipo y se sube en la siguiente corrida."
        exit 1
    }
    Write-Log "INFO" "Fin: $ahead commit(s) subido(s)."
} else {
    Write-Log "INFO" "Fin: sin cambios que subir."
}
# Latido para Healthchecks (D78, pipeline/latido.py): solo se llega aquí con los datos subidos o sin nada que subir.
# Sin la dirección configurada no hace nada; nunca hace fallar la corrida.
Invoke-Logged "python -m pipeline.latido" | Out-Null
$lock.Dispose()
