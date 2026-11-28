# Fuentes pendientes: verificación del 28-nov-2026

Verificación de las fuentes que `CLAUDE.md` §4 marcaba como pendientes, más algunas nuevas. Todas las pruebas se hicieron el sábado 28-nov-2026 entre las 16:00 y las 17:05 (hora de Lima, UTC−5) desde el laptop de Luis (Windows, red doméstica) con `curl` y User-Agent `ObservatorioPiura/0.1`. Cada prueba indica la hora en Lima y en UTC.

Convenciones:
- Los valores citados de respuestas JSON se transcriben con coma decimal y espacio de miles. Los bloques de código reproducen la respuesta tal cual (punto decimal).
- "Sin dato verificado" significa que se buscó y no se encontró en fuente oficial o en la prueba.
- Nada de lo que sigue es pronóstico oficial. Los modelos globales (GloFAS, Open-Meteo, Google) no están calibrados para el Piura ni el Chira.

---

## 0. Resumen

| # | Fuente | ¿Responde sin clave? | Qué aporta | Recomendación |
|---|---|---|---|---|
| 1 | Open-Meteo Flood API (GloFAS v4) | Sí | Caudal diario modelado, 30 días de pronóstico, 50 miembros | Archivar desde Fase 2; publicar en Fase 3 como "modelo global" |
| 2 | Open-Meteo Forecast API | Sí | Lluvia horaria pronosticada, hasta 16 días | Fase 2, como contexto etiquetado "modelo" |
| 3 | Google Flood Forecasting API | No (403) | Pronóstico por gauge; virtual gauges | Pedir acceso ya (lista de espera); integrar en Fase 3 |
| 3b | Google Flood Hub (web) | Sí (solo web) | Capa de crecidas repentinas; cobertura de baja confianza en Piura y Chira | Enlazar; no hay gauges de alta confianza visibles |
| 4 | GloFAS en EWDS (Copernicus) | No (cuenta + token) | Datos completos, umbrales por periodo de retorno | Fase 3 (umbrales); no apto para uso en tiempo crítico según EWDS |
| 5a | SENAMHI, API de interoperabilidad oficial | No (apikey + IP registrada) | Estaciones, lecturas horarias, avisos | Pedir cuenta ya; integrar en Fase 2 |
| 5b | SENAMHI, endpoints abiertos de la web del observatorio | Sí | Lluvia horaria por estación, lluvia diaria, avisos por punto | Fase 1 (avisos) y Fase 2 (lluvia horaria) |
| 5c | SENAMHI WFS `aviso_hidro_pub` y `reservorios` | Sí | Avisos hidrológicos vigentes; % de Poechos y San Lorenzo | Fase 1 (avisos), Fase 2 (reservorios) |
| 6 | PECHP (servicio del GORE Piura) | Sí | CSV diario: Sánchez Cerro, Poechos (cota, volumen, descargas), Ardilla, etc. | Fase 2 |
| 7a | ANA SNIRH | No responde (404) | — | Descartar por ahora |
| 7b | INAMHI Ecuador | Parcial | Catálogo de estaciones abierto; datos bloqueados por origen | Pedir acceso a INAMHI (Fase 4) |
| 7c | CENEPRED SIGRID | Sí (PDF) | Escenario de riesgo por lluvias verano 2027 | Fase 3 (capa 2) |
| 7d | INDECI COEN | Sí (RSS) | Reportes de emergencia en tiempo casi real | Fase 2, filtrar "PIURA" |
| 7e | GPM IMERG | No (Earthdata) | Lluvia satelital semihoraria, ~5 h de retraso | Fase 3 |
| 7f | CHIRPS v3 | Sí | Lluvia satelital diaria derivada de péntadas, ~3 días de retraso | Fase 3, solo contexto |
| 8 | COER Piura | — | Ver §8 | Canal propio sin dato verificado |

---

## 1. Open-Meteo Flood API (GloFAS)

- **URL:** `https://flood-api.open-meteo.com/v1/flood`
- **Qué ofrece:** caudal diario simulado por GloFAS v4 en una celda de 0,05° (~5 km). Variables diarias: `river_discharge`, `river_discharge_mean`, `river_discharge_median`, `river_discharge_max`, `river_discharge_min`, `river_discharge_p25`, `river_discharge_p75`. Con `ensemble=true` devuelve además `river_discharge_member01` a `river_discharge_member50`. Unidad: m³/s. Modelos: `seamless_v4` (por defecto), `forecast_v4`, `consolidated_v4` y equivalentes v3. Fuente: código de la página de documentación, [options.ts](https://raw.githubusercontent.com/open-meteo/open-meteo-website/main/src/routes/en/docs/flood-api/options.ts) y [+page.svelte](https://raw.githubusercontent.com/open-meteo/open-meteo-website/main/src/routes/en/docs/flood-api/+page.svelte) (la página `open-meteo.com/en/docs/flood-api` no cargó desde el laptop: conexión reiniciada).
- **Horizonte:** pronóstico GloFAS v4 de 30 días, actualizado a diario; pronóstico estacional de 7 meses, actualizado mensualmente; reanálisis desde 1984. Por defecto devuelve 92 días; admite hasta 210 (mismo origen que arriba).
- **Resolución temporal:** solo diaria. La prueba con `hourly=river_discharge` devolvió HTTP 400 (`"error":true`). Los días van en UTC (`"timezone":"GMT"`).
- **Autenticación:** ninguna.
- **Formato:** JSON (también CSV y otros formatos de Open-Meteo, no probados).

### 1.1 Prueba

16:00 Lima (21:00:39 UTC):

```
curl -A "ObservatorioPiura/0.1" "https://flood-api.open-meteo.com/v1/flood?latitude=-5.1129,-5.1879,-5.27,-4.8801&longitude=-80.1730,-80.6250,-80.68,-81.0216&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min,river_discharge_p25,river_discharge_p75&past_days=7&forecast_days=30"
```

Respuesta HTTP 200, 10 777 bytes, una lista con un objeto por punto. Extracto:

```
{"latitude":-5.124996,"longitude":-80.174995,"elevation":86.0,"timezone":"GMT",
 "daily_units":{"time":"iso8601","river_discharge":"m³/s",...},
 "daily":{"time":["2026-11-21",...,"2026-12-27"],"river_discharge":[138.96,...]}}
```

Resultado para el 28-nov (valor diario del modelo) frente a SENAMHI a las 14:00 (`docs/fuentes-datos-rio-piura.md` §3):

| Punto pedido | Celda que devuelve la API | GloFAS 28-nov | SENAMHI 28-nov 14:00 | Comentario |
|---|---|---|---|---|
| Ñácara (−5,1129; −80,1730) | −5,125; −80,175 | 332,43 | 207 (pico 425 el 27-nov) | Mismo orden de magnitud |
| Eguiguren (−5,1879; −80,6250) | −5,175; −80,625 | **1,93** | 535 | Celda equivocada: no es el cauce en la red de GloFAS |
| Catacaos (−5,27; −80,68) | −5,275; −80,675 | **0,02** | sin estación | Celda equivocada |
| Simón Rodríguez (−4,8801; −81,0216) | −4,875; −81,025 | 2 069,14 | 1 901 | Mismo orden de magnitud |

### 1.2 Selección de la celda del río

La documentación advierte: "Due to the 5 km resolution the closest river might not be selected correctly. Varying coordiantes by 0.1° can help" ([fuente](https://raw.githubusercontent.com/open-meteo/open-meteo-website/main/src/routes/en/docs/flood-api/+page.svelte)). Para encontrar el cauce se consultó una malla de 5 × 4 celdas alrededor de la ciudad y de Catacaos (16:01 Lima, 21:01:03 UTC, una sola petición con 20 coordenadas, `past_days=1&forecast_days=1`). En la red de GloFAS el río Piura pasa por estas celdas (valores 27-nov / 28-nov, m³/s):

| Celda | 27-nov | 28-nov |
|---|---|---|
| −5,125; −80,675 | 344,94 | 440,57 |
| −5,175; −80,675 (usar para Eguiguren) | 346,54 | 448,78 |
| −5,225; −80,675 | 345,74 | 451,90 |
| −5,275; −80,725 (usar para Catacaos) | 344,94 | 451,90 |
| −5,325; −80,725 | 343,35 | 449,82 |

Las celdas vecinas devuelven entre 0 y 9 m³/s. Conclusión: el pipeline debe guardar en `stations.yml` las coordenadas de la celda del cauce, no las de la estación. Con la celda correcta, Eguiguren da 448,78 m³/s (16 % por debajo de los 535 observados a las 14:00). La comparación es gruesa: GloFAS da una media diaria y SENAMHI un valor horario.

### 1.3 Ensemble

16:01 Lima (21:01:15 UTC): `...?latitude=-5.175&longitude=-80.675&daily=river_discharge&ensemble=true&forecast_days=7` devolvió 51 series (`river_discharge` y 50 miembros). La documentación consultada no dice si `river_discharge` es el miembro de control; sin dato verificado.

Resumen de la salida para la celda de Eguiguren (m³/s). Es una salida de modelo sin calibrar; no se debe comparar directamente con los umbrales de SENAMHI (amarillo 900) porque el sesgo del modelo en este punto no se conoce:

| Día | `river_discharge` | Mínimo de 50 | Mediana de 50 | Máximo de 50 | Miembros > 900 |
|---|---|---|---|---|---|
| 28-nov | 448,78 | 437,53 | 450,86 | 548,54 | 0 |
| 30-nov | 571,80 | 521,40 | 558,76 | 694,02 | 0 |
| 02-dic | 728,46 | 461,38 | 722,61 | 1 087,93 | 8 |
| 04-dic | 711,85 | 413,00 | 807,17 | 1 437,80 | 15 |

En Simón Rodríguez el modelo da 2 836,92 m³/s para el 29-nov y un rango de 1 226 a 5 674 m³/s (mín.–máx. del ensemble) para el 2-dic.

### 1.4 Licencia y términos

- Datos de la API: CC BY 4.0. Hay que poner, junto a cada lugar donde se muestren, un enlace del tipo `<a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>` ([licencia](https://open-meteo.com/en/licence)). La misma página lista "Flood forecasts from Global Flood Awareness System GloFAS" con su licencia Copernicus propia.
- API gratuita solo para uso no comercial: menos de 10 000 llamadas por día, 5 000 por hora, 600 por minuto y 300 000 por mes. Entre los ejemplos de uso no comercial figuran "Private or non-profit websites or apps that do not have subscriptions or advertising" ([términos](https://open-meteo.com/en/terms)). El observatorio cumple mientras no tenga publicidad ni suscripciones.
- Los términos advierten que el límite se aplica por IP y que en plataformas como Vercel o Netlify puede aplicarse antes de lo esperado ([términos](https://open-meteo.com/en/terms)).
- Sin garantía: "Open-Meteo assumes no responsibility for any inaccuracies or omissions in the data" ([términos](https://open-meteo.com/en/terms)).

### 1.5 Recomendación

- **Fase 2:** archivar una vez al día las cuatro celdas (Ñácara, Eguiguren, Catacaos, Simón Rodríguez) con mediana, p25, p75, mínimo y máximo. Cuesta una llamada diaria. Sirve para medir el sesgo del modelo contra SENAMHI durante la temporada.
- **Fase 3:** publicar como "modelo global GloFAS (fuente externa, no oficial)", con el sesgo medido. Es la única fuente que da algo para Catacaos, donde no hay estación.

---

## 2. Open-Meteo Forecast API (lluvia pronosticada en la cuenca alta)

- **URL:** `https://api.open-meteo.com/v1/forecast`
- **Qué ofrece:** `precipitation` (mm por hora) y `precipitation_probability` (%) horarias; `precipitation_sum` diaria. Hasta 16 días de pronóstico (por defecto 7) según [options.ts](https://raw.githubusercontent.com/open-meteo/open-meteo-website/main/src/routes/en/docs/options.ts). El modelo por defecto (`best_match`) lo elige Open-Meteo; la respuesta no dice qué modelo usó.
- **Autenticación:** ninguna. Mismos términos y licencia que §1.4.

### 2.1 Coordenadas

Se usan las coordenadas de la estación automática de SENAMHI en cada localidad, tomadas del catálogo `https://servicios.senamhi.gob.pe/api/station/stations/actives` (consultado 16:39 Lima, 21:39:06 UTC; ver §5.2). Donde no hay estación se indica la fuente alternativa.

| Localidad | Estación SENAMHI (código, tipo) | Lat | Lon | Altitud (m) | Fuente |
|---|---|---|---|---|---|
| Morropón | MORROPON (472F7636, automática) | −5,19465 | −79,97107 | 128 | catálogo SENAMHI |
| Chulucanas | CHULUCANAS (472F6540, automática) | −5,10844 | −80,16954 | 89 | catálogo SENAMHI |
| Huarmaca | HUARMACA (472761E6, automática) | −5,56586 | −79,52544 | 2 171 | catálogo SENAMHI |
| Canchaque | CANCHAQUE (472F86B2, automática; distrito San Miguel de El Faique) | −5,40055 | −79,6052 | 1 270 | catálogo SENAMHI |
| Frías | no hay estación SENAMHI con ese nombre en el catálogo | −4,92958 | −79,94796 | 1 668 | GeoNames id 3696986, vía [Open-Meteo Geocoding](https://geocoding-api.open-meteo.com/v1/search?name=Frias&count=10&language=es&countryCode=PE) (16:39 Lima) |
| Ayabaca | AYABACA (104058, convencional, sin dato horario) | −4,63776 | −79,71077 | 2 648 | catálogo SENAMHI |
| Sapillica | SAPILLICA (472FF022, automática) | −4,79639 | −79,99972 | 1 406 | catálogo SENAMHI |
| Chalaco | CHALACO (472FB328, automática) | −5,03389 | −79,83 | 2 290 | catálogo SENAMHI |
| Santo Domingo | SANTO DOMINGO (105145, automática) | −5,03827 | −79,87049 | 1 490 | catálogo SENAMHI |

En Ayabaca la estación con lectura horaria más cercana del catálogo es HUALCUY (47E281B0, automática, distrito Ayabaca, −4,74701; −79,60729; 1 988 m).

### 2.2 Prueba

16:40 Lima (21:40:01 UTC), una sola petición con las nueve coordenadas:

```
curl -A "ObservatorioPiura/0.1" "https://api.open-meteo.com/v1/forecast?latitude=-5.19465,-5.10844,-5.56586,-5.40055,-4.92958,-4.63776,-4.79639,-5.03389,-5.03827&longitude=-79.97107,-80.16954,-79.52544,-79.6052,-79.94796,-79.71077,-79.99972,-79.83,-79.87049&hourly=precipitation,precipitation_probability&daily=precipitation_sum&timezone=America%2FLima&past_days=1&forecast_days=3"
```

HTTP 200, 28 254 bytes. Unidades: `precipitation` en mm, `precipitation_probability` en %. 96 horas por punto (27-nov 00:00 a 30-nov 23:00, hora de Lima). Ejemplo, Canchaque 28-nov: 16:00 → 5,1 mm (100 %); 17:00 → 8,1 mm (100 %); 18:00 → 3,6 mm (100 %).

Lluvia diaria del modelo y lluvia observada por SENAMHI para el 27-nov (mm):

| Localidad | Modelo 27-nov | SENAMHI 27-nov (`/api/meteorology/observations`) | Modelo 30-nov |
|---|---|---|---|
| Morropón | 25,4 | 0,0 | 61,0 |
| Chulucanas | 39,4 | 46,3 | 44,2 |
| Huarmaca | 1,6 | 0,5 | 31,0 |
| Canchaque | 5,8 | 13,3 | 26,0 |
| Frías | 50,5 | sin estación | 81,9 |
| Ayabaca | 19,4 | 1,4 | 14,9 |
| Sapillica | 35,0 | no figura ese día | 33,5 |
| Chalaco | 18,2 | 3,2 | 63,6 |
| Santo Domingo | 15,0 | 4,4 | 42,7 |

La comparación es solo indicativa: el día del modelo va de 00:00 a 23:59 en Lima y la ventana del dato diario de SENAMHI no está documentada en la respuesta (sin dato verificado). El 0,0 de Morropón corresponde a una estación con tipo `UNKNOWN` en esa respuesta; no se pudo verificar si es lluvia nula o dato faltante.

### 2.3 Recomendación

**Fase 2.** Una llamada por hora para los nueve puntos. Se muestra como "lluvia esperada según modelo (Open-Meteo)", al lado de la lluvia observada por SENAMHI (§5.2), nunca en su lugar.

---

## 3. Google Flood Forecasting API y Google Flood Hub

### 3.1 API

- **URL base:** `https://floodforecasting.googleapis.com/v1`
- **Métodos** ([referencia REST](https://developers.google.com/flood-forecasting/rest)): `POST /v1/gauges:searchGaugesByArea`, `GET /v1/gauges:batchGet`, `GET /v1/{name=gauges/*}`, `GET /v1/gauges:queryGaugeForecasts`, `GET /v1/gaugeModels:batchGet`, `GET /v1/{name=gaugeModels/*}`, `GET /v1/floodStatus:queryLatestFloodStatusByGaugeIds`, `POST /v1/floodStatus:searchLatestFloodStatusByArea`, `POST /v1/flashFloods:search`, `POST /v1/significantEvents:search`, `GET /v1/{name=serializedPolygons/*}`.
- **Acceso** ([developers.google.com/flood-forecasting](https://developers.google.com/flood-forecasting)): hay que inscribirse en una lista de espera ([formulario](https://docs.google.com/forms/d/e/1FAIpQLSfcKhe3CHsncM-_NQ66zLheEfXKnNbDPBtuIT7BSYCqYkmOaA/viewform)); tras la aprobación, habilitar la API en un proyecto de Google Cloud y usar una API key. La página dice que la API se ofrece "at no charge" y que "The data exposed by this API is under the CC BY 4.0 license".
- **Cobertura:** Perú figura en la lista de países ([ayuda de Flood Hub](https://support.google.com/flood-hub/answer/16508958)).
- **Prueba sin clave** (16:40 Lima, 21:40:19 UTC): `POST /v1/gauges:searchGaugesByArea` con `{"regionCode":"PE"}` → HTTP 403 `PERMISSION_DENIED`, "Permission denied on the service." El documento de descubrimiento (`/$discovery/rest?version=v1`) también da 403. Ningún endpoint respondió sin clave.

### 3.2 Flood Hub (web)

Revisión en el navegador, 16:43–16:47 Lima (21:43–21:47 UTC), en `https://sites.research.google/floods/l/-5.0/-80.3/9`:

- Pestaña "Flood data", con "Normal" activado: no se ve ningún gauge fluvial sobre el Piura ni el Chira.
- Capa de crecidas repentinas ("Flash floods, within 24h"): un polígono en categoría "Likely" cubre Sullana, Piura, Catacaos y Cura Mori.
- Pestaña "Coverage map", opción "Riverine (high confidence gauges)": no aparece cobertura sobre la zona a ese nivel de zoom.
- Opción "Riverine (low confidence gauges)": hay celdas de cobertura sobre las cuencas del Piura y del Chira (Sullana, Piura, Catacaos, Cura Mori, Tambogrande, Chulucanas, Morropón, Sechura, Paita y la frontera).
- Para ver los gauges de baja confianza ("Extended coverage") la web pide aceptar el aviso "This information may be less accurate, and intended for expert and research use only". No se aceptó; por tanto no se verificó qué gauges virtuales existen ni sus identificadores. Queda para Luis.

### 3.3 Datos abiertos de Google en Cloud Storage

El bucket público `flood-forecasting` responde sin clave (16:41 Lima): `https://storage.googleapis.com/storage/v1/b/flood-forecasting/o?delimiter=/` devuelve los prefijos `hydrologic_predictions/` e `inundation_history/`. En `hydrologic_predictions/` hay `model_id_8583a5c2_v0/` (reanálisis, reforecast, `return_periods.zarr`, archivo `LICENSE_CC-BY-4.0.txt` y una lista de 1 034 083 puntos de salida HydroBASINS marcada `UNOFFICIAL`) y `distributed_model_2026_11/` (con `return_periods.parquet` de 71 MB actualizado el 27-oct-2026). No se descargaron los arreglos: requieren `zarr`/`blosc`, que no están instalados.

### 3.4 Recomendación

- Pedir acceso a la API ahora; la demora de aprobación es sin dato verificado. Es la decisión pendiente de `CLAUDE.md` §12.
- Integrar en Fase 3 como "pronóstico (fuente externa)". Si solo hay gauges de baja confianza, mostrarlos con esa etiqueta.
- Enlazar desde el sitio la capa de crecidas repentinas de Flood Hub como referencia externa.

---

## 4. GloFAS en Copernicus EWDS

- **URL:** `https://ewds.climate.copernicus.eu/datasets/cems-glofas-forecast`
- **Qué ofrece:** ensemble de pronóstico de caudal, humedad del suelo, equivalente de agua de nieve y escorrentía. 0,05° en v4. Diario. Hasta 30 días. "Updated daily". GRIB2 y NetCDF-4. Licencia: "CEMS-FLOODS datasets licence" ([ficha](https://ewds.climate.copernicus.eu/datasets/cems-glofas-forecast?tab=overview)).
- **Autenticación** ([how-to-api](https://ewds.climate.copernicus.eu/how-to-api)): cuenta registrada, token personal en `$HOME/.cdsapirc` con `url: https://ewds.climate.copernicus.eu/api`, paquete `cdsapi>=0.7.7`, y aceptar a mano los términos de cada conjunto de datos ("One must agree to the Terms of Use of a dataset before downloading any data out of it").
- **Advertencia oficial:** la guía de EWDS dice que el servicio "should not be used for any time-critical operations!" y remite el uso en tiempo real al portal de soporte de ECMWF ([guía EWDS](https://confluence.ecmwf.int/spaces/CEMS/pages/242067419/EWDS)).
- **Umbrales por periodo de retorno (v4):** archivos `flood_threshold_glofas_v4_rl_{1.5, 2.0, 5.0, 10.0, 20.0, 50.0, 100.0, 200.0, 500.0}.nc`, más `mu` y `sigma`, calculados con Gumbel por L-momentos; válidos para pronósticos desde el 26-jul-2023 ([Auxiliary Data](https://confluence.ecmwf.int/x/dCvfFw), versión de la página de mar-2024; los enlaces de descarga no aparecieron en la lectura).
- **v5:** una página de ECMWF (marcada "placeholder", jul-2026) describe el reanálisis v5 (1980–2025, LISFLOOD v5.0.0, 1 486 embalses) y umbrales de 1,5 a 20 años ([página](https://confluence.ecmwf.int/x/6DglKQ)). Fecha de entrada en operación de v5: sin dato verificado.
- **Puntos de reporte en el Piura y el Chira:** sin dato verificado. Se ven en el visor de GloFAS ([global-flood.emergency.copernicus.eu](https://global-flood.emergency.copernicus.eu/)), capa "Reporting Points"; no se encontró una lista descargable. ECMWF documenta cómo pedir puntos nuevos ([Request GloFAS web reporting points](https://confluence.ecmwf.int/spaces/CEMS/pages/264536095/Request+GloFAS+web+reporting+points)).
- **Prueba:** no se descargó nada (requiere crear cuenta, que corresponde a Luis).
- **Recomendación:** Fase 3. Para el caudal basta Open-Meteo (§1). De EWDS interesan los umbrales de 2, 5, 10 y 20 años en las celdas del cauce identificadas en §1.2, para expresar el pronóstico del modelo en sus propios términos y no contra los umbrales de SENAMHI.

---

## 5. SENAMHI

### 5.1 API de interoperabilidad oficial (nueva, oct-2026)

SENAMHI publicó una plataforma de interoperabilidad con manual de usuario "Versión 1.0 · Octubre de 2026" ([manual](https://observatorio.senamhi.gob.pe/investigadores/interoperabilidad/guia)). El catálogo de endpoints es público:

```
curl -A "ObservatorioPiura/0.1" "https://servicios.senamhi.gob.pe/api/management/catalog"
```

(16:31 Lima, 21:31:43 UTC; HTTP 200, 56 942 bytes.) Datos del catálogo:

- Base: `https://interoperabilidad.senamhi.gob.pe/api`. OpenAPI "API de interoperabilidad del SENAMHI", versión 1.2.0.
- Autenticación: cabecera `apikey`. "La clave te la entrega el SENAMHI al aprobar tu cuenta. Además de la clave, se comprueba que la llamada salga de una de las IP de origen que registraste."
- Errores del gateway: 401 (falta clave), 403 ("la IP de origen no está registrada en tu cuenta, o tu cuenta no tiene acceso a ese grupo de endpoints"), 429 (límite diario o por minuto: "una por segundo, con ráfagas de hasta 60").
- Fechas en ISO 8601 sin zona, en hora del Perú (UTC−5).
- 23 endpoints en tres grupos: estaciones (9), riesgos (11), territorio (3). Entre ellos: `/stations/actives`, `/stations/reporting`, `/stations/{stationId}/current-weather`, `/stations/{stationId}/time-series` ("las últimas 48 lecturas horarias de una automática"), `/stations/{stationId}/readings?period=AAAAMM`, `/variables/{variableId}/stations` (última medición válida; ventana de 10 horas fijada por SENAMHI), `/weather-warnings/active`, `/short-term-warnings/active` (avisos de lluvia a corto plazo por distrito), `/locations/districts`.
- El grupo "Hidrología" figura en el catálogo pero sin endpoints a la fecha. La API de caudales que usa el proyecto (`/api/hydrology`) no forma parte de esta API documentada.

Implicancia: el registro de IP de origen no es compatible con los runners de GitHub Actions, cuya IP cambia. Para usar esta API hace falta un servidor con IP fija (VPS) o un runner propio.

Recomendación: pedir la cuenta ya (la solicitud la hace Luis desde `observatorio.senamhi.gob.pe/investigadores/interoperabilidad`). Es el canal oficial y da lecturas horarias y avisos de lluvia a corto plazo por distrito. Integrar en Fase 2.

### 5.2 Endpoints abiertos que usa la web del Observatorio (sin clave, no documentados)

Se identificaron leyendo el código JavaScript público de `observatorio.senamhi.gob.pe` (archivos `chunk-HMDEXVAB.js`, `chunk-HF7D7HWI.js`, `chunk-ZHCSRN6U.js`; base `apiUrl:"https://servicios.senamhi.gob.pe/api"`). Tienen las mismas advertencias que la API de hidrología: sin SLA, pueden cambiar sin aviso.

Rutas pedidas en el encargo (16:33 Lima, 21:33:52 UTC):

| Ruta | HTTP | Respuesta |
|---|---|---|
| `/api/meteorology` | 404 | `{"status":false,"message":"La ruta solicitada no existe",...}` |
| `/api/weather` | 500 | `{"status":false,"message":"Ha ocurrido un error inesperado al atender la petición",...}` |

Rutas que sí funcionan:

| Endpoint | Qué devuelve | Prueba |
|---|---|---|
| `GET /api/station/variables/LLUVIA/stations` | Última lectura horaria válida de lluvia (mm/h) de cada estación automática del país | 16:38 Lima: HTTP 200, 276 estaciones. Ej.: `{"stationId":"472F86B2","lastValidAt":"2026-11-28T15:00:00","value":0.5}` (Canchaque) |
| `GET /api/station/stations/{id}/time-series` | Últimas 48 lecturas horarias de una automática: `N_AIRTEMP`, `N_LLUVIA` (mm/h), `N_HUMEDAD`, `N_DIRVIENTO`, `N_VELVIENTO` | 16:38 Lima, Canchaque: 48 filas, de `26/11/2026 16:00` a `28/11/2026 15:00` |
| `GET /api/station/stations/actives` | Catálogo de 985 estaciones con tipo, categoría, ubigeo, coordenadas y altitud (635 KB) | 16:39 Lima: 66 estaciones en Piura (`departmentId` 20) |
| `GET /api/meteorology/observations?variable=PREC&date=YYYY-MM-DD&department=PIURA` | Lluvia diaria por estación con calificación de extremos y ranking | 16:37 Lima, fecha 27-nov: 39 estaciones. Máximo: SAN MIGUEL (105063, Catacaos) 62,3 mm, "Día extremadamente lluvioso" (P99) |
| `GET /api/meteorology/observations/dates?variable=PREC` | Fechas disponibles | Últimos 15 días; la más reciente, 2026-11-27 |
| `GET /api/meteorology/stations/{id}/daily-series?date=YYYY-MM-DD` | 14 días de TMAX, TMIN y PREC | Canchaque, 27-nov: HTTP 200 |

Notas: `department` va con el nombre en mayúsculas (`PIURA`); con el código `20` devuelve cero estaciones. Las fechas de lectura horaria vienen como `DD/MM/AAAA` y `HH:MM` en hora local.

Estaciones automáticas con lluvia horaria en la cuenca alta y media (presentes en `LLUVIA/stations` a las 16:38 Lima): Ñácara 47E0415A, Chulucanas 472F6540, Morropón 472F7636, Canchaque 472F86B2, Chalaco 472FB328, Santo Domingo 105145, Sapillica 472FF022, Huarmaca 472761E6, Hualcuy 47E281B0, Paimas 472FC5B8, Corral del Medio 47E037CA, Hacienda Barrios 47E074C0, Salitral 47E067B6, Tambo Grande 47E0522C, Bocatoma Chipillico 47E0E1A2, Partidor 104113, Lancones 472FD6CE, La Ardilla 47E09732, El Ciruelo 47E9177A, Puente Macará 47E0C74E. Alto de Poclus (104114, automática, Ayabaca, 3 080 m) está en el catálogo pero no tenía lectura en esa consulta.

Recomendación: **Fase 2.** Una llamada por hora a `LLUVIA/stations` (una sola petición nacional; se filtra localmente) y, solo para las estaciones con lluvia, `time-series`. Cuando llegue la cuenta de interoperabilidad (§5.1), migrar a la API oficial.

### 5.3 Avisos meteorológicos por ubicación

16:47 Lima (21:47:34 UTC):

```
curl -A "ObservatorioPiura/0.1" "https://servicios.senamhi.gob.pe/api/risks/weather-warnings/by-location?latitude=-5.26&longitude=-80.68"
```

HTTP 200, 32 928 bytes. Estructura:

```
{status, message, trace,
 data: {
   legends: [ {code, name, colorBackground, colorText, danger, advice} ],
   weatherWarnings: [ {
     id, number, numberTitle, title, description,
     startDate, endDate,            // texto en español: "viernes, 27 de noviembre de 2026 a las 00:00 horas"
     publicationDate,               // "25/11/2026 15:02 horas"
     level: {code, name, colorBackground, colorText},
     maps: [ {id, title, description, date, startHour, endHour, mapNumber, level,
              wmsUrl, wmsLayer, wmsParameters: {viewparams, cql_filter, ...},
              departments: [ {id, name, boundingBox, provinces: [ {id, name, boundingBox} ]} ] } ]
   } ]
 }}
```

- `legends` trae tres niveles: 4 "Extrema" (#ff0000), 3 "Fuerte" (#ffa500), 2 "Moderada" (#ffff00), con el texto oficial de peligro y consejo (se cita en `docs/acciones-contactos.md`).
- Avisos vigentes para el punto de Catacaos en esa consulta: Aviso N° 485 "INCREMENTO DE TEMPERATURA NOCTURNA EN LA COSTA Y SIERRA" (25 al 28-nov) y Aviso N° 486 "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA" (27 al 29-nov), ambos con `level.code` 4. El mapa del 28-nov del aviso 486 dice: "se prevén acumulados de lluvia entre 5 y 100 mm/día en la costa norte".
- El `level` es el máximo del aviso o del mapa, no el de Piura. La lista `departments` incluye PIURA y sus ocho provincias, pero sin nivel por provincia. El nivel que corresponde a cada zona está en la capa WMS (`g_aviso:view_aviso` con `viewparams`), no verificada.
- Las fechas vienen en texto; hay que parsearlas con cuidado o usar `/weather-warnings/active` de la API de interoperabilidad, que da ISO 8601.

Recomendación: **Fase 1.** Mostrar título, número, vigencia y texto oficial, con enlace a SENAMHI. No mostrar el color como si fuera el nivel de Piura.

### 5.4 WFS PHISIS: `aviso_hidro_pub` y `reservorios`

Base: `https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows`. Prueba 16:47 Lima (21:47:52 UTC): `DescribeFeatureType` (HTTP 200) y `GetFeature` de ambas capas en JSON (HTTP 200).

`g_dbphisis:aviso_hidro_pub` — campos: `cod_zonal`, `nom_zonal`, `nom_estacion`, `longitud`, `latitud`, `fecha_hora` (date-time), `nivel` (int), `color_text`, `color_hexa`, `id_aviso`, `num_aviso`, `titulo`, `peligro_nivel`, `recomendacion_nivel`, `url_centros_pob`, `nom_departamento`, `nom_provincia`, `nom_distrito`, `cod_cuenca`, `nom_cuenca`, `nom_und_hidro`, `geom` (Point).

Siete avisos vigentes en el país; uno en la DZ01:

```
{"cod_zonal":"01","nom_estacion":"PTE. SIMÓN RODRÍGUEZ","fecha_hora":"2026-11-28T19:00:00Z","nivel":3,
 "color_text":"ROJO","num_aviso":1754,"titulo":"SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO CHIRA - ESTACIÓN PTE. SIMÓN RODRÍGUEZ",
 "peligro_nivel":"Probable desborde del río. Posible inundación en zonas pobladas y agrícolas más bajas, erosión de márgenes y afectación en infraestructura dentro del ámbito directo o cercano al río.",
 "recomendacion_nivel":"Se recomienda a la población tomar las precauciones correspondientes y evitar realizar actividades cercanas al río.",
 "url_centros_pob":"http://phisis.senamhi.gob.pe:8765/ms-configprod/msconfigprod/cenpoblado/asignado/47E0B1DE",
 "nom_distrito":"AMOTAPE","nom_cuenca":"Cuenca Chira"}
```

Notas:
- `nivel` usa 1 = amarillo, 2 = naranja, 3 = rojo (según `color_text` en los siete registros).
- `fecha_hora` trae sufijo `Z`. 19:00 UTC equivale a las 14:00 de Lima, coherente con la lectura de las 14:00 de `fuentes-datos-rio-piura.md`; conviene confirmarlo con más lecturas antes de asumir que siempre es UTC.
- `url_centros_pob` apunta a `phisis.senamhi.gob.pe:8765`, que no resuelve desde internet (16:48 Lima: `Could not resolve host`). La lista de centros poblados asociados a cada aviso no es accesible.
- `peligro_nivel` y `recomendacion_nivel` cambian según el tipo de aviso (en la Amazonía hay avisos por descenso del nivel). Hay que mostrar el texto que venga, no uno fijo por color.

`g_dbphisis:reservorios` — campos: `nom_reservorio`, `longitud`, `latitud`, `nom_sector`, `nom_departamento`, `nom_provincia`, `nom_distrito`, `cod_cuenca`, `nom_cuenca`, `nom_und_hidro`, `fecha` (date), `porcentaje`, `geom`. 24 reservorios. En el Chira: POECHOS 30,82 % y SAN LORENZO 68,81 %, ambos con `fecha` 2026-11-27. La capa no trae volumen, cota ni descargas (ver §6).

Recomendación: `aviso_hidro_pub` en **Fase 1** (filtrar `cod_zonal='01'`); `reservorios` en **Fase 2**.

---

## 6. PECHP (Proyecto Especial Chira Piura)

- **Ruta oficial:** la página de gob.pe "Consultar informe hidrometeorológico diario del sistema de ríos Chira Piura" ([gob.pe/23713](https://www.gob.pe/23713-consultar-informe-hidrometeorologico-diario-del-sistema-de-rios-chira-piura), último cambio 20-set-2022) enlaza a `http://servicios.regionpiura.gob.pe/datosh`, que redirige a `https://servicios.regionpiura.gob.pe/datosh` (servicio del Gobierno Regional Piura). La página dice que se pueden "descargar los informes anteriores en formatos PDF, Excel y CSV".
- **Endpoints** (leídos del JavaScript de la página):
  - Lista de informes de un mes: `GET https://servicios.regionpiura.gob.pe/datosh/data/{AAAA}/{MM}` → JSON `[{"fkey":"2026-11-27","fecha":"27/11/26"}, ...]`
  - Informe de un día: `GET https://servicios.regionpiura.gob.pe/datosh/{pdf|xls|csv}/{AAAA-MM-DD}`
  - Infografía: `https://servicios.regionpiura.gob.pe/datosh/mapa`
- **Autenticación:** ninguna. El archivo histórico permite elegir años desde 2015.
- **Prueba:** 16:51 Lima (21:51:51 UTC), `/datosh/data/2026/11` → HTTP 200, último informe disponible: 27-nov. El del 28-nov no estaba publicado a las 16:51. 16:51 Lima (21:51:59 UTC), `/datosh/csv/2026-11-27` → HTTP 200, `text/csv; charset=utf-8`, UTF-8 con BOM, 2 869 bytes, archivo `datos_hidrometeorologicos_2026-11-27.csv`.
- **Hora de publicación:** sin dato verificado. Las columnas indican lectura de las 07:00 (`CAUDAL07H`).
- **Columnas:** `FECHA, CUENCA, ESTACION, UNIDAD_MEDIDA, TIPO_ESTACION, DEPARTAMENTO, PROVINCIA, DISTRITO, UBIGEO, CAUDAL07H, PROMEDIO24H, MAXIMO24H, PRECIP24H`.

Valores del CSV del 27-nov (selección; m³/s salvo indicación):

| Cuenca / grupo | Estación | 07 h | Promedio 24 h | Máximo 24 h | Precip. 24 h (mm) |
|---|---|---|---|---|---|
| PRESA EJIDOS | PTE. SÁNCHEZ CERRO | 499,00 | 404,17 | 636,00 | 166,50 |
| RÍO PIURA | PTE. ÑACARA | 502,00 | 171,72 | 502,00 | 19,10 |
| RÍO PIURA | TAMBOGRANDE | 408,60 | 360,50 | 408,60 | 54,20 |
| RÍO PIURA | EL PAPAYO | vacío | vacío | vacío | vacío |
| RESERVORIO POECHOS | COTA REPRESA (msnm) | 97,82 | — | 97,82 | — |
| RESERVORIO POECHOS | VOLUMEN (mmc) | 131,40 | — | 131,40 | — |
| RESERVORIO POECHOS | ENTRADA | vacío | 764,36 | vacío | 46,00 |
| SALIDA DE RESERVORIO | RÍO CHIRA - ALIVIADERO | 1 000,00 | 379,17 | 1 000,00 | — |
| SALIDA DE RESERVORIO | RÍO CHIRA - TÚNEL | 45,00 | 45,00 | 45,00 | — |
| SALIDA DE RESERVORIO | TOTAL RIO CHIRA | 1 045,00 | 424,17 | 1 045,00 | — |
| RÍO CHIRA | ARDILLA | 2 788,60 | 708,60 | 2 788,60 | 116,50 |
| RÍO CHIRA | EL CIRUELO | 178,00 | 95,70 | 367,00 | 78,00 |
| RÍO MACARA | PUENTE INTERNACIONAL | 71,00 | 42,70 | 71,00 | 34,00 |
| RÍO QUIROZ | PARAJE GRANDE | 97,30 | 95,70 | 99,80 | 32,50 |
| PRESA SULLANA | RÍO CHIRA(SULLANA) | 650,00 | 455,42 | 650,00 | — |

El CSV no trae porcentaje de llenado de Poechos; el 30,82 % viene de la capa WFS de SENAMHI (§5.4). Sánchez Cerro es la única fuente de caudal en la ciudad distinta de Eguiguren.

Recomendación: **Fase 2.** Una consulta diaria al CSV (por ejemplo a las 10:00 y otra a las 16:00 si no apareció), archivo en `data/history/`. Mostrar Sánchez Cerro y Poechos con la fecha del informe, marcados "dato diario".

---

## 7. Otras fuentes

### 7.1 ANA SNIRH

16:54 Lima (21:54:54 UTC): `http://snirh.ana.gob.pe/visors2/` redirige a `https://snirh.ana.gob.pe/visors2/` y devuelve HTTP 404 ("404 - File or directory not found", IIS). `https://snirh.ana.gob.pe/` devuelve una página IIS por defecto. No se encontró otra ruta de datos. Recomendación: descartar por ahora; revisar en Fase 3 si ANA publica un visor nuevo (fajas marginales y mapas de peligro siguen pendientes).

### 7.2 INAMHI (Ecuador)

- **Advertencia:** la portada `https://www.inamhi.gob.ec/` (16:52 Lima) contiene decenas de enlaces a dominios ajenos (apuestas y otros). Parece un sitio comprometido. No seguir esos enlaces. Usar `https://servicios.inamhi.gob.ec/`.
- **Visor hidrometeorológico:** `https://inamhi.gob.ec/info/` ("Mapa de estaciones meteorológicas e hidrológicas con datos en tiempo real", según [servicios.inamhi.gob.ec/aplicaciones-web](https://servicios.inamhi.gob.ec/aplicaciones-web/)). Base de su API: `https://inamhi.gob.ec/api_visor`.
- **Abierto:** `GET https://inamhi.gob.ec/api_visor/station_information/estaciones/visores/?id_aplicacion=vs_1h_inh` (16:53 Lima, HTTP 200, 770 KB, 1 898 estaciones con código, coordenadas, captor y estado de transmisión). `GET .../station_information/estaciones/parametros/?id_estacion={id}&id_aplicacion=vs_1h_inh` (16:54 Lima, HTTP 200).
- **Cerrado:** `POST .../station_data_automaticas/get_data_hour/` (16:54 Lima, 21:54:45 UTC) → HTTP 403 `{"error":"origin_not_allowed","message":"Este endpoint solo acepta peticiones desde el visor de INAMHI."}`. No se intentó eludir la restricción.
- **Estaciones que transmiten en la zona fronteriza** (ventana lat −4,75 a −3,6; lon −80,6 a −79,0; la pertenencia a la cuenca Catamayo-Chira está por confirmar con un límite de cuenca):

| Código | Nombre | Tipo | Lat; Lon |
|---|---|---|---|
| H0620 | CATAMAYO EN PTE.SANTA ROSA | hidrológica, automática; solo nivel del agua (m) | −4,160667; −79,862111 |
| M1259 | MACARA - 1 | meteorológica, automática | −4,36968; −79,94498 |
| M0146 | CARIAMANGA | meteorológica, automática | −4,333389; −79,554333 |
| M0150 | AMALUZA 1 | meteorológica, automática | −4,584722; −79,430556 |
| M1242 | EL ALMENDRAL - GRANJA ALMENDRAL | meteorológica, automática | −4,044; −79,79508 |

  H0626 "MACARA EN PTE.INTERNACIONAL" figura como manual y "NO TRANSMITIENDO". Para H0620 el último dato se reporta como `2026-11-28T20:00:00-05:00`, hora posterior a la de la consulta; la zona horaria de ese campo no es fiable.
- **Recomendación:** pedir acceso a INAMHI (Coordinación Jubones Puyango Loja, 02 397 1100 ext. 81301, según [servicios.inamhi.gob.ec/aplicaciones-web](https://servicios.inamhi.gob.ec/aplicaciones-web/)) en Fase 4. Mientras tanto, la frontera se sigue con Pte. Int. Macará y El Ciruelo de SENAMHI y del CSV del PECHP.

### 7.3 CENEPRED SIGRID

- Documento: "Estudio de escenario de riesgo por lluvias para el verano 2027 (Basado en el Informe Técnico N° 09-2026/SENAMHI-DMA-SPC)", CENEPRED, agosto 2026, 24 páginas ([SIGRID, doc. 22390](https://sigrid.cenepred.gob.pe/sigridv3/documento/22390/descargar), leído el 28-nov ~16:56 Lima).
- Lo que dice de Piura (texto corrido del documento; las tablas no se extrajeron bien del PDF y no se citan): "Los departamentos con mayor población expuesta a riesgo muy alto por inundación son Piura (368 199 personas)…"; en riesgo alto, Piura figura con 745 419 personas; Piura concentra 102 puntos críticos por inundación en niveles alto y muy alto.
- No trae rutas de evacuación, zonas seguras ni albergues. Las cifras son departamentales.
- Recomendación: **Fase 3** (capa 2). Pendiente: obtener del SIGRID las capas o tablas por distrito y centro poblado del Bajo Piura y del Bajo Chira.

### 7.4 INDECI: COEN y SINPAD

- Página de servicio en gob.pe ([10081](https://www.gob.pe/institucion/indeci/pages/10081-acceder-a-informacion-y-reportes-de-emergencias-en-tiempo-real)) → `https://portal.indeci.gob.pe/emergencias/`.
- **RSS:** `https://portal.indeci.gob.pe/emergencias/feed/` (17:02 Lima, 22:02:10 UTC): HTTP 200, `application/rss+xml`, 14 entradas, la más reciente "REPORTE COMPLEMENTARIO N.º 16626 – 28/11/2026 / COEN – INDECI / 16:20 HORAS". Tipos: reportes preliminares, complementarios, informes de emergencia, reportes de peligro inminente, boletines de aviso meteorológico. Ninguna entrada de Piura en esa ventana. La búsqueda por feed (`/feed/?s=piura`) no devuelve RSS.
- **SINPAD:** no se probó una ruta de datos; en el portal solo apareció `sinpad.indeci.gob.pe/LibroReclamaciones`. Sin dato verificado.
- Recomendación: **Fase 2.** Leer el RSS cada hora y retener las entradas cuyo título contenga PIURA, SULLANA, PAITA, SECHURA, MORROPÓN, AYABACA o HUANCABAMBA. Mostrar título y enlace.

### 7.5 GPM IMERG (NASA)

- Directorio de IMERG Early semihorario: `https://gpm1.gesdisc.eosdis.nasa.gov/data/GPM_L3/GPM_3IMERGHHE.07/` (listado abierto).
- 17:04 Lima (22:04 UTC): el archivo más reciente del día 332 (28-nov) era `3B-HHR-E.MS.MRG.3IMERG.20261128-S163000-E165959.0990.V07C.HDF5` (16:30–16:59 UTC), unas 5 h de retraso.
- Descarga: `GET` del archivo → HTTP 302 a `urs.earthdata.nasa.gov/oauth/authorize`. Requiere cuenta gratuita de NASA Earthdata (la crea Luis).
- Recomendación: **Fase 3**, agregado por subcuenca.

### 7.6 CHIRPS

- La ruta clásica `https://data.chc.ucsb.edu/products/CHIRPS-2.0/` devuelve 404 (17:02 Lima). Los productos están ahora en `https://data.chc.ucsb.edu/products/CHIRPS/v2.0/` y `.../CHIRPS/v3.0/`.
- CHIRPS v3 preliminar diario: `https://data.chc.ucsb.edu/products/CHIRPS/v3.0/daily/prelim/sat/2026/`. Último archivo a las 17:04 Lima: `chirps-v3.0.prelim.2026.11.25.tif` (unos 3 días de retraso). GeoTIFF global, 0,05°, sin clave.
- El readme oficial advierte que el diario no es un producto independiente: "Daily CHIRPS values are derived from the pentadal product. There is no separate daily station-blending step" ([readme](https://data.chc.ucsb.edu/products/CHIRPS/v3.0/daily/readme.txt)).
- Recomendación: **Fase 3**, solo para contexto y comparación histórica; no sirve como alerta.

---

## 8. COER Piura y Gobierno Regional Piura: canales

- Gobierno Regional Piura, según su página de contacto en gob.pe ([contacto](https://www.gob.pe/institucion/regionpiura/contacto-y-numeros-de-emergencias), 17:00 Lima): local principal Av. San Ramón 525, Urb. San Eduardo, Piura; central telefónica 073284600; Facebook `facebook.com/GobiernoRegionalPiura`; X `twitter.com/GobiernoPiura`; Instagram `instagram.com/gobiernoregionalpiuraoficial/`; TikTok `@gobiernoregionalpiura`; YouTube `@GorePiura2023`.
- La página de contacto del GORE no menciona el COER. Canal propio del COER (teléfono, web, redes): sin dato verificado en esta revisión; ver `docs/acciones-contactos.md`.
- `coer.regionpiura.gob.pe` y `www.regionpiura.gob.pe` no resuelven en DNS (17:00 Lima).

---

## 9. Recomendación por fase

**Fase 1 (ya):**
- Avisos meteorológicos por punto (`/api/risks/weather-warnings/by-location`) para Piura ciudad, Catacaos, Sullana y Chulucanas, con texto oficial.
- Avisos hidrológicos (`aviso_hidro_pub`, `cod_zonal='01'`).
- Acciones de Luis: pedir cuenta de interoperabilidad SENAMHI y entrar en la lista de espera de Google Flood Forecasting.

**Fase 2:**
- Lluvia horaria observada SENAMHI (`/api/station/variables/LLUVIA/stations` y `time-series`).
- Lluvia pronosticada Open-Meteo para las nueve localidades.
- CSV diario del PECHP (Sánchez Cerro, Poechos, Ardilla, Macará).
- `reservorios` del WFS.
- RSS del COEN filtrado por Piura.
- Archivo diario de GloFAS vía Open-Meteo en las cuatro celdas, sin publicar.
- Si llega la cuenta SENAMHI: migrar a la API oficial; requiere IP fija.

**Fase 3:**
- GloFAS publicado con su sesgo medido y umbrales propios (EWDS).
- Google Flood Forecasting si hay acceso.
- IMERG (Earthdata) y CHIRPS por subcuenca.
- Escenarios CENEPRED por distrito.

**Descartar por ahora:** ANA SNIRH (404). INAMHI queda sujeto a un acuerdo de acceso.

---

## 10. Pendientes

1. Confirmar con más lecturas si `fecha_hora` de `aviso_hidro_pub` está realmente en UTC.
2. Obtener el nivel de aviso meteorológico por provincia (capa WMS `g_aviso:view_aviso`).
3. Ver en Flood Hub (aceptando el aviso de uso experto) qué gauges virtuales hay sobre el Piura y el Chira y anotar sus identificadores.
4. Ver en el visor de GloFAS si hay puntos de reporte en el Piura y el Chira.
5. Hora de publicación del CSV del PECHP: registrar durante una semana a qué hora aparece.
6. Ventana horaria del dato diario de lluvia de SENAMHI (`/api/meteorology/observations`).
7. Endpoint abierto de avisos de lluvia a corto plazo de SENAMHI (la web lo usa; no se identificó).
8. SINPAD: ruta de datos.
9. Pertenencia a la cuenca Catamayo-Chira de las estaciones de INAMHI de §7.2.
10. Canal propio del COER Piura.
