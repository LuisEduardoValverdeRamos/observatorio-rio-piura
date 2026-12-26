# CLAUDE.md — Observatorio Hidrológico Piura y Bajo Piura

Master prompt del proyecto. Léelo completo antes de tocar cualquier archivo. Si una instrucción de este documento choca con algo que Luis pida en el chat, manda lo que diga Luis y anota el cambio en `docs/decisiones.md`.

---

## 1. Qué es esto y por qué existe

Luis Valverde Ramos (politólogo, PUCP; investigador en la ESEG/JNE; de Pedregal Grande, Catacaos, Piura) construye un observatorio público, abierto y en tiempo casi real de las cuencas que afectan a Piura y al Bajo Piura, durante El Niño costero 2026-2027. ENFEN (Comunicado N.° 20-2026, 13-nov-2026) proyecta magnitud extraordinaria hasta febrero de 2027 con lluvias sobre lo normal en la costa norte. El 26-28 de noviembre de 2026 Piura ciudad se inundó por lluvia (117-163 mm en una noche, la mayor tormenta desde 2017) y el río Chira superó su umbral rojo en Pte. Simón Rodríguez. El río Piura todavía no es la amenaza para el Bajo Piura; lo será cuando la lluvia se mueva a la cuenca alta.

El objetivo no es replicar el mapa de SENAMHI. SENAMHI ya mide y publica. Lo que no existe y este proyecto construye es **traducibilidad**: convertir un número de caudal en (a) un estado entendible, (b) un impacto concreto en un lugar concreto, (c) una acción y un tiempo ("el pico llegaría a la ciudad esta noche, estimación del observatorio; Catacaos, atentos"), y (d) que eso llegue por WhatsApp a gente que nunca va a abrir un dashboard. Además: archivo histórico de la temporada (SENAMHI solo devuelve ~3 días) y visibilizar el vacío de medición del Bajo Piura.

Hay vidas en juego. Esto obliga a rigor, no a velocidad ciega: todo dato lleva fuente y hora; nada se inventa.

---

## 2. Principios no negociables

1. **Fuente oficial, siempre visible.** Cada número muestra de dónde viene (SENAMHI, PECHP, COER, ANA, Google Flood Hub, etc.), la hora del dato y la hora de nuestra última consulta. Si el dato tiene más de 3 horas, se marca como desactualizado de forma evidente.
2. **No somos una fuente de alerta paralela.** Los umbrales (amarillo/naranja/rojo) son los oficiales de SENAMHI. Nuestras estimaciones (tendencia, ETA, "qué significa") se etiquetan como estimaciones del observatorio y nunca se presentan como pronóstico oficial. Enlace permanente al Observatorio SENAMHI y al COER Piura.
3. **Degradación elegante.** Si una API cae, la página sigue sirviendo el último dato conocido con su hora, y lo dice. Nunca una pantalla en blanco ni un error críptico.
4. **Móvil primero, bajo ancho de banda.** Una persona en Cura Mori con 3G intermitente debe cargar la página en menos de 2 segundos. Sin frameworks pesados, sin fuentes externas, imágenes mínimas, un solo JSON por carga.
5. **Lenguaje llano.** Oraciones sujeto-verbo-predicado. Nada de "anomalía hídrica positiva": "el río trae tres veces más agua que lo normal para esta fecha".
6. **Abierto y reproducible.** Código y datos públicos (licencia MIT para código, CC BY 4.0 para datos derivados). Cualquiera debe poder clonar el repo y regenerar todo.
7. **Portabilidad.** Nada atado a GitHub Pages. Todo es archivos estáticos + un cron. Debe poder migrar a Cloudflare Pages, Netlify, Vercel o un VPS sin tocar el código del sitio ni del pipeline.
8. **Cortesía con las fuentes.** Una consulta por estación por hora como máximo. User-Agent identificando al proyecto con un correo de contacto. Reintentos con backoff, nunca martillar un servidor caído.
9. **Privacidad.** Si en el futuro se reciben reportes ciudadanos, nunca se publican nombres, teléfonos ni ubicaciones exactas de viviendas sin consentimiento explícito.

---

## 3. Alcance geográfico

Cuencas y unidades que afectan a Piura y al Bajo Piura, en orden de prioridad:

**Cuenca del río Piura (prioridad 1).**
- Cuenca alta: Huancabamba occidental (Canchaque, San Miguel de El Faique), Morropón (Salitral, Bigote, Charanal, La Gallega, Corral del Medio), Chulucanas (estación Puente Ñácara).
- Cuenca media: Tambogrande (estación Tambogrande), quebradas que entran entre Tambogrande y la ciudad.
- Ciudad: Piura y Castilla (estación Puente Eguiguren; Sánchez Cerro vía PECHP), quebradas urbanas, drenaje pluvial (el problema de esta semana).
- **Bajo Piura (el corazón del proyecto):** Catacaos (Pedregal Grande, Pedregal Chico, La Legua, Narihualá, Simbilá), Cura Mori, El Tallán, La Arena, La Unión, Bernal, Vice, Bellavista de la Unión, Rinconada Llicuar, Sechura. Sistema de drenes (Dren Sechura / 13.08 y secundarios), lagunas Ramón, Ñapique y La Niña, estuario de Virrilá (salida al mar). **No hay estación hidrométrica aguas abajo de la ciudad.** Esto es un hallazgo central: documentarlo, cuantificar el tiempo de tránsito ciudad-Catacaos, y presionar para que exista.

**Cuenca del río Chira (prioridad 2).**
- Binacional: Catamayo-Chira desde Ecuador (Macará, Alamor). Estaciones: Pte. Int. Macará, El Ciruelo, Alamor, La Ardilla. Investigar estaciones de INAMHI (Ecuador) aguas arriba.
- Reservorio Poechos (PECHP): volumen, cota, descargas. Subcuencas Quiroz y Chipillico (reservorio San Lorenzo, estación Lagartera).
- Bajo Chira: Sullana, Marcavelica, Querecotillo, Salitral, Ignacio Escudero, La Huaca, Amotape (estación Pte. Simón Rodríguez), Tamarindo, Vichayal, Colán, Paita. Hoy (28-nov-2026) está en rojo.

**Contexto (prioridad 3, solo si es barato):** río Tumbes (El Tigre, Cabo Inga), misma Dirección Zonal 01 de SENAMHI.

**Lluvia como indicador adelantado:** estaciones meteorológicas de SENAMHI en la cuenca alta del Piura y del Chira (Morropón, Chulucanas, Huarmaca, Canchaque, Frías, Ayabaca, Sapillica, Chalaco, Santo Domingo) y lluvia satelital (GPM IMERG, CHIRPS) agregada por subcuenca.

---

## 4. Fuentes de datos ya verificadas (28-nov-2026)

Detalle completo, códigos de estación, umbrales y lecturas en `docs/fuentes-datos-rio-piura.md`. Lo esencial:

- **API del Observatorio SENAMHI** (JSON, sin autenticación, no documentada): `https://servicios.senamhi.gob.pe/api/hydrology`. Endpoints `/stations?product=MONITORING`, `/stations/{code}`, `/stations/{code}/hydrogram?type=HOURLY&variable=FLOW&date=YYYY-MM-DDTHH:00` (serie horaria ~80 h + umbrales), `/reports/daily?date=&time=`, y `/api/risks/weather-warnings/by-location?latitude=&longitude=`.
- **GeoServer PHISIS** (WFS, JSON): `https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows` con capas `estaciones_monitoreo`, `aviso_hidro_pub`, `reservorios`, `pronostico`.
- **PDFs diarios** de SENAMHI DZ01 (reporte hidrológico con Sánchez Cerro y Poechos) y pronóstico horario de Puente Ñácara.
- **PECHP** (informe hidrometeorológico diario), **COER Piura**, **ENFEN**.
- **Google Flood Forecasting API** (gratuita, cubre Perú, requiere API key): pendiente verificar puntos sobre el Piura y el Chira.
- **Pendientes de revisar:** ANA SNIRH, INAMHI Ecuador, CENEPRED SIGRID (escenarios de riesgo), ANA fajas marginales y mapas de peligro, INDECI SINPAD (emergencias registradas).

Advertencias: la API de SENAMHI no tiene SLA ni documentación y puede cambiar sin aviso; los datos van "sujetos a revisión y validación"; Tambogrande tuvo meses sin dato en 2026. El pipeline debe asumir que cualquier fuente puede fallar en cualquier momento.

---

## 5. Traducibilidad: qué significa y cómo se construye

Definimos cuatro capas de traducción. Cada feature del sitio debe ubicarse en una de ellas.

1. **Número → estado.** Caudal actual contra umbrales oficiales (normal / amarillo / naranja / rojo), porcentaje del siguiente umbral, tendencia (Δ en 1 h, 3 h, 6 h), comparación con lo normal para la fecha y con los máximos de 1998, 2017 y 2023.
2. **Estado → impacto local.** Para cada localidad del Bajo Piura y del Bajo Chira: qué pasó históricamente a qué caudal (2017: desborde con >2 500 m³/s en Sánchez Cerro; 2023: Yaku; 1998; 1983). Formato tipo "declaraciones de impacto" del NWS de EE. UU.: "A 1 900 m³/s en Eguiguren, históricamente: X". Requiere investigación documental seria (informes INDECI, CENEPRED, prensa, testimonios) y se publica con fuente por afirmación.
3. **Impacto → tiempo.** Tiempos de tránsito entre estaciones (no hay cifra oficial de SENAMHI de Puente Ñácara a la ciudad: la de «8-12 h» no tiene fuente; lo observado en 2026 está en `pipeline/config/transit.yml` y `docs/tiempos-transito.md`; ciudad-Catacaos: sin cifra oficial, hay que estimarla con eventos pasados y validarla con PECHP/SENAMHI DZ01). Resultado: "si Ñácara entra en naranja ahora, la ciudad lo ve entre las 02:00 y las 06:00".
4. **Impacto → acción.** Qué hacer y a quién llamar según el nivel: COER Piura, Defensa Civil de cada municipalidad, rutas de evacuación conocidas, albergues. Todo verificado con la autoridad; nada inventado.

Transversal: **el dato debe viajar**. Boletín de texto plano (copiable a WhatsApp), imagen PNG de una sola pantalla para compartir, y opcionalmente canal de WhatsApp / bot de Telegram / cuenta en X.

---

## 6. Benchmarks internacionales a investigar

Fase de investigación obligatoria antes de diseñar la capa 2 y la interfaz. Para cada uno, documentar en `docs/benchmarks.md`: qué muestra, cómo traduce umbrales a impacto, cómo comunica incertidumbre y antigüedad del dato, qué canales usa, qué es open source o replicable, y qué nos llevamos. Lista de partida (ampliar):

- **NOAA / NWS National Water Prediction Service (EE. UU.):** categorías de inundación (action, minor, moderate, major) con *impact statements* por nivel y por localidad. El mejor modelo de capa 2.
- **USGS WaterWatch:** semáforo por percentiles históricos; "cómo está el río respecto a lo normal para hoy".
- **Environment Agency "Check for flooding" (Reino Unido) y GaugeMap/Shoothill:** rango típico, máximo registrado, tendencia en texto ("rising"), diseño simple y móvil.
- **Google Flood Hub:** pronóstico a 7 días, mapas de inundación, "virtual gauges"; API pública.
- **GloFAS (Copernicus):** pronóstico global por periodos de retorno; datos abiertos.
- **Bureau of Meteorology (Australia):** clases minor/moderate/major con impactos locales definidos por consulta con comunidades.
- **CEMADEN y ANA SACE / Salas de Situação (Brasil):** alertas por estación, cotas de inundación por ciudad, integración con Defensa Civil.
- **IDEAM (Colombia), INA (Argentina, alertas del Paraná), DGA Chile, CONAGUA México:** referencias latinoamericanas en español.
- **PetaBencana.id (Indonesia):** reportes ciudadanos vía WhatsApp/redes, open source, mapa en tiempo real validado. Modelo para la fase comunitaria.
- **CrowdWater (Suiza):** ciencia ciudadana para medir niveles con "reglas virtuales" en fotos. Candidato para suplir la falta de estación en el Bajo Piura.
- **Bangladesh FFWC** y los esquemas de **financiamiento basado en pronóstico (FbF) de la Cruz Roja / IFRC:** disparadores de acción temprana ligados a umbrales. Modelo para la capa 4.
- **Rijkswaterstaat Waterinfo (Países Bajos) y "Kawa no bōsai jōhō" (Japón):** integración de cámaras, niveles y pronóstico en una sola vista.

Además, en Perú: Observatorio SENAMHI, PHISIS, COER Piura, SIGRID (CENEPRED), SINPAD (INDECI), ANA Observatorio del Agua, IGP, UDEP (Instituto de Hidráulica, Hidrología e Ingeniería Sanitaria, Piura; buscar alianza), y lo que publicaron la ARCC y la ANIN sobre el Plan Integral del río Piura.

---

## 7. Arquitectura

Tres capas desacopladas, unidas solo por archivos:

```
[pipeline] --escribe--> data/latest.json, data/history/*.csv --lee--> [sitio estático]
                                                              --lee--> [boletín de texto / imagen]
```

- **Pipeline** (`pipeline/`): scripts que consultan fuentes, normalizan a un esquema común, validan, calculan derivados (estado, tendencia, ETA) y escriben archivos. Corre cada hora en GitHub Actions (`.github/workflows/actualizar.yml`, minuto 20, lanzado por el disparador de Cloudflare, D102), con la API de SENAMHI pedida por un relevo en Cloudflare (`relevo/`, D99) porque SENAMHI no responde a los servidores de GitHub (D43); el laptop de Luis queda de respaldo (`pipeline/actualizar_local.ps1`, minuto 50, solo si los datos tienen más de 45 minutos). Debe correr igual en un VPS o un equipo Linux con cron (`pipeline/actualizar_local.sh`, preparado y sin activar). Ver «Cómo se actualiza hoy el sitio», abajo. Lenguaje por defecto: **Python 3.12** (requests/httpx, pandas, pydantic) por ligereza en CI y portabilidad. Análisis exploratorio y gráficos para informes: **R (tidyverse)**. Si Luis decide todo en R, el pipeline usa httr2 + jsonlite + dplyr y `r-lib/actions/setup-r` en CI.
- **Sitio** (`site/`): HTML + CSS + JavaScript vanilla, sin build step obligatorio (si se necesita generador, Eleventy o Astro; nunca un SPA pesado). Gráficos con una librería liviana (uPlot o Chart.js). Lee `data/latest.json` y los históricos. Debe funcionar servido desde cualquier hosting estático.
- **Distribución** (`pipeline/bulletin/`): genera `data/boletin.txt` (WhatsApp) y `data/boletin.png` a partir de `latest.json`. Envío manual al inicio; automatizable después.

**Esquema de datos común** (`data/schema.md`): una fila = una lectura. Campos: `source`, `station_code`, `station_name`, `river`, `basin`, `lat`, `lon`, `variable` (flow|level|rain|volume), `unit`, `time_local` (America/Lima, ISO 8601), `time_utc`, `value`, `threshold_yellow`, `threshold_orange`, `threshold_red`, `fetched_at_utc`, `quality` (ok|stale|missing|suspect). Umbrales se toman de la API; se guarda una copia en `pipeline/config/stations.yml` como respaldo.

**Archivo histórico:** git como base de datos append-only. `data/history/YYYY-MM/{station_code}.csv`. Los commits horarios son pequeños; si el repo crece, se consolida por mes a Parquet y se mueve el histórico a un bucket (Cloudflare R2 o similar) sin cambiar la interfaz.

**Cómo se actualiza hoy el sitio** (detalle en `docs/publicar.md`):

1. **Datos, cada hora, desde GitHub (D99), lanzados por el temporizador de Cloudflare `disparador-observatorio` (D102, `disparador/`; los horarios de GitHub casi no corren y quedan de respaldo).** `actualizar.yml` («Actualizar datos») corre en el minuto 20: si los datos en `main` tienen menos de 20 minutos no hace nada (`pipeline/frescura.py`; D100); si no, corre `python -m pipeline.run --force` con la API de SENAMHI por el relevo (`SENAMHI_API_BASE` y `RELEVO_CLAVE`, de los secretos `RELEVO_URL` y `RELEVO_CLAVE`), hace commit solo de `data/` («Actualizar datos …Z», `pipeline/subir_datos.sh`), lo sube y llama a la publicación. La dirección y la clave del relevo no van en el código ni en los datos.
2. **Respaldo, el laptop.** La tarea «ObservatorioRioPiura» corre `pipeline/actualizar_local.ps1` en el minuto 50 y solo si `latest.json` tiene más de 45 minutos: `git pull --rebase`, `python pipeline/run.py` con SENAMHI directo, commit de `data/` y push. Si ni GitHub ni el laptop corren, el sitio lo dice («Datos desactualizados» a las 3 horas).
3. **Publicación.** `fetch.yml` («Publicar el sitio») arma el sitio con `pipeline/build_site.py` y lo publica en Pages en cada push a `main` y cuando lo llama «Actualizar datos» (su push, con el token de Actions, no dispara otros flujos); corre los tests antes solo si cambió algo fuera de `data/`. `tests.yml` corre los tests en cada push de código. `vigilancia.yml` (lanzado por el disparador, D102) mira cada hora (minuto 50) el `latest.json` publicado y avisa por correo si tiene 2 horas o más.
4. **Código.** En una rama con su carpeta (`git worktree add C:\60_wt\<nombre> -b <nombre> main`); con el OK de Luis, `git merge --no-ff` en `main`, tests y push.

**Hosting:** GitHub Pages ahora, con dominio propio `https://observatoriopiura.org/` desde D101 (DNS en Cloudflare, sin proxy; las direcciones de github.io redirigen; la dirección pública sale de la variable `OBSERVATORIO_PUBLIC_URL`). Métricas: GoatCounter (fragmento en `site/_inc/head.html`, con `count.js` en `site/vendor/goatcounter-4/`; Mi zona cuenta `mi-zona/<id>`, nunca coordenadas; sin cookies). Pedidos a otros servidores: el conteo de GoatCounter y las teselas de OpenStreetMap del mapa interactivo (y Turnstile en la página de reportes, oculta). (Repo público: Actions sin límite de minutos, Pages con 100 GB/mes de ancho de banda y repo recomendado <1 GB). Migración prevista a Cloudflare Pages / Netlify / Vercel (dominio propio, CDN, formularios) o a un VPS (cron más confiable que el de Actions, que puede retrasarse minutos u omitir corridas en horas pico). Nada en el código puede depender de la URL de GitHub.

---

## 8. Estructura de carpetas en disco

Raíz: `C:\60_Observatorio_Rio_Piura\` (fuera de OneDrive/Drive para evitar conflictos de sincronización con git); las ramas de trabajo, en `C:\60_wt\<nombre>`.

```
observatorio-piura/
├── CLAUDE.md                  # este archivo
├── README.md                  # para el público: qué es, cómo leerlo, fuentes, licencia
├── LICENSE                    # MIT (código); datos derivados CC BY 4.0 (ver README)
├── .github/workflows/
│   ├── fetch.yml              # en cada push a main: tests (si cambió código) → arma el sitio → Pages
│   ├── tests.yml              # tests en cada push de código
│   └── vigilancia.yml         # cada hora: avisa si el latest.json publicado tiene 2 h o más
├── docs/
│   ├── fuentes-datos-rio-piura.md   # fuentes verificadas (ya existe)
│   ├── benchmarks.md                # resultados de la investigación de §6
│   ├── impactos-historicos.md       # capa 2: qué pasó a qué caudal, con fuentes
│   ├── tiempos-transito.md          # capa 3: estimaciones y su evidencia
│   ├── decisiones.md                # registro de decisiones (fecha, qué, por qué)
│   └── bitacora.md                  # diario del proyecto
├── pipeline/
│   ├── config/stations.yml    # estaciones, códigos, umbrales de respaldo, orden de tránsito
│   ├── sources/               # un módulo por fuente: senamhi_api.py, senamhi_wfs.py, pechp.py, google_floods.py …
│   ├── transform/             # normalización, validación, derivados (estado, tendencia, ETA)
│   ├── bulletin/              # boletín de texto e imagen
│   ├── run.py                 # orquestador: fetch → transform → write
│   ├── actualizar_local.ps1   # la corrida de respaldo en el laptop (tarea programada de Windows, minuto 50; D99)
│   ├── frescura.py            # ¿hay que actualizar? (20 min GitHub, 45 min el laptop; D99, D100)
│   ├── subir_datos.sh         # commit y push de data/ desde «Actualizar datos» (D99)
│   ├── actualizar_local.sh    # lo mismo para Linux con cron (preparado, sin activar)
│   └── requirements.txt
├── data/
│   ├── latest.json            # lo que lee el sitio
│   ├── schema.md
│   ├── history/YYYY-MM/*.csv
│   └── avisos/                # avisos SENAMHI vigentes (JSON)
├── site/                      # raíz de GitHub Pages
│   ├── index.html
│   ├── css/, js/, img/
│   └── estacion/              # una página por estación (opcional, generada)
├── analysis/                  # R: notebooks/quarto para informes y validación de ETA
└── tests/
```

---

## 9. Fases y criterios de "hecho"

**Fase 0 — Hoy (cimientos).**
- Verificar desde el laptop que la API de SENAMHI responde fuera del navegador (`pipeline/sources/senamhi_api.py` con una prueba).
- Crear repo, estructura de carpetas, `stations.yml` con las estaciones de §3 que ya tienen código.
- Primer `latest.json` generado localmente. Primer commit.
- Hecho cuando: `python pipeline/run.py` produce `data/latest.json` válido con al menos Ñácara, Tambogrande, Eguiguren y Simón Rodríguez.

**Fase 1 — 48 horas (mínimo útil).**
- Workflow de Actions con cron horario que corre el pipeline, hace commit de `data/` y publica Pages.
- `site/index.html`: semáforo por estación (estado, valor, hora del dato, tendencia), hidrograma de 72 h con umbrales, último aviso SENAMHI, "actualizado hace X min", enlaces oficiales.
- `data/boletin.txt` generado automáticamente con plantilla (ver §10).
- Hecho cuando: la URL pública muestra datos de la última hora y el boletín se puede pegar en WhatsApp sin editar.

**Fase 2 — Semana 1 (robustez y cobertura).**
- Archivo histórico funcionando; Chira completo; Poechos (WFS reservorios + PDF PECHP); avisos meteorológicos por localidad; lluvia de estaciones de cuenca alta.
- Manejo de fallos: reintentos, marcas `stale`, página de estado del pipeline.
- Tests mínimos (esquema, umbrales, parseo).
- Hecho cuando: una semana de datos horarios sin huecos no explicados y el sitio nunca mostró error en caída de fuente.

**Fase 3 — Semanas 2-3 (traducibilidad).**
- `docs/benchmarks.md` completo (§6).
- `docs/impactos-historicos.md` y primera versión de "qué significa para tu zona" por localidad.
- `docs/tiempos-transito.md` y ETA en el sitio etiquetada como estimación.
- Google Flood Forecasting API y/o GloFAS integrados como "pronóstico (fuente externa)".
- Lluvia satelital por subcuenca.
- Hecho cuando: una persona de Catacaos sin formación técnica entiende en 10 segundos si debe preocuparse y por qué.

**Fase 4 — Mes 2 (comunidad y alianzas).**
- Canal de WhatsApp; reporte ciudadano (fotos georreferenciadas, nivel con regla virtual estilo CrowdWater) con moderación.
- Conversaciones con Municipalidad de Catacaos, COER Piura, SENAMHI DZ01, PECHP, UDEP.
- Hecho cuando: hay al menos un flujo de información de ida y vuelta con la población del Bajo Piura.

**Fase 5 — Sostenibilidad.**
- Migración a hosting con dominio propio; monitoreo de uptime; documentación para que otro pueda mantenerlo; evaluación de uso y utilidad.

---

## 10. Especificación de producto (Fase 1)

**Página principal, de arriba hacia abajo:**
1. Franja de estado global: "Río Piura en la ciudad: NORMAL · 535 m³/s · 14:00 · tendencia estable" y lo mismo para el Chira. Color de fondo = nivel.
2. Tarjetas por estación en orden de tránsito (Ñácara → Tambogrande → Eguiguren; Macará/Ciruelo → Ardilla → Poechos → Simón Rodríguez): valor, umbral siguiente y % hacia él, tendencia 3 h, hora del dato.
3. Hidrograma 72 h con líneas de umbral.
4. Avisos vigentes de SENAMHI (texto oficial, enlace).
5. Bloque "Qué significa para el Bajo Piura" (Fase 1: solo umbral y tiempo de tránsito oficial; Fase 3: impactos locales).
6. Pie: fuentes, hora de última consulta, aviso de que las estimaciones no son pronóstico oficial, cómo contribuir, contacto.

**Plantilla del boletín (`data/boletin.txt`):**
```
🌊 OBSERVATORIO RÍO PIURA — {fecha} {hora}
Río Piura en la ciudad (Pte. Eguiguren): {valor} m³/s — {ESTADO}. Alerta amarilla desde 900.
Tendencia: {subiendo/estable/bajando} ({delta} en 3 h).
Chulucanas (Ñácara, aguas arriba): {valor} m³/s — {ESTADO}, {tendencia}.
Tambogrande: {valor} m³/s — {ESTADO}.
Río Chira en Amotape: {valor} m³/s — {ESTADO}. Umbral rojo 1 300.
Poechos: {pct}% ({fecha}).
Aviso SENAMHI vigente: {titulo o "ninguno"}.
Fuente: SENAMHI/PECHP. Datos sujetos a revisión. Más: {url}
```

**Glosario** (`site/glosario.html`): caudal, m³/s, umbral, tendencia, tiempo de tránsito, con comparaciones concretas ("1 000 m³/s = 24 piscinas olímpicas por minuto").

---

## 11. Reglas de trabajo para Claude Code

- Idioma del proyecto: español en documentación, comentarios e interfaz. Nombres de variables y funciones en inglés.
- Código: Python idiomático (type hints, pydantic para esquemas, logging, sin globals), R tidyverse para análisis. Comentarios solo funcionales. Sin código muerto.
- Zona horaria: America/Lima en todo lo visible; UTC en almacenamiento. Unidades: m³/s para caudal, m para nivel, mm para lluvia, MMC y % para reservorios.
- Nunca hardcodear valores de caudal ni umbrales en el sitio: todo viene de `latest.json`. Los umbrales de `stations.yml` son respaldo documentado.
- Nunca hacer más de una consulta por estación por hora en producción. User-Agent: `ObservatorioPiura/0.x (+contacto)`.
- Secretos (API keys de Google) solo en GitHub Secrets o variables de entorno; nunca en el repo.
- Cada cambio relevante: entrada en `docs/decisiones.md` (fecha, decisión, alternativas, razón) y en `docs/bitacora.md`.
- Antes de agregar una dependencia, justificar por qué no basta la librería estándar.
- Antes de cerrar una tarea: correr tests, armar el sitio (`python -m pipeline.build_site --out <carpeta>`), abrirlo localmente (`python -m http.server` en esa carpeta) y verificar en ancho de 360 a 390 px.
- Windows: rutas con `pathlib`, scripts ejecutables con `py -3.12`, `.gitattributes` con `* text=auto eol=lf`.
- Commits en español, imperativo, una idea por commit. Lo que escribe la corrida horaria en `data/` lo sube solo «Actualizar datos» o, de respaldo, la tarea del laptop (`actualizar_local.ps1`); los cambios de código van en su rama y entran a `main` con `git merge --no-ff` (`docs/publicar.md`).
- Si una fuente cambia o falla, no parchar a ciegas: documentar qué cambió en `docs/fuentes-datos-rio-piura.md` y adaptar.
- No inventar impactos históricos, tiempos de tránsito ni recomendaciones de evacuación. Si no hay fuente, se escribe "sin dato verificado" y se abre un pendiente.

---

## 12. Decisiones pendientes de Luis

- Nombre público del proyecto y dominio.
- Pipeline en Python (default) o todo en R.
- Incluir Tumbes desde el inicio o no.
- Contacto público (correo) para el User-Agent y el pie de página.
- Con quién se conversa primero: Municipalidad de Catacaos, COER Piura, SENAMHI DZ01, PECHP o UDEP.
- Si se abre la API key de Google Flood Forecasting en Fase 1 o Fase 3.

---

## 13. Cómo arrancar una sesión

Primer mensaje a Claude Code en la raíz del repo:

> Lee CLAUDE.md y docs/fuentes-datos-rio-piura.md. Estamos en Fase {N}. Antes de escribir código, dime en cinco líneas qué vas a hacer y qué decisión de §12 necesitas. Luego ejecuta.

Al cerrar cada sesión: actualizar `docs/bitacora.md` con qué se hizo, qué quedó roto y qué sigue.
