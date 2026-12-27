"""Fondo del mapa de la imagen de vista previa (D106): se baja una sola vez de OpenStreetMap y se guarda en el
repositorio; el armado del sitio solo dibuja encima los puntos, los números y la curva (pipeline/bulletin/preview.py).

    python -I analysis/mapa/vista_previa_fondo.py

Pide las teselas de zoom 9 del estilo estándar (tile.openstreetmap.org) que cubren el recuadro, con el User-Agent del
proyecto y un segundo entre pedido y pedido (política de uso de las teselas de OSM: uso liviano, con identificación y
el crédito «© colaboradores de OpenStreetMap»). Escribe pipeline/config/vista-previa-fondo.png (700 × 630, a escala 1:1
de la imagen final) y vista-previa-fondo.json (zoom y esquina en píxeles del mundo, para ubicar las estaciones). Los
datos de OpenStreetMap tienen licencia ODbL.
"""

from __future__ import annotations

import io
import json
import math
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from PIL import Image  # noqa: E402

from pipeline.settings import USER_AGENT  # noqa: E402

ZOOM = 9
WIDTH, HEIGHT = 700, 630
# Centro del recuadro: del Chira en Amotape (oeste) a la sierra de Morropón (este), del Ecuador (norte) al Bajo Piura y
# Sechura (sur). Las estaciones del Tumbes quedan fuera: son de referencia.
CENTER_LON, CENTER_LAT = -80.49, -5.085
OUT_PNG = ROOT / "pipeline" / "config" / "vista-previa-fondo.png"
OUT_JSON = ROOT / "pipeline" / "config" / "vista-previa-fondo.json"
TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"


def world_px(lon: float, lat: float, z: int = ZOOM) -> tuple[float, float]:
    n = 256 * 2 ** z
    s = math.sin(math.radians(lat))
    return (lon + 180) / 360 * n, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def main() -> int:
    cx, cy = world_px(CENTER_LON, CENTER_LAT)
    x0, y0 = round(cx - WIDTH / 2), round(cy - HEIGHT / 2)
    tx0, ty0, tx1, ty1 = x0 // 256, y0 // 256, (x0 + WIDTH - 1) // 256, (y0 + HEIGHT - 1) // 256
    mosaic = Image.new("RGB", ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256), (255, 255, 255))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            req = urllib.request.Request(TILE_URL.format(z=ZOOM, x=tx, y=ty), headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as r:
                tile = Image.open(io.BytesIO(r.read())).convert("RGB")
            mosaic.paste(tile, ((tx - tx0) * 256, (ty - ty0) * 256))
            print(f"tesela {ZOOM}/{tx}/{ty}")
            time.sleep(1)
    crop = mosaic.crop((x0 - tx0 * 256, y0 - ty0 * 256, x0 - tx0 * 256 + WIDTH, y0 - ty0 * 256 + HEIGHT))
    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    crop.save(OUT_PNG, "PNG", optimize=True)
    OUT_JSON.write_text(json.dumps({
        "zoom": ZOOM, "x0": x0, "y0": y0, "width": WIDTH, "height": HEIGHT,
        "source": "© colaboradores de OpenStreetMap (ODbL), teselas del estilo estándar, zoom 9",
        "downloaded": time.strftime("%Y-%m-%d"),
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{OUT_PNG} ({OUT_PNG.stat().st_size // 1024} KB), {(tx1 - tx0 + 1) * (ty1 - ty0 + 1)} teselas")
    return 0


if __name__ == "__main__":
    sys.exit(main())
