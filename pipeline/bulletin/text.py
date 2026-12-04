"""Boletín en texto plano para WhatsApp (plantilla de CLAUDE.md §10).

Va en bloques cortos con viñetas: un bloque por río, uno de avisos y el cierre. Las primeras líneas se
entienden solas, porque son las que muestra la vista previa de WhatsApp.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta

from pipeline import fmt
from pipeline.models import Latest, StationState

TREND_TEXT = {"subiendo": "subiendo", "estable": "estable", "bajando": "bajando", None: "sin dato de tendencia"}
RAIN_WORDS = ("PRECIPITACI", "LLUVIA", "TORMENTA", "CHUBASCO")
# El color acompaña al nombre del nivel, nunca lo reemplaza.
DOT = {"normal": "🟢", "amarillo": "🟡", "naranja": "🟠", "rojo": "🔴"}
NO_DOT = "⚪"


def next_update(now: datetime) -> datetime:
    """Hora de la siguiente corrida horaria (minuto 20, ver docs/decisiones.md D14)."""
    candidate = now.replace(minute=20, second=0, microsecond=0)
    return candidate if candidate > now else candidate + timedelta(hours=1)


def is_city(code: str | None, name: str) -> bool:
    """Eguiguren (SENAMHI) y Sánchez Cerro (PECHP) están en el mismo tramo urbano del río."""
    return code == "210503" or "Sánchez Cerro" in name or "ciudad de Piura" in name


def is_rain_warning(title: str) -> bool:
    return any(word in title.upper() for word in RAIN_WORDS)


def _age_note(s: StationState, now) -> str:
    if s.time_local is None:
        return " (sin dato reciente)"
    if s.quality == "stale":
        hours = round((now - s.time_local).total_seconds() / 3600)
        return f" ⚠️ dato de hace {hours} h ({fmt.day_hour(s.time_local)})"
    return f" (dato de las {fmt.hour(s.time_local)})"


def _status(s: StationState) -> str:
    if s.value is None:
        return "SIN DATO"
    return fmt.STATUS_LABEL.get(s.status, "SIN UMBRAL") if s.status else "SIN UMBRAL"


def _dot(s: StationState) -> str:
    return NO_DOT if s.value is None else DOT.get(s.status, NO_DOT)


def _threshold_hint(s: StationState) -> str:
    th = s.thresholds
    if s.status == "rojo" and th.red is not None:
        return f"Sobre el umbral rojo ({fmt.value(th.red, s.unit)})"
    if s.next_threshold:
        limit = getattr(th, s.next_threshold)
        return f"Pasa a {fmt.THRESHOLD_LABEL[s.next_threshold]} desde {fmt.value(limit, s.unit)}"
    return ""


def _upstream_hint(s: StationState) -> str:
    """Rango de horas hasta la ciudad que cubre todos los tramos con fuente (transit.yml, use_for_eta)."""
    hours = [
        (l.hours_min, l.hours_max)
        for l in s.downstream
        if l.hours_min is not None and l.hours_max is not None and is_city(l.to_code, l.to_name)
    ]
    if not hours:
        return ""
    low, high = min(h[0] for h in hours), max(h[1] for h in hours)
    span = f"unas {fmt.num(low)} h" if low == high else f"entre {fmt.num(low)} y {fmt.num(high)} h"
    return f" De ahí a la ciudad tarda {span} (estimación del observatorio)"


def _pechp_row(latest: Latest, label: str):
    if latest.pechp is None:
        return None
    return next((r for r in latest.pechp.rows if r.label == label), None)


def _reading(s: StationState, now) -> str:
    return f"{fmt.value(s.value, s.unit)}, {TREND_TEXT[s.trend.label]}{_age_note(s, now)}"


def _river_block(title: str, s: StationState, now) -> list[str]:
    lines = [f"{_dot(s)} *{title}: {_status(s)}*", f"• {_reading(s, now)}"]
    hint = _threshold_hint(s)
    if hint:
        lines.append(f"• {hint}")
    return lines


def _upstream_lines(st: dict, now) -> list[str]:
    up = [st[c] for c in ("47E0415A", "47E0522C") if c in st]
    if not up:
        return []
    moving = [s for s in up if s.quality == "ok" and ((s.status and s.status != "normal") or s.trend.label == "subiendo")]
    if moving:
        return [f"• Aguas arriba, {s.name}: {fmt.value(s.value, s.unit)}, {_status(s)}, {TREND_TEXT[s.trend.label]}.{_upstream_hint(s)}".rstrip(".") for s in moving]
    values = " y ".join(f"{s.name} {fmt.value(s.value, s.unit)}" for s in up)
    states = {(_status(s), TREND_TEXT[s.trend.label]) for s in up}
    if len(states) == 1:
        state, trend = states.pop()
        return [f"• Aguas arriba: {values}, en {state} y {trend}"]
    return [f"• Aguas arriba: {values}"]


def headlines(bulletin: str) -> list[str]:
    """Titulares de los ríos, sin color ni negritas: «Río Piura en la ciudad: NORMAL»."""
    marks = tuple(DOT.values()) + (NO_DOT,)
    return [ln[1:].strip(" *") for ln in bulletin.splitlines() if ln.startswith(marks)]


def render_bulletin(latest: Latest) -> str:
    now = latest.generated_at_utc
    st = {s.code: s for s in latest.stations}
    # Las primeras líneas se entienden solas (vista previa de WhatsApp).
    blocks = [[
        "*🌊 OBSERVATORIO RÍO PIURA*",
        f"{fmt.short_date(latest.generated_at_local.isoformat())}, {fmt.hour(now)} (hora de Perú)",
    ]]

    city = st.get("210503")
    if city:
        blocks.append(
            _river_block("Río Piura en la ciudad", city, now)
            + _upstream_lines(st, now)
            + ["• Bajo Piura: no tiene estación. El último punto medido es la ciudad (Puente Eguiguren)"]
        )

    chira = st.get("47E0B1DE")
    if chira:
        block = _river_block("Río Chira en Amotape", chira, now)
        outflow = _pechp_row(latest, "Poechos: descarga total al Chira")
        if outflow and outflow.at_07h is not None:
            block.append(f"• Poechos descargó {fmt.value(outflow.at_07h, outflow.unit)} al Chira a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)")
        blocks.append(block)

    warnings = []
    rain = [w for w in latest.weather_warnings if is_rain_warning(w.title) and (w.level_code or 0) >= 3]
    if rain:
        for w in rain[:3]:
            when = f"del {fmt.short_from_text(w.start)} al {fmt.short_from_text(w.end)}" if w.status == "Próximo" else f"vigente hasta el {fmt.short_from_text(w.end)}"
            warnings.append(f"• Lluvia: aviso N.° {w.number}, nivel {fmt.warning_level(w.level)}, {when}")
        if latest.rain_day and latest.rain_day.stations:
            top = latest.rain_day.stations[0]
            place = top.name.title() if top.name.title() == top.district.title() else f"{top.name.title()} ({top.district.title()})"
            warnings.append(f"• Mayor lluvia del {fmt.short_date(latest.rain_day.date)}: {fmt.num(top.value_mm, 1)} mm en {place}")
    for w in [w for w in latest.hydro_warnings if w.level][:3]:
        danger = w.danger.split(". ")[0].rstrip(".")
        danger = danger[:1].lower() + danger[1:]
        station = w.station.title().replace("Pte. ", "Puente ")
        river = re.search(r"R[IÍ]O\s+([A-ZÁÉÍÓÚÑ]+)", w.title.upper())
        where = f"río {river.group(1).title()}, estación {station}" if river else f"estación {station}"
        warnings.append(f"• Ríos: aviso N.° {w.number} ({w.level}), {where}: {danger}")
    if warnings:
        blocks.append(["*Avisos de SENAMHI*", *warnings])

    closing = ["La alerta y la orden de evacuar las dan su municipalidad o el COER Piura."]
    phones = [c for c in latest.contacts if c.number in ("115", "116", "105", "106")]
    if phones:
        closing.append("Emergencias: " + " · ".join(f"{c.number} {c.label}" for c in phones))
    blocks.append(closing)

    url = latest.project.get("public_url") or latest.project.get("repo_url", "")
    sources = "SENAMHI y PECHP" if latest.pechp else "SENAMHI"
    blocks.append([
        "Tendencias y tiempos de llegada: estimaciones del observatorio, no pronóstico oficial.",
        f"Fuente: {sources}. Datos provisionales.",
        f"Más: {url}",
        "Se actualiza cada hora.",
    ])
    return "\n\n".join("\n".join(block) for block in blocks) + "\n"
