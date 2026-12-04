# Observatorio Río Piura

Caudal de los ríos Piura y Chira en tiempo casi real, con los umbrales oficiales de SENAMHI. El sitio dice qué significan esos números para el Bajo Piura (Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura) y para el Bajo Chira.

**No es una fuente de alerta oficial.** Los umbrales y los avisos son los de SENAMHI. Las tendencias y los tiempos de llegada son estimaciones del observatorio y no son pronóstico oficial. En una emergencia, siga a Defensa Civil y al COER Piura.

## Cómo está organizado el sitio

- **Inicio** (`index.html`): el estado de los ríos Piura y Chira, cada uno con su caudal, su tendencia y una barra con los umbrales de SENAMHI; un mapa con las estaciones, coloreadas según su nivel; el boletín para WhatsApp; y accesos a las demás páginas, cada uno con lo último de su tema en una línea.
- **Ríos y estaciones** (`rios.html`): gráfico de las tres estaciones del río Piura, tabla de todas las estaciones y detalle de cada una (72 horas o temporada), con sus umbrales y la descarga en CSV. `rios.html#e-210503` abre una estación.
- **Bajo Piura** (`bajo-piura.html`): aguas abajo de la ciudad no hay ninguna estación. Muestra lo que viene de aguas arriba y, si el caudal sube, cuándo llegaría a la ciudad.
- **Avisos** (`avisos.html`), **Lluvia** (`lluvia.html`), **Poechos y reservorios** (`poechos.html`) y **Qué hacer** (`que-hacer.html`, con los teléfonos de emergencia).
- **Cómo funciona el río** (`rio.html`): de la lluvia en la sierra al Bajo Piura, cuánto tarda el agua en llegar a la ciudad, por qué Poechos está en el Chira y cuánto aguanta el cauce. Con fuentes de la ANA, el PECHP, INDECI, INGEMMET, la CAF y la UDEP.
- **Qué pasó en cada zona** (`impactos.html`): 1983, 1998, 2017 y 2023 en cada zona, con qué caudal y con qué fuente. Es un borrador en revisión.
- **Glosario**, **Estado del sistema** (resultado de la última consulta a cada fuente) y **Acerca del observatorio**.
- **Pie de cada página**: la advertencia de que no es fuente de alerta oficial, el 115, cómo reportar un error y los enlaces a todas las páginas y a las fuentes oficiales.
- **Boletín** (`data/boletin.txt`): texto con viñetas, listo para pegar en WhatsApp; se genera en cada actualización. **Imagen del boletín** (`data/boletin.png`): al pegar el enlace del sitio en WhatsApp, la vista previa muestra esta imagen.

La cabecera, el pie y el mapa base están en `site/_inc/` y `pipeline/build_site.py` los inserta en cada página. El mapa base se arma con `analysis/mapa/build_map.py` a partir de datos de OpenStreetMap (© sus colaboradores, ODbL).

## Fuentes

- API del Observatorio SENAMHI: estado de estaciones, series horarias y umbrales.
- GeoServer PHISIS de SENAMHI: avisos hidrológicos y llenado de reservorios.
- Avisos meteorológicos de SENAMHI para Catacaos, Chulucanas y Sullana, y los avisos de lluvia próximos que alcanzan a Piura.
- Lluvia horaria de 8 estaciones automáticas de SENAMHI en la cuenca alta, y lluvia diaria de ayer en Piura.
- Informe hidrometeorológico diario del PECHP (Gobierno Regional Piura): Puente Sánchez Cerro y Poechos.

El detalle y las limitaciones están en [`docs/fuentes-datos-rio-piura.md`](docs/fuentes-datos-rio-piura.md). SENAMHI publica estos datos en tiempo casi real, sujetos a revisión y validación.

## Cómo funciona

```
[pipeline] → data/latest.json, data/history/*.csv, data/boletin.txt → [sitio estático]
```

- `pipeline/`: consulta las fuentes una vez por hora y por estación, normaliza, valida, calcula estado y tendencia, y escribe `data/`.
- `site/`: HTML, CSS y JavaScript sin dependencias externas. Lee solo `data/latest.json`.
- `.github/workflows/fetch.yml`: arma y publica el sitio en GitHub Pages con cada commit a `main`. Los datos se consultan desde un equipo en el Perú con `pipeline/actualizar_local.ps1`, porque SENAMHI no responde desde los servidores de GitHub.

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
