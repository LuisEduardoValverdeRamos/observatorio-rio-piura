"""Formato de números y horas para textos públicos (espacio de miles, coma decimal, hora de Lima)."""

from __future__ import annotations

import re
from datetime import datetime

from pipeline.settings import LIMA

NBSP = " "
UNIT_LABEL = {"m3/s": "m³/s", "m": "m", "mm": "mm", "MMC": "MMC"}
STATUS_LABEL = {"normal": "NORMAL", "amarillo": "AMARILLO", "naranja": "NARANJA", "rojo": "ROJO"}
THRESHOLD_LABEL = {"yellow": "amarillo", "orange": "naranja", "red": "rojo"}
# Nombres de nivel de los avisos meteorológicos de SENAMHI → concordancia con "nivel".
WARNING_LEVEL_LABEL = {"extrema": "extremo", "fuerte": "fuerte", "moderada": "moderado"}
MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"]


def num(value: float | None, decimals: int = 0) -> str:
    if value is None:
        return "s/d"
    text = f"{value:,.{decimals}f}".replace(",", "_").replace(".", ",")
    return text.replace("_", NBSP)


def value(v: float | None, unit: str) -> str:
    decimals = 2 if unit == "m" else 0
    return f"{num(v, decimals)}{NBSP}{UNIT_LABEL.get(unit, unit)}"


def signed(v: float | None, unit: str) -> str:
    if v is None:
        return "s/d"
    shown = round(abs(v), 2 if unit == "m" else 0)
    sign = "±" if shown == 0 else "+" if v > 0 else "−"
    return f"{sign}{value(shown, unit)}"


def hour(t: datetime | None) -> str:
    return "s/d" if t is None else t.astimezone(LIMA).strftime("%H:%M")


def day_hour(t: datetime | None) -> str:
    if t is None:
        return "s/d"
    t = t.astimezone(LIMA)
    return f"{t.day} {MONTHS[t.month - 1]}, {t:%H:%M}"


def short_date(iso_date: str) -> str:
    """'2026-11-27' → '27 nov'."""
    try:
        d = datetime.fromisoformat(iso_date[:10])
    except ValueError:
        return iso_date
    return f"{d.day} {MONTHS[d.month - 1]}"


def short_from_text(text: str) -> str:
    """'lunes, 30 de noviembre de 2026 a las 00:00 horas' → '30 nov' (fechas en texto de SENAMHI)."""
    match = re.search(r"(\d{1,2}) de ([a-záéíóú]+)", text.lower())
    if not match:
        return text
    month = match.group(2)[:3].replace("sep", "set")
    return f"{int(match.group(1))} {month}"


def date_long(t: datetime) -> str:
    t = t.astimezone(LIMA)
    return f"{t.day} {MONTHS[t.month - 1]} {t.year}"


def warning_level(name: str) -> str:
    return WARNING_LEVEL_LABEL.get(name.lower(), name.lower())
