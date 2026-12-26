# Cómo se actualiza y se publica el observatorio

Estado al 26-dic-2026. Sitio: https://observatoriopiura.org/ (GitHub Pages con dominio propio desde D101, repositorio
público `LuisEduardoValverdeRamos/observatorio-rio-piura`). Las direcciones viejas
(`https://luiseduardovalverderamos.github.io/observatorio-rio-piura/…`) redirigen al dominio propio con la misma ruta.

## Dominio propio y métricas (D101)

- **Dominio:** `observatoriopiura.org`, comprado en Cloudflare; el DNS está ahí, con el proxy apagado («DNS only») en
  todos los registros: cuatro A y cuatro AAAA en la raíz (las direcciones de GitHub Pages), `www` como CNAME a
  `luiseduardovalverderamos.github.io` (GitHub redirige `www` a la raíz) y el TXT
  `_github-pages-challenge-LuisEduardoValverdeRamos` que verifica el dominio en la cuenta de GitHub (Settings → Pages →
  Verified domains): nadie más puede usarlo en Pages. Con el proxy encendido, GitHub no puede emitir el certificado.
- **En el repositorio:** Settings → Pages → Custom domain = `observatoriopiura.org`, con «Enforce HTTPS». La publicación
  es por Actions (`fetch.yml`), así que no hace falta un archivo `CNAME`.
- **Dirección pública:** la variable del repositorio `OBSERVATORIO_PUBLIC_URL` = `https://observatoriopiura.org/` (la leen
  `actualizar.yml`, `fetch.yml` y `vigilancia.yml`); el equipo del autor la toma de `actualizar_local.ps1`, y
  `vigilancia.yml` la tiene por defecto. De ella salen canonical, og:url, `sitemap.xml`, `robots.txt` y el enlace del
  boletín y de la imagen. Para Google Search Console: propiedad de dominio `observatoriopiura.org` (se verifica con un
  TXT en Cloudflare) y el sitemap `https://observatoriopiura.org/sitemap.xml`.
- **Métricas:** GoatCounter, cuenta `observatoriopiura` (https://observatoriopiura.goatcounter.com). El fragmento está en
  `site/_inc/head.html` (todas las páginas), con `count.v4.js` servido desde `site/vendor/goatcounter-4/` (bajado de
  https://gc.zgo.at/count.v4.js; los archivos con versión no cambian). En GoatCounter, Settings → Data collection dice
  qué se guarda (referer, navegador, pantalla, país, región, idioma, sesiones): lo que se apague ahí, se quita también de
  Acerca. Mi zona cuenta cada ficha abierta como el evento
  `mi-zona/<id del lugar>`, nunca coordenadas. Sin cookies. Para que no se cuenten las visitas del autor: abrir una vez
  https://observatoriopiura.org/#toggle-goatcounter en cada navegador y teléfono (queda guardado en ese navegador; otra
  vez, lo vuelve a activar). count.js tampoco cuenta en `localhost` ni en archivos locales.

### Cambio al dominio propio, paso a paso, y cómo se revierte (D101)

Antes: DNS creado en Cloudflare (sin proxy) y dominio verificado en la cuenta (pasos 1 y 2, 26-dic). Valor anterior de la
variable: `OBSERVATORIO_PUBLIC_URL` = `https://luiseduardovalverderamos.github.io/observatorio-rio-piura/`.

3. **Dominio propio en Pages.** `echo '{"cname":"observatoriopiura.org"}' | gh api -X PUT repos/LuisEduardoValverdeRamos/observatorio-rio-piura/pages --input -`.
   Desde ese momento, las direcciones de github.io redirigen al dominio. Comprobar: Settings → Pages dice «DNS check
   successful»; `http://observatoriopiura.org/` abre el sitio. **Revertir:** `echo '{"cname":null}' | gh api -X PUT
   repos/LuisEduardoValverdeRamos/observatorio-rio-piura/pages --input -` (github.io deja de redirigir al instante).
4. **Certificado y HTTPS obligatorio.** Esperar `https_certificate.state` = `approved` en `gh api repos/LuisEduardoValverdeRamos/observatorio-rio-piura/pages` (suele tardar
   de minutos a una hora; a los 30 minutos sin certificado, parar y avisar). Luego `echo '{"https_enforced":true}' | gh
   api -X PUT repos/LuisEduardoValverdeRamos/observatorio-rio-piura/pages --input -`. Comprobar: `https://observatoriopiura.org/` con candado y `http://` que pasa a
   `https://`. **Revertir:** `https_enforced` en false, o el paso 3.
5. **Comprobaciones, sin cambios.** `curl -I https://observatoriopiura.org/` da 200; `https://www.observatoriopiura.org/`
   redirige a la raíz; `https://luiseduardovalverderamos.github.io/observatorio-rio-piura/mi-zona.html` da 301 a
   `https://observatoriopiura.org/mi-zona.html`, y el enlace con `#lugar=catacaos`, abierto en un teléfono, muestra la
   ficha de Catacaos. Desde la página en el dominio, SENAMHI responde (lista de estaciones, hidrograma, lluvia horaria).
6. **Variable.** `gh variable set OBSERVATORIO_PUBLIC_URL --body https://observatoriopiura.org/`. Comprobar: Settings →
   Secrets and variables → Actions → Variables. **Revertir:** el valor anterior (arriba).
7. **Código de D101.** Unir la rama `dominio` a `main` y subir: «Publicar el sitio» arma canonical, og:url, sitemap y
   robots con el dominio, y agrega GoatCounter. El mismo cambio pone el dominio por defecto en `actualizar_local.ps1`, `actualizar_local.sh` y `vigilancia.yml`. El laptop no tiene `OBSERVATORIO_PUBLIC_URL` fijada (ni de usuario ni de equipo; comprobado el 26-dic), así que usa la del script: la lee al empezar, antes de traer `main`, de modo que la primera corrida después del cambio todavía escribe la vieja (solo si le toca correr) y desde la siguiente, la nueva. Comprobar:
   canonical de `https://observatoriopiura.org/mi-zona.html`, `/sitemap.xml`, `/robots.txt`, la sección «Qué se mide de
   las visitas» en Acerca y una visita en el panel de GoatCounter. **Revertir:** `git revert -m 1 <merge>` y subir.
8. **Boletín con el enlace nuevo.** `gh workflow run actualizar.yml --ref main` si los datos tienen 20 minutos o más (si
   no, lo hace la corrida del minuto 20). Comprobar: el texto del botón de WhatsApp y `data/boletin.txt` con
   `https://observatoriopiura.org/`. Después: abrir `https://observatoriopiura.org/#toggle-goatcounter` en cada
   navegador del autor, y en Google Search Console, propiedad de dominio y sitemap. **Revertir:** no hace falta; con la
   variable anterior, la corrida siguiente vuelve al enlace viejo.

## Datos: cada hora, desde GitHub, con el relevo de Cloudflare (D99)

**Quién lanza los flujos (D102).** Los horarios de GitHub Actions casi no corren en este repositorio. Por eso un Worker de
Cloudflare, `disparador-observatorio` (`disparador/`, ver su README), lanza cada hora «Actualizar datos» (minuto 20) y
«Vigilar el sitio» (minuto 50) con `workflow_dispatch`, con un token de permisos finos que vence al año (fecha en D102).
Los horarios de GitHub siguen puestos, de respaldo.

La API de SENAMHI (`servicios.senamhi.gob.pe`) no responde a los servidores de GitHub (30-nov y 26-dic-2026, D43); sí
responde a Cloudflare. El GeoServer de SENAMHI (`idesep.senamhi.gob.pe`) y el PECHP sí responden a GitHub.

- `.github/workflows/actualizar.yml` («Actualizar datos»), cada hora en el minuto 20 (el cron de GitHub puede atrasarse
  media hora o más, o saltarse una corrida en horas de mucha carga: para eso está el respaldo) y a mano (workflow_dispatch). Un solo trabajo a la vez y 10 minutos de tope. En cada corrida:
  1. lee `data/latest.json` de `main`: si se escribió hace menos de 20 minutos y la última consulta de caudales que
     respondió también es de hace menos de 20, no hace nada (`python -m pipeline.frescura --minimo 20`): ya actualizó
     alguien. Es 20 y no 30 (D100): si el laptop actualizó a los 50, a los 20 los datos tienen entre 28 y 30 minutos, y
     GitHub tiene que retomar;
  2. corre `python -m pipeline.run --force` (la frescura ya decidió; sin `--force`, `run.py` no consulta con caudales de
     menos de 30 minutos) con `SENAMHI_API_BASE` = el secreto `RELEVO_URL` más `/api`, `RELEVO_CLAVE` y
     `OBSERVATORIO_PUBLIC_URL` (la variable del repositorio: la dirección del sitio en el boletín y la imagen): la API de
     SENAMHI se pide al relevo; lo demás, directo. Una base mal escrita no se usa (se iría directo y fallaría). Los
     reportes ciudadanos (D50, ocultos) no se traen desde aquí: no se pasan sus variables;
  3. `pipeline/subir_datos.sh`: commit solo de `data/` (sin `data/schema.md`) con «Actualizar datos AAAA-MM-DDTHH:MMZ» y
     push; sin cambios, no hay commit; si entró antes un commit de código, lo trae y reintenta; si el otro equipo subió
     datos de la misma hora, valen los suyos: no sube y termina bien;
  4. si subió algo, llama a «Publicar el sitio» (`gh workflow run fetch.yml`): un push hecho con el token de Actions no
     dispara otros flujos.
- El relevo es el Worker `relevo-senamhi` de Cloudflare (`relevo/`, instrucciones en `relevo/README.md`): solo GET, con
  la clave en la cabecera `X-Relevo-Clave`, solo las rutas de la API que usa el pipeline; reenvía el User-Agent del
  pipeline y devuelve el mismo código y el mismo cuerpo. No guarda ni registra nada.
- La dirección del relevo y su clave son secretos del repositorio (`RELEVO_URL`, `RELEVO_CLAVE`); no van en el código ni en
  los datos: el pipeline manda la clave solo al relevo y escribe en `data/status.json` la dirección de SENAMHI, no la del
  relevo (`pipeline/client.py`, `public_text`).
- Para cambiar la clave: `npx wrangler secret put RELEVO_CLAVE` en `relevo/` y `gh secret set RELEVO_CLAVE` con el mismo
  valor.

## Respaldo: el laptop del autor

`pipeline/actualizar_local.ps1` corre con la tarea programada de Windows «ObservatorioRioPiura», cada hora en el minuto
50 (cómo programarla y quitarla, en los comentarios del script), y solo corre el pipeline si los datos tienen más de 45
minutos (`python -m pipeline.frescura --minimo 45`): `latest.json` o la última consulta de caudales que respondió. Si
GitHub actualizó bien a los 20, a los 50 no hace nada; si GitHub no corrió, o corrió pero el relevo falló (sin caudales
nuevos), entra. Consulta a SENAMHI directo, sin relevo. Para mover una tarea ya creada del minuto 20 al 50, en
PowerShell: `$t = Get-ScheduledTask -TaskName ObservatorioRioPiura; $t.Triggers[0].StartBoundary =
(Get-Date -Minute 50 -Second 0).ToString("s"); Set-ScheduledTask -InputObject $t` (la línea `Register-ScheduledTask` del
script falla si la tarea ya existe). En cada corrida:
  1. comprueba que el repositorio esté en `main` y sin un rebase, merge o cherry-pick a medias;
  2. trae lo remoto con `git pull --rebase --autostash` (hasta 3 intentos, 30 s entre uno y otro, si la red no está
     lista al despertar el equipo; si choca, deshace el rebase y no sigue);
  3. si los datos tienen más de 45 minutos, corre `python pipeline/run.py`, que consulta las fuentes y escribe `data/`;
  4. hace commit solo de `data/` (sin `data/schema.md`) con el mismo mensaje y lo sube; su push sí dispara la
     publicación. Si al traer `main` choca un commit de datos de este equipo que no se pudo subir (GitHub subió los
     suyos antes), se queda con los de `main` y sigue. Si la corrida no corre el pipeline (datos recientes), igual manda
     el latido.
- Una corrida a la vez (archivo de bloqueo `data/cache/actualizar_local.lock`). Registro: `data/cache/actualizar_local.log`.
- Si ni GitHub ni el laptop actualizan, el sitio sigue mostrando los últimos datos con su hora, y a las 3 horas sale el
  recuadro «Datos desactualizados». La vigilancia (abajo) avisa por correo a las 2 horas.
- Energía del laptop (21-dic-2026, D78): con el cargador puesto ya no se suspende por inactividad
  (`powercfg /change standby-timeout-ac 0`; antes, a las 5 horas) y la tarea puede despertarlo (`WakeToRun`; Windows
  lo permite solo con el cargador puesto). Con la tapa cerrada el laptop se duerme igual, y la tarea lo despierta cada
  hora si está enchufado. Para deshacerlo: `powercfg /change standby-timeout-ac 300` y, en PowerShell,
  `$t = Get-ScheduledTask -TaskName ObservatorioRioPiura; $t.Settings.WakeToRun = $false; Set-ScheduledTask -InputObject $t`.
- Latido para Healthchecks.io (D78, `pipeline/latido.py`): al terminar bien cada corrida del laptop, el script avisa a
  Healthchecks si la última consulta de caudales a SENAMHI tiene menos de 2 horas. Para activarlo (una vez):
  1. Crear una cuenta gratuita en https://healthchecks.io y un «check» llamado «Observatorio Río Piura», con
     «Period» de 1 hora y «Grace Time» de 1 hora.
  2. En «Integrations», agregar los medios (Telegram, ntfy, correo) e invitar a la segunda persona al proyecto
     («Team»).
  3. Copiar la dirección del check (https://hc-ping.com/…) en `data/cache/healthchecks.url` de este equipo, en una sola
     línea (git no lo sube: es privada). También vale la variable de entorno `OBSERVATORIO_HC_URL`.
  4. Probar con `python -m pipeline.latido`: debe decir «latido: enviado», y el check pasa a verde.
  Sin esa dirección, el script no hace nada.
- Para un equipo Linux con cron está preparado `pipeline/actualizar_local.sh`, sin activar (abajo).

## Publicación: GitHub Actions, en cada push a `main`

- `.github/workflows/fetch.yml` («Publicar el sitio»): con cada push a `main` y cuando lo llama «Actualizar datos» arma el sitio
  (`python pipeline/build_site.py --out _site`), dibuja `data/boletin.png` y lo publica en Pages. Si desde la última
  publicación buena cambió algo fuera de `data/`, antes corre los tests (pytest y node); los commits horarios de datos
  se publican sin esperarlos. Si los tests fallan, el siguiente commit de datos los vuelve a correr: mientras el código
  esté roto, no se publican datos nuevos (D78). No tiene cron: no consulta fuentes.
- `.github/workflows/tests.yml` («Tests»): pytest (Python 3.12 y 3.14), los tests del sitio en node y los de los tres Workers (reportes, relevo y disparador),
  en cada push que cambia algo fuera de `data/`.
- `.github/workflows/vigilancia.yml` («Vigilar el sitio»): cada hora en el minuto 50 (lo lanza el disparador de Cloudflare, D102; el horario de GitHub queda de respaldo) lee el `latest.json` publicado y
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

«Actualizar datos» (minuto 20) y la tarea del laptop (minuto 50) traen `main` antes de subir, así que un push de código
no choca con los commits de datos. Si un push de código coincide con uno de datos y GitHub lo rechaza, basta con
`git pull --rebase` y volver a subir.

## Linux con cron (preparado, sin activar)

`pipeline/actualizar_local.sh` hace lo mismo que `actualizar_local.ps1`, para un VPS o un equipo Linux en el Perú. Para
activarlo:

1. Clonar el repositorio, instalar `pipeline/requirements.txt` y dejar git con permiso para subir (llave SSH o
   credencial guardada). Hace falta `flock` (paquete util-linux).
2. Dar permiso de ejecución: `chmod +x pipeline/actualizar_local.sh`.
3. `crontab -e` y agregar `50 * * * * /ruta/al/repositorio/pipeline/actualizar_local.sh` (de respaldo, como el laptop:
   solo corre si `latest.json` tiene más de 45 minutos).
4. Quitar la tarea de Windows (`Unregister-ScheduledTask -TaskName "ObservatorioRioPiura"`): dos respaldos escribiendo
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
