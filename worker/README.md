# Worker de reportes ciudadanos

Recibe el formulario de `site/reportar.html`, guarda los reportes para que usted los revise y entrega al pipeline lo que usted publica. Corre en Cloudflare Workers, con una base D1 para los reportes, un depósito R2 para las fotos y Turnstile contra robots. Decisión y diseño: D50 en `docs/decisiones.md` y `docs/reporte-ciudadano.md`.

Qué hace, en corto:

- `POST /reportes`: recibe un reporte. Revisa cada campo contra las listas cerradas, vuelve a redondear la ubicación a 0,005°, quita los metadatos de la foto, cuenta los envíos por hora con una huella de la conexión (no guarda la IP) y responde con un código como `R-7K2Q4M`.
- `/admin`: la página donde usted revisa, publica o descarta, aprueba o rechaza cada foto y borra reportes. Pide su clave una vez por pestaña.
- `/admin/api/publicados`: lo publicado, sin datos personales, para el pipeline del laptop.
- Cada hora borra las huellas de conexión de más de 24 horas y los reportes descartados hace más de 30 días, con su foto. Desde `FECHA_BORRADO`, deja de recibir reportes y borra todos los datos crudos.

Nada de esto tiene dependencias: `src/` es JavaScript sin librerías. Wrangler, la herramienta de Cloudflare, solo hace falta para crear los recursos y desplegar.

## Qué es gratis y hasta dónde

Plan gratuito de Cloudflare, según su documentación consultada el 5-dic-2026:

| Servicio | Gratis | Fuente |
|---|---|---|
| Workers | 100 000 solicitudes por día (se reinicia a medianoche UTC); 10 ms de CPU por solicitud; 5 tareas programadas por cuenta | https://developers.cloudflare.com/workers/platform/pricing/ ; https://developers.cloudflare.com/workers/platform/limits/ |
| D1 | 5 millones de filas leídas y 100 000 escritas por día; 5 GB en total; 500 MB por base | https://developers.cloudflare.com/d1/platform/pricing/ ; https://developers.cloudflare.com/d1/platform/limits/ |
| R2 | 10 GB-mes de almacenamiento; 1 millón de operaciones de clase A y 10 millones de clase B por mes; la descarga no se cobra | https://developers.cloudflare.com/r2/pricing/ |
| Turnstile | Hasta 20 widgets, 10 dominios por widget, sin límite de verificaciones | https://developers.cloudflare.com/turnstile/plans/ |

Cuánto usa el observatorio: cada reporte escribe unas cinco filas en D1, contando los índices, y, si trae foto, unos 100-400 KB en R2. Cien reportes al día con foto son unas 500 filas y 40 MB por día: lejos de los límites.

Si se pasara un límite diario, D1 deja de responder hasta las 00:00 UTC (19:00 en Piura). El formulario lo trata como falta de señal: el reporte queda guardado en el teléfono y se reintenta.

R2: la guía de inicio de Cloudflare pide «completar el proceso de compra» para activar R2, aunque el uso quede dentro de lo gratuito (https://developers.cloudflare.com/r2/get-started/). Si al activarlo le pide una tarjeta, es por eso. La documentación no dice con claridad si la tarjeta es obligatoria (sin dato verificado).

Los datos quedan en servidores de Cloudflare, fuera del Perú (flujo transfronterizo: ver `docs/reporte-ciudadano.md`, §5).

Copias de respaldo: D1 guarda siempre el historial de la base para poder restaurarla a cualquier minuto de los últimos 7 días en el plan gratuito (30 en el de pago); no se puede apagar (https://developers.cloudflare.com/d1/reference/time-travel/ ; https://developers.cloudflare.com/d1/platform/limits/). Por eso lo que se borra de la base desaparece del todo 7 días después, y la página lo dice. Un archivo borrado de R2 no se puede recuperar (https://developers.cloudflare.com/r2/objects/delete-objects/).

## Puesta en marcha, paso a paso

Todo se hace en PowerShell, en este equipo. Node.js ya está instalado (versión 24). Los comandos empiezan con `npx wrangler`: la primera vez, `npx` pregunta si puede descargar Wrangler; responda `y`.

1. **Cree la cuenta de Cloudflare** en https://dash.cloudflare.com/sign-up. Use el correo con el que quiera administrar el proyecto. Active la verificación en dos pasos (Perfil → Autenticación).

2. **Abra PowerShell en esta carpeta:**
   ```
   cd C:\60_Observatorio_Rio_Piura\worker
   ```

3. **Conecte Wrangler con su cuenta.** Se abre el navegador; acepte.
   ```
   npx wrangler login
   ```

4. **Active R2** en el panel de Cloudflare: menú R2 → activar (vea la nota de arriba sobre la tarjeta).

5. **Cree la base de datos.** El comando muestra un bloque con `database_id = "…"`. Copie ese identificador y péguelo en `wrangler.toml`, en lugar de `PEGUE_AQUI_EL_ID`.
   ```
   npx wrangler d1 create observatorio-reportes
   ```

6. **Cree las tablas** (se puede repetir sin perder nada):
   ```
   npx wrangler d1 execute observatorio-reportes --remote --file schema.sql
   ```

7. **Cree el depósito de fotos:**
   ```
   npx wrangler r2 bucket create observatorio-reportes-fotos
   ```

8. **Revise `wrangler.toml`.** `ALLOWED_ORIGINS` ya tiene el sitio de GitHub Pages; agregue el dominio propio cuando exista, separado por una coma. Escriba en `FECHA_BORRADO` la fecha de borrado que decida (la propuesta es `2027-05-31`) y la misma en `pipeline/config/reportes.yml`: si no coinciden, el armado no abre la pestaña. Cada vez que cambie `wrangler.toml`, vuelva a correr `npx wrangler deploy` (paso 9): lo que vale es lo desplegado, y `GET /` lo muestra (paso 15).

9. **Despliegue el Worker.** Al final muestra la dirección, de la forma `https://observatorio-reportes.SU-SUBDOMINIO.workers.dev`. Anótela.
   ```
   npx wrangler deploy
   ```

10. **Genere tres claves largas**: una para usted (`ADMIN_TOKEN`), otra para el laptop (`PIPELINE_TOKEN`) y otra para la huella de las conexiones (`IP_KEY`). Corra este comando tres veces y guarde cada resultado en su gestor de contraseñas:
    ```
    node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
    ```
    `IP_KEY` es lo que impide averiguar una IP a partir de su huella: no la comparta ni la guarde en el repositorio. Sin ella, el Worker no recibe reportes. Si la cambia, el conteo de la hora vuelve a cero; nada más.

11. **Cree el widget de Turnstile** en el panel: Turnstile → Agregar widget. Nombre: «Observatorio reportes». Dominios: `observatoriopiura.org` y, mientras dure el cambio de D101, `luiseduardovalverderamos.github.io`. Modo: administrado (*Managed*). Le da dos claves: la **clave del sitio** (pública) y la **clave secreta**.

12. **Guarde los cuatro secretos en Cloudflare.** Cada comando le pide pegar el valor; no se muestra en pantalla ni queda en ningún archivo.
    ```
    npx wrangler secret put ADMIN_TOKEN
    npx wrangler secret put PIPELINE_TOKEN
    npx wrangler secret put IP_KEY
    npx wrangler secret put TURNSTILE_SECRET
    ```

13. **Configure el sitio** en `pipeline/config/reportes.yml`: en `endpoint`, la dirección del paso 9 más `/reportes`; en `turnstile_site_key`, la clave del sitio del paso 11. Deje `abierto: false` hasta terminar las pruebas. La clave del sitio y la secreta van juntas: si pone una, ponga la otra.

14. **Configure el laptop** para que la corrida horaria baje lo publicado. En PowerShell (una vez):
    ```
    [Environment]::SetEnvironmentVariable("OBSERVATORIO_REPORTES_URL", "https://observatorio-reportes.SU-SUBDOMINIO.workers.dev", "User")
    [Environment]::SetEnvironmentVariable("OBSERVATORIO_REPORTES_TOKEN", "EL PIPELINE_TOKEN DEL PASO 10", "User")
    ```
    La tarea programada las toma en su siguiente corrida; si no, cierre sesión en Windows y vuelva a entrar. Nunca ponga el token en un archivo del repositorio: `data/` se sube a GitHub cada hora.

15. **Pruebe.**
    - Revise la configuración desplegada:
      ```
      curl.exe https://observatorio-reportes.SU-SUBDOMINIO.workers.dev/
      ```
      Debe decir «Turnstile: activo», «Clave de las huellas de conexión: activa» y «Borrado programado:» con la misma fecha de `reportes.yml`. Si dice «FALTA», el Worker no recibe reportes: vuelva al paso 12. Si la fecha no es la correcta, corrija `wrangler.toml` y despliegue de nuevo.
    - Con el sitio publicado, abra `https://observatoriopiura.org/reportar.html` (dice «Página de prueba») y envíe un reporte de prueba con foto. Anote el código.
    - Abra `https://observatorio-reportes.SU-SUBDOMINIO.workers.dev/admin`, escriba el `ADMIN_TOKEN` y publique el reporte.
    - Después de la siguiente corrida horaria, el reporte aparece en «Reportes revisados» y en `data/reportes/`.
    - Bórrelo en la pestaña «Borrar» con su código. En la corrida siguiente sale del sitio.

16. **Abra la pestaña al público** cuando esté la lista de `docs/reporte-ciudadano.md` §8: complete `contacto_borrado`, `fecha_borrado` y `anpd` en `reportes.yml` y cambie `abierto` a `true`. El armado agrega «Reportar» al menú y al pie. Si falta algo, el armado la deja cerrada y lo dice.

**Cambios en `reportes.yml` y `wrangler.toml`: súbalos usted.** La tarea horaria del laptop solo sube `data/`. Después de editar cualquiera de los dos, haga commit y `git push` a mano; recién entonces el sitio se vuelve a armar con ellos. `wrangler.toml` además necesita `npx wrangler deploy`.

## Cómo moderar

Dos rondas al día, desde el celular o la computadora, en `…workers.dev/admin`.

1. **Por revisar.** Cada tarjeta muestra lo que escribió la persona, la hora, el distrito, la ubicación aproximada (con enlace al mapa) y la foto. Arriba está la lista de chequeo.
2. **La foto, aparte.** «Aprobar foto» o «Rechazar foto». Rechácela si se ve una cara, un niño, una placa o algo que identifique una casa: se borra en el acto y el reporte puede publicarse sin ella.
3. **Lo que se publica.** La página propone el lugar tal como lo escribió la persona: léalo y corríjalo (quite números de casa, nombres y teléfonos). Si el lugar o el texto tienen números de 3 cifras o más o una arroba, la página le pregunta antes de publicar; un número de 7 cifras o más no se publica nunca. El texto se publica solo si usted lo escribe o lo copia y corrige. Si en la celda de 550 m hay una sola casa, desmarque «Publicar la ubicación aproximada».
4. **Publicar o Descartar.** Lo publicado aparece en el sitio en la siguiente corrida horaria del laptop, durante 48 horas desde la hora en que se vio, y queda en el archivo de la temporada. Lo descartado se puede devolver a «Por revisar» durante 30 días; después se borra solo.
5. **Publicados.** Si una autoridad confirma lo reportado (INDECI, la municipalidad, el COER, SENAMHI), use «Marcar confirmado por una autoridad» y pegue el enlace a la fuente. «Retirar del sitio» lo quita del sitio y del archivo abierto.
6. **Pedidos de borrado.** Pestaña «Borrar»: escriba el código que le dé la persona. Si estaba publicado, sale del sitio y del archivo en la siguiente corrida.

La clave se pide una vez por pestaña y queda guardada mientras la pestaña esté abierta. Al terminar, toque «Salir»: en Android, cerrar el navegador no siempre cierra la pestaña. Si cree que alguien la vio, cámbiela: genere otra (paso 10) y vuelva a correr `npx wrangler secret put ADMIN_TOKEN`.

Si algo falla, `npx wrangler tail` muestra en vivo lo que pasa en el Worker. No guarda nada, pero lo que muestra puede incluir la IP de quien envía y, en un mensaje de error, parte de un reporte: no lo copie fuera de su equipo. Los registros que Cloudflare guarda (Workers Logs) quedan apagados en `wrangler.toml` (`[observability] enabled = false`), porque los Workers nuevos los traen encendidos (https://developers.cloudflare.com/workers/observability/logs/workers-logs/). No los encienda ni active Logpush: guardarían cada solicitud, con su IP.

**Una cerradura más para `/admin` (opcional).** Hoy `/admin` está protegido por la clave larga. Si quiere una segunda barrera, Cloudflare Access (Zero Trust) puede pedir además un código enviado a su correo antes de abrir `/admin`. Aplíquelo solo a la ruta `/admin`, nunca a todo el Worker: el formulario (`/reportes`) y las fotos (`/fotos/`) tienen que seguir abiertos al público. Los pasos exactos en el panel no se verificaron para este proyecto (sin dato verificado).

## Cierre de la temporada: borrar todo

- El día de `FECHA_BORRADO`, la tarea programada borra los reportes, las fotos y las huellas de conexión, y el formulario empieza a responder que la recepción terminó. También puede hacerlo antes, a mano, en la pestaña «Borrar» → «Borrar todo».
- Lo publicado no se borra: está en `data/reportes/` del repositorio, sin datos personales.
- **Para otra temporada, no borre la base.** «Borrar todo» vacía los reportes pero conserva el contador de números, así que la temporada siguiente no repite números. Cambie `FECHA_BORRADO` en `wrangler.toml` y `fecha_borrado` en `reportes.yml`, despliegue (paso 9) y vuelva `abierto` a `true` cuando corresponda. Si la base se borra y se crea de nuevo, los números vuelven a empezar en 1: el pipeline separa el archivo por temporada y no se pisa, pero es mejor evitarlo.
- Solo si el proyecto termina, borre también los recursos de Cloudflare:
  ```
  npx wrangler delete
  npx wrangler r2 bucket delete observatorio-reportes-fotos
  npx wrangler d1 delete observatorio-reportes
  ```
  y quite el widget de Turnstile en el panel. En `reportes.yml`, vuelva `abierto` a `false`.

## Para desarrollar

- Tests, sin instalar nada: `node --test` en esta carpeta. Usan SQLite en memoria (`node:sqlite`) con el mismo `schema.sql` como doble de D1, un doble de R2 y un `fetch` falso para Turnstile.
- Prueba local con Wrangler (opcional): cree `worker/.dev.vars` (no se sube al repositorio) con `ADMIN_TOKEN=…`, `PIPELINE_TOKEN=…`, `IP_KEY=…` y `TURNSTILE=no`, que desactiva Turnstile solo en su equipo. Cloudflare publica claves de prueba de Turnstile (https://developers.cloudflare.com/turnstile/troubleshooting/testing/), pero el Worker comprueba además el dominio donde se resolvió el desafío. Luego `npx wrangler d1 execute observatorio-reportes --local --file schema.sql` y `npx wrangler dev`.
- Las listas cerradas de `src/listas.js` deben coincidir con `pipeline/config/reportes.yml`; `tests/test_reportes.py` lo comprueba.
