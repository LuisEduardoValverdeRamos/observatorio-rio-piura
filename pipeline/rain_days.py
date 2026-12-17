"""Archivo de la lluvia diaria: data/rain_days.json guarda la lluvia de cada día (de 07:00 a 07:00) por estación,
de los últimos KEEP_DAYS días, con la calificación de SENAMHI. latest.json solo trae la de ayer (rain_day); «Mi zona»
usa este archivo para el gráfico de lluvia de 7 días y la página «Lluvia», para la tabla de los últimos 7 días por
zona.

Formato, en una línea: {"updated_at_utc": "2026-12-16T15:20:06Z", "days": [{"date": "2026-12-16", "stations":
{"P-5.1084_-80.1696": 45.8, ...}, "levels": {"P-5.1084_-80.1696": 3, ...}}, ...], "places": {"P-5.1084_-80.1696":
{"name": "CHULUCANAS", "district": "CHULUCANAS"}, ...}}, con los días en orden de fecha y los mm con un decimal.
- La clave de cada estación es la de site_key: la lista del día repite estaciones con otro nombre («…_MORROPON» y
  «…_MORROPON-2»), y de ellas queda el valor mayor.
- levels: la calificación de SENAMHI del día (1 día lluvioso, 2 muy lluvioso, 3 extremadamente lluvioso), solo de
  las estaciones con lluvia que la tienen.
- places: nombre y distrito de cada estación de los días guardados, tal como los publica SENAMHI, del día más
  reciente en que aparece. La página asigna cada estación a su zona con la clave y el distrito.
Un archivo de antes, sin levels ni places, se lee igual: la corrida siguiente los completa.
"""

from __future__ import annotations

import json
import math
import re
from collections.abc import Iterable, Mapping
from datetime import datetime
from pathlib import Path

from pipeline import files, runs
from pipeline.models import RainDay
from pipeline.settings import DATA_DIR
from pipeline.temporada_lluvia import plain, site_key

RAIN_DAYS_PATH = DATA_DIR / "rain_days.json"
# El gráfico usa 7 días; se guarda el doble como margen. Con 10 a 45 estaciones por día son unos 12 KB.
KEEP_DAYS = 14
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")

Day = dict[str, dict]  # {"stations": {clave: mm}, "levels": {clave: 1|2|3}}
Days = dict[str, Day]  # fecha → día
Places = dict[str, dict[str, str]]  # clave → {"name": …, "district": …}


def _mm(value: object) -> float | None:
    """Los mm de una estación, o None si no es un número."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def _text(value: object) -> str:
    return value if isinstance(value, str) else ""


def values(stations: Iterable[tuple[object, object]]) -> dict[str, float]:
    """Lluvia de un día por estación, de pares (código, mm): una por site_key, la mayor entre las repetidas, con
    un decimal. Lo que no es un número se omite."""
    found: dict[str, float] = {}
    for code, value in stations:
        mm = _mm(value)
        if not code or mm is None:
            continue
        key = site_key(code)
        found[key] = max(mm, found.get(key, mm))
    return {k: round(v, 1) for k, v in sorted(found.items())}


def level(extreme_level: object, extreme: object) -> int:
    """Calificación de SENAMHI de una estación: 1 día lluvioso, 2 muy lluvioso, 3 extremadamente lluvioso, 0 sin
    calificación. Como rainClass de comun.js: extreme_level y, si falta, el texto de extreme."""
    try:
        n = 0 if isinstance(extreme_level, bool) else int(extreme_level)
    except (TypeError, ValueError, OverflowError):
        n = 0
    if not n and isinstance(extreme, str):
        text = plain(extreme)
        n = 3 if "EXTREMADAMENTE" in text else 2 if "MUY" in text else 1 if "LLUVIOSO" in text else 0
    return max(0, min(3, n))


def read_list(stations: Iterable[object]) -> tuple[Day, Places]:
    """Un día de la lista de SENAMHI (las estaciones de rain_day, como dicts): la lluvia por estación (values), la
    calificación de las que llovieron y el nombre y el distrito de cada una.

    De una estación repetida, el nombre y el distrito son los de la entrada de valor mayor (la que da los mm), y la
    calificación, la mayor de las entradas con lluvia: es la misma estación, y basta que una llegue a ese nivel.
    """
    rows = [s for s in stations if isinstance(s, Mapping)]
    found = values((s.get("code"), s.get("value_mm")) for s in rows)
    top: dict[str, float] = {}
    levels: dict[str, int] = {}
    places: Places = {}
    for s in rows:
        code, mm = s.get("code"), _mm(s.get("value_mm"))
        if not code or mm is None:
            continue
        key = site_key(code)
        if key not in top or mm > top[key]:
            top[key] = mm
            places[key] = {"name": _text(s.get("name")), "district": _text(s.get("district"))}
        n = level(s.get("extreme_level"), s.get("extreme"))
        if n and mm > 0:
            levels[key] = max(n, levels.get(key, 0))
    # Con los mm redondeados a 0,0 no queda lluvia que calificar (así lo lee también load).
    levels = {k: levels[k] for k in sorted(levels) if found[k] > 0}
    return {"stations": found, "levels": levels}, dict(sorted(places.items()))


def merge(days: Days, places: Places, date: str, day: Day, day_places: Places, keep: int = KEEP_DAYS) -> tuple[Days, Places]:
    """Une la lista de un día (read_list) a lo archivado. En esa fecha, gana lo nuevo en las estaciones que trae,
    con su calificación o sin ella, y se conservan las demás (una lista posterior puede traer menos estaciones).
    Quedan las últimas `keep` fechas y, en places, las estaciones de esas fechas, con el nombre y el distrito del día
    más reciente en que aparecen."""
    result = {d: {"stations": dict(v["stations"]), "levels": dict(v["levels"])} for d, v in days.items()}
    places = dict(places)
    if day["stations"]:
        old = result.get(date, {"stations": {}, "levels": {}})
        stations = {**old["stations"], **day["stations"]}
        levels = {k: n for k, n in old["levels"].items() if k not in day["stations"]} | day["levels"]
        result[date] = {"stations": dict(sorted(stations.items())), "levels": dict(sorted(levels.items()))}
    result = {d: result[d] for d in sorted(result)[-keep:]}
    if date in result:  # una fecha más vieja que las guardadas no entra
        later = {k for d, v in result.items() if d > date for k in v["stations"]}
        # Si un día posterior trae la estación, su nombre ya está; si no está (archivo de antes), sirve el de este.
        places.update({k: p for k, p in day_places.items() if k in day["stations"] and (k not in later or k not in places)})
    present = {k for v in result.values() for k in v["stations"]}
    return result, {k: places[k] for k in sorted(places) if k in present}


def document(updated_at_utc: str | None, days: Days, places: Places) -> dict:
    return {
        "updated_at_utc": updated_at_utc,
        "days": [{"date": d, "stations": days[d]["stations"], "levels": days[d]["levels"]} for d in sorted(days)],
        "places": {k: places[k] for k in sorted(places)},
    }


def unpack(doc: dict) -> tuple[Days, Places]:
    """Los días y places de un archivo leído con load."""
    return {d["date"]: {"stations": d["stations"], "levels": d["levels"]} for d in doc["days"]}, doc["places"]


def dumps(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def _levels(saved: object, stations: dict[str, float]) -> dict[str, int]:
    """Las calificaciones guardadas de un día, revisadas: 1, 2 o 3, de estaciones con lluvia ese día."""
    found: dict[str, int] = {}
    for k, n in saved.items() if isinstance(saved, dict) else ():
        key = site_key(k)
        if isinstance(n, int) and not isinstance(n, bool) and 1 <= n <= 3 and stations.get(key, 0) > 0:
            found[key] = max(n, found.get(key, 0))
    return dict(sorted(found.items()))


def load(path: Path | None = None) -> dict:
    """El archivo guardado, revisado. Uno que falta o no se puede leer cuenta como vacío; uno sin levels ni places
    (el formato anterior), como días sin calificaciones y estaciones sin nombre."""
    path = path or RAIN_DAYS_PATH
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = None
    if not isinstance(data, dict):
        return document(None, {}, {})
    days: Days = {}
    for d in data.get("days") if isinstance(data.get("days"), list) else []:
        if isinstance(d, dict) and isinstance(d.get("date"), str) and DATE.fullmatch(d["date"]) and isinstance(d.get("stations"), dict):
            stations = values(d["stations"].items())
            if stations:
                days[d["date"]] = {"stations": stations, "levels": _levels(d.get("levels"), stations)}
    present = {k for v in days.values() for k in v["stations"]}
    places: Places = {}
    saved = data.get("places")
    for k, p in saved.items() if isinstance(saved, dict) else ():
        if site_key(k) in present and isinstance(p, dict) and isinstance(p.get("name"), str) and isinstance(p.get("district"), str):
            places[site_key(k)] = {"name": p["name"], "district": p["district"]}
    updated = data.get("updated_at_utc")
    return document(updated if isinstance(updated, str) else None, days, places)


def update(rain_day: RainDay | None, now: datetime, path: Path | None = None) -> dict:
    """Agrega a data/rain_days.json la lluvia de ayer (rain_day de latest.json) y devuelve el archivo.

    Sin lista (None o vacía) no se toca el archivo. Tampoco si no cambia nada: la lista se vuelve a pedir en cada
    corrida hasta las 12:00 (run.fetch_rain_day) y casi siempre llega igual. updated_at_utc es la hora del último
    cambio. Un archivo de antes, sin places, cambia con la primera lista: se le agregan los nombres.
    """
    path = path or RAIN_DAYS_PATH
    saved = load(path)
    if rain_day is None or not rain_day.stations or not DATE.fullmatch(rain_day.date):
        return saved
    days, places = unpack(saved)
    day, day_places = read_list(s.model_dump() for s in rain_day.stations)
    after = merge(days, places, rain_day.date, day, day_places)
    if after == (days, places):
        return saved
    doc = document(runs.stamp(now), *after)
    files.write_text(path, dumps(doc))
    return doc
