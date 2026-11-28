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
- 18 tests: umbrales, tendencia, parseo de la API, archivo, formato de números, esquema y boletín.

**Fase 3 (traducibilidad), avances:**
- `analysis/tiempos_transito.R` estima el tiempo de tránsito con los datos archivados, por picos emparejados y por correlación cruzada.
- Hay cuatro investigaciones documentales en curso o terminadas: benchmarks, impactos históricos, tiempos de tránsito con fuente, y fuentes pendientes con contactos. Ver los archivos en `docs/`.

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
- **Tiempos de tránsito con fuente:** la investigación quedó en curso al cierre (ver "Cierre de sesión").
- **Fuentes pendientes:** PECHP, Google Flood Hub, GloFAS/Open-Meteo, lluvia de estaciones e INAMHI. Teléfonos y contactos oficiales (capa 4) sin integrar al sitio. Ver "Cierre de sesión".
- **Contexto diario (`type=DAILY`):** solo se consulta entre las 04:00 y las 06:59, así que todavía no hay caché.
- **Para revisar antes de publicar:** la página `impactos.html` (borrador de la capa 2) y la estimación empírica de tiempos de tránsito.

### Decisiones que necesita Luis

1. Si publicar, con qué nombre y en qué hosting (§12; `docs/publicar.md`).
2. Contacto público para el User-Agent y el pie de página (§12).
3. Si se confirma Python para el pipeline y Tumbes como contexto (D02, D03).
4. Si se valida y publica `impactos.html` (D23).
5. Si se le pide a SENAMHI DZ01 su tiempo de tránsito oficial Ñácara → ciudad. La cifra de 8-12 h no tiene fuente; en 2026 se observaron 21 h de mediana. Es una buena entrada para la conversación con DZ01 (Fase 4).
6. Si se corrige CLAUDE.md: en §10, son 24 piscinas por minuto y no 400 (D18); en §5 y §10, se retira la cifra de 8-12 h (D25).

### Cierre de sesión (parcial, 17:20)

- **Commits:** 40, sin coautoría de Claude (regla de Luis).
- **Tests:** 24, pasan.
- **Datos:** el archivo horario cubre feb-abr 2023, ene-may 2026 y set-nov 2026; el detalle está en `analysis/output/completitud.md`.
- **Peso de la página inicial:** ~28 KB comprimidos (HTML, CSS, JS y `latest.json`).
- **Corrida en vivo de las 17:14:** 14/14 estaciones, todas las fuentes OK.
- **Ciclo local:** corre el pipeline a las 17:20, 18:20 y 19:20 en este laptop, sin commits. Los datos nuevos quedan en `data/` y Luis decide si los commitea.
- **Investigaciones:**
  - terminadas: `docs/benchmarks.md`, `docs/impactos-historicos.md` (con `pipeline/config/historical_peaks.yml`) y `docs/tiempos-transito.md` (con `pipeline/config/transit.yml`);
  - en curso al escribir esto: fuentes pendientes y contactos de la capa 4 (`docs/fuentes-pendientes.md`, `docs/acciones-contactos.md`).
