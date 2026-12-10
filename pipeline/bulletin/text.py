"""Boletín en texto plano para WhatsApp (plantilla de CLAUDE.md §10).

Va en bloques cortos con viñetas: un bloque por río, uno de avisos y el cierre. Las primeras líneas se
entienden solas, porque son las que muestra la vista previa de WhatsApp.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime, timedelta

from pipeline import fmt
from pipeline.models import HydroWarning, Latest, StationState
from pipeline.settings import LIMA
from pipeline.transform import derive

TREND_TEXT = {"subiendo": "subiendo", "estable": "estable", "bajando": "bajando", None: "sin dato de tendencia"}
RAIN_WORDS = ("PRECIPITACI", "LLUVIA", "TORMENTA", "CHUBASCO")
# El color acompaña al nombre del nivel, nunca lo reemplaza.
DOT = {"normal": "🟢", "amarillo": "🟡", "naranja": "🟠", "rojo": "🔴"}
NO_DOT = "⚪"
COLORED = ("amarillo", "naranja", "rojo")
# Plazo del dato viejo (D49, confirmado por Luis el 5-dic-2026): el color o la hora de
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


def _plain(text: str) -> str:
    """Mayúsculas sin tildes: «Simón» → «SIMON»."""
    decomposed = unicodedata.normalize("NFD", (text or "").upper())
    return "".join(c for c in decomposed if not unicodedata.combining(c)).strip()


def _squash(name: str) -> str:
    """«PTE. SIMÓN RODRÍGUEZ» y «Puente Simón Rodríguez» → «PUENTESIMONRODRIGUEZ»; «TAMBO GRANDE» → «TAMBOGRANDE»."""
    return re.sub(r"[^A-Z0-9]", "", re.sub(r"^PTE\.? ", "PUENTE ", _plain(name)))


def _river_of(w: HydroWarning) -> str:
    match = re.search(r"R[IÍ]O\s+([A-ZÁÉÍÓÚÑ]+)", w.title.upper())
    return _plain(match.group(1)) if match else ""


def warning_for(s: StationState, warnings: list[HydroWarning]) -> HydroWarning | None:
    """Aviso hidrológico vigente para la estación, con la regla de warningFor en site/js/comun.js: mismo nombre
    sin tildes ni espacios, el río del título (si lo nombra) es el de la estación o su cuenca y, entre varios, el
    de mayor nivel y, a igual nivel, el más reciente."""
    rivers = {_plain(s.river), _plain(s.basin)}
    fits = [w for w in warnings if w.level and _squash(w.station) == _squash(s.name) and (not _river_of(w) or _river_of(w) in rivers)]
    if not fits:
        return None
    return max(fits, key=lambda w: (derive.LEVEL_ORDER.index(w.level), w.issued_utc or datetime.min.replace(tzinfo=LIMA)))


def _of_time(t: datetime, now: datetime) -> str:
    """«de las 16:57» si es del mismo día; «del 9 dic a las 16:57» si no."""
    if t.astimezone(LIMA).date() == now.astimezone(LIMA).date():
        return f"de las {fmt.hour(t)}"
    return f"del {fmt.short_date(t.astimezone(LIMA).date().isoformat())} a las {fmt.hour(t)}"


def _checked_at(latest: Latest, source: str) -> datetime:
    """Hora de la última consulta que respondió a una fuente de avisos."""
    src = next((x for x in latest.sources if x.source == source), None)
    return (src.last_success_utc if src else None) or latest.generated_at_utc


def held_line(latest: Latest, what: str) -> str:
    """Lista de avisos sin confirmar (la última consulta volvió vacía): qué trajo cada consulta, para ir después
    de «Ríos:» o «Lluvia:». Vacío si la lista está confirmada."""
    now = latest.generated_at_utc
    if what == "ríos":
        since, source, held = latest.hydro_warnings_confirmed_utc, "senamhi_wfs_avisos", latest.hydro_warnings_unconfirmed
    else:
        since, source, held = latest.weather_warnings_confirmed_utc, "senamhi_api_avisos_meteo", latest.weather_warnings_unconfirmed
    if not held or since is None:
        return ""
    checked = _of_time(_checked_at(latest, source), now)
    return f"la consulta {checked} no trajo avisos de {what}; se repiten los de la consulta {_of_time(since, now)} hasta confirmarlo"


# Orden de los avisos de ríos, como sortedHydroWarnings en site/js/comun.js: río Piura, Chira, otros ríos y,
# al final, el Tumbes (de referencia); en cada río, de la sierra al mar y, en la misma estación, el de mayor nivel.
WARNING_RIVER_RANK = {"piura": 0, "chira": 1, "tumbes": 3}


def sorted_hydro_warnings(latest: Latest) -> list[HydroWarning]:
    def key(w: HydroWarning):
        s = next((s for s in latest.stations if warning_for(s, [w]) is w), None)
        river = s.river_id if s else _river_of(w).lower()
        context = any(r.river_id == river and r.context_only for r in latest.summary)
        rank = 4 if context else WARNING_RIVER_RANK.get(river, 2)
        issued = w.issued_utc.timestamp() if w.issued_utc else 0
        return (rank, s.order if s else 99, -derive.LEVEL_ORDER.index(w.level), -issued)
    return sorted((w for w in latest.hydro_warnings if w.level), key=key)


def warning_note(s: StationState, latest: Latest) -> str:
    """Estación con dato al día sobre un umbral sin aviso de SENAMHI, o con uno de nivel menor (la regla de
    overWithoutWarning y noWarningHtml en site/js/comun.js). Vacío si no corresponde."""
    if s.quality != "ok" or s.value is None or s.thresholds.is_empty() or s.status not in COLORED:
        return ""
    now = latest.generated_at_utc
    w = warning_for(s, latest.hydro_warnings)
    held = latest.hydro_warnings_unconfirmed and latest.hydro_warnings_confirmed_utc is not None
    since = _of_time(latest.hydro_warnings_confirmed_utc, now) if held else ""
    checked = _of_time(_checked_at(latest, "senamhi_wfs_avisos"), now)
    if w and derive.LEVEL_ORDER.index(w.level) >= derive.LEVEL_ORDER.index(s.status):
        return ""
    if w:
        issued = f", emitido el {fmt.short_date(w.issued_utc.astimezone(LIMA).date().isoformat())} a las {fmt.hour(w.issued_utc)}" if w.issued_utc else ""
        what = f"{w.level} (N.° {w.number}{issued})"
        if held:
            return f"Pasó el umbral {s.status} de SENAMHI; en la consulta {since}, el aviso vigente de SENAMHI para esta estación era {what}. La consulta {checked} no trajo avisos de ríos"
        return f"Pasó el umbral {s.status} de SENAMHI; el aviso vigente de SENAMHI para esta estación es {what}"
    if held:
        return f"Pasó el umbral {s.status} de SENAMHI. La consulta {checked} no trajo avisos de ríos; en la {since}, SENAMHI no tenía un aviso vigente para esta estación"
    return f"Pasó el umbral {s.status} de SENAMHI y en la consulta {checked} SENAMHI no tenía un aviso de ríos vigente para esta estación"


def flat_note(s: StationState, now: datetime) -> str:
    """Dato que casi no cambia hace horas (derive.flat_stretch), con la lectura del PECHP si la hay, como en
    flatNote de site/js/comun.js. Solo si la estación tiene umbrales y está en amarillo, naranja o rojo: con
    caudales bajos y quietos el dato se repite seguido y la nota perdería valor. Vacío si no corresponde."""
    if not s.flat_hours or s.flat_range is None or s.time_local is None:
        return ""
    if s.thresholds.is_empty() or s.status not in COLORED:
        return ""
    dec = 2 if s.unit == "m" else 1
    unit = fmt.UNIT_LABEL.get(s.unit, s.unit)
    start = s.time_local - timedelta(hours=s.flat_hours - 1)
    local = start.astimezone(LIMA)
    same_day = local.date() == now.astimezone(LIMA).date()
    since = f"desde las {fmt.hour(start)}" if same_day else f"desde el {fmt.short_date(local.date().isoformat())} a las {fmt.hour(start)}"
    lo, hi = (fmt.num(v, dec) for v in s.flat_range)
    span = f"siempre {lo}" if lo == hi else f"entre {lo} y {hi}"
    # Entre la presa de Poechos y el mar (segmento «Bajo Chira»), el caudal es la descarga de Poechos.
    if s.river_id == "chira" and s.segment == "Bajo Chira":
        why = "Puede ser una falla del sensor o una descarga constante de Poechos"
    else:
        why = f"Puede ser una falla del sensor o {'un nivel' if s.unit == 'm' else 'un caudal'} que de verdad se mantiene: compárelo con las estaciones vecinas"
    text = f"El dato de SENAMHI casi no cambia {since} ({s.flat_hours} h, {span}{fmt.NBSP}{unit}). {why}"
    ref = s.pechp_ref
    if ref is not None:
        text += f". El PECHP midió {fmt.num(ref.value, dec)}{fmt.NBSP}{unit} a las {fmt.hour(ref.time_local)} del {fmt.short_date(ref.date)}"
    return text


def _river_block(title: str, s: StationState, now, latest: Latest | None = None) -> list[str]:
    old = " (sin dato reciente)" if is_old_alert(s, now) else ""
    lines = [f"{_dot(s, now)} *{title}: {status_label(s, now)}{old}*", f"• {_reading(s, now)}"]
    hint = _threshold_hint(s)
    if hint:
        lines.append(f"• {hint}")
    note = warning_note(s, latest) if latest else ""
    # El aviso de SENAMHI para la estación, si lo hay y la nota de arriba no lo nombra ya.
    w = warning_for(s, latest.hydro_warnings) if latest and not note else None
    own = f"Aviso de SENAMHI para esta estación: N.° {w.number} ({w.level})" if w else ""
    notes = [flat_note(s, now), note, own]
    return lines + [f"• {n}" for n in notes if n]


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
    # Una estación que manda la llegada con un dato que casi no cambia lo dice (posible sensor trabado).
    lines += [f"• {s.name}: {note[:1].lower()}{note[1:]}" for s in moving + arriving if (note := flat_note(s, now))]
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
            _river_block("Río Piura en la ciudad", city, now, latest)
            + _upstream_lines(st, now)
            + ["• Bajo Piura: no tiene estación. El último punto medido es la ciudad (Puente Eguiguren)"]
        )

    chira = st.get("47E0B1DE")
    if chira:
        block = _river_block("Río Chira en Amotape", chira, now, latest)
        outflow = _pechp_row(latest, "Poechos: descarga total al Chira")
        if outflow and outflow.at_07h is not None:
            block.append(f"• Poechos descargaba {fmt.value(outflow.at_07h, outflow.unit)} al Chira a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)")
        blocks.append(block)

    warnings = []
    rain = [w for w in latest.weather_warnings if is_rain_warning(w.title) and (w.level_code or 0) >= 3]
    if rain:
        if held_line(latest, "lluvia ni del tiempo"):
            warnings.append(f"• Lluvia: {held_line(latest, 'lluvia ni del tiempo')}")
        for w in rain[:3]:
            when = f"del {fmt.short_from_text(w.start)} al {fmt.short_from_text(w.end)}" if w.status == "Próximo" else f"vigente hasta el {fmt.short_from_text(w.end)}"
            warnings.append(f"• Lluvia: aviso N.° {w.number}, nivel {fmt.warning_level(w.level)}, {when}")
        if latest.rain_day and latest.rain_day.stations:
            top = latest.rain_day.stations[0]
            place = top.name.title() if top.name.title() == top.district.title() else f"{top.name.title()} ({top.district.title()})"
            # Con la calificación de SENAMHI, que dice si fue mucho para esa estación (Nota Técnica 001-2014).
            rated = f", {top.extreme.lower()} para esa estación según SENAMHI" if top.extreme else ""
            warnings.append(f"• Mayor lluvia del {fmt.short_date(latest.rain_day.date)}: {fmt.num(top.value_mm, 1)} mm en {place}{rated}")
    ordered = sorted_hydro_warnings(latest)
    hydro = ordered[:3]
    if hydro and held_line(latest, "ríos"):
        warnings.append(f"• Ríos: {held_line(latest, 'ríos')}")
    for w in hydro:
        danger = w.danger.split(". ")[0].rstrip(".")
        danger = danger[:1].lower() + danger[1:]
        station = w.station.title().replace("Pte. ", "Puente ")
        river = re.search(r"R[IÍ]O\s+([A-ZÁÉÍÓÚÑ]+)", w.title.upper())
        where = f"río {river.group(1).title()}, estación {station}" if river else f"estación {station}"
        warnings.append(f"• Ríos: aviso N.° {w.number} ({w.level}), {where}: {danger}")
    if len(ordered) > len(hydro):
        more = len(ordered) - len(hydro)
        warnings.append(f"• Ríos: {'otro aviso' if more == 1 else f'{more} avisos más'} en la página Avisos del sitio")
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
        f"Consulta de las {fmt.hour(now)} del {fmt.short_date(latest.generated_at_local.isoformat())}, hora de Perú. Si tiene más de 3 horas, consulte SENAMHI.",
    ])
    return "\n\n".join("\n".join(block) for block in blocks) + "\n"
