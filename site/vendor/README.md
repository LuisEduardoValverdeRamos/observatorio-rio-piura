# Dependencias del sitio (autoalojadas)

El sitio no pide nada a otros servidores para funcionar. Estas tres dependencias se bajaron una vez,
con versión exacta, y se sirven desde aquí. Cada carpeta lleva la versión en el nombre y su licencia al lado.

| Carpeta | Qué es | Versión | Licencia | Origen |
|---|---|---|---|---|
| `inter-5.1.0/` | Tipografía Inter variable, solo el subconjunto latino (pesos 100 a 900), en woff2 | `@fontsource-variable/inter` 5.1.0 | SIL Open Font License 1.1 (`OFL.txt`) | https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.1.0/files/inter-latin-wght-normal.woff2 |
| `uplot-1.6.31/` | uPlot, gráficos de series de tiempo (hidrograma del panel de estación) | 1.6.31 | MIT (`LICENSE`) | https://cdn.jsdelivr.net/npm/uplot@1.6.31/dist/ |
| `maplibre-gl-4.7.1/` | MapLibre GL JS, mapa interactivo (se carga después del primer dibujo y solo si la conexión lo permite) | 4.7.1 | BSD de 3 cláusulas (`LICENSE.txt`) | https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/ |
| `lucide-0.460.0/` | Licencia de los íconos de Lucide. Los íconos que usa el sitio van como `<symbol>` en `site/_inc/icons.svg` | 0.460.0 | ISC (`LICENSE`) | https://cdn.jsdelivr.net/npm/lucide-static@0.460.0/icons/ |

Bajadas el 5-dic-2026. Tamaño comprimido con gzip: Inter 48 KB (woff2 ya va comprimido), uPlot 22 KB más 1 KB de CSS,
MapLibre 211 KB más 9 KB de CSS. MapLibre no cuenta en la carga inicial (D51).

Para actualizar una dependencia: bajar la versión nueva a una carpeta nueva con la versión en el nombre, revisar
el encabezado de licencia y el tamaño, cambiar la ruta en `site/js/` y anotar el cambio en `docs/decisiones.md`.
