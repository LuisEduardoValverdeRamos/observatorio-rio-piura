# Esquema de datos

Licencia de los datos derivados: CC BY 4.0. Fuente primaria: SENAMHI (datos en tiempo casi real, sujetos a revisión y validación por la institución).

## 1. Archivo histórico: `data/history/YYYY-MM/{station_code}.csv`

Una fila = una lectura horaria de una estación. El mes de la carpeta es el mes en hora de Lima. Codificación UTF-8, separador coma, fin de línea LF.

| Campo | Tipo | Descripción |
|---|---|---|
| `source` | texto | Institución que publica el dato (`SENAMHI`). |
| `station_code` | texto | Código SENAMHI de la estación (p. ej. `210503`). |
| `station_name` | texto | Nombre de la estación según el observatorio. |
| `river` | texto | Río donde está la estación. |
| `basin` | texto | Cuenca (`Piura`, `Chira`, `Tumbes`). |
| `lat`, `lon` | número | Coordenadas WGS84 (grados decimales). |
| `variable` | texto | `flow` (caudal), `level` (nivel), `rain` (lluvia) o `volume` (volumen). |
| `unit` | texto | `m3/s`, `m`, `mm` o `MMC`. |
| `time_local` | ISO 8601 | Hora de la lectura en America/Lima (UTC−5), con desfase. |
| `time_utc` | ISO 8601 | Misma hora en UTC. Es la clave de la fila. |
| `value` | número | Valor medido. Vacío si SENAMHI no lo reporta. |
| `threshold_yellow`, `threshold_orange`, `threshold_red` | número | Umbrales oficiales vigentes al momento de la consulta. Vacíos si la estación no tiene. |
| `fetched_at_utc` | ISO 8601 | Hora de la consulta que escribió o actualizó la fila. |
| `quality` | texto | `ok`, `missing` (sin valor) o `suspect` (negativo, no finito o mayor que 10 veces el umbral rojo). |
| `value_first` | número | Primer valor publicado por SENAMHI para esa hora. Difiere de `value` si SENAMHI lo revisó después. Vacío en filas escritas antes del 28-nov-2026 a las 19:30. |

Si SENAMHI corrige un valor ya archivado, `value` se actualiza y `value_first` conserva el primero que se publicó.

## 2. Estado actual: `data/latest.json`

Lo que lee el sitio. Un solo archivo por carga (≈65 KB, ≈14 KB comprimido; 4-dic-2026). Validado con `pipeline/models.py` (`Latest`) antes de escribirse.

- `schema_version`: versión del esquema (1).
- `generated_at_utc`, `generated_at_local`: hora de la última corrida que consultó las fuentes. `run.py --offline` recalcula todo a esa misma hora y no la cambia.
- `project`: nombre, URL del repositorio, URL pública, URL del Observatorio SENAMHI y licencias.
- `stale_after_minutes`: antigüedad a partir de la cual un dato se marca como desactualizado (180).
- `summary[]`: una entrada por río con la estación de referencia (Eguiguren para el Piura, Simón Rodríguez para el Chira), su estado y el peor estado de la cuenca.
- `stations[]`: una entrada por estación con
  - identificación y ubicación (`code`, `name`, `place`, `river`, `river_id`, `basin`, `segment`, `order`, `lat`, `lon`), `note` y `key` (`true` en las estaciones clave, las que entran en `season.json`);
  - `variable` (`flow` o `level`) y `unit` (`m3/s` o `m`);
  - `thresholds` y `thresholds_source` (`api` = devueltos por SENAMHI en esta consulta; `config` = respaldo de `pipeline/config/stations.yml`; `none`);
  - último valor (`value`, `time_local`, `time_utc`, `age_minutes`, `quality`: `ok` | `stale` | `missing`);
  - `status`: estado según los umbrales oficiales (`normal`, `amarillo`, `naranja`, `rojo`; `null` si no hay umbrales);
  - `status_official`: estado que muestra el mapa de SENAMHI para esa misma hora, si coincide la hora;
  - `next_threshold`, `pct_next`: siguiente umbral y porcentaje del valor actual respecto a él;
  - `trend`: variación en 1, 3 y 6 h y etiqueta (`subiendo`, `estable`, `bajando` y, si el cambio de 3 h contradice al de 6 h, `subió y ahora baja` o `bajó y ahora sube`, D76) — estimación del observatorio;
  - `peak_72h`, `series_72h` (pares `[hora local "YYYY-MM-DDTHH:MM", valor]`, con el valor redondeado a 2 decimales);
  - `daily`: contexto diario de SENAMHI (`date`, valor del día `current`, mismo día del año hidrológico anterior `previous_year`, `historical_average`, máximo de la temporada `season_max` y su fecha `season_max_date`, `fetched_at_utc`);
  - `season_peaks[]`: máximo archivado por el observatorio en el año hidrológico actual y en el anterior (`season`, `value`, `time_local` y `data_from`, la primera hora con dato en el archivo);
  - `historical_peaks[]`: máximos históricos con fuente (`pipeline/config/historical_peaks.yml`);
  - `downstream[]`: tiempos de tránsito con fuente hacia aguas abajo y hora estimada de llegada (`pipeline/config/transit.yml`) — estimación del observatorio; `basis`, en los tramos que dan la llegada a la ciudad, es la base de la estimación en una frase corta (desde el 13-dic-2026);
  - `source`, `source_url` y `fetched_at_utc` (hora de la última consulta que trajo la serie de la estación);
  - `from_cache`: `true` si en esta corrida falló la consulta y se usa lo archivado.
  - `pechp_ref`: lectura de las 07:00 del informe diario del PECHP en la misma estación (Tambogrande y La Ardilla), del informe del día o del anterior (`value`, `time_local`, `max_24h`, `date`);
  - `gone_since` (D84): hora UTC de la primera actualización en que la estación no estaba en la lista de estaciones hidrológicas de SENAMHI (`/api/hydrology/stations?product=MONITORING`); `null` si está en la lista. Sin la lista (no respondió), queda la de la corrida anterior.
- `reservoirs[]`: porcentaje de llenado de Poechos y San Lorenzo (SENAMHI PHISIS), con `from_cache` como en las estaciones.
- `pechp`: informe diario del PECHP (fecha, y por punto: lectura de las 07:00, promedio y máximo de 24 h, lluvia de 24 h). Incluye Puente Sánchez Cerro y Poechos (volumen, cota y descarga total al Chira). El CSV crudo de cada día se guarda en `data/pechp/AAAA-MM-DD.csv`.
- `rain_now[]`: lluvia de la última hora en 8 estaciones automáticas de la cuenca alta y, desde el 24-dic-2026 (D83), en 3 de la ciudad de Piura y el Bajo Piura (`zone`: `sierra` o `ciudad`; `place`: el distrito de la estación; sin `zone`, son de la sierra). Desde el 25-dic-2026 (D86), en todas las automáticas de Piura: las de la consulta nacional de la última hora que el catálogo de SENAMHI (`/api/station/stations/actives`, guardado una vez al día en `data/cache/estaciones_activas.json`) pone en el departamento 20; las que no están en `rain_stations` llevan `zone` null y `basin` null. `ubigeo` y `district`: el distrito del catálogo («20» + provinceId + districtId); `lat` y `lon`; `series_failed`: true si su serie de 48 horas falló en esa corrida (lo demás es lo archivado). Para cada una, su acumulado de 24 h, calculado con las horas archivadas (`hours_24h` dice cuántas). La serie horaria se archiva con `variable` = `rain` en `data/history/`; la de una estación hidrológica, en `<código>-lluvia.csv` (D86: su archivo con el código es el del caudal). `series_24h` trae las 24 horas que terminan en la hora de la corrida, como `[["AAAA-MM-DDTHH:MM", mm o null], …]` (`null` si la hora falta en el archivo); un `latest.json` anterior al 10-dic-2026 no lo trae.
- `rain_hourly_districts` (D86): `{ubigeo: {own: [códigos], near: [[código, km], …]}}` para los 65 distritos: sus estaciones de lluvia de cada hora (según el catálogo) y las 5 más cercanas de fuera, con los km en línea recta desde la capital del distrito (`capitales_piura.json`). `null` en un `latest.json` anterior.
- `rain_day`: lluvia diaria del día anterior en las estaciones del departamento de Piura, con la calificación de extremos de SENAMHI.
- `contacts[]`: teléfonos de emergencia nacionales verificados (`pipeline/config/contacts.yml`).
- `hydro_warnings[]`: avisos hidrológicos vigentes de la Dirección Zonal 1 (texto oficial).
- `weather_warnings[]`: avisos meteorológicos vigentes para Catacaos, Chulucanas y Sullana, y los avisos de lluvia próximos que alcanzan al departamento de Piura (texto oficial; `status`: `Vigente` o `Próximo`). `maps[]` (desde el 15-dic-2026, D61): un mapa por día del aviso, con `number` (1 = primer día), `date` (AAAA-MM-DD de Lima, o `null` si la API no lo dio legible) y `viewparams` (`qry:{aviso}_{mapa}_{año}`, el parámetro de la capa `g_aviso:view_aviso`; `null` si no vino). Un `latest.json` anterior no lo trae.
- `rain_warning_areas` (D61): nivel de los avisos de lluvias de SENAMHI en cada distrito de Piura y en cada lugar de «Mi zona», de hoy en adelante. Un elemento por día con algún mapa de un aviso de lluvias que alcanza a Piura (los de `weather_warnings` cuyo título habla de lluvia o precipitaciones):
  - `date`: el día (AAAA-MM-DD, Lima; cada mapa va de 00:00 a 23:59).
  - `warnings[]`: los avisos que cuentan ese día (`number`, `title` y `level`, el nivel del aviso según SENAMHI: el más alto del aviso en todo el país, no el de Piura). Si un aviso es «ACTUALIZACIÓN DEL AVISO N», el N no cuenta en los días que cubre la actualización. `piura_level` (desde el 22-dic-2026, D80): el nivel más alto que ese aviso da ese día a algún distrito de Piura, con sus propios mapas (0: ninguno); `null` si le falta su mapa ese día o si el día viene de una corrida anterior. El sitio y el boletín dicen este nivel o el de cada distrito, no `level`.
  - `districts`: por ubigeo de INEI, `{level, share}` de los distritos con nivel 2 o más. `level`: el nivel más alto que cubre al menos el 1 % del área del distrito (umbral del observatorio, no de SENAMHI). `share`: la fracción del área del distrito bajo ese nivel, con 2 decimales (`{"level": 4, "share": 0.79}`: el 79 % en nivel 4; el resto, en niveles más bajos o sin aviso). Un distrito que no está: sin nivel 2 o más en al menos el 1 % de su área. La fracción de cada nivel está en la caché del mapa (§3).
  - `places`: por `id` de `pipeline/config/places.json`, el nivel en el punto del lugar, solo si es 2 o más.
  - `pending`: avisos cuyo mapa de ese día todavía no se tiene (la consulta falló o volvió sin polígonos una sola vez); se vuelve a pedir en la corrida siguiente. Si un día tiene avisos en `pending` y ningún mapa, se conserva el día de la corrida anterior, si lo había, con sus `warnings`; si no, `districts` y `places` van vacíos: eso no quiere decir que no haya aviso.

  Niveles: 2 moderado (amarillo), 3 fuerte (naranja), 4 extremo (rojo), como en la leyenda de SENAMHI. `[]`: ningún aviso de lluvias con mapas de hoy en adelante. `null`: un `latest.json` anterior al 15-dic-2026. Con los tres días del aviso 519 pesa unos 8,7 KB, 0,8 KB comprimido.
- `ravine_warnings`: aviso de activación de quebradas de SENAMHI para Piura (D59): `date` (día del aviso; rige 24 horas desde las 13:00 de ese día), `zones[]` (centro de cada zona del aviso, de 1 a 2 km: `lat`, `lon`, `level` 2, 3 o 4, `province`, `district`, `city_or_lower`, si está en la ciudad de Piura o el Bajo Piura, y, solo en las zonas de más de 3 km, `outline`: el anillo exterior de su parte mayor, simplificado, como `[[lon, lat], …]` con 3 decimales; D60), `texts[]` (descripción y recomendación de SENAMHI por nivel), `source` y `fetched_at_utc`. `zones` vacía: SENAMHI no marca zonas. `null`: nunca se consultó. `ravine_warnings_unconfirmed` y `ravine_warnings_confirmed_utc` siguen la regla de respuesta vacía de los avisos. SENAMHI no da el nombre de la quebrada.
- `actions[]`: recomendaciones oficiales citadas literalmente, con su fuente (`pipeline/config/actions.yml`); `id` es su ancla en `que-hacer.html` y `level`, el nivel del aviso de lluvias al que corresponde (3 o 4), si es de uno (D81).
- `sources[]`: resultado de la consulta a cada fuente y hora del último éxito.
- `notes[]`: advertencias fijas.

## 3. Otros archivos

- `data/season.json`: máximo horario de cada día para las estaciones clave, desde el inicio del año hidrológico anterior. La página lo carga solo si se abre la vista de temporada.
- `data/rain_days.json`: lluvia diaria (de 07:00 a 07:00) por estación en los últimos 14 días (`KEEP_DAYS` de `pipeline/rain_days.py`), con la calificación de SENAMHI, para el gráfico de lluvia de 7 días de «Mi zona» y la tabla «Últimos 7 días» de la página «Lluvia». Formato, en una línea: `{"updated_at_utc": "2026-12-16T15:20:06Z", "days": [{"date": "2026-12-16", "stations": {"P-5.1084_-80.1696": 45.8, …}, "levels": {"P-5.1084_-80.1696": 3, …}}, …], "places": {"P-5.1084_-80.1696": {"name": "CHULUCANAS", "district": "CHULUCANAS"}, …}}`, con los días en orden de fecha y los mm con un decimal. Cada estación va por su clave sin el nombre (`P-5.1947_-79.9711`, como en `places.json`); si la lista del día la repite con otro nombre (`…_MORROPON` y `…_MORROPON-2`), queda el valor mayor.
  - `days[].levels`: la calificación de SENAMHI de ese día (1 día lluvioso, 2 muy lluvioso, 3 extremadamente lluvioso), solo de las estaciones con lluvia (más de 0,0 mm) que la tienen: una estación que no está no tuvo calificación. Sale de `extreme_level` o, si falta, del texto de `extreme`, como `rainClass` de `comun.js`. Si la estación viene repetida, la mayor de sus calificaciones.
  - `places`: nombre y distrito de cada estación de los días guardados, tal como los publica SENAMHI, del día más reciente en que aparece; al recortar a 14 días se van también los de las estaciones que ya no aparecen. El sitio asigna cada estación a su zona con la clave y el distrito.
  - En cada corrida que consulta (no con `--offline`), `run.py` agrega la lluvia de ayer (`rain_day`) y la une a lo que ya tenga esa fecha: gana la lista nueva en las estaciones que trae (con su calificación o sin ella) y se conservan las demás. El archivo cambia solo si cambian los datos, y `updated_at_utc` es la hora de ese cambio. Una estación que falta en un día no estaba en la lista de SENAMHI de ese día. Un archivo del formato anterior (sin `levels` ni `places`) se lee igual. Se sembró desde el historial de git de `data/latest.json` con `pipeline/seed_rain_days.py`, que se puede volver a correr para completarlo.
- `data/boletin.txt`: boletín en texto plano para WhatsApp.
- `data/boletin.png`: el mismo boletín en imagen (1080 × 1350).
- `data/status.json`: estado de las fuentes en la última corrida. `run.py` lo lee para no volver a consultar si la última consulta que respondió fue hace menos de 30 minutos.
- `data/avisos/hidrologicos.json`, `data/avisos/meteorologicos.json`: avisos vigentes.
- `data/avisos/quebradas/AAAA-MM-DD.json`: el aviso de activación de quebradas de cada día con zonas, como en `ravine_warnings` pero sin la hora de la consulta (no cambia si el aviso no cambia). Es el archivo de la temporada. Cada zona lleva además `shape`, que no va a `latest.json`: su figura, el anillo exterior de cada parte del polígono (sin huecos), simplificado a unos 55 m, como `[[[lon, lat], …], …]` con 4 decimales y sin repetir el primer punto al final; lista vacía en las astillas de pocos metros; un archivo escrito antes del 17-dic-2026 no la trae.
- `data/avisos/lluvia/{año}_{aviso}_{mapa}.json` (D61): lo calculado con un mapa de un aviso de lluvias, para no volver a pedirlo. Sin la geometría de SENAMHI ni `respons`. Campos: `viewparams`, `year`, `warning`, `map`; `date` (día del mapa en Lima, de `fech_ini`; si no hubo polígonos, el de la API); `issued` (`fecha_emi`); `grid` (huella de los distritos, los puntos de los lugares y el muestreo con que se calculó: si cambia, el mapa se vuelve a pedir); `empty_answers` (respuestas sin polígonos seguidas); `polygons` (polígonos de nivel 2 a 4 por nivel); `districts` (por ubigeo, los distritos con algún punto de nivel 2 o más: `level`, `shares` con la fracción de cada nivel, como `{"4": 0.62, "3": 0.37, "2": 0.008}`, y `cells`, el nivel de cada punto de muestreo en orden, en tramos `[nivel, cantidad]`); `places` (por id, nivel 2 o más en el punto); `source` y `fetched_at_utc`. Un mapa con polígonos, o que volvió vacío dos veces seguidas, no se vuelve a pedir; uno que falla o vuelve vacío una vez, sí, en la corrida siguiente, y nunca más de una vez por corrida. Unos 5,6 KB por mapa. Es también el archivo de la temporada.
- `data/cache/daily/{station_code}.json`: último contexto diario consultado por estación.
- `data/cache/rain_day.json`: última lluvia diaria consultada; se reutiliza hasta que SENAMHI publique la del día siguiente.
- `data/cache/actualizar_local.log` (y `actualizar_local.1.log`, el anterior): registro de la corrida horaria en el equipo local, en UTF-8. No se versiona.

`run.py` escribe cada archivo completo en un temporal que luego reemplaza al anterior: un corte a mitad de la corrida deja la versión anterior, no un archivo a medias.

## 4. Reportes ciudadanos revisados: `data/reportes/`

Lo escribe `pipeline/sources/reportes.py` con lo que Luis publica en el Worker (D50, `docs/reporte-ciudadano.md`). Solo campos publicables: ni lo que la persona escribió sin revisar, ni el código privado del reporte, ni coordenadas exactas. Licencia CC BY 4.0. Son reportes ciudadanos revisados por el observatorio, no información oficial.

`temporada-AAAA-AAAA.csv` (una fila por reporte; la temporada va del 1 de setiembre al 31 de agosto, según la hora en que se vio):

| Campo | Contenido |
|---|---|
| `id` | Número público del reporte |
| `hora_observada`, `hora_publicada` | Hora en que se vio y en que se publicó (America/Lima, ISO 8601) |
| `estado` | `publicado` o `confirmado` (una autoridad lo confirmó; ver `fuente_oficial_url`) |
| `tipo` | `calle`, `rio`, `quebrada`, `casas`, `corte`, `desague`, `sin_agua` u `otro` (textos en `pipeline/config/reportes.yml`) |
| `profundidad` | `bajo`, `tobillo` (menos de 20 cm), `rodilla` (unos 50 cm), `cintura` (cerca de 1 m), `pecho` (más de 1 m) o `no_se`. Los centímetros son aproximados, referidos a una persona adulta; los fija el observatorio |
| `tendencia` | `sube`, `igual`, `baja`, `no_se` o vacío |
| `distrito` | Nombre del distrito, u «Otro distrito» |
| `lugar_referencia`, `nota` | Lugar y texto revisados y corregidos por el observatorio |
| `lat_celda`, `lon_celda` | Centro de la celda de 0,005° (unos 550 m); vacío si no se publica la ubicación |
| `estacion_ref`, `estacion_nombre` | Estación de caudal de referencia de la zona (Puente Eguiguren o Puente Simón Rodríguez) |
| `caudal_hora_m3s`, `caudal_hora_dato` | Caudal en la hora entera más cercana a la hora vista, y esa hora. Contexto: no indica que el río causara lo reportado |
| `caudal_max_48h_m3s` | Caudal máximo archivado en las 48 horas previas a la hora vista |
| `foto` | `sí` si se publicó una foto con el reporte. La foto no forma parte del archivo |
| `fuente_oficial_url` | Enlace a la fuente oficial, si el estado es `confirmado` |

- `recientes.json`: los reportes vistos en las últimas 48 horas, con los mismos datos, para `reportar.html`. Si hay foto, `foto` es su dirección en el Worker (`…/fotos/{id}.jpg`), con `foto_ancho` y `foto_alto`.
- Las fotos no se versionan. El Worker sirve la foto aprobada de un reporte publicado mientras siga publicado, hasta la fecha de borrado. El pipeline guarda una copia local en `fotos/`, fuera de git (`.gitignore`), para comprobar que es una imagen sana y medirla.

## 5. Lo que pasó en cada zona: `data/impactos.json` (D70)

Lo escribe a mano el observatorio, no el pipeline: es la fuente de `impactos.html`, de la escala de la ficha de cada estación en la portada y de `impactos.csv`. Antes estaba en `pipeline/config/impacts.yml`. La investigación de cada fila está en `docs/impactos-historicos.md` (28-nov-2026), salvo los caudales marcados «archivo SENAMHI», que vienen de la serie horaria de la API recuperada por el observatorio.

Reglas: una fila es un hecho fechado con fuente; sin fuente no hay fila. El caudal es el de la estación que cita la fuente (`donde_se_midio`); `estacion_referencia` es la estación del observatorio con la que se compara la zona. Un campo que no se puede llenar con lo que ya está escrito queda vacío (`""` o `[]`): no se completa con nada que no diga la fuente.

Por zona (`zonas[]`):

| Campo | Qué es |
|---|---|
| `id` | Ancla de la zona en `impactos.html` (`#bajo-piura`, `#ciudad`, `#tambogrande`, `#bajo-chira`). El de Tambogrande era `medio-piura`; la página lo acepta. |
| `nombre`, `distritos` | Nombre de la pestaña y del expediente, y los distritos o lugares, tal como estaban en el título. |
| `titulo` | El título completo de antes; lo usa la portada. |
| `estacion_referencia` | Código SENAMHI de la estación con la que se compara. |
| `nota_referencia` | Como mucho dos oraciones de `nota`: con qué se compara la zona. |
| `nota` | La nota completa de antes; la usa la portada. |
| `falta_saber` | Lo que no se encontró con fuente («Lo que falta saber»). |

Por fila (`filas[]`):

| Campo | Qué es |
|---|---|
| `caudal`, `caudal_aprox` | m³/s; `caudal_aprox` es `true` si la fuente lo da como aproximado («~2 000»). |
| `anio`, `fecha` | Año y día o mes del hecho, en texto («27 mar», «6 y 7 abr», «marzo»). |
| `tipo`, `estimado` | Lo de antes: `maximo`, `impacto`, `sin_desborde` o `referencia`, y si el máximo es una estimación. Los usa la portada. |
| `resultado` | `Desborde`, `Desborde y roturas`, `Desborde aguas abajo`, `Sin desborde` o `Referencia`, según el relato. |
| `calidad_cifra` | `medido`, `estimado`, `media diaria` o `sin confirmar`, según `donde_se_midio` y el relato. |
| `resumen` | Una oración de 90 caracteres o menos, solo con palabras del relato. |
| `relato` | Lo que pasó, con su fuente. |
| `cifras` | De 2 a 4 pares `numero` y `etiqueta` sacados del relato (fallecidos, damnificados, albergados, áreas, roturas); vacía si el relato no los trae. |
| `donde_se_midio` | Estación, hora y quién midió. |
| `confianza` | `documentado`, `prensa`, `testimonio` o `estimacion`. |
| `fuentes` | `texto` y `url` de cada fuente. Las series horarias de SENAMHI se enlazan en el sitio a la copia del mes en `data/history/`, si existe. |

`tests/test_impactos.py` comprueba los valores permitidos, que cada resumen use solo palabras de su relato y que cada cifra esté en el relato. El armado publica `data/impactos.json` (con las series de SENAMHI en su copia del sitio) y `data/impactos.csv`, una fila por hecho, en UTF-8 con BOM.

## 6. Quebradas hasta el centro poblado: `data/quebradas.json` (D75)

Lo que cae dentro de las zonas del aviso de activación de quebradas, de las capas del GeoServer de SENAMHI (espacio
`g_acti_quebrada`), aparte de `latest.json`: lo usan `quebradas.html` y Mi zona. Lo escribe `run.py`
(`fetch_ravine_places`, `pipeline/transform/ravine_places.py`) en cada corrida en que el aviso de zonas responde con
zonas, pero solo si cambia lo que dice (no la hora de la consulta). Sin zonas en Piura no se consultan las capas. En una
línea, unos 330 KB (67 KB comprimido) con el aviso del 19-dic-2026.

| Campo | Qué es |
|---|---|
| `date` | Fecha del aviso de zonas (`view_av_activ_qdra`), `AAAA-MM-DD`. La página usa el archivo solo si es la del aviso vigente de `latest.json`. |
| `source`, `fetched_at_utc` | Fuente y hora de la consulta que lo escribió. |
| `layers` | Por capa (`ccpp`, `iiee`, `eess`, `vial_nacional`, `vial_departamental`, `vial_vecinal`): `ok`, `rows` y `error`. Una capa que no respondió queda con `ok: false` y su lista en `null`; las demás siguen. |
| `check` | La comprobación: `ok`; `levels`, los centros poblados de cada nivel (`count`) frente al total de SENAMHI (`senamhi`, de `tot_dep_niv2` a `tot_dep_niv4`: cada fila trae solo el de su nivel); `problems`, lo que no coincide (fecha de una capa distinta de la del aviso, un nivel o el total `tot_dep`); `roads_without_district`, tramos de vía sin distrito ubicable. Si `ok` es `false`, el archivo lleva solo las zonas. |
| `zones` | Cada zona: `level` (2 a 4), `ubigeo` (por distrito y provincia; hay dos Salitral), `km2` (área), `at` (centro del rectángulo envolvente, `[lon, lat]`) y, si mide 1 km² o más, `rings`: el anillo exterior de cada parte, simplificado a unos 90 m, con 4 decimales y sin repetir el primer punto. Sin `respons`. |
| `places` | Centros poblados: `name`, `ubigeo`, `code` (código de INEI del centro poblado: con el ubigeo, los 10 dígitos), `level`, `pop` y `homes` (habitantes y viviendas, como los trae la capa), `at`. |
| `schools` | Escuelas: `name` (`cenedu`; a veces solo un número), `place` (`dircen`), `students` (`talumno`), `ubigeo` (`iddistrito`, que coincide con `nombdist`), `level`, `at`. |
| `health` | Establecimientos de salud: `name`, `category`, `ubigeo` (`estubigeo`, que coincide con `distrito`), `level`, `at`. |
| `roads` | Metros de vía dentro de las zonas por `type` (`nacional`, `departamental`, `vecinal`), `ubigeo` y `level`: la suma de `longitud` de los tramos. Sin geometría. |

Las capitales de distrito (para el mapa de cada distrito y para decir si el aviso señala la capital) no están aquí: van
en `pipeline/config/capitales_piura.json`, que escribe a mano `python -m pipeline.capitales` (INEI, capa
`g_siged:centros_poblados` del mismo GeoServer).
