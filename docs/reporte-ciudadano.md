# Pestaña «Reportar»: reportes ciudadanos revisados

Observatorio Río Piura · investigación y decisiones del 5-dic-2026 (D50). Las fuentes se consultaron el 5-dic-2026, salvo que se indique otra fecha. Lo que no tiene fuente confirmada va como «sin dato verificado»; las opiniones, como «lectura propia». Este documento reemplaza al borrador de propuesta del mismo día: el canal recomendado allí (formulario que se envía por WhatsApp) no es el que eligió Luis. Incluye las correcciones de la revisión de seguridad y privacidad del mismo día (D50).

## 0. Lo esencial

1. En Piura ya existen canales de reporte ciudadano, pero ninguno es un canal de emergencia: el formulario «Reporta tu emergencia» de Yape (Midagri) y FenReport (iniciativa vecinal). Ante peligro inmediato, el observatorio deriva al 116, 105, 115 y 106.
2. Nadie más registra qué pasó, dónde y con cuánta agua venía el río. La pestaña es un registro revisado («Cuéntenos qué pasó en su zona»), con demora, no un mapa de emergencias en vivo.
3. **Canal (decisión de Luis):** formulario anónimo propio. Un Cloudflare Worker recibe el reporte y la foto, sin nombre ni teléfono; D1 guarda los reportes, R2 las fotos y Turnstile filtra robots. Luis crea la cuenta y despliega (`worker/README.md`).
4. **Enfoque:** Luis revisa dos veces al día. Lo aprobado se publica sin datos personales, con ubicación aproximada (celda de 0,005°, unos 550 m), 48 horas en «Reportes revisados» junto al caudal del río a esa hora, y queda en el archivo abierto de la temporada.
5. **Fotos:** se publican después de revisarlas, cada una por separado del reporte, sin metadatos. No van al repositorio: el Worker las sirve mientras el reporte siga publicado y hasta la fecha de borrado. El texto revisado sí queda en el archivo abierto y en su historial público.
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
- Tipo de caso según el impacto (mPING), con «En mi zona no hay inundación» (ISeeChange): campo «¿Qué vio?».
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

Lo que cuesta: un Worker que hay que mantener (unas 1 350 líneas sin dependencias, la mitad para la moderación, con 53 tests), una cuenta de Cloudflare a nombre de Luis y datos guardados fuera del Perú. La página sigue siendo estática; si el Worker cae, el resto del sitio no cambia y el formulario guarda el reporte en el teléfono (principio 3). El Worker no depende de GitHub Pages: el sitio puede migrar sin tocarlo (principio 7).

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
- **Datos mínimos.** El formulario no pide nombre, teléfono, correo ni documento. La IP no se guarda: solo una huella HMAC-SHA256 del día y la conexión (la IPv4, o el prefijo /64 de una IPv6), hecha con una clave secreta (`IP_KEY`) que está en Cloudflare y no en la base, junto con la hora entera y un contador, no el segundo exacto. Sin la clave no se puede probar IP por IP hasta dar con la huella, y la hora no se puede cruzar con la de un reporte. Las huellas se borran a las 24 horas. Aun así, una foto o un texto libre pueden traer datos personales: por eso cada uno se revisa antes de publicarse.
- **Consentimiento informado (art. 6.1).** Casilla obligatoria bajo «Antes de enviar», con un texto corto (responsable, para qué, qué se publica, dónde y hasta cuándo, cómo pedir el borrado) y, plegada en la misma página, la sección «Cómo usamos sus datos»: datos obligatorios y opcionales, ubicación, foto, huella de la conexión, quién los ve, qué se publica y dónde, plazos (con las copias de respaldo), derechos e inscripción ante la ANPD.
- **Prueba (art. 9).** Cada reporte guarda la versión del texto aceptado (`version_condiciones`) y la hora de envío.
- **Revocación (art. 10.4).** Con el código privado del reporte (por ejemplo, R-7K2Q4M: seis caracteres, unos 594 millones de combinaciones), por el contacto que se publique. El código no se publica nunca: es lo que prueba que la persona hizo el reporte. Si se borra un reporte ya publicado, sale del sitio y del archivo de la temporada, y su foto deja de servirse; el texto revisado queda en el historial público del repositorio, y la página lo dice.
- **Flujo transfronterizo (art. 21.2).** Se informa en el consentimiento: los datos quedan en Cloudflare, fuera del Perú.
- **Seguridad (art. 46).** La moderación pide un token largo, comparado en tiempo constante; el token del laptop solo puede leer lo publicado. Las respuestas del Worker llevan `nosniff` y las fotos, además, una política que impide ejecutar nada. Como segunda cerradura opcional, Cloudflare Access sobre `/admin` (`worker/README.md`).
- **Lo publicado está disociado.** Sin código, sin texto sin revisar y con ubicación de 550 m. Eso es lo que queda después de la fecha de borrado; las fotos, no.
- **Copias de respaldo.** D1 guarda el historial de la base 7 días en el plan gratuito y no se puede apagar (https://developers.cloudflare.com/d1/reference/time-travel/): lo borrado desaparece del todo 7 días después. Lo borrado de R2 no se recupera (https://developers.cloudflare.com/r2/objects/delete-objects/). La página lo dice.

Dudas abiertas:
- Si un formulario anónimo, que igual recibe fotos y texto libre, obliga a inscribir el banco de datos (sin dato verificado). La página no se abre hasta que Luis decida: código de inscripción o «no aplica» en `reportes.yml`.
- La Ley (art. 18) pide informar la identidad y el domicilio del titular del banco. La página da el nombre y un contacto; falta decidir qué domicilio se informa (lectura propia; sin dato verificado sobre si basta un domicilio electrónico).

## 3. La página (`site/reportar.html`, `site/js/reportar.js`)

Una sola página, sin librerías, armada con la cabecera y el pie comunes. No carga `app.js`.

**Recuadro de urgencias, arriba de todo.** «¿Hay personas en peligro ahora? Llame:» y los teléfonos 116 (Bomberos), 105 (Policía Nacional), 115 (Defensa Civil) y 106 (SAMU), tomados de `contacts.yml` en el armado, en el orden de `telefonos_urgencia`. Debajo: «Este formulario no sirve para pedir ayuda: nadie lo lee en el momento. Lo revisa una sola persona, normalmente dos veces al día.»

**Título e introducción.** «Cuéntenos qué pasó en su zona». «Si vio agua donde no debería haberla, o si su zona no se inundó, cuéntelo aquí», para qué sirve, y «No entre al agua para medir ni para tomar una foto» (INDECI: https://www.gob.pe/institucion/indeci/noticias/1449826).

**Campos.** Las listas cerradas están en `reportes.yml` y deben coincidir con `worker/src/listas.js` (un test lo comprueba).
- ¿Qué vio? (obligatorio): calle o camino con agua de lluvia · el río o un dren se salió · una quebrada bajó con agua o lodo · agua dentro de casas · camino o puente cortado · desagüe o buzón que rebalsa · en mi zona no hay inundación · otra cosa. («No hay agua», que decía el borrador, en Piura se entiende como corte de agua potable.)
- ¿Hasta dónde llega el agua? (obligatorio, salvo «en mi zona no hay inundación»): ya bajó · hasta el tobillo (menos de 20 cm) · hasta la rodilla (unos 50 cm) · hasta la cintura (cerca de 1 m) · más arriba de la cintura (más de 1 m) · no sé. La página dice que los centímetros son aproximados, para una persona adulta, y que los fija el observatorio.
- ¿El agua sube o baja? (opcional).
- Distrito (obligatorio): ciudad de Piura, Bajo Piura y Bajo Chira, agrupados, y «Otro distrito».
- Lugar de referencia (obligatorio, hasta 120 caracteres): «No escriba el número de su casa».
- Ubicación aproximada (opcional, con botón): el teléfono redondea a 0,005° antes de guardarla en el formulario; la posición exacta no se guarda en ninguna parte. Fuera de la región Piura no se agrega.
- ¿Cuándo lo vio? (obligatorio): fecha y hora de Perú. Mientras la persona no la cambie, se pone la hora actual al enfocar el campo y al enviar (la página pudo quedar abierta horas). Hasta 7 días atrás.
- ¿Algo más que quiera contar? (opcional, hasta 280 caracteres, con contador).
- Foto (opcional): `accept="image/*"`. El navegador la reduce con canvas (lado mayor de 1 280 px como máximo, JPEG de calidad 0,7), lo que además borra los metadatos; el archivo original no se envía. Ayuda: «Que se vea el agua y algo que sirva de medida: un poste, una pared, una puerta. Evite caras, niños y placas. Revisamos cada foto antes de publicarla.»
- Consentimiento, bajo «Antes de enviar» (casilla obligatoria): responsable, para qué, qué se publica, dónde y hasta cuándo (con que lo publicado queda en el archivo abierto y en su historial público) y cómo pedir el borrado; el detalle, en «Cómo usamos sus datos», plegado al final de la página. Ver §2.1.

Los largos máximos y los días hacia atrás están en `reportes.yml` (`limites`) y deben ser los de `worker/src/validar.js` (un test lo comprueba).

**Contra robots.** Un campo trampa oculto, siempre. Turnstile, cargado cuando la persona empieza a llenar el formulario (no al abrir la página), en modo «solo si hace falta interactuar». El Worker exige Turnstile: sin la clave secreta no recibe reportes.

**Envío.** `fetch` multipart al `endpoint` de `reportes.yml`, que debe terminar en `/reportes`. Cada reporte lleva un identificador al azar (`envio_id`): si se pierde la respuesta y el teléfono reintenta, el Worker devuelve el mismo código sin guardar otro reporte. Si no hay señal o el servidor falla, el reporte queda guardado en el teléfono (`localStorage`, hasta tres) y se reintenta al volver la señal, al volver a abrir la página o con «Enviar ahora»; el aviso dice por qué quedó guardado (sin señal, límite por hora o servidor). Los guardados de hace más de 7 días se borran al abrir la página. Si la foto no cabe en la memoria del navegador, se guarda sin ella y se dice. Mientras la persona escribe, los campos de texto y de opciones quedan en `sessionStorage` de esa pestaña, por si la página se recarga. Al terminar: el código del reporte, que se revisa normalmente dos veces al día, que lo publicado aparece abajo sin datos personales, que no se responde cada reporte y los teléfonos de urgencia.

**Errores.** Mensaje junto a cada campo, resumen arriba con enlaces a los campos y foco en el resumen. Los errores no usan amarillo, naranja ni rojo.

**Sin JavaScript.** El formulario y la lista no se muestran; un aviso dice que hace falta JavaScript para enviar, con los teléfonos de urgencia (el recuadro de arriba se ve igual).

**Reportes revisados de las últimas 48 horas.** Se leen de `data/reportes/recientes.json`: tipo, profundidad, si sube o baja, distrito y lugar de referencia (corregido por Luis), el texto corregido si lo hay, «visto hace X h» con fecha y hora, el caudal de la estación de referencia a esa hora y el máximo de las 48 horas previas (con «Fuente: SENAMHI»), la foto aprobada, que se pide al Worker (carga diferida, con texto alternativo; si no carga, «Foto no disponible»), y, si corresponde, «Confirmado por una autoridad» con el enlace. Cada reporte lleva «Reporte ciudadano revisado por el observatorio. No es información oficial.» La lista dice siempre a qué hora se actualizó y avisa si fue hace más de 3 horas. Color neutro; sin «alerta», «alarma» ni «evacuar». Sin reportes: una línea que lo dice.

## 4. Flujo completo

```
teléfono ──POST /reportes──▶ Worker ──▶ D1 (reporte, estado «recibido») + R2 (foto sin metadatos, «pendiente»)
                                 │
Luis, 2 veces al día ──/admin──▶ publicar · descartar · aprobar o rechazar la foto · confirmar · borrar
                                 │
laptop, cada hora (run.py) ──GET /admin/api/publicados──▶ data/reportes/ (texto) ──commit──▶ GitHub Pages
página ──GET /fotos/N.jpg──▶ Worker (la foto aprobada; no pasa por el repositorio)
```

1. **Recepción.** El Worker solo recibe si tiene `IP_KEY` y Turnstile configurados (`GET /` lo muestra) y solo desde los orígenes de `ALLOWED_ORIGINS`. Valida cada campo contra las listas cerradas y los largos máximos y revisa el campo trampa. Si el `envio_id` ya llegó, devuelve el mismo código y no cuenta el envío. Acepta solo fotos JPEG de hasta 1,5 MB y 4 096 px por lado (lee la medida en la cabecera, sin decodificar) y les quita los segmentos APP0-APP15 (salvo APP14 Adobe), los comentarios y lo que venga después del final. Verifica Turnstile y el dominio donde se resolvió. Aplica el límite por hora (20 envíos por conexión, configurable; con CGNAT muchos teléfonos comparten una IPv4). Vuelve a redondear la ubicación y guarda el reporte como `recibido`. Responde con un código privado de seis caracteres sin letras que se confunden.
2. **Moderación.** En `/admin` (español llano, usable en el celular), con la lista de chequeo: se entiende; el lugar existe; coincide con la lluvia, el caudal o con reportes cercanos; no tiene datos personales; no es duplicado. La página propone el lugar tal como llegó: Luis lo corrige, igual que el texto. Si el lugar o el texto tienen números de 3 cifras o más o una arroba, la página pregunta antes de publicar; el Worker no publica números de 7 cifras o más. Luis decide si se muestra la ubicación (si en la celda hay una sola vivienda, solo el caserío) y aprueba o rechaza la foto aparte. Una foto rechazada se borra en el acto. Las fotos se piden al ver cada tarjeta.
3. **Estados.** `recibido` → `publicado` → `confirmado` (con enlace a la fuente oficial); cualquiera de ellos → `descartado`; `descartado` → `recibido` durante 30 días; después, el descartado se borra solo, con su foto. Solo `publicado` y `confirmado` se ven.
4. **Publicación.** El pipeline baja lo publicado con un token que solo lee (`PIPELINE_TOKEN`). Guarda en el laptop una copia de cada foto aprobada, vuelta a guardar con Pillow sin metadatos, en `data/reportes/fotos/{temporada}-{número}.jpg`, fuera de git: sirve para comprobar que es una imagen sana (mira la medida antes de decodificarla) y para conocer su tamaño. Una foto mala se salta sin frenar lo demás. Agrega el caudal de la estación de referencia en la hora entera más cercana a la hora vista y el máximo de las 48 horas previas, desde `data/history/`. Escribe `data/reportes/temporada-2026-2027.csv` y `recientes.json`, con la dirección de cada foto en el Worker. Cada reporte se identifica por temporada y número, para que una temporada no pise a otra. Si faltan las variables de entorno o el Worker no responde, lo anota en el registro y sigue con lo guardado.
5. **Retiro y borrado.** Un reporte retirado o borrado después de publicado queda anotado por su número público y su hora vista (sin ningún otro dato). El Worker deja de servir su foto en el acto; el pipeline lo saca del archivo de su temporada y borra la copia local en la corrida siguiente. El texto revisado queda en el historial de git.
6. **Fin de temporada.** Desde `FECHA_BORRADO`, el Worker deja de recibir y borra cada hora todo lo guardado, también las fotos publicadas; el pipeline borra las copias locales y el armado cierra la pestaña. El texto publicado queda en el repositorio. Para la temporada siguiente no se recrea la base: «Borrar todo» conserva el contador de números.

## 5. Qué se guarda, dónde y cuánto tiempo

| Dato | Dónde | Quién lo ve | Hasta cuándo |
|---|---|---|---|
| Reporte tal como se envió (lugar y texto sin revisar, celda, hora, versión del consentimiento) | D1, Cloudflare, fuera del Perú | Luis | `fecha_borrado` (propuesta: 31-may-2027); descartado: 30 días |
| Foto pendiente | R2, Cloudflare | Luis | Hasta que se apruebe o se rechace (la rechazada se borra en el acto) |
| Foto aprobada de un reporte publicado | R2, servida por el Worker | Público, mientras el reporte siga publicado | `fecha_borrado` |
| Copia local de la foto aprobada | Laptop del observatorio, fuera de git | Luis | Hasta que se retire o hasta `fecha_borrado` |
| Código privado del reporte | D1 y el teléfono de quien reportó | Luis y la persona | `fecha_borrado` |
| Huella de la conexión (HMAC con clave secreta), hora entera y conteo | D1 | Nadie la consulta | 24 horas |
| Copias de respaldo de la base (Time Travel de D1) | Cloudflare | Cloudflare | 7 días más (plan gratuito) |
| Texto publicado y caudal | Repositorio y sitio (CC BY 4.0) | Público | Archivo abierto de la temporada y su historial |
| Reporte guardado sin enviar | `localStorage` del teléfono de quien reporta | Esa persona | Hasta que se envíe, lo borre o pasen 7 días |
| Lo que se va escribiendo | `sessionStorage` de la pestaña | Esa persona | Hasta enviar o cerrar la pestaña |

Cloudflare, como proveedor, procesa la IP para entregar cada solicitud; el Worker no la guarda. Los registros guardados de Cloudflare (Workers Logs) quedan apagados en `wrangler.toml`, porque los Workers nuevos los traen encendidos (https://developers.cloudflare.com/workers/observability/logs/workers-logs/).

## 6. Publicación

- `data/reportes/temporada-2026-2027.csv` (CC BY 4.0): `id`, `hora_observada`, `hora_publicada`, `estado`, `tipo`, `profundidad`, `tendencia`, `distrito`, `lugar_referencia`, `nota`, `lat_celda`, `lon_celda`, `estacion_ref`, `estacion_nombre`, `caudal_hora_m3s`, `caudal_hora_dato`, `caudal_max_48h_m3s`, `foto` («sí» si hubo foto; la foto no entra al archivo), `fuente_oficial_url`. Detalle en `data/schema.md` §4.
- Estación de referencia: Puente Eguiguren (`210503`) para la ciudad y el Bajo Piura; Puente Simón Rodríguez (`47E0B1DE`) para el Bajo Chira; ninguna para «Otro distrito».
- El caudal es contexto: la página dice que no quiere decir que el río haya causado lo reportado.
- Fuera del boletín de WhatsApp.
- Quedó fuera por ahora (estaba en la propuesta): la lluvia de 24 horas de la estación cercana y el aviso de SENAMHI vigente a esa hora.

## 7. Riesgos y mitigaciones

- **Pedidos de ayuda.** Recuadro de teléfonos arriba de todo; la confirmación del envío repite los teléfonos; nadie promete respuesta.
- **Bromas, fotos viejas o de otro lugar.** Nada se publica sin revisión; la hora vista solo puede ir hasta 7 días atrás.
- **Pánico.** Sin colores de SENAMHI ni palabras de alerta; ventana de 48 horas; fuera del boletín.
- **Robots y abuso.** Campo trampa, Turnstile obligatorio (con comprobación del dominio) y límite por hora. En el campo muchas personas comparten la IP del operador (CGNAT): el límite es por conexión, no por persona, es alto (20) y solo frena avalanchas.
- **Reintentos duplicados.** El `envio_id` hace que un reintento devuelva el mismo código.
- **Fotos «bomba».** Una foto liviana que dice medir 60 000 px se rechaza en el Worker por su cabecera; el pipeline vuelve a mirar la medida antes de abrirla y, si una foto falla, sigue con las demás.
- **Datos personales en lo que se publica.** La página de moderación pregunta si hay números o una arroba; el Worker no publica números de 7 cifras o más.
- **Luis desbordado.** Dos rondas al día; lo que no se revisa no se publica; los reportes vistos hace más de 48 horas ya no salen en la lista, aunque sí en el archivo si se publican.
- **Fotos de terceros.** Revisión de cada foto aparte; la rechazada se borra.
- **Ubicación de viviendas.** Celda de 550 m; Luis puede ocultarla.
- **Sin señal.** El reporte queda en el teléfono y se reintenta.
- **Worker caído o límite gratuito superado.** El formulario lo trata como falta de señal; el resto del sitio no cambia; el pipeline sigue con lo guardado.
- **Token filtrado.** Se cambia con `wrangler secret put`; el del laptop no puede modificar nada.
- **Lo retirado sigue en el historial de git.** Las fotos no van al repositorio: el Worker las sirve y deja de hacerlo al retirarlas. El texto revisado de un reporte retirado sale del sitio y del archivo actual, pero queda en el historial del repositorio público; la página lo dice. Mitigación: revisar con cuidado antes de publicar. Si hiciera falta borrarlo de verdad, habría que reescribir el historial.

## 8. Lo que falta para abrir

La página está en el sitio armado, sin enlaces y con `noindex`. Se abre cuando esto esté hecho:

1. Cuenta de Cloudflare y Worker desplegado (`worker/README.md`, pasos 1 a 12), con sus cuatro secretos: `ADMIN_TOKEN`, `PIPELINE_TOKEN`, `IP_KEY` y `TURNSTILE_SECRET`. `GET /` del Worker debe decir «Turnstile: activo» y «Clave de las huellas de conexión: activa».
2. Widget de Turnstile: clave del sitio en `reportes.yml` (`turnstile_site_key`) y clave secreta en el Worker.
3. `endpoint` en `reportes.yml` (https://… terminado en `/reportes`).
4. Variables de entorno del laptop (`OBSERVATORIO_REPORTES_URL`, `OBSERVATORIO_REPORTES_TOKEN`).
5. Contacto público para pedir el borrado de un reporte (`contacto_borrado`). El correo público del proyecto no está decidido (D04); no usar el personal de Luis.
6. Decisión sobre la inscripción ante la ANPD (`anpd`: código o «no aplica») y sobre el domicilio que se informa (§2.1).
7. Fecha de borrado de los datos crudos, la misma en `fecha_borrado` de `reportes.yml` y en `FECHA_BORRADO` de `wrangler.toml` (propuesta: 31-may-2027), desplegada: `GET /` del Worker muestra «Borrado programado».
8. Prueba completa con el Worker real (`worker/README.md`, paso 15) y en un teléfono con 3G.
9. `abierto: true`, con commit y `git push` a mano (la tarea horaria solo sube `data/`). El armado comprueba los puntos 2, 3, 5, 6 y 7, que la fecha de borrado coincida con `wrangler.toml` y que todavía no haya llegado; si algo falta o no cuadra, deja la página cerrada y lo dice. Un test falla si `abierto` es verdadero sin eso.

## 9. Pendientes que no impiden abrir

- Mostrar los reportes del archivo en «Qué pasó en cada zona» (`impactos.html`), por zona y con su caudal.
- Decidir si se enlaza Yape «Reporta tu emergencia», con su advertencia de que no es un canal oficial de emergencias.
- Lluvia de 24 horas y aviso vigente de SENAMHI en el archivo de reportes (§6).
- Una franja «Recepción en pausa» para cuando Luis no pueda revisar.
- Red cerrada de vigías con reglas virtuales en puntos fijos del Bajo Piura (§1).
