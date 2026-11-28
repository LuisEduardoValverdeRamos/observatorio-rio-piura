"""Normalización de respuestas de las fuentes al esquema común (data/schema.md)."""

from __future__ import annotations

import math
from datetime import UTC, datetime

from pipeline.models import UNITS, Quality, Reading, StationConfig, Thresholds
from pipeline.sources.senamhi_api import SOURCE, parse_local


def thresholds_from_api(payload: dict) -> Thresholds:
    raw = payload.get("thresholds") or {}
    return Thresholds(yellow=raw.get("yellow"), orange=raw.get("orange"), red=raw.get("red"))


def reading_quality(value: float | None, thresholds: Thresholds) -> Quality:
    if value is None:
        return "missing"
    if not math.isfinite(value) or value < 0:
        return "suspect"
    if thresholds.red is not None and value > 10 * thresholds.red:
        return "suspect"
    return "ok"


def readings_from_hydrogram(
    payload: dict,
    station: StationConfig,
    thresholds: Thresholds,
    fetched_at: datetime,
) -> list[Reading]:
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
                quality=reading_quality(value, thresholds),
            )
        )
    return readings
