"""Boletín en texto plano para WhatsApp (plantilla de CLAUDE.md §10).

Va en bloques cortos con viñetas: un bloque por río, uno de avisos y el cierre. Las primeras líneas se
entienden solas, porque son las que muestra la vista previa de WhatsApp.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta

from pipeline import fmt
from pipeline.models import Latest, StationState
from pipeline.settings import LIMA
from pipeline.transform import derive

TREND_TEXT = {"subiendo": "subiendo", "estable": "estable", "bajando": "bajando", None: "sin dato de tendencia"}
RAIN_WORDS = ("PRECIPITACI", "LLUVIA", "TORMENTA", "CHUBASCO")
# El color acompaña al nombre del nivel, nunca lo reemplaza.
DOT = {"normal": "🟢", "amarillo": "🟡", "naranja": "🟠", "rojo": "🔴"}
NO_DOT = "⚪"
COLORED = ("amarillo", "naranja", "rojo")
# Plazo del dato viejo (D49, regla provisional del observatorio, pendiente de Luis): el color o la hora de
# llegada de una estación cortada se dan, como máximo, hasta 24 horas después de su último dato. Es el mismo
# plazo que OLD_DATA_HOURS en site/js/app.js.
OLD_DATA_HOURS = 24


def travel_window(s: StationState) -> tuple[datetime, datetime] | None:
    """Ventana de llegada a la ciudad desde la hora del último dato, con los tiempos de transit.yml."""
    links = [l for l in s.downstream if l.hours_min is not None and l.hours_max is not None and is_city(l.to_code, l.to_name)]
    if not links or s.time_local is None:
        return None
    return (s.time_local + timedelta(hours=min(l.hours_min for l in links)), s.time_local + timedelta(hours=max(l.hours_max for l in links)))


def old_expired(s: StationState, now: datetime) -> bool:
    """Un último dato deja de usarse para color u hora de llegada si tiene 24 horas o más, o si ya
    terminó la ventana estimada de llegada a la ciudad."""
    if s.time_local is None:
        return True
    window = travel_window(s)
    return now - s.time_local >= timedelta(hours=OLD_DATA_HOURS) or (window is not None and window[1] < now)


def _colored_stale(s: StationState) -> bool:
    return s.quality != "ok" and s.value is not None and s.status in COLORED and not s.thresholds.is_empty()


def is_old_alert(s: StationState, now: datetime) -> bool:
    """Regla del dato viejo (D49): si el último dato estaba en amarillo, naranja o rojo, conserva su color
    mientras no venza el plazo de old_expired."""
    return _colored_stale(s) and not old_expired(s, now)


def is_expired_alert(s: StationState, now: datetime) -> bool:
    """Último dato en color cuyo plazo venció: va sin color y solo se cuenta en texto, con su fecha."""
    return _colored_stale(s) and old_expired(s, now)


def last_trend(s: StationState) -> str | None:
    """Tendencia con el último dato de una estación cortada, con la regla de derive.trend (D09)."""
    series = [(datetime.strptime(t, "%Y-%m-%dT%H:%M").replace(tzinfo=LIMA), v) for t, v in s.series_72h]
    return derive.trend(series, s.variable).label


def shown_status(s: StationState, now: datetime) -> str | None:
    """Nivel que se muestra: el de los umbrales con dato al día, o el de un último dato en color vigente."""
    if s.value is None or s.thresholds.is_empty():
        return None
    if s.quality == "ok" or is_old_alert(s, now):
        return s.status
    return None


def last_reading(s: StationState, now: datetime) -> str:
    """«sin dato reciente (último: 253 m³/s, 4 dic, 10:00)»; si estaba sobre un umbral,
    «último dato 05:00: 1 950 m³/s, ROJO; sin dato desde entonces»; y si ese color venció,
    «sin dato reciente: el último dato (3 dic, 07:00) estaba en naranja; la hora estimada de llegada a la
    ciudad ya pasó»."""
    if s.value is None or s.time_local is None:
        return "sin dato en 72 horas"
    if is_old_alert(s, now):
        same_day = s.time_local.astimezone(LIMA).date() == now.astimezone(LIMA).date()
        when = fmt.hour(s.time_local) if same_day else fmt.day_hour(s.time_local)
        return f"último dato {when}: {fmt.value(s.value, s.unit)}, {fmt.STATUS_LABEL[s.status]}; sin dato desde entonces"
    if is_expired_alert(s, now):
        window = travel_window(s)
        passed = "; la hora estimada de llegada a la ciudad ya pasó" if window and window[1] < now else ""
        return f"sin dato reciente: el último dato ({fmt.day_hour(s.time_local)}) estaba en {s.status}{passed}"
    return f"sin dato reciente (último: {fmt.value(s.value, s.unit)}, {fmt.day_hour(s.time_local)})"


def old_arrival(s: StationState, now: datetime) -> str:
    """Hora de llegada calculada con el último dato de una estación cortada sobre un umbral o subiendo,
    mientras no venza el plazo. Vacío si no corresponde."""
    window = travel_window(s)
    if s.quality == "ok" or s.value is None or window is None or old_expired(s, now):
        return ""
    if not (is_old_alert(s, now) or last_trend(s) == "subiendo"):
        return ""
    return f"Con ese dato, el agua llegaría a la ciudad entre el {fmt.day_hour(window[0])} y el {fmt.day_hour(window[1])} (estimación con el último dato)"


def next_update(now: datetime) -> datetime:
    """Hora de la siguiente corrida horaria (minuto 20, ver docs/decisiones.md D14)."""
    candidate = now.replace(minute=20, second=0, microsecond=0)
    return candidate if candidate > now else candidate + timedelta(hours=1)


def is_city(code: str | None, name: str) -> bool:
    """Eguiguren (SENAMHI) y Sánchez Cerro (PECHP) están en el mismo tramo urbano del río."""
    return code == "210503" or "Sánchez Cerro" in name or "ciudad de Piura" in name


def is_rain_warning(title: str) -> bool:
    return any(word in title.upper() for word in RAIN_WORDS)


def status_label(s: StationState, now: datetime) -> str:
    if s.value is None:
        return "SIN DATO"
    if s.quality != "ok" and not is_old_alert(s, now):
        return "SIN DATO RECIENTE"
    level = shown_status(s, now)
    return fmt.STATUS_LABEL[level] if level else "SIN UMBRAL"


def _dot(s: StationState, now: datetime) -> str:
    return DOT.get(shown_status(s, now), NO_DOT)


def _threshold_hint(s: StationState) -> str:
    """Solo con dato al día: un dato viejo no dice cuánto falta para el umbral siguiente."""
    th = s.thresholds
    if s.quality != "ok":
        return ""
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
    if s.quality != "ok":
        text = last_reading(s, now)
        return text[:1].upper() + text[1:]
    return f"{fmt.value(s.value, s.unit)}, {TREND_TEXT[s.trend.label]} (dato de las {fmt.hour(s.time_local)})"


def _river_block(title: str, s: StationState, now) -> list[str]:
    old = " (sin dato reciente)" if is_old_alert(s, now) else ""
    lines = [f"{_dot(s, now)} *{title}: {status_label(s, now)}{old}*", f"• {_reading(s, now)}"]
    hint = _threshold_hint(s)
    if hint:
        lines.append(f"• {hint}")
    return lines


def _upstream_lines(st: dict, now) -> list[str]:
    """Aguas arriba de la ciudad. Un dato viejo nunca se suma a los de ahora: va en su propia línea. Si la
    estación se cortó sobre un umbral o subiendo, lleva la hora de llegada calculada con su último dato,
    como en el sitio (D49)."""
    up = [st[c] for c in ("47E0415A", "47E0522C") if c in st]
    if not up:
        return []
    live = [s for s in up if s.quality == "ok"]
    moving = [s for s in live if (s.status and s.status != "normal") or s.trend.label == "subiendo"]
    arriving = [s for s in up if is_old_alert(s, now) or old_arrival(s, now)]
    rising = lambda s: "" if is_old_alert(s, now) else ", subía"
    stale = [f"• {s.name}: {last_reading(s, now)}" for s in up if s.quality != "ok" and s not in arriving]
    lines = [f"• Aguas arriba, {s.name}: {fmt.value(s.value, s.unit)}, {status_label(s, now)}, {TREND_TEXT[s.trend.label]}.{_upstream_hint(s)}".rstrip(".") for s in moving]
    lines += [f"• Aguas arriba, {s.name}: {last_reading(s, now)}{rising(s)}. {old_arrival(s, now)}".rstrip(". ") for s in arriving]
    if moving or arriving:
        return lines + stale
    calm = [s for s in live if s not in moving]
    if not calm:
        return stale
    values = " y ".join(f"{s.name} {fmt.value(s.value, s.unit)}" for s in calm)
    states = {(status_label(s, now), TREND_TEXT[s.trend.label]) for s in calm}
    if len(states) == 1:
        state, trend = states.pop()
        return [f"• Aguas arriba: {values}, en {state} y {trend}"] + stale
    return [f"• Aguas arriba: {values}"] + stale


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
            block.append(f"• Poechos descargaba {fmt.value(outflow.at_07h, outflow.unit)} al Chira a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)")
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
