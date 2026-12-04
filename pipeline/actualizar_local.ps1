# Corre el pipeline en este equipo y sube data/ al repositorio; el push dispara la publicación en Pages.
# Es la vía en uso desde el 30-nov-2026: SENAMHI no responde desde GitHub Actions (docs/publicar.md, D43).
# Programarlo cada hora en el minuto 20 (una sola vez, en PowerShell):
#   $a = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\60_Observatorio_Rio_Piura\pipeline\actualizar_local.ps1"
#   $t = New-ScheduledTaskTrigger -Once -At (Get-Date -Minute 20 -Second 0) -RepetitionInterval (New-TimeSpan -Hours 1)
#   $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
#   Register-ScheduledTask -TaskName "ObservatorioRioPiura" -Action $a -Trigger $t -Settings $s
# Para quitarlo: Unregister-ScheduledTask -TaskName "ObservatorioRioPiura"
#
# Registro: data\cache\actualizar_local.log, en UTF-8. Al pasar de 1 MB se renombra a actualizar_local.1.log.
# Código de salida: 0 si terminó bien o no había nada que hacer; distinto de 0 si falló git o el pipeline
# (el Programador de tareas lo muestra en «Último resultado»).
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

if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) {
    Move-Item -Force $log (Join-Path $cache "actualizar_local.1.log")
}
Write-Log "INFO" "Inicio (PID $PID)."

# --autostash: que un cambio a medio hacer en el repositorio no impida traer lo remoto.
$code = Invoke-Logged "git pull --rebase --autostash --quiet"
if ($code -ne 0) {
    Write-Log "ERROR" "git pull da error $code."
}

$code = Invoke-Logged "python pipeline\run.py"
if ($code -ne 0) {
    Write-Log "ERROR" "run.py da error ${code}: no se hace commit."
    exit $code
}

Invoke-Logged "git add data" | Out-Null
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
    $message = "Actualizar datos " + (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mmZ")
    $code = Invoke-Logged "git commit --quiet -m `"$message`""
    if ($code -ne 0) {
        Write-Log "ERROR" "git commit da error $code."
        exit 1
    }
    $code = Invoke-Logged "git push --quiet"
    if ($code -ne 0) {
        Write-Log "ERROR" "git push da error ${code}: el commit queda en este equipo."
        exit 1
    }
    Write-Log "INFO" "Fin: commit subido."
} else {
    Write-Log "INFO" "Fin: sin cambios en data/."
}
