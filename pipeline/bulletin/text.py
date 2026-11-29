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
    """Segunda línea: el estado de cada río, el más grave primero."""
    order = {"rojo": 0, "naranja": 1, "amarillo": 2, "normal": 3, None: 4}
    rivers = sorted((r for r in latest.summary if not r.context_only), key=lambda r: order.get(r.status, 4))
    parts = [f"{r.name} en {fmt.STATUS_LABEL.get(r.status, 'SIN DATO')} en {r.label.split(' en ')[-1]}" for r in rivers]
    return "*" + ". ".join(parts) + ".*"


def render_bulletin(latest: Latest) -> str:
    now = latest.generated_at_utc
    st = {s.code: s for s in latest.stations}
    # Las dos primeras líneas se entienden solas (vista previa de WhatsApp).
    lines = [
        f"*🌊 OBSERVATORIO RÍO PIURA · {fmt.short_date(latest.generated_at_local.isoformat())}, {fmt.hour(now)}*",
        _headline(latest),
    ]

    city = st.get("210503")
    if city:
        lines.append(f"{_station_line('Río Piura en la ciudad (Puente Eguiguren)', city, now)} {_threshold_hint(city)}".rstrip())
        if city.trend.delta_3h is not None:
            lines.append(f"En las últimas 3 h cambió {fmt.signed(city.trend.delta_3h, city.unit)}.")

    nacara = st.get("47E0415A")
    if nacara:
        lines.append(f"{_station_line('Chulucanas (Puente Ñácara)', nacara, now)}{_upstream_hint(nacara)}")

    tg = st.get("47E0522C")
    if tg:
        lines.append(_station_line("Tambogrande", tg, now))

    chira = st.get("47E0B1DE")
    if chira:
        lines.append(f"{_station_line('Río Chira en Amotape (Puente Simón Rodríguez)', chira, now)} {_threshold_hint(chira)}".rstrip())

    poechos = next((r for r in latest.reservoirs if r.name == "Poechos"), None)
    outflow = _pechp_row(latest, "Poechos: descarga total al Chira")
    if poechos:
        text = f"Poechos: {fmt.num(poechos.pct, 1)} % de llenado ({fmt.short_date(poechos.date)})"
        if outflow and outflow.at_07h is not None:
            text += (
                f"; descarga al Chira de {fmt.value(outflow.at_07h, outflow.unit)} "
                f"a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)"
            )
        lines.append(text + ".")

    hydro = [w for w in latest.hydro_warnings if w.level]
    if hydro:
        for w in hydro[:3]:
            danger = w.danger.split(". ")[0].rstrip(".")
            lines.append(
                f"Aviso hidrológico de SENAMHI N.° {w.number} ({w.level}), estación {w.station.title()}: {danger}."
            )
    else:
        lines.append(f"En la consulta de las {fmt.hour(now)} no apareció ningún aviso hidrológico de SENAMHI para Piura y Tumbes.")
    for w in [w for w in latest.weather_warnings if is_rain_warning(w.title)][:3]:
        when = f", desde el {fmt.short_from_text(w.start)}" if w.status == "Próximo" else ""
        tag = "próximo" if w.status == "Próximo" else "vigente"
        lines.append(
            f"Aviso meteorológico de SENAMHI N.° {w.number} ({tag}, nivel {fmt.warning_level(w.level)}{when}): "
            f"{w.title.capitalize()}."
        )

    if latest.rain_day and latest.rain_day.stations:
        top = latest.rain_day.stations[0]
        extreme = f", {top.extreme.lower()}" if top.extreme else ""
        lines.append(
            f"La estación de SENAMHI con más lluvia el {fmt.short_date(latest.rain_day.date)} fue "
            f"{top.name.title()} ({top.district.title()}): {fmt.num(top.value_mm, 1)} mm{extreme}."
        )
    lines.append("El Bajo Piura no tiene estación de medición: el último punto medido es Puente Eguiguren, en la ciudad.")
    phones = [c for c in latest.contacts if c.number in ("115", "116", "105", "106")]
    if phones:
        lines.append("Emergencias: " + " · ".join(f"{c.number} {c.label}" for c in phones) + ".")
    lines.append("Tendencias y tiempos de llegada: estimaciones del observatorio, no pronóstico oficial.")
    url = latest.project.get("public_url") or latest.project.get("repo_url", "")
    sources = "SENAMHI y PECHP" if latest.pechp else "SENAMHI"
    lines.append(f"Fuente: {sources}. Datos sujetos a revisión. Más: {url}")
    lines.append(f"Próxima actualización: {fmt.hour(next_update(now))}.")
    return "\n".join(lines) + "\n"
