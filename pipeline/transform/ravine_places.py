"""Aviso de activación de quebradas hasta el centro poblado (D75): de las capas de SENAMHI a data/quebradas.json.

Además de las zonas (g_acti_quebrada:view_av_activ_qdra), SENAMHI publica lo que cae dentro de ellas: centros poblados
(con habitantes y viviendas), escuelas, establecimientos de salud y tramos de vía nacional, departamental y vecinal. El
cruce es de SENAMHI; aquí solo se ordena por distrito (ubigeo de INEI) y se comprueba:
- que todas las capas sean del día del aviso de zonas;
- que los centros poblados de cada nivel sean tantos como dicen los totales de SENAMHI (tot_dep_niv2 a tot_dep_niv4;
  cada fila trae solo el de su nivel).
Si algo no coincide, el archivo lleva solo las zonas. Una capa que no respondió queda en null y las demás siguen.

Cada zona conserva su polígono simplificado (rings) o, si mide menos de POINT_MAX_KM2, solo su punto (at). No se guarda
respons (el usuario del analista) ni la geometría de las vías: de ellas, los metros por distrito, tipo y nivel.
"""

from __future__ import annotations

import json
import math
import re
from collections import defaultdict
from datetime import datetime

from pipeline.settings import CONFIG_DIR
from pipeline.transform.ravines import SMALL_WORDS, _rings, level_texts, load_names, plain, simplify, zone_level

# Una zona de menos de 1 km² se dibuja como punto; las demás, como área (pedido de Luis, 19-dic-2026).
POINT_MAX_KM2 = 1.0
# Tolerancia del contorno (Douglas-Peucker), en grados: 0,0008° son unos 90 m. El mapa de un distrito grande (Huarmaca,
# unos 60 km de lado) mide unos 270 px en la computadora: 90 m son menos de medio píxel.
RING_TOLERANCE = 0.0008
DIGITS = 4
KM_PER_DEG_LAT = 110.57
KM_PER_DEG_LON = 111.32
ROAD_TYPES = ("nacional", "departamental", "vecinal")
SOURCE = "SENAMHI, aviso de activación de quebradas (GeoServer, espacio g_acti_quebrada)"


def district_index() -> tuple[dict[str, str], dict[str, list[str]], dict[str, str]]:
    """Ubigeo de cada distrito de Piura (pipeline/config/distritos_piura.geojson, INEI): por «DISTRITO|PROVINCIA» y por
    distrito solo (hay dos Salitral), sin tildes; y el nombre del sitio de cada ubigeo."""
    doc = json.loads((CONFIG_DIR / "distritos_piura.geojson").read_text(encoding="utf-8"))
    by_pair, by_name, names = {}, defaultdict(list), {}
    for f in doc["features"]:
        p = f["properties"]
        by_pair[f"{plain(p['name_inei'])}|{plain(p['province'])}"] = p["ubigeo"]
        by_name[plain(p["name_inei"])].append(p["ubigeo"])
        names[p["ubigeo"]] = p["name"]
    return by_pair, dict(by_name), names


def ubigeo_of(district: str | None, province: str | None, by_pair: dict, by_name: dict) -> str | None:
    """El ubigeo de un distrito por su nombre y su provincia; sin provincia, solo si el nombre no se repite."""
    key = f"{plain(district)}|{plain(province)}"
    if key in by_pair:
        return by_pair[key]
    same = by_name.get(plain(district)) or []
    return same[0] if len(same) == 1 else None


def _km(ring: list[list[float]], lat0: float) -> list[tuple[float, float]]:
    k = KM_PER_DEG_LON * math.cos(math.radians(lat0))
    return [(float(p[0]) * k, float(p[1]) * KM_PER_DEG_LAT) for p in ring]


def _shoelace(points: list[tuple[float, float]]) -> float:
    return abs(sum(points[i - 1][0] * points[i][1] - points[i][0] * points[i - 1][1] for i in range(len(points)))) / 2


def area_km2(geometry: dict | None) -> float:
    """Área de un Polygon o MultiPolygon de GeoJSON en km² (proyección plana a la latitud media: en zonas de pocos km, el
    error es mucho menor que el redondeo)."""
    g = geometry or {}
    coords = g.get("coordinates") or []
    polygons = coords if g.get("type") == "MultiPolygon" else [coords] if g.get("type") == "Polygon" else []
    total = 0.0
    for poly in polygons:
        rings = [r for r in poly if isinstance(r, list) and len(r) >= 4]
        if not rings:
            continue
        lat0 = sum(float(p[1]) for p in rings[0]) / len(rings[0])
        total += _shoelace(_km(rings[0], lat0)) - sum(_shoelace(_km(h, lat0)) for h in rings[1:])
    return max(total, 0.0)


def _center(geometry: dict | None) -> list[float] | None:
    """Centro del rectángulo envolvente (como el de ravines.parse), [lon, lat]."""
    pts = [p for ring in _rings(geometry) for p in ring]
    if not pts:
        return None
    lons, lats = [float(p[0]) for p in pts], [float(p[1]) for p in pts]
    return [round((min(lons) + max(lons)) / 2, DIGITS), round((min(lats) + max(lats)) / 2, DIGITS)]


def zone_rings(geometry: dict | None) -> list[list[list[float]]]:
    """El anillo exterior de cada parte, redondeado, simplificado con RING_TOLERANCE y sin repetir el primer punto al
    final. Sale la parte que queda en menos de 3 puntos."""
    out = []
    for ring in _rings(geometry):
        points = []
        for p in ring:
            q = (round(float(p[0]), DIGITS), round(float(p[1]), DIGITS))
            if not points or q != points[-1]:
                points.append(q)
        if points[0] != points[-1]:
            points.append(points[0])
        kept = simplify(points, RING_TOLERANCE)[:-1]
        if len(set(kept)) >= 3:
            out.append([[lon, lat] for lon, lat in kept])
    return out


def _date(value: object) -> str | None:
    return str(value)[:10] if value else None


def _int(value: object) -> int | None:
    try:
        return int(round(float(value)))
    except (TypeError, ValueError):
        return None


def _at(p: dict) -> list[float] | None:
    try:
        return [round(float(p["longitud"]), DIGITS), round(float(p["latitud"]), DIGITS)]
    except (KeyError, TypeError, ValueError):
        return None


def title(text: object, names: dict[str, str]) -> str:
    """Nombre de un centro poblado, una escuela o un establecimiento: el de names si lo tiene; si no, cada palabra con
    mayúscula inicial, también después de un paréntesis, un guion, una barra o un punto («FREJOLITO DE ANDURCO (ANDURCO)» → «Frejolito de
    Andurco (Andurco)»), y de, la, los… en minúscula salvo al comienzo."""
    if plain(text) in names:
        return names[plain(text)]
    words = " ".join(str(text or "").split()).lower().split(" ")
    up = lambda w: re.sub(r"^([^\w]*)(\w)", lambda m: m.group(1) + m.group(2).upper(), w)  # noqa: E731
    return " ".join(w if i and w in SMALL_WORDS else re.sub(r"([(\-/.])(\w)", lambda m: m.group(1) + m.group(2).upper(), up(w)) for i, w in enumerate(words))


def sentence(text: object) -> str:
    """«ESTABLECIMIENTO DE SALUD SIN INTERNAMIENTO» → «Establecimiento de salud sin internamiento»."""
    t = " ".join(str(text or "").split()).lower()
    return t[:1].upper() + t[1:]


def zones_of(features: list[dict], date: str | None, by_pair: dict, by_name: dict) -> list[dict]:
    """Las zonas del día date: nivel (zone_level: el campo «nivel» o, sin él, su texto; D89), ubigeo, área y su polígono
    simplificado o, si es chica, solo su punto."""
    texts = level_texts()
    out = []
    for f in features:
        p = f.get("properties") or {}
        level = zone_level(p, texts)
        geometry = f.get("geometry")
        at = _center(geometry)
        if level is None or not at or _date(p.get("fecha")) != date:
            continue
        km2 = area_km2(geometry)
        zone = {"level": level, "ubigeo": ubigeo_of(p.get("nombdist"), p.get("nombprov"), by_pair, by_name),
                "km2": round(km2, 2), "at": at}
        rings = zone_rings(geometry) if km2 >= POINT_MAX_KM2 else []
        if rings:
            zone["rings"] = rings
        out.append(zone)
    return sorted(out, key=lambda z: (-z.get("level"), z.get("ubigeo") or "", z["at"]))


def places_of(rows: list[dict], names: dict) -> list[dict]:
    """Centros poblados: nombre, ubigeo, código de INEI, nivel, habitantes, viviendas y punto, como los trae la capa."""
    out = [{
        "name": title(r.get("arnombre"), names),
        "ubigeo": str(r.get("ubigeo") or ""),
        "code": str(r.get("codccpp") or ""),
        "level": _int(r.get("nivel")),
        "pop": _int(r.get("pob_total")),
        "homes": _int(r.get("viv_total")),
        "at": _at(r),
    } for r in rows]
    return sorted(out, key=lambda c: (-(c["level"] or 0), -(c["pop"] or 0), c["name"]))


def schools_of(rows: list[dict], names: dict) -> list[dict]:
    """Escuelas: nombre (cenedu; a veces solo un número), lugar (dircen), alumnos, ubigeo, nivel y punto."""
    out = [{
        "name": title(r.get("cenedu"), names),
        "place": title(r.get("dircen"), names) if r.get("dircen") else None,
        "students": _int(r.get("talumno")),
        "ubigeo": str(r.get("iddistrito") or ""),
        "level": _int(r.get("nivel")),
        "at": _at(r),
    } for r in rows]
    return sorted(out, key=lambda s: (s["ubigeo"], -(s["level"] or 0), s["name"]))


def health_of(rows: list[dict], names: dict) -> list[dict]:
    """Establecimientos de salud: nombre, categoría, ubigeo, nivel y punto."""
    out = [{
        "name": title(r.get("nombre_del"), names),
        "category": sentence(r.get("categoria")),
        "ubigeo": str(r.get("estubigeo") or ""),
        "level": _int(r.get("nivel")),
        "at": _at(r),
    } for r in rows]
    return sorted(out, key=lambda s: (s["ubigeo"], -(s["level"] or 0), s["name"]))


def roads_of(layers: dict[str, list[dict] | None], by_pair: dict, by_name: dict) -> tuple[list[dict], int]:
    """Metros de vía dentro de las zonas por tipo, distrito y nivel, y cuántos tramos no se pudieron ubicar en un
    distrito. Solo de las capas que respondieron."""
    total: dict[tuple, float] = defaultdict(float)
    lost = 0
    for kind in ROAD_TYPES:
        for r in layers.get(f"vial_{kind}") or []:
            ubigeo = ubigeo_of(r.get("nombdist"), r.get("nombprov"), by_pair, by_name)
            level = _int(r.get("nivel"))
            if not ubigeo or level is None:
                lost += 1
                continue
            total[(kind, ubigeo, level)] += float(r.get("longitud") or 0)
    rows = [{"type": k, "ubigeo": u, "level": lv, "m": round(m)} for (k, u, lv), m in total.items()]
    return sorted(rows, key=lambda r: (r["ubigeo"], ROAD_TYPES.index(r["type"]), -r["level"])), lost


def check(date: str | None, layers: dict[str, list[dict] | None]) -> dict:
    """Comprobación de D75: la fecha de cada capa que respondió es la del aviso de zonas, y los centros poblados de cada
    nivel son tantos como los totales de SENAMHI (tot_dep_niv2 a tot_dep_niv4, y tot_dep para todos). problems: qué no
    coincide, en palabras; ok: ninguno."""
    problems = []
    for key, rows in layers.items():
        if rows is None:
            continue
        other = sorted({d for d in (_date(r.get("fecha")) for r in rows) if d != date}, key=str)
        if other:
            problems.append(f"{key}: fecha {', '.join(str(d) for d in other)} en vez de {date}")
    levels = []
    ccpp = layers.get("ccpp")
    if ccpp is not None:
        for lv in (2, 3, 4):
            mine = [r for r in ccpp if _int(r.get("nivel")) == lv]
            theirs = {_int(r.get(f"tot_dep_niv{lv}")) for r in mine}
            senamhi = theirs.pop() if len(theirs) == 1 else None
            levels.append({"level": lv, "count": len(mine), "senamhi": senamhi if mine else 0})
            if mine and senamhi != len(mine):
                problems.append(f"ccpp nivel {lv}: {len(mine)} filas y SENAMHI dice {senamhi if senamhi is not None else 'otra cosa'}")
        totals = {_int(r.get("tot_dep")) for r in ccpp}
        if ccpp and totals != {len(ccpp)}:
            problems.append(f"ccpp: {len(ccpp)} filas y SENAMHI dice {', '.join(str(t) for t in sorted(totals, key=str))}")
    return {"ok": not problems, "levels": levels, "problems": problems}


def build(features: list[dict], date: str | None, layers: dict[str, list[dict] | Exception], fetched_at: datetime) -> dict:
    """data/quebradas.json. layers: las filas de cada capa de RAVINE_LAYERS, o la excepción si no respondió."""
    names, _ = load_names()
    by_pair, by_name, _ = district_index()
    ok_layers = {k: (None if isinstance(v, Exception) else v) for k, v in layers.items()}
    status = {k: {"ok": not isinstance(v, Exception), "rows": None if isinstance(v, Exception) else len(v),
                  "error": str(v) if isinstance(v, Exception) else None} for k, v in layers.items()}
    result = check(date, ok_layers)
    doc = {
        "date": date,
        "source": SOURCE,
        "fetched_at_utc": fetched_at.isoformat().replace("+00:00", "Z"),
        "layers": status,
        "check": result,
        "zones": zones_of(features, date, by_pair, by_name),
        "places": None, "schools": None, "health": None, "roads": None,
    }
    if not result["ok"]:
        return doc
    if ok_layers.get("ccpp") is not None:
        doc["places"] = places_of(ok_layers["ccpp"], names)
    if ok_layers.get("iiee") is not None:
        doc["schools"] = schools_of(ok_layers["iiee"], names)
    if ok_layers.get("eess") is not None:
        doc["health"] = health_of(ok_layers["eess"], names)
    if any(ok_layers.get(f"vial_{k}") is not None for k in ROAD_TYPES):
        doc["roads"], doc["check"]["roads_without_district"] = roads_of(ok_layers, by_pair, by_name)
    return doc


def same_content(a: dict | None, b: dict | None) -> bool:
    """¿Dicen lo mismo dos archivos, sin contar la hora de la consulta? (Para no reescribir el archivo cada hora.)"""
    strip = lambda d: {k: v for k, v in (d or {}).items() if k != "fetched_at_utc"}  # noqa: E731
    return a is not None and b is not None and strip(a) == strip(b)
