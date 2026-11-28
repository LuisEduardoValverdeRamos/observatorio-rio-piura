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
    return fmt.STATUS_LABEL.get(s.status, "SIN UMBRAL") if s.status else "SIN UMBRAL"


def _threshold_hint(s: StationState) -> str:
    th = s.thresholds
    if s.status == "rojo" and th.red is not None:
        return f"Por encima del umbral rojo ({fmt.value(th.red, s.unit)})."
    if s.next_threshold:
        limit = getattr(th, s.next_threshold)
        return f"Umbral {fmt.THRESHOLD_LABEL[s.next_threshold]} desde {fmt.num(limit)}."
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
    span = fmt.num(low) if low == high else f"{fmt.num(low)}-{fmt.num(high)}"
    return f", unas {span} h aguas arriba de la ciudad"


def _pechp_row(latest: Latest, label: str):
    if latest.pechp is None:
        return None
    return next((r for r in latest.pechp.rows if r.label == label), None)


def render_bulletin(latest: Latest) -> str:
    now = latest.generated_at_utc
    st = {s.code: s for s in latest.stations}
    # Primera línea en negrita de WhatsApp (*…*), autosuficiente.
    lines = [f"*🌊 OBSERVATORIO RÍO PIURA — {fmt.date_long(latest.generated_at_local)} {fmt.hour(now)}*"]

    city = st.get("210503")
    if city:
        lines.append(
            f"Río Piura en la ciudad (Pte. Eguiguren): {fmt.value(city.value, city.unit)} — "
            f"{_status(city)}{_age_note(city, now)}. {_threshold_hint(city)}".rstrip()
        )
        tr = city.trend
        delta = f" ({fmt.signed(tr.delta_3h, city.unit)} en 3 h)" if tr.delta_3h is not None else ""
        lines.append(f"Tendencia: {TREND_TEXT[tr.label]}{delta}.")

    nacara = st.get("47E0415A")
    if nacara:
        lines.append(
            f"Chulucanas (Ñácara{_upstream_hint(nacara)}): {fmt.value(nacara.value, nacara.unit)} — "
            f"{_status(nacara)}, {TREND_TEXT[nacara.trend.label]}{_age_note(nacara, now)}."
        )

    tg = st.get("47E0522C")
    if tg:
        lines.append(f"Tambogrande: {fmt.value(tg.value, tg.unit)} — {_status(tg)}{_age_note(tg, now)}.")

    chira = st.get("47E0B1DE")
    if chira:
        lines.append(
            f"Río Chira en Amotape (Pte. Simón Rodríguez): {fmt.value(chira.value, chira.unit)} — "
            f"{_status(chira)}, {TREND_TEXT[chira.trend.label]}{_age_note(chira, now)}. {_threshold_hint(chira)}".rstrip()
        )

    poechos = next((r for r in latest.reservoirs if r.name == "Poechos"), None)
    outflow = _pechp_row(latest, "Poechos: descarga total al Chira")
    if poechos:
        text = f"Poechos: {fmt.num(poechos.pct, 1)} % de llenado ({fmt.short_date(poechos.date)})"
        if outflow and outflow.at_07h is not None:
            text += (
                f"; descarga al Chira {fmt.value(outflow.at_07h, outflow.unit)} "
                f"a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)"
            )
        lines.append(text + ".")

    hydro = [w for w in latest.hydro_warnings if w.level]
    if hydro:
        for w in hydro[:3]:
            lines.append(f"Aviso hidrológico SENAMHI N.° {w.number} ({w.level_text}): {w.title}.")
    else:
        lines.append("Aviso hidrológico SENAMHI vigente en Piura-Tumbes: ninguno.")
    for w in [w for w in latest.weather_warnings if is_rain_warning(w.title)][:3]:
        when = f", desde el {fmt.short_from_text(w.start)}" if w.status == "Próximo" else ""
        tag = "próximo" if w.status == "Próximo" else "vigente"
        lines.append(f"Aviso meteorológico SENAMHI N.° {w.number} ({tag}, nivel {w.level.lower()}{when}): {w.title}.")

    if latest.rain_day and latest.rain_day.stations:
        top = latest.rain_day.stations[0]
        extreme = f", {top.extreme.lower()}" if top.extreme else ""
        lines.append(
            f"Lluvia del {fmt.short_date(latest.rain_day.date)} en Piura: máximo {fmt.num(top.value_mm, 1)} mm "
            f"en {top.name.title()} ({top.district.title()}){extreme}."
        )
    lines.append("El Bajo Piura no tiene estación de medición: el último dato es Eguiguren.")
    phones = [c for c in latest.contacts if c.number in ("115", "116", "105", "106")]
    if phones:
        lines.append("Emergencias: " + " · ".join(f"{c.number} {c.label}" for c in phones) + ".")
    lines.append("Tendencias y tiempos de llegada: estimaciones del observatorio, no pronóstico oficial.")
    url = latest.project.get("public_url") or latest.project.get("repo_url", "")
    sources = "SENAMHI/PECHP" if latest.pechp else "SENAMHI"
    lines.append(f"Fuente: {sources}. Datos sujetos a revisión. Más: {url}")
    lines.append(f"Próxima actualización: {fmt.hour(next_update(now))}.")
    return "\n".join(lines) + "\n"
