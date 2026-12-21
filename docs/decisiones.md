# Registro de decisiones

Formato: fecha · decisión · alternativas · razón. Las decisiones de §12 de CLAUDE.md que tomó Claude Code por defecto, sin consulta, están marcadas **[por confirmar con Luis]**.

## 2026-11-28

**D01. Raíz del proyecto en `C:\60_Observatorio_Rio_Piura\`.**
Alternativa: `C:\Proyectos\observatorio-piura\` (CLAUDE.md §8). Razón: Luis pidió trabajar en esta carpeta. También está fuera de OneDrive y Drive, que era el objetivo de §8.

**D02. Pipeline en Python.** [por confirmar con Luis]
Alternativa: todo en R. Razón: es el valor por defecto de §7. Python cuesta menos en CI y la librería estándar cubre casi todo. El análisis exploratorio queda en R (`analysis/`).

**D03. Tumbes entra como contexto.** [por confirmar con Luis]
Alternativa: excluirlo. Razón: son dos consultas más por hora y el archivo histórico no se puede reconstruir después sin costo. En el sitio aparece plegado, al final, y no entra en el boletín.

**D04. Contacto del User-Agent: la URL del repositorio.** [por confirmar con Luis]
Alternativa: el correo personal de Luis. Razón: el contacto público está pendiente (§12) y un correo publicado no se puede retirar. Se configura con la variable `OBSERVATORIO_CONTACT` sin tocar código.

**D05. Dependencias: requests, pydantic, PyYAML, tzdata y Pillow.**
- requests: sesión con keep-alive. El servidor de SENAMHI pide renegociación TLS en cada conexión, así que conviene reutilizarla. También da timeouts claros. `urllib` alcanzaría, pero con más código propio.
- pydantic: valida `latest.json` antes de escribirlo (§11).
- PyYAML: `stations.yml`, `historical_peaks.yml` y `transit.yml`.
- tzdata: en Windows, `zoneinfo` no trae la base de zonas horarias.
- Pillow: boletín en PNG.
No se usa pandas en el pipeline: el módulo `csv` alcanza.

**D06. Hidrograma en SVG propio, sin uPlot ni Chart.js.**
Alternativa: uPlot (~45 KB) o Chart.js (~200 KB). Razón: una sola serie con líneas de umbral y cursor caben en unas 120 líneas de JavaScript. No hay CDN ni peso extra, y la página carga mejor con 3G (§2.4).

**D07. Paso de armado `pipeline/build_site.py` → `dist/`.**
Alternativa: servir `site/` y leer `../data/`. Razón: un solo árbol estático que se sube igual a GitHub Pages, Cloudflare, Netlify o un VPS (§2.7). El paso solo copia archivos. Además inserta el boletín de texto en `index.html`, así que sin JavaScript o sin red la página igual muestra el último dato (§2.3). Vista local: `python -m http.server -d dist`.

**D08. El estado sale de comparar el valor con los umbrales oficiales.**
Alternativa: usar el `alertLevel` del mapa de SENAMHI. Razón: §5 define la capa 1 como "caudal actual contra umbrales oficiales". El 28-nov a las 15:00, El Tigre (Tumbes) tenía 684 m³/s, por encima de su umbral amarillo (600), y el mapa de SENAMHI lo marcaba NORMAL. Cuando no coinciden, la tarjeta muestra los dos y lo dice.

**D09. Regla de tendencia.**
"Subiendo" o "bajando" si el cambio en 3 h es mayor o igual que el mayor de: 5 % del valor actual, o 5 m³/s (0,05 m en estaciones de nivel). Si no, "estable". Razón: evita que el ruido en caudales bajos (afluentes con 7-10 m³/s) se lea como crecida. Se etiqueta como estimación del observatorio.

**D10. Contexto diario sin pasar de una consulta por estación por hora.**
Entre las 04:00 y las 06:59, las estaciones en calma (estado normal y sin subir) piden la serie diaria (`type=DAILY`) en lugar de la horaria. No se pierde nada: la siguiente consulta horaria trae otra vez las últimas ~80 h. Las estaciones en alerta o subiendo nunca cambian su consulta horaria.

**D11. Revisiones de SENAMHI: gana el valor nuevo.**
Si SENAMHI corrige una lectura, la fila del CSV se actualiza. El valor anterior queda en el historial de git. Alternativa: guardar una tabla de revisiones; se descartó por ahora porque git ya cumple esa función.

**D12. Recuperación del histórico (backfill).**
La API acepta fechas pasadas en `date` y devuelve ~80 h hacia atrás. Eso contradice lo que se creía ("solo 3 días"). Se recuperó una vez, en serie, con 3 s entre consultas:
1. Ene-may 2026 para las 6 estaciones clave.
2. 15-feb a 30-abr 2023 (ciclón Yaku) para Ñácara, Tambogrande, Simón Rodríguez, La Ardilla y El Ciruelo.
3. 1-set-2026 a hoy para todas las estaciones.

Disponibilidad comprobada: Ñácara tiene datos horarios desde al menos marzo de 2023; Eguiguren no tiene datos en marzo de 2025 pero sí en marzo de 2026. Total: unas 850 consultas en unos 45 minutos (16:29-17:13), una sola vez. Es una excepción documentada a la regla de una consulta por hora, que rige para producción.

**D13. Formato de números: espacio como separador de miles y coma decimal.**
Ejemplos: 1 900 m³/s; 30,8 %. Razón: CLAUDE.md escribe "1 900"; la coma decimal es la norma de Luis para textos públicos. El espacio es no separable para que la cifra no se parta en dos líneas.

**D14. Consulta horaria en el minuto 20.**
SENAMHI publica la lectura de la hora en punto con algunos minutos de demora (a las 15:56 la última era la de las 15:00). El minuto 20 también evita la congestión de Actions en la hora en punto.

**D15. `latest.json` compacto y series redondeadas a 2 decimales.**
Razón: baja de 75 KB a unos 45 KB (unos 10 KB comprimido). Los CSV del histórico guardan el valor con 4 decimales.

**D16. El histórico CSV también se publica en el sitio (`data/history/`).**
Razón: datos abiertos descargables sin clonar el repositorio (§2.6).

**D17. Python 3.14 en el laptop, 3.12 en CI.**
El código no usa nada posterior a 3.11 (`datetime.UTC`). Los tests corren en las dos versiones.

**D18. Corrección de la equivalencia de CLAUDE.md §10 ("1 000 m³/s = 400 piscinas olímpicas por minuto").**
La cuenta da otro número: 1 000 m³/s × 60 s = 60 000 m³ por minuto. Una piscina olímpica tiene 2 500 m³ (50 × 25 × 2 m), así que son 24 piscinas por minuto, una cada 2,5 segundos. El glosario usa la cifra corregida. Falta corregir CLAUDE.md, si Luis está de acuerdo.

**D19. Vista de temporada en un segundo JSON, que se carga al abrirla.**
`data/season.json` (~18 KB) guarda el máximo diario de las estaciones clave desde el 1-set del año hidrológico anterior. La carga inicial sigue siendo un solo JSON (§2.4). Razón: comparar el hoy con marzo de 2026 (Eguiguren llegó a 997 m³/s) da contexto sin cargar las series horarias completas.

**D20. Recomendaciones de prioridad 1 de `docs/benchmarks.md` que se aplicaron:**
- distancia al umbral en m³/s ("faltan 377 m³/s"), además del porcentaje;
- rótulo "datos provisionales de SENAMHI";
- valor en gris cuando el dato tiene más de 3 h;
- primera línea del boletín en negrita de WhatsApp;
- línea final "Próxima actualización".

Quedan pendientes las que necesitan una decisión de Luis o datos verificados: teléfono de emergencia en el boletín, frecuencia del boletín según el nivel y nuevo orden de la plantilla.

**D21. Cortacircuito por servidor en el cliente HTTP.**
Prueba del 28-nov: se simuló una caída total con un proxy inexistente. El pipeline terminó, escribió `latest.json` con lo archivado, marcó las 5 fuentes como fallidas con la hora de su último éxito y conservó los avisos y los reservorios anteriores. Pero tardó 6 minutos, aun con conexiones rechazadas al instante. Con un servidor que no responde (timeout de 60 s × 3 intentos × 20 consultas) habría pasado de los 25 minutos del job.

Ahora, tras 2 consultas seguidas sin conexión o sin respuesta, el resto de consultas a ese servidor falla de inmediato. Los errores HTTP de una estación puntual no cuentan, porque el servidor sí respondió. Además, el timeout de conexión bajó a 10 s; el de lectura sigue en 60 s.

**D22. `data/boletin.png` no se guarda en git.**
Se genera en cada corrida y viaja en el artefacto del sitio. Razón: un PNG de 150 KB por hora sumaría ~1,3 GB al año al repositorio, que GitHub recomienda mantener bajo 1 GB. Los JSON y CSV sí se guardan, porque git almacena sus cambios como diferencias pequeñas.

**D23. Página "Qué significa para tu zona" (`site/impactos.html`) como borrador.**
Las filas están en `pipeline/config/impacts.yml`. Cada una tiene un caudal, el año, la estación que cita la fuente, lo que pasó, la fuente con URL y un nivel de confianza (documentado, prensa, crónica, estimación). Siguen el formato de declaraciones de impacto del NWS, ordenadas de mayor a menor caudal, con los umbrales oficiales y el caudal de hoy intercalados. La página lleva el rótulo "Borrador en revisión" y necesita la revisión de Luis antes de publicarse.

Se separaron en filas propias dos casos que enseñan algo:
- El desborde del 31-mar-2017 en Catacaos: con 1 909 m³/s de media diaria, el agua entró por brechas que ya estaban abiertas.
- La rotura del dique 1020 en el Bajo Chira el 29-abr-2023: a las 16:00, con 1 187 m³/s y el caudal en descenso, tras dos semanas de caudal alto.

En los dos casos el daño no dependió solo del pico.

**D24. No se publicó en GitHub.**
Se intentó crear el repositorio público `observatorio-rio-piura`, y el sistema de permisos de Claude Code lo bloqueó por ser una acción externa. No se buscó otra vía. Los pasos están en `docs/publicar.md`. No se pudo probar si SENAMHI responde desde los servidores de GitHub Actions.

**D25. Tiempos de tránsito: se retira la cifra de 8-12 h y se curan los tramos que se usan para estimar llegadas.**
La investigación (`docs/tiempos-transito.md`) no encontró la cifra "8-12 h Ñácara → ciudad (SENAMHI DZ01)" en ningún documento de SENAMHI. Solo está en *El Tiempo*, 10-mar-2023, sin atribuir. La contradicen:
- el aviso SENAMHI 089-2019 (24 h);
- el jefe zonal de SENAMHI en Andina, 2026 (~36 h);
- los datos horarios de 2026: 21 h de mediana en 11 crecidas, 30-31 h en las dos mayores.

En `transit.yml`, el campo `use_for_eta: true` marca los únicos tramos que el sitio y el boletín usan:
- Ñácara → Sánchez Cerro: 24 h (aviso SENAMHI 2019);
- Ñácara → Eguiguren: 18-31 h (estimación del observatorio);
- Tambogrande → Sánchez Cerro: 10-11 h (aviso SENAMHI 2019);
- Tambogrande → Eguiguren: 14-18 h (estimación del observatorio).

Nunca se usan las cifras de prensa. La tabla del PECHP que da el tiempo de Tambogrande a la ciudad según el caudal (tesis UNP 2019) queda documentada, pero no se usa: no se conoce su método y los desfases observados son más largos.

El boletín dice "unas 18-31 h aguas arriba de la ciudad", que es el rango que cubre todos los tramos usados. CLAUDE.md §5 y §10 todavía citan la cifra de 8-12 h: corregirlo queda a criterio de Luis.

**D26. Fuente PECHP: informe diario en CSV, con el certificado intermedio incluido.**
`pipeline/sources/pechp.py` consulta en cada corrida la lista de informes del mes. Baja el CSV solo cuando hay un informe nuevo: un día con dos consultas y el resto con una. Archiva el CSV crudo en `data/pechp/AAAA-MM-DD.csv`. En `latest.json` y en el sitio se muestran:
- Puente Sánchez Cerro, Ñácara y Tambogrande (red del PECHP);
- La Ardilla;
- Poechos: volumen, cota y descarga total;
- la presa Sullana.

Son lecturas de las 07:00, con su fecha. El boletín agrega la descarga de Poechos al Chira.

El servidor `servicios.regionpiura.gob.pe` no envía su certificado intermedio (Thawte TLS RSA CA G1, de DigiCert). curl en Windows lo completa solo, pero Python no y Linux tampoco. No se desactivó la verificación TLS. Se agregó el intermedio público en `pipeline/config/certs/`, verificado contra la raíz DigiCert Global Root G2 de certifi (SHA-256 4B:CC:5E:…:20:C2). Vence el 2-nov-2027.

**D27. Avisos meteorológicos de lluvia "próximos" para Piura.**
La consulta por punto solo devuelve los avisos que ya rigen. El 28-nov, SENAMHI emitió el Aviso N.° 490 (nivel extremo, lluvias en la costa norte, del 30-nov al 2-dic), que esa consulta no mostraba. Ahora se consulta también `/api/risks/weather-warnings` (lista nacional con estado "Vigente" o "Próximo"). Por cada aviso de lluvia próximo se pide su detalle y se incluye solo si sus mapas abarcan el departamento de Piura. En el sitio y en el boletín se marca como "próximo", con su fecha de inicio. Costo: una consulta, más una por aviso de lluvia próximo.

**D28. Lluvia: última hora en la cuenca alta y lluvia de ayer en Piura.**
- `/api/station/variables/LLUVIA/stations` da la última lectura horaria de todas las estaciones automáticas del país en una sola consulta por corrida. Se filtran 8 estaciones de la cuenca alta (Chulucanas, Morropón, Canchaque, Huarmaca, Chalaco, Santo Domingo, Sapillica y Hualcuy), que se archivan como `rain`. El acumulado de 24 h sale del archivo, así que al principio está incompleto. El sitio dice cuántas horas suma.
- `/api/meteorology/observations?variable=PREC&department=PIURA` da la lluvia diaria del día anterior con la calificación de extremos de SENAMHI (p. ej., "Día extremadamente lluvioso", P99). Se consulta una vez por día y se guarda en caché.

Se descartó por ahora `time-series` por estación (48 h): son 8 consultas más por hora. Queda como mejora si el archivo pierde horas.

**D29. GloFAS (Open-Meteo) no se muestra todavía. Evaluación en `analysis/output/glofas_vs_observado.md`.**
Ene-nov 2026, caudal diario de GloFAS en la celda del cauce frente a la media diaria de SENAMHI:
- **Eguiguren:** correlación 0,92 y pico el mismo día (14-mar). En el pico se queda corto (803 contra 949 m³/s), pero sobreestima los caudales bajos (sesgo medio +60 %).
- **Ñácara:** correlación 0,88, mismo día de pico, sesgo +96 %.
- **Simón Rodríguez:** correlación 0,72, sesgo +160 %. El modelo no representa la regulación de Poechos.

Conclusión: en el Piura sirve como señal de tendencia para los próximos días, no como cifra. En el Chira no sirve.

Propuesta para la Fase 3: mostrar en el Piura solo la dirección del pronóstico ("GloFAS prevé que suba en los próximos 3 días"), o cuantiles relativos a su propia climatología. Siempre con la etiqueta "pronóstico de un modelo global (Copernicus), no oficial" y con la atribución de Open-Meteo (CC BY 4.0). Antes hay que validarlo con más crecidas.

**D30. El estado de cada aviso meteorológico sale de la lista nacional.**
A las 19:00 del 28-nov, la consulta por punto ya devolvía el aviso N.° 490 (que empieza el 30-nov) sin decir que todavía no rige; a las 16:47 no lo devolvía. Ahora el pipeline toma el estado de `/api/risks/weather-warnings` para todos los avisos. SENAMHI usa "Vigente", "Próximo" y "Emitido"; los dos últimos significan que el aviso está publicado pero no empezó, y el sitio los muestra como "próximo".

## 2026-11-28, tras la auditoría (detalle en `docs/auditoria-2026-11-28.md`)

**D29 (corrección). GloFAS no sirve todavía ni como señal de tendencia.**
La auditoría metodológica mostró que la correlación de 0,88-0,92 viene del ciclo de la temporada:
- los cambios diarios correlacionan solo 0,26-0,38;
- la dirección a 3 días acierta el 58-66 % de las veces;
- NSE: −0,46 en Ñácara, 0,47 en Eguiguren y −1,04 en Simón Rodríguez;
- en Ñácara, GloFAS va 1-2 días atrasado.

Además, se comparó una simulación, no pronósticos con plazo. No se muestra hasta evaluar pronósticos archivados a 1-5 días.

**D31. Aislamiento de fuentes y validación de entradas.**
- Cada fuente y cada estación corren protegidas: un dato inesperado registra la fuente como fallida y usa su último dato, pero no aborta la corrida.
- El CSV del PECHP se valida antes de archivarse.
- Los umbrales deben ser positivos y crecientes.
- La lluvia negativa o no numérica se descarta.
- Los 5xx y los timeouts abren el cortacircuito; los 4xx no se reintentan.
- Razón: la API de SENAMHI no tiene contrato y la publicación no puede depender de que todas las fuentes respondan bien.

**D32. Tiempos de llegada más anchos y solo cuando hay subida.**
- Ñácara → Eguiguren: 10-36 h. La ciudad puede empezar a subir desde ~10 h y el pico llega entre 20 y 36 h.
- Tambogrande → Eguiguren: 7-18 h.
- Los avisos SENAMHI de 2019 (pronósticos puntuales) ya no se usan.
- La hora de llegada se muestra solo si la estación está sobre un umbral o subiendo, con datos al día y con la ventana aún por delante.
- Razón: el rango anterior (18-31 h) era más estrecho que lo observado (14-37 h, y la subida empieza antes). El desfase entre picos mide sobre todo la llegada de los aportes laterales, y mostrar una hora de llegada con el río bajando se leía como amenaza.

**D33. Tendencia con la variación de 6 h.**
- La etiqueta sale de Δ6h ≥ max(5 %, 5 m³/s); si falta el dato de hace 6 h, de Δ3h.
- Razón: con 3 h, el 40 % de las horas de subida decían "estable". El 14-mar-2026, con Eguiguren en amarillo, la etiqueta dijo "estable" durante 13 horas. Con 6 h la detección sube del 49 % al 66 %.
- Pendiente: mediana móvil para Tambogrande, cuyas falsas alarmas llegan al 27 %.

**D34. Orden de la página y del boletín centrado en el Bajo Piura.**
- La página empieza por la lluvia, el río Piura y el Chira (que no pasa por el Bajo Piura). Siguen el Bajo Piura, qué hacer y los teléfonos; las estaciones van después y los afluentes, plegados.
- El boletín tiene 11 líneas y empieza por el Bajo Piura.
- Razón: las auditorías de UX y relevancia mostraron que lo que importa a Catacaos aparecía a 9 000 px y que el único rojo visible era el del Chira.

**D35. El archivo guarda el primer valor publicado.**
- Columna `value_first` en los CSV de `data/history/`.
- Razón: SENAMHI revisa valores (13-mar-2026 22:00: de 943 a 812 m³/s, de amarillo a normal) y el archivo debe poder mostrar lo que vio el público en su momento.

**D36. Rediseño con patrones de servicios hidrológicos públicos.**
Se revisaron en el navegador, el 28-nov-2026:
- Environment Agency, «Check for flooding» (ficha de estación del río Ouse);
- hydrodaten.admin.ch, la oficina hidrológica suiza (ficha de la estación Aare-Bern);
- NOAA National Water Prediction Service (ficha del Mississippi en Memphis);
- Bureau of Meteorology de Australia (lluvias y ríos de Queensland);
- gob.pe/senamhi.

Patrones adoptados:
- Fondo blanco, texto casi negro, esquinas rectas, sin tarjetas ni sombras. El color queda reservado para el estado del río.
- Barra de identidad, navegación del servicio y franja «Piloto: servicio ciudadano, no oficial» (como la franja «Beta» del Reino Unido).
- Por río, una fila de tres datos: estado, caudal y tendencia, con la estación, la hora y el umbral debajo (ficha de estación británica).
- Estaciones en tabla, no en tarjetas. En el celular cada fila se lee como un bloque de tres líneas.
- Junto al gráfico, una caja con los umbrales de SENAMHI de la estación (como los «danger levels» suizos), el enlace para descargar el CSV del mes y una tabla «Para comparar» con máximos (como los «flood impacts» y récords de NOAA).
- Umbrales rotulados dentro del gráfico con su valor, área bajo la curva y marca de «ahora».
- Teléfonos como lista simple con el número grande; recomendaciones oficiales como desplegables con cita.
- Foco de teclado amarillo, enlace «Ir al contenido» y miga de pan en las páginas internas.

Se descartó usar tipografías externas (GDS Transport, Public Sans): pesan y la página debe cargar con 3G. Se usa Roboto, que ya viene en Android, con Arial de respaldo.

**D37. Segunda pasada de diseño: franjas, menos texto y gráficos nuevos (29-nov-2026).**
Pedido de Luis: que se vea más profesional, que no esté todo junto, revisar si el texto se justifica y mejorar los gráficos.
- **Estructura:** cada sección es una franja de ancho completo, alternando blanco y gris claro, con dos columnas en escritorio.
- **Situación:** un panel por río con el estado, el caudal en grande, la tendencia y un gráfico de 72 horas con el umbral más cercano.
- **Texto:** el bloque del Bajo Piura pasó de seis párrafos a una frase, una tabla de tres filas y tres datos; el aviso de lluvias quedó en una línea; se quitaron las notas largas bajo los gráficos.
- **Gráficos:**
  - nuevo gráfico con Ñácara, Tambogrande y Eguiguren en el mismo eje, para ver bajar la crecida;
  - franjas de color sobre cada umbral, eje con días de la semana y cursor con valores;
  - el detalle de estación tiene dos vistas, 72 horas y temporada, en vez de dos gráficos separados;
  - la lluvia por estación y el llenado de reservorios van como barras.
- **Colores de las series:** verde, magenta y azul (paleta comprobada para daltonismo con el validador de la guía de visualización). No se usan amarillo, naranja ni rojo en las series porque están reservados para los niveles de SENAMHI.
- Se quitó la franja «Piloto» como bloque aparte; el rótulo va en la cabecera.

**D38. Página «Acerca del observatorio» con autoría (29-nov-2026).**
Pedido de Luis: que el sitio diga quién lo hace y explique el proyecto, al estilo de la página «Quiénes somos» de hechosynopalabras.pe (GIES-PUCP).
- `site/acerca.html` (menú: «Acerca»; pie: «Acerca del observatorio»), con las secciones: qué no es (arriba), por qué existe, qué hace, cómo funciona, quién lo hace, datos abiertos, errores y aportes.
- Autoría: proyecto personal de Luis Valverde Ramos, politólogo por la PUCP, de Pedregal Grande (Catacaos), con su tesis sobre la reconstrucción de locales escolares en Piura tras El Niño costero de 2017 y un enlace a su página personal. No se menciona su empleo ni se dice nada sobre financiamiento. Pie de la portada: «Un proyecto personal de Luis Valverde Ramos».
- Alternativas: «Quiénes somos» (descartado: es una sola persona); foto del autor (descartada: el sitio no usa imágenes, para cargar en 3G).
- CSS: `.prose > *` en vez de `.prose`, para que el texto de las páginas internas (Acerca y Glosario) se alinee con el título en escritorio. Antes la columna quedaba centrada y el título, a la izquierda.
- Por confirmar con Luis: el correo de contacto (D04); por ahora, los errores se reportan en los *issues* del repositorio.

**D39. Cinco correcciones de la revisión de estructura (29-nov-2026).**
- Glosario: la tendencia se mide en 6 h (3 h si falta el dato de hace 6), como hace el código desde D33. Antes decía 3 h.
- Lluvia del día anterior: SENAMHI publica algunas estaciones dos veces con las mismas coordenadas (`MORROPON` y `MORROPON-2`). El sitio muestra una sola, la de mayor lluvia, y el conteo de estaciones ya no cuenta las repetidas.
- Aviso de lluvias: «Dos avisos de SENAMHI: uno vigente hasta el 29 nov y otro del 30 nov al 2 dic». Antes: «2 avisos de SENAMHI: vigente hasta el 29 nov; desde el 30 nov».
- Tabla de estaciones: «22 % del umbral amarillo» en vez de «22 % del amarillo».
- PECHP: el título es «Último informe del PECHP: 27 nov» y, si el informe es de días anteriores, se avisa «Es de hace N días. Los datos de SENAMHI de esta página son más recientes». Sus caudales pueden diferir mucho de los de hoy (La Ardilla: 2 789 m³/s el 27-nov frente a 275 m³/s el 29-nov).

**D40. Página «Cómo funciona el río» (29-nov-2026).**
Pedido de Luis: explicar de forma clara y directa cómo funciona el río Piura, para que tenga sentido mirar la lluvia en la sierra y el caudal de Poechos, con información oficial. «Es lo primero que no se entiende».
- `site/rio.html`, con dos esquemas en SVG (sin imágenes ni librerías; colores del sitio, se leen en modo claro y oscuro):
  - río Piura de la sierra al mar, con las tres estaciones, Curumuy, el tramo de 124 km sin estaciones y el tiempo Ñácara → ciudad de 10 a 36 h, marcado como estimación;
  - río Chira con Poechos, la presa Sullana, Amotape y el canal Daniel Escobar hacia Curumuy.
- Texto: temporada del río, por qué la lluvia de la cuenca alta hace la crecida, qué mirar en el sitio (lluvia → Ñácara y Tambogrande → ciudad → Bajo Piura), y por qué Poechos sirve para seguir al Chira y no para anticipar el Bajo Piura.
- Fuentes oficiales: ANA (Diagnóstico Chira-Piura, 2012; Tratamiento del cauce, 2014), PECHP (Informe hidrometeorológico, marzo 2017), INDECI (Informe de emergencia N.° 2028, 2023) e INGEMMET (2017). Las citas se comprobaron en el texto de cada PDF. El tiempo de tránsito no tiene fuente oficial: se presenta como cálculo del observatorio (D32, `docs/tiempos-transito.md`).
- Nombre oficial del canal: **Daniel Escobar** (ANA, PECHP, SENAMHI).
- Videos: no hay ninguno oficial que explique el mecanismo lluvia → crecida. Se enlazan, sin incrustar (para cargar rápido en 3G), dos de instituciones públicas: ARCC, «Plan maestro define la salida del río Piura al mar» (2023, 1 min), y PECHP, «Recorrido virtual del sistema hidráulico Poechos» (2016, 15 min).
- Enlaces desde la portada: menú («Cómo funciona el río»), cierre de la franja Bajo Piura, nota de la lluvia, nota de reservorios («Poechos y San Lorenzo están en la cuenca del Chira…») y pie.
- Alternativas descartadas: incrustar un video (peso y dependencia externa); poner el esquema en la portada (alarga la página de emergencia).

**D41. «Cómo leer esta página» en la portada (29-nov-2026).**
Luis repitió el pedido de D40 después de ver el sitio: la explicación existía en `rio.html`, pero en la portada solo había un enlace y no se veía.
- Bloque fijo al final de la primera franja, debajo de los paneles y del boletín: cuatro pasos sobre una línea (llueve en la sierra → el río sube en Ñácara y Tambogrande → llega a la ciudad entre 10 y 36 h después → sigue al Bajo Piura, 124 km sin estaciones), con enlaces a Lluvia, Estaciones y Bajo Piura.
- Una línea sobre Poechos («está en otro río, el Chira») y el enlace a la explicación completa con esquemas, fuentes y videos.
- Es HTML sin JavaScript: se ve aunque fallen los datos. Los datos son los mismos de `rio.html`; el tiempo de 10 a 36 h va rotulado como cálculo del observatorio.
- Corrige la alternativa descartada en D40 («poner el esquema en la portada»): no va el esquema, va un resumen de cuatro pasos.

**D42. Revisión de centrado y alineación (29-nov-2026).**
Pedido de Luis: revisar que todo esté centrado; había cosas «de lado». Revisión con capturas de las seis páginas a 1536, 940 y 390 px.
- **Páginas internas** (`rio`, `acerca`, `glosario`, `impactos`, `estado`): el texto ocupaba una columna pegada a la izquierda y dejaba vacía la mitad derecha. Ahora `body.inner` limita cabecera, título, texto y pie a una misma columna centrada de 820 px. Los esquemas del río y sus pies van centrados en esa columna.
- **Tabla de estaciones:** la columna «Dato» se salía del margen derecho y «Respecto al umbral» se partía en tres líneas. Nuevos anchos, «Dato» alineado a la derecha y el umbral en dos líneas («22 %» y «del umbral amarillo, 647 m³/s»).
- **Detalle de estación:** el gráfico va a todo el ancho, igual que el de las tres estaciones; debajo, en dos columnas, los umbrales de SENAMHI y «Para comparar». Antes la columna derecha era mucho más larga que el gráfico.
- **Reservorios y PECHP:** las dos columnas quedaban muy desiguales. A la izquierda va el sistema del Chira (llenado y datos de Poechos del PECHP) y a la derecha, el río Piura según el PECHP.
- **Gráfico de las tres estaciones:** la marca de color de cada etiqueta final va a la izquierda del nombre; antes iba encima y tocaba la etiqueta vecina.
- **«Cómo leer esta página»:** la línea sigue punteada después del paso 4 (tramo sin estaciones) y ya no termina a tres cuartos del ancho.
- Se quitó el enlace suelto al final de la franja Bajo Piura: repetía el del bloque «Cómo leer esta página».

**D43. Publicación en GitHub Pages y datos consultados desde el laptop (30-nov-2026).**
Pedido de Luis: subir a GitHub Pages. Repositorio público `LuisEduardoValverdeRamos/observatorio-rio-piura`; sitio en https://luiseduardovalverderamos.github.io/observatorio-rio-piura/.
- **SENAMHI no responde desde los servidores de GitHub.** En la primera corrida de Actions (12:33 UTC) las siete consultas a `servicios.senamhi.gob.pe` e `idesep.senamhi.gob.pe` agotaron el tiempo de espera; solo respondió el CSV del PECHP. Era el riesgo anotado en `docs/publicar.md`.
- **Se aplica el plan B.** Los datos se consultan desde un equipo en el Perú con `pipeline/actualizar_local.ps1`, que corre el pipeline, hace commit de `data/` y lo sube. El workflow `fetch.yml` ya no consulta fuentes ni tiene cron: arma y publica el sitio con cada commit a `main`.
- `data/boletin.png` sigue sin versionarse (unos 150 KB por hora inflarían el repositorio). El workflow la dibuja con `data/latest.json` antes de armar el sitio.
- Consecuencia: el sitio se actualiza solo mientras ese equipo esté encendido y con la tarea programada. Si no, la portada avisa que los datos están atrasados, como en cualquier caída de fuente.
- Alternativas no tomadas: un VPS en el Perú o un proxy (costo y mantenimiento); pedir a SENAMHI la API oficial con IP registrada (sigue pendiente, D04).

**D44. Portada corta y una página por tema (1-dic-2026).**
Comentarios de tres personas que probaron el sitio publicado: «muchos datos para la gente», «veo todo de golpe», «con que muestres el estado del río, ya; si quieren indagar más, que den clic». Luis propuso una página de inicio general y botones.
- La portada queda en tres bloques: el estado de los dos ríos, el mapa con «Cómo leer el mapa» y ocho accesos. Cada acceso lleva una línea con lo último de su tema (por ejemplo, «Vigentes: 1 de ríos (naranja) y 1 de lluvia»).
- Lo demás pasa a páginas propias: `rios.html`, `bajo-piura.html`, `avisos.html`, `lluvia.html`, `poechos.html` y `que-hacer.html`. El contenido y los cálculos no cambian. `rios.html#e-CÓDIGO` abre el gráfico de una estación.
- El boletín en texto queda plegado en la portada («Ver el boletín en texto»); sin JavaScript sigue visible.
- La cabecera, el menú y el pie son los mismos en las doce páginas: están en `site/_inc/` y `build_site.py` los inserta y marca la página actual. El pie ya no lista las fuentes; eso está en `estado.html`.
- El menú, en pantallas angostas, va en una sola línea que se desliza.
- Alternativa descartada: dejar todo en una página con secciones plegadas. Las páginas separadas dan enlaces que se pueden compartir y cargan menos en el teléfono.

**D45. Mapa de estaciones y barra de umbrales (1-dic-2026).**
Comentarios: «me pierdo con nombres y zonas; un mapa o alguna forma de georreferenciar» y «no queda claro cuál es la capacidad máxima de cada río».
- **Mapa.** Dibujo propio en SVG con la geometría de OpenStreetMap (ríos Piura y Chira, afluentes, costa, lagunas, Poechos, canal Daniel Escobar y ciudades), simplificada con `analysis/mapa/build_map.py`. Pesa 23 KB, no carga teselas ni bibliotecas y se ve sin conexión, como pide el criterio de 3G. Las estaciones se ponen encima con los datos de la hora y el color de su nivel; al tocar una, se ve su dato y el enlace a su gráfico. El tramo sin estaciones va punteado. Las dos estaciones del Tumbes quedan fuera del marco.
- Crédito en la figura y en `acerca.html`: © colaboradores de OpenStreetMap (ODbL).
- Alternativa descartada: Leaflet con teselas. Pesa más, depende de un servidor externo y no funciona sin conexión.
- **Barra de umbrales.** Cada río muestra una barra con los cuatro niveles de SENAMHI y una marca en el caudal actual. La escala llega un 30 % más allá del umbral rojo. Al principio reemplazó al gráfico pequeño de 72 horas; el mismo día Luis pidió devolverlo, porque se entiende mejor, y quedó encima de la barra.
- **«¿Cuánto aguanta el río?»** en `rio.html#capacidad`: no hay cifra oficial vigente de capacidad del cauce; se dan los umbrales de SENAMHI, los caudales de 1998 (CAF) y 2017 (PECHP, UDEP) y la estimación de la UDEP de 2023 (unos 2 000 m³/s), cada uno con su fuente (docs/impactos-historicos.md §1.7). No se fija una «capacidad» propia.

**D46. Boletín de WhatsApp en bloques con viñetas (1-dic-2026).**
Comentario: «más concreto, con bullets y más legible; que no sea puro párrafo».
- Un bloque por río (titular con el nivel, caudal y tendencia, umbral siguiente, aguas arriba), uno de avisos de SENAMHI y el cierre (quién da la alerta, teléfonos, fuente, enlace). El contenido es el mismo de antes.
- Cada titular lleva un círculo del color del nivel junto al nombre del nivel, nunca solo.
- La descripción de la vista previa del enlace (Open Graph) usa los titulares de los ríos: «Río Piura en la ciudad: NORMAL. Río Chira en Amotape: NARANJA.»

**D47. Pulido: tonos, pie, utilidad y textos (4-dic-2026).**
Pedido de Luis: revisar con agentes el frontend y el backend, afinar los tonos, limpiar el final de las páginas (con el pie de su web personal como referencia), mejorar la utilidad y los fraseos. Hubo dos revisiones de solo lectura (diseño y uso, con contraste medido; textos de las 12 páginas, del boletín y de los YAML). La revisión técnica del frontend se cortó antes de entregar. El pipeline se revisa aparte, en la rama `pulido-backend`.
- **Tonos.** El amarillo queda solo para los niveles de SENAMHI: el recuadro del aviso de lluvias y el de dato atrasado pasan a gris azulado. En modo oscuro, el botón principal y la pestaña activa usan un azul claro (antes se confundían con el fondo) y la cabecera y el pie se aclaran (`--navy` #143449). Los puntos del mapa llevan contorno oscuro y «sin dato» va hueco. La barra de umbrales marca el borde del tramo normal. El azul de las series pasa a #2775d3 (4,6:1 como texto).
- **Pie.** Advertencia a todo el ancho, con el 115. Debajo, cuatro columnas: «¿Vio un dato raro o un error?» (reportar en GitHub o escribir desde la página del autor; el correo de contacto sigue sin decidir, D04), «Secciones», «Para entender» y «Fuentes oficiales». Al final, una barra con autoría y licencias. Cabecera, menú y pie miden 1 080 px en todas las páginas; el texto de las internas sigue en 820 px (corrige en parte D42).
- **Utilidad.** El panel del río Piura dice qué significa para el Bajo Piura y, si el caudal sube aguas arriba, cuándo llegaría a la ciudad. Ya no afirma «no viene una crecida»: dice lo medido («caudal normal y sin subir») o que falta el dato. Una fuente caída se avisa en la línea de actualización, no en un recuadro. Los avisos de ríos dicen de qué río son (el de El Tigre es del Tumbes). Bajo Piura empieza por el estado en la ciudad y quita la cifra de Sánchez Cerro. Compartir: primero «Enviar por WhatsApp». En «Lluvia», la columna de 24 horas se oculta si no hay datos. El rótulo del umbral en los gráficos se pone donde menos tapa la curva.
- **Textos.** «Estado» para el color, «umbral» para el valor, «nivel» solo para la altura del agua; «aviso» solo para SENAMHI; «estimación del observatorio»; «dato guardado». El tramo sin estaciones mide 124 km hasta el mar (no hasta la laguna La Niña). «Qué significa para su zona» pasa a «Qué pasó en cada zona». El glosario suma crecida, aguas arriba y aguas abajo, PECHP y COER Piura, y pierde «Hidrograma». «Estado del sistema» deja de mostrar nombres internos.
- **Boletín.** «Pasa a amarillo desde 900 m³/s», el río de cada aviso, «Mayor lluvia del…», «Datos provisionales» y «Se actualiza cada hora» en lugar de una hora que depende de que el equipo esté encendido (D43). La vista previa del enlace lleva fecha y hora.
- Pendiente de Luis: renombrar «Estado del sistema» (propuesta: «Fuentes y actualización»); el correo de contacto; si los avisos del río Tumbes deben ir en el boletín.

**D48. Revisión técnica del pipeline y del sitio (4-dic-2026).**
Segunda parte del pedido de D47: un agente revisó el pipeline en la rama `pulido-backend` (18 commits, fusionados en main) y otro hizo una revisión técnica de solo lectura del sitio armado.
- **Una consulta por hora, de verdad.** Entre el 1 y el 4 de diciembre hubo corridas dobles (a las :45 y :50, entre otras) que volvían a consultar las 14 estaciones. `run.py` ahora no consulta si la última consulta correcta fue hace menos de 30 minutos (`MIN_FETCH_INTERVAL` en `settings.py`); `--force` consulta igual. Consecuencia: una corrida a mano entre las :51 y las :59 hace que se salte la del minuto 20 siguiente.
- **Corrida horaria más segura** (`actualizar_local.ps1`): registro en UTF-8 con rotación al pasar de 1 MB; un candado impide dos corridas a la vez; si `git pull` choca, deshace el rebase y no corre el pipeline; no corre si el repositorio está en otra rama o con un rebase a medias; hace commit solo de `data/`; sube también los commits que quedaron pendientes. Esto último quiere decir que cualquier commit hecho en el laptop se publica en la siguiente corrida.
- **Escritura atómica** de todos los archivos de `data/` (`pipeline/files.py`). Un dato raro del PECHP o de la lluvia ya no borra el último dato bueno (D31). Las filas dañadas del histórico se saltan. Si `contacts.yml` o `actions.yml` no se pueden leer, se publican los de la corrida anterior: el 4-dic una etiqueta sin comillas en `contacts.yml` tumbó la corrida de las 07:20.
- `--offline` recalcula a la hora de la última corrida y no cambia `generated_at`.
- **CI:** acciones de GitHub en versiones con Node 24; permisos de Pages solo en el job que publica; el dibujo de `boletin.png` no puede impedir la publicación. Tests: de 33 a 53.
- **Sitio:** «Qué hacer» se escribe en el armado con `contacts.yml` y `actions.yml`, y se ve sin JavaScript y sin datos. El boletín que se comparte se vuelve a pedir con cada dato nuevo (antes una pestaña abierta días compartía el de la primera carga). La hora de llegada del panel del río Piura cubre todas las estaciones que suben. Con los mismos datos, el refresco de cada 10 minutos solo actualiza la línea de «Actualizado hace…»: ya no cierra lo que el usuario abrió. La descarga tiene un tiempo límite de 15 s y, mientras tanto, se muestra la copia guardada en el teléfono. Los rótulos de umbral se pintan sobre la curva. Un río en cero ya no rompe el gráfico. Lectores de pantalla: un anuncio corto cuando cambia el estado de un río, el mapa como grupo con sus estaciones como botones, foco visible en modo oscuro. En el celular, el menú muestra la página actual. `build_site.py --out` no borra carpetas que no sean salidas suyas.
- Pendiente de Luis (del pipeline): un tope para valores de lluvia imposibles (por ejemplo, 999 mm/h); qué hacer si SENAMHI borra un valor ya archivado (D11 dice que gana el nuevo); si una celda «S/D» del PECHP debe invalidar todo el informe del día; mantener en `estado.html` las fuentes que no se consultan cada hora (hoy desaparecen hasta la siguiente consulta).

**D49. Ríos, Bajo Piura, Lluvia y Poechos: ordenar y simplificar (5-dic-2026).**
Comentarios de Luis sobre cuatro páginas: Ríos «está súper, pero hay que organizarlo de manera mucho más precisa y con mejor comunicación»; Bajo Piura «¿es necesario ese bloque? ¿Este bloque no sería mejor georreferenciarlo con un mapa?»; Lluvia «hacerlo más amigable con lo que implica»; y, sobre la tabla del PECHP en Poechos, «¿es necesario eso?». Trabajo en la rama `paginas-claras`.
- **Dato viejo: regla asimétrica** (`isLive` e `isOldAlert` en `app.js`; `is_old_alert` en `pipeline/bulletin/text.py`). Un dato está al día si existe, el pipeline lo marcó al día y desde su hora no pasaron más de 3 horas (§2.1). Sin dato al día, la estación no muestra porcentaje ni tendencia y dice «Sin dato reciente» con su último valor, fecha y hora. Si ese último dato estaba en amarillo, naranja o rojo, conserva el color con su hora y una marca de dato viejo (etiqueta y borde punteados, no solo el color), cuenta para el peor estado del río («ROJO en Puente Eguiguren a las 05:00; sin dato desde entonces») y para el acceso a Ríos; si era normal o sin umbral, va en gris. En Bajo Piura, una estación de aguas arriba que se cortó sobre un umbral o subiendo da la ventana de llegada calculada en el sitio desde la hora de su último dato, con los tiempos de tránsito que trae `latest.json` («estimación con el último dato»); la tendencia de una estación cortada se calcula con la regla de D09. **Plazo** (regla provisional del observatorio, pendiente de Luis): el color y la hora de llegada de una estación cortada se mantienen mientras su ventana estimada de llegada a la ciudad no haya terminado y su último dato tenga menos de 24 horas (`OLD_DATA_HOURS` en `app.js` y en `text.py`). Después la estación va en gris, no cuenta en el acceso y el texto dice «El último dato (3 dic, 07:00) estaba en naranja; la hora estimada de llegada a la ciudad ya pasó» (o solo «estaba en naranja», si no tiene hora de llegada o si lo que venció fue el plazo de 24 horas). Sin plazo, un naranja podía quedar hasta 72 horas. Vale para el resumen, las tablas, los gráficos (línea cortada), los paneles y los mapas, los accesos, el boletín y su imagen; el boletín también da la hora de llegada con el último dato de una estación normal que se cortó subiendo. En el detalle de una estación cortada, la tabla de umbrales rotula su nivel como «último dato». Antes Tambogrande, con 23 h sin dato, salía «NORMAL» y «33 % del umbral amarillo»; y en la primera versión de este cambio una estación cortada en rojo pasaba a gris, que la revisión independiente marcó como crítico. Con la página abierta, se vuelve a dibujar todo cuando cambia qué estaciones están al día: en cada refresco de 10 minutos con datos iguales y también cuando la descarga falla; si no cambió nada, solo avanza la línea de «Actualizado hace…».
- **Sin umbral.** Si SENAMHI no publica umbrales, el estado es «Sin umbral», no «Normal». Macará salía «NORMAL» porque el pipeline toma el color del mapa de SENAMHI cuando no hay umbrales (`status or status_official` en `run.py`). Lo corrige el sitio; el pipeline no se tocó.
- **Cuando el mapa de SENAMHI muestra otro color.** El estado del sitio compara el último dato de cada estación, si es de las últimas 3 horas, con los umbrales de SENAMHI (D08). El mapa del Observatorio SENAMHI (`alertLevel`) a veces muestra otro color para la misma hora: el 5-dic a las 08:00, Alamor tenía 228 m³/s (amarillo desde 205, naranja desde 310) y el mapa lo mostraba en naranja; La Ardilla tenía 972 m³/s (amarillo desde 704) y el mapa la mostraba normal. El registro de la corrida horaria tiene casos así desde el 2-dic, en los dos sentidos. No se sabe qué regla usa el mapa. «SENAMHI lo muestra en naranja» pasa a «Mapa de SENAMHI: naranja», cada fila lleva el aviso hidrológico vigente de su estación («Aviso SENAMHI N.° 1824: naranja») y el resumen nombra los colores y los avisos («El mapa de SENAMHI muestra Alamor en naranja y La Ardilla en normal; hay avisos naranja vigentes para las dos»). La nota bajo la tabla dice de dónde sale el color de la página y, si no coincide, pide guiarse por los avisos de SENAMHI. La etiqueta grande sigue la regla de D08. El aviso de cada estación se empareja por nombre sin tildes ni espacios («TAMBO GRANDE» = Tambogrande), se descarta si su título nombra otro río que el de la estación o su cuenca, y entre varios se elige el de mayor nivel y, a igual nivel, el más reciente; el panel del Chira en la portada usa la misma búsqueda.
- **Ríos y estaciones.** Arriba, «Cómo están los ríos»: una línea por grupo (río Piura, afluentes del Piura en la sierra, río Chira y río Tumbes, de referencia) con el peor estado, dónde, si sube y qué estación no tiene dato reciente. Cada línea lleva a su grupo y todo sale de `latest.json`. Debajo, una sección por río con su gráfico de 72 horas y su tabla; el Chira tiene ahora su gráfico (El Ciruelo, La Ardilla y Simón Rodríguez). El color va con la estación, no con su orden (`REACH`). La tabla pasa de 7 a 5 columnas: estación, estado con el porcentaje del umbral, caudal con su hora, tendencia y 72 horas. En el celular, cada estación es un bloque de dos filas. «Agua que pasó en las últimas 72 horas por…» pasa a «Caudal de las últimas 72 horas en…». En «Para comparar», un máximo histórico medido en la misma estación lleva su fecha en lugar de «(otra estación)».
- **Bajo Piura.** Mapa propio en SVG (`site/_inc/mapa-bajo.svg`, 21 KB), de la ciudad al mar, armado con `analysis/mapa/build_map.py`: el río, las lagunas Ramón (intermitente en OpenStreetMap, en un azul más claro; el punteado queda solo para el dato viejo), Ñapique y La Niña, el estuario de Virrilá, los once distritos rotulados en su capital, cuatro caseríos de Catacaos, una escala de 10 km y el rótulo «124 km de río sin estación, hasta el mar» (el río dibujado termina en La Niña, a unos 74 km; el tramo La Niña-Virrilá no está trazado en OpenStreetMap). El punto de Puente Eguiguren lleva el color de su estado, como en la portada. Para los lugares que faltaban se hizo una consulta a Overpass (`q3.txt`; respuesta en `osm3.json`, que no se versiona): Bellavista, Rinconada, San Cristo, Pedregal Grande, Narihualá, La Legua, Simbilá y el estuario. El mapa de la portada no cambia. Junto al mapa, poco texto: cómo está el río en la ciudad y una oración por cada estación de aguas arriba, con la hora de llegada estimada rotulada como estimación del observatorio. Salen la tabla de tres filas y el bloque de «124 km» y «2017»: los 124 km van en el mapa; lo de 2017 queda en una oración con enlace a INDECI (Boletín Estadístico Virtual de la Gestión Reactiva N.° 07, jul-2017, p. 29 del PDF), sin decir «a la vez», porque explica por qué el aviso para el Bajo Piura tiene que salir de las estaciones de aguas arriba. Ese párrafo y los enlaces se ven aunque falle la carga de datos. En el celular el orden es: el río en la ciudad, el mapa y lo que viene de aguas arriba. «Qué pasó en cada zona» tiene ahora anclas por zona (`impactos.html#bajo-piura`).
- **Lluvia.** Arriba, una oración con la lluvia de la última hora («En la última hora casi no llovió en la parte alta de los ríos: el máximo fue 0,1 mm en Canchaque, a las 08:00») y la tabla plegada. Debajo, la lluvia del día por zona, cada una con lo que implica: río Piura antes de la ciudad (baja al río y puede subir su caudal aguas abajo, hasta la ciudad, horas después), ciudad de Piura y Bajo Piura (cae directo en calles, drenes y chacras y puede inundar con el río normal, como el 26-28 nov), parte alta del Chira, Bajo Chira y «otras estaciones» (su lluvia puede ir a otros ríos). La asignación está en `pipeline/config/rain_zones.yml`, con sus fuentes; `build_site.py` la inserta en `lluvia.html`, sin otra descarga. Porculla (Huarmaca), en la divisoria, va a «otras» por código hasta tener fuente. El mismo archivo corrige los nombres que SENAMHI publica sin tildes (Malacasí, Puente Macará, Colán) o con otra forma (Tambogrande). Si en el día no llovió en ninguna estación, la página lo dice en una oración. Se explica la unidad (1 mm de lluvia = 1 litro por metro cuadrado) y la calificación de SENAMHI «día extremadamente lluvioso» (sobre el percentil 99 de la estación). Entre lluvia y subida del río no se da un tiempo: «horas después». No se citan los 117-163 mm de la tormenta del 26-28 nov: no se encontró su fuente primaria.
- **Poechos.** Sale la tabla del PECHP, que repetía caudales del río Piura a otra hora y con otros valores que los de SENAMHI. Quedan el llenado de los reservorios (SENAMHI) y tres oraciones del informe del PECHP, con fecha, hora y enlace: lo que descargaba Poechos al Chira y el máximo de 24 horas, el volumen guardado y el caudal del Chira en la presa Sullana. Los demás datos del informe siguen en `latest.json`. La portada, el boletín y su imagen dicen «descargaba», como la página.
- **Otros arreglos de la revisión independiente:** «Qué pasó en cada zona» rotula un dato de más de 3 horas como «ÚLTIMO DATO: Tambogrande, 4 dic, 10:00 (sin dato reciente)», no como «HOY», y un ancla mal escrita ya no borra la página; la hora de llegada solo va en negrita si la estación está en amarillo o más; cada punto del mapa de la portada dice al lector de pantalla de cuándo es su dato; Ríos dice que el estado sale «del último dato de cada estación (de las últimas 3 horas)»; en la imagen del boletín, la línea grande de un rojo viejo dice «ROJO · 1 950 m³/s · SIN DATO RECIENTE». Tests: de 54 a 63 (boletín e imagen con estaciones sin dato reciente, en `tests/test_bulletin.py`).
- Glosario: «Sin dato reciente» (con la regla del color), «Sin umbral», «Milímetros de lluvia» y Cristo Nos Valga entre los distritos del Bajo Piura.
- Alternativas descartadas: dos pestañas «Río Piura / Río Chira» sobre un solo gráfico (una sección por río deja cada gráfico junto a su tabla y no esconde nada); mapa con teselas (D45); asignar las zonas de lluvia en el JavaScript.
- Luis confirmó el 5-dic el plazo del color del último dato: 24 horas o el fin de la ventana de llegada, lo que ocurra primero.
- Pendiente de Luis: si, cuando el mapa de SENAMHI y sus umbrales no coinciden, el estado principal debe ser el del mapa (hoy sigue D08 y se muestran la diferencia y el aviso); si el pipeline debe dejar el estado vacío cuando no hay umbrales; revisar la asignación de `rain_zones.yml` (Paimas, Frías, Huancabamba y Porculla quedan en «otras estaciones» por falta de fuente).
- Pendiente (de la revisión, sin hacer): B12, el sitio decide si un dato es reciente con el reloj del teléfono, que puede estar mal; S3, el pipeline no detecta un sensor trabado (el mismo valor hora tras hora); y la sugerencia S4. Además, `impacts.yml` sigue citando el *Compendio Estadístico 2017* de INDECI, p. 28, para la hora del desborde de 2017; la cita verificada es la del Boletín N.° 07.

**D50. Pestaña «Reportar»: formulario anónimo propio, registro revisado y fotos tras revisión (5-dic-2026).**
Primer paso de la Fase 4 (reporte ciudadano). Investigación, flujo y lista para abrir en `docs/reporte-ciudadano.md`. Decisiones de Luis:
- **Canal: formulario anónimo propio.** Un Cloudflare Worker recibe el formulario y la foto, sin nombre ni teléfono; D1 guarda los reportes, R2 las fotos y Turnstile filtra robots. La investigación recomendaba un formulario que se enviara por WhatsApp Business; se descartó porque Luis recibiría números de teléfono, necesitaría un chip exclusivo y transcribiría a mano. Costo: un Worker que mantener, una cuenta de Cloudflare a nombre de Luis y datos fuera del Perú. También descartadas: KoboToolbox (de pago para uso personal), Google Forms (pide cuenta para subir fotos) y Netlify Forms (guarda la IP y ata el sitio a Netlify).
- **Enfoque: registro revisado, no mapa de emergencias.** Luis revisa dos veces al día. Lo aprobado se publica sin datos personales, en una celda de 0,005° (unos 550 m), 48 horas en «Reportes revisados» junto al caudal de la estación de referencia a esa hora (Puente Eguiguren para la ciudad y el Bajo Piura; Puente Simón Rodríguez para el Bajo Chira), y queda en el archivo `data/reportes/temporada-2026-2027.csv` (CC BY 4.0). El caudal se presenta como contexto, sin afirmar que el río causó lo reportado. Color neutro, sin «alerta», «alarma» ni «evacuar», fuera del boletín.
- **Fotos: se publican tras revisión**, cada una aparte del reporte, y no van al repositorio. El Worker sirve la foto aprobada en `GET /fotos/N.jpg` mientras el reporte siga publicado y hasta la fecha de borrado. Se quitan los metadatos dos veces antes de publicarla: el navegador la vuelve a codificar con canvas y el Worker quita los segmentos APPn, COM y lo que va después del final del JPEG. Una foto rechazada se borra en el acto.
- **Apertura: cuando esté todo listo.** La página existe en el sitio armado, sin enlaces y con `noindex`, mientras `pipeline/config/reportes.yml` diga `abierto: false`. `build_site.py` solo agrega «Reportar» al menú y al pie (después de «Qué hacer») si además están el endpoint (terminado en `/reportes`), la clave de Turnstile, el contacto para borrados, la fecha de borrado (igual a la de `wrangler.toml` y todavía no cumplida) y la decisión sobre la ANPD; si algo falta o no cuadra, la deja cerrada y lo dice. Desde la fecha de borrado, la pestaña se cierra sola. Un test falla si `abierto` es verdadero sin esos datos.

Qué se construyó (rama `reportar`):
- `site/reportar.html` y `site/js/reportar.js`, sin librerías y sin `app.js`: recuadro de urgencias con los teléfonos de `contacts.yml`, formulario con listas cerradas, ubicación redondeada en el teléfono antes de salir, foto reducida a 1 280 px, «Antes de enviar» con el consentimiento corto y «Cómo usamos sus datos» plegado, borrador en el teléfono si no hay señal, campo trampa, Turnstile cargado al empezar a llenar y la lista de reportes revisados. Estilos en un bloque `/* Reportar */` al final de `style.css`.
- `worker/`: recepción, validación, huella de la conexión para el límite por hora, página de moderación `/admin` con token, API de lo publicado para el pipeline con un token que solo lee, fotos públicas, borrado por código y borrado total desde `FECHA_BORRADO`. El código privado del reporte (R-7K2Q4M) no se publica: sirve para pedir el borrado. Lo publicado lleva un número aparte. `worker/README.md` tiene los pasos para Luis.
- `pipeline/sources/reportes.py`, llamado al final de `run.py`: si existen `OBSERVATORIO_REPORTES_URL` y `OBSERVATORIO_REPORTES_TOKEN`, baja lo publicado, agrega el caudal de la hora entera más cercana y el máximo de las 48 horas previas, y escribe `data/reportes/` (el texto; las fotos quedan como copia local fuera de git). Sin variables o con el Worker caído, lo anota y sigue (principio 3). `files.py` suma la escritura atómica de archivos binarios.

Revisión de seguridad y privacidad (mismo día). Un revisor independiente probó la rama con fotos y respuestas hechas a propósito. No hubo hallazgos críticos. Se corrigió:
- **Altos.** (1) Las fotos y textos publicados quedaban en el historial público de git y la página prometía borrarlos. Ahora las fotos se sirven desde el Worker y no se versionan (`data/reportes/fotos/` en `.gitignore`); la página dice que el texto revisado queda en el historial. (2) La huella SHA-256 de la IP se podía revertir: la sal estaba en la misma base y la hora coincidía al segundo con la del reporte. Ahora es HMAC-SHA256 con una clave secreta (`IP_KEY`) fuera de la base, sobre el día y la conexión (IPv4 o prefijo /64 de IPv6), con la hora entera y un contador. La cuenta es atómica y el límite es de 20 por hora, por el CGNAT de los operadores.
- **Medios.** Solo JPEG de hasta 4 096 px por lado y 1,5 MB; el pipeline mira la medida antes de abrir una foto y una foto mala ya no frena la corrida. Turnstile obligatorio, salvo `TURNSTILE = "no"` en el equipo de desarrollo, con comprobación del dominio; `GET /` muestra si falta algo y la fecha de borrado desplegada. `envio_id` evita duplicados al reintentar. La moderación pregunta ante números o arrobas y el Worker no publica números de 7 cifras o más. La fecha de borrado se compara con `wrangler.toml` y la pestaña se cierra sola al llegar. Las llaves del archivo son temporada y número, y los retirados llevan su hora vista. «En mi zona no hay inundación» en vez de «no hay agua» (en Piura, corte de agua potable). La hora vista se toma al enfocar y al enviar. La página es más corta: consentimiento breve, ayuda sin repeticiones y el detalle de datos plegado.
- **Bajos.** `info.clear()` antes de guardar la copia local; código privado de seis caracteres; copias de respaldo de D1 de 7 días en el plan gratuito, dichas en la página; registros guardados de Cloudflare apagados (`[observability] enabled = false`); `nosniff` en todo JSON y `sandbox` en las fotos; validación de `retirados`; 400 ante un código mal escrito; endpoint terminado en `/reportes` y `/` solo GET; sin JavaScript se ocultan el formulario y la lista; borradores vencidos se borran y se reintenta al abrir la página; lo que se escribe queda en la pestaña; la lista dice su hora y si está atrasada; el botón del pie pasa a «Avisar de un error en los datos»; caracteres invisibles escritos por su código; límites del formulario en `reportes.yml`; fotos de la moderación cargadas al verlas; los descartados se borran a los 30 días.
- Tests: Python de 53 a 88; Worker, 53 con `node --test` (SQLite en memoria como doble de D1, más una foto de prueba con la estructura de un teléfono), también en CI.

Pendiente de Luis antes de abrir: crear la cuenta y desplegar; los cuatro secretos (`ADMIN_TOKEN`, `PIPELINE_TOKEN`, `IP_KEY`, `TURNSTILE_SECRET`); claves de Turnstile; contacto público para borrados (D04; no el correo personal); inscripción ante la ANPD y el domicilio que se informa; fecha de borrado de los datos crudos (propuesta: 31-may-2027), igual en `reportes.yml` y `wrangler.toml`. Después: mostrar los reportes en «Qué pasó en cada zona» y decidir si se enlaza Yape «Reporta tu emergencia».

**D51. Rediseño de la presentación: mapa a pantalla completa, panel de estación y sistema de diseño (5-dic-2026).**
Pedido de Luis: rediseñar `site/` cambiando solo la presentación, con datos, umbrales, horas, boletín y avisos legales intactos. Referencias: Google Flood Hub (mapa a pantalla completa con panel lateral u hoja inferior), «Check for flooding» del Reino Unido (tres datos grandes y una escala de «cómo afecta este nivel»), NOAA (hidrograma con bandas de color y crestas históricas), hydrodaten.admin.ch (tono institucional, tabla de 24 horas) y Electricity Maps (paleta restringida, «EN VIVO», modo oscuro, transiciones). Luis aprobó una maqueta («me gusta, hazlo»), que fue la especificación visual. Trabajo en la rama `rediseno`, en un worktree aparte (`C:\60_wt\rediseno`).
- **Una pantalla en la portada.** Barra superior con la marca («No oficial» también en el celular), «EN VIVO» con pulso y «Actualizado hace X min · fecha y hora, hora de Perú · datos provisionales de SENAMHI», el botón «Qué hacer y teléfonos» (en el celular, un ícono de teléfono que queda siempre a un toque), modo claro u oscuro y «Más» con las demás secciones (un `<details>`: funciona sin JavaScript). «EN VIVO» va solo si la última actualización tiene menos de 3 horas, llegó de la red y alguna estación principal tiene dato al día; si no, la etiqueta pasa a gris y dice «SIN DATO RECIENTE» o, con la copia guardada en el teléfono, «DATO GUARDADO» (principio 1). En la computadora (desde 900 px), panel a la izquierda y mapa a la derecha; en el celular, mapa arriba y una hoja inferior con tres posiciones (asomada, media y completa; abre a media altura), que se arrastra o se mueve con un toque o con las flechas del teclado.
- **Resumen.** «Ríos Piura y Chira ahora»: una tarjeta por río con su estación de referencia (Eguiguren y Simón Rodríguez), estado con ícono, valor, hora del dato, 72 horas en miniatura, tendencia, porcentaje del umbral, los umbrales de SENAMHI en una línea y el aviso de SENAMHI de la estación; la del río Piura lleva otra vez la nota del rojo de antes («Si el río pasa el umbral rojo, SENAMHI advierte "probable desborde del río". ¿Cuánto aguanta el río?»). En el celular la tarjeta va completa, en una columna; de 600 a 899 px, dos columnas. El Bajo Piura como zona sin estación, con la misma oración de antes sobre lo que viene de aguas arriba (`bajoSummary`); el aviso de lluvias; accesos cortos a Avisos, Lluvia y Poechos con su dato principal (los textos de los antiguos recuadros «Ver más»); y todas las estaciones de la sierra al mar, con la fila del Bajo Piura y el Tumbes «solo de referencia, fuera del mapa». Debajo, el boletín para compartir y, plegado, «Cómo leer el mapa».
- **Estación.** Se abre al tocar un punto, una tarjeta o una fila. URL `#estacion=CÓDIGO` con `history.pushState` (Atrás vuelve al resumen); los enlaces viejos `#e-CÓDIGO` y `rios.html#e-CÓDIGO` siguen funcionando. Escape cierra; el foco va al título y vuelve al elemento de origen. Contenido: encabezado; caudal, tendencia y estado en grande (con cuatro cifras, el caudal va a lo ancho); el aviso de SENAMHI de la estación; para Ñácara y Tambogrande, la llegada a la ciudad rotulada como estimación; una nota de rango (no hay «rango normal»: Eguiguren tiene datos desde 2026; la nota da el máximo de la temporada y dice «El observatorio todavía no tiene años suficientes de datos para calcular el rango normal de diciembre»); el hidrograma; las últimas 24 horas (último dato, media, máximo y mínimo con su hora, calculados de la serie; con menos de 12 datos no se da la media y se dice cuántos hay); «Cómo afecta este nivel a la zona»; qué hacer (las recomendaciones de `actions` y los teléfonos de `contacts`, con la oración «La alerta y la orden de evacuar las dan su municipalidad, el COER Piura o INDECI, no este observatorio ni el color del río»); enlaces (qué pasó en la zona, cómo funciona el río, CSV del mes, lista de estaciones, SENAMHI); compartir; y el aviso legal.
- **«Cómo afecta este nivel a la zona».** Peldaños de mayor a menor caudal: los umbrales de SENAMHI, los máximos históricos (`historical_peaks`, con «otra estación» cuando lo son), los máximos de temporada (`season_peaks`) y las filas de `pipeline/config/impacts.yml` del área de la estación, cada una con su referencia, su fuente (dos enlaces y «ver todas») y su confianza. Si un máximo histórico o un máximo de temporada y una fila de `impacts.yml` son el mismo hecho (mismo año y caudal), van en un solo peldaño, con las dos fuentes. La unidad va sobre la columna de valores. El texto de cada umbral sale solo de un aviso vigente de ese nivel en `hydro_warnings` para la misma estación o para el mismo río (el de la estación o su cuenca), primero el de la estación y, entre varios, el más reciente; se nombran el aviso, la estación, el río y la fecha («En el aviso N.° 1821 (rojo) para Puente Simón Rodríguez, río Chira, del 5 dic, SENAMHI escribe "probable desborde del río"»). Si no hay aviso de ese nivel para ese río: «No hay un aviso rojo vigente de SENAMHI para este río». (La primera versión aceptaba avisos de otros ríos: en Eguiguren citaba el aviso naranja de Cabo Inga, en el Tumbes, y el rojo del Chira.) El peldaño del último dato de una estación cortada dice «Rojo en el último dato; sin dato desde entonces» o «Sin dato reciente». Eguiguren tiene dos áreas en `impacts.yml` (ciudad y Bajo Piura): van en dos pestañas, primero la ciudad, como en la maqueta, con un orden explícito por estación (`AREA_ORDER` en `principal.js`), no por el orden del archivo. Las estaciones sin área muestran solo umbrales y máximos. Sin umbrales ni máximos, se dice. `data/impactos.json` se pide al abrir la primera estación, no en la carga inicial.
- **Hidrograma con uPlot 1.6.31.** 72 horas (de ahora menos 72 horas a ahora, como antes) o temporada (`season.json`, al pedirla); bandas de fondo amarilla, naranja y roja; línea observada con huecos donde falta el dato; interruptor «Mostrar máximos históricos», que reescala e incluye las crestas, rotuladas con «(otra estación)» cuando lo son; cursor con hora y valor (también arrastrando el dedo); animación de entrada, apagada con `prefers-reduced-motion`; los umbrales fuera de la escala se nombran debajo; tabla equivalente plegada; descripción para lectores de pantalla. uPlot se pide al abrir la primera estación; mientras llega, el gráfico muestra un bloque de carga. La Lista de estaciones sigue con su gráfico SVG propio (`lineChart`).
- **Mapa en dos capas de carga.** Primer dibujo: `site/_inc/mapa-base.html`, que arma `analysis/mapa/build_map.py` con la geometría de OpenStreetMap ya versionada (`geometria.json`): un SVG en línea (17 KB comprimido) con mar, tierra, lagunas y reservorios, frontera, afluentes, canal, ríos Piura y Chira y el tramo del Bajo Piura rayado; colores por variables de CSS (el modo oscuro es solo CSS) y trazos que no engordan con el zoom (`vector-effect: non-scaling-stroke`). Rótulos y puntos van en HTML, posicionados con la misma proyección: nítidos a cualquier tamaño. Zoom con botones, rueda, doble toque y pellizco; arrastre. Mientras llegan los datos, puntos grises en el lugar de cada estación (`stations.yml`). Después de la carga, y solo si el navegador informa una conexión 4G sin ahorro de datos (`navigator.connection`) o si el usuario ya lo activó antes (se recuerda en el teléfono), y hay WebGL, se carga MapLibre GL JS 4.7.1 desde `site/vendor/` con la misma geometría en GeoJSON (`site/geo/cuencas.json`, 21 KB comprimido, sin servidor de teselas), con el mismo centro y zoom, y reemplaza al dibujo con una transición. En los demás casos, incluidos los navegadores que no informan la conexión (Safari, Firefox), aparece el botón «Activar mapa interactivo» y no se baja nada más (la primera versión lo bajaba solo si el navegador no informaba la conexión: unos 244 KB más en un iPhone). El lienzo de MapLibre no recibe el foco: los puntos son los botones. Si MapLibre o WebGL fallan, queda el dibujo y todo sigue funcionando. Los puntos son los mismos botones HTML en los dos modos: color, ícono según el estado, halo para amarillo, naranja y rojo (con pulso en rojo, sin pulso con reducción de movimiento), borde punteado para el último dato en color (D49) y hueco punteado sin dato reciente o sin umbral. Alamor se corre unos píxeles para no tapar a La Ardilla.
- **Teselas de OpenStreetMap.** Capa opcional «Mapa detallado (OpenStreetMap)» en el botón de capas, apagada por defecto; la elección se guarda en el teléfono. Usa `tile.openstreetmap.org` con su atribución visible, según la política de uso de teselas de la Fundación OpenStreetMap (https://operations.osmfoundation.org/policies/tiles/): atribución, sin descargas masivas ni precarga, y cada usuario la pide desde su navegador. Si el uso crece, se puede cambiar por un archivo PMTiles de Protomaps servido desde el mismo sitio, sin cambiar el resto.
- **Páginas secundarias.** Rios (ahora «Lista de estaciones»), Bajo Piura, Avisos, Lluvia, Poechos, Qué hacer, Cómo funciona el río, Qué pasó en cada zona, Glosario, Estado, Acerca y Reportar (que sigue oculta según `reportes.yml`) conservan su contenido y su lógica, con la barra superior compartida, la tipografía, los colores, las etiquetas de estado con ícono y el modo oscuro. El mapa del Bajo Piura (`mapa-bajo.svg`) y los gráficos usan las variables nuevas.
- **Sistema de diseño.** Inter variable autoalojada (`@fontsource-variable/inter` 5.1.0, solo el subconjunto latino en woff2, OFL, `font-display: swap`); cuatro tamaños de letra (12, 15, 20 y 36 px); espacios en múltiplos de 8; tarjetas con borde sutil; colores de la maqueta en claro y oscuro (`prefers-color-scheme` y un botón que guarda la elección; `data-theme` en `<html>`, aplicado en `<head>` antes de pintar). Los colores de estado son los de antes (`--s-*`); las etiquetas usan fondos tenues con texto oscuro. Íconos de Lucide 0.460.0 (ISC) como sprite en línea (`site/_inc/icons.svg`, 33 íconos, 2 KB comprimido); el estado siempre lleva nombre e ícono (normal, círculo con visto; amarillo, círculo con alerta; naranja, triángulo; rojo, octágono; sin dato, círculo punteado). Foco visible en los dos modos. La «skeleton» de carga reemplaza a «Cargando datos…» (con `aria-busy` y texto para lectores de pantalla); con copia guardada en el teléfono, se muestra primero la copia, como antes.
- **Código.** Las reglas y el formato compartidos (`isLive`, `isOldAlert` y el plazo de 24 horas, `warningFor`, la llegada a la ciudad, `num`, `val`, la coma decimal y el espacio duro de los miles, la carga con copia guardada y `setupShare`) pasaron de `app.js` a `site/js/comun.js` sin cambiar su lógica. `app.js` queda para las páginas con datos; `principal.js` es la portada; `mapa-interactivo.js` carga MapLibre; `ui.js` (en todas las páginas) maneja el modo y el menú. `impactos.js` sigue andando (solo cambiaron sus etiquetas). «Qué hacer» se sigue armando en `build_site.py`, que ahora acepta piezas anidadas (la barra trae el sprite). El pipeline, los datos, el boletín y los textos legales no se tocaron. Dependencias en `site/vendor/` con versión en el nombre de la carpeta, licencia al lado y `site/vendor/README.md`; sin npm ni pasos de armado nuevos.
- **Presupuesto medido** después de la revisión (gzip -9, carga inicial de `index.html`): HTML con el mapa base y los íconos 25 KB, CSS 13 KB, JavaScript 34 KB (`comun.js` 11, `principal.js` 22, `ui.js` 1), Inter 48 KB, `latest.json` 15 KB (pedido desde el `<head>` de la portada, antes que los scripts, con una sola descarga), boletín 1 KB. Total: 134 KB, bajo el límite de 200 KB (la primera versión medía 154 KB porque traía uPlot en la carga). Al abrir la primera estación: uPlot 22 KB, `impactos.json` 5 KB y, si se pide la temporada, `season.json` 6 KB. Solo con 4G informada o a pedido: MapLibre 211 KB más 9 KB de CSS, `cuencas.json` 21 KB y `mapa-interactivo.js` 2 KB (244 KB en total).
- **Verificación.** Tests: Python 98 (la prueba del armado ahora mira la barra, el sprite, el mapa base y su JSON en vez de la clase del mapa viejo); Worker 53. Capturas con Chrome sin ventana a 1440×900, 390×844 y 360 px, en claro y oscuro; MapLibre probado con SwiftShader (WebGL por software) y el respaldo SVG con WebGL apagado; carga con conexión lenta (skeleton); datos viejos con copias alteradas de `latest.json`; flujo de teclado y de historial (abrir, Escape, foco de vuelta, Atrás), hoja inferior y cambio de modo. Consola sin errores (solo avisos de rendimiento del WebGL por software de SwiftShader).
- **Corrección de lo dicho en la primera versión.** Se escribió «A 360 px no hay desborde horizontal», pero solo se había medido con los datos del día: con datos viejos, las etiquetas de estado se salían de su tarjeta (el panel medía 451 px a 360, y «ROJO | SIN DA…» quedaba cortado; a 1024 y 1440 pasaba con Macará y Cabo Inga). Ahora las etiquetas se parten en dos líneas y se midió el ancho del documento y del panel (scrollWidth contra clientWidth) con seis variantes de datos (normal, Eguiguren cortado en rojo, Ñácara cortado en naranja, SENAMHI sin datos nuevos, todo con 5 horas de atraso y Eguiguren sin umbrales), a 360, 390, 1024 y 1440 px, en el resumen y en siete estaciones: sin desborde en ninguna. También se había descrito la búsqueda de avisos de la escala como «primero el de la misma estación, después el del mismo río, después Piura o Chira»: el código aceptaba además cualquier río (ver arriba).
- **Lo que salió de la portada y lo que volvió.** Con el rediseño salieron de la portada la barra de umbrales de cada río (D45), el gráfico de 72 horas con sus umbrales y la nota del rojo, y D51 no lo decía. Volvieron, en cada tarjeta de río, los umbrales de SENAMHI en una línea («Umbrales de SENAMHI: amarillo desde 900 · naranja desde 1 290 · rojo desde 1 900 m³/s») y, en la del río Piura, la nota del rojo con su enlace a «¿Cuánto aguanta el río?». La barra y el gráfico con umbrales no vuelven a la tarjeta: la tarjeta lleva el porcentaje del umbral siguiente, la línea de umbrales y una miniatura de 72 horas, y el panel de la estación tiene el hidrograma con las bandas de color y la escala de «Cómo afecta este nivel». También volvieron a la tarjeta en el celular la hora del dato y el aviso de SENAMHI, que la primera versión ocultaba por debajo de 900 px.
- **Revisión independiente (mismo día).** Sin críticos. Además de lo anterior: el lector de pantalla lee el contenido de las tarjetas de río (salió su `aria-label`); la fila de una estación cortada da su último valor («último dato 4 dic, 17:00: 900 m³/s»); «Ir al contenido» ya no cierra la estación; con cada dato nuevo se conservan el foco y los desplegables abiertos; sin JavaScript no se ve «Copiar texto»; el recuadro de datos desactualizados (`role="alert"`) solo se reescribe si cambia; el amarillo de los rótulos de umbral pasa de #9a7200 (4,39:1 sobre blanco) a #8a6600 (5,27:1); cuando pasan crecidas por dos estaciones, la segunda oración empieza con mayúscula y la llegada se rotula «(estimación del observatorio)»; se borró la rama compacta de `lineChart`, que ya no usaba nadie.
- Alternativas descartadas: MapLibre en la carga inicial (unos 220 KB comprimidos, más que todo el presupuesto); teselas de OpenStreetMap como base (dependen de un servidor ajeno y de buena conexión); Chart.js (más pesado que uPlot); un SPA o un paso de compilación.
- Pendiente: probar MapLibre con WebGL real y en un teléfono con 3G (en esta máquina solo con SwiftShader); probar en un navegador de verdad la capa de teselas de OpenStreetMap (no se pidieron teselas en las pruebas automáticas); medir con una conexión 3G real el tiempo hasta el primer dibujo; revisar con un lector de pantalla el orden de lectura del panel y de los puntos del mapa.
- Decidido el 5-dic por quien hizo el rediseño, siguiendo la maqueta que aprobó Luis (falta que Luis lo confirme): en Puente Eguiguren, la ciudad va primero y el Bajo Piura después; la hoja inferior del celular abre a media altura; el «Mapa detallado» sigue con las teselas de OpenStreetMap, opcional.


**D52. Jerarquía de la portada, menú en dos grupos, guía de primera visita y arreglo del hidrograma en celulares (5-dic-2026).**
Pedido de Luis en diez puntos, solo de presentación, sin tocar datos ni umbrales. Se trabajó en la rama `jerarquia`: el arreglo del hidrograma primero y después tres ramas en paralelo (panel, mapa y navegación), unidas en `jerarquia` y revisadas por alguien que no las escribió.
- **Hidrograma en celulares (prioridad máxima).** Causa: `principal.js` le pasaba a uPlot la letra de los ejes ya multiplicada por la densidad de la pantalla (`12 × pxRatio` px) y uPlot la vuelve a multiplicar. A DPR 3 o 4 los números salían de 36 a 48 px y cortados. A DPR 2,625 (el Pixel 7 de DevTools) se veía bien por casualidad: uPlot reescribe el tamaño tomando solo los dígitos pegados a «px», y «31.5px» quedaba en «31.13px». Arreglo: la letra de los ejes va en 12 px CSS sin multiplicar; los rótulos que dibuja el código (umbrales y máximos) sí se multiplican, redondeados. Además: eje Y de 48 px, o el ancho del número más largo; al menos 28 px entre marcas del eje Y; el rótulo de cada umbral busca un lugar que no tape la curva; los rótulos de los máximos históricos van cortos en pantallas angostas y debajo de su línea si una línea de umbral pasa justo encima; un ResizeObserver ajusta el ancho sin rehacer el gráfico y, si la hoja todavía no tiene ancho, espera a tenerlo. `rios.html` usa otro gráfico (SVG con letra en px CSS) y no tenía el error: se comprobó antes y después a DPR 4. Capturas antes y después con emulación de Pixel 7 (412×915, DPR 2,625 y 2,6) y Galaxy S8 (360×740, DPR 4), en las vistas 72 h y Temporada y en `rios.html`.
- **Titular de la portada.** `headline(data)` arma, con las reglas que ya existían (`bajoSummary`, `toneOf`, `isLive`, `isOldAlert`), una frase sobre lo que viene hacia el Bajo Piura, el estado del río peor (Piura o Chira, con la estación donde ocurre) y la hora de la actualización. Con datos viejos lo dice («sin dato desde entonces», «Datos desactualizados…»); las llegadas siguen como «estimación del observatorio». Debajo, «Enviar por WhatsApp» y «Copiar texto». Sin JavaScript queda «Ríos Piura y Chira ahora».
- **Orden del panel.** Titular, río Piura, Bajo Piura, lluvia en la sierra, avisos, río Chira, estaciones y compartir (completo: WhatsApp, copiar, imagen y boletín en texto). Salen del panel la tarjeta de Poechos, los botones «Las 14 estaciones» y «Qué hacer» del celular (el teléfono sigue en la barra) y la línea «Actualizado…» propia del panel. El aviso de lluvias pasa a la tarjeta de avisos.
- **Lluvia en la sierra.** La tarjeta da la última hora en las estaciones de la parte alta (`rain_now`, con la regla de 3 horas de la página de lluvia), con la hora y el lugar de la mayor lluvia. Sin dato reciente, lo dice. Antes daba el acumulado del día anterior.
- **Sobre un umbral sin aviso de SENAMHI.** Si una estación con dato al día pasa un umbral y SENAMHI no tiene un aviso hidrológico vigente para ella, la tarjeta del río, la ficha de la estación y la página de avisos lo dicen, con la hora de la última consulta y el enlace a https://www.senamhi.gob.pe/?p=avisos-hidrologicos. Un aviso «Próximo» no cuenta como vigente. Con los datos del 5-dic aparece en Puente Simón Rodríguez (rojo, sin aviso de ríos) y, en la página de avisos, también en las estaciones del Tumbes.
- **Miniatura de 72 horas y explicaciones.** La miniatura empieza en 0 y llega hasta el mayor entre el máximo de la serie y el umbral amarillo, que se dibuja como línea punteada; sin umbral, queda como antes. Botones «i» (con el texto del glosario) para m³/s, umbral y tendencia en las tarjetas de río y en la ficha de la estación; funcionan con el dedo y con el teclado. La tarjeta de río dejó de ser un solo botón: el nombre del río es el botón y cubre la tarjeta, y los «i» y los enlaces quedan encima.
- **Mapa.** Leyenda plegable (abierta en la computadora, cerrada en el celular, recuerda la elección) que lista solo los estados presentes; la franja del Bajo Piura queda siempre. Nombres de las estaciones desde el zoom 9, en MapLibre y en el mapa liviano. Puntos mayores para Puente Ñácara, Tambogrande y Puente Eguiguren, con una fila en la leyenda que lo explica. Dos dedos para mover MapLibre en pantallas angostas táctiles (textos en español). Por debajo de 600 px no se carga MapLibre por la conexión: queda el mapa liviano y se carga al tocar el fondo o el aviso «Toque el mapa para moverlo y acercarlo»; tocar un punto abre la estación sin cargar nada. Con la elección guardada (botón «Activar mapa interactivo» o «Mapa detallado») se carga solo, salvo con ahorro de datos. Los botones + y − acercan alrededor del centro de lo visible, y MapLibre aparece donde quedó el mapa liviano.
- **Menú y páginas.** «Más» en dos grupos: «Ahora» (Mapa, Bajo Piura, Lluvia, Avisos, Gráficos por río) y «Para entender» (Cómo funciona el río, Qué pasó en cada zona, Acerca). Glosario y Estado del sistema quedan en el pie, que repite los grupos. «Qué hacer» sale del menú: es el botón de la barra. `rios.html` pasa a llamarse «Gráficos por río». Poechos es una tarjeta en la sección del río Chira (`rios.html#poechos`) con lo que tenía su página; `poechos.html` redirige allí. La tabla «¿Cuánto aguanta el río?» y sus fuentes pasan a `impactos.html#capacidad`; `rio.html` deja dos frases con el enlace y conserva el ancla `#capacidad`.
- **Hora.** Se explica una sola vez, en una franja bajo la barra superior de todas las páginas: «Actualizado hace X min · fecha y hora, hora de Perú · datos provisionales de SENAMHI», con las notas de copia guardada y fuentes caídas. En el celular va en un renglón («16:20, hora de Perú · actualizado hace 40 min»); en la portada del celular se omite «datos provisionales», que dice la nota legal del panel. Salen las líneas «Actualizado…» de cada página y las de `estado.html` e `impactos.html`.
- **Guía de primera visita.** Tres pantallas en un `<dialog>`: qué muestra el mapa, cómo leer una estación y qué hacer. Se abre sola una vez, en la primera visita a la portada (no si se llega con un enlace a una estación), y vuelve con el botón «?» de la barra en todas las páginas. «Acerca» sigue siendo la presentación larga.
- **Revisión independiente (mismo día).** Sin críticos. Dos altos, los dos en el titular: contaba los afluentes como río Piura (San Pedro en amarillo salía como «Río Piura: amarillo» sobre una tarjeta que decía NORMAL) y omitía la ciudad sobre un umbral cuando Ñácara o Tambogrande estaban peor. Ahora el titular mira el cauce principal, nombra siempre la ciudad si pasa un umbral y nombra un afluente aparte («Afluente del Piura: …») solo si el cauce principal no pasa ninguno. Medios: la llegada decía «(estimación)» sin «del observatorio»; en el hidrograma con máximos históricos, rótulos que se pisaban (ahora cada rótulo guarda su caja y prueba otro lugar, y los máximos pueden ir al centro); el aviso del mapa quieto tapaba las últimas filas de la leyenda en 360 px. Bajos corregidos: los rótulos del hidrograma no seguían el zoom del navegador; halo punteado en los rótulos de los máximos; una estación con dos avisos salía dos veces; el titular no se rehacía cuando solo avanzaba el reloj; «Datos desactualizados» salía dos veces seguidas; botones nuevos de 40 px (ahora se tocan en 44); cifras partidas en la tabla de capacidad; la explicación de la tendencia hablaba de m³/s en Salitral, que mide nivel (ahora 5 cm, como `TREND_ABS`); el foco quedaba en la página al cerrar la guía que se abrió sola. Quedan, menores: «Copiar texto» no hace nada si `latest.json` no carga (ya pasaba); con la hoja a media altura, el aviso del mapa quieto tapa el nombre de Sechura; en Gráficos por río, la serie punteada de una estación sin dato reciente se distingue de la línea del umbral solo por el color (ya pasaba).
- **Presupuesto** (gzip -9, carga inicial de `index.html`): HTML 26 KB, CSS 16, JavaScript 45 (`comun.js` 12, `ui.js` 2,5, `principal.js` 30), `latest.json` 14, Inter 47, boletín 1. Total: 148 KB (antes 134), bajo el límite de 200 KB. Bajo 600 px no se baja MapLibre.
- **Verificación.** Tests: Python 102 (nuevos: redirección de `poechos.html`, ningún enlace a `poechos.html`, la tabla de capacidad en `impactos.html`, el menú en dos grupos, los enlaces de WhatsApp sin JavaScript). El titular, con un script sobre 13 copias modificadas de `latest.json` (todo normal, aguas arriba en amarillo, ciudad cortada en rojo, todo viejo, sin datos, Chira peor, empate, un afluente en color, Ñácara en naranja con la ciudad en amarillo, Tambogrande cortado en rojo con la ciudad en amarillo, entre otros). Capturas con Chrome sin ventana a 360×740, 412×915 (DPR 2,625) y 1440×900, en claro y oscuro; MapLibre con SwiftShader; la revisión probó 22 páginas sin errores de consola (salvo el 404 de `data/reportes/recientes.json` en Reportar, que ya estaba).
- **Para que Luis confirme.** El titular empieza con «Hacia el Bajo Piura:» y da la hora de la actualización («Actualizado a las 16:20»), no la de un dato, porque cada estación tiene la suya. La guía no se abre sola si se llega con un enlace a una estación. Hasta 399 px se oculta el cuadro del logo para que quepa «?». La franja de la hora va bajo la barra también en la computadora (24 px más de barra). La leyenda tiene una fila «Punto mayor: estación principal del río Piura», para que un punto grande no se lea como más grave. Tocar el mapa bajo 600 px no guarda la elección (si la guardara, se bajarían 244 KB en cada visita). Los dos dedos van solo en pantallas angostas y táctiles. La miniatura muestra solo el umbral amarillo. Salieron del panel del celular los botones «Las 14 estaciones» y «Qué hacer», y de la tarjeta del Piura la línea rayada del Bajo Piura (la fila del Bajo Piura va justo debajo). «Reportar», cuando se abra, va en el menú después de «Avisos».
- **Pendiente.** Probar el hidrograma en un Android real con DPR 3 o más (el error y el arreglo se vieron con emulación de DevTools); probar en un teléfono los dos dedos, el toque que carga MapLibre y el arrastre de la hoja con MapLibre activo; revisar con lector de pantalla la guía, los botones «i» y el titular.

**D53. Revisión integral: confianza en el dato, páginas secundarias, tests y uso sin conexión (10-dic-2026).**
Luis pidió revisar todo el proyecto («en lo del mapa muy poco, pero sí en las otras pestañas») y, con el informe, «corrige». La revisión fue de solo lectura en cuatro partes (Bajo Piura, Lluvia y Avisos; Gráficos por río, Estado y Qué hacer; páginas de contexto y lo común; pipeline y operación) y los hallazgos graves se comprobaron contra los datos. Las correcciones se hicieron en cinco ramas en paralelo, se unieron en `mejoras` y las revisó alguien que no las escribió.
- **Avisos que vuelven vacíos.** La capa de avisos hidrológicos de SENAMHI a veces responde vacía (al menos 7 veces desde el 1-dic, con los mismos números antes y después). El 9-dic a las 16:57, con el Chira en rojo (2 379 m³/s), el sitio dijo que SENAMHI no tenía aviso. Ahora una respuesta vacía no borra avisos confirmados hace menos de 6 h: se conservan «sin confirmar» y «no hay avisos» se acepta con dos respuestas vacías seguidas. Igual con los avisos meteorológicos. El sitio y el boletín dicen qué trajo cada consulta. Campos nuevos en `latest.json`: `hydro_warnings_unconfirmed`, `hydro_warnings_confirmed_utc` y los mismos para `weather_warnings`.
- **Aviso de nivel menor.** Si una estación al día pasa un umbral y el aviso vigente de SENAMHI es de un nivel menor, se dice (8-dic: Simón Rodríguez en naranja con aviso amarillo). Mismos nombres de funciones (`overWithoutWarning`, `noWarningHtml`).
- **Dato que casi no cambia.** `flat_hours`, `flat_range` y `pechp_ref` por estación. La nota («puede ser una falla del sensor o un caudal que de verdad se mantiene»; aguas abajo de Poechos, «o una descarga constante de Poechos») sale en la ficha, la tarjeta del río, Bajo Piura, Gráficos por río y el boletín solo si la estación está en amarillo o más: con caudales bajos saltaba seguido (Hacienda Barrios, 204 horas). Caso que lo motivó: Tambogrande, 17 h entre 1 140,7 y 1 145,9 m³/s mientras el PECHP midió 528,6. El color sigue siendo el de SENAMHI.
- **Correcciones de SENAMHI.** `revised_72h` por estación. La ficha y el detalle de Gráficos por río dicen cuántas horas corrigió SENAMHI y si alguna cambió de estado (Eguiguren, 9-dic: 18 horas pasaron de normal a amarillo). La tarjeta del río no lo lleva, para no recargarla.
- **Fuentes.** Una serie horaria que responde sin lecturas nuevas, con el último dato de más de 2 h, queda como falla («respondió sin datos nuevos»). El contexto diario («mismo día del año anterior») se calcula en la primera corrida del día y el sitio da la fecha real si no es de hoy. La lluvia diaria se vuelve a consultar hasta las 12:00 y se queda la lista con más estaciones (una petición por corrida). Miraflores, San Miguel, Bernal y Chusis van por código a la zona de la ciudad y el Bajo Piura.
- **Topes de valores imposibles: se probó bajarlos y se volvió atrás.** El tope nuevo (3 veces el rojo o 1,5 veces el máximo histórico) descartaba una crecida real: 3 900 m³/s en Simón Rodríguez, 3 000 en El Tigre y Cabo Inga, que ya pasaron 2 000 esta temporada. Sigue en 10 veces el umbral rojo.
- **Boletín.** «Se actualiza cada hora» pasa a la hora de la consulta y «si tiene más de 3 horas, consulte SENAMHI». Suma las notas de avisos y del dato trabado. Los avisos van en el orden del sitio (Piura, Chira, Tumbes al final, el primero que se recorta) y cada río nombra el aviso de su estación.
- **Operación.** `actualizar_local.ps1` reintenta `git pull` 3 veces (al despertar, la red no está lista; pasó el 10-dic a las 07:29 y 09:04). `data/runs.json` registra las corridas (`pipeline/runs.py`; se siembra una vez con `pipeline/seed_runs.py`). `.github/workflows/vigilancia.yml` avisa por correo, una vez por corte, si el sitio publicado lleva 2 horas o más sin actualizarse. `fetch.yml` corre los tests antes de publicar cuando cambia algo fuera de `data/`: si fallan, ese código no se publica en esa corrida, pero el siguiente commit horario de datos lo publica sin probarlo (la barrera atrasa, no bloquea, para no cortar los datos).
- **Páginas.**
  - *Bajo Piura:* la frase «Hacia el Bajo Piura: …» bajo el título; en el celular, lo que viene de aguas arriba antes del mapa (cambia el orden de D49); avisos de SENAMHI (lluvia y estaciones); leyenda con los estados presentes; una línea para comparar con 2017 y 2023 (caudales de Sánchez Cerro).
  - *Lluvia:* las cuatro zonas siempre, cuántas estaciones publicó SENAMHI y a qué hora se consultó, nombres repetidos distinguibles, estaciones «Sin nombre».
  - *Avisos:* primero las estaciones sobre un umbral sin aviso de ese nivel; resumen arriba; avisos por río (Piura, Chira, Tumbes de referencia); próximos aparte; lugares de cada aviso de lluvia.
  - *Gráficos por río:* un gráfico por estación con sus umbrales y su nombre; «Pasó el rojo del 8 dic 16:00 al 10 dic 03:00 (máx. 2 379 m³/s)»; detalle bajo la fila tocada; afluentes del Chira plegados y fila de Poechos; dato viejo con línea continua y franja rayada; días como «8 dic» (también en la portada); textos iguales a la ficha.
  - *Fuentes y actualización* (antes «Estado del sistema», pendiente de D47): usa `isLive`, dice que se actualiza desde un equipo del autor, lista los cortes de más de 2 h de la semana, errores en palabras y un bloque por fila en el celular.
  - *Qué hacer:* teléfonos primero, el 119 aparte, citas a la vista, fecha de verificación.
  - *Qué pasó en cada zona:* índice, filas plegadas («Fuente y detalle»), fila HOY con su estado, umbrales desde `latest.json`, se arma sin JavaScript; 1998 como «máximo estimado» (con la cifra de CENEPRED); 2017 con la cita de D49; Poechos 2023 en 2 945 m³/s (Informe N.° 2186).
  - *Cómo funciona el río y glosario:* los tiempos de viaje con su muestra (pico entre 14 y 37 h en 11 crecidas, mediana 21; subida a las 5, 10 y 24 h; Tambogrande, 7 a 18 h) y la aclaración de que las llegadas usan de 10 a 36 h; esquema hasta Virrilá; glosario con anclas y términos nuevos.
  - *Común:* Open Graph en todas las páginas, ruta «Mapa › …» y h1 dentro de `<main>`, h1 de 28 px en el celular, objetivos de 44 px en menú y pie, nombres iguales en menú, pie, ruta, h1 y title. Las páginas de texto (rio, glosario, acerca, que-hacer) no llevan la franja de la hora: corrige lo que decía D52.
- **Técnico.** Una copia guardada que no calza se descarta y sigue la descarga; «buscando datos nuevos…» mientras descarga. Service worker de red primero (`site/sw.js`): sin señal, muestra la última copia como «DATO GUARDADO»; no guarda MapLibre ni el archivo histórico. Letra Inter recortada a los caracteres del sitio (47 → 35 KB, mismas capturas). Porcentaje del umbral siguiente redondeado hacia abajo (899 de 900 es 99 %, no 100 %). Tests de JavaScript en `tests/js/` (reglas de `comun.js`, el titular de D52 con un DOM de juguete, avisos, gráficos, estado, service worker) y un test de paridad entre el boletín y el sitio, que encontró una diferencia real en la tendencia justo en el piso (corregida en el JS).
- **Revisión independiente (mismo día).** Sin críticos. Altos: el boletín dejaba fuera el aviso de Eguiguren (tomaba los 3 primeros en el orden de SENAMHI) y el tope de valores imposibles podía descartar una crecida real; los dos corregidos. Medios corregidos: Bajo Piura y Gráficos por río sin la nota del dato trabado ni la de lista sin confirmar, porcentaje distinto en el resumen de Gráficos por río, dos rangos de tiempo de viaje sin explicar, la vigilancia podía no avisar si GitHub atrasaba una corrida, «la consulta falló» en estaciones que no fallaron. Bajos corregidos: la escala de la ficha afirmaba «no hay aviso» sin decir de qué consulta, «consultados cada hora» en Avisos, «1 avisos», miles sin espacio, una nota pegada a su título, «sin dato reciente» repetido. Quedan: la barrera de tests en `fetch.yml` solo atrasa (arriba); «AMARILLO» se sale de su recuadro en la ficha a 1440 cuando las tres cajas van en una fila (ya pasaba); una estación de aguas arriba sobre un umbral sin aviso no se dice en la tarjeta de la portada ni en el boletín.
- **Presupuesto** (gzip -9, carga inicial de la portada): 147 KB (antes 149; la letra bajó 12 KB y el JavaScript subió 7). `sw.js`, 2 KB después de la carga.
- **Verificación.** Tests: Python 178 (antes 102), JavaScript 99 (antes ninguno del sitio). Capturas de las 13 páginas a 360, 412 (DPR 2,625) y 1440, claro y oscuro, sin errores de consola de nuestro código ni desplazamiento horizontal. Escenarios con `latest.json` alterado: avisos sin confirmar, Tambogrande trabado en naranja, todo con 18 h de atraso, y el `latest.json` viejo del 28-nov.
- **Para que Luis confirme.** «Fuentes y actualización» como nombre. La ruta empieza en «Mapa». Bajo Piura en el celular: aguas arriba antes del mapa. La tarjeta de avisos de la portada, más larga (nombra nivel y estación). La regla de reconsulta de la lluvia diaria hasta las 12:00 (sale de un patrón, no de una prueba). La nota del dato trabado solo en amarillo o más. Poechos 2023 en 2 945 m³/s (el Informe N.° 2028 de los 3 200 no está transcrito en `docs/`). La ventana de llegada sigue en 10-36 h aunque una subida empezó a las 5 h: bajarla es decisión de Luis. La tarea de Windows sin despertar al equipo (ver Pendiente).
- **Pendiente.** Que la tarea `ObservatorioRioPiura` despierte al laptop (`-WakeToRun`) y que no se suspenda enchufado: es un cambio en la configuración de Windows y lo decide Luis; ninguna noche desde el 30-nov hubo datos entre la 1 y las 5. Antes del pico de lluvias, un equipo siempre encendido o la API oficial de SENAMHI (D43). Correr `python pipeline/seed_runs.py` una vez en el repositorio principal después de publicar. Probar el service worker en GitHub Pages y en un celular, y la vigilancia en GitHub. Máximos históricos con fuente para El Tigre y Cabo Inga. La lluvia horaria de noche se pierde (no hay respuesta de ejemplo de `/time-series` para armarlo sin consultar).

**D54. Lluvia: «¿fue mucha?» con la calificación de SENAMHI y un orden como el de los servicios de lluvia (10-dic-2026).**
Luis: en la página de Lluvia «no es claro qué significa 23 mm, si es mucho o no», el orden se puede mejorar; revisar cómo lo hacen las mejores webs.
- **Qué hacen otros** (revisión con fuentes): Environment Agency, BoM, AEMET y NWS rotulan cada cifra con su periodo y su hora («24 h hasta las…»), muestran al menos la última hora y el día, agrupan las estaciones por cuenca, responden «¿es mucho?» frente al clima de cada lugar (deciles del BoM, porcentaje de lo normal del NWS, percentiles de SENAMHI) y usan una escala secuencial azul o verde para la cantidad. Los boletines de SENAMHI abren con un resumen en palabras.
- **¿Es mucho?** SENAMHI ya califica la lluvia diaria de cada estación (el campo `extreme` de la API): «día lluvioso» sobre su percentil 90, «muy lluvioso» sobre el 95 y «extremadamente lluvioso» sobre el 99, calculados con los días con lluvia de esa misma estación (Nota Técnica 001-SENAMHI-DGM-2014, https://www.senamhi.gob.pe/load/file/01402SENA-6.pdf). El sitio lo dice en días de cada 100 («solo 1 de cada 100 días con lluvia allí llega a tanto») y con un ejemplo real de por qué los milímetros no se comparan entre estaciones: el 30 nov, 6,2 mm en Bernal fueron un día extremadamente lluvioso; el 1 dic, 24 mm en Santo Domingo, un día muy lluvioso. No se muestran los umbrales en milímetros del anexo de SENAMHI (periodo 1964-2014): no coinciden con la calificación que da la API (Chulucanas, 28,9 mm calificado extremadamente lluvioso el 9 dic; el anexo pone ese nivel sobre 93,4 mm), probablemente porque la API usa otro periodo o umbrales por mes; no está verificado.
- **Intensidad por hora.** SENAMHI no publica una escala por hora; se usa la de AEMET (Manual de uso de términos meteorológicos, 2023): débil hasta 2 mm, moderada hasta 15, fuerte hasta 30, muy fuerte hasta 60, torrencial más. Se dice en la página y en el glosario.
- **Orden de la página.** Resumen arriba en dos frases (día completo y última hora, cada una con su fecha u hora), aviso de lluvias de SENAMHI, lluvia del día por zona (según a dónde va el agua, como antes) con la leyenda «¿Fue mucha lluvia?», cada estación de mayor a menor con una barra a todo el ancho y su calificación en palabras, la lista completa con la columna de calificación, y al final la última hora en la sierra con la intensidad de cada estación. La ciudad y el Bajo Piura van siempre en el resumen.
- **Colores.** Escala azul de cuatro pasos (sin calificación, lluvioso, muy lluvioso, extremadamente lluvioso), validada en claro y oscuro. SENAMHI usa gris, amarillo y naranja en sus boletines, pero aquí esos colores son los estados del río y se confundirían. La calificación siempre va escrita.
- **También:** la tarjeta de lluvia de la portada dice la intensidad («1,3 mm (débil)»); el boletín dice la calificación de la mayor lluvia del día; el glosario explica los dos términos.
- **Verificación.** Tests: Python 179, JavaScript 103 (nuevos: calificación, su significado e intensidad por hora; la línea del boletín). Capturas a 360, 412 oscuro y 1440 con los datos de hoy y con la lluvia del 27-nov (37 estaciones, 10 calificadas).
- **Para que Luis confirme.** Azules en vez de los colores de SENAMHI. La escala de AEMET para la lluvia por hora. Las estaciones sin calificación no llevan una etiqueta (lo explica la leyenda).

**D55. Lluvia en un mapa de puntos por estación, al estilo del BoM (10-dic-2026).**
Luis: la página de Lluvia (D54) todavía tenía mucho texto; pidió algo más visual e interactivo, tipo mapa, como las webs meteorológicas de países como Bélgica o Suiza.
- **Qué hacen otros** (revisión con fuentes): MeteoSwiss, mapa de estaciones con selector de variable y ficha con gráfico al tocar; KMI (Bélgica), radar con línea de tiempo y tabla horaria «données non vérifiées», sin mapa de estaciones de lluvia; KNMI y DWD, mapas diarios con conmutador gráfico/tabla y aviso de que son una idea general; Yr, ficha con botones de periodo y «Missing data»; BoM (Australia), el más parecido a este caso: puntos por estación coloreados por deciles de cada estación, «Map | Table», pestañas de periodo, «show on map» desde la tabla y «Map contains unchecked data». SMHI y KNMI advierten que rellenar el espacio entre estaciones se aparta de la lluvia real aun con cientos de estaciones: aquí hay de 12 a 50, así que no se rellena.
- **Ubicación de las estaciones.** La lista de lluvia diaria no trae coordenadas: se tomaron una vez del catálogo de estaciones activas de SENAMHI (`pipeline/geo_lluvia.py`, una consulta; `pipeline/config/rain_geo.json`, 65 estaciones de Piura). Cubre 59 de las 61 estaciones vistas desde el 27-nov; las dos sin nombre (SPM00001 y SPM00002) no están en el catálogo y van solo en la lista. Si aparecen estaciones nuevas sin ubicación, se vuelve a correr el script.
- **La página.** Título, aviso de lluvias de SENAMHI y el mapa: botones «Ayer · 9 dic» y «Última hora · 16:00» (con el número de estaciones; recuerda la elección), una línea con el periodo y la cobertura, el mapa base propio (SVG, sin MapLibre) ajustado a las estaciones con algunos pueblos para orientarse, un punto del mismo tamaño por estación (en «Ayer», del color de la calificación de SENAMHI; en «Última hora», de la intensidad de AEMET), el valor junto al punto cuando no se pisa con otro, «no llovió» como anillo gris y «sin dato reciente» como anillo punteado. Al tocar un punto o una fila se abre la ficha: distrito y altitud, milímetros, calificación o intensidad con su significado, la zona y qué implica, y en «Última hora» un gráfico de barras de las últimas 24 horas con los huecos marcados. La lista va de mayor a menor (10 filas y «Ver las N estaciones») y está sincronizada con el mapa. Debajo: el resumen en palabras de D54, una línea por zona y la fuente. La explicación larga queda en «¿Cómo se lee?».
- **Archivo y peso.** La página usa su propio `site/js/lluvia.js` y ya no carga `app.js` (las otras páginas bajan 3,7 KB). Carga inicial de lluvia.html: 129,5 KB comprimidos (antes 120,1). `rain_now` trae `series_24h` (las 24 horas que terminan en la hora de la corrida, con `null` donde falta).
- **Verificación.** Tests: Python 181, JavaScript 118 (nuevos: proyección, orden, colocación de valores sin solaparse, colores por clase e intensidad, textos de la ficha, `series_24h`, inserción de `rain_geo`). Capturas a 360, 412 (DPR 2,625) y 1440, claro y oscuro, con los datos de hoy y con la lluvia del 27-nov (39 estaciones), con una estación seleccionada y en «Última hora».
- **Para que Luis confirme.** Que el resumen en palabras vaya debajo del mapa. Que con muchas estaciones se oculten algunos valores en el mapa a 360 px (el 27-nov, 6 de 32; siguen en la ficha y la lista). Que se diga «datos preliminares de SENAMHI, sujetos a revisión y validación» y no «sin control de calidad», que no tiene fuente. «Estaciones automáticas de la sierra» incluye Chulucanas (89 m) y Morropón (128 m): habría que decir «de la parte alta y media».
- **Pendiente.** Probar el toque en un celular y con lector de pantalla. Un historial de la lluvia diaria por estación permitiría barras de los últimos días en la ficha, como Yr y WarnWetter; hoy el pipeline solo guarda la lista del último día.

**D56. Lluvia: primero dónde se mide y después un mapa con nubes, encuadre fijo y zonas (10-dic-2026).**
Luis, sobre el mapa de puntos de D55: «¿no sería mejor como nubecitas o algo así? Sería conveniente explicar que hay estas mediciones en estos centros, y luego ya hacerlo más interactivo con el mapita bien centrado», con la ayuda de alguien que busque bien cómo se hace.
- **Qué encontró la revisión** (notas en el scratchpad de la sesión, `lluvia/experto/notas.md`): ningún servicio oficial dibuja nubes para la lluvia medida (AEMET, SEPA y BoM usan punto y número), pero los pictogramas sirven para lo literal si van con palabras o leyenda (OMM, TD-1080 §5.10); la forma sirve para categorías y la cantidad la da el número (Bertin); color más pictograma tolera bien la superposición (Korpi et al., Cartographic Perspectives 76); el color solo no basta (NWS Hazard Simplification, WCAG 1.4.1). KNMI explica sus dos redes (automáticas continuas y pluviómetros leídos una vez al día) con un mapa antes de los datos. Encuadre: incluir el contexto y mantenerlo constante (Apple, OMM); en el celular, un dedo desplaza la página, no el mapa, y sin grupos numerados (NN/g).
- **La página.** Bajo el título, «Lluvia medida por SENAMHI en Piura: el total del día y la última hora». Luego el aviso de lluvias y «¿Dónde se mide la lluvia?»: un mapa pequeño de la red (■ las 8 estaciones de cada hora, ● las 35 que dan solo el total del día, contando cada lugar una vez) y tres líneas, que terminan en «Entre una estación y otra no se sabe cuánto llovió». Después el mapa interactivo: pestañas «Total del día» y «Última hora» (nunca las dos cantidades en un mapa), encuadre fijo de todo el departamento con ocho pueblos (Piura, Sullana, Paita, Sechura, Chulucanas, Morropón, Huancabamba, Ayabaca) y botones de zona («Todo», «Alto Piura», «Ciudad y Bajo Piura», «Alto Chira», «Bajo Chira») que amplían de 1,8 a 3 veces, sin arrastre. Ficha al tocar, lista de mayor a menor sincronizada (tocar una fila amplía a su zona), resumen en palabras, «Por zona» y la fuente, como en D55.
- **Íconos** (un mismo sistema en los dos modos; siempre con gotas cuando llovió, porque una nube sin gotas o un sol se leen como pronóstico): llovió sin calificación de SENAMHI o débil (AEMET), nube clara con una gota; lluvioso o moderada, dos gotas; muy lluvioso o fuerte, tres; extremadamente lluvioso o muy fuerte, tres gotas, más oscura y con borde grueso; no llovió, un círculo con «0»; sin dato reciente, una raya gris. El color (escala azul `--rc0..--rc3`) solo refuerza; la leyenda pone la palabra junto a cada ícono. En «Todo» van los números de los 5 mayores y el de la estación elegida; dentro de una zona, todos los que no se pisen.
- **Datos.** `pipeline/temporada_lluvia.py` recorre el historial de git de `data/latest.json` (sin red) y marca en `rain_geo.json` las estaciones que dieron lluvia diaria desde el 27-nov (54 códigos); las del catálogo que nunca dieron lluvia (26) no se dibujan. Escribe en `rain_zones.yml` el recuadro de cada zona y de «Todo». Si aparecen estaciones nuevas, se vuelve a correr (un test avisa si los recuadros no corresponden). Porculla, que SENAMHI a veces publica con su ubicación en el código, va a «Otras estaciones».
- **Peso.** Carga inicial de lluvia.html: 136,1 KB comprimidos (antes 129,9).
- **Verificación.** Tests: Python 192, JavaScript 130. Capturas a 360, 412 (DPR 2,625) y 1440, claro y oscuro, con los datos de hoy y con el 27-nov, en «Todo» y en las zonas, con una estación elegida y en «Última hora»; hoja de íconos ampliados. Sin errores de consola ni desplazamiento horizontal; funciona con un `latest.json` viejo.
- **Para que Luis confirme.** El texto de la red cuenta 8 + 35 lugares en vez de «hasta unas 50». En el celular, la explicación de la red va antes del mapa (como pidió), así que el mapa interactivo empieza debajo de la primera pantalla. Los íconos: conviene mostrarlos a unos vecinos antes de darlos por buenos. En «Alto Piura», una estación de otra zona puede quedar cortada en el borde.
- **Pendiente.** Probar el toque en un celular real y con lector de pantalla; la fluidez de la ampliación en un teléfono de gama baja; «estaciones automáticas de la sierra» bajo las pestañas debe decir «de la parte alta y media», como la red.

**D57. Boletín de WhatsApp: el veredicto arriba, cifras con unidad y la base de cada llegada (13-dic-2026).**
Luis trajo una crítica del boletín (encabezado sin veredicto, cifras sin magnitud, Chira «normal» a 591 de 600, Poechos de hace tres días, pie de seis líneas) y lo fuimos ajustando línea por línea. Se tomó casi todo; no se tomaron «Hoy: sin riesgo por el río» (el sitio no es fuente oficial y no puede afirmar que no hay riesgo), «muy alto para esa estación» (escala inventada: va la calificación de SENAMHI), «nada en camino que preocupe» (juicio: va el dato), «no pasa por el Bajo Piura» (el mensaje también lo leen en el valle del Chira) ni dos versiones corta y completa (la completa es el sitio).
- **Encabezado:** día y fecha, y una sola hora, la del último dato de Puente Eguiguren («dato de las 11:00»; con dato viejo, «último dato de la ciudad: …»).
- **Segunda línea en negrita: el veredicto**, con las mismas reglas que el titular de la portada (D52) portadas a Python (`text.headline`) y un test de paridad en los 13 escenarios del titular, la copia de pruebas y varias horas. Con todo normal, el titular del sitio y el boletín dicen ahora «Los ríos Piura y Chira están por debajo de los umbrales de SENAMHI.» (antes: «Hacia el Bajo Piura: aguas arriba … caudal normal y sin subir. Ríos Piura y Chira: ninguna estación sobre un umbral de SENAMHI.»). Con un aviso de lluvias vigente de nivel fuerte o más se agrega «Rige un aviso de lluvias de nivel {nivel} hasta el {fecha}: la lluvia puede inundar calles aunque el río esté normal.»
- **La base de cada llegada**, en el titular del sitio, en Bajo Piura y en el boletín, desde un campo `basis` de `transit.yml` que llega a `latest.json` (`downstream[].basis`): Tambogrande, «en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro»; Ñácara, «en 11 crecidas de 2026, el pico tardó de 14 a 37 horas; la subida puede empezar antes». Se descartó «con mucha agua, puede llegar antes»: la tabla del PECHP lo sugiere, pero en 2017, con más de 3 000 m³/s, tardó de 15 a 20 horas (docs/tiempos-transito.md §2.7).
- **Cada río:** la estación en el título; «, casi en {siguiente}» si está al día y a 90 % o más del umbral siguiente (no cambia el color); «397 m³/s. Subió 27 m³/s en las últimas 6 horas. El amarillo empieza en 900 m³/s» (toda cifra con unidad, sin «Δ» ni «6 h»); aguas arriba con su hora si no es la del encabezado y «con menos/más agua que hace 6 horas»; la llegada no se repite si ya está en el veredicto; «Bajo Piura: no tiene estación. La más cercana es Puente Eguiguren, en la ciudad, antes de Catacaos: 397 m³/s». El aviso de ríos de SENAMHI de la estación y las notas de D53 van como viñetas; la nota de umbral sin aviso ahora también sale para Ñácara y Tambogrande.
- **Poechos** solo si la lectura de las 07:00 del PECHP tiene menos de 24 horas; el pie nombra al PECHP solo entonces.
- **🌧️ Lluvia:** avisos en palabras («Aviso de SENAMHI de nivel extremo hasta el 14 dic, y otro del 15 al 17 dic»), la última hora si alguna estación de la sierra midió 1 mm o más (intensidad de AEMET) y la mayor lluvia del día anterior con la calificación de SENAMHI. Un aviso de lluvia vencido ya no se lista.
- **Pie en tres líneas:** autoridad y teléfonos; «Datos de SENAMHI, provisionales. Tendencias: estimación del observatorio.» (con «y llegadas» cuando hay una); «Si lo recibe horas después, vea el dato actual: {enlace}».
- **Imagen** `boletin.png` alineada con el texto (avisos sin número, «casi en amarillo», Poechos con la misma regla); se corrigió un corte de «2 000 m³/s» al partir líneas y un test comprueba que ningún texto se sale.
- Con los datos del 13-dic a las 11:20, el mensaje pasa de 25 a 18 líneas (14 con texto). Tests: Python 211, JavaScript 135.
- **Para que Luis confirme.** El cambio del titular del sitio con todo normal (se pierde «sin subir», que sigue en la viñeta de aguas arriba). El veredicto conserva «Hacia el Bajo Piura:» y las fechas completas de la ventana («entre el 13 dic a las 17:00 y el 14 dic a las 04:00») por la paridad con el sitio. Pendiente: verlo en un WhatsApp real.

**D58. Bajo Piura alrededor del esquema del río (15-dic-2026).**
Luis pidió rediseñar `bajo-piura.html` (referencias: vigicrues.gouv.fr, el río como corredor; pegelonline.wsv.de, valores sobre el mapa; check-for-flooding, acordeones) y aprobó un mockup estático en dos rondas antes de implementarlo.
- **Estructura.** En la computadora, el esquema del Bajo Piura a la derecha, a toda la altura disponible, y un riel de 320 px con el veredicto, la tarjeta de la ciudad, el aviso de lluvias, dos acordeones y los enlaces; el riel acompaña el desplazamiento solo si cabe en la pantalla. En el celular y la tableta: veredicto, ciudad, aviso, aguas arriba, mapa (máximo 70vh, sin desplazamiento propio), ficha del pueblo, acordeones y enlaces.
- **Veredicto** (`bajoVerdict` en comun.js; `bajoSummary` no cambia, por la paridad del titular y el boletín de D57): con aguas arriba al día, sin color, sin subir ni llegada en camino, y Eguiguren sin color ni subida, «Por ahora no viene una crecida por el río.»; si no, el texto de `bajoSummary`. Con un aviso de lluvias vigente de nivel fuerte o más que nombre Piura, se agrega «Pero rige un aviso de lluvias de nivel {nivel} hasta el {fecha}: la lluvia puede inundar calles y drenes aunque el río siga normal.» (o «Además, rige…» en los otros casos). «Por ahora» y «de nivel extremo» en vez de «lluvias extremas», del texto de Luis: el dato de aguas arriba puede cambiar en horas y lo extremo es el nivel del aviso.
- **Mapa.** Lienzo extendido 50 unidades hacia arriba (viewBox `0 -50 400 633`, `analysis/mapa/build_map.py` regenerado sin red): ahí entra el río y van las tarjetas de Puente Ñácara y Tambogrande, con un conector punteado (estilo pegelonline). Corredor gris, río con animación de flujo (apagada con prefers-reduced-motion y fuera de la vista), tramo de la ciudad hasta Eguiguren con el color de su estado, píldora del caudal a la izquierda del punto con borde del color del estado, «124 km sin estación hasta el mar» a mitad del tramo. Las etiquetas sobre el mapa se escalan con su ancho. El resto del río no se pinta con el estado de Eguiguren: no hay estación y daría a entender que se sabe.
- **Tarjeta de la ciudad:** valor grande, estado, «Estable · +8 m³/s en 6 h» (`trendText`: palabra, signo y cambio en 6 h), barra del % del umbral siguiente, hora y «Es la última estación antes del Bajo Piura»; notas de D53 debajo cuando corresponden.
- **Fichas de los pueblos**: cerradas por defecto; mouse, toque, Enter o Espacio; hacia el mar en la computadora, debajo del mapa en el celular. Los hechos están en `pipeline/config/bajo_pueblos.yml` (6 pueblos, 8 hechos de 2017 y 2023), con su fuente de `impacts.yml`; un test comprueba año, fuente y texto. La filtración de 2023 fue en el «sector Rinconada de Catacaos» (Correo, 15-mar-2023, verificado en la nota original), no en Rinconada Llicuar.
- **Acordeones:** «¿Cuánto tarda el agua en llegar al Bajo Piura?» (INDECI 2017, sin cambios) y «¿Qué pasó con caudales parecidos?» (2023 y 2017, un dato por oración, con la aclaración de que son caudales de Sánchez Cerro).
- **Aviso de lluvias en todo el sitio** con el color de su nivel (moderado amarillo, fuerte naranja, extremo rojo) y sin repetir la fecha: «Dos avisos vigentes hasta el 17 dic» cuando terminan el mismo día.
- **Peso:** 133 KB comprimidos en la carga inicial de bajo-piura.html (antes 126). Tests: Python 217, JavaScript 145.
- **Pendiente.** Probar en un teléfono real el toque de las fichas (su zona es de 20 a 24 px: los pueblos están muy juntos), el foco con Tab y la animación en un celular de gama baja.

**D59. Página «Quebradas» con el aviso de activación de quebradas de SENAMHI (15-dic-2026).**
Luis pidió quebradas en el bloque de lluvia con una propuesta propia: una página «Quebradas y drenes», un estado calculado con la lluvia de la última hora y trazados de quebradas y drenes. Se evaluó contra lo que se vio el 13-dic en Alertas FEN (`docs/benchmarks.md` §21). Luis aprobó lo recomendado y después la maqueta.
- **Estado: el aviso oficial, no una regla propia.** Se descartó la regla «lluvia > 0 en la última hora → puede activarse». Habría convertido al sitio en una fuente de alerta paralela (principio 2). Además, 0 mm también es un umbral inventado, y las 8 estaciones con lluvia de cada hora están en la parte alta y media. También habría contradicho a SENAMHI: el 15-dic regía el aviso de lluvias de nivel extremo, y el aviso de quebradas marcaba solo 7 zonas de nivel 2. El estado es el aviso de activación de quebradas de SENAMHI (capa `g_acti_quebrada:view_av_activ_qdra` del GeoServer, una consulta por corrida). La lluvia medida va al lado, como contexto.
- **Pipeline.** `senamhi_wfs.ravine_warnings`, `pipeline/transform/ravines.py` y `run.fetch_ravine_warnings`. Cada zona queda como el centro de su polígono, con 3 decimales. Lleva provincia y distrito con tildes (`rain_zones.yml` y `quebradas.yml`) y la marca `city_or_lower` (zona ciudad-bajo-piura de `rain_zones.yml`). Sigue la misma regla de respuesta vacía que los avisos (D53). Cada día con zonas se archiva en `data/avisos/quebradas/{fecha}.json`, sin la hora de la consulta. En `latest.json` pesa 2,4 KB comprimidos con las 249 zonas del 13-dic.
- **Niveles y vigencia (`docs/quebradas.md` §1).** Nivel 2 es amarillo, 3 naranja y 4 rojo, según INDECI/COEN, boletín 074-2023. Cada nivel lleva su nombre escrito y una figura propia (círculo, triángulo y octágono), no solo el color. Los nombres de severidad (moderada, fuerte, extrema) son los de INDECI. Los textos de SENAMHI van tal cual, aunque el nivel 3 dice «magnitud moderada», igual que el 2. El aviso rige 24 horas desde las 13:00. El sitio y el boletín dicen «hasta el 16 dic a las 13:00» y no repiten un aviso vencido.
- **Lo que no cubre.** Una investigación documental (`docs/quebradas.md` §1.5) revisó los avisos del 26-nov, 10-dic y 13-dic: ninguno tuvo zonas en la ciudad ni en el Bajo Piura. El del 15-dic tampoco. Según SENAMHI, el aviso es para huaicos en quebradas y cuencas pequeñas; la versión de 2020 excluía las pendientes menores de 4,1°. Por eso se quitó «En la ciudad y el Bajo Piura, ninguna» de la maqueta, del veredicto, de la portada y del boletín: se leería como que allí no hay peligro. En su lugar hay una nota fija en la página. La ciudad y el Bajo Piura se nombran solo si hay zonas allí.
- **Página `quebradas.html`** (patrón de Bajo Piura, D58). Lleva:
  - el veredicto, el aviso de lluvias, la nota fija y la cita de INDECI sobre no cruzar quebradas (`actions.yml`);
  - el conteo por nivel, con la vigencia;
  - la lluvia de la última hora (`rainText`, movido de `principal.js` a `comun.js`);
  - tres preguntas: los textos de cada nivel, qué pasó antes (8 hechos con fuente de `quebradas.yml`) y por qué no se dibuja cada quebrada;
  - un mapa con las zonas sobre el mapa base de la portada, con el encuadre de Lluvia;
  - la lista y la ficha por distrito. La ficha se abre tocando el mapa o la lista; con el teclado, desde la lista.

  No se dibujan quebradas ni drenes: todavía no hay un trazado citable completo.
- **Conexiones.**
  - «Quebradas» en el menú «Ahora» y en el pie, después de Lluvia.
  - Una tarjeta en el resumen de la portada y un recuadro en Lluvia, solo si hay un aviso vigente con zonas.
  - La capa «Quebradas» en el mapa de la portada, apagada al inicio; el sitio recuerda la elección.
  - Una línea en el bloque de lluvia del boletín, solo con zonas de nivel 3 o 4.
  - «SENAMHI: activación de quebradas» en Fuentes y actualización.
- **Peso y tests.** La carga inicial de `quebradas.html` pesa 131 KB comprimidos. La portada pesa 157 KB con las 249 zonas del 13-dic. Tests: Python 239 (antes 222) y JavaScript 160 (antes 153).
- **Para que Luis confirme.**
  - El texto de la nota fija.
  - Los tres hechos nuevos del historial: dos de INGEMMET (Informe A6787, 2017) y uno de la Defensoría (Reporte N.° 001-2026). Salen de la investigación, que los marcó VERIFICADO, y no se releyeron aparte.
  - Que el boletín lleve la línea solo con nivel 3 o 4.
- **Pendiente.**
  - Los trazados: fajas marginales de ANA (El Gallo, Alto El Gallo y Pajaritos) y drenes de OpenStreetMap, que son parciales.
  - Confirmar con más archivos diarios que el aviso nunca marca la ciudad, y medir la hora a la que se publica.
  - Una capa de cuencas ciegas: la ANIN contó 730, pero no hay mapa público.
  - Probar en un teléfono el toque en el mapa.

**D60. Paquete de diseño, fase A: contenedor y cabecera comunes, sin columnas muertas, mapas ajustados, Lluvia y Quebradas (15-dic-2026).**
Luis pidió un paquete de 19 puntos. Esta fase hace los puntos 15 a 18 (diseño general) y 1 a 9 (Lluvia y Quebradas); «Mi zona» (10 a 14) va aparte. Se trabajó en la rama `paquete` (worktree `C:\60_wt\paquete`), sin consultar SENAMHI: el aviso de quebradas se probó con dos respuestas guardadas (15-dic, 7 zonas; 13-dic, 249) y con copias de `latest.json` con la fuente caída.
- **Contenedor (punto 16).** Todas las páginas salvo la portada usan `.page .wrap`: 1 200 px y, desde una ventana de 1 440 px, 1 360 px, centrado y con los mismos márgenes (16 px en el celular, 32 desde 720). Salen los 820 px de las páginas de lectura y la fórmula de Bajo Piura (D58), que crecía de 1 080 a 1 360 según el alto de la pantalla: en una ventana de 1440 × 900 medía 1 080. El texto no pasa de unos 70 caracteres por línea: párrafos y listas con `--measure: 32em`. Se midió en el navegador: la línea más larga tiene 71 caracteres (con 37em eran 82). Los avisos y las notas se angostan a su texto.
- **Bajo Piura (puntos 16 y 17).** El mapa sigue ajustado al alto de la pantalla (D58) y ahora va centrado en su columna. A 1440 × 900 mide 403 × 700 px en un contenedor de 1 360, con aire a los lados. No se tocó el esquema (viewBox, tarjetas, rótulos).
- **Cabecera (punto 18).** Ruta, título, veredicto por reglas y, si los hay, avisos o botones, con 16 px entre uno y otro (`.page-head`, `.page-verdict`).
  - Avisos usa su resumen de dos líneas (`avisosLines`).
  - Gráficos por río usa el titular de la portada sin la hora: `headline` pasa de principal.js a comun.js.
  - En Bajo Piura y Quebradas el veredicto abre el riel, justo debajo del título. Subirlo a lo ancho bajaba el mapa de Bajo Piura unos 100 px y lo sacaba de la primera pantalla (D58).
  - Ninguna página tenía botones de acción en la cabecera; no se agregaron.
- **Sin columnas muertas (punto 15).** `stickShorter` (comun.js): en la computadora, la más corta de dos columnas acompaña el desplazamiento si cabe en la pantalla.
  - Lo usan Lluvia (mapa o lista), Quebradas (riel, o mapa y lista), Bajo Piura (antes solo el riel) y Avisos (ríos o lluvia).
  - Lo que seguía en el riel de Quebradas (lluvia medida, preguntas, enlaces) y lo plegado de Lluvia van debajo, a lo ancho.
  - Cómo funciona el río, desde 1 100 px: cada esquema va a la derecha de las secciones que explica y las acompaña al bajar; las fuentes, en dos columnas.
  - Qué pasó en cada zona, desde 1 100 px: el índice de zonas va a la derecha.
- **Mapas (punto 17).**
  - Lluvia. El «Todo» deja el 8 % de margen de cada lado: un cuarto del mapa era margen. El recuadro es el de las estaciones y los pueblos (`ALL_PAD = 0` en `temporada_lluvia.py`, `rain_zones.yml`). El mapa pone 16 px más medio ícono de margen (`fitFrame`) y mide hasta el 85 % del alto de la ventana, sin desplazamiento propio; si no cabe, se angosta y va centrado. Los números y los nombres quedan a 16 px o más del borde.
  - Cuánto contexto queda: el mar es el 7 % del recuadro (antes, 12 %). La tierra a más de 30 km de una estación o un pueblo, otro 14 %: el departamento va en diagonal y las estaciones no llenan un rectángulo. Recortar más dejaría estaciones afuera.
  - Quebradas usa el mismo encuadre, agrandado si un pueblo o una zona quedan afuera: Talara, al oeste, y el 13-dic las zonas del sur de Huarmaca.
  - Esquemas de rio.html: 18 unidades de margen alrededor del dibujo (el del río Piura tocaba el borde izquierdo) y hasta el 85 % del alto.
  - El mapa de la portada no cambia.
- **Lluvia (puntos 1 a 5).**
  - Orden: veredicto, avisos, el mapa con su lista, «Por zona» y, plegados al final, «¿Cómo se lee el mapa?» y «¿Dónde se mide la lluvia?». Cambia el orden de D56, a pedido de Luis. Sale «En resumen»: lo dice el veredicto.
  - Veredicto, con las reglas que ya había:
    - «Ahora: …», con la regla de 3 horas y la intensidad de AEMET;
    - «Ayer: máximo {mm} en {estación}», con la calificación de SENAMHI y, como pide D54, lo de la ciudad y el Bajo Piura;
    - en negrita, el aviso de lluvias que rige (`rainInForce`: nivel fuerte o más, para el Piura).
  - Botones: «Total del día · ayer, 14 dic» y «Última hora · 16:00» (`relDay`, hora de Lima).
  - Buscador: la caja «Toque una estación…» pasa a ser un campo que filtra el mapa y la lista por el nombre de la estación o de su distrito, sin tildes. La ficha aparece al elegir una estación.
  - Sin lluvia en ninguna estación con dato: «Sin lluvia en la última hora en estas 8 estaciones», sobre el mar, abajo a la izquierda. También con el total del día.
  - `lluvia.html#zona={id}` (los id de `rain_zones.yml`) abre el mapa en esa zona y lo pone a la vista, también con la página abierta.
- **Quebradas (puntos 6 a 9).**
  - Estados (`ravineState`, comun.js), con la fuente `senamhi_wfs_quebradas` de `sources`:
    - (a) «Sin aviso de activación de quebradas vigente · consultado a las {hora}», si respondió sin zonas o si el aviso venció; debajo dice cuál venció;
    - (b) «No pudimos consultar el aviso de quebradas desde las {hora}», con la hora de su último éxito, si falló;
    - si con la falla queda un aviso guardado vigente, se muestra con esa advertencia.
  - Un latest.json sin la fuente (anterior a D59) cuenta como (b), sin hora. El pipeline ya distinguía los casos (`ok` y `last_success_utc`): solo se agregó un test.
  - Veredicto en un solo bloque: el estado, el aviso de lluvias, la cita literal de INDECI (actions.yml, Nota de Prensa N.° 219-2026) y la nota fija de D59. La frase que propuso Luis («Nunca cruce un cauce con agua, a pie ni en vehículo») es una paráfrasis: no va entre comillas ni atribuida a INDECI. Con zonas, el bloque lleva el color y la etiqueta del nivel mayor.
  - Sin zonas: «Sin zonas con aviso en este momento» sobre el mapa y la leyenda atenuada. Con la fuente caída, «No pudimos consultar el aviso: el mapa no muestra zonas». Con zonas, la leyenda dice cuántas hay de cada nivel (sale la tarjeta del conteo).
  - Tooltip de cada zona, con el nivel, el distrito, el texto de SENAMHI y la vigencia. Sigue al mouse; un toque o un clic lo fija y abre la ficha del distrito. Con el teclado, la lista abre la misma ficha, que ahora dice la vigencia, y el foco vuelve a la fila (antes se perdía al redibujar la lista).
  - Contornos (decisión de Luis, «figuras + polígono grande»): las zonas de más de 3 km de lado en su rectángulo envolvente llevan en latest.json el campo `outline`. Es el anillo exterior simplificado con Douglas-Peucker en Python puro: tolerancia de 0,003° (unos 330 m, menos de 1,5 px en el mapa), 3 decimales y sin repetir el primer punto. En un MultiPolygon va la parte mayor; el 13-dic ninguna zona de Piura tenía más de una. Se dibujan debajo de las figuras, con relleno tenue y borde del color del nivel; la figura sigue diciendo el nivel. Las zonas chicas no llevan el campo, ni como null.
  - Peso de los contornos: con las 249 zonas del 13-dic, 110 contornos y 7,8 KB comprimidos más en latest.json (24,0 contra 16,2 KB).
- **Peso de la carga inicial (gzip -9).**
  - lluvia.html: 151,2 KB (antes 144,2).
  - quebradas.html: 136,8 KB (antes 128,6); 147,0 KB con las 249 zonas del 13-dic y sus contornos.
  - Portada: 158,1 KB (antes 154,5). bajo-piura.html: 144,9 KB (antes 139,9).
  - comun.js pasa de 21,6 a 24,4 KB: `headline`, `fitFrame`, los estados de quebradas y `stickShorter`.
- **Verificación.**
  - Tests: Python 243 (antes 239) y JavaScript 175 (antes 160).
  - Capturas a 360, 1366 y 1920 px, en claro y en oscuro: Lluvia, y Quebradas con zonas, sin zonas y con la fuente caída. Simulación con las 249 zonas del 13-dic: mouse, toque y teclado. Bajo Piura a 1440.
  - Sin desplazamiento horizontal ni errores de consola.
- **Para que Luis confirme.**
  - En Bajo Piura y Quebradas, el veredicto en el riel, debajo del título, y no a lo ancho.
  - El mapa de Bajo Piura centrado en su columna, con aire a los dos lados en pantallas anchas. La otra opción es pegarlo al riel, como en D58.
  - En el veredicto de Lluvia, lo de la ciudad y el Bajo Piura («en la ciudad y el Bajo Piura no llovió»), que no estaba en el patrón pedido; viene de D54.
  - El rótulo «sin lluvia» también en el total del día.
  - El umbral de 3 km y la tolerancia de 0,003° de los contornos.
- **Pendiente.**
  - La capa «Quebradas» de la portada sigue solo con las figuras. Los contornos piden una capa GeoJSON en MapLibre y, en el mapa liviano, trazados que sigan el zoom.
  - `data/schema.md` no describe `outline` (desde esta rama no se hacen commits de `data/`). Falta agregar: «`outline`: solo en las zonas de más de 3 km de lado, el anillo exterior simplificado ([[lon, lat], …], 3 decimales, sin repetir el primer punto)».
  - Probar el tooltip con un dedo en un teléfono real y con lector de pantalla.

**D61. «Mi zona», parte del pipeline: nivel de los avisos de lluvias de SENAMHI por distrito y por lugar (15-dic-2026).**
Luis aprobó «Mi zona»: la persona busca su distrito o su centro poblado y ve el estado de su río, su lluvia y los avisos vigentes que incluyen su distrito. Hasta ahora el sitio solo sabía si un aviso de lluvias regía en tres puntos (Catacaos, Chulucanas y Sullana). Esta entrada cubre el pipeline: los datos y la configuración. La página y el buscador van aparte. La base es una investigación previa del mismo día: límites de INEI, método de cruce comparado en 7 días de avisos, código de Alertas FEN y borrador de lugares.
- **Decisiones de Luis (15-dic).**
  1. El nivel de un distrito es el más alto que cubre al menos el 1 % de su área. Es un umbral del observatorio, no de SENAMHI, y se dice así. Se guarda también la fracción del área bajo cada nivel.
  2. Si un aviso es «ACTUALIZACIÓN DEL AVISO N», el N se descarta en los días que cubre la actualización. SENAMHI retira el N de su lista, aunque la API por ubicación lo siga dando como vigente (el 515 el 15-dic).
  3. Lluvia y quebradas, por separado: las quebradas siguen en `ravine_warnings` (D59).
  4. A la zona `bajo-chira` de `rain_zones.yml` se suman Bellavista, Salitral, Miguel Checa y Arenal. Paita queda fuera.
  5. El río de referencia de Morropón es Salitral (47E067B6).
  6. Pedregal Grande usa el punto del mapa del sitio (`analysis/mapa/geometria.json`), no «Nuevo Pedregal» de INEI.
- **Configuración.**
  - `pipeline/config/distritos_piura.geojson`: los 65 distritos de INEI («Límite distrital, actualizado al 2023»), simplificados a 0,002° sin huecos ni solapes (83 KB). El encabezado dice «Fuente: INEI» y cómo se procesaron. INEI no declara licencia: se cita la fuente. Son límites censales referenciales, no los legales.
  - `pipeline/config/places.json`: 38 lugares (32 distritos y 6 centros poblados del Bajo Piura), con la fuente de cada campo en `sources`. Sale del borrador de la investigación, sin los campos de control (distancia al río, «dentro del polígono», notas). Los centros poblados llevan el ubigeo de su distrito. El reservorio va con el nombre que usa `latest.json`.
  - Las claves van en inglés, como en el resto de `config/` y en `latest.json` (el borrador las tenía en castellano). Lo mismo en el GeoJSON: `ubigeo`, `id`, `name`, `name_inei` y `province`.
  - El esquema lo valida `PlacesConfig` (`pipeline/models.py`). Un test comprueba las referencias (estaciones, zonas, reservorios, anclas de impactos) y que cada lugar caiga en el polígono de su distrito: caen los 38, sin excepciones.
  - `rain_zones.yml`: los cuatro distritos de la decisión 4. Hoy no cambia la página de Lluvia: de las estaciones de la temporada (`rain_geo.json`, 27-nov a 12-dic), las únicas de esos distritos son las dos del Salitral de Morropón, que entran en `piura-alto` por código. Ojo: SENAMHI publica solo el nombre del distrito, y hay dos Salitral. Una estación nueva del Salitral de Morropón que no esté en esa lista caería en el Bajo Chira (nota en el YAML y test).
- **Fuente.** Capa `g_aviso:view_aviso` del GeoServer de SENAMHI. Cada mapa (un día del aviso) se pide con su `viewparams`, solo los niveles 2 a 4 y solo los polígonos que tocan Piura (`senamhi_wfs.rain_warning_map`; consulta exacta en `docs/fuentes-datos-rio-piura.md` §4). `viewparams` viene en la API de avisos (`maps[]`). Ahora `WeatherWarning` guarda sus mapas (`maps`: número, día en Lima y `viewparams`), tanto de la consulta por punto como del detalle de los avisos próximos. No se sabe si la lista nacional trae `maps[]`: el pipeline no la usa para eso.
- **Cruce** (`pipeline/transform/rain_districts.py`, Python puro).
  - Cada distrito se muestrea con una rejilla de centros de celdas cuadradas: al menos 400 puntos por distrito (de 475 a 499; 31 292 en total), más fina en los distritos chicos.
  - Cada anillo reparte sus lados en franjas horizontales: un punto solo mira los lados de su franja. Contra el punto en polígono ingenuo de la investigación: 0 diferencias en 18 000 pruebas.
  - Por distrito, la fracción del área bajo cada nivel y el nivel según la decisión 1. Por lugar, el nivel en su punto.
  - La caché guarda el nivel de cada punto en orden (tramos `[nivel, cantidad]`). Así, si dos avisos distintos cubren el mismo día, se toma en cada punto el más alto, sin volver a bajar nada.
  - **Tiempo**, medido en el laptop con el mapa 2 del aviso 519 (3 polígonos, 11 537 vértices): 0,08 s para armar la grilla (una vez por corrida, solo si hay un mapa nuevo) y 0,06 s por mapa. Memoria pico: unos 6 MB.
  - Con ese mapa, los 65 distritos quedan en nivel 4; Sechura, con 40 % en nivel 4 y 60 % en nivel 3. El Carmen de la Frontera tiene una astilla de nivel 2 de 0,8 %, que la regla del 1 % deja fuera.
- **Caché y consultas.**
  - Cada mapa se baja una sola vez. Lo calculado queda en `data/avisos/lluvia/{año}_{aviso}_{mapa}.json`, de unos 5,6 KB, sin la geometría ni `respons` (`data/schema.md` §3).
  - Solo se piden los mapas de ayer en adelante. Ayer, como margen: el formato de `maps[].date` no se ve desde el 28-nov y un día corrido dejaría fuera el mapa de hoy. El día que cuenta es el de `fech_ini` en la capa.
  - Los mapas de un aviso reemplazado por una actualización no se piden.
  - Un mapa que falla se pide de nuevo en la corrida siguiente. Uno que vuelve sin polígonos, también: se acepta con dos respuestas vacías seguidas, como «no hay avisos» en D53. Nunca más de una consulta por mapa por corrida.
  - Si cambian los distritos, los puntos de los lugares o el muestreo, cambia la huella de la grilla y el mapa se vuelve a pedir una vez.
  - **Cuántas consultas por hora:** 0 en una hora sin aviso nuevo. 3 o 4 en la hora en que sale un aviso de lluvias, una por día del aviso; una más por cada mapa que vuelva vacío. En diciembre salió un aviso de lluvias cada 2 o 3 días (501, 506, 510, 515, 519 y 520): unas 1,5 consultas al día, menos de 0,1 por hora en promedio. Como comparación, Alertas FEN hace de 170 a 215 consultas al día al mismo servidor (cálculo de la investigación sobre su código).
- **En `latest.json`: `rain_warning_areas`.** Va un elemento por día, de hoy en adelante, con algún aviso de lluvias con mapa. Cada día trae `date`; `warnings` (los avisos que cuentan, ya sin los reemplazados); `districts` (por ubigeo, `{level, share}`, solo con nivel 2 o más); `places` (por id, solo con nivel 2 o más); y `pending`. Con el aviso 519 (el mapa 2 real en sus tres días) pesa 8,7 KB, 0,8 KB comprimido. `latest.json` pasa de 14,4 a 15,1 KB comprimidos.
- **Si la fuente falla.** No se usó `hold_warnings` tal cual.
  - Esa regla protege una lista que vuelve vacía, y la lista de avisos ya pasa por ella (`weather_warnings`). Lo que puede fallar aquí es bajar un mapa.
  - Por eso la regla es por mapa y por día. Un aviso cuyo mapa del día no se pudo bajar, o vino vacío una sola vez, queda en `pending`. El día se calcula con los mapas que sí hay. Si no hay ninguno y la corrida anterior tenía ese día, se conserva el de la corrida anterior, con `pending`. Si no, `districts` va vacío: la página no debe leerlo como «sin aviso».
  - No hay límite de 6 horas: el día conservado sigue mientras SENAMHI liste el aviso y el día no haya pasado, siempre marcado.
  - Un error inesperado en todo el cálculo conserva los días de la corrida anterior de hoy en adelante (`run.safely`). Sin conexión (`--offline`) se usa solo la caché.
- **Fuentes y actualización.** `senamhi_wfs_avisos_lluvia`, «SENAMHI: avisos de lluvia por distrito», con un detalle como «3 mapas del aviso 519: 1 consultado, 2 en caché».
- **Tests.** Python 270 (antes 239), con el mapa real recortado a 31 KB en `tests/fixtures/aviso_lluvia_519_2.json`, sin `respons`. JavaScript 160, sin cambios.
- **Para que Luis confirme.**
  - El `level` de cada aviso en `warnings` es el de SENAMHI: el más alto del aviso en todo el país, como en `weather_warnings`, no el de Piura.
  - `latest.json` lleva por distrito solo el nivel y su fracción. La fracción de cada nivel queda en la caché. Para decir «nivel 4 en el 38 %; en el resto, nivel 3», habría que llevar también `shares`: con el aviso 519, unos 0,1 KB comprimidos más.
  - Un día con aviso de lluvias pero sin distritos de nivel 2 o más se lista igual, con `districts` vacío.
  - Las claves en inglés de `places.json` y del GeoJSON.
  - Paita queda sin zona ni río de referencia. Su lista de estaciones de lluvia queda vacía, como en el borrador.
- **Pendiente.**
  - Un aviso de lluvias vigente que alcance Piura sin tocar los tres puntos de consulta no se ve. `complete_with_national` solo agrega los próximos. Con una respuesta real, ver si conviene pedir también el detalle de los vigentes, guardándolo para no repetir la consulta.
  - Confirmar con una respuesta real que la API sigue dando `maps[].wmsParameters.viewparams` (el dato es del 28-nov) y el formato de `maps[].date`. Si falta, el detalle de la fuente lo dice («la API no dio mapas del aviso N»).
  - Confirmar que un mapa no cambia después de emitido: bajarlo dos veces, con horas de diferencia. Si cambia, revisar cada mapa vigente una vez al día (de 3 a 6 consultas más al día).
  - Averiguar qué es `cod_even` = 13 y cuál es la licencia de los límites de INEI.
  - La página «Mi zona» y el buscador.
  - La primera consulta real a `g_aviso` desde el pipeline: no se corrió en línea en esta rama.

**D62. «Mi zona»: la vista de cada lugar, el buscador y la capa de distritos (15 y 16-dic-2026).**
Puntos 10 a 14 del paquete (D60), sobre los datos de D61. Luis aprobó la maqueta el 15-dic, junto con las seis decisiones de D61. Un agente la construyó esa noche en la rama `paquete`, pero la sesión se cerró antes de probarla en el navegador, de escribir sus tests y su documentación, y quedó sin commit. Se terminó el 16-dic. Se probó con cuatro juegos de datos armados sin consultar SENAMHI: el mapa real del aviso 519, niveles mixtos por provincia, el mapa de hoy pendiente y un `latest.json` anterior a D61. Se corrigieron seis detalles, se agregaron los tests y una revisión independiente encontró catorce problemas más, corregidos salvo uno.
- **Datos en el sitio (punto 10).** `build_site.write_places`:
  - el índice del buscador va dentro de todas las páginas (`<script type="application/json" id="lugares">`): de los 38 lugares, solo id, nombre, tipo, distrito, provincia y alias. Pesa 0,9 KB comprimido;
  - `mi-zona.html` lleva `#mz-cfg`: la vista de cada lugar (sin `sources`, `inei`, `pechp` ni `reservoir`), los títulos de las zonas de lluvia, los hechos de `bajo_pueblos.yml`, la proyección del mapa de la portada, «Escribir al autor» y el enlace a `docs/quebradas.md`;
  - la geometría de los 65 distritos va aparte, en `geo/distritos.json` (solo ubigeo, nombre y provincia; 18,6 KB comprimidos). Se pide al abrir Mi zona o al encender la capa de distritos. `sw.js` la guarda: funciona sin conexión si se abrió antes. `cuencas.json` sigue sin guardarse;
  - `json_script` escapa «</» para que ningún dato cierre su `<script>`.
- **Buscador (punto 11).** En `ui.js`:
  - `searchFold` ignora tildes, mayúsculas y signos (la ñ cuenta como n);
  - `searchPlaces` ordena así: lo que empieza como lo escrito (el nombre antes que un alias), lo que tiene una palabra que empieza así, lo que lo contiene y, al final, los centros poblados de un distrito que empieza así. A igual parecido, los distritos van antes que los centros poblados;
  - es un combobox WAI-ARIA 1.2 (flechas, Enter, Escape y Tab), con un aviso de cuántos lugares coinciden para lectores de pantalla. Sin coincidencias, dice cuántos lugares tiene el observatorio y propone probar con el distrito. Sin geolocalización.
  - En la barra es un campo desde 1 100 px. Con menos ancho, una lupa lo abre debajo de la barra. Bajo 480 px, la guía de uso pasa al menú para dejar lugar a la lupa.
  - En la portada va arriba del panel: «¿Cómo está mi zona?». En el celular, al tocarlo, la hoja sube entera.
- **Vista `mi-zona.html#lugar={id}` (punto 12).** Es una sola plantilla, que cambia con `hashchange`. Un id que no existe muestra el buscador y un mensaje. Lleva la cabecera de D60: ruta, título, descripción (tipo, provincia y zona de lluvia), veredicto y botones.
  - **Veredicto.** La ciudad y el Bajo Piura (estación de referencia Puente Eguiguren) usan el de Bajo Piura (`bajoVerdict`, D58), con el aviso de lluvias de su distrito. Los demás lugares dicen el estado de su estación y, en negrita, el aviso de su distrito. Paita no tiene estación de referencia, y lo dice. Lo que no se sabe va en una oración aparte, nunca como «no hay aviso»: un `latest.json` anterior a D61, el mapa de hoy pendiente o un aviso sin mapa por distrito.
  - **El río.** `stationCard` (pasa a `comun.js`), con lo que la estación es para el lugar: el Bajo Piura no tiene estación; en el Bajo Chira, el lugar queda aguas arriba de Amotape o junto a la estación o aguas abajo. Un test comprueba que la lista `CHIRA_ABOVE` coincida con lo que dice `places.json`. Debajo, lo que viene de aguas arriba (`upstreamCard`).
  - **Lluvia.** La última hora, solo si el lugar tiene una estación horaria; si no, lo dice, sin mostrar un cero. Después, la lluvia de ayer en la primera de sus estaciones diarias con dato, con la distancia si queda fuera del distrito y la calificación de SENAMHI. Enlace a `lluvia.html#zona=`.
  - **Avisos.** El de lluvias por distrito: el nivel de hoy, «en el 79 % del distrito» si no lo cubre entero, los días que vienen, el color del nivel y cómo se calcula. El aviso de ríos de su estación. Las quebradas de su distrito, comparando distrito y provincia (hay dos Bellavista), con la nota fija de D59 en la ciudad y el Bajo Piura.
  - **Qué pasó aquí.** Los hechos de `bajo_pueblos.yml`, las quebradas de `places.json` con su fuente y el enlace a `impactos.html`. Sin registro, invita a escribir al autor.
  - **Mapa chico (SVG).** Los distritos de INEI con el del lugar resaltado, las estaciones con el color de su estado y nombres que no se pisan (`placeLabels`).
- **WhatsApp (punto 13).** `placeShareText` arma el mensaje: veredicto, estación, aguas arriba, lluvia de ayer, el aviso de lluvias por día, las quebradas si hay zonas, los teléfonos, que no es una fuente oficial y el enlace `mi-zona.html#lugar={id}`. La página muestra cómo sale y tiene «Copiar texto» (`bindShare` acepta un texto propio).
- **Capa de la portada (punto 14).** «Lluvia: aviso por distrito», apagada al inicio; el sitio recuerda la elección.
  - Los distritos de INEI se rellenan con el color del nivel de hoy: 2 amarillo, 3 naranja y 4 rojo. La leyenda escribe cada nivel con su nombre.
  - El tooltip dice el distrito, su nivel y «Toque para ver su zona». Los 33 distritos que no están en `places.json` dicen «Todavía no tiene vista en Mi zona».
  - Funciona en el mapa liviano (SVG) y en MapLibre (fuente GeoJSON y capa `fill`). Va aparte de la capa de quebradas (D61, decisión 3). El caudal sigue solo en los puntos de las estaciones.
  - De paso, la capa «Quebradas» dibuja los contornos de las zonas grandes (`outline`, D60) en los dos motores. Con eso se cierra ese pendiente de D60. `data/schema.md` ya describe `outline`.
- **Correcciones del 16-dic**, después de verla en el navegador:
  1. En el celular, la nota del mapa chico quedaba al final, debajo del mensaje de WhatsApp. Heredaba el orden de Bajo Piura (`.bp-credit { order: 7 }`).
  2. El mapa chico achicaba la letra cuando las estaciones están lejos (en Sullana, unos 9 px). Ahora el tamaño se recalcula con el encuadre final, hasta que cambie menos de 2 %.
  3. Con la estación sin dato reciente, el mensaje de WhatsApp repetía el color: «AMARILLO (amarillo, sin dato reciente)». Ahora dice «sin dato reciente; el último, 689 m³/s (amarillo), es del 15 dic, 18:00».
  4. En un centro poblado, la línea del aviso repetía el nombre: «para Narihualá: hoy, nivel 3 (fuerte) en Narihualá».
  5. Los hechos de quebradas enlazaban con el texto «verificado en docs/quebradas.md §3.3», que solo dice algo en el repositorio. Ahora el enlace dice «revisión de fuentes» y lleva al mismo documento.
  6. La nota del mapa decía «el punto negro es el lugar», pero en modo oscuro ese punto es claro. Ahora dice «el nombre en negrita es el lugar».
- **Peso de la carga inicial (gzip -9).** Se midió con el `latest.json` de hoy, más el aviso de quebradas de 249 zonas y `rain_warning_areas` del aviso 519:
  - portada: 181,2 KB, contra 164,6 en `main` con los mismos datos (el límite es 200);
  - `mi-zona.html`: 142,5 KB;
  - `lluvia.html`: 170,3 KB (154,4 en `main`);
  - `bajo-piura.html`: 162,2 KB.
  - `geo/distritos.json` (18,6 KB) va aparte.
- **Verificación.**
  - Tests: Python 280 (antes 274) y JavaScript 201 (antes 175).
  - Capturas de Mi zona: Catacaos a 360, 1366 y 1920 px, en claro y en oscuro; Sullana y Chulucanas a 1366; un id que no existe; sin `rain_warning_areas`; con el mapa de hoy pendiente.
  - Capturas de la portada con el buscador y con la capa encendida en los dos motores; de la cabecera con el buscador abierto en el celular; de Lluvia a 1024 y 1180 px, y de Quebradas a 1366. Sin desplazamiento horizontal.
  - Revisión independiente, el mismo día: 2 altos, 6 medios y 6 bajos. Se corrigieron todos salvo uno, que queda para Luis (abajo).
    - **Alto 1.** La lluvia de ayer no encontraba las estaciones convencionales: en `rain_day` llevan el nombre pegado al código («P-5.1947_-79.9711_MORROPON») y en `places.json` no. Castilla y Morropón decían «sin dato», y Piura pasaba por alto Miraflores (a 2,7 km) y mostraba San Miguel (a 8,4 km). Ahora se compara con la misma clave que usa Lluvia (`rainKey`) y, si SENAMHI repite la estación, vale la de mayor lluvia.
    - **Alto 2.** Con el mapa de hoy pendiente o sin mapa por distrito, la capa de distritos decía «no incluye distritos de Piura» y la ficha de cada distrito, «sin aviso». Ahora la línea del panel y la ficha dicen que no se sabe (`rainTodayUnknown`, comun.js).
    - **Medios.**
      - La tarjeta afirmaba «SENAMHI no tiene un aviso de lluvias por distrito para hoy» aunque un aviso rigiera hoy sin mapa de hoy.
      - En la ciudad, el veredicto no nombraba el río en la ciudad cuando estaba en color. Ahora su estado va primero.
      - Un nivel mayor en los días que vienen solo salía en la tarjeta. Ahora también va en el veredicto: «hoy rige un aviso de lluvias de nivel moderado; el 17 dic, de nivel extremo».
      - Un centro poblado justo fuera del polígono decía «no incluye» con su distrito en nivel 4. Ahora dice «el aviso no incluye el punto de Pedregal Grande, pero sí el 60 % del distrito de Catacaos, con nivel 4 (extremo)».
      - Si la consulta por punto de SENAMHI (Catacaos, Chulucanas y Sullana) da el aviso como vigente y el mapa por distrito no lo marca, ya no dice «no incluye»: dice que no se sabe con certeza (`pointRainWarnings`). El cruce con el mapa es del observatorio y todavía no corrió en línea (D61).
    - **Bajos.**
      - En WhatsApp, lo que no se sabe iba dos veces.
      - En el celular, tocar uno de los 33 distritos sin vista no hacía nada, y el nivel solo se leía con el mouse. Ahora el toque muestra la ficha.
      - `json_script` escapa todo «<», no solo «</».
      - La tecla «Ir» de algunos teclados de Android envía el formulario sin un Enter: ahora también lleva al lugar.
      - Si la estación de referencia no vino en los datos, el veredicto decía «no tiene una estación de río de referencia». Ahora dice que esta actualización no trae su dato.
      - Con la página abierta y sin un latest.json nuevo, «hoy» y el aviso de quebradas vencido no cambiaban al pasar la medianoche. Ahora la página se vuelve a dibujar cuando avanza el reloj (`tick` de `startData`).
    - Además, «No se pudo copiar» pedía usar «Enviar por WhatsApp», un botón que en Mi zona tiene otro nombre.
- **Para que Luis confirme.**
  - El texto «revisión de fuentes» en los hechos de quebradas.
  - En la ciudad y el Bajo Piura, el veredicto completo de Bajo Piura (habla de Ñácara y Tambogrande) seguido del aviso de su distrito.
  - Que en la capa se puedan tocar los 33 distritos que no tienen vista, aunque solo muestren su nivel.
  - El mensaje de WhatsApp de Paita: sin estación ni lluvia, solo lleva el veredicto y los teléfonos.
  - La lupa en el celular y la guía de uso dentro del menú, bajo 480 px.
  - «salitral» encuentra solo el Salitral de Sullana: el de Morropón no está en `places.json`. Quien vive allí y pulsa Enter ve Amotape y el Bajo Chira. Hay que agregarlo, con sus fuentes, o avisar en el buscador.
  - En un centro poblado, el nivel es el de su punto (D61, decisión 1), y ahora se menciona el de su distrito cuando el punto queda fuera.
- **Pendiente.**
  - Probar en un teléfono real el buscador con el teclado de pantalla, el toque en la capa de distritos y el mensaje en WhatsApp.
  - La primera corrida real con `rain_warning_areas` (D61). Hasta entonces, y mientras la API de SENAMHI no dé los mapas de los avisos, Mi zona dice que no se sabe si el aviso incluye el lugar.
  - Más lugares en `places.json`.

**D63. La vigilancia también avisa si SENAMHI no responde (16-dic-2026).**
La API de SENAMHI (servicios.senamhi.gob.pe) dejó de responder el 15-dic a las 19:20, también desde el laptop. El GeoServer (avisos, reservorios, quebradas) y el PECHP sí respondían. El laptop siguió publicando cada hora, así que `latest.json` se veía al día y la vigilancia de D53 no avisó, aunque los caudales del sitio eran de las 18:20.
- **Regla.** `pipeline/vigilancia.py` mira dos horas del `latest.json` publicado: `generated_at_utc` y el `last_success_utc` de `senamhi_api_hydrogram` en `sources`, la misma consulta que mira `run.py` para no repetir consultas. El corte empieza en la más vieja de las dos. Siguen el umbral de 2 horas y el correo único por corte de D53.
- **Un solo corte del dato de los ríos.** Si SENAMHI cae y después se apaga el laptop, o al revés, es el mismo corte: un correo, no dos. Con lo del 15 y 16-dic, el correo habría salido a las 20:50 del 15-dic y ninguno más hasta que SENAMHI vuelva a responder.
- **Mensaje.** Si el sitio lleva 2 horas sin actualizarse, el de siempre («El sitio no se actualiza…», título «Sitio desactualizado»). Si no, «SENAMHI no responde: el sitio se actualizó hace …, pero la última consulta de caudales que respondió es del …», con las fuentes que fallaron en la última corrida y qué revisar (título «SENAMHI no responde»).
- **Solo los caudales.** La lluvia y los avisos por punto salen del mismo servidor y caen con los caudales: el mensaje los nombra. Una falla de la lluvia diaria sola (una consulta al día) no avisa.
- **Sin `sources`.** Un `latest.json` sin la fuente, o con una hora ilegible, se juzga solo por `generated_at_utc`, como antes.
- **Antecedentes.** En `data/runs.json` (28-nov al 16-dic) la API de caudales falló dos veces, cada una en una sola corrida (30-nov y 1-dic), y nunca en dos seguidas hasta el 15-dic. Con el umbral de 2 horas, ninguna de las dos habría avisado.
- **Tests.** Python 247 (antes 239).
- **Corrección (16-dic, 14:45).** La causa no fue SENAMHI, sino una VPN activa en el laptop: SENAMHI corta las conexiones que salen por servidores de fuera, como a GitHub (D43). Para el sitio el efecto es el mismo, así que la regla queda; el mensaje ahora pregunta primero por una VPN y pide probar desde otra red, porque con la VPN el navegador del laptop también falla.

**D64. «Mi zona» sale de la portada: tablero con filtro y ficha con semáforo y gráficos (16-dic-2026).**
Luis, al ver D62 en local: «mi zona en portada no creo que sea buena idea, mejor lo pasamos como una ventana extra post lluvia, quebradas […] y ahí que filtre y que tenga gráficos o algo super claro». Eligió quitar también el buscador de la barra, dejar el mapa de distritos solo en Mi zona y los cuatro gráficos. Vio la maqueta en local el 16-dic y pidió publicarla.
- **Fuera de la portada y de la barra.** Sin buscador en la barra (en el celular vuelve el botón de la guía) ni en el panel de la portada, y sin la capa «Lluvia: aviso por distrito» en el mapa de la portada, liviano o MapLibre. Ninguna página lleva ya el índice de lugares (`#lugares`, unos 1,3 KB). En el menú y en el pie, Mi zona va después de Quebradas.
- **Tablero (`mi-zona.html` sin lugar).**
  - Filtro por nombre (el de D62: sin tildes, con alias y con los centros poblados de un distrito) y por provincia. Enter abre el primero de la lista.
  - El mapa de los 65 distritos con el color del aviso de lluvias de hoy, con las reglas de la capa de D62: si falta un mapa, «no se sabe», nunca «sin aviso». Con una provincia elegida, se acerca a ella; en la computadora, acompaña la lista al bajar. Es una ayuda visual: no entra en el orden del teclado y la lista dice lo mismo en texto.
  - La lista de los 38 lugares, cada uno con tres etiquetas: río, lluvia hoy y quebradas. Primero, los de aviso de lluvias más alto hoy («no se sabe» antes que «sin aviso»; a igual nivel, el lugar dentro del aviso antes que el centro poblado con solo parte de su distrito dentro); después, el peor río y las quebradas.
- **Ficha (`mi-zona.html#lugar=…`).**
  - Arriba, lo de D62: veredicto, WhatsApp y Qué hacer.
  - Un semáforo de tres filas, cada una con su etiqueta y una frase. El río: su dato, la tendencia, qué es la estación para el lugar, las estaciones de aguas arriba que pasan un umbral y el aviso hidrológico de la estación. El aviso de lluvias: hoy y los días que vienen, con lo que no se sabe. Las quebradas, con la nota fija para la ciudad y el Bajo Piura.
  - Cuatro gráficos. El río en 72 horas: SVG del ancho del recuadro, con los umbrales que caben (siempre el amarillo) y en gris si el dato es viejo. El aviso de hoy, mañana y pasado, con el nivel escrito. La lluvia del último día publicado en cada estación diaria del lugar, con la de la última hora si tiene estación horaria. La lluvia de los últimos 7 días.
  - Debajo, Qué pasó aquí, el mapa chico y el mensaje de WhatsApp.
  - Se quitan las tarjetas de D62 (río con aguas arriba, lluvia y avisos): lo que decían está en el semáforo, los gráficos y el mensaje.
- **Lluvia de 7 días.** El pipeline guarda la lluvia diaria de cada día en `data/rain_days.json` (`pipeline/rain_days.py`): 14 días, por estación con la clave sin el nombre que SENAMHI pega al código y, si la repite, el mayor valor. Se sembró desde el historial de git con `pipeline/seed_rain_days.py` (del 2 al 15-dic). El gráfico usa la primera estación diaria del lugar con dato en al menos 4 de los 7 días; un día sin dato va con «–». La página lo pide solo al abrir una ficha.
- **Una estación, varios códigos.** `places.json` repite estaciones con `same_as` (la convencional y su otro código). La lluvia de ayer y la de 7 días buscan el dato con cualquiera de los códigos; la maqueta lo buscaba con uno solo.
- **Para que Luis confirme.**
  - El orden de la lista: por el aviso de lluvias de hoy, no por el río.
  - Que el gráfico de 7 días use una sola estación.
  - Que la ficha ya no tenga las tarjetas de aguas arriba: quedan en el semáforo solo las que pasan un umbral, y todas en el mensaje de WhatsApp.
  - La etiqueta «NIVEL n» de un centro poblado fuera del aviso pero con parte de su distrito dentro (la frase lo explica).
- **Revisión independiente.** Encontró cuatro problemas de fondo, ya corregidos:
  - La franja de 3 días y el mapa del tablero podían decir «sin aviso» donde no se sabe: con un aviso sin mapa por distrito o con la consulta por punto de SENAMHI que no coincide con el mapa. Ahora el mapa y su leyenda tienen «No se sabe» (rayado) y la franja dice qué aviso falta.
  - Con un nivel hoy, se callaba que otro aviso de hoy sin mapa podía subirlo. Ahora el semáforo, la franja, el veredicto y WhatsApp dicen «el nivel puede ser mayor».
  - Los avisos sin mapa de los días que vienen no se nombraban. Ahora van en el semáforo y en WhatsApp.
  - Enter abría el primero de la lista (ordenada por el aviso) y no el lugar más parecido a lo escrito: «La Unión» abría Bellavista de la Unión.
  - Además: el gráfico de 7 días termina el mismo día que la lluvia de ayer aunque el archivo se atrase; `run.py` importa el archivo de lluvia dentro de su `try`; las columnas de la lista son más anchas («NO SE SABE» y «SIN CONSULTA» se salían); los puntos de los centros poblados llevan a su ficha; la lista no se reescribe si no cambió (el foco no se pierde cada 10 minutos).
- **Tests.** JS 211 (antes 201); Python 297 (antes 288).
- **Pendiente.** Probarlo en un teléfono real. Que el archivo de 7 días junte días seguidos: algunos días de diciembre SENAMHI publicó la lluvia diaria con pocas estaciones.

**D65. Quebradas: el veredicto primero, la forma de cada zona sobre los distritos y el aviso vencido como vencido (17-dic-2026).**
Luis mandó un pedido de 12 puntos para rediseñar quebradas.html (mapa georreferenciado, niveles con significado, orden y estados), con JMA Kikikuru, Météo-France Vigilance y los avisos de AEMET como referencia.
- **Mapa liviano primero.**
  - Sigue siendo el SVG propio, sin teselas, y ya trae todo: los límites de los 65 distritos de INEI (`geo/distritos.json`, el de Mi zona) y la forma de cada zona del aviso, con relleno tenue y borde del color de su nivel. Encima va la figura de cada zona, del mismo tamaño en pantalla con cualquier encuadre.
  - Se encuadra solo en las zonas que rigen, con 15 % de margen y al menos 0,35° de lado (unos 39 km). El botón «Ver toda la región» cambia al encuadre de la región. Un recuadro chico, abajo a la derecha, dice dónde está lo que se ve.
  - Lleva los nombres de los distritos con zonas y, con el encuadre de menos de 1,1° de ancho, los de todos, sin taparse. Sin aviso, muestra la región con el rótulo «Sin zonas con aviso en este momento».
  - El pedido decía «una imagen estática generada por el pipeline»: este SVG cumple ese papel, porque no baja teselas y funciona sin conexión con la copia de sw.js.
- **Mapa interactivo a pedido.**
  - El botón «Mapa interactivo» carga MapLibre (el de la portada) con las teselas de OpenStreetMap, los distritos y las zonas. No se baja solo: en una conexión lenta queda el mapa liviano.
  - `mapa-interactivo.js` suma `fitBounds`, `setLines` y `onClick`, y las zonas de un aviso vencido van más tenues.
  - Allí no se dibujan las figuras: el nivel se lee por el color y en la ficha.
- **La forma de cada zona.**
  - El pipeline guarda en el archivo del día (`data/avisos/quebradas/{fecha}.json`) la forma de cada zona (`shape`): sus anillos, simplificados a 0,0005° (unos 55 m) y con 4 decimales.
  - `latest.json` no la lleva, porque lo carga cada página. Con las 249 zonas del 13-dic, el archivo pesa unos 172 KB (36 KB comprimido) y solo lo baja esta página.
  - Una astilla que no llega a 3 puntos queda sin forma (`[]`) y se dibuja solo su figura.
- **Fichas.**
  - Un toque o un clic en una zona abre su ficha: el nivel con su nombre, el distrito, el texto de SENAMHI y la vigencia. En un distrito fuera de las zonas, cuántas zonas tiene. Las dos llevan «Ver mi zona» si el distrito tiene vista (`places` en `#qb-cfg`).
  - Con el teclado, la lista por distrito abre la misma ficha, que también lleva «Ver mi zona».
- **Niveles con significado.**
  - Nunca el número solo: «Nivel 2 · Moderada», «Nivel 3 · Fuerte», «Nivel 4 · Extrema», con los nombres de INDECI/COEN, en el veredicto, la lista, las fichas y la leyenda.
  - La leyenda agrega la acción de la recomendación de SENAMHI para ese nivel, con sus palabras y abreviada (`action` en `quebradas.yml`): «esté atento a la información oficial», «evite actividades en áreas expuestas a las quebradas» y «reprograme actividades en áreas expuestas a las quebradas y proteja su vivienda».
  - Se quita «Contorno de las zonas de más de 3 km»: ahora todas las zonas tienen su forma.
- **El nivel 3 dice «magnitud moderada».** Se revisó (punto 6 del pedido): no es un error del pipeline. Es el texto de SENAMHI en sus datos (WFS, campo `descripcion`) del 13 y del 16-dic, y el pipeline lo extrae por nivel. Ya estaba anotado en `quebradas.yml`; ahora también lo dice la página, en «¿Qué dice SENAMHI en cada nivel?».
- **Orden.**
  - El veredicto del aviso va primero y solo. Si los ríos no tienen dato reciente, debajo va una sola línea («Ríos: N estaciones sin dato reciente de SENAMHI») con enlace a Fuentes y actualización (`data-compact="rios"`, `renderHeader`).
  - Al costado del mapa van la lista por distrito, el aviso de lluvias, la cita de INDECI, la nota fija y la lluvia medida; la columna más corta acompaña el desplazamiento. Debajo, a lo ancho, quedan las preguntas.
- **Aviso vencido.**
  - Si venció sin uno nuevo, el veredicto dice «El aviso venció hoy a las 13:00; sin aviso nuevo de SENAMHI (consultado a las …)».
  - Sus zonas van atenuadas y con borde punteado, con el rótulo «Aviso vencido» sobre el mapa.
  - Las etiquetas de la lista y de las fichas pasan a gris con «vencido»: un nivel que ya no rige no lleva el color de uno vigente.
- **Mi zona.** El punto 11 del pedido ya estaba (D64): la fila de quebradas del semáforo dice el nivel y la vigencia, con la misma regla del aviso vencido (`ravineState`).
- **Para que Luis confirme.**
  - Que el mapa interactivo sea a pedido y no se cargue solo, ni siquiera con 4G.
  - Las tres acciones abreviadas de la leyenda.
  - Que en el mapa interactivo no vayan las figuras.
  - Que la lista de un aviso vencido siga visible, en gris.
- **Tests.** JS 213 (antes 211); Python 303 (antes 297).
- **Pendiente.** Probarlo en un teléfono real. El primer archivo del día con forma se escribe en la primera corrida después de publicar; hasta entonces, el mapa usa el contorno de las zonas grandes y la figura de las demás.

**D66. Lluvia: la semana por zona, las zonas en el mapa y el veredicto en tres líneas; «Mi zona» en la barra (17-dic-2026).**
Luis mandó un pedido de 20 puntos para la página de Lluvia (orden temporal, espacial y de detalle; acabado) y pidió ver un mockup antes de codificar; lo aprobó el 17-dic («ejecuta»). Los datos, las fuentes y los textos de SENAMHI no cambian.
- **Lo que cambió del pedido, con Luis.**
  - En vez de «Últimas 48 horas» por hora va «Últimos 7 días» por día. La lluvia por hora no alcanza: SENAMHI solo da la de la última hora y el sitio guarda las horas en que corre el laptop. El 16-dic hubo dato en 6 de 24 horas, la tormenta del 16-dic no está en la serie horaria y las 8 estaciones de cada hora están en la sierra.
  - En vez de un campo «Su distrito…» en la barra va un botón «Mi zona». El 16-dic Luis había quitado el buscador de la barra y de la portada (D64).
- **Veredicto en tres líneas:** «**Ahora:** …», «**Ayer:** …» y el aviso en negrita. Es el mismo texto de antes; debajo siguen el recuadro del aviso y el de Quebradas.
- **Últimos 7 días.**
  - Una tabla: una fila por zona (Alto Piura, Alto Chira, Ciudad y Bajo Piura, Bajo Chira) y una celda por día, de 07:00 a 07:00, desde `data/rain_days.json` y la lluvia del día de `latest.json`.
  - El número y el color de cada celda son la mayor lluvia entre las estaciones de la zona. La nube del mapa marca la calificación más alta de SENAMHI entre ellas.
  - El color va por milímetros, con cortes redondos del observatorio (0, menos de 5, 5 a 20, 20 a 50 y 50 o más) que no son una calificación. SENAMHI califica solo algunas estaciones: el 10-dic, Lancones tuvo 102,9 mm sin calificación y, pintada por calificación, esa celda salía clara.
  - Escala de un solo tono, los azules de la lluvia del sitio (--rc0…--rc3). En modo oscuro va recalibrada, no invertida.
  - Con el mouse o el teclado, cada celda dice la estación del máximo, en cuántas llovió y la calificación. Es una tabla de verdad, con su título y sus encabezados, para los lectores de pantalla.
  - Una línea arriba dice lo más fuerte de la semana. Si ninguna estación pasó de 1 mm en un día, la sección es una línea y la tabla va plegada.
  - En el celular, la tabla se desliza de lado con la columna de las zonas fija.
- **El archivo de lluvia diaria** guarda ahora la calificación de SENAMHI de cada estación que la tiene (`levels`) y el nombre y el distrito de cada estación (`places`): la página asigna la zona con `zoneOf`, como en el mapa. Se volvió a sembrar desde el historial.
- **Zonas en el mapa.**
  - Las cuatro zonas de `rain_zones.yml` con sus distritos de INEI (`geo/distritos.json`, el de Mi zona): un relleno muy tenue (8 %), un tono azul gris por zona y su contorno. El contorno son los tramos que no comparten dos distritos de la zona: los distritos de INEI comparten sus vértices.
  - En «Todo», el nombre de cada zona va en versalitas donde no tape nada. Con un filtro, su zona se marca y las demás se atenúan.
- **Rótulos sin pisarse.** El nombre de un pueblo ya no va encima de un ícono: prueba su lado de siempre y después la derecha, la izquierda, arriba y abajo; si ninguno está libre, no va. En «Chulucanas», con tres estaciones juntas, tapaba los íconos.
- **Homónimas:** «Chulucanas · estación 1» y «Chulucanas · estación 2», numeradas en el orden de sus códigos, con el código debajo, como antes.
- **Diseño.** El texto va en una columna de 720 px centrada; la tabla y el mapa con su lista, a todo el ancho del contenedor; las secciones, separadas por 56 px. No hay tamaños de letra ni sombras nuevos.
- **En todas las páginas.**
  - Menú y pie en el orden Mapa · Lluvia · Quebradas · Mi zona · Bajo Piura · Avisos de SENAMHI · Gráficos por río; «Para entender» no cambia.
  - Botón «Mi zona» en la barra; en el celular, solo el ícono.
  - En la portada, una fila «¿Cómo está su distrito?» que lleva a Mi zona, sin buscador.
- **Para que Luis confirme.**
  - Los cortes del color (5, 20 y 50 mm).
  - El umbral de la semana seca (1 mm en un día).
  - Que un pueblo sin lugar libre no muestre su nombre.
  - Los cuatro tonos azul gris de las zonas.
- **Revisión independiente**, corregida:
  - Salitral (Morropón) caía en «Bajo Chira»: desde el 16-dic SENAMHI lo publica con otro código, que se agregó a la parte alta del Piura en `rain_zones.yml`.
  - Faltaban en el sombreado Tambogrande («Tambo Grande» en `rain_zones.yml`) y el Salitral de Morropón.
  - «Semana seca» y «lo más fuerte de la semana» se decían aunque faltaran días: ahora dicen con cuántos días hay dato, y una carga fallida del archivo se vuelve a intentar.
  - La ficha de las filas de abajo quedaba cortada dentro de la caja que se desliza.
  - Los nombres de pueblos se ocultaban de más (la mitad en el celular): ahora prueban ocho lugares alrededor de su punto y, si no hay otro, pueden tapar un «0».
  - El texto de «5 a 20» en modo oscuro no llegaba a AA.
  - Las homónimas se numeran por su lugar, de oeste a este (SENAMHI les cambió el código el 16-dic), también en el veredicto. La automática se reconoce por su lugar.
  - En el celular la tabla se abre en el último día.
  - Un solo lugar del Tab en la tabla, con las flechas para recorrerla.
- **Tests.** JS 217 (antes 213); Python 322 (antes 303).
- **Pendiente.** Probarlo en un teléfono real. En la tabla de la semana, las homónimas van sin número.

**D67. Poda de Lluvia y el pie a todo el ancho (17-dic-2026).**
Pedido de Luis, con la regla «cada pregunta un bloque; cada dato protagonista una sola vez».
- **Sin «Por zona, el {fecha}».** Lo que decía es la última columna de la tabla de la semana. Lo único propio, que las zonas son «según a dónde va el agua», pasa a la nota de la tabla. Sale `rainZoneLinesHtml`.
- **En la tabla de la semana, el color manda.**
  - El número se ve solo en la columna de ayer y en las celdas de 20 mm o más. En las demás va en la ficha y para los lectores de pantalla.
  - La columna de ayer va destacada en la cabecera («Ayer · 16 dic»).
  - Las celdas miden 36 px de alto.
  - Una sola leyenda, la de milímetros, en una línea. La de la calificación de SENAMHI queda solo en el mapa, una vez en la página; la nube sigue en las celdas.
  - La nota ocupa dos líneas y lleva el enlace a cómo funciona el río.
  - Sale la línea «Lo más fuerte de la semana»: lo dicen el color y el veredicto. Si faltan días, una línea dice cuántos tienen dato.
- **Una sola nota al final**, en la columna de lectura: la de la lista diaria de SENAMHI y la de la lluvia por hora. Que la lluvia de la sierra llega al río horas después queda solo en la nota de la tabla.
- **El pie, a todo el contenedor.** Desde D60 (15-dic), la regla que limita el texto a unos 70 caracteres (`--measure`) también alcanzaba al pie (`.page footer p`). El aviso y la nota de los botones quedaban en unos 450 px en todas las páginas salvo la portada. Se quitó el pie de esa regla.
- **Prueba de la tabla:** los días fuertes se reconocen por el color sin leer un número, en claro y en oscuro. En los datos son el 10-dic (los cuatro tramos: 57,3, 102,9, 62,0 y 38,7 mm) y el 16-dic (45,8 y 24,6 mm). El 11-dic solo tuvo 22,9 mm en Alto Chira; el pedido de Luis los nombraba como el 11 y el 16.
- **No se hizo:** la columna opcional «hoy (parcial)». SENAMHI publica la lluvia del día al día siguiente, y la de cada hora solo la dan 8 estaciones de la sierra.
- **Tests.** JS 216 (sale la de «Por zona»); Python 322.

**D68. «¿Cuánto aguanta el río?» pasa de Impactos a un párrafo de Cómo funciona el río (17-dic-2026).**
Pedido de Luis. La sección de `impactos.html` repetía lo que ya está en las tablas de cada zona: los umbrales de SENAMHI y los caudales de 1998 y 2017.
- **Sale de `impactos.html`** la sección completa: la tabla de umbrales de la ciudad y Amotape, la lista de caudales, sus fuentes y su entrada en el índice. El índice queda en las cuatro zonas. En el armado salen `CAPACITY_STATIONS` y la tabla que llenaba.
- **Lo que solo decía ella** es un párrafo de `rio.html#capacidad`, en «Qué mirar en este sitio», sin tabla. No hay cifra oficial de la capacidad del cauce, y SENAMHI describe el rojo como «probable desborde del río». El encauzamiento de la ciudad se diseñó para 4 000 m³/s después de 1983 (ANA, documento 972 del SIGRID, p. 73), y en 2023 la UDEP estimó unos 2 000 m³/s (UDEP Hoy, 16-mar-2023). Para el Chira no hay cifra publicada. Las dos fuentes van enlazadas en el párrafo y en las fuentes de la página.
- **La otra cifra de 1998 (CENEPRED, 3 367 m³/s)** ya estaba en «Fuente y detalle» de las dos filas de 4 424 (ciudad y Bajo Piura), con su fuente. No se movió nada; ahora hay un test que lo comprueba.
- **Enlaces:** el glosario (umbral), la nota del rojo de la portada (`principal.js`) y el README apuntaban a `impactos.html#capacidad`; ahora van a `rio.html#capacidad`. El párrafo de `rio.html`, que remitía a Impactos, es el destino. No había enlace en Bajo Piura.
- **El enlace pegado** «…capacidad del cauce. Qué pasó en el Bajo Chira» se fue con la sección. Quedan cinco enlaces con el mismo formato, una frase y después el enlace sin punto: en Bajo Piura, el glosario, la portada, Quebradas y la tarjeta de Poechos. No se tocaron.
- **Tests.** Python 322; JS 216.

**D69. Cómo funciona el río: la página es el río (17-dic-2026).**
Pedido de Luis, con el mockup «rio-mockup-v3.html». Ese archivo no estaba en el equipo: en Descargas había `rio-mockup.html` y `rio-mockup-v2.png`, de las 14:47, con el concepto anterior (texto a la izquierda y el esquema a la derecha). Se construyó con la especificación, que describe cada pieza; las capturas hacen de mockup antes de publicar.
- **La espina.** Una línea vertical continua es el cauce, de la lluvia al mar. Cada etapa cuelga de ella: «Llueve en la sierra» (nodo punteado: no es una estación), Puente Ñácara, Tambogrande, Ciudad de Piura, el tramo sin estaciones, la laguna La Niña (centrada en la espina), el estuario de Virrilá y la ola del mar. Reemplaza el esquema lateral de D60; ya no hay figura duplicada. Las clases van con el prefijo `rio-`: `.rv` ya era la de los números del mapa de Lluvia.
- **Tiempos en píldoras entre los nodos**, con los rangos de `transit.yml`, los mismos que usa el sitio para la hora de llegada: de Ñácara a la ciudad, «la subida empieza: 10–36 h después» y «el pico llega: 14–37 h después»; de Tambogrande, «el pico llega: 7–18 h después». Un test compara las píldoras con `transit.yml`. Los párrafos largos sobre los tiempos pasaron a la nota del final.
- **Riel de altitudes**, aproximadas y con fuente; en el celular no va. Se verificó cada una y no todas coinciden con el pedido:
  - naciente, 3 250 m (ANA 2014, §2.4, p. 26: «nace por la confluencia de los ríos Chignia […] y Chalpa […], a una altitud de 3250 m.s.n.m.»; el pedido decía ≈3 000; el texto de la página sigue diciendo «a más de 3 000 m»);
  - Puente Ñácara, 91 m (catálogo de estaciones de SENAMHI, consultado el 17-dic; el pedido decía ≈120);
  - Tambogrande, 60 m (ídem; el pedido decía ≈65);
  - ciudad, 23 m: Puente Sánchez Cerro, en el mismo tramo que Eguiguren (PNUD 98/018 – CTAR Piura, Apéndice D, §3.1: 23,3 m; el pedido decía ≈29). SENAMHI no da la altitud de Puente Eguiguren: no está en el catálogo y su ficha hidrológica no la trae;
  - el mar, 0 m.
- **Poechos, desde el costado:** el canal Daniel Escobar entra a la espina con un conector punteado («← canal Daniel Escobar, 70 m³/s · entra en Curumuy») y, 16 px debajo, la tarjeta «Poechos está en otro río», con la conclusión en negrita al inicio. El esquema Poechos–Chira va plegado dentro de la tarjeta. Conserva `id="poechos"`, al que lleva la tarjeta de Poechos de Gráficos por río.
- **El tramo de 124 km sin estaciones:** espina punteada, trama rayada, la cifra de titular, los párrafos de 2017 y del aviso de aguas arriba, y el enlace a Bajo Piura. Sobre la trama, el texto gris va en el gris oscuro: el gris de las notas quedaba en 4,4:1 sobre las rayas.
- **¿Cuánto aguanta el río?** va dentro de la ciudad, con `id="capacidad"`; el glosario y la portada siguen llegando ahí.
- **Fichas de qué mirar**, 1 a 4, bajo la entrada, con enlace a su etapa. Reemplazan «Qué mirar en este sitio»: cada punto pasó, en una línea «Qué mirar:», a su etapa.
- **Movimiento:** un brillo baja despacio por la espina (CSS, 8 px por segundo) y las rayas del tramo sin estaciones avanzan al mismo paso. Con prefers-reduced-motion no hay movimiento.
- **Nodos vivos** (`js/rio.js`, con `comun.js`): cada estación toma el color de su estado en el borde, con las reglas del dato del sitio (D49: un último dato en color lo conserva, punteado). En el title y el aria-label dice, por ejemplo, «Puente Ñácara: normal · 136 m³/s · dato de las 14:00». Además, bajo el nombre va el estado escrito con su ícono, el caudal y la hora: el sitio nunca da un estado solo con el color (D51), y el title no se ve en el teléfono. Sin datos, los nodos quedan neutros y la página no espera al dato.
- **Tarjeta para estados de WhatsApp** (`pipeline/bulletin/story.py`, `data/rio-corredor.png`, 1080 × 1920): el mismo río, con los rangos de `transit.yml` y el hueco de 124 km. La genera cada corrida, pero solo se escribe si el dibujo cambió. Se versiona y se publica en `data/`.
- **Guion de la nota de voz:** `docs/guion-nota-voz.md`, 191 palabras (de 76 a 88 segundos), con la fuente de cada dato. Sin audio sintético.
- **Diff de contenido** contra la página publicada: no falta ningún enlace ni ningún número. Las oraciones que cambiaron son los títulos que el pedido reemplaza, las etiquetas del esquema lateral (ahora están en la espina), los cuatro puntos de «Qué mirar» con una redacción mínima («Puente Eguiguren es la última estación del río») y la conclusión de Poechos sin «Por eso».
- **Para que Luis confirme:**
  - compararlo con su mockup v3;
  - las cuatro altitudes distintas del pedido;
  - «la subida empieza: 10–36 h»: es la ventana del sitio para la hora de llegada. La subida medida empezó a las 5, 10 y 24 horas en tres crecidas; la nota de la píldora dice que una tardó 5 horas;
  - el pedido decía que, si llueve sobre la ciudad, el río «sube de inmediato». Quedó «puede subir antes», como estaba: ninguna fuente dice «de inmediato»;
  - la línea de estado visible bajo cada estación.
- **Tests.** Python 326 (la estructura del río, los rangos de las píldoras y la tarjeta); JS 219 (los nodos vivos).

**D70. Qué pasó en cada zona como expediente por zona (17-dic-2026).**
Pedido de Luis, con `impactos-mockup.html` como especificación visual. No cambia ningún dato, cifra ni fuente: cambian la estructura y la presentación.
- **Datos.** `pipeline/config/impacts.yml` pasa a `data/impactos.json`, con claves en español (esquema en `data/schema.md`, §5). Conserva todos los campos de antes, porque la portada los usa (`titulo`, `nota`, `tipo`, `estimado`, `confianza`), y agrega los nuevos: `nombre`, `distritos`, `nota_referencia`, `fecha`, `resultado`, `calidad_cifra`, `resumen` y `cifras`. Cada uno se armó solo con lo que ya estaba escrito en la fila; lo que no se pudo llenar quedó vacío. `tests/test_impactos.py` comprueba los valores permitidos, que cada resumen use solo palabras de su relato (90 caracteres o menos) y que cada cifra esté en el relato. La portada (`principal.js`), las fichas de pueblos de Bajo Piura y los lugares de Mi zona leen el archivo nuevo.
- **Pestañas.** Bajo Piura, Ciudad de Piura, Tambogrande y Bajo Chira, una zona a la vez. El hash elige la zona y cambia con la pestaña. Sin hash, la página abre la zona que guardó Mi zona y, si no hay, Bajo Piura. Sin JavaScript, las cuatro van una debajo de la otra. Sale el índice lateral «En esta página».
  - El id de Tambogrande pasa de `medio-piura` a `tambogrande`, como pedía el hash. La página acepta el viejo, y el único lugar de `places.json` que lo usaba se cambió.
  - Mi zona no guardaba nada: el lugar va en el enlace (`#lugar=`). Ahora guarda en el teléfono (`localStorage`, `observatorio-piura:mi-zona`) el último lugar abierto y su zona.
- **Anclas por fila** `#zona-caudal-año` («#bajo-piura-3468-2017»): no existían; se crearon con ese formato. Al llegar con una, se abre la zona y se despliega la fila.
- **Orden fijo dentro de cada zona:**
  1. nombre, distritos, la nota de referencia (dos oraciones de la nota de antes) y el enlace a la página viva: Bajo Piura ahora, o la ficha de la estación en el mapa;
  2. hoy, de `latest.json`: el caudal grande, el estado con ícono y palabra, la estación, la hora y cuánto falta para el umbral;
  3. la franja: un SVG para la computadora y otro para el celular, con eje de 0 al mayor caudal de la zona, bandas con el número de cada umbral, una marca por fila (cada rótulo en el nivel más bajo donde no pisa otro rótulo ni un palo) y la marca de hoy;
  4. la escala: de mayor a menor caudal, con los umbrales como bandas delgadas y la fila de hoy con borde oscuro. Cada fila es un `<details>` cerrado: relato a 62 caracteres por línea, cifras, dónde se midió, fuentes y confianza;
  5. «Lo que falta saber», en caja punteada, con «Escribir al autor».
- **Pie, una sola vez:** «Cómo leer esta página» (el aviso de borrador y la nota de método), «Datos abiertos» con `data/impactos.csv` (una fila por hecho, UTF-8 con BOM) y «Siga explorando».
- **Maquetación:** una columna de 900 px y una sola tarjeta. Etiquetas en minúscula normal. En el celular, cada fila en dos líneas y las cifras en dos columnas.
- **Dato de más de 3 horas:** en esta página no se pinta ningún estado, como pidió Luis. Es distinto de D49, donde el rojo viejo conserva su color. El recuadro lo dice con palabras: «Sin dato reciente de Puente Eguiguren. El último, 1 950 m³/s, es de las 10:00; entonces estaba en rojo». Sin dato al día, tampoco va la marca de hoy en la franja.
- **Para que Luis confirme:**
  - la tabla de `resultado` y `calidad_cifra` de las 17 filas (en el mensaje de entrega);
  - las tres filas del Bajo Chira con `resultado` vacío: 1983 (3 227), 1998 (3 005) y la rotura del dique 1020 en 2023 (1 187). El relato no dice «desborde»;
  - la fila de hoy va en su lugar por caudal: casi siempre cierra la escala, pero en una crecida quedaría entre las demás;
  - en 2017 no se sumó el área inundada (93,7 km² en el mockup): esa suma no está en el relato. Va El Tallán, 33,83 km²;
  - «cinco puntos» del relato va como 5 en las cifras.
- **Tests.** Python 329 (3 nuevos); JS 221 (los de hoy, el hash, Mi zona y la franja).

**D71. Acerca del observatorio, en una columna de 800 px (17-dic-2026).**
Pedido de Luis, con los textos de su mensaje. El mockup `acerca-mockup.html` no estaba en el equipo; se construyó con la especificación del mensaje.
- **Maquetación.** Una columna centrada de 800 px, texto de 17 px y entradilla de 19 px (16 y 18 px en el celular, con 16 px de margen). Sale la columna de 480 px pegada a la izquierda. Los párrafos van a 31em: así ninguna línea pasa de 68 letras, medido en el navegador con estos textos (la más larga tiene 67). Con 68ch salían hasta 93, porque 68ch es el ancho de 68 ceros.
- **Orden y textos:**
  - la entradilla y el párrafo de para quién es;
  - el aviso de que no es una fuente de alerta oficial;
  - «Qué es oficial y qué calcula el observatorio», con un bloque de dos columnas que en el celular se apilan, y la línea del glosario;
  - «Cómo se actualiza», con un solo enlace a Fuentes y actualización;
  - «Quién lo hace», con el nombre enlazado a la página personal y «tesis de licenciatura» al repositorio de la PUCP;
  - «Usar los datos o avisar de un error»: licencias, la caja «Cómo citar» con la cita de antes, la invitación a aportar y tres botones.

  Salen «Por qué existe», «Qué hace», «Cómo funciona», el crédito de OpenStreetMap (está en el pie), la segunda mención a Fuentes y actualización y las viñetas sueltas.
- **Zonas del segundo párrafo.** Se contrastaron con los lugares de Mi zona y con los avisos de quebradas. La ciudad de Piura, el Bajo Piura (los seis distritos), Tambogrande, el Bajo Chira y Sullana están en Mi zona. Talara no tiene ningún lugar en Mi zona, pero los avisos de quebradas de SENAMHI que muestra Quebradas incluyen Talara y Pariñas. No se quitó ninguna.
- **El nombre del autor, enlazado** (`https://luiseduardovalverderamos.github.io/es/`) en `acerca.html` y en las dos menciones de `reportar.html`. El pie ya lo enlazaba. Un test comprueba que no quede ninguna mención sin enlace en las páginas del sitio.
- **Botones:** «Avisar de un error» lleva a `issues/new`, como el botón del pie; «Escribir al autor», a la página personal, como el pie; «Código y datos», al repositorio.
- **Tests.** Python 330 (1 nuevo); JS 221.

**D72. Gráficos por río: pestañas por río, una tira por estación y la escala hasta el amarillo (18-dic-2026).**
Pedido de Luis. No cambia datos ni fuentes.
- **Por qué no coincidían las estaciones sin dato reciente.** Eran tres cálculos distintos:
  - el aviso de arriba contaba solo las estaciones principales (`s.key`): nombraba solo La Ardilla;
  - el veredicto contaba las del Piura y el Chira con umbral: dejaba fuera Macará y decía 5;
  - la página marcaba todas, con Tumbes: mostraba 6.

  Además, el aviso se rehacía cada minuto y el veredicto solo con datos nuevos. Ahora una sola función (`staleStations`, comun.js) da la lista: el veredicto y la línea «N estaciones sin dato reciente: …» salen de ella y en la misma llamada. Cuentan las estaciones del Piura y del Chira, con o sin umbral; Tumbes, solo de referencia, no cuenta. El aviso de arriba de esta página solo dice si toda la página está desactualizada.
- **Cabecera.** El veredicto va en dos oraciones como mucho. Si los ríos no pasan ningún umbral, eso ya lo dicen las pestañas: van las oraciones del Bajo Piura. Si pasan uno, va la primera del Bajo Piura y la del río.
- **Pestañas Río Piura y Río Chira** (`#piura`, `#chira`), cada una con su estado en una línea («NORMAL · sube en Tambogrande»). Los enlaces de antes llevan al río que corresponde: `#g-piura`, `#g-afluentes`, `#g-chira`, `#g-afluentes-chira`, `#poechos`, `#e-CÓDIGO` y `?estacion=`. A 1366 × 768, el primer gráfico se ve entero en la primera pantalla.
- **Una tira por estación**, de la sierra al mar, en lugar del resumen en tarjetas, los gráficos pequeños y la tabla con minigráficos:
  - a la izquierda, en 260 px: nombre (abre el detalle), lugar, estado con ícono y palabra, caudal con su hora, tendencia y lo que pasó en las 72 horas;
  - a la derecha, el gráfico, de 160 px, con el cursor compartido entre las tiras del río;
  - Bajo Piura y Poechos van como tiras de texto en su lugar;
  - en el celular, los datos arriba y el gráfico abajo.
- **Escala de 72 horas:** de 0 al mayor entre el umbral amarillo × 1,1 y el máximo del periodo × 1,1. La franja amarilla siempre se ve y la altura de la línea dice qué tan cerca está del umbral. Se conservan los rótulos de los umbrales, «ahora», los cortes y la trama de «sin dato desde». En la temporada, el eje llega al menos al umbral rojo, con el mismo eje de tiempo para todas las tiras del río. Los meses se rotulan donde empiezan y no donde hay el primer dato (antes, «Oct» y «Nov» se pisaban).
- **72 h / Temporada en la cabecera de cada río**: cambia todas sus tiras a la vez. El detalle ya no tiene gráfico (está en la tira): umbrales de SENAMHI, para comparar, datos en tabla (de las 72 horas o de la temporada, según el periodo del río) y descarga. Uno a la vez, debajo de su tira.
- **Afluentes**, plegados al final de cada río, con tiras. **Poechos:** la tira entre La Ardilla y Simón Rodríguez, y tres líneas al final del Chira: el llenado de Poechos y San Lorenzo, la descarga según el PECHP con su fecha, y «Ver por qué». **Tumbes**, plegado al final, en «Otros ríos, solo de referencia».
- **Maquetación:** 1 200 px; notas de hasta 720 px. Sin tarjetas con borde, salvo el detalle.
- **Porcentajes redondeados** en todo el sitio (`pctOf`, comun.js): 95 de 600 es 16 %. Por debajo del umbral, como mucho 99 %: 899 de 900 no es «100 %» de un umbral que todavía no pasó.
- **Umbrales nuevos de SENAMHI** (API, 18-dic): Ñácara 500/800/1 100 (antes 647/830/1 100), Tambogrande 500/700/1 200 (antes 760/1 100/1 600) y Eguiguren 900/1 300/1 900 (antes 900/1 290/1 900). El sitio ya los lee de `latest.json`; los que estaban escritos a mano eran:
  - la copia de respaldo de `pipeline/config/stations.yml`, actualizada;
  - la tabla de `docs/fuentes-datos-rio-piura.md`, actualizada y con una nota;
  - el ejemplo de un comentario de `principal.js`, actualizado;
  - la mención histórica de `docs/impactos-historicos.md`, marcada como el umbral de entonces.

  Quedan como estaban las de la historia (`decisiones.md`, `benchmarks.md`, `auditoria-2026-11-28.md`) y los datos de prueba (`tests/fixtures`).
- **Orden en Qué pasó en cada zona con los umbrales nuevos:** en Tambogrande, 1 442 (2023) y 1 249 (2023) quedan sobre el rojo (1 200); antes estaban entre el naranja y el rojo (1 100 y 1 600). 1 177 (2026) sigue entre el naranja y el rojo, y su relato («por encima del umbral naranja») sigue siendo cierto. En la ciudad no cambia nada: ninguna fila cae entre 1 290 y 1 300.
- **Tests.** JS 226; Python 331.

**D73. Ancho de texto de las páginas de lectura (18-dic-2026).**
Pedido de Luis. La regla global (`.page main p` a 32em, con letra de 15 px) se queda: la necesitan las páginas de datos. Las de lectura llevan `.prose-page` en `<main>`: letra de 17 px y, desde 900 px de ventana, 18 px; párrafos, listas y avisos ocupan su columna. Objetivo: entre 68 y 80 caracteres por línea en la computadora, nunca menos de 60 ni más de 85.
- **Acerca:** contenedor de 760 px (696 px de texto: `.wrap` deja 32 px a cada lado en la computadora). Todo el texto llega al mismo borde que los títulos y el bloque de dos columnas.
- **Cómo funciona el río:** contenedor de 880 px. El riel de altitudes pasa a 112 px y la espina a 56 px; la columna de texto queda en 648 px. Las fichas de qué mirar van a todo el ancho. Los párrafos de todas las etapas tienen el mismo ancho; los que están dentro de un recuadro (Poechos, «¿Cuánto aguanta?», el tramo sin estaciones) quedan más angostos por su relleno.
  - Las notas de los tiempos pasan a 15 px y 38em: a 12 px en toda la columna eran unos 110 caracteres por línea.
  - Las píldoras siguen a 15 px.
  - En el celular, la disposición no cambia; la letra pasa de 15 a 17 px.
- **Qué pasó en cada zona:** el contenedor de 868 px se queda. La entradilla llega a 720 px. «Lo que falta saber» y «Cómo leer esta página» suben a 16 px y su texto se limita a 40em (640 px), con la caja a todo el ancho. Con 720 px a 16 px eran unos 91 caracteres por línea: más que el tope de 85.
- **Medición** (1366 y 1536 px de ventana, párrafos de más de 120 caracteres, caracteres por línea medidos en el navegador):
  - antes: Acerca, 56 a 64 (dos por debajo de 60); Río, 49 a 66 (ocho por debajo de 60, con seis anchos distintos); Impactos, 109 a 112;
  - después: Acerca, 71 a 82; Río, 63 a 80; Impactos, 75 a 80.
- **Tests.** JS 226; Python 331.

**D74. Lluvia por distrito (19-dic-2026).**
Pedido de Luis, con `lluvia-mockup-v3.html` como especificación visual. Sin fuentes nuevas: todo sale de `data/latest.json` (`rain_warning_areas`, `weather_warnings`, `rain_day`), de `data/rain_days.json`, de los límites distritales (`geo/distritos.json`, INEI) y de las coordenadas de `rain_geo.json`. La página deja las zonas (Alto Piura, Alto Chira, Ciudad y Bajo Piura, Bajo Chira): va por los 65 distritos.
- **Orden:** la frase de arriba; «¿Dónde vive?», un buscador con autocompletar (los 65, con su provincia) y dos mitades; el mapa «Dónde se espera lluvia hoy» y la lista «Dónde llovió ayer», en dos columnas en la computadora y una debajo de otra en el celular; «Distrito por distrito», ocho provincias plegadas; la fuente. Contenido de 1 100 px.
- **La frase de arriba:** cuántos distritos tienen aviso de lluvias hoy, de qué nivel, hasta cuándo rige y dónde llovió más ayer. Si no hay aviso, lo dice; si hay aviso sin mapa por distrito, también.
- **Vigencia:** sale de todos los avisos de lluvias vigentes hoy, el fin más tardío (`rainWarningsUntil`, comun.js), no del primero. El 19-dic regían tres avisos: el 522 (precipitaciones, 18 al 20 dic) es de lluvias; el 525 y el 526 (incremento de temperatura diurna y nocturna, 19 al 22 dic), no.
- **«¿Va a llover en X?»:** la frase de hoy y tres días (hoy, mañana, pasado) con el nivel del aviso y la parte del distrito que cubre, «Aún no se sabe: falta el mapa del aviso N.° …» o «Sin aviso por ahora». Usa las reglas de Mi zona: `placeRain`, `rainDayUnknown`, `warningNumbers` y `nextDay` pasan de `mi-zona.js` a `comun.js`. Borde punteado.
- **«¿Llovió en X?»:** la lluvia de ayer con la calificación de SENAMHI y siete barras diarias de la estación del distrito (de `rain_days.json` y, la última, de `rain_day`). Si el distrito tiene varias estaciones, la de mayor lluvia. Sin estación: «X no tiene estación de lluvia» y la más cercana con lluvia de ayer, con su distancia en km desde el centro del distrito. Borde sólido.
  - El distrito de cada estación sale del nombre que da SENAMHI. Hay dos Salitral (Sullana y Morropón): ahí decide el punto de la estación. Las coordenadas son las de `rain_geo.json` o, si no está, las del código («P-4.6429_-80.5472_LANCONES»).
- **Enlace a Mi zona:** `mi-zona.html#lugar=<id>` para los 32 distritos con vista (`rain-places`, que pone `build_site` en la página); los otros 33 van a `mi-zona.html`. Mi zona guarda ahora también el ubigeo (`distrito`) y su enlace a Lluvia lleva `#distrito=<ubigeo>`.
- **Distrito de entrada:** el del enlace (`#distrito=<ubigeo>`); si no hay, el que guardó Mi zona; si tampoco, ninguno y se pide escribirlo.
- **Mapa:** los 65 distritos pintados por nivel del aviso de hoy, el elegido con borde oscuro. Al tocar uno, la línea de debajo dice su nombre, nivel y parte cubierta, y lo carga en el buscador. Leyenda con el conteo por nivel y el número del aviso. Sin estaciones ni otra capa. Borde punteado: es pronóstico.
- **Lista:** distritos con estación, de mayor a menor lluvia; las 8 primeras y «Ver los N distritos con estación». Debajo, cuántos distritos no tienen estación, calculado (el 19-dic, 48 de 65). Esa nota va sin borde punteado: en esta página el punteado es solo para lo esperado.
- **Provincias:** cada una con su conteo por nivel; abierta solo la del distrito elegido. Tabla Distrito | Se espera hoy · aviso | Llovió ayer · medido. En el celular cada fila se apila y cada mitad lleva su rótulo.
- **Reglas:** lo esperado, con borde punteado y la palabra «aviso»; lo medido, sólido. Nunca «no lloverá». Cada nivel lleva su nombre («Nivel 4 (extremo)»), no solo su color.
- **Sale:** la lluvia por hora, el mapa de estaciones con su ficha y buscador, la tabla de la semana por zona, «¿Dónde se mide la lluvia?» y la nota de cada zona. En `build_site` salen `write_rain_zones` y la red (`rain-net`). `rain_zones.yml` se queda: lo usan Mi zona, Quebradas y el cruce de quebradas. Salen 210 líneas de CSS que solo usaba la página vieja.
- **Tests.** Salen cuatro archivos de JS de la página vieja (39 tests) y entra `lluvia-distrito.test.mjs` (14). JS 201; Python 331.

**D75. Quebradas hasta el centro poblado (19-dic-2026).**
Pedido de Luis, con `quebradas-mockup-v2.html` como especificación visual. El documento de capas que citaba el pedido (`fuentes-quebradas-senamhi.md`) no estaba en el equipo: las capas y sus campos se comprobaron en el GeoServer (`DescribeFeatureType` y una consulta de cada una).
- **Pipeline.** Además de las zonas (`view_av_activ_qdra`), cada corrida pide por WFS (JSON, filtro por departamento PIURA) seis capas del mismo espacio de trabajo: centros poblados (`ccpp_filter`), escuelas (`iiee_filter`), establecimientos de salud (`eess_filter`) y vías nacional, departamental y vecinal (`vial_*_filter`, sin geometría). Cada capa se filtra con su propio campo (`nomb_dep`, `nombdep` o `departamen`) y pide solo lo que se guarda, más la fecha. Nada guarda `respons`.
  - El resultado va a `data/quebradas.json`, aparte de `latest.json` (esquema en `data/schema.md`, §6). Se reescribe solo si cambia lo que dice.
  - Cada capa es una fuente en «Fuentes y actualización»: si una no responde, las demás siguen.
  - Las vías se guardan como metros por tipo, distrito y nivel. Para ubicar su distrito se pide también `nombprov`, porque hay dos Salitral.
  - Las escuelas y los establecimientos usan el ubigeo de su fila, que coincide con su nombre de distrito en todas. Sus puntos no siempre caen dentro de ese distrito: el 19-dic, 7 de 879 centros poblados, 52 de 897 escuelas y 9 de 113 establecimientos, casi todos junto al límite. Hay un caso claro de registro: el Centro Médico San Antonio, del distrito de Piura, tiene su punto en Huancabamba.
- **Zonas como áreas.** Cada zona conserva su polígono, simplificado a unos 90 m. Las de menos de 1 km² se dibujan como punto, con la figura de su nivel. El 19-dic fueron 145 áreas y 223 puntos.
- **Comprobación.** En cada actualización:
  - la fecha de todas las capas debe ser la del aviso de zonas;
  - los centros poblados de cada nivel deben coincidir con los totales de SENAMHI. Cada fila trae solo el total de su nivel (`tot_dep_niv*`), así que se compara nivel por nivel, además del total `tot_dep`.

  Si algo no coincide, el archivo lleva solo las zonas, la fuente «Quebradas: fechas y totales de las capas» queda en falla con el detalle y la página lo dice. El 19-dic coincidieron: 92, 638 y 149 centros poblados en los niveles 2, 3 y 4.
- **Capitales.** `pipeline/config/capitales_piura.json`, de la capa de centros poblados de INEI que publica el mismo GeoServer (`g_siged:centros_poblados`, campo `capital`). Lo escribe a mano `python -m pipeline.capitales`.
  - Su código de centro poblado es el mismo de `ccpp_filter`: así se sabe si la capital figura.
  - El punto de INEI de la ciudad de Piura cae a 6 km del centro. Por eso, si el distrito tiene lugar en Mi zona, va el punto de Mi zona (OpenStreetMap; 32 distritos); si no, el de INEI (33).
- **Página.** Sigue el orden del mockup, en un contenido de 1 100 px:
  1. la frase en centros poblados y habitantes, en total y en nivel 4, redondeados a centenas y «según SENAMHI»;
  2. la vigencia y la cita de INDECI;
  3. «¿Dónde vive?» con autocompletar: los 65 distritos y los centros poblados del aviso. Un centro poblado abre la ficha de su distrito, con el lugar resaltado;
  4. la ficha del distrito:
     - su mapa: zonas como áreas o figuras, centros poblados, la capital y una escala en km;
     - el titular, con centros poblados, habitantes y si la capital figura;
     - las zonas por nivel y la vigencia;
     - la tabla: 20 filas y «Ver todos»;
     - «También dentro de las zonas»: escuelas, salud y km de vía por tipo. Escuelas y salud se tocan para ver la lista;
     - el enlace a Mi zona;
  5. la nota de la ciudad y el Bajo Piura, calculada;
  6. el mapa de distritos por nivel más alto, con la leyenda en centros poblados y personas; al lado, «Los lugares más poblados dentro del aviso» (8 y «Ver los N centros poblados») y las provincias;
  7. tres preguntas plegadas, entre ellas la nueva «¿Cómo decide SENAMHI qué centros poblados señala?», y la fuente.

  Enlaces: `#distrito=UBIGEO` y `#ccpp=UBIGEO+CÓDIGO`. Sin enlace, el distrito que guardó Mi zona. Si `data/quebradas.json` no es del aviso vigente o no pasó la comprobación, la página lo dice y habla solo de zonas.
- **Sale de la página:**
  - el mapa grande con las zonas, sus fichas y el recuadro de ubicación;
  - el mapa interactivo de MapLibre (sigue en la portada);
  - la lista por distrito;
  - el aviso de lluvias;
  - la lluvia medida en la última hora;
  - «¿Por qué no se dibuja cada quebrada?».

  Salen también unas 100 líneas de CSS que solo usaba la página vieja.
- **Mi zona y WhatsApp.** La tarjeta de quebradas y el mensaje dicen cuántos centros poblados del distrito señala SENAMHI y nombran hasta tres.
- **Peso.** 67 KB comprimido el 19-dic (tope de 300 KB): no hizo falta partir por provincia. La página pide `data/quebradas.json` desde `<head>`, junto con `latest.json`.
- **Comunes.** Las funciones de geometría de distritos de Lluvia (D74) pasan a `comun.js`, porque también las usa Quebradas.
- **Tests.** JS 205 (13 nuevos; salen 10 de la página vieja); Python 342 (11 nuevos). Ninguna prueba escribe ya en `data/quebradas.json` (`conftest.py`).

**D76. Arreglos de la auditoría del 20-dic-2026 (20-dic-2026).**
Pedido de Luis, sobre `docs/auditoria-2026-12-20.md` (guardada en `docs/`). Se hicieron, en el orden del pedido, A1 a A6, C1 a C10, B3, D2, la parte de B4 sobre `CLAUDE.md` y la copia de pruebas de quebradas, y el script de Linux. Quedan fuera, porque el pedido no los incluye: B1 (la tarea en un equipo siempre encendido y el texto de la guía «Los datos llegan cada hora»), B2, el resto de B4, C11 y D1 y D3 a D8. Nada de lo que la sección E da por bueno se cambió: los valores, estados, porcentajes y tendencias siguen saliendo de `latest.json`. Cada arreglo tiene su prueba automática; los de A1 a A6 se prueban con un reloj simulado (`tests/js/relojes.mjs`): un `latest.json` de las 12:20 leído a las 13:10 del mismo día, a las 00:30 del día siguiente y 30 horas después.
- **A1 y A2. Quebradas con el aviso vencido.** Si el aviso guardado venció y la última consulta que respondió es anterior al vencimiento, nadie sabe todavía qué marca el siguiente: estado nuevo `lapsed` en `ravineState` (comun.js). Mi zona (tarjeta, etiqueta «AVISO VENCIDO» y mensaje de WhatsApp), Quebradas (frase de arriba y ficha del distrito) y la portada (tarjeta y capa del mapa) dicen que venció, qué marcaba (zonas y nivel más alto del distrito, o de Piura en la portada) y que aún no se consultó el siguiente (`ravineLapsedText`). «No marca zonas» o «no había uno nuevo» solo salen con una consulta posterior al vencimiento, y esta última frase lleva su hora. La tarjeta de quebradas de la portada ya no desaparece con el aviso vencido (`ravineFrontText`). Si la consulta posterior falló, «No pudimos consultar el siguiente». Pruebas: `tests/js/aviso-vencido.test.mjs`.
- **A3. Vigencia de los avisos de lluvia.** Una sola función, `warningPhase` (comun.js), dice si un aviso del tiempo está vigente, próximo o vencido con su inicio y su fin contra el reloj, en lugar del campo `status`, que es el de la hora de la consulta. La usan la portada y Avisos (`avisosLines`, `weatherCard`, con un grupo nuevo «Vencidos» en avisos.html), Bajo Piura (`rainNoticeHtml`, `rainInForce`) y también Mi zona (`rainWarningsNow` y los avisos sin mapa), que leía `status`. `rainWarningsToday`, que la auditoría pone de ejemplo, sigue igual: dice qué avisos rigen en el día de hoy, para los mapas por día. El boletín usa la misma regla con la hora de la corrida (`warning_phase` en `pipeline/bulletin/text.py`), para que el veredicto y el titular sigan iguales. Pruebas: `tests/js/vigencia-avisos.test.mjs`.
- **A4. Titular.**
  - a) Tendencia: si el cambio de 3 h contradice al de 6 h, la etiqueta es «subió y ahora baja» o «bajó y ahora sube» (`derive.trend_label` y `trendLabel`, con paridad probada en `tests/test_paridad_js.py`). Las dos cuentan como subida para la llegada a la ciudad y el titular (`TREND_RISES`): la primera ya contaba (era «subiendo» por el cambio de 6 h) y esa agua sigue en camino; la segunda es una subida que empieza. «Sube en …» de Gráficos por río y la subida de la ciudad (c) solo toman las que suben ahora (`TREND_UP_NOW`). Las tarjetas muestran también el cambio de 3 h, y el glosario lo explica.
  - b) El titular de la portada lleva la oración del aviso de lluvias que ya tenía el veredicto del boletín («Rige un aviso de lluvias de nivel … hasta el …: la lluvia puede inundar calles aunque el río esté normal.»). La paridad compara ahora el veredicto entero.
  - c) Si Puente Eguiguren sube (con dato al día), el titular lo dice con sus dos valores y horas: «Río Piura en la ciudad: sube en Puente Eguiguren, de 370 m³/s a las 05:00 a 397 m³/s a las 11:00.» (`cityRise` y `city_rise`). El boletín acordado del 13-dic cambia por esto: ese día Eguiguren subía y el veredicto no lo decía.
  Pruebas: `tests/js/titular-reloj.test.mjs`, `tests/test_pipeline.py` y la paridad.
- **A5. WhatsApp de la portada.** Pasados 180 minutos del dato, el texto compartido empieza con «Dato de hace X horas (boletín del …, hora de Perú).»; «Copiar texto» comparte lo mismo. Las horas se cuentan al tocar el botón, no al cargar la página (`bulletinShareText`, `bindShare`). Pruebas: `tests/js/compartir-reloj.test.mjs`.
- **A6.** Lluvia y Quebradas llevan el recuadro de datos desactualizados (solo la actualización vieja, `data-scope="update"`). El título «Dónde llovió ayer» y la línea de «Distrito por distrito» se arman con la fecha de la lluvia diaria: «Dónde llovió ayer, 19 dic» o «Dónde llovió el 18 dic» (`lvRainTitle`, `lvProvsSub`). Pruebas: `tests/js/desactualizado-reloj.test.mjs`.
- **C. Comprensión** (pruebas: `tests/js/auditoria-c.test.mjs`, `tests/test_auditoria_c.py` y `tests/test_paridad_js.py`).
  1. La guía de uso ya no se abre sola en la primera visita: solo con el botón «?».
  2. El aviso de estaciones sin dato va en un recuadro propio debajo del veredicto (`#stale-st`, `renderStaleStations`) en la portada, Bajo Piura, Mi zona y Avisos, y solo con las estaciones que importan en la página: en Bajo Piura, Ñácara, Tambogrande y la ciudad; en Mi zona, la del lugar y las de aguas arriba (un lugar sin estación, ninguna; Catacaos ya no nombra La Ardilla); en la portada y Avisos, las de los ríos Piura y Chira. Arriba queda solo «Datos desactualizados».
  3. Un solo criterio para contar estaciones sin dato: las de los ríos Piura y Chira, con o sin umbral, que no están al día (`staleStations`). Lo usan el titular, Gráficos por río, el resumen de estaciones de la portada (que pasa a contar las 12 de esos dos ríos, sin las del Tumbes), el aviso de estaciones (nombra las mismas que cuenta) y el boletín, que contaba solo las que tienen umbral.
  4. Bajo Piura, con avisos de lluvias de distinto nivel, dice el nivel de cada uno («Dos avisos de lluvias de SENAMHI. Uno de nivel extremo, vigente hasta el 20 dic; otro de nivel fuerte, del 21 al 23 dic.») y que el nivel cambia de un distrito a otro, con enlace a Lluvia.
  5. La parte del distrito que cubre un nivel va en palabras: «casi todo», «la mayor parte», «la mitad», «menos de la mitad» o «una parte pequeña» del distrito (`districtShareWords`), en Mi zona, Lluvia y el mensaje de WhatsApp. La nota de la franja de Mi zona y la leyenda de Lluvia aclaran que es territorio, no probabilidad de lluvia.
  6. Mi zona dice «Sin aviso por ahora», como Lluvia, en la etiqueta, la leyenda del mapa y la franja.
  7. Lluvia mide la estación más cercana desde la capital del distrito, el mismo punto de Mi zona (`capitales_piura.json`), y con la distancia que da Mi zona si el distrito tiene lugar allí (`rain-capitals`, `write_rain_geo`). Cura Mori: San Miguel a 8,5 km en las dos páginas (antes, 16 km en Lluvia, medidos desde el centro del distrito). Las distancias van con un decimal, como en Mi zona.
  8. Mi zona dice cuánto le falta al umbral siguiente, con dato al día: «normal, 401 m³/s, estable, al 80 % del umbral amarillo (500 m³/s)» (`nextThresholdNote`, con `pct_next` de `latest.json`), en el veredicto, el semáforo y el mensaje.
  9. La base de la llegada desde Ñácara nombra también la ventana que se muestra y por qué no coincide con los picos: «en 11 crecidas de 2026, el pico tardó de 14 a 37 horas y la subida puede empezar antes; esta ventana, de 10 a 36 horas desde Ñácara, se fijó con menos crecidas». No cambia ninguna hora estimada: lo decide D32 y es lo que ya explicaba `rio.html`. Una prueba exige que cada base nombre su ventana.
  10. El buscador de Quebradas, cuando ofrece centros poblados, termina con ««pedregal» no figura en el aviso»; al elegirlo, explica que SENAMHI no señala ese lugar en este aviso (los homónimos son de otros distritos) y pide el distrito (`qcOptions`, `QC_NOT_LISTED`).
- **B3.** `normalize.check_hydrogram`: si la serie que llega no es de la estación, la variable o la unidad pedidas (o le falta alguno de esos campos; SENAMHI los manda en la serie horaria y en la diaria, comprobado el 20-dic), es error: no entran ni sus lecturas ni sus umbrales, la estación conserva su último dato y `senamhi_api_hydrogram` queda en falla con el detalle («210503 (no es de lo pedido: se pidió 210503, FLOW, m3/s y llegó …)»). Como SENAMHI sí respondió, su hora cuenta como respuesta: no se vuelve a consultar antes de tiempo ni avisa la vigilancia. Pruebas: `tests/test_respuesta_pedida.py`.
- **D2.** El service worker guarda `que-hacer.html` al instalarse, aunque no se haya abierto; sin red se instala igual. Prueba en `tests/js/sw.test.mjs`.
- **Documentación (B4, en parte).** `CLAUDE.md` (§7, §8 y §11) y `docs/publicar.md` describen cómo se actualiza hoy el sitio: la tarea horaria del laptop, la publicación en cada push, la vigilancia y el camino de los cambios de código. En `tests/fixtures/quebradas_2026-12-13.json`, el usuario de SENAMHI del campo `respons` pasa a «ANALISTA».
- **Linux.** `pipeline/actualizar_local.sh`: lo mismo que `actualizar_local.ps1` (una corrida a la vez con `flock`, `git pull --rebase` con 3 intentos, `run.py`, commit de `data/` sin `data/schema.md` y push), para cron. Preparado y sin activar; cómo activarlo, en `docs/publicar.md`. Prueba en un repositorio de juguete: `tests/test_actualizar_local_sh.py`.

**D77. Pulido tras la auditoría del 20-dic (21-dic-2026).**
Luis aprobó la propuesta del 21-dic sobre lo que D76 dejó fuera de `docs/auditoria-2026-12-20.md`: lo que es poco trabajo, más el titular en el HTML de la portada (D1) y el texto de la guía (B1). Siguen fuera: D4 (niveles 3 y 4 solo por color en los mapas), D6 (rótulos chicos en los mapas), D8 (la portada impresa), la publicación sin pruebas tras una falla (B4, `fetch.yml`), el aviso por teléfono y a una segunda persona (B2: falta que Luis elija el medio y la persona), el equipo siempre encendido (B1) y el valor del gráfico que solo se ve con el dedo apoyado (menor, no verificado). Cada arreglo tiene su prueba.
- **B1. La guía.** Ya no dice «Los datos llegan cada hora»: «El sitio busca datos nuevos cada hora, pero algunas noches no se actualiza: mire siempre la hora de la última actualización, arriba de la página.» La causa de los cortes (la laptop se suspende con el cargador puesto tras 5 horas sin uso y la tarea no la despierta) se arregla en el equipo, no en el código.
- **B2. Vigilancia con latest.json ilegible.** Antes lo decía en el registro sin fallar. Ahora lo vuelve a leer a los 3 minutos y, si tampoco se puede, falla (GitHub manda el correo). Para no mandar un correo por hora con el sitio caído, no vuelve a fallar si la última corrida de vigilancia que falló es de las 24 horas anteriores (`--ultimo-aviso`, el mismo dato que ya usa para los cortes). `vigilancia.yml` pasa a 10 minutos de plazo. Pruebas en `tests/test_vigilancia.py`.
- **B4. Boletín.** Un error al armar `boletin.txt` ya no detiene la corrida: queda el boletín anterior, con su hora, y `actualizar_local.ps1` sube los datos igual, como ya pasaba con la imagen y la tarjeta (`tests/test_run.py`).
- **B4. Avisos de ríos sin respuesta.** Si la consulta de avisos de ríos no responde, el pipeline conserva los de la última que respondió, sin plazo. Desde las 6 horas sin respuesta (a la hora de la corrida, para que el sitio y el boletín digan lo mismo), esa lista se dice como una sin confirmar: «SENAMHI no respondió a la consulta de avisos de ríos de las 16:20; se muestran los de la consulta de las 10:20 hasta confirmarlo», y la nota de una estación sobre un umbral habla en pasado («en la consulta de las 10:20, el aviso vigente… era naranja»). Se resuelve al mostrar (`failedSince`, `heldWhy` en comun.js; `failed_since`, `hydro_held_since` en el boletín) y no cambia lo que guarda `latest.json`: marcar la lista como sin confirmar en el pipeline haría que, al volver SENAMHI, una sola respuesta vacía bastara para dar «no hay avisos», y la regla de D53 pide dos. Los avisos del tiempo no cambian: su vigencia ya se mide con el reloj (D76). Pruebas: `tests/js/avisos-sin-respuesta.test.mjs` y `tests/test_bulletin.py`.
- **C11.** El menú «Más» lleva Glosario y Fuentes y actualización en «Para entender» (siguen también en el pie). Qué hacer explica, antes de lo que hacer ante cada una, que alerta y alarma no son lo mismo, con la cita de INDECI y la RM N.° 173-2015-PCM (numeral 5.2.1) de `docs/acciones-contactos.md` (§5.5 y §5.6), y que los colores de SENAMHI no son ni una ni otra.
- **D1. El titular en el HTML.** `build_site.verdict_heading` escribe en el h1 de la portada el veredicto del boletín de la última corrida (`text.verdict`, que da lo mismo que el titular de comun.js: `tests/test_paridad_js.py`) con «Actualizado el 21 dic a las 08:20, hora de Perú.». Se lee sin esperar a `latest.json` ni a JavaScript; `principal.js` lo reemplaza al llegar los datos. Se calcula de `latest.json` y no se toma de `boletin.txt`, que podría quedar atrasado si falla su armado (B4). Si no se puede armar, queda «Ríos Piura y Chira ahora» y el sitio se publica igual. Bajo Piura y Mi zona siguen como estaban.
- **D3. Barra de arriba.** La barra y «EN VIVO» tienen alto mínimo en vez de alto fijo, y la línea de la hora se parte entre sus partes (y dentro de una solo si esa sola no cabe) en vez de salirse de la pantalla. Con la letra al 200 % del teléfono el nombre ya no se corta. Con letra normal, la barra queda igual (comparado en capturas a 320, 360, 412, 900 y 1280 px). Queda: con la letra al 200 %, a 360 px, «EN VIVO» todavía se corta; dejarlo pasar a dos renglones lo partía también con letra normal a 412 px.
- **D5.** Las tablas de datos de Gráficos por río y de la ficha de la portada se enfocan con Tab (`tabindex="0"`) y el lector de pantalla las anuncia con su título (`role="region"`, `aria-labelledby`).
- **D7.** Mi zona pide `data/quebradas.json` solo al abrir la ficha de un lugar, como la lluvia de los últimos días; la lista de lugares no lo usa.
- **Menores.**
  - El buscador de Lluvia no se borra con el redibujo de cada actualización mientras se escribe (`syncQuery`): muestra el distrito al elegirlo o si el buscador no tiene el foco.
  - `404.html`: GitHub Pages la sirve en cualquier dirección que no existe. Lleva la barra, el pie y las páginas principales; `build_site.not_found_page` vuelve absolutas sus direcciones, para que abra bien también desde una carpeta inventada. Sin canonical ni vista previa.
  - `reportar.html` pedía `data/reportes/recientes.json`, que el pipeline escribe solo con el Worker configurado: el armado del sitio pone una lista vacía si falta.
  - Mi zona dice cuántos lugares tiene («38 lugares de Piura: 32 distritos y 6 centros poblados») y que los demás distritos están en Lluvia y Quebradas, también cuando la búsqueda no encuentra nada.
- Pruebas nuevas: `tests/test_pulido.py`, `tests/js/pulido.test.mjs`, `tests/js/avisos-sin-respuesta.test.mjs`; cambiadas: `test_vigilancia`, `test_run`, `test_bulletin`, `test_pipeline` (menú) y `test_paginas_entender` (404).
