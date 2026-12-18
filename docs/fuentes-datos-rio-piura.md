# Fuentes de datos para el observatorio del río Piura (verificadas 28-nov-2026, 14:45)

## 1. API del Observatorio SENAMHI (la fuente principal)
Base: `https://servicios.senamhi.gob.pe/api/hydrology`. Sin autenticación, JSON, respuesta `{status, message, data}`. No documentada públicamente (descubierta inspeccionando `observatorio.senamhi.gob.pe/investigadores/agua/monitoreo-hidrologico`); puede cambiar sin aviso.

- `GET /zones` — direcciones zonales. Piura-Tumbes = `01`.
- `GET /stations?product=MONITORING` — 139 estaciones: `code, name, zoneCode, latitude, longitude, lastDate, alertLevel (NORMAL/AMARILLO/NARANJA/ROJO), alertColor, variableOption (FLOW|LEVEL)`.
- `GET /stations/{code}` — ficha (río, sector, coordenadas).
- `GET /stations/{code}/hydrogram?type=HOURLY&variable=FLOW&date=YYYY-MM-DDTHH:00` — serie horaria (~80 h hacia atrás desde `date`) + `thresholds {red, orange, yellow}` + `unit`. También `type=DAILY`.
- `GET /reports/daily?date=YYYY-MM-DD&time=HH:00` — reporte diario de todas las estaciones.
- `GET /risks/weather-warnings/by-location?latitude=&longitude=` (base `/api`) — avisos meteorológicos vigentes para un punto (p. ej., Catacaos −5.26, −80.68).

Ojo: el hidrograma solo devuelve ~3 días. Hay que archivar desde el día uno para tener serie larga.

## 2. Estaciones relevantes y umbrales oficiales (m³/s)

El sitio lee los umbrales de `data/latest.json`, que los toma de la API de SENAMHI en cada corrida; la copia de `pipeline/config/stations.yml` es solo respaldo. SENAMHI los cambia sin aviso: el 18-dic-2026 la API daba los de esta tabla para Ñácara, Tambogrande y Eguiguren (antes, 647/830/1100, 760/1100/1600 y 900/1290/1900).

| Estación | Código | Río | Amarillo | Naranja | Rojo | Nota |
|---|---|---|---|---|---|---|
| Puente Ñácara (Chulucanas) | 47E0415A | Piura | 500 | 800 | 1100 | aguas arriba de la ciudad; tiempo de tránsito en `docs/tiempos-transito.md` (la cifra de 8-12 h no tiene fuente oficial, ver §7) |
| Tambogrande | 47E0522C | Piura | 500 | 700 | 1200 | tuvo S/D en feb–abr 2026 |
| Puente Eguiguren (ciudad de Piura) | 210503 | Piura | 900 | 1300 | 1900 | mismos umbrales que Sánchez Cerro (PECHP) |
| Salitral | 47E067B6 | Piura | – | – | – | sin umbrales |
| Hacienda Barrios | 47E074C0 | Bigote | | | | afluente |
| San Pedro | 47E08444 | Charanal | | | | afluente |
| Pte. Simón Rodríguez (Amotape) | 47E0B1DE | Chira | 600 | 1000 | 1300 | Bajo Chira |
| La Ardilla (Lancones) | 47E09732 | Chira | | | | |
| Alamor | 47E0D438 | Chira | | | | |
| El Ciruelo (Suyo) | 47E9177A | Chira | | | 1000 | |
| Pte. Int. Macará | 47E0C74E | Macará | | | | |
| Lagartera | 47E0F2D4 | Chipillico | | | | |
| El Tigre / Cabo Inga | 4724A3F6 / 47E01126 | Tumbes | 600 | 800 | 1000 | |

No hay estación aguas abajo de la ciudad de Piura. El Bajo Piura (Catacaos, Cura Mori, El Tallán, Pedregal Grande) no tiene medición propia: el último dato es Eguiguren.

## 3. Lectura del 28-nov-2026 a las 14:00
- Puente Ñácara: 207 m³/s, bajando (pico 425 el 27-nov 05:00). Normal.
- Tambogrande: 356 m³/s (pico 626 el 27-nov 17:00). Normal.
- Puente Eguiguren: 535 m³/s, estable (pico 539 a las 11:00). Normal; 59 % del umbral amarillo.
- Pte. Simón Rodríguez (Chira): 1 901 m³/s, por encima del umbral ROJO (1 300). Aviso SENAMHI 1754: probable desborde.
- Poechos: 30.8 % (27-nov).
La inundación urbana de Piura del 26–28 nov fue por lluvia (117–163 mm) sin drenaje pluvial, no por el río.

## 4. GeoServer PHISIS (WFS, JSON, sin auth)
`https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json&typeName=...`
- `g_dbphisis:estaciones_monitoreo` — estado por estación (`nivel` 0–3, `fecha_hora`). Filtro: `&cql_filter=cod_zonal='01'`.
- `g_dbphisis:aviso_hidro_pub` — avisos hidrológicos vigentes con texto de peligro y recomendación.
- `g_dbphisis:reservorios` — % de llenado (Poechos, San Lorenzo…).
- `g_dbphisis:pronostico` — qué estaciones tienen pronóstico y fecha (Ñácara: 27-nov).
- Aviso de activación de quebradas (D59, agregado el 15-dic-2026): otro espacio de trabajo del mismo servidor, `https://idesep.senamhi.gob.pe/geoserver/g_acti_quebrada/ows`, capa `g_acti_quebrada:view_av_activ_qdra`, filtro `cql_filter=nombdep='PIURA'`. Una zona por polígono (de 1 a 2 km) con `nivel` («Nivel 2» a «Nivel 4»), `fecha`, `descripcion`, `recomendacion`, `nombprov` y `nombdist`; no trae el nombre de la quebrada. El aviso rige 24 horas desde las 13:00. Respondió en menos de 1 s el 15-dic (7 zonas); el 13-dic trajo 249. Colores: nivel 2 amarillo, 3 naranja, 4 rojo (INDECI/COEN, boletín 074-2023). En los avisos del 26-nov, 10, 13 y 15-dic no hubo zonas en la ciudad ni el Bajo Piura: el aviso es para huaicos en quebradas con pendiente. Detalle, método (SILVIA) y fuentes en `docs/quebradas.md`.
- Mapas de los avisos meteorológicos (D61, agregado el 15-dic-2026): espacio de trabajo `g_aviso`, `https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows`, capa `g_aviso:view_aviso`. Cada aviso tiene un mapa por día y cada mapa, un polígono (MultiPolygon) por nivel. El mapa se elige con `viewparams=qry:{aviso}_{mapa}_{año}` (mapa 1 = primer día del aviso), el mismo parámetro que trae la API de avisos en `maps[].wmsParameters.viewparams` y que usa el enlace «Descargar Shapefile» de la web de SENAMHI. Campos (`DescribeFeatureType`, 15-dic-2026): `gid`, `nro_aviso`, `nro_mapa`, `nivel` («Nivel 1» a «Nivel 4»), `fecha_emi` (fecha), `cod_fen`, `cod_even`, `fech_ini` y `fech_fin` (UTC: cada mapa va de 00:00 a 23:59 de Lima, p. ej. `2026-12-16T05:00:00Z` a `2026-12-17T04:59:59Z`), `cod_sede`, `respons` (usuario del analista: el pipeline no lo guarda), `pub`, `cap` y `geom`. No se sabe qué es `cod_even` = 13; la web de SENAMHI lo excluye. Consulta exacta del pipeline (`senamhi_wfs.rain_warning_map`):

  ```
  https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows?service=WFS&version=1.0.0&request=GetFeature
    &outputFormat=application/json&typeName=g_aviso:view_aviso&viewparams=qry:519_2_2026
    &cql_filter=cod_even<>13 AND nivel<>'Nivel 1' AND BBOX(geom,-81.4,-6.4,-79.1,-4.0)
  ```

  Con `BBOX` el servidor devuelve los polígonos enteros que tocan el recuadro de Piura, sin recortarlos. El «Nivel 1» se excluye porque puede cubrir medio país: el mapa 2 del aviso 519 pesó 2,4 MB con él (un polígono de 74 803 vértices) y unos 11 500 vértices sin él (niveles 2, 3 y 4). En ese mapa los niveles no se montaban. Cada mapa se pide una sola vez y lo calculado queda en `data/avisos/lluvia/` (`data/schema.md` §3).

## 5. Otras fuentes
- Reporte Hidrológico diario DZ01 (PDF, 8 a. m.): `https://www.senamhi.gob.pe/load/file/03522SENA-NNN.pdf` (numeración correlativa). Incluye Sánchez Cerro (fuente PECHP) y Poechos.
- Pronóstico hidrológico horario Puente Ñácara (PDF): `03525SENA-NNN.pdf`.
- PECHP: "Consultar informe hidrometeorológico diario del sistema de ríos Chira Piura" en gob.pe/pechp.
- ENFEN: Comunicado N°20-2026 (13-nov): Niño costero de magnitud extraordinaria hasta feb-2027; próximo comunicado 30-nov.
- Google Flood Forecasting API (`floodforecasting.googleapis.com/v1`): gratuita, cubre Perú, requiere API key de Google Cloud; pronóstico a 7 días por gauge/virtual gauge. Pendiente verificar qué puntos tiene sobre el Piura.
- ANA SNIRH: `http://snirh.ana.gob.pe/visors2/`. Pendiente revisar.

## 6. Limitaciones conocidas
- API sin SLA ni documentación; el sandbox de Claude no pudo llamarla fuera del navegador (robots.txt no accesible). Verificar desde laptop/servidor propio.
- Datos "en tiempo casi real, sujetos a revisión y validación".
- Tiempos de tránsito Ñácara→Piura (8–12 h según SENAMHI DZ01) y Piura→Catacaos (sin cifra oficial encontrada).

## 7. Verificación desde el laptop (28-nov-2026, 15:50-16:40)

- La API responde fuera del navegador con `curl` y con Python (`requests`), sin cabeceras especiales. El servidor pide renegociar TLS en cada conexión; funciona, pero conviene reutilizar la conexión. Tiempos de respuesta: 0,3 a 20 s. `/stations?product=MONITORING` tarda ~8 s; los avisos meteorológicos por punto, ~20 s. Hubo un `ConnectionResetError` aislado, que se resolvió al reintentar.
- **La API sí devuelve datos pasados.** `hydrogram?type=HOURLY&date=` con una fecha pasada devuelve las ~80 h anteriores a esa fecha. Disponibilidad comprobada:
  - Puente Ñácara: tiene datos en marzo de 2023 (ciclón Yaku; máximo de 765 m³/s en la ventana del 7 al 10 de marzo) y en marzo de 2024.
  - Puente Eguiguren: no tiene datos en marzo de 2024 ni en marzo de 2025; sí en enero-mayo de 2026 (máximo cercano a 997 m³/s a mediados de marzo de 2026).
  - Sobre esta base se recuperó el histórico (ver `docs/decisiones.md`, D12).
- **`type=DAILY`** devuelve 365 filas del año hidrológico (1-set a 31-ago) con `historicalAverage`, `minimum`, `maximum`, `current` y `previous` (mismo día del año hidrológico anterior), más `labels` con los años hidrológicos. En Eguiguren, `historicalAverage` viene vacío.
- **`alertLevel`** en `/stations` usa los valores `NORMAL` y `RED`; se asume `YELLOW` y `ORANGE` para los otros niveles. El pipeline acepta las dos grafías (inglés y español).
- **Umbrales que devuelve la API (28-nov-2026)**, que la tabla de §2 no tenía:

| Estación | Variable | Amarillo | Naranja | Rojo |
|---|---|---|---|---|
| Salitral | nivel (m) | 3,5 | 4,0 | 4,5 |
| Hacienda Barrios (Bigote) | caudal | 160 | 300 | 350 |
| San Pedro (Charanal) | caudal | 60 | 150 | 200 |
| El Ciruelo | caudal | 600 | 800 | 1 000 |
| Alamor | caudal | 205 | 310 | 423 |
| La Ardilla | caudal | 704 | 1 083 | 1 798 |
| Lagartera (Chipillico) | caudal | 120 | 280 | 430 |
| Pte. Int. Macará | caudal | — | — | — |

- **Discrepancia:** El Tigre (Tumbes) marcó 684 m³/s a las 15:00, por encima de su umbral amarillo (600), y `/stations` lo daba como `NORMAL`. El observatorio calcula el estado con los umbrales y muestra la diferencia (decisión D08).
- **Sauzal (105136)** pertenece a la DZ01, pero está en el río Huancabamba (vertiente del Atlántico). Queda fuera.
- **WFS `aviso_hidro_pub`** devuelve avisos de todo el país; se filtra con `cql_filter=cod_zonal='01'`. Campos: `num_aviso`, `nom_estacion`, `titulo`, `nivel` (1-3), `color_text`, `fecha_hora` (UTC), `peligro_nivel`, `recomendacion_nivel`.
- **WFS `reservorios`:** 24 reservorios del país; Poechos (30,82 %) y San Lorenzo (68,81 %), ambos con fecha 27-nov.
- **Avisos meteorológicos por punto:** devuelven `legends` (niveles 2 a 4: moderada, fuerte, extrema) y `weatherWarnings` con número, título, descripción, vigencia, nivel y mapas por día. El 28-nov había dos avisos de nivel extrema para Catacaos: N.° 485 (temperatura nocturna) y N.° 486 (precipitaciones en la costa norte y la sierra). Desde el 15-dic-2026 el pipeline guarda de cada mapa `mapNumber`, `date` y `wmsParameters.viewparams` (D61). El formato de `date` no se volvió a ver desde el 28-nov: el pipeline acepta ISO 8601, «16/12/2026» y el texto de SENAMHI, y el día que cuenta es el de `fech_ini` en la capa. No se sabe si la lista nacional (`/risks/weather-warnings`) trae `maps[]`: el pipeline solo lee de ella `id`, `status` y `title`, y no hay una respuesta guardada. El detalle de cada aviso (`/risks/weather-warnings/{id}`), que el pipeline ya pedía para los avisos de lluvia próximos que nombran Piura, sí trae `maps[]`: de ahí sale la lista de departamentos (`maps[].departments`).

**Corrección (28-nov-2026, 17:10).** La cifra "8-12 h de Puente Ñácara a la ciudad, según SENAMHI DZ01" (§6 de este documento y §5 y §10 de CLAUDE.md) no aparece en ningún documento de SENAMHI. Solo está en una nota de *El Tiempo* del 10-mar-2023, sin atribuir. Otras fuentes dan:
- 24 h en el aviso hidrológico SENAMHI N.° 089-2019;
- unas 36 h según el jefe zonal de SENAMHI citado por Andina en febrero de 2026;
- entre 18 y 31 h en las crecidas de 2026 registradas por el observatorio.

Detalle en `docs/tiempos-transito.md`. El sitio y el boletín ya no usan la cifra de 8-12 h.
