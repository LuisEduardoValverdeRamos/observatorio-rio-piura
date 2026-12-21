"""Normalización de respuestas de las fuentes al esquema común (data/schema.md)."""

from __future__ import annotations

import math
from datetime import UTC, datetime

from pipeline.models import UNITS, Quality, Reading, StationConfig, Thresholds
from pipeline.sources.senamhi_api import API_VARIABLE, SOURCE, parse_local


class ResponseMismatch(ValueError):
    """La respuesta de SENAMHI no es de lo que se pidió: otra estación, otra variable u otra unidad (D76, B3)."""


def check_hydrogram(payload: dict, station: StationConfig) -> None:
    """D76 (auditoría B3): la serie tiene que ser de la estación, la variable y la unidad que se pidieron (station.code,
    FLOW o LEVEL, m3/s o m). Si no, ResponseMismatch: la estación conserva su último dato y la fuente queda marcada
    (run.fetch_stations). Un campo que falta cuenta como distinto: SENAMHI los manda en la serie horaria y en la diaria."""
    want = (station.code, API_VARIABLE[station.variable], UNITS[station.variable])
    got = ((payload.get("station") or {}).get("code"), payload.get("variable"), payload.get("unit"))
    if tuple(None if v is None else str(v) for v in got) != want:
        shown = ", ".join("sin dato" if v is None else str(v) for v in got)
        raise ResponseMismatch(f"se pidió {', '.join(want)} y llegó {shown}")


def thresholds_from_api(payload: dict) -> Thresholds:
    """Umbrales de la API; si alguno no es un número positivo o no crecen, se descartan todos."""
    raw = payload.get("thresholds") or {}
    values = [raw.get(k) for k in ("yellow", "orange", "red")]
    present = [v for v in values if v is not None]
    if any(not isinstance(v, (int, float)) or v <= 0 for v in present) or present != sorted(present):
        return Thresholds()
    return Thresholds(yellow=values[0], orange=values[1], red=values[2])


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
    check_hydrogram(payload, station)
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
