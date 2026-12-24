"""Estaciones de lluvia de la temporada y recuadros de las zonas del mapa de la página «Lluvia».

La lista de lluvia diaria de SENAMHI (rain_day en data/latest.json) cambia cada día: unas estaciones publican y
otras no. Este script recorre el historial de git de data/latest.json, sin consultar a SENAMHI ni a ninguna otra
fuente, y:
1. guarda en pipeline/config/rain_geo.json («daily») los códigos que dieron lluvia diaria desde el 27-nov-2026.
   El mapa «¿Dónde se mide la lluvia?» dibuja solo esas y las de la lluvia de cada hora (rain_stations de
   stations.yml), no todo el catálogo: una estación del catálogo que nunca dio lluvia no se muestra;
2. escribe en pipeline/config/rain_zones.yml el recuadro de cada zona (bbox), con las estaciones de esa zona
   vistas en la temporada y un margen, y el de «Todo» (all.bbox), con todas las estaciones y los pueblos
   rotulados, con un margen del 8 %.

Uso, desde la raíz del repositorio (lee solo el historial local de git):
    python pipeline/temporada_lluvia.py                    # desde el 27-nov-2026
    python pipeline/temporada_lluvia.py --since 2026-12-01
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import unicodedata
from collections.abc import Iterable, Iterator
from pathlib import Path

import yaml

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pipeline.settings import CONFIG_DIR, ROOT, load_config

SINCE = "2026-11-27"
GEO_PATH = CONFIG_DIR / "rain_geo.json"
ZONES_PATH = CONFIG_DIR / "rain_zones.yml"
# Las estaciones de la lluvia de cada hora que no salen en la lista del día van a la zona alta de su cuenca, como
# en lluvia.js (RM_BASIN_ZONE).
BASIN_ZONE = {"PIURA": "piura-alto", "CHIRA": "chira-alto"}
# Margen de cada zona: el 10 % de su lado mayor y, como mínimo, 0,05° (unos 5 km): el ícono de una estación del
# borde cabe entero con la zona ampliada.
ZONE_PAD = 0.10
ZONE_PAD_MIN = 0.05
# Margen de «Todo»: ninguno (D60). El recuadro es el de la información (estaciones y pueblos); el margen lo pone el
# mapa en px (lluvia.js, fitFrame: 16 px más medio ícono), para que el mar y la zona sin datos no pasen del 15 %. Antes,
# el 8 % de cada lado: un cuarto del mapa era margen.
ALL_PAD = 0.0


def plain(text: str | None) -> str:
    """Sin tildes ni diferencia de mayúsculas, como plain() de comun.js."""
    return unicodedata.normalize("NFD", str(text or "")).encode("ascii", "ignore").decode().upper().strip()


def site_key(code: str) -> str:
    """«P-5.3398_-79.8579_MALACASI-2» → «P-5.3398_-79.8579»: la misma estación con otro nombre (como
    rainDayList en lluvia.js). Los demás códigos quedan igual."""
    return "_".join(str(code).split("_")[:2])


def snapshots(repo: Path = ROOT, path: str = "data/latest.json") -> Iterator[dict]:
    """Cada versión de data/latest.json en el historial de git, de la más nueva a la más vieja."""
    log = subprocess.run(["git", "-C", str(repo), "log", "--format=%H", "--", path],
                         capture_output=True, text=True, check=True).stdout.split()
    for commit in log:
        raw = subprocess.run(["git", "-C", str(repo), "show", f"{commit}:{path}"], capture_output=True, check=False).stdout
        try:
            yield json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            continue


def season_stations(docs: Iterable[dict], since: str = SINCE) -> dict[str, dict]:
    """Estaciones que aparecieron en la lluvia diaria (rain_day) desde la fecha since, por site_key:
    {clave: {"district": último distrito publicado, "days": [fechas]}}."""
    seen: dict[str, dict] = {}
    for doc in docs:
        day = (doc or {}).get("rain_day") or {}
        date = str(day.get("date") or "")
        if not date or date < since:
            continue
        for s in day.get("stations") or []:
            key = site_key(s.get("code", ""))
            if not key:
                continue
            item = seen.setdefault(key, {"district": s.get("district") or "", "days": set()})
            item["days"].add(date)
    return {k: {"district": v["district"], "days": sorted(v["days"])} for k, v in sorted(seen.items())}


def season_from_geo(doc: dict) -> dict[str, dict]:
    """Las estaciones de la temporada guardadas en rain_geo.json («daily»), con la forma de season_stations (sin días)."""
    daily = doc.get("daily") or {}
    districts = daily.get("districts") or {}
    return {k: {"district": districts.get(k, ""), "days": []} for k in daily.get("codes") or []}


def place(key: str, geo: dict) -> tuple[float, float] | None:
    """(latitud, longitud) de una estación: del catálogo (rain_geo.json) o de su código «P-lat_lon», como placeOf
    en lluvia.js. None si no se sabe (las «NN» de SENAMHI)."""
    own = geo.get(key)
    if own and own.get("lat") is not None and own.get("lon") is not None:
        return float(own["lat"]), float(own["lon"])
    m = re.match(r"^P(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)", key)
    return (float(m.group(1)), float(m.group(2))) if m else None


def zone_of(code: str, district: str, cfg: dict) -> str | None:
    """Zona de una estación, con la regla de zoneOf (lluvia.js): «otras» por código; luego por código (completo
    o hasta antes de un «_»); luego por distrito. None = «Otras estaciones»."""
    listed = lambda z: any(code == str(c) or code.startswith(f"{c}_") for c in (z or {}).get("stations") or [])
    if listed(cfg.get("other")):
        return None
    for z in cfg.get("zones") or []:
        if listed(z):
            return z["id"]
    for z in cfg.get("zones") or []:
        if any(plain(d) == plain(district) for d in z.get("districts") or []):
            return z["id"]
    return None


def _outward(west: float, south: float, east: float, north: float) -> list[float]:
    """Redondea un recuadro hacia afuera a 0,001°."""
    floor = lambda v: math.floor(v * 1000 + 1e-9) / 1000
    ceil = lambda v: math.ceil(v * 1000 - 1e-9) / 1000
    return [floor(west), floor(south), ceil(east), ceil(north)]


def bbox(points: list[tuple[float, float]], pad: float, pad_min: float = 0.0) -> list[float]:
    """[oeste, sur, este, norte] en grados de los puntos (latitud, longitud), con un margen de pad veces el lado
    mayor (o pad_min, si es más), redondeado hacia afuera."""
    lats = [p[0] for p in points]
    lons = [p[1] for p in points]
    m = max(pad * max(max(lats) - min(lats), max(lons) - min(lons)), pad_min)
    return _outward(min(lons) - m, min(lats) - m, max(lons) + m, max(lats) + m)


def all_bbox(points: list[tuple[float, float]], pad: float = ALL_PAD) -> list[float]:
    """Recuadro de «Todo»: todos los puntos con un margen de pad veces cada lado (8 %)."""
    lats = [p[0] for p in points]
    lons = [p[1] for p in points]
    mx, my = pad * (max(lons) - min(lons)), pad * (max(lats) - min(lats))
    return _outward(min(lons) - mx, min(lats) - my, max(lons) + mx, max(lats) + my)


def zone_points(season: dict[str, dict], hourly: list[dict], geo: dict, cfg: dict) -> dict[str | None, list]:
    """Puntos (latitud, longitud) de cada zona: las estaciones de la temporada y las de la lluvia de cada hora."""
    out: dict[str | None, list] = {}
    for key, item in season.items():
        p = place(key, geo)
        if p:
            out.setdefault(zone_of(key, item["district"], cfg), []).append(p)
    for st in hourly:
        item = season.get(site_key(st["code"]))
        # D83: las automáticas de la ciudad (zone «ciudad» en stations.yml) van en la zona de la ciudad y el Bajo Piura,
        # no en la de su cuenca.
        zone = (zone_of(st["code"], item["district"], cfg) if item
                else "ciudad-bajo-piura" if st.get("zone") == "ciudad" else BASIN_ZONE.get(plain(st["basin"])))
        out.setdefault(zone, []).append((float(st["lat"]), float(st["lon"])))
    return out


def boxes(season: dict[str, dict], hourly: list[dict], geo: dict, cfg: dict) -> dict[str, list[float]]:
    """Recuadro de cada zona con estaciones y el de «Todo» (clave «all»), con los pueblos rotulados."""
    pts = zone_points(season, hourly, geo, cfg)
    out = {z["id"]: bbox(pts[z["id"]], ZONE_PAD, ZONE_PAD_MIN) for z in cfg.get("zones") or [] if pts.get(z["id"])}
    towns = [(float(t["lat"]), float(t["lon"])) for t in cfg.get("towns") or []]
    out["all"] = all_bbox([p for group in pts.values() for p in group] + towns)
    return out


def fmt_bbox(b: list[float]) -> str:
    return "[" + ", ".join(f"{v:.3f}" for v in b) + "]"


def set_bboxes(text: str, found: dict[str, list[float]]) -> str:
    """Escribe en el texto de rain_zones.yml el bbox de cada zona (en la línea «bbox:» de su bloque o, si no la
    tiene, después de su «title:») y el de «Todo» (bloque «all:»), sin tocar lo demás ni los comentarios."""
    lines = text.split("\n")
    owner: list[str | None] = []  # id de la zona (o «all») del bloque de cada línea
    block = None
    for line in lines:
        m = re.match(r"^  - id: (\S+)\s*$", line)
        if m:
            block = m.group(1)
        elif re.match(r"^all:\s*$", line):
            block = "all"
        elif re.match(r"^\S", line):
            block = None
        owner.append(block)
    has_bbox = {owner[i] for i, line in enumerate(lines) if re.match(r"^\s+bbox:", line)}
    out: list[str] = []
    done: set[str] = set()
    for i, line in enumerate(lines):
        block = owner[i]
        indent = line[: len(line) - len(line.lstrip())]
        if block in found and re.match(r"^\s+bbox:", line):
            out.append(f"{indent}bbox: {fmt_bbox(found[block])}")
            done.add(block)
            continue
        out.append(line)
        if block in found and block not in has_bbox and block not in done and re.match(r"^\s+title:", line):
            out.append(f"{indent}bbox: {fmt_bbox(found[block])}")
            done.add(block)
    missing = set(found) - done
    if missing:
        raise ValueError(f"rain_zones.yml no tiene un bloque con title para: {', '.join(sorted(missing))}")
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--since", default=SINCE, help="primera fecha de la lluvia diaria (AAAA-MM-DD)")
    args = ap.parse_args(argv)

    season = season_stations(snapshots(), args.since)
    if not season:
        print("El historial de data/latest.json no tiene lluvia diaria desde", args.since)
        return 1
    doc = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    geo = doc.get("stations") or {}
    days = sorted({d for item in season.values() for d in item["days"]})
    doc = {
        "source": doc.get("source"),
        "daily": {
            "note": "Estaciones de la lluvia diaria de SENAMHI (rain_day) vistas en el historial de data/latest.json; "
                    "las escribe pipeline/temporada_lluvia.py.",
            "since": days[0],
            "until": days[-1],
            "codes": sorted(season),
            # Último distrito publicado de cada una: con él se asigna su zona (zone_of) y se rehacen los recuadros.
            "districts": {k: v["district"] for k, v in season.items()},
        },
        "stations": geo,
    }
    GEO_PATH.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")

    text = ZONES_PATH.read_text(encoding="utf-8")
    cfg = yaml.safe_load(text)
    hourly = [st.model_dump() for st in load_config().rain_stations]
    found = boxes(season, hourly, geo, cfg)
    ZONES_PATH.write_text(set_bboxes(text, found), encoding="utf-8", newline="\n")

    away = ", ".join(k for k in season if not place(k, geo))
    print(f"{GEO_PATH}: {len(season)} estaciones con lluvia diaria del {days[0]} al {days[-1]}" + (f" (sin ubicación: {away})" if away else ""))
    for k, b in found.items():
        print(f"  {k}: {fmt_bbox(b)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
