"""Boletín en texto plano para WhatsApp (plantilla de CLAUDE.md §10)."""

from __future__ import annotations

from datetime import datetime, timedelta

from pipeline import fmt
from pipeline.models import Latest, StationState

TREND_TEXT = {"subiendo": "subiendo", "estable": "estable", "bajando": "bajando", None: "sin dato de tendencia"}
RAIN_WORDS = ("PRECIPITACI", "LLUVIA", "TORMENTA", "CHUBASCO")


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


def _threshold_hint(s: StationState) -> str:
    th = s.thresholds
    if s.status == "rojo" and th.red is not None:
        return f"Está por encima del umbral rojo ({fmt.value(th.red, s.unit)})."
    if s.next_threshold:
        limit = getattr(th, s.next_threshold)
        return f"El umbral {fmt.THRESHOLD_LABEL[s.next_threshold]} empieza en {fmt.value(limit, s.unit)}."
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
    return f" De aquí a la ciudad el agua tarda {span}."


def _pechp_row(latest: Latest, label: str):
    if latest.pechp is None:
        return None
    return next((r for r in latest.pechp.rows if r.label == label), None)


def _station_line(label: str, s: StationState, now) -> str:
    trend = TREND_TEXT[s.trend.label]
    return f"{label}: {fmt.value(s.value, s.unit)}, {_status(s)}, {trend}{_age_note(s, now)}."


def _headline(latest: Latest) -> str:
    """Segunda línea: lo que le importa al Bajo Piura primero, luego el Chira."""
    by = {r.river_id: r for r in latest.summary}
    parts = []
    piura = by.get("piura")
    if piura:
        trend = f", {piura.trend}" if piura.trend and piura.quality == "ok" else ""
        parts.append(
            f"Bajo Piura y ciudad de Piura: río Piura en {fmt.STATUS_LABEL.get(piura.status, 'SIN DATO')} "
            f"({fmt.value(piura.value, piura.unit)}{trend})"
        )
    chira = by.get("chira")
    if chira:
        parts.append(f"Río Chira en {fmt.STATUS_LABEL.get(chira.status, 'SIN DATO')} en Amotape")
    return "*" + ". ".join(parts) + ".*"


def _upstream_line(latest: Latest, st: dict, now) -> str | None:
    up = [st[c] for c in ("47E0415A", "47E0522C") if c in st]
    if not up:
        return None
    moving = [s for s in up if s.quality == "ok" and ((s.status and s.status != "normal") or s.trend.label == "subiendo")]
    if moving:
        return " ".join(f"{_station_line(s.name, s, now)}{_upstream_hint(s)} (estimación)" for s in moving)
    values = " y ".join(f"{s.name} {fmt.value(s.value, s.unit)}" for s in up)
    states = {(_status(s), TREND_TEXT[s.trend.label]) for s in up}
    if len(states) == 1:
        state, trend = states.pop()
        return f"Aguas arriba: {values}, en {state} y {trend}."
    return f"Aguas arriba: {values}."


def render_bulletin(latest: Latest) -> str:
    now = latest.generated_at_utc
    st = {s.code: s for s in latest.stations}
    # Las dos primeras líneas se entienden solas (vista previa de WhatsApp).
    lines = [
        f"*🌊 OBSERVATORIO RÍO PIURA · {fmt.short_date(latest.generated_at_local.isoformat())}, {fmt.hour(now)}*",
        _headline(latest),
    ]

    rain = [w for w in latest.weather_warnings if is_rain_warning(w.title) and (w.level_code or 0) >= 3]
    if rain:
        parts = [
            f"N.° {w.number} desde el {fmt.short_from_text(w.start)}" if w.status == "Próximo" else f"N.° {w.number} vigente"
            for w in rain[:3]
        ]
        text = f"Lluvias: SENAMHI tiene avisos de nivel {fmt.warning_level(rain[0].level)} para la costa norte ({'; '.join(parts)})."
        if latest.rain_day and latest.rain_day.stations:
            top = latest.rain_day.stations[0]
            text += f" El {fmt.short_date(latest.rain_day.date)} cayeron {fmt.num(top.value_mm, 1)} mm en {top.name.title()} ({top.district.title()})."
        lines.append(text)

    city = st.get("210503")
    if city:
        lines.append(f"{_station_line('Río Piura en la ciudad (Puente Eguiguren)', city, now)} {_threshold_hint(city)}".rstrip())
    upstream = _upstream_line(latest, st, now)
    if upstream:
        lines.append(upstream)

    chira = st.get("47E0B1DE")
    if chira:
        text = f"{_station_line('Río Chira en Amotape (Puente Simón Rodríguez)', chira, now)} {_threshold_hint(chira)}".rstrip()
        outflow = _pechp_row(latest, "Poechos: descarga total al Chira")
        if outflow and outflow.at_07h is not None:
            text += f" Poechos descargó {fmt.value(outflow.at_07h, outflow.unit)} al Chira a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)."
        lines.append(text)

    for w in [w for w in latest.hydro_warnings if w.level][:3]:
        danger = w.danger.split(". ")[0].rstrip(".")
        danger = danger[:1].lower() + danger[1:]
        station = w.station.title().replace("Pte. ", "Puente ")
        lines.append(f"Aviso hidrológico de SENAMHI N.° {w.number} ({w.level}), estación {station}: {danger}.")

    lines.append("El Bajo Piura no tiene estación de medición: el último punto medido es Puente Eguiguren, en la ciudad.")
    phones = [c for c in latest.contacts if c.number in ("115", "116", "105", "106")]
    text = "La alerta y la orden de evacuar las dan su municipalidad o el COER."
    if phones:
        text += " Emergencias: " + " · ".join(f"{c.number} {c.label}" for c in phones) + "."
    lines.append(text)
    url = latest.project.get("public_url") or latest.project.get("repo_url", "")
    sources = "SENAMHI y PECHP" if latest.pechp else "SENAMHI"
    lines.append(f"Tendencias y tiempos de llegada: estimaciones del observatorio, no pronóstico oficial. Fuente: {sources}, datos sujetos a revisión. Más: {url}")
    lines.append(f"Próxima actualización: {fmt.hour(next_update(now))}.")
    return "\n".join(lines) + "\n"
