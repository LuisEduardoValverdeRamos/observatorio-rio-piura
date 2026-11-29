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

Lo que lee el sitio. Un solo archivo por carga (≈45 KB, ≈10 KB comprimido). Validado con `pipeline/models.py` (`Latest`) antes de escribirse.

- `generated_at_utc`, `generated_at_local`: hora de la corrida del pipeline.
- `stale_after_minutes`: antigüedad a partir de la cual un dato se marca como desactualizado (180).
- `summary[]`: una entrada por río con la estación de referencia (Eguiguren para el Piura, Simón Rodríguez para el Chira), su estado y el peor estado de la cuenca.
- `stations[]`: una entrada por estación con
  - identificación y ubicación (`code`, `name`, `place`, `river`, `river_id`, `segment`, `order`, `lat`, `lon`);
  - `thresholds` y `thresholds_source` (`api` = devueltos por SENAMHI en esta consulta; `config` = respaldo de `pipeline/config/stations.yml`; `none`);
  - último valor (`value`, `time_local`, `time_utc`, `age_minutes`, `quality`: `ok` | `stale` | `missing`);
  - `status`: estado según los umbrales oficiales (`normal`, `amarillo`, `naranja`, `rojo`; `null` si no hay umbrales);
  - `status_official`: estado que muestra el mapa de SENAMHI para esa misma hora, si coincide la hora;
  - `next_threshold`, `pct_next`: siguiente umbral y porcentaje del valor actual respecto a él;
  - `trend`: variación en 1, 3 y 6 h y etiqueta (`subiendo`, `estable`, `bajando`) — estimación del observatorio;
  - `peak_72h`, `series_72h` (pares `[hora local "YYYY-MM-DDTHH:MM", valor]`);
  - `daily`: contexto diario de SENAMHI (valor del día, mismo día del año hidrológico anterior, máximo de la temporada);
  - `historical_peaks[]`: máximos históricos con fuente (`pipeline/config/historical_peaks.yml`);
  - `downstream[]`: tiempos de tránsito con fuente hacia aguas abajo y hora estimada de llegada (`pipeline/config/transit.yml`) — estimación del observatorio;
  - `from_cache`: `true` si en esta corrida falló la consulta y se usa lo archivado.
- `reservoirs[]`: porcentaje de llenado de Poechos y San Lorenzo (SENAMHI PHISIS).
- `pechp`: informe diario del PECHP (fecha, y por punto: lectura de las 07:00, promedio y máximo de 24 h, lluvia de 24 h). Incluye Puente Sánchez Cerro y Poechos (volumen, cota y descarga total al Chira). El CSV crudo de cada día se guarda en `data/pechp/AAAA-MM-DD.csv`.
- `rain_now[]`: lluvia de la última hora en 8 estaciones automáticas de la cuenca alta y su acumulado de 24 h, calculado con las horas archivadas (`hours_24h` dice cuántas). La serie horaria se archiva con `variable` = `rain` en `data/history/`.
- `rain_day`: lluvia diaria del día anterior en las estaciones del departamento de Piura, con la calificación de extremos de SENAMHI.
- `contacts[]`: teléfonos de emergencia nacionales verificados (`pipeline/config/contacts.yml`).
- `hydro_warnings[]`: avisos hidrológicos vigentes de la Dirección Zonal 1 (texto oficial).
- `weather_warnings[]`: avisos meteorológicos vigentes para Catacaos, Chulucanas y Sullana (texto oficial).
- `sources[]`: resultado de la consulta a cada fuente y hora del último éxito.
- `notes[]`: advertencias fijas.

## 3. Otros archivos

- `data/season.json`: máximo horario de cada día para las estaciones clave, desde el inicio del año hidrológico anterior. La página lo carga solo si se abre la vista de temporada.
- `data/boletin.txt`: boletín en texto plano para WhatsApp.
- `data/boletin.png`: el mismo boletín en imagen (1080 × 1350).
- `data/status.json`: estado de las fuentes en la última corrida.
- `data/avisos/hidrologicos.json`, `data/avisos/meteorologicos.json`: avisos vigentes.
- `data/cache/daily/{station_code}.json`: último contexto diario consultado por estación.
