"""D86: la lluvia de cada hora en todas las estaciones automáticas de Piura.

Las estaciones son las que publican lluvia en la consulta nacional de la última hora
(/api/station/variables/LLUVIA/stations) y que el catálogo de SENAMHI (/api/station/stations/actives) pone en el
departamento de Piura (departmentId «20»). El distrito de cada una es el del catálogo («20» + provinceId +
districtId), no el cruce con los límites distritales: ese cruce pone la estación Lancones en Querecotillo.

Para cada uno de los 65 distritos: sus estaciones (own) y las más cercanas de fuera (near), con los km desde la capital
del distrito (capitales_piura.json, el mismo punto que la lluvia diaria de lluvia.html y Mi zona).
"""
from __future__ import annotations

import json
import math

from pipeline.settings import CONFIG_DIR

PIURA = "20"
# Lo que se guarda de cada estación del catálogo (data/cache/estaciones_activas.json).
CATALOG_FIELDS = ("stationId", "name", "typeId", "categoryAbbreviation", "subTypeId", "provinceId", "districtId",
                  "latitude", "longitude", "altitude")
# Cuántas estaciones cercanas se guardan por distrito: el sitio usa la primera con dato reciente.
NEAR = 5
SMALL = {"de", "del", "la", "las", "los", "el", "y"}


def piura_catalog(rows: list[dict]) -> list[dict]:
    """Las estaciones del catálogo en el departamento de Piura, solo con los campos que se usan."""
    return [{k: r.get(k) for k in CATALOG_FIELDS} for r in rows or [] if str(r.get("departmentId")) == PIURA and r.get("stationId")]


def ubigeo_of(row: dict) -> str | None:
    prov, dist = str(row.get("provinceId") or ""), str(row.get("districtId") or "")
    return f"{PIURA}{prov}{dist}" if len(prov) == 2 and len(dist) == 2 else None


def title_name(raw: str) -> str:
    """«CORRAL DEL MEDIO» → «Corral del Medio» (como stationName de lluvia.js)."""
    words = str(raw or "").lower().split()
    return " ".join(w if i and w in SMALL else w[:1].upper() + w[1:] for i, w in enumerate(words))


def coord(value) -> float | None:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) and v != 0 else None


def districts() -> dict[str, dict]:
    """{ubigeo: {name, province}} de los 65 distritos (distritos_piura.geojson)."""
    geo = json.loads((CONFIG_DIR / "distritos_piura.geojson").read_text(encoding="utf-8"))
    return {f["properties"]["ubigeo"]: {"name": f["properties"]["name"], "province": f["properties"]["province"]}
            for f in geo["features"]}


def capitals() -> dict[str, tuple[float, float]]:
    """{ubigeo: (lat, lon)} de la capital de cada distrito (capitales_piura.json)."""
    caps = json.loads((CONFIG_DIR / "capitales_piura.json").read_text(encoding="utf-8"))["capitals"]
    return {u: (c["lat"], c["lon"]) for u, c in caps.items()}


def km_between(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(h))


def by_district(stations: list, caps: dict[str, tuple[float, float]]) -> dict[str, dict]:
    """{ubigeo: {own: [códigos], near: [[código, km], ...]}} para cada distrito con capital. stations: objetos con
    code, ubigeo, lat y lon (RainNow). near: las NEAR estaciones de fuera del distrito más cercanas a su capital."""
    out = {}
    placed = [s for s in stations if s.lat is not None and s.lon is not None]
    for ubigeo, cap in sorted(caps.items()):
        own = sorted(s.code for s in stations if s.ubigeo == ubigeo)
        others = sorted(((s.code, round(km_between(cap, (s.lat, s.lon)), 1)) for s in placed if s.ubigeo != ubigeo),
                        key=lambda x: (x[1], x[0]))
        out[ubigeo] = {"own": own, "near": others[:NEAR]}
    return out
