"""Coordenadas de las estaciones de lluvia de SENAMHI en Piura, para el mapa de la página de Lluvia.

La lista de lluvia diaria (/meteorology/observations) no trae coordenadas en lo que guarda el pipeline: se
toman una vez del catálogo de estaciones activas de SENAMHI (/station/stations/actives, la lista que usa su
web; docs/fuentes-pendientes.md §5.2) y se guardan en pipeline/config/rain_geo.json. Es una sola consulta;
se vuelve a correr solo si aparecen estaciones nuevas sin ubicación.

Uso:  python pipeline/geo_lluvia.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pipeline.client import Client
from pipeline.settings import SENAMHI_API, SENAMHI_API_PUBLIC
from pipeline.sources.senamhi_api import _data

OUT = Path(__file__).resolve().parent / "config" / "rain_geo.json"


def pick(row: dict, *keys: str):
    for k in keys:
        if row.get(k) not in (None, ""):
            return row[k]
    return None


def main() -> int:
    rows = _data(Client().get_json(f"{SENAMHI_API}/station/stations/actives"))
    if isinstance(rows, dict):
        rows = rows.get("stations") or rows.get("items") or []
    piura = [r for r in rows if str(pick(r, "departmentId", "department_id") or "") == "20"
             or str(pick(r, "department", "departmentName") or "").upper() == "PIURA"]
    if not piura:
        print("El catálogo no trajo estaciones de Piura; claves de la primera fila:", sorted(rows[0]) if rows else "lista vacía")
        return 1
    stations = {}
    for r in piura:
        code = str(pick(r, "stationId", "code", "id", "key") or "")
        lat, lon = pick(r, "latitude", "lat"), pick(r, "longitude", "lon", "lng")
        if not code or lat is None or lon is None:
            continue
        stations[code] = {
            "name": pick(r, "name", "stationName") or "",
            "lat": round(float(lat), 5),
            "lon": round(float(lon), 5),
            "alt": pick(r, "altitude", "alt"),
            "type": pick(r, "type", "stationType", "category"),
        }
    # Las estaciones de la temporada («daily», de pipeline/temporada_lluvia.py) se conservan.
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    doc = {
        "source": f"SENAMHI, catálogo de estaciones activas ({SENAMHI_API_PUBLIC}/station/stations/actives)",
        **({"daily": old["daily"]} if old.get("daily") else {}),
        "stations": dict(sorted(stations.items())),
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{OUT}: {len(stations)} estaciones de Piura")
    return 0


if __name__ == "__main__":
    sys.exit(main())
