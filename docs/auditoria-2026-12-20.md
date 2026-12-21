# Auditoría integral del Observatorio Río Piura — 20 de diciembre de 2026

Versión revisada: commit `3ab214c` (datos de las 10:24 del 20 de diciembre). El sitio publicado coincidía con ese commit a las 11:04.

## Cómo se hizo

Cinco agentes revisaron en paralelo una copia local del sitio, construida con `pipeline/build_site.py`: funcionamiento (15 páginas en escritorio y celular), coherencia de datos, comprensión, accesibilidad y rendimiento, y confiabilidad del pipeline. Después se reprodujeron aparte los hallazgos principales y se revisó el sitio publicado. Cada hallazgo indica si fue **reproducido** en esa segunda pasada o si es **reporte del agente** sin segunda comprobación.

## Veredicto

El sitio no necesita rehacerse. Con dato fresco es fiel a sus archivos, no tiene errores de JavaScript, enlaces rotos ni desbordes, y las 600 pruebas automáticas pasan (342 de Python, 205 del sitio y 53 del worker; reproducido). Los problemas están en tres lugares: lo que el sitio afirma cuando pasa el tiempo y el dato no se renueva, la frecuencia real de actualización y unos pocos textos que se prestan a una lectura equivocada.

## A. Pueden llevar a una decisión equivocada

### A1. Mi zona dice que no hay zonas de quebradas cuando el aviso acaba de vencer — crítico, reproducido
- Con los datos reales de las 10:24 y el reloj a las 13:10, `mi-zona.html#lugar=marcavelica` muestra «SIN ZONAS · El aviso de SENAMHI no marca zonas en Marcavelica». El aviso que venció a las 13:00 marcaba 22 zonas, 5 de nivel 4.
- Ocurre todos los días entre las 13:00 y la siguiente corrida que traiga el aviso nuevo, y durante horas si el equipo está apagado.
- Origen: `site/js/mi-zona.js:277`.
- Arreglo: con aviso vencido, decir «El aviso venció hoy a las 13:00. El último marcaba 22 zonas (nivel 4). Todavía no tenemos el nuevo».

### A2. Quebradas afirma que no hay aviso nuevo sin haberlo consultado — alto, reproducido
- A las 13:10 con datos de las 10:24: «El aviso de activación de quebradas de SENAMHI venció hoy a las 13:00 y no hay uno nuevo. Consultado a las 10:24». En la portada la tarjeta de quebradas desaparece sin explicación.
- Origen: `site/js/quebradas.js:82`; revisar también `site/js/principal.js:475`.
- Arreglo: si la consulta es anterior al vencimiento, decir «venció; todavía no consultamos el siguiente».

### A3. La vigencia de los avisos de lluvia no se recalcula con el reloj — alto, reproducido
- Reloj en 21 dic 00:30 con datos generados a las 23:24 (sin recuadro de desactualizado): Avisos muestra «N.° 522 · nivel extremo · Vigente hasta el 20 dic» y deja el N.° 529, que ya rige, bajo «Próximos · Todavía no rigen». A la misma hora Lluvia y Mi zona ya usan el 529.
- Bajo Piura, 30 horas después, sigue con «Aviso de lluvias de SENAMHI, nivel extremo… uno vigente hasta el 20 dic».
- Origen: `site/js/comun.js:1434` y `:975`; `site/js/app.js:577` y `:653-658`. «Vigente» y «próximo» salen del campo `status` del dato.
- Arreglo: clasificar vigente, próximo o vencido con inicio y fin contra el reloj, como ya hace `rainWarningsToday`.

### A4. El titular dice que el caudal sube cuando lleva tres horas bajando — alto, reproducido
- Titular de hoy: «el caudal sube en Puente Ñácara». La serie hizo pico a las 06:00 (220,6 m³/s) y bajó tres horas seguidas hasta 203,6 a las 09:00. La palabra sale solo del cambio neto de 6 horas (+13).
- El caso inverso también ocurre: 250 → 180 → 230 da «bajando» (reporte del agente).
- El mismo titular no dice que el río en la ciudad pasó de 144 m³/s a las 02:00 a 335 a las 08:00, ni que rige un aviso de lluvias de nivel extremo. El boletín de WhatsApp sí trae la oración de la lluvia.
- Origen: `pipeline/transform/derive.py:83-86`; `site/js/comun.js:239-251`.
- Arreglo: si el cambio de 3 horas contradice al de 6, decir «subió y ahora baja»; llevar al titular la oración del aviso de lluvias que ya tiene el boletín; mencionar la ciudad cuando Puente Eguiguren sube.

### A5. La portada comparte por WhatsApp el boletín viejo — alto, reproducido
- Con el reloj 30 horas adelante la página dice «Datos desactualizados: la última actualización fue hace 30 h 6 min», pero el botón envía el boletín de las 10:00 en presente, con «el caudal sube» y «Río Piura en la ciudad: NORMAL».
- Atenuante: el boletín lleva su fecha. El mensaje de Mi zona sí se adapta.
- Origen: `site/js/comun.js:1453-1470`.
- Arreglo: pasados 180 minutos, anteponer «Dato de hace X horas» o desactivar el botón.

### A6. Lluvia y Quebradas no tienen el recuadro de datos desactualizados — alto, reproducido
- A las 30 horas, `lluvia.html` afirma «SENAMHI tiene aviso de lluvias para hoy en 42 de los 65 distritos» y la única señal es la línea pequeña de la cabecera. Las otras siete páginas de datos sí muestran el recuadro.
- En `lluvia.html` el título «Dónde llovió ayer» es fijo: después de la medianoche dice «ayer» con lluvia de anteayer (`site/lluvia.html:43` y `:50`).
- Arreglo: añadir el mismo recuadro y armar el título con la fecha del dato.

## B. Confiabilidad

### B1. El sitio se actualizó en el 44 % de las horas — alto, reproducido
- `data/runs.json`: 200 corridas en 431 horas, del 2 al 20 de diciembre; 189 horas con alguna corrida. Hay 29 cortes de más de 2 horas que suman 269 horas; el más largo, de 24,5 horas (4 al 5 de diciembre). 17 de los 29 empiezan entre las 18:00 y las 06:00.
- Causa: los datos los sube una tarea programada en la laptop del autor (`pipeline/actualizar_local.ps1`); `fetch.yml` solo publica cuando llega un commit. SENAMHI no responde desde los servidores de GitHub (`docs/decisiones.md`, decisión del 30 de noviembre).
- Arreglo: mover la tarea a un equipo siempre encendido con conexión peruana (una mini PC o Raspberry en casa, o un VPS en el Perú). Mientras tanto, impedir la suspensión de la laptop con el cargador puesto.
- La guía de la portada dice «Los datos llegan cada hora». Debe decir que algunas noches el sitio no se actualiza y que hay que mirar la hora del dato.

### B2. La vigilancia avisa solo al autor y por correo — medio, reporte del agente
- `vigilancia.yml` falla si pasan 2 horas sin actualización; el aviso es el correo de GitHub. Si `latest.json` no se puede leer, no avisa. Solo vigila caudales.
- Origen: `pipeline/vigilancia.py:31` y `:141-144`.
- Arreglo: enviar además al teléfono (Telegram o ntfy) y a una segunda persona; fallar si `latest.json` no se lee dos veces seguidas.

### B3. El pipeline no comprueba que SENAMHI devuelva la estación, la variable y la unidad pedidas — alto, reproducido en lectura de código
- `readings_from_hydrogram` toma la unidad de `stations.yml`, no de la respuesta. Si SENAMHI cambiara una estación de caudal a nivel, se publicaría un nivel en metros como m³/s.
- Origen: `pipeline/transform/normalize.py:32-64`.
- Arreglo: lanzar error si código, variable o unidad no coinciden; la estación conserva su último dato.

### B4. Otros riesgos del pipeline — medio, reporte del agente
- Tras una falla de pruebas, el siguiente commit de datos publica el código sin probar (`fetch.yml:33-61`).
- Si el GeoServer no responde, los avisos de ríos anteriores se conservan sin límite de tiempo (`pipeline/run.py:440-442`).
- Una excepción al armar el boletín detiene toda la corrida (`pipeline/run.py:1128-1162`).
- `CLAUDE.md` describe una arquitectura que ya no existe: dice que el pipeline corre en GitHub Actions con cron horario (`CLAUDE.md:110`, `:132`, `:172`). Claude Code lo lee en cada sesión.
- `tests/fixtures/quebradas_2026-12-13.json` contiene el usuario de un analista de SENAMHI en el campo `respons`.

## C. Comprensión

Todos reproducidos, salvo donde se indica.

1. **La guía se abre sola en la primera visita a la portada.** Es un diálogo de tres pantallas que tapa el titular; quien llega por WhatsApp ve la guía antes que el dato (`site/js/ui.js`). Dejar el botón «?» y no abrirla sola.
2. **«Sin dato reciente de La Ardilla» aparece primero en casi todas las páginas**, incluida Mi zona de Catacaos, aunque La Ardilla está en el río Chira. Mostrarlo solo donde corresponde y debajo del veredicto.
3. **Tres conteos distintos de estaciones sin dato en el mismo momento:** 7 en la portada (cuenta Tumbes), 5 en Gráficos por río y 1 en el recuadro.
4. **Bajo Piura dice «nivel extremo» para dos avisos**; Avisos dice que el segundo es de nivel fuerte, y hoy Cura Mori está en nivel 3.
5. **«Nivel 4 en el 51 % del distrito» se lee como probabilidad de lluvia.** Decir «en la mitad del distrito» y aclarar que es territorio, no probabilidad.
6. **«Sin aviso» en Mi zona se lee como «no lloverá».** Lluvia ya dice «Sin aviso por ahora»; usar lo mismo.
7. **Cura Mori: Mi zona dice «San Miguel a 8,5 km» y Lluvia «San Miguel, a 16 km».**
8. **Mi zona de Tambogrande dice «normal, 401 m³/s, estable»** sin decir que está al 80 % del amarillo (reporte del agente).
9. **La ventana de llegada usa 10 a 36 horas y el paréntesis cita «de 14 a 37 horas»** (`pipeline/config/transit.yml:47-54`).
10. **El buscador de Quebradas ofrece homónimos.** «pedregal» devuelve dos centros poblados de Montero y Lalaquiz; Pedregal Grande y Pedregal Chico, de Catacaos, no aparecen. Añadir la opción «no figura en el aviso» (`site/js/quebradas.js:358-379`).
11. **Qué hacer no distingue alerta de alarma**, y el menú «Más» no incluye Glosario ni Fuentes y actualización (reporte del agente).

## D. Accesibilidad y rendimiento

Mediciones del agente en emulación (400 ms de latencia, 50 KB/s, CPU ×4); no hubo segunda comprobación salvo donde se indica.

1. **El veredicto no viene en el HTML.** En la portada el primer pintado llega a 1,9 s y el dato principal a 4,7 s; en las demás páginas de datos, entre 3,9 y 5,5 s. El pipeline ya tiene el texto al construir: escribirlo en el HTML y dejar que JavaScript lo reemplace.
2. **Sin conexión solo abren las páginas ya visitadas.** `que-hacer.html`, con los teléfonos, no se guarda si no se visitó. Guardarla al instalar el service worker (`site/sw.js`; reproducido en lectura de código).
3. **La cabecera se corta con texto al 200 %** (`site/css/style.css:244` y `:252`).
4. **En los mapas de Lluvia y Quebradas los niveles 3 y 4 se distinguen solo por color**, con contraste entre rellenos de 1,6 a 1,9.
5. **La tabla de 72 horas no se puede recorrer con teclado** (`site/rios.html:46`).
6. **Hay texto de 6 a 11 px** en mapas y etiquetas; el caso extremo son los rótulos del mapa de Quebradas, a 6,3 px.
7. **Mi zona descarga `quebradas.json` (68 KB comprimido) también en la lista de lugares**, donde no lo usa.
8. **La portada impresa sale recortada** a una página.

Menores: el valor del gráfico solo se ve con el dedo apoyado; el buscador de Lluvia se reescribe al refrescar; Mi zona cubre 38 lugares y no lo dice; falta una página 404; `reportar.html` pide un archivo que no existe.

## E. Lo que está bien y no hay que tocar

- Valores, estados, porcentajes y tendencias de las 14 estaciones coinciden con `latest.json`. No queda ningún umbral antiguo en el sitio.
- Conteos de quebradas (368 zonas, 879 centros poblados, 155 452 habitantes) y de lluvia (44 y 21 distritos) coinciden con los datos.
- Cero excepciones de JavaScript, cero desbordes y cero enlaces internos rotos en las 15 páginas, en escritorio y celular.
- Con `latest.json` caído o lento, cada página lo dice a los 15 segundos. Sin JavaScript la mayoría muestra algo fechado.
- Con dato viejo, las páginas de río no afirman «NORMAL»: pasan a «sin dato reciente» y a verbos en pasado.
- axe-core: ninguna violación seria o crítica al cargar, en claro y oscuro. Teclado, foco, landmarks y nombres accesibles funcionan.
- MapLibre y uPlot solo se descargan a pedido. No hay scripts que bloqueen.
- En producción las etiquetas para compartir existen y la imagen del boletín pesa 146 KB (reproducido en el sitio publicado).
- El cliente HTTP del pipeline, las escrituras atómicas, el histórico y la comprobación de totales de quebradas contra SENAMHI.
- El worker de reportes ciudadanos: está cerrado, no pide nombre ni teléfono y nada se publica sin moderación.
- Los textos que separan lo medido, lo pronosticado y lo estimado, y la nota de Quebradas para la ciudad y el Bajo Piura.

## F. Lo que no se pudo verificar

- Un celular Android básico, una red 3G real, TalkBack, Safari y el navegador interno de WhatsApp.
- Que los valores coincidan con SENAMHI en el momento: el entorno de prueba no tiene acceso a sus servidores.
- A qué hora publica SENAMHI el aviso de quebradas, es decir, cuánto dura en la práctica el hueco de A1.
- El historial de git, la configuración de GitHub y la tarea programada de Windows.
- Lectores reales: las cuatro personas de la prueba de comprensión son una lectura simulada.
