"""Boletín en texto plano para WhatsApp (acordado con Luis línea por línea el 13-dic-2026).

Encabezado con el día y la hora del dato de la ciudad; un veredicto en negrita que sale de las mismas reglas que el
titular de la portada (headline en site/js/comun.js, portado aquí), para que el sitio y el boletín no se
contradigan; un bloque por río (el Piura con lo que viene de aguas arriba y el Bajo Piura; el Chira); la lluvia; y
un pie de tres líneas. Las dos primeras líneas se entienden solas, porque son las que muestra la vista previa de
WhatsApp.
"""

from __future__ import annotations

import math
import re
import unicodedata
from collections.abc import Iterable
from datetime import date, datetime, time, timedelta

from pipeline import fmt
from pipeline.models import HydroWarning, Latest, RavineZone, StationState, WeatherWarning
from pipeline.settings import LIMA, STALE_AFTER
from pipeline.transform import derive
from pipeline.transform.rain_districts import updated_numbers

RAIN_WORDS = ("PRECIPITACI", "LLUVIA", "TORMENTA", "CHUBASCO")
# El color acompaña al nombre del nivel, nunca lo reemplaza. D80: normal en azul, como en el sitio (antes, 🟢).
DOT = {"normal": "🔵", "amarillo": "🟡", "naranja": "🟠", "rojo": "🔴"}
NO_DOT = "⚪"
COLORED = ("amarillo", "naranja", "rojo")
LEVEL_RANK = {"normal": 0, "amarillo": 1, "naranja": 2, "rojo": 3}
# Plazo del dato viejo (D49, confirmado por Luis el 5-dic-2026): el color o la hora de
# llegada de una estación cortada se dan, como máximo, hasta 24 horas después de su último dato. Es el mismo
# plazo que OLD_DATA_HOURS en site/js/comun.js.
OLD_DATA_HOURS = 24
# D82: hora de llegada solo desde la mitad del umbral amarillo, si la estación está en normal (ARRIVAL_FROM en comun.js).
ARRIVAL_FROM = 0.5
CITY = "210503"
AMOTAPE = "47E0B1DE"
# Ñácara y Tambogrande: lo que viene hacia la ciudad y el Bajo Piura (UPSTREAM en comun.js).
UPSTREAM = ("47E0415A", "47E0522C")
# «casi en amarillo»: con dato al día, a este porcentaje del umbral siguiente o más. No cambia el color.
NEAR_PCT = 90
PHONES = ("115", "116", "105", "106")
WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
# D80: niveles de los avisos de lluvias por distrito, distritos de Piura y los 11 del Bajo Piura (RAIN_LEVEL y
# PIURA_DISTRICTS en site/js/comun.js; BAJO_DISTRICTS estuvo allí hasta D94, con la página Bajo Piura).
RAIN_LEVEL = {2: "moderado", 3: "fuerte", 4: "extremo"}
PIURA_DISTRICTS = 65
BAJO_DISTRICTS = {
    "200105": "Catacaos", "200107": "Cura Mori", "200108": "El Tallán", "200109": "La Arena", "200110": "La Unión",
    "200801": "Sechura", "200802": "Bellavista de la Unión", "200803": "Bernal", "200804": "Cristo Nos Valga", "200805": "Vice",
    "200806": "Rinconada Llicuar",
}
# Intensidad de la lluvia en una hora con la escala de AEMET (RAIN_INTENSITY en site/js/comun.js, D54).
RAIN_INTENSITY = [(2, "débil"), (15, "moderada"), (30, "fuerte"), (60, "muy fuerte"), (math.inf, "torrencial")]
# Línea de quebradas: hasta tantos distritos por nombre; si son más, cuántos. El aviso empieza a esta hora de Lima.
RAVINE_NAMED = 3
RAVINE_START = time(13, 0)
# Verbo de lo que hace el caudal aguas arriba en el titular, por tendencia (bajoSummary en comun.js, D76).
RISE_VERB = {"subiendo": "sube", "subió y ahora baja": "subió y ahora baja", "bajó y ahora sube": "bajó y ahora sube"}
RISE_VERB_OLD = {"subiendo": "subía", "subió y ahora baja": "subió y después bajaba", "bajó y ahora sube": "bajó y después subía"}


# ---------- Dato al día y dato viejo (D49) ----------

def is_live(s: StationState, now: datetime) -> bool:
    """Dato al día (isLive en site/js/comun.js): existe, el pipeline lo marcó al día y desde su hora no pasaron más
    de 3 horas. El boletín usa la hora de la corrida; el sitio, el reloj del teléfono."""
    return s.value is not None and s.quality == "ok" and s.time_local is not None and now - s.time_local <= STALE_AFTER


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


def _colored_stale(s: StationState, now: datetime) -> bool:
    return not is_live(s, now) and s.value is not None and s.status in COLORED and not s.thresholds.is_empty()


def is_old_alert(s: StationState, now: datetime) -> bool:
    """Regla del dato viejo (D49): si el último dato estaba en amarillo, naranja o rojo, conserva su color
    mientras no venza el plazo de old_expired."""
    return _colored_stale(s, now) and not old_expired(s, now)


def is_expired_alert(s: StationState, now: datetime) -> bool:
    """Último dato en color cuyo plazo venció: va sin color y solo se cuenta en texto, con su fecha."""
    return _colored_stale(s, now) and old_expired(s, now)


def last_trend(s: StationState) -> str | None:
    """Tendencia con el último dato de una estación cortada, con la regla de derive.trend (D09)."""
    series = [(datetime.strptime(t, "%Y-%m-%dT%H:%M").replace(tzinfo=LIMA), v) for t, v in s.series_72h]
    return derive.trend(series, s.variable).label


def shown_status(s: StationState, now: datetime) -> str | None:
    """Nivel que se muestra (toneOf en comun.js): el de los umbrales con dato al día, o el de un último dato en
    color vigente. None si no hay ninguno."""
    if s.value is None or s.thresholds.is_empty():
        return None
    if is_live(s, now) or is_old_alert(s, now):
        return s.status
    return None


def _rank(s: StationState | None, now: datetime) -> int:
    return LEVEL_RANK.get(shown_status(s, now), 0) if s else 0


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


def is_city(code: str | None, name: str) -> bool:
    """Eguiguren (SENAMHI) y Sánchez Cerro (PECHP) están en el mismo tramo urbano del río."""
    return code == CITY or "Sánchez Cerro" in name or "ciudad de Piura" in name


def is_rain_warning(title: str) -> bool:
    return any(word in title.upper() for word in RAIN_WORDS)


def status_label(s: StationState, now: datetime) -> str:
    if s.value is None:
        return "SIN DATO"
    if not is_live(s, now) and not is_old_alert(s, now):
        return old_label(s, now)
    level = shown_status(s, now)
    return fmt.STATUS_LABEL[level] if level else "SIN UMBRAL"


def old_label(s: StationState, now: datetime) -> str:
    """D80 (oldState en comun.js): sin dato al día, de cuándo es el último dato y, si estaba normal, que estaba normal:
    «ESTABA NORMAL · 07:00» o «DATO DEL 21 DIC, 22:00». Antes, «SIN DATO RECIENTE». Nunca «NORMAL» en presente."""
    if s.time_local is None:
        return "SIN DATO RECIENTE"
    today = _day(s.time_local) == _day(now)
    when = fmt.hour(s.time_local) if today else fmt.day_hour(s.time_local)
    label = f"ESTABA NORMAL · {when}" if s.status == "normal" and not s.thresholds.is_empty() else f"DATO {'DE LAS' if today else 'DEL'} {when}"
    return label.upper()


def _dot(s: StationState, now: datetime) -> str:
    return DOT.get(shown_status(s, now), NO_DOT)


def _pechp_row(latest: Latest, label: str):
    if latest.pechp is None:
        return None
    return next((r for r in latest.pechp.rows if r.label == label), None)


def _capital(text: str) -> str:
    return text[:1].upper() + text[1:]


def _lower(text: str) -> str:
    return text[:1].lower() + text[1:]


def _list_join(items: list[str]) -> str:
    """«A», «A y B», «A, B y C» (listJoin en comun.js)."""
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} y {items[-1]}"


def _day(t: datetime) -> str:
    """«13 dic», en hora de Lima."""
    local = t.astimezone(LIMA)
    return f"{local.day} {fmt.MONTHS[local.month - 1]}"


# ---------- Avisos de SENAMHI ----------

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


def _station_label(name: str) -> str:
    """«PTE. SIMÓN RODRÍGUEZ» → «Puente Simón Rodríguez»; «de», «del» y «y» en minúscula (stationLabel en comun.js)."""
    words = [w.capitalize() if i == 0 or w.lower() not in ("de", "del", "y") else w.lower() for i, w in enumerate(name.lower().split())]
    return re.sub(r"^Pte\.? ", "Puente ", " ".join(words))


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


# D77 (auditoría B4): si la consulta de avisos de ríos no responde, run.fetch_hydro_warnings conserva los de la última que
# respondió, sin plazo. Con 6 horas o más sin respuesta, a la hora de la corrida, esa lista se dice como una sin
# confirmar, con la hora de la consulta que respondió (failedSince en site/js/comun.js).
FAILED_HOLD = timedelta(hours=6)
HYDRO_SOURCE = "senamhi_wfs_avisos"


def failed_since(latest: Latest, source: str) -> datetime | None:
    """Hora de la última consulta que respondió, si la fuente falla y esa consulta tiene FAILED_HOLD o más; si no, None."""
    src = next((x for x in latest.sources if x.source == source), None)
    if src is None or src.ok or src.last_success_utc is None:
        return None
    return src.last_success_utc if latest.generated_at_utc - src.last_success_utc >= FAILED_HOLD else None


def hydro_held_since(latest: Latest) -> datetime | None:
    """Hora de la última consulta con avisos de ríos, si la lista está sin confirmar o sin respuesta hace 6 horas o más
    (heldSince en comun.js); si no, None."""
    if latest.hydro_warnings_unconfirmed and latest.hydro_warnings_confirmed_utc is not None:
        return latest.hydro_warnings_confirmed_utc
    return failed_since(latest, HYDRO_SOURCE)


def _held_why(latest: Latest, source: str, unconfirmed: bool, what: str) -> str:
    """«la consulta de las 16:57 no trajo avisos de ríos» o, si no responde, «SENAMHI no respondió a la consulta de
    avisos de ríos de las 16:20» (heldWhy en comun.js)."""
    now = latest.generated_at_utc
    src = next((x for x in latest.sources if x.source == source), None)
    if not unconfirmed and src is not None and src.last_attempt_utc is not None:
        return f"SENAMHI no respondió a la consulta de avisos de {what} {_of_time(src.last_attempt_utc, now)}"
    return f"la consulta {_of_time(_checked_at(latest, source), now)} no trajo avisos de {what}"


def held_line(latest: Latest, what: str) -> str:
    """Lista de avisos sin confirmar (la última consulta volvió vacía, D53; o, la de ríos, sin respuesta hace 6 horas o
    más, D77): qué trajo cada consulta. what es «ríos» o «lluvia ni del tiempo». Vacío si la lista está confirmada."""
    now = latest.generated_at_utc
    if what == "ríos":
        since, source, unconfirmed = hydro_held_since(latest), HYDRO_SOURCE, latest.hydro_warnings_unconfirmed
    else:
        unconfirmed = latest.weather_warnings_unconfirmed
        since, source = latest.weather_warnings_confirmed_utc if unconfirmed else None, "senamhi_api_avisos_meteo"
    if since is None:
        return ""
    return f"{_held_why(latest, source, unconfirmed, what)}; se repiten los de la consulta {_of_time(since, now)} hasta confirmarlo"


# Orden de los avisos de ríos, como sortedHydroWarnings en site/js/comun.js: río Piura, Chira, otros ríos y,
# al final, el Tumbes (de referencia); en cada río, de la sierra al mar y, en la misma estación, el de mayor nivel.
WARNING_RIVER_RANK = {"piura": 0, "chira": 1, "tumbes": 3}


def _warning_station(w: HydroWarning, latest: Latest) -> StationState | None:
    return next((s for s in latest.stations if warning_for(s, [w]) is w), None)


def sorted_hydro_warnings(latest: Latest) -> list[HydroWarning]:
    def key(w: HydroWarning):
        s = _warning_station(w, latest)
        river = s.river_id if s else _river_of(w).lower()
        context = any(r.river_id == river and r.context_only for r in latest.summary)
        rank = 4 if context else WARNING_RIVER_RANK.get(river, 2)
        issued = w.issued_utc.timestamp() if w.issued_utc else 0
        return (rank, s.order if s else 99, -derive.LEVEL_ORDER.index(w.level), -issued)
    return sorted((w for w in latest.hydro_warnings if w.level), key=key)


def warning_note(s: StationState, latest: Latest) -> str:
    """Estación con dato al día sobre un umbral sin aviso de SENAMHI, o con uno de nivel menor (la regla de
    overWithoutWarning y noWarningHtml en site/js/comun.js). Vacío si no corresponde."""
    now = latest.generated_at_utc
    if not is_live(s, now) or s.thresholds.is_empty() or s.status not in COLORED:
        return ""
    w = warning_for(s, latest.hydro_warnings)
    held_since = hydro_held_since(latest)
    since = _of_time(held_since, now) if held_since else ""
    checked = _of_time(_checked_at(latest, HYDRO_SOURCE), now)
    why = _capital(_held_why(latest, HYDRO_SOURCE, latest.hydro_warnings_unconfirmed, "ríos")) if held_since else ""
    if w and derive.LEVEL_ORDER.index(w.level) >= derive.LEVEL_ORDER.index(s.status):
        return ""
    if w:
        issued = f", emitido el {fmt.short_date(w.issued_utc.astimezone(LIMA).date().isoformat())} a las {fmt.hour(w.issued_utc)}" if w.issued_utc else ""
        what = f"{w.level} (N.° {w.number}{issued})"
        if held_since:
            return f"Pasó el umbral {s.status} de SENAMHI; en la consulta {since}, el aviso vigente de SENAMHI para esta estación era {what}. {why}"
        return f"Pasó el umbral {s.status} de SENAMHI; el aviso vigente de SENAMHI para esta estación es {what}"
    if held_since:
        return f"Pasó el umbral {s.status} de SENAMHI. {why}; en la {since}, SENAMHI no tenía un aviso vigente para esta estación"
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
    hours = "1 hora" if s.flat_hours == 1 else f"{s.flat_hours} horas"
    text = f"El dato de SENAMHI casi no cambia {since} ({hours}, {span}{fmt.NBSP}{unit}). {why}"
    ref = s.pechp_ref
    if ref is not None:
        text += f". El PECHP midió {fmt.num(ref.value, dec)}{fmt.NBSP}{unit} a las {fmt.hour(ref.time_local)} del {fmt.short_date(ref.date)}"
    return text


# ---------- Titular de la portada, portado (headline en site/js/comun.js, D52) ----------
# Mismas reglas y mismas frases que el sitio, para que el veredicto del boletín no contradiga a la portada. Si se
# cambia una, hay que cambiar la otra: lo comprueba tests/test_paridad_js.py con los escenarios del titular.

def _at_time(t: datetime, now: datetime) -> str:
    """«a las 05:00» si es del mismo día; «el 4 dic a las 10:00» si no (atTime en comun.js)."""
    return f"a las {fmt.hour(t)}" if _day(t) == _day(now) else f"el {_day(t)} a las {fmt.hour(t)}"


def window_text(start: datetime, end: datetime) -> str:
    """«el 13 dic, entre las 01:00 y las 09:00» o «entre el 13 dic a las 19:00 y el 14 dic a las 06:00»."""
    if _day(start) == _day(end):
        return f"el {_day(start)}, entre las {fmt.hour(start)} y las {fmt.hour(end)}"
    return f"entre el {_day(start)} a las {fmt.hour(start)} y el {_day(end)} a las {fmt.hour(end)}"


def where(s: StationState) -> str:
    """«Puente Ñácara (Chulucanas)», «Hacienda Barrios (río Bigote, Morropón)», «Tambogrande» (where en comun.js)."""
    place = re.sub(r"^(Ciudad|Río|Frontera)\b", lambda m: m.group(0).lower(), s.place or "")
    if not place or place == s.name:
        return s.name
    if place.startswith(s.name):
        return place
    inner = re.sub(r"\s*\((.*)\)$", r", \1", place)
    return f"{s.name} ({inner})"


def big_enough(s: StationState) -> bool:
    """D82: una subida da hora de llegada solo desde la mitad del umbral amarillo (bigEnough en comun.js). Sin umbral,
    cualquiera."""
    return s.thresholds.yellow is None or (s.value is not None and s.value >= ARRIVAL_FROM * s.thresholds.yellow)


def arrival(s: StationState, now: datetime) -> tuple[datetime, datetime, bool] | None:
    """Llegada estimada a la ciudad (arrival en comun.js): solo si la estación está sobre un umbral o subiendo.
    Con dato al día, la hora que calcula el pipeline; con la estación cortada, desde la hora de su último dato
    mientras no venza el plazo de D49. Devuelve (desde, hasta, con el último dato) o None si no da hora."""
    if s.value is None or s.time_local is None:
        return None
    live = is_live(s, now)
    links = [l for l in s.downstream if is_city(l.to_code, l.to_name) and l.hours_min is not None and l.hours_max is not None]
    trend = s.trend.label if live else last_trend(s)
    # D82: una subida chica no da hora de llegada: en normal, desde la mitad del umbral amarillo (bigEnough en comun.js).
    moving = (not s.thresholds.is_empty() and LEVEL_RANK.get(s.status, 0) > 0) or (trend in derive.TREND_RISES and big_enough(s))
    if not moving or not links or (not live and old_expired(s, now)):
        return None
    start = min(l.eta_from_local if live and l.eta_from_local else s.time_local + timedelta(hours=l.hours_min) for l in links)
    end = max(l.eta_to_local if live and l.eta_to_local else s.time_local + timedelta(hours=l.hours_max) for l in links)
    if end < now:
        return None
    return start, end, not live


def arrival_basis(stations: list[StationState]) -> str:
    """Base de la hora de llegada para «(estimación del observatorio: …)», del campo basis de cada tramo
    (transit.yml), como arrivalBasis en comun.js. Con dos estaciones, una frase por estación."""
    parts = []
    for s in stations:
        link = next((l for l in s.downstream if is_city(l.to_code, l.to_name) and l.basis), None)
        if link:
            parts.append((s.name, link.basis))
    if len(parts) == 1:
        return f": {parts[0][1]}"
    return "".join(f". Desde {name}: {basis}" for name, basis in parts)


def arrival_sentence(stations: list[StationState], now: datetime) -> str:
    """«Esa agua llegaría a la ciudad … (estimación del observatorio: …).» con la ventana que va de la primera
    llegada a la última, como en bajoSummary. Vacío si ninguna estación da hora de llegada."""
    moving = [(s, a) for s in stations if (a := arrival(s, now))]
    if not moving:
        return ""
    start, end = min(a[0] for _, a in moving), max(a[1] for _, a in moving)
    old = " con el último dato" if any(a[2] for _, a in moving) else ""
    return f"Esa agua llegaría a la ciudad {window_text(start, end)} (estimación del observatorio{old}{arrival_basis([s for s, _ in moving])})."


def passed_peak(s: StationState, now: datetime) -> int | None:
    """Horas desde una crecida que pasó por la estación en las últimas 36 h (pico de 300 m³/s o más, un 20 % sobre
    el caudal de ahora) y que todavía puede estar en camino a la ciudad (passedPeak en comun.js)."""
    peak = s.peak_72h
    if peak is None or peak.value < 300 or peak.value < 1.2 * (s.value or 0):
        return None
    hours = [l.hours_max or 0 for l in s.downstream if is_city(l.to_code, l.to_name)]
    since = (now - peak.time_local).total_seconds() / 3600
    return math.floor(since + 0.5) if since <= min(36, max(hours) if hours else 36) else None


def pechp_fallback(s: StationState, now: datetime):
    """D84. Lectura del PECHP en la misma estación si la estación no tiene dato al día y la del PECHP es posterior a su
    último dato (pechpFallback en comun.js)."""
    ref = s.pechp_ref
    if is_live(s, now) or ref is None:
        return None
    if s.value is not None and s.time_local is not None and ref.time_local <= s.time_local:
        return None
    return ref


def gone_text(s: StationState, now: datetime) -> str:
    """D92 (a pedido de Luis, 26-dic-2026): «SENAMHI la retiró de su monitoreo de caudal el 23 dic», sin punto final; ""
    si no está retirada o tiene dato al día. El día es el de gone_since en hora de Lima (goneText en comun.js)."""
    if not s.gone_since or is_live(s, now):
        return ""
    return f"SENAMHI la retiró de su monitoreo de caudal el {_day(s.gone_since)}"


def offline_parts(s: StationState, now: datetime) -> str:
    """«SENAMHI la retiró de su monitoreo de caudal el 23 dic; el PECHP midió 264 m³/s el 24 dic a las 07:00», o ""
    (offlineParts en comun.js)."""
    ref = pechp_fallback(s, now)
    parts = [
        gone_text(s, now),
        f"el PECHP midió {fmt.value(ref.value, s.unit)} {_at_time(ref.time_local, now)}" if ref else "",
    ]
    return "; ".join(p for p in parts if p)


def offline_aside(s: StationState, now: datetime) -> str:
    """« (SENAMHI la retiró de su monitoreo de caudal el 23 dic; …)», o "" (offlineAside en comun.js)."""
    text = offline_parts(s, now)
    return f" ({text})" if text else ""


def bajo_summary(by: dict[str, StationState], now: datetime) -> str:
    """Lo que viene hacia el Bajo Piura en una oración (bajoSummary en comun.js)."""
    up = [by[c] for c in UPSTREAM if c in by]
    ok = [s for s in up if is_live(s, now)]
    names = lambda items: " y ".join(s.name for s in items)  # noqa: E731
    high = [s for s in up if shown_status(s, now) is not None and s.status != "normal"]
    rising = [s for s in ok if s.trend.label in derive.TREND_RISES]
    rising_old = [s for s in up if not is_live(s, now) and s not in high and s.value is not None and not old_expired(s, now) and last_trend(s) in derive.TREND_RISES]
    no_data = [s for s in up if not is_live(s, now) and s not in high and s not in rising_old]
    # Revisión de D84: con el motivo y el dato del PECHP también si la estación sigue en color o subía (offline_parts).
    def since(s: StationState) -> str:
        off = offline_parts(s, now)
        return f" (último dato {_at_time(s.time_local, now)}; sin dato desde entonces{'; ' + off if off else ''})"
    if high:
        what = _list_join([f"{s.name} en {s.status}{'' if is_live(s, now) else since(s)}" for s in high])
    else:
        # «el caudal sube en …» y, con la tendencia compuesta (D76), «el caudal subió y ahora baja en …».
        groups = [[s for s in rising if s.trend.label == label] for label in derive.TREND_RISES]
        parts = [f"el caudal {RISE_VERB[g[0].trend.label]} en {names(g)}" for g in groups if g]
        what = "; ".join(parts + [f"el caudal {RISE_VERB_OLD[last_trend(s)]} en {s.name}{since(s)}" for s in rising_old])
    coming = arrival_sentence(up, now)
    if coming:
        return f"{what}. {coming}"
    if high or rising or rising_old:
        # Revisión de D82: una subida chica no da hora de llegada; se dice por qué (bajoSummary en comun.js).
        small = not high and all(not big_enough(s) for s in rising + rising_old)
        return f"{what}{', lejos del amarillo de SENAMHI' if small else ''}."
    on_the_way = [s for s in ok if passed_peak(s, now) is not None]
    if on_the_way:
        return " ".join(
            f"{'Por' if i else 'por'} {s.name} pasó una crecida hace {passed_peak(s, now)} h (máximo de {fmt.value(s.peak_72h.value, s.unit)}). "
            "Esa agua puede estar en camino a la ciudad (estimación del observatorio)."
            for i, s in enumerate(on_the_way)
        )
    if no_data:
        # D84: con el motivo, si SENAMHI la dejó de publicar, y el dato del PECHP (offline_aside).
        return f"sin dato reciente de {' y '.join(s.name + offline_aside(s, now) for s in no_data)}."
    return f"aguas arriba ({names(up).replace('Puente ', '')}), caudal normal y sin subir."


def upstream_quiet(by: dict[str, StationState], now: datetime) -> bool:
    """Aguas arriba sin nada que decir, el último caso de bajo_summary (upstreamQuiet en comun.js)."""
    up = [by[c] for c in UPSTREAM if c in by]
    return bool(up) and all(
        is_live(s, now) and not (shown_status(s, now) is not None and s.status != "normal") and s.trend.label not in derive.TREND_RISES and passed_peak(s, now) is None
        for s in up
    )


def _piura_chira(latest: Latest) -> list[StationState]:
    """Estaciones de los ríos Piura y Chira en el orden de riverGroups (comun.js): cauce del Piura, sus afluentes
    y el Chira, cada grupo de la sierra al mar."""
    rivers = list(dict.fromkeys(s.river_id for s in latest.stations))
    out = []
    for rid in rivers:
        stations = sorted((s for s in latest.stations if s.river_id == rid), key=lambda s: s.order)
        if rid == "piura":
            out += [s for s in stations if s.key] + [s for s in stations if not s.key]
        elif rid == "chira":
            out += stations
    return out


def worst_station(stations: list[StationState], now: datetime) -> StationState | None:
    """Peor color; a igual color, la de dato al día y luego la de más aguas abajo (worstStation en principal.js)."""
    colored = [s for s in stations if _rank(s, now) > 0]
    return min(colored, key=lambda s: (-_rank(s, now), -is_live(s, now), -s.order), default=None)


def headline(latest: Latest, now: datetime | None = None) -> tuple[str, str]:
    """Titular de la portada sin la hora: (lo que viene hacia el Bajo Piura, los ríos en su cauce principal). Con
    todo normal, la primera parte va vacía y la segunda dice que los ríos están bajo los umbrales."""
    now = now or latest.generated_at_utc
    by = {s.code: s for s in latest.stations}
    bajo = f"Hacia el Bajo Piura: {bajo_summary(by, now)}"
    stations = _piura_chira(latest)
    main = [s for s in stations if s.key]
    since = lambda s: "" if is_live(s, now) else f" {_at_time(s.time_local, now)}; sin dato desde entonces"  # noqa: E731
    clauses = []
    city = by.get(CITY)
    # D76 (auditoría A4): si Puente Eguiguren sube, con sus dos valores y horas (city_rise).
    rise = city_rise(city, now)
    if _rank(city, now) > 0:
        clauses.append((_rank(city, now), f"Río Piura en la ciudad: {city.status} en {city.name}{since(city)}{f' y sube {rise}' if rise else ''}."))
    chira = worst_station([s for s in main if s.river_id == "chira"], now)
    if chira:
        clauses.append((_rank(chira, now), f"Río Chira: {chira.status} en {where(chira)}{since(chira)}."))
    upstream = any(_rank(by.get(c), now) > 0 for c in UPSTREAM)
    trib = worst_station([s for s in stations if not s.key], now)
    if clauses:
        river = " ".join(text for _, text in sorted(clauses, key=lambda c: -c[0]))
    elif upstream:
        river = ""
    elif not any(is_live(s, now) for s in stations):
        river = stale_rivers_text(stations, now) or "Ríos Piura y Chira: sin dato reciente de SENAMHI."
    elif trib:
        # D82: «el amarillo de SENAMHI» y no «umbral» (headline en comun.js).
        river = (f"Ríos Piura y Chira: ninguna estación del cauce principal llega al amarillo de SENAMHI. Afluente del "
                 f"{'Piura' if trib.river_id == 'piura' else 'Chira'}: {trib.status} en {where(trib)}{since(trib)}.")
    elif all(is_live(s, now) for s in stations if not s.thresholds.is_empty()):
        river = "Ríos Piura y Chira: ninguna estación llega al amarillo de SENAMHI."
        if upstream_quiet(by, now):
            bajo, river = "", "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI."
    else:
        # Un solo criterio para contar estaciones sin dato (D76, auditoría C): las de los ríos Piura y Chira, con o sin
        # umbral, que no están al día (staleStations en comun.js).
        n = sum(1 for s in stations if not is_live(s, now))
        river = stale_rivers_text(stations, now) or (
            f"Ríos Piura y Chira: las estaciones con umbral y dato al día están normales, por debajo del amarillo de SENAMHI; "
            f"{'1 no tiene' if n == 1 else f'{n} no tienen'} dato reciente.")
    if rise and _rank(city, now) == 0:
        river = " ".join(x for x in (f"Río Piura en la ciudad: sube en {city.name}, {rise}.", river) if x)
    return bajo, river


def stale_rivers_text(stations: list[StationState], now: datetime) -> str:
    """D80 (staleRiversText en comun.js): con estaciones sin dato al día y ninguna en color, lo que dijo el último dato,
    en pasado y con su hora: «Ríos Piura y Chira: normales en su último dato y sin subir. 10 de 12 estaciones no tienen
    dato después de las 07:00.» Solo si el último dato de cada estación con umbral era normal y hay dato de la ciudad y
    de Amotape; si no, vacío. «Y sin subir», solo con la tendencia de todas conocida y ninguna que subiera (ni «subió y
    ahora baja»). Una del cauce principal sin dato al día que subía, con su nombre («…, pero Puente Eguiguren subía»),
    salvo las de aguas arriba (bajo_summary)."""
    rated = [s for s in stations if not s.thresholds.is_empty() and s.value is not None]
    if not rated or any(s.status != "normal" for s in rated):
        return ""
    if any(not any(s.code == code for s in rated) for code in (CITY, AMOTAPE)):
        return ""
    stale = [s for s in stations if not is_live(s, now)]
    trend = lambda s: s.trend.label if is_live(s, now) else last_trend(s)  # noqa: E731
    climbing = [s.name for s in stale if s.key and s.value is not None and s.code not in UPSTREAM and trend(s) in derive.TREND_UP_NOW]
    calm = all(trend(s) and trend(s) not in derive.TREND_RISES for s in stations if s.value is not None)
    how = f", pero {_list_join(climbing)} {'subía' if len(climbing) == 1 else 'subían'}" if climbing else " y sin subir" if calm else ""
    times = [s.time_local for s in stale if s.value is not None and s.time_local is not None]
    who = (
        "Ninguna estación tiene" if len(stale) == len(stations)
        else f"{stale[0].name} no tiene" if len(stale) == 1
        else f"{len(stale)} de {len(stations)} estaciones no tienen"
    )
    after = "dato en 72 horas"
    if times:
        at = _at_time(max(times), now)
        after = "dato después " + ("de las" + at[len("a las"):] if at.startswith("a las") else "del " + at[len("el "):])
    return f"Ríos Piura y Chira: normales en su último dato{how}. {who} {after}."


def city_rise(city: StationState | None, now: datetime) -> str:
    """La subida del río en la ciudad para el titular (D76, auditoría A4; cityRise en comun.js): con dato al día y la
    tendencia que sube ahora, «de 350 m³/s a las 08:00 a 420 m³/s a las 14:00», con el valor de hace 6 h (o de hace 3 h,
    si falta, o si bajó y ahora sube) y el último. Vacío si no sube."""
    if city is None or not is_live(city, now) or city.trend.label not in derive.TREND_UP_NOW:
        return ""
    t = city.trend
    delta, hours = (t.delta_6h, 6) if t.label == "subiendo" and t.delta_6h is not None else (t.delta_3h, 3)
    if delta is None:
        return ""
    before = city.time_local - timedelta(hours=hours)
    return (f"de {fmt.value(city.value - delta, city.unit)} {_at_time(before, now)} "
            f"a {fmt.value(city.value, city.unit)} {_at_time(city.time_local, now)}")


# ---------- Lluvia ----------

def _senamhi_date(text: str) -> date | None:
    """«lunes, 14 de diciembre de 2026 a las 23:59 horas» → 2026-12-14 (fechas en texto de SENAMHI). None si el
    texto no trae día, mes y año."""
    match = re.search(r"(\d{1,2}) de ([a-záéíóú]+) de (\d{4})", (text or "").lower())
    month = match.group(2)[:3].replace("sep", "set") if match else ""
    if month not in fmt.MONTHS:
        return None
    try:
        return date(int(match.group(3)), fmt.MONTHS.index(month) + 1, int(match.group(1)))
    except ValueError:
        return None


def _senamhi_time(text: str, default: time) -> datetime | None:
    """«viernes, 18 de diciembre de 2026 a las 00:00 horas» → esa hora de Lima; sin hora, la de default (senamhiMs en
    comun.js). None si el texto no trae la fecha."""
    day = _senamhi_date(text)
    if day is None:
        return None
    match = re.search(r"a las (\d{1,2}):(\d{2})", text or "")
    return datetime.combine(day, time(int(match.group(1)), int(match.group(2))) if match else default, tzinfo=LIMA)


def warning_phase(w: WeatherWarning, now: datetime) -> str:
    """D76 (auditoría A3): «vigente», «proximo» o «vencido» con el inicio y el fin del aviso contra la hora now, no con
    el campo status de la consulta (warningPhase en comun.js). El fin incluye su último minuto; sin fechas legibles,
    el campo status."""
    start = _senamhi_time(w.start, time(0, 0))
    end = _senamhi_time(w.end, time(23, 59))
    if end is not None and now >= end + timedelta(minutes=1):
        return "vencido"
    if start is not None and now < start:
        return "proximo"
    if start is not None or end is not None:
        return "vigente"
    return "proximo" if w.status == "Próximo" else "vigente"


def rain_warnings_today(latest: Latest, now: datetime) -> list[WeatherWarning]:
    """Avisos de lluvias que cubren hoy (Lima: inicio ≤ hoy ≤ fin), sin los que reemplaza una actualización
    (rainWarningsToday en comun.js)."""
    today = now.astimezone(LIMA).date()
    rain = [
        w for w in latest.weather_warnings
        if is_rain_warning(w.title)
        and not ((d := _senamhi_date(w.start)) and d > today)
        and not ((d := _senamhi_date(w.end)) and d < today)
    ]
    replaced = {n for w in rain for n in updated_numbers(w.title)}
    return [w for w in rain if w.number not in replaced]


def _rain_today(latest: Latest, now: datetime):
    """El día de hoy de rain_warning_areas, o None (también con un latest.json anterior a D61)."""
    today = now.astimezone(LIMA).date().isoformat()
    return next((d for d in latest.rain_warning_areas or [] if d.date == today), None)


def rain_today_unknown(latest: Latest, now: datetime) -> list[int]:
    """Avisos de lluvias de hoy de los que no se sabe qué distritos incluyen (rainTodayUnknown en comun.js)."""
    day = _rain_today(latest, now)
    known = {w.number for w in day.warnings} if day else set()
    unknown = set(day.pending) if day else set()
    for w in rain_warnings_today(latest, now):
        if w.number is not None and w.number not in known:
            unknown.add(w.number)
    return sorted(unknown)


def day_piura_level(day, number: int) -> int | None:
    """Nivel más alto que un aviso da a los distritos de Piura en un día de rain_warning_areas (dayPiuraLevel en
    comun.js): su piura_level o, sin él, el del día si ese día va solo. 0: ninguno. None: no se sabe."""
    if day is None or number in day.pending:
        return None
    entry = next((x for x in day.warnings if x.number == number), None)
    if entry is None:
        return None
    if entry.piura_level is not None:
        return entry.piura_level
    return max((x.level for x in day.districts.values()), default=0) if len(day.warnings) == 1 else None


def piura_rain(latest: Latest, now: datetime, ubigeos: Iterable[str] | None = None) -> dict | None:
    """D80 (piuraRain en comun.js): el aviso de lluvias de hoy por distrito, en Piura o en esos distritos: counts
    [(nivel, distritos)] de mayor a menor, total, by_level {nivel: [ubigeo]}, shares {ubigeo: parte}, until (el fin más
    tardío de los avisos de hoy que marcan Piura o de los que no se sabe), unknown y unknown_until (el fin más tardío de
    esos). None si hoy no hay distritos con nivel ni avisos sin mapa. El nivel del aviso es el más alto del país; el de
    cada distrito, el de rain_warning_areas (D61)."""
    day = _rain_today(latest, now)
    keep = set(ubigeos) if ubigeos is not None else None
    by_level: dict[int, list[str]] = {}
    shares: dict[str, float] = {}
    for ubigeo, d in sorted((day.districts if day else {}).items()):
        if d.level >= 2 and (keep is None or ubigeo in keep):
            by_level.setdefault(d.level, []).append(ubigeo)
            shares[ubigeo] = d.share
    counts = [(level, len(by_level[level])) for level in (4, 3, 2) if level in by_level]
    unknown = rain_today_unknown(latest, now)
    if not counts and not unknown:
        return None
    todays = [w for w in rain_warnings_today(latest, now) if day_piura_level(day, w.number) != 0]

    def last(ws: list[WeatherWarning]) -> str | None:
        ends = sorted(d for w in ws if (d := _senamhi_date(w.end)))
        return ends[-1].isoformat() if ends else None

    return {
        "counts": counts, "total": sum(n for _, n in counts), "by_level": by_level, "shares": shares,
        "until": last(todays), "unknown": unknown, "unknown_until": last([w for w in todays if w.number in unknown]),
    }


def rain_level_text(level: int) -> str:
    """«nivel 4 (extremo)» (rainLevelText en comun.js)."""
    return f"nivel {level} ({RAIN_LEVEL[level]})" if level in RAIN_LEVEL else f"nivel {level}"


def piura_rain_sentence(latest: Latest, now: datetime, tail: bool = True) -> str:
    """La oración del aviso de lluvias del veredicto (piuraRainSentence en comun.js, con paridad): «Aviso de lluvias de
    SENAMHI para hoy: nivel 2 (moderado) en 50 de los 65 distritos de Piura; rige hasta el 23 dic. La lluvia puede
    inundar calles aunque el río esté normal.» Vacío si hoy no rige ninguno. Sin tail, sin la última oración (imagen)."""
    r = piura_rain(latest, now)
    if r is None:
        return ""
    until = f"; rige hasta el {fmt.short_date(r['until'])}" if r["until"] else ""
    end = " La lluvia puede inundar calles aunque el río esté normal." if tail else ""
    if not r["counts"]:
        upto = f" hasta el {fmt.short_date(r['unknown_until'])}" if r["unknown_until"] else ""
        return f"Rige un aviso de lluvias de SENAMHI{upto}, pero aún falta su mapa por distrito.{end}"
    total = r["total"]
    where = f"{f'los {total}' if total == PIURA_DISTRICTS else f'{total} de los {PIURA_DISTRICTS}'} distritos de Piura"
    if len(r["counts"]) == 1:
        what = f": {rain_level_text(r['counts'][0][0])} en {where}"
    else:
        what = f" en {where}: {_list_join([f'{rain_level_text(l)} en {n}' for l, n in r['counts']])}"
    missing = " Falta un mapa por distrito: el nivel puede ser mayor." if r["unknown"] else ""
    return f"Aviso de lluvias de SENAMHI para hoy{what}{until}.{missing}{end}"


def bajo_levels(r: dict) -> list[str]:
    """«nivel 2 (moderado) en Catacaos y La Arena», uno por nivel, después de «en el Bajo Piura:»; con más de cuatro
    distritos, cuántos («en 6 de sus 11 distritos»); un distrito en que el nivel cubre menos de la mitad lo dice
    («Sechura (una parte pequeña)»). Fue bajoLevels de comun.js, con short, hasta D94 (página Bajo Piura)."""
    order = list(BAJO_DISTRICTS)
    n = len(order)

    def part(u: str) -> str:
        share = r["shares"].get(u, 1.0)
        return " (una parte pequeña)" if share < 0.2 else " (menos de la mitad)" if share < 0.45 else ""

    out = []
    for level, k in r["counts"]:
        names = [f"{BAJO_DISTRICTS[u]}{part(u)}" for u in sorted(r["by_level"][level], key=order.index)]
        where = f"sus {n} distritos" if k == n else f"{k} de sus {n} distritos" if k > 4 else _list_join(names)
        out.append(f"{rain_level_text(level)} en {where}")
    return out


def warning_piura_level(w: WeatherWarning, latest: Latest, now: datetime) -> int | None:
    """Nivel más alto que da un aviso de lluvias a algún distrito de Piura, de hoy en adelante (warningPiuraLevel en
    comun.js; day_piura_level de cada día). 0: ningún distrito, y solo si se conocen todos los días que le quedan al
    aviso. None: no se sabe."""
    today = now.astimezone(LIMA).date()
    known = []
    for d in latest.rain_warning_areas or []:
        if d.date < today.isoformat() or not (any(x.number == w.number for x in d.warnings) or w.number in d.pending):
            continue
        level = day_piura_level(d, w.number)
        if level is not None:
            known.append(level)
    if not known:
        return None
    if max(known) > 0:
        return max(known)
    start, end = _senamhi_date(w.start), _senamhi_date(w.end)
    first = max(today, start) if start else today
    return 0 if end and len(known) >= (end - first).days + 1 else None


def bajo_rain_line(latest: Latest, now: datetime) -> str:
    """Línea del aviso de lluvias de hoy en el Bajo Piura, para el bloque de lluvia del boletín (D80): el veredicto ya
    dice el nivel en todo Piura."""
    everywhere = piura_rain(latest, now)
    if everywhere is None:
        return ""
    r = piura_rain(latest, now, BAJO_DISTRICTS)
    if r and r["counts"]:
        # Con otro aviso sin mapa por distrito, el nivel puede ser mayor.
        doubt = "; falta un mapa por distrito: el nivel puede ser mayor" if r["unknown"] else ""
        return f"Aviso de lluvias de hoy en el Bajo Piura: {_list_join(bajo_levels(r))}{doubt}"
    if everywhere["unknown"]:
        return "Aún falta el mapa por distrito del aviso de lluvias de hoy: no se sabe si incluye el Bajo Piura"
    return "El aviso de lluvias de hoy no incluye los distritos del Bajo Piura"


def next_rain_lines(latest: Latest, now: datetime) -> list[str]:
    """Avisos de lluvias próximos, uno por línea, con su nivel en Piura: «Próximo aviso de lluvias de SENAMHI, del 24
    al 26 dic: nivel 3 (fuerte) en Piura»."""
    lines = []
    replaced = {n for w in latest.weather_warnings if is_rain_warning(w.title) for n in updated_numbers(w.title)}
    upcoming = [w for w in latest.weather_warnings
                if is_rain_warning(w.title) and warning_phase(w, now) == "proximo" and w.number not in replaced]
    for w in sorted(upcoming, key=lambda w: _senamhi_date(w.start) or date.max):
        level = warning_piura_level(w, latest, now)
        # D82: el nivel del país también con su número, «nivel 3 (fuerte)», como el de Piura.
        country = rain_level_text(w.level_code) if w.level_code else f"nivel {fmt.warning_level(w.level)}"
        what = (f"aún sin mapa por distrito; en el país, {country}" if level is None
                else f"{rain_level_text(level)} en Piura" if level >= 2 else "no marca distritos de Piura")
        lines.append(f"Próximo aviso de lluvias de SENAMHI, {_warning_span(w, now)}: {what}")
    return lines


def _warning_span(w: WeatherWarning, now: datetime) -> str:
    """«hasta el 14 dic» si rige; «del 15 al 17 dic» o «del 30 nov al 2 dic» si es próximo."""
    end = fmt.short_from_text(w.end)
    if warning_phase(w, now) != "proximo":
        return f"hasta el {end}"
    start = fmt.short_from_text(w.start)
    if start.split()[-1] == end.split()[-1] and start != end:
        start = start.split()[0]
    return f"del {start} al {end}"


def rain_intensity(mm: float) -> str:
    return next(name for top, name in RAIN_INTENSITY if mm <= top)


def _last_hour_line(latest: Latest, now: datetime) -> str:
    """Lluvia de la última hora en las estaciones de la sierra (rain_now), con la regla de 3 horas del sitio. Solo si
    alguna midió 1 mm o más."""
    fresh = [r for r in latest.rain_now if r.zone == "sierra" and r.last_hour_mm is not None and r.time_local is not None
             and now - r.time_local <= STALE_AFTER]
    top = max(fresh, key=lambda r: r.last_hour_mm, default=None)
    if top is None or top.last_hour_mm < 1:
        return ""
    mm = f"{fmt.num(top.last_hour_mm, 1)}{fmt.NBSP}mm"
    # D82: solo los mm («fuerte» chocaba con el nivel 3 de los avisos); la escala está en el glosario del sitio.
    return f"Última hora ({fmt.hour(top.time_local)}): llovió en la sierra; la mayor, {mm} en {top.name}"


def city_rain_line(latest: Latest, now: datetime) -> str:
    """D83: la lluvia medida en la ciudad de Piura y el Bajo Piura (rain_now con zone «ciudad»; cityRainText en comun.js):
    la última hora, si alguna midió 1 mm o más, y lo acumulado en 24 horas, si alguna pasó de 1 mm. «Lluvia en la
    ciudad, última hora (22:00): 43,8 mm en Piura (Castilla); en 24 horas, 124,8 mm en Piura (Castilla) y 86,5 mm en
    San Miguel (Catacaos)». Vacío sin lluvia o sin esas estaciones."""
    rows = [r for r in latest.rain_now if r.zone == "ciudad"]
    mm = lambda v: f"{fmt.num(v, 1)}{fmt.NBSP}mm"  # noqa: E731
    where = lambda r: f"{r.name} ({r.place})" if r.place and r.place != r.name else r.name  # noqa: E731
    fresh = [r for r in rows if r.last_hour_mm is not None and r.time_local is not None and now - r.time_local <= STALE_AFTER]
    wet = sorted((r for r in fresh if r.last_hour_mm >= 1), key=lambda r: -r.last_hour_mm)
    day = sorted((r for r in rows if r.sum_24h_mm is not None and r.sum_24h_mm >= 1), key=lambda r: -r.sum_24h_mm)
    if not wet and not day:
        return ""
    parts = []
    if wet:
        hours = sorted({fmt.hour(r.time_local) for r in wet})
        parts.append(f"última hora ({' y '.join(hours)}): {_list_join([f'{mm(r.last_hour_mm)} en {where(r)}' for r in wet])}")
    if day:
        missing = lambda r: f" (faltan {24 - r.hours_24h} {'hora' if 24 - r.hours_24h == 1 else 'horas'})" if r.hours_24h < 24 else ""  # noqa: E731
        parts.append(f"en 24 horas, {_list_join([f'{mm(r.sum_24h_mm)} en {where(r)}{missing(r)}' for r in day])}")
    return "Lluvia en la ciudad, " + "; ".join(parts)


def _rain_day_line(latest: Latest, now: datetime) -> str:
    """La mayor lluvia del día de la lista de SENAMHI, con su calificación (Nota Técnica 001-2014, D54), que dice si
    fue mucho para esa estación. Solo con 1 mm o más."""
    rd = latest.rain_day
    if rd is None or not rd.stations:
        return ""
    top = max(rd.stations, key=lambda r: r.value_mm)
    if top.value_mm < 1:
        return ""
    name, district = _station_label(top.name), _station_label(top.district)
    place = name if name == district or not district else f"{name} ({district})"
    yesterday = (now.astimezone(LIMA).date() - timedelta(days=1)).isoformat()
    when = f"Ayer ({fmt.short_date(rd.date)})" if rd.date == yesterday else f"El {fmt.short_date(rd.date)}"
    rated = f"un {_lower(top.extreme)} para esa estación, según SENAMHI" if top.extreme else "la mayor del día"
    return f"{when}, {fmt.num(top.value_mm, 1)}{fmt.NBSP}mm en {place}: {rated}"


def _ravine_districts(zones: list[RavineZone]) -> str:
    """Hasta RAVINE_NAMED distritos por nombre, del que tiene más zonas al que tiene menos; si son más, cuántos."""
    count: dict[str, int] = {}
    for z in zones:
        count[z.district] = count.get(z.district, 0) + 1
    if len(count) > RAVINE_NAMED:
        return f"en {len(count)} distritos"
    return f"({_list_join(sorted(count, key=lambda d: (-count[d], d)))})"


def ravine_span(day: str) -> tuple[datetime, datetime]:
    """El aviso de quebradas rige 24 horas desde las 13:00 del día de su fecha (página del aviso de SENAMHI, aviso
    349-2026; INDECI/COEN, boletín 074-2023). RAVINE_START en site/js/comun.js."""
    start = datetime.combine(date.fromisoformat(day), RAVINE_START, LIMA)
    return start, start + timedelta(hours=24)


def _ravine_at(t: datetime, now: datetime) -> str:
    """«hoy a las 13:00» o «el 16 dic a las 13:00» (ravineAt en comun.js)."""
    local = t.astimezone(LIMA)
    return f"hoy a las {fmt.hour(local)}" if local.date() == now.astimezone(LIMA).date() else f"el {_day(local)} a las {fmt.hour(local)}"


def ravine_line(latest: Latest, now: datetime) -> str:
    """Aviso de activación de quebradas de SENAMHI (D59), solo con zonas de nivel 3 o 4 y mientras no venza:
    «Quebradas (aviso de SENAMHI hasta el 14 dic a las 13:00): 10 zonas de nivel 4 (Marcavelica, La Brea y Pariñas) y 49
    de nivel 3 en 14 distritos». Nombra la ciudad y el Bajo Piura solo si hay zonas allí: el aviso casi nunca las marca
    en terreno plano y «ninguna» se leería como que allí no hay peligro."""
    rw = latest.ravine_warnings
    # D89: una respuesta que no se pudo leer no es «sin aviso»: se dice (con el aviso anterior, si sigue vigente).
    unread = latest.ravine_warnings_unread
    unread_line = ("Quebradas: no se pudo leer el aviso de SENAMHI de la última consulta (no quiere decir que no haya "
                   "aviso); véalo en senamhi.gob.pe") if unread else ""
    if rw is None or not rw.date:
        return unread_line
    start, end = ravine_span(rw.date)
    if now >= end:
        return unread_line
    parts = []
    for level in (4, 3):
        zones = [z for z in rw.zones if z.level == level]
        if zones:
            # «10 zonas de nivel 4 (…)» y, después, «49 de nivel 3 …», sin repetir «zonas».
            noun = ("zona" if len(zones) == 1 else "zonas") if not parts else ""
            parts.append(" ".join(x for x in (str(len(zones)), noun, f"de nivel {level}", _ravine_districts(zones)) if x))
    if not parts:
        return unread_line
    when = f"desde {_ravine_at(start, now)} hasta {_ravine_at(end, now)}" if now < start else f"hasta {_ravine_at(end, now)}"
    near = sorted({z.district for z in rw.zones if z.city_or_lower})
    near_text = f"; en la ciudad y el Bajo Piura: {_list_join(near)}" if near else ""
    held = " (sin confirmar en la última consulta)" if latest.ravine_warnings_unconfirmed else ""
    if unread:
        held = " (el aviso de la última consulta no se pudo leer)"
    return f"Quebradas (aviso de SENAMHI {when}): {' y '.join(parts)}{near_text}{held}"


def _rain_lines(latest: Latest, now: datetime) -> list[str]:
    lines = [line for line in (bajo_rain_line(latest, now), *next_rain_lines(latest, now)) if line]
    if lines:
        held = held_line(latest, "lluvia ni del tiempo")
        if held:
            lines.append(_capital(held))
    # D83: la lluvia medida en la ciudad, antes que la de la sierra.
    extra = (ravine_line(latest, now), city_rain_line(latest, now), _last_hour_line(latest, now), _rain_day_line(latest, now))
    return lines + [line for line in extra if line]


# ---------- Veredicto ----------

def verdict(latest: Latest, now: datetime | None = None) -> str:
    """Segunda línea del boletín: el titular de la portada sin la hora y, si hoy rige un aviso de lluvias, su nivel en
    los distritos de Piura y que la lluvia puede inundar calles aunque el río esté normal (D80; antes, solo con un aviso
    de nivel fuerte o más en el país, con ese nivel)."""
    now = now or latest.generated_at_utc
    return " ".join(part for part in (*headline(latest, now), piura_rain_sentence(latest, now)) if part)


# ---------- Qué recomiendan ahora (D81) ----------

def actions_for(stations: list[StationState], rain: tuple[int, str] | None, now: datetime) -> list[tuple[str, list[str]]]:
    """D81 (actionsFor en comun.js, con paridad): con una estación en naranja o rojo, al día o con el color de su último
    dato aún vigente (is_old_alert, D49: dicho en pasado), «Con el río crecido»; con un aviso de lluvias de hoy de nivel 3
    o 4 (rain: el nivel y dónde), lo de SENAMHI para ese nivel y «Ante lluvias intensas». [(motivo, ids de
    actions.yml)], primero el río."""
    out: list[tuple[str, list[str]]] = []
    colored = [s for s in stations if LEVEL_RANK.get(s.status or "", 0) >= 2 and (is_live(s, now) or is_old_alert(s, now))]
    top = worst_station(colored, now)
    if top:
        why = (f"El río {top.river} está en {top.status} en {top.name}." if is_live(top, now)
               else f"El río {top.river} estaba en {top.status} en {top.name} {_at_time(top.time_local, now)}; no hay dato después.")
        out.append((why, ["rio-crecido"]))
    if rain and rain[0] >= 3:
        out.append((f"Aviso de lluvias de SENAMHI de {rain_level_text(rain[0])} {rain[1]}.", [f"lluvias-{rain[0]}", "lluvias"]))
    return out


def actions_now(latest: Latest, now: datetime) -> list[tuple[str, list[str]]]:
    """Las estaciones principales de los ríos Piura y Chira y el nivel más alto del aviso de lluvias de hoy en Piura
    (actionsNow en comun.js)."""
    r = piura_rain(latest, now)
    top = r["counts"][0] if r and r["counts"] else None
    rain = None
    if top:
        level, n = top
        rain = (level, f"en {f'los {n}' if n == PIURA_DISTRICTS else f'{n} de los {PIURA_DISTRICTS}'} distritos de Piura")
    return actions_for([s for s in latest.stations if s.key and s.river_id in ("piura", "chira")], rain, now)


def action_lines(latest: Latest, now: datetime) -> list[str]:
    """Las líneas del boletín: por cada motivo, la primera cita con su título y quien la da: «🛟 Con el río crecido,
    INDECI: «Nunca se debe intentar cruzar ríos…»». El río y el aviso ya están arriba en el boletín: aquí no se repiten
    (el mensaje va en un enlace de WhatsApp y no debe crecer mucho). Sin las recomendaciones con id (datos de antes de
    D81), ninguna."""
    by = {a.id: a for a in latest.actions if a.id}
    lines = []
    for _, ids in actions_now(latest, now):
        a = by.get(ids[0])
        if a:
            lines.append(f"🛟 {a.title}, {a.source.split(',')[0].split(' ')[0]}: «{a.quote}»")
    return lines


# ---------- Bloques de río ----------

def _header(city: StationState | None, now: datetime) -> str:
    """«*🌊 Observatorio Río Piura* · dom 13 dic · dato de las 11:00»: la hora es la del último dato de la ciudad."""
    local = now.astimezone(LIMA)
    today = f"{WEEKDAYS[local.weekday()]} {local.day} {fmt.MONTHS[local.month - 1]}"
    if city is None or city.value is None or city.time_local is None:
        data = "sin dato de la ciudad en 72 horas"
    elif not is_live(city, now):
        data = f"último dato de la ciudad: {fmt.day_hour(city.time_local)}"
    elif _day(city.time_local) == _day(now):
        data = f"dato de las {fmt.hour(city.time_local)}"
    else:
        data = f"dato del {fmt.day_hour(city.time_local)}"
    return f"*🌊 Observatorio Río Piura* · {today} · {data}"


def _change(s: StationState) -> str:
    """«Subió 27 m³/s en las últimas 6 horas», «Bajó …» o, si el cambio no llega al piso de la tendencia (D09),
    «Casi igual que hace 6 horas». Con el cambio de 3 horas si falta el de 6, como la tendencia. Vacío sin ella."""
    t = s.trend
    delta, hours = (t.delta_6h, 6) if t.delta_6h is not None else (t.delta_3h, 3)
    if t.label is None or delta is None:
        return ""
    if t.label == "estable":
        return f"Casi igual que hace {hours} horas"
    if t.label in ("subió y ahora baja", "bajó y ahora sube"):
        # D76: el cambio de 3 h contradice al de 6 h; se dan los dos.
        first, then = ("Subió", "bajó") if t.label == "subió y ahora baja" else ("Bajó", "subió")
        return f"{first} {fmt.value(abs(delta), s.unit)} en las últimas 6 horas y {then} {fmt.value(abs(t.delta_3h), s.unit)} en las últimas 3"
    return f"{'Subió' if t.label == 'subiendo' else 'Bajó'} {fmt.value(abs(delta), s.unit)} en las últimas {hours} horas"


def _next_threshold(s: StationState) -> str:
    th = s.thresholds
    if s.status == "rojo" and th.red is not None:
        return f"Está sobre el umbral rojo, {fmt.value(th.red, s.unit)}"
    if s.next_threshold:
        return f"El {fmt.THRESHOLD_LABEL[s.next_threshold]} empieza en {fmt.value(getattr(th, s.next_threshold), s.unit)}"
    return ""


def _title(label: str, s: StationState, now: datetime) -> str:
    """«🟢 *Río Chira en Amotape (Puente Simón Rodríguez): NORMAL, casi en amarillo*». «casi en» con dato al día a
    90 % o más del umbral siguiente; el color sigue siendo el de SENAMHI."""
    status = status_label(s, now)
    if is_old_alert(s, now):
        status += " (sin dato reciente)"
    elif is_live(s, now) and s.next_threshold and s.pct_next is not None and s.pct_next >= NEAR_PCT:
        status += f", casi en {fmt.THRESHOLD_LABEL[s.next_threshold]}"
    return f"{_dot(s, now)} *{label}: {status}*"


def _reading(s: StationState, now: datetime, header_time: datetime | None) -> str:
    """Primera viñeta: valor, cambio en 6 horas y umbral siguiente; con dato viejo, el último dato (D49). La hora
    va solo si no es la del encabezado."""
    if not is_live(s, now):
        return _capital(last_reading(s, now))
    at = "" if s.time_local == header_time else f", a las {fmt.hour(s.time_local)}"
    return ". ".join(part for part in (f"{fmt.value(s.value, s.unit)}{at}", _change(s), _next_threshold(s)) if part)


def _own_warning(s: StationState, latest: Latest) -> tuple[str, bool]:
    """Viñeta del aviso de ríos de SENAMHI para la estación del bloque y si nombra un aviso de la lista (para la nota
    de lista sin confirmar). La nota de umbral sin aviso o con uno menor (D53) ya dice qué trajo cada consulta."""
    note = warning_note(s, latest)
    if note:
        return note, False
    w = warning_for(s, latest.hydro_warnings)
    if w:
        return f"SENAMHI tiene un aviso {w.level} para esta estación (N.° {w.number})", True
    return "", False


def _other_warnings(latest: Latest, river_id: str, block: StationState) -> str:
    """Avisos de ríos de SENAMHI para otras estaciones del mismo río, en una línea y en el orden del sitio."""
    seen, items = {_squash(block.name)}, []
    for w in sorted_hydro_warnings(latest):
        s = _warning_station(w, latest)
        if (s.river_id if s else _river_of(w).lower()) != river_id:
            continue
        name = s.name if s else _station_label(w.station)
        if _squash(name) in seen:
            continue
        seen.add(_squash(name))
        items.append(f"{name} ({w.level}, N.° {w.number})")
    if not items:
        return ""
    return f"Otras estaciones del río {river_id.capitalize()} con aviso de SENAMHI: {_list_join(items)}"


def _river_block(label: str, s: StationState, latest: Latest, now: datetime, header_time: datetime | None, middle: list[str]) -> list[str]:
    """Título, primera viñeta, notas de la estación, lo propio del río (middle) y, al final, los avisos de otras
    estaciones del mismo río y la nota de lista sin confirmar si el bloque nombra algún aviso."""
    own, named = _own_warning(s, latest)
    others = _other_warnings(latest, s.river_id, s)
    held = held_line(latest, "ríos") if named or others else ""
    lines = [_reading(s, now, header_time), flat_note(s, now), own, *middle, others, _capital(held)]
    return [_title(label, s, now)] + [f"• {line}" for line in lines if line]


def _trend_words(s: StationState) -> str:
    hours = 6 if s.trend.delta_6h is not None else 3
    return {
        "subiendo": f"con más agua que hace {hours} horas",
        "bajando": f"con menos agua que hace {hours} horas",
        "estable": f"casi igual que hace {hours} horas",
        "subió y ahora baja": "subió en 6 horas y ahora baja",
        "bajó y ahora sube": "bajó en 6 horas y ahora sube",
    }.get(s.trend.label, "sin dato de tendencia")


def _state_words(s: StationState, now: datetime) -> str:
    level = shown_status(s, now)
    return f"en {level}" if level else "sin umbral"


def _upstream_lines(by: dict[str, StationState], latest: Latest, now: datetime, header_time: datetime | None, said: str = "") -> list[str]:
    """Aguas arriba de la ciudad: valores con dato al día y cómo están; una estación sin dato reciente va en su
    propia viñeta con su último dato (D49), sin sumarse a los de ahora. Si alguna está sobre un umbral o sube,
    la hora de llegada a la ciudad con la base de la estimación, como en el veredicto."""
    up = [by[c] for c in UPSTREAM if c in by]
    live = [s for s in up if is_live(s, now)]
    entries = []  # (estaciones de la viñeta, texto)
    if live:
        same = len({s.time_local for s in live}) == 1
        at = lambda s: "" if s.time_local == header_time else f" a las {fmt.hour(s.time_local)}"  # noqa: E731
        items = ", y ".join(f"{where(s)}, {fmt.value(s.value, s.unit)}{'' if same else at(s)}" for s in live)
        tail = f",{at(live[0])}" if same and at(live[0]) else ""
        moods = {(_state_words(s, now), _trend_words(s)) for s in live}
        if len(live) == 1:
            text = f"Aguas arriba: {items}{tail}, {_state_words(live[0], now)} y {_trend_words(live[0])}"
        elif len(moods) == 1:
            state, trend = moods.pop()
            text = f"Aguas arriba: {items}{tail}. Los dos {state} y {trend}"
        else:
            text = f"Aguas arriba: {items}{tail}. " + ". ".join(f"{s.name} {_state_words(s, now)} y {_trend_words(s)}" for s in live)
        entries.append((live, text))
    for s in up:
        if not is_live(s, now):
            rising = ", subía" if not is_old_alert(s, now) and not old_expired(s, now) and last_trend(s) == "subiendo" else ""
            # D92: si SENAMHI la retiró, lo dice, como la nota de la portada (y el dato del PECHP, si lo hay).
            off = offline_parts(s, now)
            # Revisión de la integración: la parte que sigue empieza oración («El PECHP midió…», no «el PECHP…»).
            entries.append(([s], f"Aguas arriba, {where(s)}: {last_reading(s, now)}{rising}{'. ' + _capital(off) if off else ''}"))
    # La hora de llegada va al final de la última viñeta con una estación que la da, salvo que el veredicto de
    # arriba (said) ya la diga: no se repite la misma frase dos veces en el mensaje.
    coming = "" if "llegaría" in said else arrival_sentence(up, now)
    if coming:
        i = max(i for i, (group, _) in enumerate(entries) if any(arrival(s, now) for s in group))
        entries[i] = (entries[i][0], f"{entries[i][1]}. {coming.removesuffix('.')}")
    lines = [text for _, text in entries]
    # Notas de una estación en color: dato que casi no cambia (D53) y umbral sin aviso o con uno menor.
    for s in up:
        if shown_status(s, now) in COLORED:
            lines += [f"{s.name}: {_lower(note)}" for note in (flat_note(s, now), warning_note(s, latest)) if note]
    return lines


def _bajo_line(city: StationState, now: datetime) -> str:
    base = f"Bajo Piura: no tiene estación. La más cercana es {city.name}, en la ciudad, antes de Catacaos"
    if city.value is None or city.time_local is None:
        return f"{base}: sin dato en 72 horas"
    if is_live(city, now):
        return f"{base}: {fmt.value(city.value, city.unit)}"
    return f"{base}: {fmt.value(city.value, city.unit)} a las {fmt.hour(city.time_local)} del {_day(city.time_local)}, sin dato reciente"


def poechos_line(latest: Latest, now: datetime) -> str:
    """Descarga de Poechos al Chira del informe del PECHP, solo si su lectura de las 07:00 tiene menos de 24 horas."""
    row = _pechp_row(latest, "Poechos: descarga total al Chira")
    if row is None or row.at_07h is None:
        return ""
    read = datetime.fromisoformat(latest.pechp.date[:10]).replace(hour=7, tzinfo=LIMA)
    if now - read >= timedelta(hours=24):
        return ""
    return f"Poechos descargaba {fmt.value(row.at_07h, row.unit)} al Chira a las 07:00 del {fmt.short_date(latest.pechp.date)} (PECHP)"


def short_label(label: str) -> str:
    """«Policía Nacional» → «Policía»; «SAMU (urgencias médicas)» → «SAMU»."""
    return re.sub(r"\s*\(.*\)$", "", label).removesuffix(" Nacional")


def headlines(bulletin: str) -> list[str]:
    """Titulares de los ríos, sin color ni negritas: «Río Piura en la ciudad (Puente Eguiguren): NORMAL»."""
    marks = tuple(DOT.values()) + (NO_DOT,)
    return [ln[1:].strip(" *") for ln in bulletin.splitlines() if ln.startswith(marks)]


def render_bulletin(latest: Latest) -> str:
    now = latest.generated_at_utc
    by = {s.code: s for s in latest.stations}
    city = by.get(CITY)
    header_time = city.time_local if city else None
    # Las dos primeras líneas se entienden solas (vista previa de WhatsApp).
    blocks = [[_header(city, now), f"*{verdict(latest, now)}*"]]
    if city:
        middle = _upstream_lines(by, latest, now, header_time, verdict(latest, now)) + [_bajo_line(city, now)]
        blocks.append(_river_block(f"Río Piura en la ciudad ({city.name})", city, latest, now, header_time, middle))
    chira = by.get(AMOTAPE)
    if chira:
        blocks.append(_river_block(f"Río Chira en {chira.place} ({chira.name})", chira, latest, now, header_time, [poechos_line(latest, now)]))
    rain = _rain_lines(latest, now)
    if rain:
        blocks.append(["🌧️ *Lluvia*", *[f"• {line}" for line in rain]])
    # D81: con el río en naranja o rojo o un aviso de lluvias de nivel 3 o 4, lo que recomiendan SENAMHI o INDECI.
    todo = action_lines(latest, now)
    if todo:
        blocks.append(todo)

    # D80: el mensaje se reenvía solo, sin el sitio: dice que no es oficial.
    closing = "☎️ Este observatorio no es oficial: la alerta y la orden de evacuar las dan su municipalidad o el COER Piura."
    phones = [c for c in latest.contacts if c.number in PHONES]
    if phones:
        closing += " Emergencias: " + " · ".join(f"{c.number} {short_label(c.label)}" for c in phones)
    # El PECHP se nombra solo si el mensaje da su dato (la línea de Poechos, con un informe de menos de 24 horas).
    sources = "SENAMHI y PECHP" if poechos_line(latest, now) else "SENAMHI"
    estimates = "Tendencias y llegadas" if any(arrival(by[c], now) for c in UPSTREAM if c in by) else "Tendencias"
    url = latest.project.get("public_url") or latest.project.get("repo_url", "")
    # El pie va en tres párrafos separados por una línea en blanco, para que se lean aparte en WhatsApp.
    blocks += [
        [closing],
        [f"Datos de {sources}, provisionales. {estimates}: estimación del observatorio."],
        [f"Si lo recibe horas después, vea el dato actual: {url}"],
    ]
    return "\n\n".join("\n".join(block) for block in blocks) + "\n"
