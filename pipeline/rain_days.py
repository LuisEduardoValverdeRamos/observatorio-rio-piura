"""Archivo de la lluvia diaria: data/rain_days.json guarda la lluvia de cada día (de 07:00 a 07:00) por estación,
de los últimos KEEP_DAYS días. latest.json solo trae la de ayer (rain_day); «Mi zona» usa este archivo para el
gráfico de lluvia de 7 días.

Formato, en una línea: {"updated_at_utc": "2026-12-16T15:20:06Z", "days": [{"date": "2026-12-09", "stations":
{"P-5.1947_-79.9711": 12.3, ...}}, ...]}, con los días en orden de fecha y los mm con un decimal. La clave de cada
estación es la de site_key: la lista del día repite estaciones con otro nombre («…_MORROPON» y «…_MORROPON-2»),
y de ellas queda el valor mayor.
"""

from __future__ import annotations

import json
import math
import re
from collections.abc import Iterable
from datetime import datetime
from pathlib import Path

from pipeline import files, runs
from pipeline.models import RainDay
from pipeline.settings import DATA_DIR
from pipeline.temporada_lluvia import site_key

RAIN_DAYS_PATH = DATA_DIR / "rain_days.json"
# El gráfico usa 7 días; se guarda el doble como margen. Con 10 a 45 estaciones por día son unos 7 KB.
KEEP_DAYS = 14
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")

Days = dict[str, dict[str, float]]


def values(stations: Iterable[tuple[object, object]]) -> dict[str, float]:
    """Lluvia de un día por estación, de pares (código, mm): una por site_key, la mayor entre las repetidas, con
    un decimal. Lo que no es un número se omite."""
    found: dict[str, float] = {}
    for code, mm in stations:
        if not code or isinstance(mm, bool) or not isinstance(mm, (int, float)) or not math.isfinite(mm):
            continue
        key = site_key(code)
        found[key] = max(float(mm), found.get(key, float(mm)))
    return {k: round(v, 1) for k, v in sorted(found.items())}


def merge(days: Days, date: str, new: dict[str, float], keep: int = KEEP_DAYS) -> Days:
    """Une la lluvia de un día a lo archivado: en esa fecha, gana lo nuevo en las estaciones que trae y se conservan
    las demás (una lista posterior puede traer menos estaciones). Quedan las últimas `keep` fechas."""
    result = {d: dict(v) for d, v in days.items()}
    if new:
        result[date] = dict(sorted({**result.get(date, {}), **new}.items()))
    return {d: result[d] for d in sorted(result)[-keep:]}


def document(updated_at_utc: str | None, days: Days) -> dict:
    return {"updated_at_utc": updated_at_utc, "days": [{"date": d, "stations": days[d]} for d in sorted(days)]}


def days_of(doc: dict) -> Days:
    return {d["date"]: d["stations"] for d in doc["days"]}


def dumps(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def load(path: Path | None = None) -> dict:
    """El archivo guardado, revisado. Uno que falta o no se puede leer cuenta como vacío."""
    path = path or RAIN_DAYS_PATH
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = None
    if not isinstance(data, dict):
        return document(None, {})
    days: Days = {}
    for d in data.get("days") if isinstance(data.get("days"), list) else []:
        if isinstance(d, dict) and isinstance(d.get("date"), str) and DATE.fullmatch(d["date"]) and isinstance(d.get("stations"), dict):
            days[d["date"]] = values(d["stations"].items())
    updated = data.get("updated_at_utc")
    return document(updated if isinstance(updated, str) else None, {d: v for d, v in days.items() if v})


def update(rain_day: RainDay | None, now: datetime, path: Path | None = None) -> dict:
    """Agrega a data/rain_days.json la lluvia de ayer (rain_day de latest.json) y devuelve el archivo.

    Sin lista (None o vacía) no se toca el archivo. Tampoco si no cambia nada: la lista se vuelve a pedir en cada
    corrida hasta las 12:00 (run.fetch_rain_day) y casi siempre llega igual. updated_at_utc es la hora del último
    cambio.
    """
    path = path or RAIN_DAYS_PATH
    saved = load(path)
    if rain_day is None or not rain_day.stations or not DATE.fullmatch(rain_day.date):
        return saved
    before = days_of(saved)
    after = merge(before, rain_day.date, values((s.code, s.value_mm) for s in rain_day.stations))
    if after == before:
        return saved
    doc = document(runs.stamp(now), after)
    files.write_text(path, dumps(doc))
    return doc
