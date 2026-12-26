# Dependencias del sitio (autoalojadas)

El sitio no pide nada a otros servidores para funcionar (pide teselas de OpenStreetMap si se abre el mapa interactivo, y
manda el conteo de visitas a GoatCounter: D101). Estas dependencias se bajaron una vez, con versión exacta, y se sirven
desde aquí. Cada carpeta lleva la versión en el nombre y su licencia al lado.

| Carpeta | Qué es | Versión | Licencia | Origen |
|---|---|---|---|---|
| `inter-5.1.0/` | Tipografía Inter variable (pesos 100 a 900), recortada a los caracteres que muestra el sitio, en woff2 (ver abajo) | `@fontsource-variable/inter` 5.1.0 | SIL Open Font License 1.1 (`OFL.txt`) | https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.1.0/files/inter-latin-wght-normal.woff2 |
| `uplot-1.6.31/` | uPlot, gráficos de series de tiempo (hidrograma del panel de estación) | 1.6.31 | MIT (`LICENSE`) | https://cdn.jsdelivr.net/npm/uplot@1.6.31/dist/ |
| `maplibre-gl-4.7.1/` | MapLibre GL JS, mapa interactivo (se carga después del primer dibujo y solo si la conexión lo permite) | 4.7.1 | BSD de 3 cláusulas (`LICENSE.txt`) | https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/ |
| `goatcounter-4/` | count.js de GoatCounter, el contador de visitas (D101); manda el conteo a `observatoriopiura.goatcounter.com` | count.v4.js (los archivos con versión no cambian, según GoatCounter; sha384-nRw6qfbWyJha9LhsOtSb2YJDyZdKvvCFh0fJYlkquSFjUxp9FVNugbfy8q1jdxI+) | ISC (`LICENSE`) | https://gc.zgo.at/count.v4.js, bajado el 26-dic-2026 |
| `lucide-0.460.0/` | Licencia de los íconos de Lucide. Los íconos que usa el sitio van como `<symbol>` en `site/_inc/icons.svg` | 0.460.0 | ISC (`LICENSE`) | https://cdn.jsdelivr.net/npm/lucide-static@0.460.0/icons/ |

Bajadas el 5-dic-2026. Tamaño comprimido con gzip: Inter 36 KB después del recorte (48 KB el original; woff2 ya va comprimido), uPlot 22 KB más 1 KB de CSS,
MapLibre 211 KB más 9 KB de CSS. MapLibre no cuenta en la carga inicial (D51).

Para actualizar una dependencia: bajar la versión nueva a una carpeta nueva con la versión en el nombre, revisar
el encabezado de licencia y el tamaño, cambiar la ruta en `site/js/` y anotar el cambio en `docs/decisiones.md`.

## Recorte de Inter (10-dic-2026)

`inter-subset-wght-normal.woff2` sale del archivo de fontsource de la tabla con fontTools 4.62.1 (`pip install
fonttools brotli`; no es dependencia del sitio). Quedan los caracteres que el sitio puede mostrar y estén en ese
archivo: latín básico, Latin-1 (incluye ª º ° ² ³ · × ± y el espacio duro), ı Œ œ, el espacio fino, – — ‘ ’ “ ” • …, ‹ › (› va en las migas de pan),
↑ ↓, € y el signo menos (−, que usa `num()` para los negativos). El eje de peso queda entero (100 a 900: `strong`
dentro de un texto en 600 o 700 se ve en 900). Quedan las funciones `calt` (por ejemplo, los dos puntos de «16:20»
a la altura de las cifras), `kern`, `locl` y `tnum` (cifras de igual ancho, clase `.num`); salen las fracciones
(`frac`, `numr`, `dnom`), `pnum`, los acentos sueltos (U+0300 a U+036F) y los nombres de los glifos. El
archivo original no trae Latin Extended-A, →, ≥, ≤ ni el espacio estrecho (U+202F): esos caracteres siguen
saliendo con la letra del sistema, como antes del recorte. `unicode-range` en `site/css/style.css` lista
exactamente lo que trae el archivo.

```
python -m fontTools.subset inter-latin-wght-normal.woff2 --unicodes="U+0020-007E,U+00A0-00FF,U+0100-017F,U+2009,U+202F,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+203A,U+2191-2193,U+20AC,U+2212,U+2264-2265" --layout-features=calt,ccmp,kern,locl,mark,mkmk,tnum --name-IDs='*' --notdef-outline --flavor=woff2 --output-file=inter-subset-wght-normal.woff2
```

Se conservan el aviso de copyright y el enlace a la licencia dentro del archivo (tabla `name`) y `OFL.txt` al lado.
