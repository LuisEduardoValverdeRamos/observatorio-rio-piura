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

