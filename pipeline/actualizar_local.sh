#!/usr/bin/env bash
# Corre el pipeline en este equipo y sube data/ al repositorio; el push dispara la publicación en Pages.
# Equivalente para Linux de pipeline/actualizar_local.ps1, que es el respaldo que corre hoy en el laptop (D43, D76, D99).
# Preparado, SIN ACTIVAR. Como el del laptop, solo corre el pipeline si data/latest.json tiene más de 45 minutos (los
# datos los actualiza GitHub en el minuto 20, D99). Para programarlo cada hora en el minuto 50 (crontab -e):
#   50 * * * * /ruta/al/repositorio/pipeline/actualizar_local.sh
# Antes de activarlo hay que quitar la tarea de Windows: dos equipos escribiendo data/ a la vez chocan (docs/publicar.md).
#
# Requiere bash, git con permiso para subir (llave SSH o credencial guardada), Python con pipeline/requirements.txt
# (python3, u otro en OBSERVATORIO_PYTHON, por ejemplo el de un entorno virtual) y flock (paquete util-linux).
#
# Registro: data/cache/actualizar_local.log, en UTF-8. Al pasar de 1 MB se renombra a actualizar_local.1.log.
# Código de salida: 0 si terminó bien o no había nada que hacer; distinto de 0 si falló git o el pipeline.
# Si git pull choca, el script deshace el rebase y no corre el pipeline: el repositorio nunca queda a medias.
# Si git pull falla sin chocar (al despertar el equipo la red tarda en volver), reintenta hasta 3 veces, con 30 s
# entre un intento y otro, y anota cada intento en el registro.
# Solo hace commit de data/ (sin data/schema.md), aunque haya otros cambios preparados en el repositorio.

set -u

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo" || exit 1
export OBSERVATORIO_PUBLIC_URL="${OBSERVATORIO_PUBLIC_URL:-https://luiseduardovalverderamos.github.io/observatorio-rio-piura/}"
export PYTHONIOENCODING=utf-8
python="${OBSERVATORIO_PYTHON:-python3}"

cache="$repo/data/cache"
log="$cache/actualizar_local.log"
data_paths=(data ":(exclude)data/schema.md")
mkdir -p "$cache"

log_line() {
  printf '%s %s actualizar_local: %s\n' "$(date '+%Y-%m-%d %H:%M:%S,%3N')" "$1" "$2" >> "$log"
}

# Corre un comando con su salida al registro y devuelve su código de salida.
run_logged() {
  "$@" >> "$log" 2>&1
}

git_operation() {
  local name
  for name in rebase-merge rebase-apply MERGE_HEAD CHERRY_PICK_HEAD; do
    [ -e "$(git rev-parse --git-path "$name")" ] && return 0
  done
  return 1
}

# Una corrida a la vez (cron y corrida a mano). El sistema suelta el bloqueo aunque el proceso se corte.
exec 9>"$cache/actualizar_local.lock"
if ! flock -n 9; then
  log_line INFO "Otra corrida en curso: esta termina sin hacer nada."
  exit 0
fi

if [ -f "$log" ] && [ "$(stat -c %s "$log")" -gt 1048576 ]; then
  mv -f "$log" "$cache/actualizar_local.1.log"
fi
log_line INFO "Inicio (PID $$)."

branch="$(git rev-parse --abbrev-ref HEAD)"
if [ "$branch" != "main" ]; then
  log_line ERROR "La rama actual es '$branch', no main: no se consulta ni se sube nada."
  exit 1
fi
if git_operation; then
  log_line ERROR "Hay un rebase, merge o cherry-pick sin terminar: no se toca el repositorio. Hay que resolverlo a mano."
  exit 1
fi

# --autostash: que un cambio a medio hacer en el repositorio no impida traer lo remoto.
attempts=3
for ((attempt = 1; attempt <= attempts; attempt++)); do
  run_logged git pull --rebase --autostash --quiet
  code=$?
  if [ "$code" -eq 0 ]; then
    if [ "$attempt" -gt 1 ]; then log_line INFO "git pull bien en el intento $attempt de $attempts."; fi
    break
  fi
  if git_operation; then
    run_logged git rebase --abort
    # D99 (revisión): un commit de datos de este equipo que no se subió (GitHub subió los suyos antes): se deja el de main.
    local_files=$(git diff --name-only '@{u}...HEAD')
    if [ -n "$local_files" ] && ! printf '%s\n' "$local_files" | grep -qv '^data/'; then
      run_logged git reset --keep '@{u}'
      log_line WARNING "git pull --rebase chocaba con un commit de datos de este equipo que no se subió: se deja el de main."
      break
    fi
    log_line ERROR "git pull --rebase choca con cambios locales: se deshace el rebase y no se corre el pipeline."
    exit 1
  fi
  if [ "$attempt" -lt "$attempts" ]; then
    log_line WARNING "git pull da error $code en el intento $attempt de $attempts (sin red o sin acceso a GitHub): se reintenta en 30 s."
    sleep 30
  else
    log_line ERROR "git pull da error $code en el intento $attempt de $attempts (sin red o sin acceso a GitHub): no se corre el pipeline."
    exit 1
  fi
done

# D99: de respaldo. Con latest.json de 45 minutos o menos (lo actualizó GitHub), no se corre el pipeline.
run_logged "$python" -m pipeline.frescura --minimo 45
if [ $? -eq 3 ]; then
  log_line INFO "Fin: los datos están al día (los actualizó GitHub); este equipo no corre el pipeline."
  run_logged "$python" -m pipeline.latido
  exit 0
fi

run_logged "$python" pipeline/run.py
code=$?
if [ "$code" -ne 0 ]; then
  log_line ERROR "run.py da error ${code}: no se hace commit."
  exit "$code"
fi

if ! run_logged git add -- "${data_paths[@]}"; then
  log_line ERROR "git add da error."
  exit 1
fi
if ! git diff --cached --quiet -- "${data_paths[@]}"; then
  message="Actualizar datos $(date -u '+%Y-%m-%dT%H:%MZ')"
  # Con rutas, git commit toma solo esas rutas y deja fuera lo que otra persona tenga preparado.
  if ! run_logged git commit --quiet -m "$message" -- "${data_paths[@]}"; then
    log_line ERROR "git commit da error."
    exit 1
  fi
fi

# Sube lo pendiente, también un commit que no se pudo subir en una corrida anterior.
ahead="$(git rev-list --count "@{u}..HEAD")"
if [ "$ahead" -gt 0 ]; then
  if ! run_logged git push --quiet; then
    log_line ERROR "git push da error: el commit queda en este equipo y se sube en la siguiente corrida."
    exit 1
  fi
  log_line INFO "Fin: $ahead commit(s) subido(s)."
else
  log_line INFO "Fin: sin cambios que subir."
fi
# Latido para Healthchecks (D78, pipeline/latido.py): solo se llega aquí con los datos subidos o sin nada que subir.
# Sin la dirección configurada no hace nada; nunca hace fallar la corrida.
run_logged "$python" -m pipeline.latido || true
