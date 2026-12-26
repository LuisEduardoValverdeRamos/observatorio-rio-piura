#!/usr/bin/env bash
# D99: después del pipeline, el commit de data/ (sin data/schema.md) con el mensaje de siempre («Actualizar datos
# AAAA-MM-DDTHH:MMZ») y el push a main. Sin cambios en data/, no hay commit. Si otro equipo subió antes (el del autor, de
# respaldo), se trae su commit y se reintenta; si choca, no se sube y la próxima hora vuelve a intentar.
# Uso, en la raíz del repositorio: bash pipeline/subir_datos.sh. SUBIR_SIN_PUSH=1: solo el commit (pruebas).
# Escribe subido=si|no en $GITHUB_OUTPUT si existe.
set -eu
out="${GITHUB_OUTPUT:-/dev/null}"
paths=(data ":(exclude)data/schema.md")
git add -- "${paths[@]}"
if git diff --cached --quiet -- "${paths[@]}"; then
  echo "Sin cambios en data/: no hay commit."
  echo "subido=no" >> "$out"
  exit 0
fi
msg="Actualizar datos $(date -u +%Y-%m-%dT%H:%MZ)"
git commit --quiet -m "$msg" -- "${paths[@]}"
if [ "${SUBIR_SIN_PUSH:-}" = 1 ]; then
  echo "$msg (sin push)"
  echo "subido=no" >> "$out"
  exit 0
fi
for intento in 1 2 3; do
  if git push --quiet origin HEAD:main; then
    echo "$msg: subido (intento $intento)."
    echo "subido=si" >> "$out"
    exit 0
  fi
  echo "El push no entró (intento $intento): se trae main y se reintenta."
  if ! git pull --rebase --quiet origin main; then
    git rebase --abort || true
    # Otro equipo (el del autor, de respaldo) subió datos de la misma hora: valen los suyos; no es un error.
    echo "Otro equipo ya subió datos de esta hora: no se sube; la próxima hora vuelve a intentar."
    echo "subido=no" >> "$out"
    exit 0
  fi
  sleep 10
done
echo "subido=no" >> "$out"
exit 1
