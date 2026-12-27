# Bitácora

## 2026-11-28 (sábado), 15:45-19:45 — sesión 1 (Claude Code, Luis ausente)

Pedido de Luis: "ejecuta, aprende y haz todo lo que está aquí", con todos los permisos, durante 4 horas.

### Qué se hizo

**Fase 0 (cimientos): completa.**
- Se verificó que la API de SENAMHI responde desde el laptop con `curl` y con Python. Hallazgos nuevos en `docs/fuentes-datos-rio-piura.md` §7:
  - la API devuelve datos pasados;
  - existe `type=DAILY`;
  - umbrales de 8 estaciones que no estaban documentados;
  - discrepancia de estado en El Tigre.
- Se creó el repositorio git, con la estructura de §8, en `C:\60_Observatorio_Rio_Piura\` (D01).
- `pipeline/config/stations.yml` tiene 14 estaciones: 6 del Piura, 6 del Chira y 2 de Tumbes como contexto. También 2 reservorios y 3 puntos para avisos meteorológicos.
- `python pipeline/run.py` genera un `data/latest.json` válido con todas las estaciones. La primera corrida real (16:25) dio 14/14 estaciones, 1 074 lecturas, 1 aviso hidrológico, 2 avisos meteorológicos y los datos de Poechos y San Lorenzo.

**Fase 1 (mínimo útil): hecha en local; la publicación se documenta abajo.**
- Sitio en `site/`:
  - una frase en lenguaje llano por río;
  - una franja de estado por río;
  - tarjetas en orden de tránsito, con un hueco explícito para el Bajo Piura;
  - hidrograma de 72 h con umbrales, cursor y tabla;
  - avisos hidrológicos y meteorológicos con su texto oficial;
  - un bloque "Qué significa para el Bajo Piura", los reservorios y un botón para compartir por WhatsApp;
  - el pie con las fuentes y la hora de la última consulta.
- Páginas `glosario.html` y `estado.html` (estado de las fuentes).
- `data/boletin.txt` según la plantilla de §10, más `data/boletin.png` (1080 × 1350).
- Workflow `fetch.yml` con cron horario (minuto 20), commit de `data/` y despliegue en Pages; `tests.yml`.
- Se revisó a 360 px sin desborde horizontal. Se corrigieron el padding del encabezado, el ancho del gráfico y el signo "−0".

**Fase 2 (robustez), adelantada en parte:**
- Archivo histórico en `data/history/YYYY-MM/{código}.csv`, con recuperación hacia atrás (D12):
  - ene-may 2026 para las estaciones clave;
  - feb-abr 2023 (ciclón Yaku) para Ñácara, Tambogrande y el Chira;
  - set-nov 2026 para todas.
- Degradación: si una fuente falla, se usa lo archivado y se marca `from_cache`. Los datos con más de 3 h se marcan `stale` y la página muestra un aviso. Si falla el JSON, la página usa la copia guardada en el teléfono. Si falla el JavaScript, se ve el boletín de texto que viene insertado en el HTML.
- Fuentes nuevas integradas:
  - informe diario del PECHP (Sánchez Cerro y Poechos: volumen, cota y descarga), con su certificado intermedio (D26);
  - avisos de lluvia "próximos" que alcanzan a Piura (D27);
  - lluvia horaria en 8 estaciones de la cuenca alta y lluvia diaria de ayer en Piura (D28).
- Cortacircuito por servidor caído, probado con una caída total simulada (D21).
- 26 tests: umbrales, tendencia, parseo de la API y del PECHP, archivo, formato de números, esquema, boletín, tiempos de llegada y cortacircuito.

**Fase 3 (traducibilidad), avances:**
- Investigaciones documentales terminadas:
  - `docs/benchmarks.md`: 19 sistemas;
  - `docs/impactos-historicos.md`: 1925-2023, con 34 máximos con fuente;
  - `docs/tiempos-transito.md`;
  - `docs/fuentes-pendientes.md`;
  - `docs/acciones-contactos.md`.
- Capa 1: una frase en lenguaje llano por río; comparación con el máximo de la temporada actual y de la anterior; vista de temporada.
- Capa 2: `impactos.html`, con declaraciones de impacto por zona, en borrador para revisión (D23).
- Capa 3: hora estimada de llegada a la ciudad desde Ñácara y Tambogrande, con tramos curados (D25). `analysis/tiempos_transito.R` hace la estimación empírica.
- Capa 4: teléfonos de emergencia nacionales verificados, en el sitio y en el boletín.

### Hallazgos que importan

1. **La API de SENAMHI sí devuelve histórico** si se le pasa una fecha pasada. Ñácara tiene datos horarios desde al menos 2023. Eguiguren, solo desde 2026.
2. **Ñácara → ciudad: la cifra de "8-12 h" de CLAUDE.md no tiene fuente oficial.** Solo aparece en una nota de prensa de 2023. Las demás cifras:
   - aviso SENAMHI 089-2019: 24 h;
   - jefe zonal de SENAMHI en Andina (feb-2026): ~36 h;
   - picos emparejados en las crecidas de 2026: mediana de 21 h en 11 crecidas (rango intercuartil 18,5-28,5 h); la correlación cruzada da 19 h.

   El sitio usa ahora 18-31 h (estimación del observatorio) y 24 h (aviso SENAMHI 2019). Hay que validarlo con SENAMHI DZ01. Detalle en `docs/tiempos-transito.md` y `analysis/output/transito_resumen.md`.
3. **Marzo de 2026:** Tambogrande llegó a 1 177 m³/s el 14-mar a las 07:00 (por encima del umbral naranja, 1 100). Eguiguren llegó a 997 m³/s el 14-mar a las 21:00 (amarillo).
4. **26-27 de noviembre de 2026:**
   - La Ardilla (Chira, entrada a Poechos) llegó a 2 465 m³/s (umbral rojo: 1 798).
   - Alamor llegó a 728 m³/s (rojo: 423).
   - El Tigre y Cabo Inga (Tumbes) pasaron los 2 000 m³/s (rojo: 1 000).
   - Simón Rodríguez llegó a 1 932 m³/s el 28-nov a las 11:00.
5. **El estado del mapa de SENAMHI no siempre coincide con sus umbrales.** El Tigre marcó 684 m³/s con NORMAL y un umbral amarillo de 600 (D08).
6. **Las estaciones tienen huecos grandes** (`analysis/output/completitud.md`):
   - ningún mes pasa del 93 % de horas con dato;
   - Tambogrande ronda el 45-65 %;
   - Ñácara y Eguiguren no tienen ningún dato en setiembre de 2026;
   - Ñácara tiene solo el 13 % en octubre.

   Dos de las tres estaciones clave del río Piura fallaron justo antes de la temporada. Es un tema para conversar con SENAMHI DZ01.
7. **CLAUDE.md §10 tiene un error de cálculo.** 1 000 m³/s son 24 piscinas olímpicas por minuto, no 400 (D18).

### Qué quedó pendiente o roto

- **Sin publicar.** El sistema de permisos bloqueó la creación del repositorio público en GitHub (D24). Los pasos están en `docs/publicar.md`. Con eso, la Fase 1 no cumple todavía su criterio de "hecho" (URL pública con datos de la última hora).
- **No se probó si SENAMHI responde desde GitHub Actions.** Si no responde, el plan B es `pipeline/actualizar_local.ps1`.
- **Fuentes sin integrar** (detalle en `docs/fuentes-pendientes.md`):
  - GloFAS vía Open-Meteo: ya se evaluó (D29). En el Piura sigue el ritmo de las crecidas (correlación 0,88-0,92, acierta el día del pico), pero las cifras están sesgadas; en el Chira no sirve. Se mostraría solo como señal de tendencia, en la Fase 3;
  - Google Flood Hub: pide una clave por lista de espera;
  - API oficial de interoperabilidad de SENAMHI: pide apikey e IP registrada;
  - INAMHI (Ecuador): datos bloqueados;
  - escenarios por distrito de CENEPRED.
- **Capa 4 incompleta:**
  - el COER Piura no publica un teléfono propio verificado;
  - solo 5 de 22 municipalidades publican un número de Defensa Civil;
  - no hay rutas de evacuación oficiales publicadas;
  - los albergues que figuran en planes municipales no están confirmados como habilitados.

  Nada de eso se publica sin confirmar (`docs/acciones-contactos.md`).
- **La capa WFS de avisos hidrológicos puede quedar vacía sin dar error.** A las 18:06 devolvió 0 avisos y a las 18:20 otra vez el N.° 1754. Hoy el sitio muestra "sin avisos" cuando la capa viene vacía. Pendiente: contrastar con otra ruta (p. ej. la web de avisos de SENAMHI) antes de decir "ninguno".
- **Contexto diario (`type=DAILY`):** solo se consulta entre las 04:00 y las 06:59, así que todavía no hay caché.
- **Para revisar antes de publicar:** la página `impactos.html` (borrador de la capa 2) y la estimación empírica de tiempos de tránsito.

### Decisiones que necesita Luis

1. Si publicar, con qué nombre y en qué hosting (§12; `docs/publicar.md`).
2. Contacto público para el User-Agent y el pie de página (§12).
3. Si se confirma Python para el pipeline y Tumbes como contexto (D02, D03).
4. Si se valida y publica `impactos.html` (D23).
5. Si se le pide a SENAMHI DZ01 su tiempo de tránsito oficial Ñácara → ciudad. La cifra de 8-12 h no tiene fuente; en 2026 se observaron 21 h de mediana. Es una buena entrada para la conversación con DZ01 (Fase 4), junto con los huecos de las estaciones (hallazgo 6).
6. Si se pide acceso a la API oficial de SENAMHI (apikey) y a Google Flood Forecasting (§12).
7. Si se llama a los números de emergencia antes de publicarlos, como recomienda `docs/acciones-contactos.md`.
8. Si se corrige CLAUDE.md: en §10, son 24 piscinas por minuto y no 400 (D18); en §5 y §10, se retira la cifra de 8-12 h (D25). Hecho el 10-dic-2026 (D53).

### Cierre de sesión (18:20)

- **Commits:** unos 50 en `main`, sin coautoría de Claude (regla de Luis). No hay remoto: nada se subió a internet.
- **Tests:** 26, pasan (`python -m pytest`).
- **Datos:** el archivo horario cubre feb-abr 2023, ene-may 2026 y set-nov 2026 en 14 estaciones de caudal y nivel, más la lluvia horaria desde hoy. Primer informe del PECHP archivado (27-nov).
- **Peso de la página inicial:** ~30 KB comprimidos.
- **Última corrida en vivo:** todas las fuentes OK. El Chira sigue en ROJO en Amotape (1 645 m³/s a las 18:00, bajando), con el aviso hidrológico N.° 1754 vigente. El río Piura está en NORMAL (~500 m³/s, bajando). SENAMHI emitió el aviso N.° 490 de lluvias de nivel extremo para la costa norte, del 30-nov al 2-dic.
- **Ciclo local:** el pipeline corre en este laptop a las 18:20 y a las 19:20, sin commits, mientras dure la sesión de Claude Code. Para ver el sitio:

  ```bash
  python pipeline/build_site.py
  python -m http.server -d dist 8000
  ```
- **Qué sigue:** publicar (`docs/publicar.md`), revisar `impactos.html`, confirmar los teléfonos, y llevar a SENAMHI DZ01 el tiempo de tránsito y los huecos de las estaciones.

## 2026-11-28 (sábado), 19:00-20:00 — sesión 1, continuación: auditoría

Luis pidió auditar el proyecto con agentes. Seis auditores revisaron desarrollo, experiencia de usuario, relevancia, rigor, metodología y redacción, sin modificar archivos. Se corrigió lo grave y lo alto. El detalle está en `docs/auditoria-2026-11-28.md`, y las decisiones, en D29 (corrección) y D31-D35.

Lo principal:
- el pipeline ya no se cae por un dato raro;
- las horas de llegada son más anchas y solo aparecen cuando hay subida;
- la tendencia usa 6 h;
- los desbordes del Chira de 2023 quedaron asociados al caudal real del momento del daño;
- la página y el boletín empiezan por el Bajo Piura;
- hay un bloque "Qué hacer" con citas oficiales.

Tests: 32, todos pasan.

Quedó sin hacer: repetir la recuperación histórica con pasos de 60 h para llenar los huecos de madrugada. Son unas 600 consultas en serie, una cada 3 s, y no se lanzó para no cargar a SENAMHI ni al equipo, que se quedó sin memoria durante la sesión. Comando, cuando Luis decida:

```bash
python pipeline/backfill.py --start 2026-01-01 --end 2026-05-31 --stations key --pace 3
python pipeline/backfill.py --start 2026-09-01 --stations key --pace 3
```

## 2026-11-29 (domingo) — página «Acerca del observatorio»

Nueva página `acerca.html` con la autoría y la explicación del proyecto (D38), enlazada desde el menú y el pie de la portada. Ajuste de alineación de las páginas internas en escritorio. Verificado a 390 y 1280 px; tests: 32, pasan. Revisión de estructura: cinco correcciones (D39), entre ellas la tendencia del glosario (decía 3 h; mide 6 h desde D33) y «Morropon» repetido en la lluvia diaria.

Página `rio.html` «Cómo funciona el río» (D40): dos esquemas (río Piura de la sierra al mar; Chira con Poechos y el canal Daniel Escobar), texto con fuentes oficiales comprobadas en los PDF y dos videos de instituciones públicas enlazados. Enlazada desde el menú, la franja Bajo Piura, las notas de lluvia y reservorios, y el pie. Verificado a 390 y 1280 px, en modo claro y oscuro, sin errores de JavaScript; tests: 32, pasan. Sin commit: había otra sesión abierta en el repo.

Bloque «Cómo leer esta página» en la portada (D41): cuatro pasos de la sierra al Bajo Piura y la nota de Poechos, con enlace a `rio.html`. Verificado a 390 y 1280 px, en modo claro y oscuro; los dos videos enlazados en `rio.html` existen (comprobado en YouTube). Tests: 32, pasan. Sin commit: siguen pendientes los cambios de D38-D40 de la otra sesión en los mismos archivos.

Revisión de centrado y alineación (D42): páginas internas en columna centrada, tabla de estaciones sin desborde, gráfico de detalle a todo el ancho, reservorios y PECHP repartidos por río. Verificado a 1536, 940 y 390 px en las seis páginas. Tests: 32, pasan. Sin commit (siguen pendientes D38-D41 en los mismos archivos).

## 2026-11-30 (lunes) — publicación en GitHub Pages

Commits de D38 a D42 hechos (la otra sesión no tocaba el repo desde la noche del 29). Repositorio público creado y sitio publicado: https://luiseduardovalverderamos.github.io/observatorio-rio-piura/ (D43). Las seis páginas, `data/latest.json`, el boletín y la imagen responden 200.

La primera corrida de Actions confirmó que SENAMHI no responde desde GitHub (tiempo de espera agotado en todas sus consultas). Se pasó al plan B: `fetch.yml` solo arma y publica con cada commit a `main`, y los datos se suben desde el laptop con `pipeline/actualizar_local.ps1`.

Luis aprobó «por ahora» la tarea horaria: quedó registrada en el Programador de tareas de Windows como `ObservatorioRioPiura` (minuto 20 de cada hora, también con batería; si el equipo estaba apagado, corre al encender). Solo funciona con el laptop encendido, con sesión iniciada y con internet. Para quitarla: `Unregister-ScheduledTask -TaskName "ObservatorioRioPiura"`.

## 2026-12-01 (martes) — comentarios de las primeras pruebas

Tres personas probaron el sitio publicado. Sus comentarios y lo que se hizo:

- «Muchos datos, veo todo de golpe»: portada corta y una página por tema (D44).
- «Me pierdo con nombres y zonas; un mapa»: mapa de estaciones con geometría de OpenStreetMap (D45).
- «No queda claro cuál es la capacidad de cada río»: barra de umbrales en cada río y sección «¿Cuánto aguanta el río?» en `rio.html` (D45).
- «El boletín, con bullets»: boletín en bloques con viñetas (D46).

Verificado con capturas a 1280 y 390 px, en claro y en oscuro: portada, las seis páginas nuevas y la sección nueva de `rio.html`. El enlace directo a una estación (`rios.html#e-…`) se comprobó leyendo el DOM. Tests: 33, pasan (uno nuevo arma el sitio y comprueba la cabecera, el pie y el mapa en todas las páginas).

Sin probar a mano: tocar las estaciones del mapa en un teléfono real y el cursor de los gráficos.

Queda igual: un rótulo del mapa (Chulucanas) va a la izquierda de su punto por falta de espacio.

## 2026-12-04 (viernes) — pulido

Luis pidió agentes para el frontend y el backend, y pulir tonos, pie, utilidad y textos (D47). Las revisiones de diseño y de textos se aplicaron; la técnica del frontend se cortó por el límite de uso; la del backend se relanzó en la rama `pulido-backend`.

Verificado con capturas a 1280 y 390 px: portada, Ríos, Bajo Piura, Avisos, Lluvia, Poechos, Qué hacer, Estado e impactos; boletín e imagen generados con los datos del día. Tests: 33, pasan.

Visto de paso: la consulta de lluvia diaria de SENAMHI respondió HTTP 404 en las últimas corridas; el sitio muestra la del 2 dic, con su fecha.

Misma mañana. A las 07:20 la corrida horaria se cayó: el cambio de texto del 119 en `contacts.yml` dejó dos puntos sin comillas. Se corrigió a las 07:24 (317f249); el agente de backend lo detectó y agregó un test que lee todos los YAML. Se fusionó la rama `pulido-backend` (D48) y se aplicaron los hallazgos altos y medios de la revisión técnica del sitio. Verificado: 53 tests, publicación con las acciones nuevas y capturas a 1280 y 390 px.

## 2026-12-05 (sábado) — páginas más claras

Luis leyó Ríos, Bajo Piura, Lluvia y Poechos y pidió ordenarlas y simplificarlas (D49). Se trabajó en la rama `paginas-claras`, en una copia aparte del repositorio; `main` no se tocó.

Hecho: resumen de los ríos al inicio de Ríos y un gráfico por río; «Sin dato reciente» y «Sin umbral» con la misma regla en todo el sitio; mapa propio del Bajo Piura; lluvia por zona, con lo que implica; Poechos sin la tabla del PECHP. Una sola consulta a Overpass: overpass-api.de respondió 502 y se usó el servidor alterno.

Verificado en la primera versión: 54 tests; capturas a 1280 y 360 px de las cuatro páginas y la portada, en modo claro y oscuro; sin errores en la consola. La prueba con los datos corridos 5 horas hacia atrás se hizo antes del código final y ya no vale (ver abajo).

Misma tarde. Una revisión independiente encontró un error crítico: con la primera versión, una estación que se cortaba en amarillo, naranja o rojo pasaba a gris, y el río podía salir «NORMAL» con Eguiguren cortado en rojo. Se corrigió con la regla asimétrica de D49 y se aplicaron los demás hallazgos (acceso a Ríos con todo viejo, «HOY» con datos de 24 h en «Qué pasó en cada zona», avisos de SENAMHI en Ríos, reintento sin conexión, boletín e imagen, Porculla, textos, mapa del Bajo Piura a 360 px). Quedan sin hacer B12, S3 y S4 de la revisión.

Verificado en la segunda ronda: 59 tests; casos en Node con un DOM mínimo (Eguiguren cortado en rojo a las 05:00, Ñácara cortada en naranja, todo 5 horas viejo, todo normal con estaciones viejas, lluvia en cero, sin conexión con la página abierta); capturas de esos escenarios a 1280 y 360 px sobre una copia armada del sitio, con los datos alterados solo en esa copia; sin errores en la consola en seis páginas. El mapa de la portada sigue idéntico.

Tercera ronda, misma tarde. La revisión confirmó el arreglo y pidió más: el color de un último dato no caducaba (podía quedar 72 horas); los avisos se emparejaban solo por nombre y con el primero que aparecía; el boletín no daba la hora de llegada de una estación normal cortada mientras subía; la imagen no distinguía un rojo viejo; la leyenda del mapa usaba el punteado para dos cosas; la tabla de umbrales marcaba el rojo viejo como actual. Se agregó el plazo de D49 (24 horas o el fin de la ventana de llegada, pendiente de Luis) y se corrigió lo demás. Verificado: 63 tests; casos en Node para los avisos (dos avisos de La Ardilla, «SAN PEDRO» del Tumbes, «TAMBO GRANDE») y para el plazo (Ñácara cortada hace 20, 30 y 50 horas; Tambogrande cortada en amarillo con su ventana ya terminada); capturas del caso vencido y del mapa a 360 px.

Queda: las decisiones pendientes de D49 y probar el mapa del Bajo Piura en un teléfono real.

## 2026-12-05 (sábado) — pestaña «Reportar», rama `reportar`

Luis eligió el canal y el enfoque del reporte ciudadano (D50): formulario anónimo propio con un Cloudflare Worker, registro revisado dos veces al día, fotos publicadas tras revisión y apertura cuando esté todo listo. Se construyó en un worktree aparte (`C:\60_wt\reportar`), sin tocar la copia principal. Otra rama (`paginas-claras`) trabajaba al mismo tiempo en otras páginas.

Hecho: `site/reportar.html` y `site/js/reportar.js`; el Worker en `worker/` con su página de moderación y su guía (`worker/README.md`); `pipeline/sources/reportes.py`, enganchado al final de `run.py`; `pipeline/config/reportes.yml` con `abierto: false`; `build_site.py` arma la página y solo la enlaza si está abierta; `docs/reporte-ciudadano.md`; `data/schema.md` §4.

Verificado:
- Tests: Python, 69 (antes 53); Worker, 43 con `node --test`.
- Sitio armado y servido en local; capturas de `reportar.html` a 360 y 1280 px, en claro y en oscuro. Las capturas a 360 px se tomaron con Chrome por el protocolo de depuración y el ancho emulado: con `--window-size=360`, Chrome sin ventana arma la página más ancha y la recorta.
- Prueba de punta a punta con el Worker corriendo en local sobre los mismos dobles de los tests: errores del formulario con resumen y foco; ubicación redondeada a -5,270; -80,680; foto con EXIF reducida a 1 280 px y sin metadatos; envío con código; envío sin señal guardado en el teléfono y reenviado solo al volver la señal; moderación en el celular (aprobar foto, corregir lugar y texto, publicar); el pipeline bajó lo publicado y escribió el CSV, `recientes.json` y la foto limpia, que la página mostró.

Queda: lo que necesita Luis para abrir (cuenta, despliegue, claves, contacto para borrados, ANPD, fecha de borrado; `docs/reporte-ciudadano.md` §8). Sin probar: el Worker en Cloudflare real, Turnstile real y un teléfono real con 3G. Al fusionar con `paginas-claras` puede haber choques simples en `style.css` (bloque nuevo al final), `docs/decisiones.md` (D49 y D50 al final) y esta bitácora.

Misma tarde. Una revisión independiente de seguridad y privacidad probó la rama con fotos y respuestas hechas a propósito. No hubo hallazgos críticos; se corrigieron 2 altos, 9 medios y 17 bajos, un commit por idea (detalle en D50). Los cambios de fondo: las fotos ya no van a git (las sirve el Worker); la huella de la conexión es HMAC con una clave secreta fuera de la base, por hora entera; Turnstile es obligatorio; solo JPEG de hasta 4 096 px; un reintento no duplica el reporte; el pipeline separa por temporada y sobrevive a una foto «bomba»; la página es más corta y dice la verdad sobre el historial público y las copias de respaldo.

Verificado después de las correcciones:
- Tests: Python, 88; Worker, 53. Se sumaron como tests las pruebas del revisor que valían: la foto con estructura de teléfono (EXIF, XMP, IPTC, ICC, comentario, MPF, segunda imagen), la cabecera de 60 000 px, el PNG bomba, las respuestas ilegibles del Worker, la huella que no se puede rehacer sin la clave, IPv6 /64 y el cambio de temporada.
- Punta a punta con el Worker local: formulario con código de seis caracteres, borrador sin señal reenviado al volver, moderación, pipeline con la foto servida por el Worker (no copiada al sitio) y «Foto no disponible» al rechazarla. La página mide 6 307 px a 360 px (antes, 9 020).
- `actions/setup-node@v7` existe (etiqueta `v7`; última, v7.2.0).

Nota: la herramienta de escritura del agente convertía los escapes `​…` de los fuentes en caracteres invisibles reales; se reescribieron por su código y un test lo vigila.

## 2026-12-05 (sábado) — rediseño de la presentación, rama `rediseno`

Luis pidió rediseñar `site/` sin tocar datos, umbrales, horas, boletín ni avisos legales, y aprobó la maqueta («me gusta, hazlo»). Se trabajó en un worktree aparte (`C:\60_wt\rediseno`), sin tocar la copia principal, donde la tarea horaria hace commit y push. Detalle en D51.

Hecho:
- Dependencias autoalojadas en `site/vendor/`, con versión y licencia: Inter 5.1.0 (fontsource, latino), uPlot 1.6.31, MapLibre GL JS 4.7.1 y la licencia de Lucide 0.460.0. Se revisó cada archivo (tamaño y encabezado de licencia); no se ejecutó nada bajado.
- `analysis/mapa/build_map.py` arma el mapa liviano de la portada (`site/_inc/mapa-base.html`) y su GeoJSON para MapLibre (`site/geo/cuencas.json`). Sale el mapa viejo de la portada (`mapa.svg`).
- Reglas y formato compartidos movidos de `app.js` a `comun.js`, sin cambiar su lógica.
- Sistema de diseño en todas las páginas: barra superior compartida con «EN VIVO», «Qué hacer y teléfonos», modo oscuro y menú «Más»; tipografía, colores, etiquetas de estado con ícono; `head.html` e `icons.svg` como piezas compartidas.
- Portada nueva (`index.html`, `principal.js`, `mapa-interactivo.js`): mapa a pantalla completa, panel o hoja inferior, resumen, panel de estación con uPlot, «Cómo afecta este nivel a la zona», qué hacer, compartir y aviso legal.

Verificado:
- Tests: Python, 98; Worker, 53.
- Sitio armado en una carpeta temporal y servido en local. Capturas con Chrome sin ventana (por el protocolo de depuración, para emular 390 y 360 px y el modo oscuro): portada y estación (Eguiguren y Simón Rodríguez) a 1440×900 y 390×844, en claro y oscuro; 360 px sin desborde horizontal con los datos del día (con datos viejos sí había desborde: ver abajo); skeleton con conexión lenta; datos viejos con una copia alterada de `latest.json` solo en la carpeta de salida; Lista de estaciones, Bajo Piura, Qué pasó en cada zona y Qué hacer.
- MapLibre cargó con SwiftShader (WebGL por software) y dibujó la geometría propia; con WebGL apagado queda el mapa SVG y todo funciona. Dos errores encontrados y corregidos en el camino: el CSS de MapLibre dejaba su contenedor con alto 0, y el límite del mapa forzaba el zoom en pantallas altas de celular.
- Flujo: abrir una estación desde la lista pone `#estacion=…` y lleva el foco al título; Escape vuelve al resumen y el foco a la fila; Atrás cierra la estación; `#e-…` se convierte en `#estacion=…`; la hoja va de media a completa y a asomada con el teclado; el modo oscuro se guarda.
- Carga inicial de la portada: 154 KB comprimidos (límite: 200 KB); después de la revisión, 134 KB.

Queda: probar MapLibre con WebGL real, la capa de teselas de OpenStreetMap y un teléfono con 3G; revisar con lector de pantalla; las decisiones de D51 para Luis. No se hizo push ni merge.

Misma tarde. Una revisión independiente de la rama `rediseno` no encontró críticos y marcó 4 altos, 4 medios y 11 bajos (detalle en D51). Se corrigió todo, un commit por idea:
- Altos: las etiquetas de estado se salían de su tarjeta con datos viejos (el panel medía 451 px a 360); «EN VIVO» seguía con pulso aunque ninguna estación tuviera dato reciente o se mostrara la copia guardada (ahora «SIN DATO RECIENTE» o «DATO GUARDADO»); la escala citaba avisos de otro río como texto de SENAMHI para los umbrales de Eguiguren (el naranja era de Cabo Inga, en el Tumbes); en el celular, las tarjetas de río no decían la hora del dato ni el aviso.
- Medios: vuelven a la portada los umbrales de cada río y la nota del rojo, que habían salido sin registrarlo; «No oficial» bajo la marca en el celular; el lienzo de MapLibre ya no toma el foco; las tarjetas de río sin `aria-label`.
- Bajos y sugerencias aceptadas: los detalles de la escala, la fila y las 24 horas; «Ir al contenido»; foco y desplegables al llegar un dato nuevo; «Copiar texto» sin JavaScript; código muerto en `lineChart`; el recuadro de alerta; el contraste del amarillo; la unión de frases del Bajo Piura; MapLibre solo con 4G informada o a pedido; uPlot al abrir la primera estación; `latest.json` pedido desde el `<head>`; la nota de rango normal; la unidad de la escala; la ciudad primero en Eguiguren.

Verificado después de las correcciones:
- Tests: Python, 98; Worker, 53.
- Con las herramientas y las variantes de datos del revisor (con la hora corrida a la de la prueba): sin desborde horizontal del documento ni del panel en seis variantes, a 360, 390, 1024 y 1440 px, en el resumen y en siete estaciones; textos de la escala, de las 24 horas y de la fila revisados uno por uno; dato nuevo con la estación abierta (el foco sigue en «Copiar texto» y los desplegables quedan abiertos); «Ir al contenido»; copia guardada sin conexión («DATO GUARDADO»); lienzo de MapLibre con `tabindex="-1"`. Capturas a 390 y 1440 px, en claro y oscuro, con datos normales y viejos. Consola sin errores.
- Carga inicial: 134 KB comprimidos.

Nota: para separar en commits de una idea los arreglos que compartían archivo, los bloques del diff se pasaron al índice uno por uno con un script del scratchpad. Un primer intento con `git apply --unidiff-zero` de varios bloques a la vez corrió algunos de lugar; esos commits locales se rehicieron antes de seguir.


## 2026-12-05 (sábado, noche) — jerarquía de la portada y arreglo del hidrograma, rama `jerarquia`

Luis pidió diez cambios de presentación, sin tocar datos ni umbrales (detalle en D52). Primero, el error del hidrograma en Android: los números de los ejes salían gigantes y cortados porque la letra se multiplicaba dos veces por la densidad de la pantalla. Se reprodujo con emulación de Galaxy S8 (DPR 4) y se corrigió; hay capturas antes y después. Después, tres ramas en paralelo (panel, mapa y navegación), unidas en `jerarquia` sin conflictos de texto, más dos ajustes del coordinador (nombres de «Gráficos por río» en el panel y la hora en un renglón en el celular).

Una revisión independiente marcó 2 altos (los dos en el titular), 3 medios y 9 bajos. Se corrigieron todos salvo tres menores anotados en D52.

Verificado: Python 102 tests; titular en 13 escenarios; capturas a 360, 412 (DPR 2,625) y 1440 px, claro y oscuro; carga inicial de la portada 148 KB comprimidos.

Queda: probar en un Android real y en un teléfono los gestos del mapa; las decisiones de D52 para Luis. No se hizo push ni merge a main.

## 2026-12-10 (jueves) — revisión integral y correcciones, rama `mejoras`

Luis preguntó si convenía pasar el sitio a React. La respuesta fue que no: va contra el principio 4 de CLAUDE.md, sumaría unos 45 KB y no resuelve lo difícil (MapLibre y uPlot); se propuso partir `principal.js` en módulos si hace falta. Después pidió revisar todo el proyecto y corregir lo encontrado (detalle en D53).

Lo más grave no era de diseño sino de confianza en el dato: una respuesta vacía de la capa de avisos hacía decir al sitio que SENAMHI no tenía aviso con el Chira en rojo; un valor trabado en Tambogrande mandaba el naranja del río Piura; SENAMHI corrigió un 25 % el 9-dic de Eguiguren sin que nadie se enterara; y desde el 30-nov ninguna noche hubo datos entre la 1 y las 5 porque el laptop duerme.

Cinco ramas en paralelo (`mej-datos`, `mej-ahora`, `mej-graficos`, `mej-entender`, `mej-tecnico`) unidas en `mejoras`. La revisión independiente marcó 2 altos y 7 medios; se corrigieron, y se volvió atrás el tope nuevo de valores imposibles.

Verificado: Python 178 tests, JavaScript 99; 13 páginas en tres anchos, claro y oscuro; carga inicial de la portada 147 KB comprimidos.

Queda: la decisión de Luis sobre la tarea de Windows y la energía del laptop; correr `pipeline/seed_runs.py` en el repositorio principal después de publicar; las confirmaciones de D53.

Misma tarde: la página de Lluvia se reordenó (D54). Luis no veía si 23 mm era mucho; ahora cada estación lleva la calificación de SENAMHI (lluvioso, muy lluvioso, extremadamente lluvioso, por percentiles de esa misma estación) explicada en días de cada 100, la lluvia por hora lleva la intensidad de AEMET y arriba va un resumen del día y de la última hora.

Al final de la tarde: la lluvia pasó a un mapa de puntos por estación (D55), al estilo del BoM australiano, después de revisar MeteoSwiss, KMI, KNMI, DWD, Yr, Met Office y SMHI. Las coordenadas de las estaciones salieron de una sola consulta al catálogo de SENAMHI.

Noche: Luis pidió nubes en vez de puntos y explicar primero dónde se mide. Tras una revisión de servicios y estudios (D56), la página de Lluvia abre con la red de estaciones y sigue con un mapa de nubes con gotas, encuadre fijo del departamento y botones por zona.

## 2026-12-13 (domingo) — boletín de WhatsApp, rama `boletin`

Se publicó la página de Lluvia con nubes (D56) después de que Luis la revisara en local. Luego se rehízo el boletín de WhatsApp, línea por línea con Luis (D57): el veredicto en la segunda línea con las mismas reglas que el titular del sitio, cada cifra con su unidad, «casi en amarillo», la base de cada hora de llegada, Poechos solo con un informe del día y un pie de tres líneas.

## 2026-12-13 al 15 (domingo a martes) — pie, barra y Bajo Piura

Se publicaron el pie del boletín en tres párrafos, el pie del sitio compacto en el azul de la marca (Luis eligió entre tres versiones), una línea azul bajo la barra de arriba, y el rediseño de Bajo Piura (D58) después de aprobar un mockup en dos rondas. Quedan pendientes de Luis: probar el ancho del boletín en WhatsApp, las quebradas de SENAMHI en Lluvia (evaluadas: 249 quebradas con aviso en Piura el 13-dic) y probar SENAMHI desde su servidor de Oracle.

## 2026-12-15 (martes, tarde) — quebradas, rama `quebradas`

Se publicaron los ajustes finales de Bajo Piura (merge `194a617`). Luis pidió quebradas en el bloque de lluvia con una propuesta propia. Se evaluó contra la del 13-dic y Luis aprobó lo recomendado y la maqueta. La página nueva `quebradas.html` usa el aviso de activación de quebradas de SENAMHI, sin reglas propias (D59). Se trabajó en un worktree aparte (`C:\60_wt\quebradas`), sin tocar `main`.

Una investigación documental (`docs/quebradas.md`) confirmó los colores de cada nivel y la vigencia: 24 horas desde las 13:00. También encontró que el aviso no marcó zonas en la ciudad ni en el Bajo Piura en ninguno de los días revisados. Por eso la página lleva una nota fija y ya no dice «ninguna».

Verificado:
- Tests: Python 239 (antes 222) y JavaScript 160 (antes 153).
- El sitio armado con el aviso real del 15-dic (7 zonas) y el del 13-dic (249 zonas) en una copia aparte. Capturas a 360 y 1440 px, en claro y en oscuro, sin desplazamiento horizontal.
- La capa de la portada y el recuadro de Lluvia, comprobados con el aviso del 13-dic.

Queda: que Luis lo revise en local antes de publicar, y lo pendiente de D59.

## 2026-12-15 (martes, noche) — paquete de diseño, fase A, rama `paquete`

Luis pidió un paquete de 19 puntos. La fase A hizo el diseño general (puntos 15 a 18) y Lluvia y Quebradas (1 a 9), en un worktree aparte (`C:\60_wt\paquete`), sin tocar `main` ni consultar SENAMHI (D60). Todas las páginas, salvo la portada, tienen ahora el mismo contenedor (1 200 px y 1 360 desde una ventana de 1 440), la misma cabecera y el texto en unos 70 caracteres por línea. En las páginas de dos columnas, la más corta acompaña el desplazamiento.

Lluvia abre con un veredicto («Ahora: … Ayer: máximo … en …» y el aviso que rige), tiene un buscador de estaciones, días como «ayer, 14 dic», un rótulo cuando no llueve y el enlace `lluvia.html#zona=` para «Mi zona». Quebradas distingue «sin aviso vigente» de «no pudimos consultar», junta el veredicto en un bloque con la cita literal de INDECI y la nota fija, y su mapa tiene tooltip por zona. A pedido de Luis, las zonas de más de 3 km se dibujan también con su contorno: un campo nuevo en latest.json, 7,8 KB comprimidos más el día de 249 zonas.

Verificado:
- Tests: Python 243 (antes 239) y JavaScript 175 (antes 160).
- Capturas a 360, 1366 y 1920 px, en claro y en oscuro, sin desplazamiento horizontal ni errores de consola.

Queda: que Luis revise lo de D60 («Para que Luis confirme»), la línea de `outline` en `data/schema.md` y los contornos en la capa de la portada.

## 2026-12-15 (martes, noche) — «Mi zona», parte del pipeline, rama `mizona`

Luis aprobó «Mi zona»: buscar el distrito o el centro poblado y ver el río, la lluvia y los avisos que incluyen ese distrito. Esta rama deja los datos y la configuración (D61). La página y el buscador van aparte. Se trabajó en un worktree aparte (`C:\60_wt\mizona`), sin tocar `main` ni la carpeta donde corre la tarea horaria.

- Configuración: los 65 distritos de INEI simplificados (`distritos_piura.geojson`), 38 lugares con fuente por campo (`places.json`) y cuatro distritos más en la zona Bajo Chira de la lluvia.
- Cada aviso meteorológico guarda ahora sus mapas por día. El pipeline baja una sola vez cada mapa de aviso de lluvias de la capa `g_aviso:view_aviso`, solo los niveles 2 a 4 y solo lo que toca Piura. Lo cruza con los distritos y los lugares en Python puro: 0,06 s por mapa. La caché queda en `data/avisos/lluvia/`.
- `latest.json` lleva `rain_warning_areas`: por día, los avisos que cuentan (sin los reemplazados por una actualización) y el nivel de cada distrito y lugar. Con el aviso 519 pesa 0,8 KB comprimido.
- Sin consultas a SENAMHI desde esta rama: el cruce se probó con una respuesta real guardada del mapa 2 del aviso 519, que quedó recortada como fixture.

Verificado: Python 270 tests (antes 239), JavaScript 160; `run.py --offline` corre sin error.

Queda: lo pendiente de D61. Lo principal: ver en la primera corrida real que la API sigue dando `viewparams` en `maps[]`, y que un mapa no cambia después de emitido.

## 2026-12-16 (miércoles) — SENAMHI sin responder y vigilancia, rama `vigilancia-api`

La API de SENAMHI no responde desde las 19:20 del 15-dic, tampoco desde el laptop; el GeoServer y el PECHP sí. El sitio siguió publicándose cada hora con los caudales de las 18:20, y la vigilancia no avisó porque solo miraba la hora de `latest.json`. Ahora mira también la última consulta de caudales que respondió (D63). Aparte, de 21:21 a 06:17 el laptop estuvo dormido, como cada noche.

**Corrección (14:45).** No era una caída de SENAMHI: el laptop tenía una VPN activa. SENAMHI corta las conexiones que salen por servidores de fuera, como hace con GitHub (D43), y eso tumbó su API y también www.senamhi.gob.pe; el GeoServer filtra distinto y por eso respondía. Con la VPN apagada, la corrida de las 14:43 recuperó las 262 lecturas que faltaban. El correo de la vigilancia ahora pregunta primero por una VPN (D63).

## 2026-12-16 (miércoles) — «Mi zona», página y buscador, rama `paquete`

La sesión del 15-dic se cerró mientras un agente construía la página de «Mi zona», el buscador y la capa de distritos: el código estaba escrito, pero sin probar en el navegador, sin tests ni documentación, y sin commit. Se terminó en la misma rama (D62). Se armó el sitio con tres juegos de datos de prueba, sin consultar SENAMHI: el mapa real del aviso 519, niveles mixtos por provincia y un `latest.json` anterior a D61. Las capturas mostraron seis detalles, que se corrigieron: la nota del mapa fuera de lugar en el celular, la letra del mapa chico demasiado chica en Sullana, el color repetido en el mensaje de WhatsApp, el nombre repetido en los centros poblados, un enlace con el nombre de un archivo del repositorio y una nota que no valía en modo oscuro.

Una revisión independiente encontró dos problemas altos: la lluvia de ayer no encontraba las estaciones convencionales (Morropón y Castilla decían «sin dato») y la capa de distritos decía «sin aviso» cuando faltaba el mapa del día. Se corrigieron, junto con seis medios y seis bajos. Queda para Luis el Salitral de Morropón, que no está entre los lugares.

Verificado:
- Tests: Python 280 (antes 274) y JavaScript 201 (antes 175).
- Capturas de Mi zona, la portada (buscador y capa en los dos motores), Lluvia y Quebradas, de 360 a 1920 px, en claro y en oscuro, sin desplazamiento horizontal.

Queda: que Luis revise el paquete completo en local antes de publicar (D60 a D62) y lo pendiente de D62.

## 2026-12-16 (miércoles, tarde) — «Mi zona» fuera de la portada, rama `paquete`

Luis pidió sacar «Mi zona» de la portada y hacerla una página aparte, después de Quebradas, con filtro y gráficos. La maqueta estuvo en local a media mañana; al pedir que se publique, se pasó a `paquete` (D64): tablero con filtro, mapa de distritos y lista; ficha con semáforo y cuatro gráficos; archivo de lluvia diaria (`data/rain_days.json`) sembrado desde el historial. Sin buscador en la barra ni capa de distritos en la portada. Una revisión independiente encontró que el mapa y la franja de 3 días podían decir «sin aviso» donde no se sabe, que se callaba un aviso sin mapa que podía subir el nivel y que Enter abría otro lugar; corregido (D64). Tests: JavaScript 211, Python 297. Capturas a 360 y 1366 px, en claro y en oscuro, sin desplazamiento horizontal.

## 2026-12-17 (jueves) — avisos de lluvias por distrito arreglados y Quebradas, rama `quebradas2`

En la mañana, la primera corrida de D61 en vivo no calculó ningún nivel por distrito: SENAMHI dejó de traer `wmsParameters` en los mapas de sus avisos y el `viewparams` (`qry:519_1_2026`) quedó solo dentro de los enlaces de descarga. Mientras tanto, Mi zona decía «no se sabe» en todos los lugares. Se arregló en `main` (80acd11): el pipeline busca el `viewparams` también en esos enlaces. La corrida de las 10:14 calculó los 4 mapas: hoy el aviso 519 pone los 65 distritos en nivel 4; del 18 al 20, el 522 los reparte entre los niveles 2, 3 y 4.

Después, el rediseño de Quebradas que pidió Luis (D65): el veredicto primero; la forma de cada zona sobre los límites de los distritos, encuadrada en las zonas que rigen; las fichas con «Ver mi zona»; los niveles con nombre y la acción de SENAMHI; el aviso vencido como vencido, y el mapa interactivo con OpenStreetMap a pedido. El texto del nivel 3 («magnitud moderada») es de SENAMHI y no un error del pipeline. Capturas a 360, 1366 y 1920 px, en claro y en oscuro, con el aviso de hoy, sin aviso y con el aviso vencido simulado, y el mapa interactivo en Chrome sin ventana. Queda: que Luis lo revise antes de publicar.

## 2026-12-17 (jueves, tarde) — Lluvia rediseñada, rama `lluvia2`

Luis mandó un pedido de 20 puntos para la página de Lluvia y pidió un mockup antes de codificar. Dos puntos chocaban con los datos o con D64 y Luis los decidió:
- «Últimos 7 días» por día en vez de «Últimas 48 horas» por hora: la serie horaria tiene huecos, porque SENAMHI solo da la última hora y el laptop no corre de noche.
- Un botón «Mi zona» en la barra en vez del campo de búsqueda.

El mockup se aprobó y se implementó (D66): la semana por zona, coloreada por milímetros y con la calificación de SENAMHI aparte; las zonas sombreadas en el mapa; los rótulos sin pisarse; las homónimas numeradas; el veredicto en tres líneas, y el nuevo orden del menú en todas las páginas. El archivo de lluvia diaria guarda ahora la calificación y el distrito de cada estación.

## 2026-12-17 (jueves, tarde) — poda de Lluvia y el pie, rama `lluvia3`

Luis pidió podar la página de Lluvia: sin «Por zona», la tabla de la semana con el color como protagonista, una sola nota al final y una sola leyenda de calificación. Reportó además que el pie quedó angosto: venía de D60, que limitó el ancho de todos los párrafos y también el del pie. Hecho (D67). Capturas a 360 y 1366 px, en claro y en oscuro. En los datos, los días fuertes de la semana son el 10 y el 16; el pedido decía el 11 y el 16.

## 2026-12-17 (jueves, tarde) — «¿Cuánto aguanta el río?» a Cómo funciona el río, rama `capacidad`

Luis pidió quitar la sección de `impactos.html` y dejar sus dos ideas únicas en un párrafo de `rio.html#capacidad`: no hay cifra oficial y el rojo es «probable desborde»; diseño de 4 000 m³/s (ANA) frente a unos 2 000 (UDEP, 2023); sin cifra para el Chira. La cifra de CENEPRED para 1998 ya estaba en el detalle de las filas de 4 424. Los enlaces del glosario y de la portada apuntan al párrafo nuevo (D68).

## 2026-12-17 (jueves, tarde) — Cómo funciona el río como un río, rama `rio3`

Luis pidió rehacer `rio.html` con el concepto «la página es el río» (D69). El mockup v3 no estaba en el equipo; se construyó con la especificación. Se verificaron las altitudes: la ANA da 3 250 m para la naciente; SENAMHI, 91 m para Ñácara y 60 m para Tambogrande; el PNUD, 23 m para Sánchez Cerro. Tres no coinciden con el pedido. Hechos también la tarjeta para estados de WhatsApp y el guion de la nota de voz. Capturas a 360, 1366 y 1920 px, en claro y en oscuro, con datos reales y sin datos. Diff de contenido sin pérdidas. Pendiente: que Luis lo compare con su mockup y apruebe.

## 2026-12-17 (jueves, noche) — Qué pasó en cada zona por expediente, rama `impactos2`

Luis pidió rehacer `impactos.html` con su mockup (D70): datos en `data/impactos.json`, pestañas por zona, franja de escala, escala de filas plegables, pie único y CSV. Los campos nuevos se llenaron solo con lo escrito: quedaron vacíos el resultado de tres filas del Bajo Chira y la fecha de dos. Capturas a 1366 y 390 px. Pendiente: que Luis revise la clasificación de las 17 filas antes de publicar.

## 2026-12-17 (jueves, noche) — Acerca del observatorio, rama `acerca2`

Luis pidió rehacer `acerca.html` con sus textos (D71): una columna de 800 px, cuatro secciones, un bloque de dos columnas con lo oficial y lo calculado, y el nombre del autor enlazado en todo el sitio. El mockup no estaba en el equipo. Talara no tiene lugar en Mi zona, pero sí avisos de quebradas: queda en el texto. 577 palabras en el cuerpo (antes, 618).

## 2026-12-18 (viernes) — Gráficos por río por tiras, rama `rios2`

Luis pidió reestructurar `rios.html` (D72): pestañas por río, una tira por estación con su gráfico, la escala de 72 horas hasta el amarillo × 1,1, el periodo por río y el detalle sin gráfico. La cuenta distinta de estaciones sin dato reciente venía de tres cálculos (estaciones principales, con umbral, todas): ahora es uno. SENAMHI cambió los umbrales de Ñácara, Tambogrande y Eguiguren; se actualizó la copia de respaldo. En Impactos, dos filas de Tambogrande quedan sobre el rojo nuevo.

## 2026-12-18 (viernes, tarde) — Ancho de texto de las páginas de lectura, rama `lectura`

Luis pidió ajustar el ancho del texto en Acerca, Cómo funciona el río y Qué pasó en cada zona (D73): una clase `.prose-page` (17/18 px, párrafos a todo el ancho de su columna) y anchos por página. Medido en el navegador: todos los párrafos largos quedan entre 63 y 82 caracteres por línea.

## 2026-12-19 (sábado, tarde) — Lluvia por distrito, rama `lluviad`

Luis pidió rehacer `lluvia.html` por distrito con su mockup (D74): buscador de los 65 distritos con lo que espera SENAMHI (punteado) y lo que llovió ayer (sólido), mapa por nivel del aviso, lista de los distritos con estación y tabla por provincia. Sin zonas y sin lluvia por hora. De los tres avisos vigentes, solo el 522 es de lluvias; la vigencia sale de todos los de lluvias. 48 de los 65 distritos no tienen estación: la página muestra la más cercana con su distancia. Capturas a 1366 y 390 px con Catacaos (con estación) y Piura (sin estación).

## 2026-12-19 (sábado, tarde) — Quebradas hasta el centro poblado, rama `qccpp`

Luis pidió ampliar el aviso de quebradas hasta el centro poblado con las capas que SENAMHI ya publica (D75). Ahora seis capas más del GeoServer van a `data/quebradas.json` (67 KB comprimido), con la comprobación de fechas y totales, que coincidió (92, 638 y 149 centros poblados por nivel). Las capitales de distrito salen de la capa de INEI del mismo GeoServer. La página sigue el mockup v2: ficha por distrito con su mapa, tabla y «También dentro de las zonas». Mi zona y el mensaje nombran hasta tres centros poblados. Capturas a 1366 y 390 px de Marcavelica y Ayabaca.

## 2026-12-19 (sábado, noche) — D75 publicado; arreglo de la tabla en el teléfono

Con el OK de Luis se publicó D75 (merge `efa2fb1`). En la captura del sitio publicado a 390 px, las columnas de habitantes y viviendas de la tabla de centros poblados quedaban pegadas («214» y «71» se leían «21471»). Arreglo solo de CSS: margen a la izquierda de las cifras y, en pantallas angostas, anchos fijos para que las dos mitades de la tabla alineen sus columnas.

## 2026-12-20 (domingo, noche) — Arreglos de la auditoría del 20-dic, rama `audit`

Luis pidió los arreglos de la auditoría del 20-dic (D76). El documento de la auditoría no llegó al equipo; se trabajó con la lista del pedido. Hechos, cada uno con su prueba: quebradas con el aviso vencido sin consulta posterior (A1, A2), vigencia de los avisos de lluvia contra el reloj (A3), el titular con la tendencia compuesta, el aviso de lluvias y la subida de Eguiguren (A4), la edad del dato en el WhatsApp de la portada (A5), el recuadro de datos desactualizados en Lluvia y Quebradas y el título de la lluvia de ayer con su fecha (A6), tres de los diez arreglos C, la comprobación de la respuesta de SENAMHI (B3), `que-hacer.html` en el service worker (D2), la documentación de cómo se actualiza hoy el sitio y el script de Linux sin activar. Quedan los otros siete C y la sección E, que dependen del documento.

## 2026-12-20 (domingo, noche) — Auditoría del 20-dic: el documento y C4 a C10

Luis pasó el documento de la auditoría (`docs/auditoria-2026-12-20.md`). Con él se completaron C4 a C10 (niveles de cada aviso en Bajo Piura, la parte del distrito en palabras, «sin aviso por ahora», la misma distancia en Lluvia y Mi zona, el umbral siguiente en Mi zona, la base de la llegada que nombra su ventana y la opción «no figura en el aviso» en Quebradas), Mi zona pasó a la regla de vigencia contra el reloj (A3), la línea de «Distrito por distrito» de Lluvia lleva la fecha (A6) y el aviso de estaciones nombra las mismas que cuenta el resumen (C3). Nada de la sección E cambió.

## 2026-12-21 (lunes) — Pulido tras la auditoría (D77)

Luis aprobó cerrar lo pendiente de la auditoría que es poco trabajo. Hechos, cada uno con su prueba: la guía ya no promete datos cada hora (B1), la vigilancia falla si `latest.json` no se lee dos veces seguidas (B2), un error del boletín no frena la corrida y los avisos de ríos sin respuesta hace 6 horas se dicen como los de la última consulta (B4), Glosario y Fuentes en el menú y alerta y alarma en Qué hacer (C11), el titular escrito en el HTML de la portada (D1), la barra de arriba con letra grande (D3), las tablas con teclado (D5), `quebradas.json` solo en la ficha de Mi zona (D7), el buscador de Lluvia, la página 404, la lista vacía de reportes y los 38 lugares de Mi zona. Quedan D4, D6, D8, la publicación sin pruebas de `fetch.yml`, el aviso por teléfono de B2 y el equipo siempre encendido de B1, que es de Luis: con el cargador puesto la laptop se suspende tras 5 horas sin uso y la tarea no la despierta (en los 7 días al 21-dic hubo datos en la mitad de las horas, con un corte de 9 a 16 horas cada noche).

## 2026-12-21 (lunes, tarde) — El resto de la auditoría (D78)

Con el OK de Luis se cambió la energía del laptop (sin suspensión con el cargador puesto; la tarea puede despertarlo). En código: el latido para Healthchecks.io (falta que Luis cree la cuenta y pase la dirección), `fetch.yml` prueba el código desde la última publicación buena, el nivel 4 con cuadriculado en los mapas, los rótulos de Quebradas a 11 px en el teléfono y la portada impresa entera. De la auditoría ya no queda nada en código; quedan la cuenta de Healthchecks y comprobar, en unos días, que las noches tengan datos.

## 2026-12-21 (lunes, noche) — Mi zona: mapa chico y compartir (D79)

Pedido de Luis: en un centro poblado el mapa chico ya no pinta el distrito (solo el punto, con su estación y la capital del distrito en gris, en unos 20 km), lleva los ríos de la portada y la tierra debajo, y el distrito resaltado va encima con el borde parejo; desde los centros poblados del Bajo Piura, un enlace a ese mapa con el pueblo resaltado (Pedregal Chico agregado). El mensaje de WhatsApp dice cada dato una vez y se ve en «Ver el mensaje», junto al botón. La máquina se quedó sin memoria durante la última verificación y el sistema cortó el servidor local; el 22-dic, con el servidor levantado y apagado dentro del mismo comando, la segunda pasada del script de navegador dio 76 vistas sin fallas (letra mínima del mapa, 12,0 px).

## 2026-12-22 (martes, tarde) — Diagnóstico de usabilidad y paquete 1 (D80)

Luis pidió un diagnóstico de usabilidad y comprensión, sin implementar: cinco revisores (comunicación de riesgo, tareas, diseño, arquitectura de la información y lenguaje) sobre capturas de las 16 páginas a 390 y 1366 px con los datos de las 08:54. Quedó en `docs/diagnostico-usabilidad-2026-12-22.md`, con el plan en cuatro paquetes y las decisiones de Luis para el cuarto. Con su «go», el paquete 1 (D80): el nivel del aviso de lluvias en Piura y no el del país, el dato atrasado en pasado y con su hora, las estaciones sin dato en una línea, la actualización vieja con qué hacer, «no oficial» en el boletín y los enlaces del semáforo de Mi zona.

## 2026-12-22 (martes, noche) — D80 publicado y paquete 2 (D81)

Con el OK de Luis se publicó D80 (merge `908b9b3`). La tarea horaria de datos empezó a las 14:20, justo después del merge, y su `git pull --rebase` aplanó el merge en dos commits sin subir; los árboles eran idénticos y se volvió a apuntar `main` al merge antes de que la tarea subiera sus datos encima (`c49a99f`). github.io no respondía desde el laptop ni desde fuera: se verificó el paquete de Pages descargado, servido en local.

Con su «vamos», el paquete 2 (D81): en la portada del celular, la hoja sube entera con el primer gesto, el resumen de tres filas va bajo el titular (que lleva solo los ríos), un solo bloque para compartir y las estaciones plegadas, sin el Tumbes; Mi zona recuerda el lugar (la barra, el menú y la portada llevan a su ficha), con el buscador primero en la lista y el semáforo antes de los botones; y, con el río en naranja o rojo o un aviso de lluvias de nivel 3 o 4, lo que recomiendan SENAMHI e INDECI en la portada, en Mi zona y en el boletín, con anclas en Qué hacer. Una revisión independiente encontró diez problemas, corregidos (D81). Con el OK de Luis se publicó (merge `367266f`, armado y probado en el worktree y subido antes de la corrida de las 16:20); github.io seguía sin responder desde el laptop y se verificó el paquete de Pages servido en local.

## 2026-12-22 (martes, noche) — Paquete 3 (D82)

Con el «paquete 3» de Luis: etiquetas de estado en tres familias (con borde punteado lo que no se sabe) y un solo tono por nivel en los mapas; el vocabulario de la tabla del revisor de lenguaje («el amarillo de SENAMHI» en el titular, «nivel 3 (fuerte)», la lluvia por hora solo en mm, «altura del agua», «reporte»); la hora de llegada solo desde la mitad del amarillo y el desborde de 2017 a la vista en Bajo Piura; las quebradas que se activaron antes en la ciudad y el Bajo Piura; la imagen del boletín como botón principal; el glosario con seis términos y los botones «i» en Mi zona. Dos agentes hicieron en ramas aparte «Ahora en la sierra» en Lluvia y el gráfico de 72 horas de Mi zona. Una revisión independiente encontró 12 problemas, ninguno grave; se corrigieron todos salvo dos menores (D82). Con el «go» de Luis se publicó el 23-dic a las 07:39 (merge `ba84ff3`, armado y probado en el worktree, lejos de la corrida de las :20); github.io volvió a responder desde el laptop y se verificó en vivo: Mi zona en 76 vistas sin fallas y sin errores de JavaScript en las demás páginas.

## 2026-12-23 y 24 — La lluvia de la ciudad (D83)

Luis notó que la noche del 22 al 23 llovió fuerte y el portal mostraba un aviso de nivel 2. Se comprobó: el aviso de SENAMHI para el 22 era de nivel 2 en Piura (un pronóstico); la estación automática PIURA de SENAMHI midió 124,8 mm entre las 21:00 y las 05:00, y el portal solo miraba la lluvia de la sierra. Además, el laptop estuvo en espera desde las 21:09 (registro de Windows) y el sitio no se actualizó de 20:20 a 06:36. Luis no autorizó todavía el cambio de la tapa. Con su «go», D83: las tres automáticas de la ciudad y el Bajo Piura (Piura, Miraflores y San Miguel) en la portada, Lluvia, Mi zona y el boletín, con sus últimas 48 horas para que el acumulado de 24 horas salga completo después de una noche sin actualizar. Con el «sí, vamos» de Luis se publicó el 24-dic a las 09:30 (merge `3e33ee2`) y se corrió la tarea de datos a mano (09:34, `6226939`) para que la lluvia de la ciudad saliera antes de la noche. La estación PIURA no manda datos desde las 04:00 del 24; Miraflores y San Miguel, al día. github.io no respondía desde el laptop: se verificó el paquete de Pages servido en local. SENAMHI tiene un aviso de lluvias de nivel 4 (extremo) del 24 al 26-dic.

## 2026-12-25 — Tambogrande sin dato: SENAMHI la retiró (D84)

Luis preguntó por qué Tambogrande no tenía dato. Consulta directa a la API de SENAMHI: la estación salió de su lista de estaciones hidrológicas el 23-dic entre las 07:21 y las 12:43 (de 144 a 143) y su serie responde «No existe una estación hidrológica con el código 47E0522C»; su último caudal es de las 14:00 del 22-dic. Las demás estaciones llegan bien: no es una falla de la consulta del observatorio. La estación sigue mandando lluvia por la otra serie de SENAMHI. El informe del PECHP del 24-dic da 264 m³/s a las 07:00. Con el «sí, go» de Luis, D84: el sitio y el boletín dicen que SENAMHI la dejó de publicar y dan el dato del PECHP, y la vigilancia manda un correo cuando una estación sale de la lista. Rama `tambogrande`, sin publicar. También: no hubo actualizaciones desde las 19:04 del 24 hasta las 07:52 del 25. Registro de Windows: el laptop estuvo en espera de 17:16 a 18:58 del 24; a las 19:54 se cerró la tapa y entró en espera; a la 01:11 pasó a hibernar por el límite de batería en espera («Standby Battery Budget Exceeded», que indica que estaba sin cargador) y despertó a las 07:52 al abrir la tapa. El cambio de la tapa sigue sin autorizar.

## 2026-12-25 — D84 publicado

Con el «sí» de Luis se publicó D84 a las 10:24 (merge `80b33c1`, armado y probado en el worktree después de la corrida de las 10:20); «Tests» y «Publicar el sitio», bien. El `latest.json` de las 10:20 no traía `gone_since`: se corrió la tarea a mano a las 10:51 (`d77bc04`) y desde ahí Tambogrande figura retirada por SENAMHI (desde las 10:51 del 25-dic; en realidad faltó desde el 23-dic). Verificado en vivo: el titular, la línea de estaciones sin dato, Gráficos por río, Bajo Piura, Mi zona y Fuentes lo dicen con el dato del PECHP; el boletín también. Mi zona en 76 vistas sin fallas y sin errores de JavaScript en las demás páginas. La vigilancia debería mandar el correo «Estación retirada por SENAMHI» en la corrida de las 13:50 (entre 2 y 4 horas desde las 10:51).

## 2026-12-25 — «Mi zona» siempre a la página general (D85)

Luis reportó que «Mi zona» lo llevaba a un distrito cualquiera: era D81 (los enlaces llevaban al último lugar abierto, y cualquier lugar abierto quedaba guardado). Eligió que lleve siempre a la página general: D85, rama `mizona-general`, sin publicar.

## 2026-12-25 — D85 publicado

Con el «ai» (sí) de Luis se publicó D85 a las 11:40 (merge `ec8fd28`); «Tests» y «Publicar el sitio», bien. Verificado en vivo con un lugar guardado: los enlaces «Mi zona» de la portada, Lluvia, Gráficos por río y una ficha llevan a `mi-zona.html`, y la portada dice «¿Cómo está su distrito?»; Mi zona en 76 vistas sin fallas. La corrida de las 11:20 no consultó a SENAMHI (la manual de las 10:51 fue hace menos de 30 minutos); la siguiente, a las 12:20.

## 2026-12-25 — El panel de Lluvia con todas las estaciones (D86)

Luis preguntó si se tomaban todas las estaciones: los ríos, sí; la lluvia de cada hora, solo 11 de las 33 automáticas de Piura (Hacienda Barrios marcaba 14,3 mm en una hora y no salía). Con su maqueta y su lista: D86, rama `lluviapanel`, sin publicar. La primera corrida de prueba con datos reales mostró que la lluvia de las estaciones hidrológicas se escribía en el archivo del caudal y lo pisaba: se deshizo en la copia de trabajo y la lluvia de esas estaciones va en `<código>-lluvia.csv`.

## 2026-12-25 — D86 publicado

Con el «sí, publica» de Luis se publicó D86 a las 18:08 (merge `ee615ef`); «Tests» y «Publicar el sitio», bien. La corrida de datos de las 18:20, la primera con el código nuevo, tardó unos 70 segundos: guardó el catálogo (`data/cache/estaciones_activas.json`), creó los archivos de lluvia de las estaciones nuevas (las hidrológicas, en `<código>-lluvia.csv`) y en los archivos de caudal solo agregó lecturas de caudal. Esa hora SENAMHI no publicó El Chira en su lista de la última hora (su último dato era de las 08:00): quedaron 32 estaciones y Marcavelica pasó a «sin estación que mida cada hora». Verificado en vivo con `tests/navegador/lluvia-86.mjs` (sin fallas; «En la última hora llovió en 17 de las 32 estaciones…; lo más fuerte, 19,9 mm en Puente Ñácara») y Mi zona en 76 vistas sin fallas.

## 2026-12-25 — La portada y la imagen del boletín (D87)

Con la maqueta de la portada y la imagen nueva del boletín de Luis: D87, rama `portada`, sin publicar. El panel pasa a «Situación a las HH:MM» y cuatro filas (Río Piura, Río Chira, Lluvias y Quebradas), sin el titular largo, las tarjetas ni el recuadro de recomendaciones; la ficha de la estación, con la escala en una línea por hecho y los teléfonos en cuadrícula; la imagen, con Inter (Pillow carga la woff2 del sitio con su eje de peso).


## 2026-12-25 — D87 publicado

Con el «sí» de Luis se publicó D87 a las 20:31 (merge `45b9f0c`); «Tests» y «Publicar el sitio», bien. En vivo, `tests/navegador/portada-87.mjs` mostró las cuatro filas en orden (Río Chira en rojo con la línea de INDECI, Río Piura normal, Lluvias en nivel 4 y Quebradas sin aviso), compartir y la ficha bien y sin errores de JavaScript, pero el panel medía unos 1 870 px: Hacienda Barrios (Bigote) estaba en amarillo y el plegable de las demás estaciones del Piura se abre cuando alguna está en color (regla de D87; con los plegables cerrados, unos 1 390 px). Queda a decisión de Luis. Mi zona, 76 vistas sin fallas. La corrida de las 21:20 (`5c67a18`) fue la primera con la imagen nueva del boletín: se dibujó bien (Inter, una tarjeta por río, el aviso de lluvias y los teléfonos).

## 2026-12-25 — Las notas de las filas de la portada (D88)

Luis pidió ordenar las notas de las filas de «Situación» (la del Piura llegaba a nueve renglones): D88, rama `notas`, sin publicar. Cada nota pasa a una lista sin viñetas, un dato por línea con su etiqueta («Umbral:», «Aviso de SENAMHI:», «Aguas arriba:», «Bajo Piura:»; en Lluvias, «Hoy:», «Ahora:», «En la ciudad:»), hasta cuatro líneas; la base de la estimación de llegada va en «Cómo se estima la llegada», cerrado. El caso más largo que se probó (Ñácara en amarillo y Tambogrande en naranja, con agua en camino) daba siete renglones a 390 px con la ventana de llegada larga: en la fila va corta («del 26 dic, 03:00, al 27 dic, 03:00») y quedan seis. Capturas en `Descargas/notas-d88-capturas`.

## 2026-12-26 — D88 publicado; sin datos de noche

Con el «sí» de Luis se publicó D88 a las 06:56 (merge `03265f9`; la bitácora chocó al final con la entrada de la publicación de D87 y quedaron las dos; una corrida de datos entró a las 06:53 y el merge se rehízo encima, con el mismo código y las pruebas de nuevo); «Tests» y «Publicar el sitio», bien. En vivo, `tests/navegador/notas-88.mjs` sin fallas en los tres casos (con los datos de las 06:53, la nota del Piura en seis renglones a 390 px: «Aguas arriba: Puente Ñácara en amarillo; llegaría a la ciudad del 26 dic, 16:00, al 27 dic, 18:00 (estimación)») y Mi zona en 76 vistas sin fallas.

Entre la corrida de las 21:20 del 25-dic y la de las 06:53 del 26-dic no se subieron datos: «Vigilar el sitio» falló a las 05:40 («El sitio no se actualiza hace 8 h 20 min»). La tarea del laptop no corrió esas horas; hay que ver por qué (¿apagado, sin conexión, suspendido?).

## 2026-12-26 — El aviso de quebradas sin el campo «nivel» (D89)

Luis avisó, urgente, que el sitio decía «sin aviso de quebradas» desde el 24-dic aunque SENAMHI tenía 708 zonas en Piura: SENAMHI quitó el campo `nivel` de la capa de zonas y el pipeline descartaba toda zona sin nivel. D89, rama `quebradas`: el nivel se reconoce por el texto de SENAMHI (quebradas.yml); una zona que no se pueda leer deja la fuente con error y el aviso anterior, nunca «sin aviso»; y el sitio, el boletín y WhatsApp dicen «no pudimos leer el aviso» con la etiqueta SIN DATO. La corrida de prueba de las 07:13 leyó las 708 zonas del aviso del 25 dic (173 de nivel 4, 362 de nivel 3, 173 de nivel 2) y 1 676 centros poblados que cuadran con los totales de SENAMHI.

## 2026-12-26 — quebradas.html con una marca por zona (D90)

Después de D89, Luis pidió ajustar quebradas.html: D90, rama `quebradas-mapa` (sobre `quebradas`). El mapa de distritos va en tonos suaves y con una marca por zona (triángulo el nivel 4, círculos el 3 y el 2): con el aviso del 25 dic, 708 marcas. El recuadro al pasar el cursor es el de lluvia.html, ahora compartido; en el celular, tocar un distrito lo dice debajo del mapa con «Ver su ficha». Arriba, el mensaje en dos oraciones y la línea de INDECI de la portada; «¿Dónde vive?» a 441 px en el celular. El pie se quedó con «¿Qué dice SENAMHI en cada nivel?»; lo de cómo decide SENAMHI pasó a acerca.html. Capturas en `Descargas/quebradas-d90-capturas`.

## 2026-12-26 — Cuatro cambios en paralelo (D91 a D94)

Antes de publicar D89, Luis pidió cuatro cambios más, uno por agente y en paralelo: D91, el menú «Más» sin Bajo Piura, Glosario ni Fuentes, y en «Fuentes y actualización» los tramos plegados con «De noche el sitio casi no se actualiza: en los últimos 7 días, 7 noches sin datos»; D92, Tambogrande «retirada por SENAMHI de su monitoreo de caudal el 23 dic», con la fecha fija en stations.yml y la nota del último caudal; D93, «Cómo funciona el río» en dos páginas (rio.html y rio-chira.html, nueva), con Poechos en el Chira; D94, la página Bajo Piura pasa a Mi zona (filtro con 17 lugares y redirección). Se unieron en orden, después de D89 y D90, con todas las pruebas tras cada unión.

## 2026-12-26 — D89 a D94 publicados

Con el «luego lo subes todo» de Luis se publicaron D89 a D94 a las 09:24 (merge final `875b5b4`, rama de integración unida a main con los datos de las 09:20); «Tests» y «Publicar el sitio», bien. Como la corrida de las 09:20 fue con el código viejo (sin zonas de quebradas) y el aviso del 25 dic vencía a las 13:00, se corrió el pipeline a las 09:26 con el código nuevo y se subieron los datos como lo hace la tarea (`5729ad3`): 708 zonas del aviso del 25 dic (173 de nivel 4, 362 de nivel 3, 173 de nivel 2), 1 676 centros poblados que cuadran con los totales de SENAMHI y Tambogrande con la fecha del 23 dic. Verificado en vivo con `quebradas-90.mjs` (708 marcas), `quebradas-89.mjs`, `rio-93.mjs`, `bajo-piura-94.mjs`, `menu-91.mjs`, `notas-88.mjs`, `lluvia-86.mjs` y Mi zona en 76 vistas, todos sin fallas. `portada-87.mjs` sigue marcando la altura del panel por encima de 1 500 px (con estaciones en color se abre el plegable; Luis decidió dejarlo así).

## 2026-12-26 — Mi zona: 65 distritos, textos y ubicación (D95 a D97)

Luis pidió tres partes para Mi zona: D95, los 33 distritos que faltaban (71 lugares; estación de río solo en Salitral, San Juan de Bigote, Suyo y Lancones); D96, la ficha con un veredicto de tres oraciones sin cifras, la fila del río por líneas, Tambogrande dentro de «Aguas arriba» y el tablero con una sola oración y las ocho provincias; D97, «Usar mi ubicación», con el distrito calculado en el teléfono, la lista para elegir cuando el margen toca varios distritos y «Cerca de usted» con los centros poblados del aviso de quebradas. D95 y D96 los hicieron dos agentes en paralelo; D97, encima. Sin publicar. Las pruebas a mano en teléfonos quedan para Luis.

## 2026-12-26 — D95 a D97 publicados

Con el «Publica D95 a D97» de Luis, después de sus tres arreglos (Lancones sin el Alamor aguas arriba, las quebradas en la última oración del veredicto y los dos Salitral con su provincia en el mensaje de WhatsApp y en «Ubicación aproximada»), se publicó a las 12:03 (`5f0e3f8`); «Tests» y «Publicar el sitio», bien. En vivo, sin fallas: `ubicacion-97.mjs` (la ubicación simulada por Chrome necesita la dirección segura, que ahora existe), `mi-zona-96.mjs`, Mi zona en 142 vistas (71 lugares), `quebradas-90.mjs` y `bajo-piura-94.mjs`. Las pruebas a mano en Android, iPhone, WhatsApp y Facebook quedan para Luis. Sigue, en un cambio aparte: la lluvia horaria de Mi zona desde rain_hourly_districts y borrar bajoVerdict.

## 2026-12-26 — Mi zona con la lluvia de cada hora de Lluvia (D98)

Después de publicar D95 a D97, en un cambio aparte: D98, rama `mz-lluvia`. Mi zona toma la lluvia de cada hora de rain_hourly_districts, como Lluvia (las estaciones del distrito o hasta tres cercanas con su distancia), con una prueba de paridad para los 65 distritos; la lluvia diaria «zona» va hasta tres estaciones (Canchaque llevaba 16); bajoVerdict se borró y sus casos pasaron al veredicto nuevo. Sin publicar.

## 2026-12-26 — D98 publicado

Con el «sí» de Luis se publicó D98 a las 13:23 (`d74017f`, unido después de la corrida de datos de las 13:20; la bitácora chocó al final con la entrada de la publicación de D95 a D97 y quedaron las dos); «Tests» y «Publicar el sitio», bien. En vivo, mi-zona.js trae placeHourly y comun.js ya no trae bajoVerdict; `mi-zona-96.mjs`, `ubicacion-97.mjs` y Mi zona en 142 vistas, sin fallas.

## 2026-12-26 — Los datos, desde GitHub con el relevo (D99)

Después de las dos pruebas del día (desde GitHub, la API de SENAMHI no responde; por un Worker de Cloudflare, sí), Luis pidió llevarlo a producción: D99, rama `relevo`. Worker definitivo `relevo-senamhi` con clave nueva (el de prueba, borrado); «Actualizar datos» cada hora en el minuto 20 con la API por el relevo, commit solo de data/ y la publicación llamada desde el mismo flujo; el laptop, de respaldo en el minuto 50 si los datos tienen más de 45 minutos. Prueba desde Actions con el definitivo: 17 de 17 fuentes, con los avisos de lluvia por lugar y la lluvia diaria consultada.

## 2026-12-26 — D99 en marcha

Se publicó D99 a las 15:16 (merge `8c37d3d`), después de pasar la tarea del laptop del minuto 20 al 50 (`Set-ScheduledTask`, con WakeToRun igual). Primera corrida real de «Actualizar datos», a mano, a las 15:17: latest.json tenía 57 minutos; el pipeline corrió por el relevo con 17 de 17 fuentes, subió «Actualizar datos 2026-12-26T20:18Z» (`3a728b1`) y llamó a «Publicar el sitio», que corrió por workflow_dispatch y publicó: en vivo, `generated_at_utc` 20:17:09Z, con la dirección del sitio en `project.public_url` y sin la del relevo en status.json, latest.json ni runs.json. Queda dejarlo correr 24 horas y contar cuántas actualizaciones hizo GitHub, cuántas el laptop y con qué retraso.

## 2026-12-26 — D100 publicado

Ajuste de Luis a D99: el mínimo de GitHub baja de 30 a 20 minutos, y el flujo corre `run.py --force` (el mínimo propio de 30 minutos de `run.py`, D53, habría hecho saltar igual la corrida tras el laptop). Publicado a las 15:56 (merge `d605a8b`); «Tests» y «Publicar el sitio» bien. A las 15:50 el laptop vio datos de 33 minutos y no corrió, como corresponde, pero su registro escribió mal las tildes de la línea nueva: el script va sin BOM y PowerShell 5.1 lo lee como ANSI. Arreglo en la rama `log-ascii` (mensajes sin tildes y una prueba que lo exige), sin publicar.

Arreglo del registro del laptop publicado a las 16:05 (`92cec65`): mensajes de D99 sin tildes en el código de `actualizar_local.ps1`, con una prueba que lo exige.

## 2026-12-26 — Dominio verificado y temporizador de Cloudflare (D101 en espera, D102)

Hallazgo: los horarios de GitHub casi no corren en este repositorio (vigilancia: 52 corridas programadas en 15,5 días; «Actualizar datos»: ninguna en su primera tarde). D102: Worker `disparador-observatorio` en Cloudflare, con temporizadores en los minutos 20 y 50 que lanzan «Actualizar datos» y «Vigilar el sitio»; token de permisos finos de Luis (vence el 26-dic-2027), puesto por él con `wrangler secret put`. Prueba real a las 22:32:17 UTC: actualizó (17 de 17) y publicó. Unido a main a las 17:40 (`2a8286b`).
D101 (dominio observatoriopiura.org y GoatCounter, con sitemap y robots.txt) listo en la rama `dominio`. Hechos los pasos 1 y 2: DNS creado por Luis en Cloudflare y dominio verificado en la cuenta de GitHub. Los pasos 3 a 8 esperan su aviso: el río Piura está en amarillo en la ciudad desde las 16:00.

## 2026-12-26 — observatoriopiura.org en marcha (D101)

Con el OK de Luis, después de comprobar que la corrida de las 18:20 salió por el disparador (18:20:54, actualizó). Paso 3, 18:40: dominio propio en Pages; github.io redirige. Paso 4: el certificado de Let's Encrypt quedó aprobado e instalado en un minuto (vence el 26-mar-2027, lo renueva GitHub); HTTPS obligatorio a las 18:48. Paso 5: raíz 200, www a la raíz, el enlace viejo de Mi zona con `#lugar=catacaos` abre la ficha en el dominio; desde la página en el dominio, SENAMHI responde 200 a la lista de estaciones, al hidrograma y a la lluvia horaria. Paso 6, 18:48: `OBSERVATORIO_PUBLIC_URL` = `https://observatoriopiura.org/`. Paso 7, 18:51: D101 en main (`31591ae`), con canonical, sitemap (13 páginas), robots y GoatCounter en vivo. Paso 8: la corrida a mano se saltó por datos recientes: la programada de GitHub de las 18:20 llegó a las 18:46, con la variable vieja. El enlace nuevo del boletín llega con la corrida de las 19:20.

## 2026-12-26 — La fuente a la vista en el celular (D103)

Primera prueba con un usuario real (un amigo de Luis, en celular): entendió la portada, pero no confió en la fuente y pidió una marca. D103: en el celular, «Datos de SENAMHI · sitio no oficial» bajo la barra y la hora debajo; el ícono desde 360 px; en las tarjetas de río, el número del aviso enlaza a la lista oficial de avisos hidrológicos de SENAMHI y «Fuente: SENAMHI» a la página de la estación (hoy, el monitoreo de SENAMHI: no hay página por estación sin captcha). La tarjeta no crece. Publicado a las 19:40 (`6012bfe`).

## 2026-12-26 — Mapa con un dedo y Quebradas en el celular (D104)

Segunda prueba con un usuario real (celular, vive cerca del Chira). D104: en la portada, después del toque, el mapa se mueve con un dedo (se comprobó antes que no compite con la hoja ni con la página); en Quebradas, en el celular, el mapa va después del veredicto, solo con los tonos por distrito (las marcas, del distrito que se toca) y la leyenda en una línea por nivel con los distritos, lo demás en un desplegable. Publicado a las 19:57 (`10043ff`). Luis lo prueba en su teléfono.

## 2026-12-26 — Las tres primeras horas del disparador y D105

Informe de las tres primeras horas del disparador (17:40 a 20:40, hora de Lima): las seis corridas del disparador salieron a los 47 a 54 segundos del minuto programado (vigilancia a las 17:50, 18:50 y 19:50; «Actualizar datos» a las 18:20, 19:20 y 20:20, las tres con datos subidos). Del horario de GitHub corrieron dos, atrasadas: «Actualizar datos» de las 18:20 a las 18:45 (subió) y la vigilancia de las 18:50 a las 19:10. El laptop corrió a las 17:50, 18:50 y 19:50 y no escribió (datos recientes). Ninguna hora sin corrida del disparador.
D105 publicado a las 20:46 (`848a4a3`): estilos y código con la versión del sitio en la dirección, el mapa interactivo directo en el celular con 4G y «Dos mediciones oficiales en la ciudad» (línea bajo el caudal de la ciudad en la portada y Mi zona, recuadro en rio.html con las cifras comprobadas, y «El PECHP sí mide en Tambogrande»).

## 2026-12-26 — Imagen horizontal para compartir (D106)

D106 publicado a las 21:01 (`ab0a5ec`): og:image de 1200 × 630 en todas las páginas (`data/vista-previa.jpg`, dibujada al publicar, con el fondo de OpenStreetMap guardado en `pipeline/config/`). En vivo: 121 KB, JPEG. Luis propone probar una versión tipo captura de pantalla del sitio.

## 2026-12-27 — Enlaces del autor a LinkedIn (D107)

El nombre del autor y «Escribir al autor» (Acerca, Reportar y el pie) enlazan a su perfil de LinkedIn. Pruebas: Python 470, JS 378. Publicado a las 08:29 (`8ae5104`); en vivo, las páginas enlazan a LinkedIn y ninguna a la página personal.

## 2026-12-27 — Bitácora: 24 horas de D99

Ventana: 16:00 del 26-dic a 15:59 del 27-dic, hora de Perú. D100 se publicó antes, a las 15:56 del 26-dic: toda la ventana es con D100 (no hay antes y después). El disparador de Cloudflare (D102) lanza «Actualizar datos» desde las 18:20 del 26-dic.
- **Horas con actualización: 24 de 24.** 27 commits de `data/latest.json`: 25 de GitHub y 2 del laptop. GitHub actualizó en 23 horas (todas salvo las 16); el laptop, en 2 (16:52 y 13:51).
- **Retrasos.** Las 22 corridas del disparador (18:20 a 15:20) empezaron a los :20:54 y subieron a los :22. El horario de GitHub corrió 4 veces: 18:45 (+25 min, subió), 00:53 (+33, subió), 08:27 (+7, datos recientes) y 13:54 (+34, datos recientes). A mano: 17:32 (prueba del disparador, subió) y 18:52 (datos recientes). El laptop empezó a las 16:50:02 y 13:50:02 (commits a las 16:52 y 13:51).
- **Saltos por datos recientes: 3.** 18:52 (a mano, tras las corridas de 18:20 y 18:45; el laptop no había escrito), 08:27 (tras el disparador de las 08:20; el laptop no había escrito) y 13:54 (tras el laptop de las 13:51).
- **Corrida incompleta: 13:20.** La API de SENAMHI respondió 503 a través del relevo (0 de 14 hidrogramas, sin estaciones ni lluvia horaria); el commit subió sin datos nuevos de los ríos. A las 13:50 el laptop vio los datos de los ríos viejos, consultó directo (13 de 14 estaciones) y subió a las 13:51. A las 14:20 GitHub volvió a traerlos. Esa mañana www.senamhi.gob.pe daba 503.
- Ninguna corrida de GitHub falló. Las 43 publicaciones del sitio (18 por push, 25 por workflow_dispatch) salieron bien.
- **Laptop:** no corrió a las 22:50 ni de las 00:50 a las 07:50 (9 turnos, probablemente dormido); corrió fuera de hora a las 23:28, 07:41 y 08:03. En las otras 15 horas: «datos recientes», salvo las dos que subió.
