"""Normalización de respuestas de las fuentes al esquema común (data/schema.md)."""

from __future__ import annotations

import math
from datetime import UTC, datetime

from pipeline.models import UNITS, Quality, Reading, StationConfig, Thresholds
from pipeline.sources.senamhi_api import SOURCE, parse_local


def thresholds_from_api(payload: dict) -> Thresholds:
    """Umbrales de la API; si alguno no es un número positivo o no crecen, se descartan todos."""
    raw = payload.get("thresholds") or {}
    values = [raw.get(k) for k in ("yellow", "orange", "red")]
    present = [v for v in values if v is not None]
    if any(not isinstance(v, (int, float)) or v <= 0 for v in present) or present != sorted(present):
        return Thresholds()
    return Thresholds(yellow=values[0], orange=values[1], red=values[2])


# Topes de valores imposibles. Un valor sobre el tope se archiva marcado "suspect" y no se usa (no cuenta para
# el estado, la tendencia ni los gráficos). Caudal: el mayor entre 3 veces el umbral rojo y 1,5 veces el máximo
# histórico de la estación (historical_peaks.yml); antes era 10 veces el rojo, que en Eguiguren dejaba pasar
# 19 000 m³/s. Lluvia: 150 mm en una hora. Nivel: 10 veces el umbral rojo, como antes.
SUSPECT_RED = {"flow": 3.0, "level": 10.0}
SUSPECT_PEAK = 1.5
SUSPECT_RAIN_MM = 150.0


def suspect_limit(variable: str, thresholds: Thresholds, peak: float | None = None) -> float | None:
    """Valor desde el que una lectura es imposible, o None si no hay con qué fijarlo."""
    if variable == "rain":
        return SUSPECT_RAIN_MM
    options = []
    if thresholds.red is not None and variable in SUSPECT_RED:
        options.append(SUSPECT_RED[variable] * thresholds.red)
    if peak is not None and variable == "flow":
        options.append(SUSPECT_PEAK * peak)
    return max(options) if options else None


def reading_quality(value: float | None, thresholds: Thresholds, variable: str = "flow", peak: float | None = None) -> Quality:
    if value is None:
        return "missing"
    if not math.isfinite(value) or value < 0:
        return "suspect"
    limit = suspect_limit(variable, thresholds, peak)
    if limit is not None and value > limit:
        return "suspect"
    return "ok"


def readings_from_hydrogram(
    payload: dict,
    station: StationConfig,
    thresholds: Thresholds,
    fetched_at: datetime,
    peak: float | None = None,
) -> list[Reading]:
    """Lecturas horarias del hidrograma. peak: máximo histórico de la estación, para el tope de valores imposibles."""
    readings = []
    for row in payload.get("hourly") or []:
        time_local = parse_local(row["time"])
        value = row.get("value")
        value = round(float(value), 4) if value is not None else None
        readings.append(
            Reading(
                source=SOURCE,
                station_code=station.code,
                station_name=station.name,
                river=station.river,
                basin=station.basin,
                lat=station.lat,
                lon=station.lon,
                variable=station.variable,
                unit=UNITS[station.variable],
                time_local=time_local,
                time_utc=time_local.astimezone(UTC),
                value=value,
                threshold_yellow=thresholds.yellow,
                threshold_orange=thresholds.orange,
                threshold_red=thresholds.red,
                fetched_at_utc=fetched_at,
                quality=reading_quality(value, thresholds, station.variable, peak),
            )
        )
    return readings
