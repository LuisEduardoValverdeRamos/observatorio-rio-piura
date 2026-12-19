"""Capitales de los 65 distritos de Piura (D75), para el mapa de cada distrito en quebradas.html y para decir si el
aviso de quebradas señala la capital. Se corre a mano (los límites y las capitales no cambian cada hora):

    python -m pipeline.capitales

Fuente: la capa de centros poblados de INEI que publica el GeoServer de SENAMHI (g_siged:centros_poblados): nombre,
ubigeo, código del centro poblado (el mismo de la capa ccpp_filter del aviso), punto y si es capital (1 departamento,
2 provincia, 3 distrito). El punto de INEI de la ciudad de Piura cae a 6 km del centro: si el distrito tiene lugar en
Mi zona (places.json, punto de OpenStreetMap), va ese, el mismo que usa el resto del sitio. Escribe
pipeline/config/capitales_piura.json.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

from pipeline.client import Client
from pipeline.settings import CONFIG_DIR
from pipeline.transform.ravines import load_names, place_name

URL = "https://idesep.senamhi.gob.pe/geoserver/g_siged/ows"
OUT = CONFIG_DIR / "capitales_piura.json"


def fetch(client: Client) -> list[dict]:
    payload = client.get_json(URL, {
        "service": "WFS",
        "version": "1.0.0",
        "request": "GetFeature",
        "outputFormat": "application/json",
        "typeName": "g_siged:centros_poblados",
        "CQL_FILTER": "departamen='PIURA' AND capital>0",
        "propertyName": "nomccpp_17,ubigeo,codccpp,capital,latitud,longitud",
    })
    return [f.get("properties") or {} for f in payload.get("features") or []]


def build(rows: list[dict], places: list[dict], names: dict[str, str]) -> dict:
    own = {p["ubigeo"]: p for p in places if p.get("kind") == "distrito" and p.get("ubigeo")}
    capitals = {}
    for r in sorted(rows, key=lambda r: r["ubigeo"]):
        p = own.get(r["ubigeo"])
        lat, lon = (p["lat"], p["lon"]) if p else (float(r["latitud"]), float(r["longitud"]))
        capitals[r["ubigeo"]] = {
            "name": place_name(r["nomccpp_17"], names),
            "code": r["codccpp"],
            "rank": int(r["capital"]),
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            "point": "Mi zona (OpenStreetMap)" if p else "INEI",
        }
    return capitals


def main() -> None:
    names, _ = load_names()
    places = json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8"))["places"]
    rows = fetch(Client())
    capitals = build(rows, places, names)
    if len(capitals) != 65:
        raise SystemExit(f"Se esperaban 65 capitales y llegaron {len(capitals)}")
    doc = {
        "source": "INEI, centros poblados (capa g_siged:centros_poblados del GeoServer de SENAMHI, "
                  "https://idesep.senamhi.gob.pe/geoserver/g_siged/ows), campo capital: 1 departamento, 2 provincia, 3 distrito. "
                  f"Consultado el {datetime.now(timezone.utc):%Y-%m-%d}.",
        "point": "El de Mi zona (pipeline/config/places.json, OpenStreetMap) si el distrito tiene lugar; si no, el de INEI.",
        "capitals": capitals,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(capitals)} capitales en {OUT}")


if __name__ == "__main__":
    main()
