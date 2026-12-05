# Pestaña «Reportar»: reportes ciudadanos revisados

Observatorio Río Piura · investigación y decisiones del 5-dic-2026 (D50). Las fuentes se consultaron el 5-dic-2026, salvo que se indique otra fecha. Lo que no tiene fuente confirmada va como «sin dato verificado»; las opiniones, como «lectura propia». Este documento reemplaza al borrador de propuesta del mismo día: el canal recomendado allí (formulario que se envía por WhatsApp) no es el que eligió Luis.

## 0. Lo esencial

1. En Piura ya existen canales de reporte ciudadano, pero ninguno es un canal de emergencia: el formulario «Reporta tu emergencia» de Yape (Midagri) y FenReport (iniciativa vecinal). Ante peligro inmediato, el observatorio deriva al 116, 105, 115 y 106.
2. Nadie más registra qué pasó, dónde y con cuánta agua venía el río. La pestaña es un registro revisado («Cuéntenos qué pasó en su zona»), con demora, no un mapa de emergencias en vivo.
3. **Canal (decisión de Luis):** formulario anónimo propio. Un Cloudflare Worker recibe el reporte y la foto, sin nombre ni teléfono; D1 guarda los reportes, R2 las fotos y Turnstile filtra robots. Luis crea la cuenta y despliega (`worker/README.md`).
4. **Enfoque:** Luis revisa dos veces al día. Lo aprobado se publica sin datos personales, con ubicación aproximada (celda de 0,005°, unos 550 m), 48 horas en «Reportes revisados» junto al caudal del río a esa hora, y queda en el archivo abierto de la temporada.
5. **Fotos:** se publican después de revisarlas, cada una por separado del reporte, sin metadatos.
6. **Apertura:** todo está construido y oculto. La página se enlaza solo cuando `pipeline/config/reportes.yml` dice `abierto: true` y están completos los datos de §8.

## 1. Proyectos de referencia

| Proyecto | Cómo se reporta | Profundidad | Revisión | Tiempo visible | Privacidad |
|---|---|---|---|---|---|
| PetaBencana (Indonesia) | Bot de WhatsApp o Telegram que envía una tarjeta web de un solo uso | Deslizador de 1 a 195 cm; bandas < 70, 70-150 y 150 cm | No confirma los reportes; la autoridad carga una capa aparte | 1 h por defecto | Sin registro |
| mPING (NOAA) | App sin cuenta | 4 niveles según el impacto | Sin filtro previo | 4 h | Anónimo |
| Ushahidi | Web, SMS y redes | — | Publicado, en revisión o archivado | — | Oculta al autor; ubicación redondeada a 0,1 km |
| SIATA SATC (Medellín) | Líderes registrados, por teléfono y WhatsApp | La comunidad verifica en el sitio | Red cerrada | — | — |
| CEMADEN (Brasil) | Escuelas con app; emergencias al 199 | Altura del agua en el río | sin dato verificado | — | — |
| FenReport (Piura, 2026) | Web: qué pasa, foto y ubicación | — | «no verificadas» | Pedidos de ayuda: 72 h | Ubicación a ~100 m |
| Yape «Reporta tu emergencia» (Midagri, 2026) | Formulario dentro de la app Yape | — | Va al Comando FEN; a INDECI y COEN «cuando corresponda» | No se publica | Consolidado «sin datos personales» |

Fuentes:
- PetaBencana: https://raw.githubusercontent.com/urbanriskmap/cognicity-cards/master/deployment_specific/pb/locales/en.js ; https://raw.githubusercontent.com/urbanriskmap/cognicity-cards/master/src/routes/cards/depth/depth.js ; https://docs.petabencana.id/master-1/general/supported-hazards ; https://raw.githubusercontent.com/urbanriskmap/cognicity-server/master/src/config.js (ventana 3600 s; la documentación dice «last 3 hour»: https://docs.petabencana.id/master-1/routes/crowdsourced-reports.md, contradicción sin resolver).
- mPING: https://inside.nssl.noaa.gov/nsslnews/?p=3333 ; https://mping.ou.edu/ (últimas 4 h).
- Ushahidi: https://docs.ushahidi.com/platform-user-manual/6.-managing-data-in-your-deployment/6.5-publishing-posts ; https://docs.ushahidi.com/platform-user-manual/legacy/3.-configuring-your-deployment/3.3-surveys
- ISeeChange (Gentilly): https://thrivingearthexchange.org/project/new-orleans-la/ («over 158 trouble spots», trabajo «time intensive»).
- SIATA SATC: https://siata.gov.co/SATC/SATC.pdf
- CEMADEN: https://agencia.fapesp.br/37640 ; Porto Alegre 199: https://prefeitura.poa.br/carta-de-servicos/risco-hidrologico-alagamento-enxurrada-e-enchente-emergencia-ligue-para-o
- Valle del Ahr: Hoffmann et al. 2026, https://nhess.copernicus.org/articles/26/1795/2026/nhess-26-1795-2026.html
- FenReport: https://fenreport.netlify.app/ ; https://infomercado.pe/norte-tech-solidario-plataformas-digitales-lluvias-piura/
- Yape/Midagri: https://elcomercio.pe/economia/yape-lanzo-una-herramienta-para-reportar-emergencias-por-el-nino-desde-la-aplicacion-noticia/ ; https://elperuano.pe/noticia/308731-midagri-y-yape-se-unen-para-que-ciudadanos-reporten-emergencias-ante-fenomeno-el-nino (ruta: «Siempre Listos» → «Reporta tu emergencia»; términos: «no constituirá un canal oficial de reporte de emergencias»).
- App «ALERTA INDECI»: https://play.google.com/store/apps/details?id=pe.gob.indeci.alerta_indeci (v1.0.0, 18-nov-2026, «10+» descargas, soporte en gmail.com; sin anuncio oficial de INDECI: no enlazar).
- COER Piura: sin teléfono verificado; coer.regionpiura.gob.pe no resolvía el 5-dic-2026.
- INDECI, Reporte Complementario N.º 16696 (Catacaos, 30-nov-2026), visto solo en el buscador: https://portal.indeci.gob.pe/wp-content/uploads/2026/11/REPORTE-COMPLEMENTARIO-N.%C2%BA-16696-30NOV2026-LLUVIAS-INTENSAS-EN-EL-DISTRITO-DE-CATACAOS-PIURA-4.pdf
- Soluciones Prácticas, SAT en Castilla, Veintiséis de Octubre y Chulucanas: https://latam.practicalaction.org/publicaciones/el-sistema-de-alerta-temprana-de-comunidades-vulnerables-para-inundaciones-en-piura/ (no incluye el Bajo Piura; si sigue activo: sin dato verificado).

Qué se llevó el observatorio, y dónde quedó:
- Profundidad referida al cuerpo, con centímetros aproximados y pocas bandas (PetaBencana; https://ar5iv.labs.arxiv.org/html/2007.06749): campo «¿Hasta dónde llega el agua?».
- Tipo de caso según el impacto (mPING), con «En mi zona no hay agua» (ISeeChange): campo «¿Qué vio?».
- Un punto de referencia obligatorio (Porto Alegre): «Lugar de referencia».
- Estados privados y públicos (Ushahidi), con la confirmación oficial aparte (PetaBencana): estados `recibido` → `publicado` → `confirmado`, y `descartado`.
- Autor oculto y ubicación redondeada (Ushahidi, FenReport): sin nombre ni teléfono; celda de 0,005°.
- Decir siempre que no es canal de emergencia (FenReport, Yape, 199): recuadro de urgencias arriba de todo.
- Para más adelante: una red cerrada de vigías en puntos fijos con reglas virtuales (SIATA, CrowdWater); Soluciones Prácticas podría ser socio.

## 2. Canales

| Opción | Costo | Cuenta de Luis | Quien reporta | Anonimato | 3G / sin conexión | Foto / GPS | Moderación y paso al repo | Atadura |
|---|---|---|---|---|---|---|---|---|
| a) Formulario propio + wa.me | Gratis, salvo el chip | WhatsApp Business, número exclusivo | Necesita WhatsApp | No: Luis ve el número | Página de pocos KB | Foto adjunta en el chat; GPS redondeado en el navegador | Manual: hoja privada → pipeline | Baja |
| b) KoboToolbox | Gratis solo para ONG, Estado o universidades; uso personal: US$ 25/mes | Kobo | Sin cuenta si se activa | Sin login | Enlace «Online-Offline» | Sí, hasta 10 MB | Estado de validación; API v2 | Baja |
| c) Google Forms | Gratis | Google | Cuenta de Google si hay foto | No | sin dato | Foto solo con sesión | Sin estados | Alta |
| d1) Formspree | 50 envíos/mes; sin archivos gratis | Formspree | No | sin dato | No | Fotos solo de pago | sin dato | Media |
| d2) Netlify Forms | Gratis | Netlify; obliga a alojar ahí | No | Guarda la IP | No | 8 MB | Sin estados | Alta |
| **d3) Cloudflare Worker + D1 + R2 + Turnstile** | Gratis dentro de límites | Cloudflare | No | Lo define el código | Programable | Sí | Hay que programarla | Baja-media |
| e1) Bot de Telegram | Gratis | Telegram | Telegram | El bot no ve el teléfono | La app | Sí | Hay que programarla | Media |
| e2) WhatsApp Cloud API | Cobro por mensaje | Portafolio de negocio en Meta | WhatsApp | No | La app | Sí | Hay que programarla | Alta |
| f) Epicollect5 | Gratis | Epicollect | En la web necesita cuenta | No | App | Sí | sin dato | Baja |

Fuentes: https://faq.whatsapp.com/5913398998672934 ; https://blog.whatsapp.com/its-time-to-reserve-your-whatsapp-username?lang=en ; https://www.whatsappbusiness.com/products/business-app-features/ ; https://faq.whatsapp.com/1791149784551042/?cms_platform=android ; https://www.whatsapp.com/legal/terms-of-service ; WhatsApp 98,6 % (Erestel 2025, OSIPTEL): https://mobiletime.la/?p=815881 ; Kobo: https://www.kobotoolbox.org/pricing/ , https://support.kobotoolbox.org/data_through_webforms.html , https://support.kobotoolbox.org/photo_audio_video_file.html , https://support.kobotoolbox.org/data_storage.html ; Google Forms: https://support.google.com/docs/answer/7322334?hl=en ; Formspree: https://formspree.io/plans ; Netlify: https://docs.netlify.com/manage/forms/setup/ , https://answers.netlify.com/t/forms-are-collecting-ip-address-can-we-turn-off/11690 ; Cloudflare: https://developers.cloudflare.com/workers/platform/pricing/ , https://developers.cloudflare.com/d1/platform/pricing/ , https://developers.cloudflare.com/r2/pricing/ , https://developers.cloudflare.com/turnstile/plans/ ; Telegram: https://core.telegram.org/bots/api ; WhatsApp Cloud API: https://developers.facebook.com/docs/whatsapp/pricing , https://www.whatsapp.com/legal/business-terms ; Epicollect5: https://docs.epicollect.net/web-application/web-link-to-add-entries , https://docs.epicollect.net/extra/faq

**Decisión de Luis (5-dic-2026): opción (d3).** La investigación recomendaba (a) para el piloto. Lo que pesa a favor de (d3):
- Luis no recibe números de teléfono: no hay datos de contacto que custodiar ni chip exclusivo que perder.
- No hay transcripción manual: el reporte llega con sus campos y pasa al pipeline solo.
- La foto llega sin metadatos, y su revisión es un paso propio.
- Quien reporta no necesita WhatsApp ni ninguna cuenta.

Lo que cuesta: un Worker que hay que mantener (unas 1 200 líneas sin dependencias, la mitad para la moderación, con 43 tests), una cuenta de Cloudflare a nombre de Luis y datos guardados fuera del Perú. La página sigue siendo estática; si el Worker cae, el resto del sitio no cambia y el formulario guarda el reporte en el teléfono (principio 3). El Worker no depende de GitHub Pages: el sitio puede migrar sin tocarlo (principio 7).

Límites gratuitos de Cloudflare (Workers, D1, R2, Turnstile), consultados el 5-dic-2026: `worker/README.md`, «Qué es gratis y hasta dónde».

### 2.1 Ley 29733 (lectura práctica, no es asesoría legal)

- Reglamento vigente: D.S. 016-2024-JUS, publicado el 30-nov-2024, rige desde el 31-mar-2025 (https://www.gob.pe/8060-inscribir-banco-de-datos-en-el-registro-nacional-de-proteccion-de-datos-personales ; https://www.elperuano.pe/noticia/266995-minjusdh-el-lunes-31-regira-nuevo-reglamento-de-ley ; texto: https://cdn.www.gob.pe/uploads/document/file/7756037/6554453-reglamento-de-la-ley-n-29733.pdf).
- Se aplica a personas naturales (art. IV.2); excepción solo para fines «exclusivamente domésticos, personales o relacionados con su vida privada o familiar» (art. V.1.1; Ley, art. 3.1).
- Dato personal: información fotográfica, de localización e identificadores en línea (art. III.4).
- Consentimiento libre, previo, expreso, inequívoco e informado (art. 2); un clic vale (art. 5.1.3); informar al menos diez cosas (art. 6.1); probarlo (art. 9); revocación simple y gratis (art. 10.4).
- Datos disociados no requieren consentimiento (Ley, art. 14.8).
- Inscripción del banco de datos: obligatoria para personas naturales (art. 42.1), gratis (art. 43.3), aprobación automática (art. 45.2), en línea en el SIPDP.
- Flujo transfronterizo si los datos quedan fuera del Perú (art. 21.2).
- Seguridad: control de acceso y autenticación (art. 46).
- Consultas ANPD: (01) 204 8020, anexo 2410; registropdp@minjus.gob.pe.

Cómo lo atiende el diseño (lectura propia):
- **Datos mínimos.** El formulario no pide nombre, teléfono, correo ni documento. La IP no se guarda: solo una huella SHA-256 con una sal al azar que cambia cada día y se borra al día siguiente; las huellas se borran a las 24 horas. Aun así, una foto o un texto libre pueden traer datos personales: por eso cada uno se revisa antes de publicarse.
- **Consentimiento informado (art. 6.1).** Casilla obligatoria con un texto corto (responsable, finalidad, qué se publica y qué no, dónde y cuánto tiempo se guarda, cómo pedir el borrado, inscripción ante la ANPD) y la sección «Cómo usamos sus datos» en la misma página, con los datos obligatorios y opcionales, quién los ve, el proveedor fuera del Perú y los derechos.
- **Prueba (art. 9).** Cada reporte guarda la versión del texto aceptado (`version_condiciones`) y la hora de envío.
- **Revocación (art. 10.4).** Con el código privado del reporte (por ejemplo, R-7K2Q), por el contacto que se publique. El código no se publica nunca: es lo que prueba que la persona hizo el reporte.
- **Flujo transfronterizo (art. 21.2).** Se informa en el consentimiento: los datos quedan en Cloudflare, fuera del Perú.
- **Seguridad (art. 46).** La moderación pide un token largo, comparado en tiempo constante; el token del laptop solo puede leer lo publicado.
- **Lo publicado está disociado.** Sin código, sin texto sin revisar, con ubicación de 550 m y fotos revisadas. Eso es lo que queda después de la fecha de borrado.

Dudas abiertas:
- Si un formulario anónimo, que igual recibe fotos y texto libre, obliga a inscribir el banco de datos (sin dato verificado). La página no se abre hasta que Luis decida: código de inscripción o «no aplica» en `reportes.yml`.
- La Ley (art. 18) pide informar la identidad y el domicilio del titular del banco. La página da el nombre y un contacto; falta decidir qué domicilio se informa (lectura propia; sin dato verificado sobre si basta un domicilio electrónico).

## 3. La página (`site/reportar.html`, `site/js/reportar.js`)

Una sola página, sin librerías, armada con la cabecera y el pie comunes. No carga `app.js`.

**Recuadro de urgencias, arriba de todo.** «¿Hay personas en peligro ahora? Llame:» y los teléfonos 116 (Bomberos), 105 (Policía Nacional), 115 (Defensa Civil) y 106 (SAMU), tomados de `contacts.yml` en el armado, en el orden de `telefonos_urgencia`. Debajo: «Este formulario no pide ayuda ni la envía. Lo revisa una sola persona, dos veces al día.»

**Título e introducción.** «Cuéntenos qué pasó en su zona». Para qué sirve, que se publica un resumen sin nombre ni teléfono, y «No entre al agua para medir ni para tomar una foto» (INDECI: https://www.gob.pe/institucion/indeci/noticias/1449826).

**Campos.** Las listas cerradas están en `reportes.yml` y deben coincidir con `worker/src/listas.js` (un test lo comprueba).
- ¿Qué vio? (obligatorio): calle o camino con agua de lluvia · el río o un dren se salió · una quebrada bajó con agua o lodo · agua dentro de casas · camino o puente cortado · desagüe o buzón que rebalsa · en mi zona no hay agua · otra cosa.
- ¿Hasta dónde llega el agua? (obligatorio, salvo «en mi zona no hay agua»): ya bajó · hasta el tobillo (menos de 20 cm) · hasta la rodilla (unos 50 cm) · hasta la cintura (cerca de 1 m) · más arriba de la cintura (más de 1 m) · no sé. La página dice que los centímetros son aproximados, para una persona adulta, y que los fija el observatorio.
- ¿El agua sube o baja? (opcional).
- Distrito (obligatorio): ciudad de Piura, Bajo Piura y Bajo Chira, agrupados, y «Otro distrito».
- Lugar de referencia (obligatorio, hasta 120 caracteres): «No escriba el número de su casa».
- Ubicación aproximada (opcional, con botón): el teléfono redondea a 0,005° antes de guardarla en el formulario; la posición exacta no se guarda en ninguna parte. Fuera de la región Piura no se agrega.
- ¿Cuándo lo vio? (obligatorio): fecha y hora de Perú, con la hora actual ya puesta. Hasta 7 días atrás.
- ¿Algo más que quiera contar? (opcional, hasta 280 caracteres, con contador).
- Foto (opcional): `accept="image/*"`. El navegador la reduce con canvas (lado mayor de 1 280 px como máximo, JPEG de calidad 0,7), lo que además borra los metadatos; el archivo original no se envía. El texto pide que se vea el agua y algo que sirva de medida, y evitar caras, niños y placas.
- Consentimiento (casilla obligatoria): ver §2.1.

**Contra robots.** Un campo trampa oculto, siempre. Turnstile solo si `reportes.yml` trae la clave del sitio, cargado cuando la persona empieza a llenar el formulario (no al abrir la página), en modo «solo si hace falta interactuar».

**Envío.** `fetch` multipart al `endpoint` de `reportes.yml`. Si no hay señal o el servidor falla, el reporte queda guardado en el teléfono (`localStorage`, hasta tres) y se reintenta al volver la señal o con «Enviar ahora». Si la foto no cabe en la memoria del navegador, se guarda sin ella y se dice. Al terminar: el código del reporte, que se revisa dos veces al día, que lo publicado aparece abajo sin datos personales, que no se responde cada reporte y los teléfonos de urgencia.

**Errores.** Mensaje junto a cada campo, resumen arriba con enlaces a los campos y foco en el resumen. Los errores no usan amarillo, naranja ni rojo.

**Sin JavaScript.** El botón queda desactivado y un aviso dice que hace falta JavaScript para enviar, con los teléfonos de urgencia (el recuadro de arriba se ve igual).

**Reportes revisados de las últimas 48 horas.** Se leen de `data/reportes/recientes.json`: tipo, profundidad, si sube o baja, distrito y lugar de referencia (corregido por Luis), el texto corregido si lo hay, «visto hace X h» con fecha y hora, el caudal de la estación de referencia a esa hora y el máximo de las 48 horas previas (con «Fuente: SENAMHI»), la foto aprobada (carga diferida, con texto alternativo) y, si corresponde, «Confirmado por una autoridad» con el enlace. Cada reporte lleva «Reporte ciudadano revisado por el observatorio. No es información oficial.» Color neutro; sin «alerta», «alarma» ni «evacuar». Sin reportes: una línea que lo dice.

## 4. Flujo completo

```
teléfono ──POST /reportes──▶ Worker ──▶ D1 (reporte, estado «recibido») + R2 (foto sin metadatos, «pendiente»)
                                 │
Luis, 2 veces al día ──/admin──▶ publicar · descartar · aprobar o rechazar la foto · confirmar · borrar
                                 │
laptop, cada hora (run.py) ──GET /admin/api/publicados──▶ data/reportes/ ──commit──▶ GitHub Pages
```

1. **Recepción.** El Worker valida cada campo contra las listas cerradas y los largos máximos, revisa el campo trampa, verifica Turnstile si hay secreto, aplica el límite por hora (8 envíos por conexión, configurable), vuelve a redondear la ubicación, quita los segmentos APP0-APP15 y los comentarios del JPEG (o los bloques de texto y EXIF del PNG; rechaza otros formatos y lo que pase de 3 MB) y guarda el reporte como `recibido`. Responde con un código privado de cuatro caracteres sin letras que se confunden. Solo acepta envíos desde los orígenes de `ALLOWED_ORIGINS`.
2. **Moderación.** En `/admin` (español llano, usable en el celular), con la lista de chequeo: se entiende; el lugar existe; coincide con la lluvia, el caudal o con reportes cercanos; no tiene datos personales; no es duplicado. Luis corrige el lugar y el texto que se publican, decide si se muestra la ubicación (si en la celda hay una sola vivienda, solo el caserío) y aprueba o rechaza la foto aparte. Una foto rechazada se borra en el acto.
3. **Estados.** `recibido` → `publicado` → `confirmado` (con enlace a la fuente oficial); cualquiera de ellos → `descartado`; `descartado` → `recibido`. Solo `publicado` y `confirmado` se ven.
4. **Publicación.** El pipeline baja lo publicado con un token que solo lee (`PIPELINE_TOKEN`). Vuelve a guardar cada foto aprobada con Pillow, sin metadatos (tercera barrera). Agrega el caudal de la estación de referencia en la hora entera más cercana a la hora vista y el máximo de las 48 horas previas, desde `data/history/`. Escribe `data/reportes/temporada-2026-2027.csv`, `recientes.json` y `fotos/`. Si faltan las variables de entorno o el Worker no responde, lo anota en el registro y sigue con lo guardado.
5. **Retiro y borrado.** Un reporte retirado o borrado después de publicado queda anotado por su número público (sin ningún otro dato) y el pipeline lo saca del archivo y borra su foto en la corrida siguiente.
6. **Fin de temporada.** Desde `FECHA_BORRADO`, el Worker deja de recibir y borra todos los datos crudos cada hora. Lo publicado queda en el repositorio.

## 5. Qué se guarda, dónde y cuánto tiempo

| Dato | Dónde | Quién lo ve | Hasta cuándo |
|---|---|---|---|
| Reporte tal como se envió (lugar y texto sin revisar, celda, hora, versión del consentimiento) | D1, Cloudflare, fuera del Perú | Luis | `fecha_borrado` (propuesta: 31-may-2027) |
| Foto pendiente o aprobada, sin metadatos | R2, Cloudflare | Luis | `fecha_borrado`; la rechazada se borra al rechazarla |
| Código privado del reporte | D1 y el teléfono de quien reportó | Luis y la persona | `fecha_borrado` |
| Huella de la IP (SHA-256 con sal diaria) | D1 | Nadie la consulta | 24 horas; la sal, hasta el día siguiente |
| Reporte publicado, foto aprobada y caudal | Repositorio y sitio (CC BY 4.0) | Público | Archivo abierto de la temporada |
| Reporte guardado sin enviar | `localStorage` del teléfono de quien reporta | Esa persona | Hasta que se envíe o lo borre |

Cloudflare, como proveedor, procesa la IP para entregar cada solicitud; el Worker no la guarda.

## 6. Publicación

- `data/reportes/temporada-2026-2027.csv` (CC BY 4.0): `id`, `hora_observada`, `hora_publicada`, `estado`, `tipo`, `profundidad`, `tendencia`, `distrito`, `lugar_referencia`, `nota`, `lat_celda`, `lon_celda`, `estacion_ref`, `estacion_nombre`, `caudal_hora_m3s`, `caudal_hora_dato`, `caudal_max_48h_m3s`, `foto`, `fuente_oficial_url`. Detalle en `data/schema.md` §4.
- Estación de referencia: Puente Eguiguren (`210503`) para la ciudad y el Bajo Piura; Puente Simón Rodríguez (`47E0B1DE`) para el Bajo Chira; ninguna para «Otro distrito».
- El caudal es contexto: la página dice que no quiere decir que el río haya causado lo reportado.
- Fuera del boletín de WhatsApp.
- Quedó fuera por ahora (estaba en la propuesta): la lluvia de 24 horas de la estación cercana y el aviso de SENAMHI vigente a esa hora.

## 7. Riesgos y mitigaciones

- **Pedidos de ayuda.** Recuadro de teléfonos arriba de todo; la confirmación del envío repite los teléfonos; nadie promete respuesta.
- **Bromas, fotos viejas o de otro lugar.** Nada se publica sin revisión; la hora vista solo puede ir hasta 7 días atrás.
- **Pánico.** Sin colores de SENAMHI ni palabras de alerta; ventana de 48 horas; fuera del boletín.
- **Robots y abuso.** Campo trampa, Turnstile y límite por hora. En el campo muchas personas comparten la IP del operador: el límite es por conexión, no por persona, y se puede subir (`LIMITE_POR_HORA`).
- **Luis desbordado.** Dos rondas al día; lo que no se revisa no se publica; los reportes vistos hace más de 48 horas ya no salen en la lista, aunque sí en el archivo si se publican.
- **Fotos de terceros.** Revisión de cada foto aparte; la rechazada se borra.
- **Ubicación de viviendas.** Celda de 550 m; Luis puede ocultarla.
- **Sin señal.** El reporte queda en el teléfono y se reintenta.
- **Worker caído o límite gratuito superado.** El formulario lo trata como falta de señal; el resto del sitio no cambia; el pipeline sigue con lo guardado.
- **Token filtrado.** Se cambia con `wrangler secret put`; el del laptop no puede modificar nada.
- **Lo retirado sigue en el historial de git.** Un reporte o una foto que se retira después de publicada sale del sitio y de los archivos actuales, pero queda en el historial del repositorio público. Mitigación: revisar con cuidado antes de publicar. Si hiciera falta borrar de verdad, hay que reescribir el historial o, más adelante, guardar las fotos publicadas fuera de git (por ejemplo, en un depósito R2 público). Pendiente de decidir.

## 8. Lo que falta para abrir

La página está en el sitio armado, sin enlaces y con `noindex`. Se abre cuando esto esté hecho:

1. Cuenta de Cloudflare y Worker desplegado (`worker/README.md`, pasos 1 a 12).
2. Widget de Turnstile: clave del sitio en `reportes.yml` (`turnstile_site_key`) y clave secreta en el Worker.
3. `endpoint` en `reportes.yml`.
4. Variables de entorno del laptop (`OBSERVATORIO_REPORTES_URL`, `OBSERVATORIO_REPORTES_TOKEN`).
5. Contacto público para pedir el borrado de un reporte (`contacto_borrado`). El correo público del proyecto no está decidido (D04); no usar el personal de Luis.
6. Decisión sobre la inscripción ante la ANPD (`anpd`: código o «no aplica») y sobre el domicilio que se informa (§2.1).
7. Fecha de borrado de los datos crudos (`fecha_borrado` en `reportes.yml` y `FECHA_BORRADO` en `wrangler.toml`; propuesta: 31-may-2027).
8. Prueba completa con el Worker real (`worker/README.md`, paso 15) y en un teléfono con 3G.
9. `abierto: true`. El armado comprueba los puntos 2, 3, 5, 6 y 7 y, si falta alguno, deja la página cerrada y lo dice; un test falla si `abierto` es verdadero sin ellos.

## 9. Pendientes que no impiden abrir

- Mostrar los reportes del archivo en «Qué pasó en cada zona» (`impactos.html`), por zona y con su caudal.
- Decidir si se enlaza Yape «Reporta tu emergencia», con su advertencia de que no es un canal oficial de emergencias.
- Lluvia de 24 horas y aviso vigente de SENAMHI en el archivo de reportes (§6).
- Una franja «Recepción en pausa» para cuando Luis no pueda revisar.
- Red cerrada de vigías con reglas virtuales en puntos fijos del Bajo Piura (§1).
