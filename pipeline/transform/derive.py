"""Derivados por estación: estado, % al siguiente umbral, tendencia, pico, contexto y ETA.

El estado usa solo los umbrales oficiales de SENAMHI. La tendencia y la ETA son
estimaciones del observatorio y así se etiquetan en el sitio.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from pipeline.models import (
    DailyContext,
    HistoricalPeak,
    Peak,
    PechpRef,
    PechpRow,
    Revisions,
    SeasonPeak,
    Status,
    StatusChange,
    Thresholds,
    TransitLink,
    Trend,
)
from pipeline.settings import LIMA

LEVEL_ORDER: list[Status] = ["normal", "amarillo", "naranja", "rojo"]
_NEXT = {"normal": "yellow", "amarillo": "orange", "naranja": "red"}

# Cambio mínimo en 6 h (o en 3 h si falta el dato de hace 6 h) para hablar de "subiendo"/"bajando":
# el mayor entre un porcentaje del valor actual y un piso absoluto por variable (D09, D31).
TREND_REL = 0.05
TREND_ABS = {"flow": 5.0, "level": 0.05}
# Tendencias que cuentan como subida para la llegada a la ciudad y el titular (D76): «subiendo» y las dos compuestas
# (subió en 6 h: esa agua sigue en camino; bajó en 6 h, pero ahora sube). TREND_RISES en site/js/comun.js.
TREND_RISES = ("subiendo", "subió y ahora baja", "bajó y ahora sube")
TREND_UP_NOW = ("subiendo", "bajó y ahora sube")


def status_for(value: float | None, th: Thresholds) -> Status | None:
    if value is None or th.is_empty():
        return None
    if th.red is not None and value >= th.red:
        return "rojo"
    if th.orange is not None and value >= th.orange:
        return "naranja"
    if th.yellow is not None and value >= th.yellow:
        return "amarillo"
    return "normal"


def next_threshold(value: float | None, th: Thresholds) -> tuple[str | None, float | None]:
    """Nombre del siguiente umbral y % del valor actual respecto a él."""
    status = status_for(value, th)
    if status is None or status == "rojo" or value is None:
        return None, None
    name = _NEXT[status]
    limit = getattr(th, name)
    while limit is None and name != "red":
        name = {"yellow": "orange", "orange": "red"}[name]
        limit = getattr(th, name)
    if not limit:
        return None, None
    return name, round(100 * value / limit, 1)


def last_valid(series: list[tuple[datetime, float | None]]) -> tuple[datetime, float] | None:
    for t, v in reversed(series):
        if v is not None:
            return t, v
    return None


def trend(series: list[tuple[datetime, float | None]], variable: str) -> Trend:
    last = last_valid(series)
    if last is None:
        return Trend()
    t0, v0 = last
    by_time = {t: v for t, v in series if v is not None}

    def delta(hours: int) -> float | None:
        prev = by_time.get(t0 - timedelta(hours=hours))
        return None if prev is None else round(v0 - prev, 3)

    d1, d3, d6 = delta(1), delta(3), delta(6)
    label = None
    if d6 is not None or d3 is not None:
        label = trend_label(d6, d3, max(TREND_REL * abs(v0), TREND_ABS.get(variable, 0.0)))
    return Trend(delta_1h=d1, delta_3h=d3, delta_6h=d6, label=label)


def trend_label(d6: float | None, d3: float | None, floor: float) -> str:
    """La palabra con el cambio de 6 h (o de 3 h, si falta el de 6) contra el piso; si están los dos y el de 3 h va al
    revés, «subió y ahora baja» o «bajó y ahora sube» (D76, auditoría A4; trendLabel en site/js/comun.js)."""
    word = lambda d: "subiendo" if d >= floor else "bajando" if d <= -floor else "estable"  # noqa: E731
    main = word(d6 if d6 is not None else d3)
    recent = word(d3) if d6 is not None and d3 is not None else None
    if main == "subiendo" and recent == "bajando":
        return "subió y ahora baja"
    if main == "bajando" and recent == "subiendo":
        return "bajó y ahora sube"
    return main


# Sensor trabado: el valor casi no cambia hora tras hora mientras el río cambia (Tambogrande, 9-dic: 17 h entre
# 1 140,7 y 1 145,9 m³/s, con el PECHP en 528,6 a las 07:00 del 10-dic; 3-4 dic: 25 h en 253,38 exactos).
FLAT_REL = 0.005
FLAT_ABS = {"level": 0.01}
FLAT_MIN_HOURS = 6
# Un hueco sin dato más largo que esto corta el tramo: no se sabe qué hizo el río mientras tanto.
FLAT_MAX_GAP = timedelta(hours=3)


def flat_stretch(series: list[tuple[datetime, float | None]], variable: str) -> tuple[int, tuple[float, float]] | None:
    """Horas seguidas, hasta el último dato, en que el valor no se aparta más de ±0,5 % del último (±0,01 m
    en nivel), y el mínimo y el máximo de ese tramo. None si son menos de 6 h o si el último valor es 0.

    Las horas se cuentan con la del último dato (de 18:00 a 10:00 son 17). Es una señal para el lector: no
    cambia el estado.
    """
    valid = [(t, v) for t, v in series if v is not None]
    if not valid or valid[-1][1] == 0:
        return None
    t_last, v_last = valid[-1]
    tol = FLAT_ABS.get(variable, FLAT_REL * abs(v_last))
    first, lo, hi = t_last, v_last, v_last
    for t, v in reversed(valid[:-1]):
        # 1e-9: que 1,25 frente a 1,26 cuente como 0,01 m y no como 0,010000000000000009.
        if abs(v - v_last) > tol + 1e-9 or first - t > FLAT_MAX_GAP:
            break
        first, lo, hi = t, min(lo, v), max(hi, v)
    hours = round((t_last - first).total_seconds() / 3600) + 1
    return (hours, (round(lo, 2), round(hi, 2))) if hours >= FLAT_MIN_HOURS else None


# SENAMHI corrige datos ya publicados: el 10-dic subió en ~25 % todo el 9-dic de Eguiguren (09:00: 738 → 922)
# y esa tarde el sitio había dicho NORMAL, cuando con el dato corregido era AMARILLO.
REVISION_REL = 0.02


def revisions(points: list[tuple[datetime, float | None, float | None]], th: Thresholds) -> Revisions | None:
    """Correcciones de SENAMHI en (hora, valor, valor publicado primero): cuántas horas difieren en más de
    un 2 %, la mayor corrección con signo y las horas en que una corrección (de cualquier tamaño) cambió el
    estado con los umbrales de la estación. None si no hubo ninguna de las dos cosas."""
    count, top = 0, None
    changed: dict[tuple[Status, Status], list[datetime]] = {}
    for t, value, first in points:
        if value is None or first is None or value == first:
            continue
        pct = 100 * (value - first) / abs(first) if first else None
        if pct is None or abs(pct) > 100 * REVISION_REL:
            count += 1
            if pct is not None and (top is None or abs(pct) > abs(top)):
                top = pct
        before, after = status_for(first, th), status_for(value, th)
        if before and after and before != after:
            changed.setdefault((before, after), []).append(t)
    if not count and not changed:
        return None
    changes = [
        StatusChange(before=b, after=a, hours=len(ts), first_local=min(ts), last_local=max(ts))
        for (b, a), ts in sorted(changed.items(), key=lambda kv: min(kv[1]))
    ]
    return Revisions(count=count, max_pct=None if top is None else round(top, 1), status_changes=changes)


def pechp_ref(rows: list[PechpRow], label: str, report_date: str) -> PechpRef | None:
    """Lectura de las 07:00 del PECHP para una estación (fila `label` del informe), o None si no la tiene."""
    row = next((r for r in rows if r.label == label), None)
    if row is None or row.at_07h is None:
        return None
    t = datetime.fromisoformat(f"{report_date}T07:00").replace(tzinfo=LIMA)
    return PechpRef(value=row.at_07h, time_local=t, max_24h=row.max_24h, date=report_date)


def peak(series: list[tuple[datetime, float | None]]) -> Peak | None:
    valid = [(t, v) for t, v in series if v is not None]
    if not valid:
        return None
    t, v = max(valid, key=lambda tv: tv[1])
    return Peak(value=v, time_local=t)


def hydro_year_start(t: datetime) -> datetime:
    """Inicio del año hidrológico (1 de setiembre, hora de Lima) que contiene a t."""
    year = t.year if t.month >= 9 else t.year - 1
    return t.replace(year=year, month=9, day=1, hour=0, minute=0, second=0, microsecond=0)


def season_peak(series: list[tuple[datetime, float | None]], season: str) -> SeasonPeak | None:
    top = peak(series)
    if top is None:
        return None
    first = next(t for t, v in series if v is not None)
    return SeasonPeak(season=season, value=top.value, time_local=top.time_local, data_from=first)


def worst(statuses: list[Status | None]) -> Status | None:
    known = [s for s in statuses if s is not None]
    return max(known, key=LEVEL_ORDER.index) if known else None


def daily_context(payload: dict, today: str, fetched_at: datetime) -> DailyContext | None:
    rows = payload.get("daily") or []
    if not rows:
        return None
    by_date = {r["date"]: r for r in rows}
    row = by_date.get(today, {})
    season = [r for r in rows if r["date"] <= today and r.get("maximum") is not None]
    top = max(season, key=lambda r: r["maximum"]) if season else None
    return DailyContext(
        date=today,
        current=row.get("current"),
        previous_year=row.get("previous"),
        historical_average=row.get("historicalAverage"),
        season_max=top["maximum"] if top else None,
        season_max_date=top["date"] if top else None,
        fetched_at_utc=fetched_at,
    )


def historical_peaks(code: str, catalog: list[dict]) -> list[HistoricalPeak]:
    """Máximos que historical_peaks.yml marca para mostrar en esta estación (`show_at`).

    El resto del catálogo queda solo como documentación.
    """
    peaks = []
    for item in catalog:
        if code not in [str(c) for c in item.get("show_at") or []] or item.get("value") in (None, ""):
            continue
        peaks.append(
            HistoricalPeak(
                event=item["event"],
                date=str(item["date"]),
                value=float(item["value"]),
                reference_station=item.get("reference_station", ""),
                source=item.get("source", ""),
                url=item.get("url"),
                note=item.get("note"),
            )
        )
    return sorted(peaks, key=lambda p: p.date)


def downstream(code: str, links: list[dict], time_local: datetime | None) -> list[TransitLink]:
    """Tiempos de tránsito con fuente desde esta estación hacia aguas abajo.

    Solo los tramos marcados `use_for_eta` en transit.yml; el resto queda como documentación.
    """
    result = []
    for link in links:
        if str(link.get("from_code")) != code or not link.get("use_for_eta"):
            continue
        hmin, hmax = link.get("hours_min"), link.get("hours_max")
        eta_from = eta_to = None
        if time_local is not None and hmin is not None and hmax is not None:
            eta_from = time_local + timedelta(hours=float(hmin))
            eta_to = time_local + timedelta(hours=float(hmax))
        result.append(
            TransitLink(
                to_code=link.get("to_code"),
                to_name=link["to_name"],
                hours_min=hmin,
                hours_max=hmax,
                source=link.get("source", ""),
                url=link.get("url"),
                status=link.get("status", "estimate"),
                eta_from_local=eta_from,
                eta_to_local=eta_to,
                basis=link.get("basis"),
            )
        )
    return result
