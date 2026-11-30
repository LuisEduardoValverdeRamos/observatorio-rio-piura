# Corre el pipeline en este equipo y sube data/ al repositorio; el push dispara la publicación en Pages.
# Es la vía en uso desde el 30-nov-2026: SENAMHI no responde desde GitHub Actions (docs/publicar.md, D43).
# Programarlo cada hora en el minuto 20 (una sola vez, en PowerShell):
#   $a = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File C:\60_Observatorio_Rio_Piura\pipeline\actualizar_local.ps1"
#   $t = New-ScheduledTaskTrigger -Once -At (Get-Date -Minute 20 -Second 0) -RepetitionInterval (New-TimeSpan -Hours 1)
#   $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
#   Register-ScheduledTask -TaskName "ObservatorioRioPiura" -Action $a -Trigger $t -Settings $s
# Para quitarlo: Unregister-ScheduledTask -TaskName "ObservatorioRioPiura"

# En Windows PowerShell 5.1, el registro de Python va por stderr; si se redirige desde PowerShell con
# $ErrorActionPreference = "Stop", la primera línea corta el script. Por eso la corrida va por cmd.
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
if (-not $env:OBSERVATORIO_PUBLIC_URL) {
    $env:OBSERVATORIO_PUBLIC_URL = "https://luiseduardovalverderamos.github.io/observatorio-rio-piura/"
}
$log = Join-Path $repo "data\cache\actualizar_local.log"

# --autostash: que un cambio a medio hacer en el repo no impida traer lo remoto.
git pull --rebase --autostash --quiet
cmd /c "python pipeline\run.py >> `"$log`" 2>&1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git add data
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
    git commit --quiet -m ("Actualizar datos " + (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mmZ"))
    git push --quiet
}
