# Cómo se actualiza y se publica el observatorio

Estado al 20-dic-2026. Sitio: https://luiseduardovalverderamos.github.io/observatorio-rio-piura/ (GitHub Pages, repositorio
público `LuisEduardoValverdeRamos/observatorio-rio-piura`).

## Datos: cada hora, desde un equipo en el Perú

SENAMHI no responde a los servidores de GitHub (comprobado el 30-nov-2026, D43). Por eso GitHub Actions no consulta las
fuentes: las consulta el laptop de Luis.

- `pipeline/actualizar_local.ps1` corre con la tarea programada de Windows «ObservatorioRioPiura», cada hora en el minuto
  20 (cómo programarla y quitarla, en los comentarios del script). En cada corrida:
  1. comprueba que el repositorio esté en `main` y sin un rebase, merge o cherry-pick a medias;
  2. trae lo remoto con `git pull --rebase --autostash` (hasta 3 intentos, 30 s entre uno y otro, si la red no está
     lista al despertar el equipo; si choca, deshace el rebase y no sigue);
  3. corre `python pipeline/run.py`, que consulta las fuentes y escribe `data/` (`latest.json`, `boletin.txt`,
     `quebradas.json`, el histórico, los avisos archivados…);
  4. hace commit solo de `data/` (sin `data/schema.md`) con el mensaje «Actualizar datos AAAA-MM-DDTHH:MMZ» y lo sube.
     Un commit que no se pudo subir se sube en la corrida siguiente.
- Una corrida a la vez (archivo de bloqueo `data/cache/actualizar_local.lock`). Registro: `data/cache/actualizar_local.log`.
- Si el laptop está apagado o sin red, no hay datos nuevos: el sitio sigue mostrando los últimos con su hora, y a las
  3 horas sale el recuadro «Datos desactualizados». La vigilancia (abajo) avisa por correo.
- Para un equipo Linux con cron está preparado `pipeline/actualizar_local.sh`, sin activar (abajo).

## Publicación: GitHub Actions, en cada push a `main`

- `.github/workflows/fetch.yml` («Publicar el sitio»): con cada push a `main` arma el sitio
  (`python pipeline/build_site.py --out _site`), dibuja `data/boletin.png` y lo publica en Pages. Si desde la última
  publicación cambió algo fuera de `data/`, antes corre los tests (pytest y node); los commits horarios de datos se
  publican sin esperarlos. No tiene cron: no consulta fuentes.
- `.github/workflows/tests.yml` («Tests»): pytest (Python 3.12 y 3.14), los tests del sitio en node y los del Worker,
  en cada push que cambia algo fuera de `data/`.
- `.github/workflows/vigilancia.yml` («Vigilar el sitio»): cada hora en el minuto 50 lee el `latest.json` publicado y
  falla, y GitHub avisa por correo, si la última actualización o la última consulta de caudales que respondió tiene
  2 horas o más (`pipeline/vigilancia.py`, D63). Un correo por corte. Si no puede leer `latest.json`, lo vuelve a
  intentar a los 3 minutos y, si tampoco puede, falla; como mucho, un correo por día mientras siga así (D77).

## Cambios de código

1. Rama y carpeta aparte: `git worktree add C:\60_wt\<nombre> -b <nombre> main` (la tarea horaria necesita que la
   carpeta principal siga en `main`).
2. Tests (`python -m pytest -q` y `node --test "tests/js/*.test.mjs"`) y capturas del sitio armado
   (`python -m pipeline.build_site --out <carpeta>` y `python -m http.server` en esa carpeta), a 390 px y en la
   computadora.
3. `docs/decisiones.md` (D##) y `docs/bitacora.md`.
4. Con el OK de Luis: `git merge --no-ff <rama>` en `main`, tests otra vez y `git push`. El push dispara «Tests» y
   «Publicar el sitio»; cuando terminan, se revisa en línea.

La tarea horaria hace `git pull --rebase` antes de cada corrida, así que un push de código no choca con los commits de
datos. Si el push coincide con el de la tarea (minuto 20) y GitHub lo rechaza, basta con `git pull --rebase` y volver a
subir.

## Linux con cron (preparado, sin activar)

`pipeline/actualizar_local.sh` hace lo mismo que `actualizar_local.ps1`, para un VPS o un equipo Linux en el Perú. Para
activarlo:

1. Clonar el repositorio, instalar `pipeline/requirements.txt` y dejar git con permiso para subir (llave SSH o
   credencial guardada). Hace falta `flock` (paquete util-linux).
2. Dar permiso de ejecución: `chmod +x pipeline/actualizar_local.sh`.
3. `crontab -e` y agregar `20 * * * * /ruta/al/repositorio/pipeline/actualizar_local.sh`.
4. Quitar la tarea de Windows (`Unregister-ScheduledTask -TaskName "ObservatorioRioPiura"`): dos equipos escribiendo
   `data/` a la vez chocan.

El registro queda en `data/cache/actualizar_local.log`; el código de salida es 0 si terminó bien o no había nada que
hacer.

## Migración futura (§7 de CLAUDE.md)

El sitio es estático: `python pipeline/build_site.py --out dist` arma la carpeta completa. Cualquier hosting estático
(Cloudflare Pages, Netlify, Vercel o un VPS con nginx) sirve `dist/` sin cambios de código. Si cambia la dirección
pública, se cambia la variable `OBSERVATORIO_PUBLIC_URL` (la del repositorio y la de la tarea horaria).

## Registro: la primera publicación (30-nov-2026)

Se creó el repositorio con `gh repo create … --public --source . --remote origin --push`, se activó Pages con
despliegue desde Actions (`gh api -X POST repos/…/pages -f build_type=workflow`) y se definió la variable
`OBSERVATORIO_PUBLIC_URL`. La primera corrida de `fetch.yml`, entonces con cron, mostró que SENAMHI no responde desde
GitHub (tiempo de espera agotado en `servicios.senamhi.gob.pe` e `idesep.senamhi.gob.pe`): desde entonces rige lo
descrito arriba (D43).
