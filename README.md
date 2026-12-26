# Observatorio Río Piura

Caudal de los ríos Piura y Chira en tiempo casi real, con los umbrales oficiales de SENAMHI. El sitio dice qué significan esos números para el Bajo Piura (Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura) y para el Bajo Chira.

**No es una fuente de alerta oficial.** Los umbrales y los avisos son los de SENAMHI. Las tendencias y los tiempos de llegada son estimaciones del observatorio y no son pronóstico oficial. En una emergencia, siga a Defensa Civil y al COER Piura.

## Cómo está organizado el sitio

- **Inicio** (`index.html`): una sola pantalla con el mapa de las estaciones, cada una con el color, el ícono y el nombre de su estado según los umbrales de SENAMHI. En la computadora, el panel va a la izquierda; en el celular, en una hoja que se sube desde abajo. El panel muestra el resumen (los ríos Piura y Chira, el Bajo Piura sin estación, los avisos, la lluvia, Poechos, todas las estaciones y el boletín para WhatsApp) o, al tocar una estación, su detalle: caudal, tendencia y estado, gráfico de 72 horas o de la temporada, las últimas 24 horas, «Cómo afecta este nivel a la zona» con los umbrales y lo que pasó en crecidas anteriores, qué hacer y los teléfonos. `index.html#estacion=210503` abre una estación. El mapa empieza como un dibujo liviano y, con buena conexión, pasa a ser un mapa interactivo (MapLibre); el «Mapa detallado» de OpenStreetMap se enciende desde el botón de capas.
- **Gráficos por río** (`rios.html`): la misma información en tablas: gráfico de cada río, tabla de todas las estaciones y detalle de cada una (72 horas o temporada), con sus umbrales y la descarga en CSV. En la sección del río Chira, la tarjeta de Poechos y los reservorios (`rios.html#poechos`; `poechos.html` lleva allí). `rios.html#e-210503` abre una estación.
- **Avisos** (`avisos.html`), **Lluvia** (`lluvia.html`) y **Qué hacer** (`que-hacer.html`, con los teléfonos de emergencia).
- **Mi zona** (`mi-zona.html`, en el menú después de Quebradas): un tablero con los 38 lugares de `pipeline/config/places.json`, filtrables por nombre, por provincia y por el grupo «Bajo Piura» (`mi-zona.html#grupo=bajo-piura`: los 11 distritos y 6 centros poblados aguas abajo de la ciudad, sin estación; `bajo-piura.html` lleva allí), el mapa de los distritos con el color del aviso de lluvias de hoy y una lista con el río, la lluvia de hoy y las quebradas de cada lugar. Cada lugar tiene su ficha (`mi-zona.html#lugar=catacaos`): un semáforo (río, aviso de lluvias calculado por distrito y quebradas), cuatro gráficos (el río en 72 horas, el aviso de hoy y los dos días siguientes, la lluvia del último día en sus estaciones y la de los últimos 7 días, de `data/rain_days.json`), qué pasó allí y un mensaje para WhatsApp. En los lugares del Bajo Piura, la ficha avisa que el río en la ciudad no adelanta al Bajo Piura.
- **Quebradas** (`quebradas.html`): dónde prevé SENAMHI que pueden activarse quebradas, con el nivel de su aviso, en un mapa y por distrito, y qué pasó antes en la ciudad y el Bajo Piura. El aviso es para huaicos en quebradas con pendiente: casi nunca marca zonas en la ciudad ni el Bajo Piura, y la página lo dice. En el mapa de la portada, la capa «Quebradas» (apagada al inicio).
- **Cómo funciona el río** (`rio.html` para el Piura y `rio-chira.html` para el Chira, con Poechos; D93): la página es el río, de la lluvia en la sierra al mar. Cada estación lleva su estado de la última hora; entre las estaciones, cuánto tarda el agua en llegar a la ciudad; después de la ciudad, los 124 km del Bajo Piura sin estaciones. Poechos entra desde el costado: está en el Chira. Con fuentes de la ANA, el PECHP, INDECI, INGEMMET y SENAMHI.
- **Qué pasó en cada zona** (`impactos.html`): 1983, 1998, 2017 y 2023 en cada zona, con qué caudal y con qué fuente, una zona a la vez: el caudal de hoy, una franja con los umbrales y las crecidas, y la escala de mayor a menor caudal, con el relato de cada fila. Es un borrador en revisión. Los datos están en `data/impactos.json` y se descargan en CSV (`data/impactos.csv`). Lo que se sabe de cuánto aguanta el cauce (el diseño de la ANA y la estimación de la UDEP) está en la ciudad, en `rio.html#capacidad`.
- **Glosario**, **Estado del sistema** (resultado de la última consulta a cada fuente) y **Acerca del observatorio**.
- **Pie de cada página**: la advertencia de que no es fuente de alerta oficial, el 115, cómo reportar un error y los enlaces a todas las páginas y a las fuentes oficiales.
- **Boletín** (`data/boletin.txt`): texto con viñetas, listo para pegar en WhatsApp; se genera en cada actualización. **Imagen del boletín** (`data/boletin.png`): al pegar el enlace del sitio en WhatsApp, la vista previa muestra esta imagen. **Tarjeta del río** (`data/rio-corredor.png`, 1080 × 1920): el río de `rio.html` para los estados de WhatsApp; cambia solo si cambian sus textos. El guion de la nota de voz que la acompaña está en `docs/guion-nota-voz.md`.

Las piezas compartidas están en `site/_inc/` (cabecera de `<head>`, barra superior con el menú «Más», íconos, pie y mapas) y `pipeline/build_site.py` las inserta en cada página. Los mapas base se arman con `analysis/mapa/build_map.py` a partir de datos de OpenStreetMap (© sus colaboradores, ODbL): `site/_inc/mapa-base.html` (portada) y `site/geo/cuencas.json` (mapa interactivo). El sitio tiene modo claro y oscuro.

## Fuentes

- API del Observatorio SENAMHI: estado de estaciones, series horarias y umbrales.
- GeoServer PHISIS de SENAMHI: avisos hidrológicos, llenado de reservorios, aviso de activación de quebradas y los mapas de los avisos de lluvia, con los que se calcula el nivel del aviso en cada distrito de Piura.
- Límites distritales: INEI (IDE INEI, actualizado al 2023), simplificados por el observatorio. Son límites referenciales, no los legales.
- Avisos meteorológicos de SENAMHI para Catacaos, Chulucanas y Sullana, y los avisos de lluvia próximos que alcanzan a Piura.
- Lluvia horaria de 8 estaciones automáticas de SENAMHI en la cuenca alta, y lluvia diaria de ayer en Piura.
- Informe hidrometeorológico diario del PECHP (Gobierno Regional Piura): Puente Sánchez Cerro y Poechos.

El detalle y las limitaciones están en [`docs/fuentes-datos-rio-piura.md`](docs/fuentes-datos-rio-piura.md). SENAMHI publica estos datos en tiempo casi real, sujetos a revisión y validación.

## Cómo funciona

```
[pipeline] → data/latest.json, data/history/*.csv, data/boletin.txt → [sitio estático]
```

- `pipeline/`: consulta las fuentes una vez por hora y por estación, normaliza, valida, calcula estado y tendencia, y escribe `data/`.
- `site/`: HTML, CSS y JavaScript sin paso de compilación. Lee un solo `data/latest.json` por carga. Hace dos pedidos a otros servidores: las teselas de OpenStreetMap, solo si se abre el mapa interactivo, y el conteo de visitas a GoatCounter (`observatoriopiura.goatcounter.com`, sin cookies; su script, `count.js`, se sirve desde `site/vendor/`) (D101). La página de reportes, oculta, usa además Turnstile de Cloudflare. Las tres dependencias (la tipografía Inter, uPlot para el gráfico y MapLibre para el mapa interactivo) y los íconos de Lucide se sirven desde `site/vendor/`, con su versión y su licencia (`site/vendor/README.md`). La carga inicial de la portada pesa unos 134 KB comprimidos; uPlot se pide al abrir la primera estación y MapLibre solo con 4G informada por el navegador o a pedido del usuario.
- `.github/workflows/fetch.yml`: arma y publica el sitio en GitHub Pages, en https://observatoriopiura.org/ (D101), con cada commit a `main`. Los datos se consultan cada hora desde GitHub (`actualizar.yml`), con la API de SENAMHI por un relevo en Cloudflare (`relevo/`), porque SENAMHI no responde a los servidores de GitHub; un equipo del autor queda de respaldo con `pipeline/actualizar_local.ps1` (D99).

### Correrlo en su computadora

```bash
python -m pip install -r pipeline/requirements.txt
python pipeline/run.py              # consulta las fuentes y escribe data/
python pipeline/build_site.py       # arma el sitio en dist/
python -m http.server -d dist 8000  # abrir http://localhost:8000
python -m pytest                    # tests (requiere pytest)
```

Variables opcionales: `OBSERVATORIO_CONTACT` (contacto del User-Agent) y `OBSERVATORIO_PUBLIC_URL` (URL que aparece en el boletín).

Para recuperar series pasadas: `python pipeline/backfill.py --start 2026-09-01 --stations all`. Hace una consulta cada 4 s, en serie.

Para publicar en GitHub Pages, ver [`docs/publicar.md`](docs/publicar.md).

## Datos abiertos

- `data/history/YYYY-MM/{código}.csv`: una fila por hora y estación. El esquema está en [`data/schema.md`](data/schema.md).
- `data/latest.json`: estado actual.

## Licencia

- Código: MIT ([`LICENSE`](LICENSE)).
- Datos derivados: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es). Al usarlos, cite "Observatorio Río Piura, con datos de SENAMHI y del PECHP".
- Los datos primarios son de SENAMHI y del Proyecto Especial Chira-Piura (PECHP, `data/pechp/`). La licencia CC BY 4.0 del observatorio no los relicencia: se rigen por las condiciones de cada institución.
- `analysis/output/glofas_vs_observado.*` usa datos de GloFAS vía Open-Meteo.com (CC BY 4.0) y del Copernicus Emergency Management Service.

## Contribuir

Puede reportar errores, datos raros o fuentes nuevas en los *issues* del repositorio. Si conoce qué pasó en su zona en 1983, 1998, 2017 o 2023, y con qué caudal, esa información ayuda a construir las declaraciones de impacto por localidad. Toda afirmación se publica con su fuente.
