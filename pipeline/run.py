"""Orquestador: consulta las fuentes, archiva las lecturas y escribe data/.

En cada corrida:
1. Consulta la API de SENAMHI (estado de las estaciones, serie de cada estación, lluvia de la
   última hora, lluvia de ayer y avisos meteorológicos), el WFS de SENAMHI (avisos hidrológicos,
   reservorios, aviso de activación de quebradas y, una sola vez por mapa, los mapas de los avisos de
   lluvias) y el informe diario del PECHP. Una consulta por estación.
2. Archiva las lecturas en data/history/AAAA-MM/{código}.csv y el CSV del PECHP en data/pechp/.
3. Con lo archivado calcula estado, tendencia, picos y tiempos de llegada, y escribe
   data/latest.json, data/season.json, data/status.json, data/runs.json (registro de corridas),
   data/rain_days.json (lluvia diaria de los últimos días), data/boletin.txt y data/boletin.png.
Si una fuente falla o trae datos raros, queda anotada en status.json y se usa su último dato guardado.

Uso:  python pipeline/run.py [--daily] [--offline] [--force]

--daily    fuerza el modo diario: las estaciones en calma sin contexto del día piden la serie diaria
           (type=DAILY) en vez de la horaria. Sin esta opción lo hacen en la primera corrida del día en
           que su caché no es de hoy, si su serie horaria se consultó hace menos de 2 h (DAILY_FRESH).
--offline  no consulta fuentes: recalcula todo desde el archivo y la caché a la hora de la última
           corrida, que no cambia.
--force    consulta aunque la última consulta que respondió sea de hace menos de 30 min
           (sin esta opción, la corrida termina sin consultar ni escribir nada).
"""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in (None, ""):
    _root = Path(__file__).resolve().parent.parent
    sys.path = [p for p in sys.path if Path(p or ".").resolve() != _root / "pipeline"]
    sys.path.insert(0, str(_root))

import argparse
import json
import logging
import re
import unicodedata
from datetime import UTC, datetime, timedelta

import yaml

from pipeline import files, fmt, runs
from pipeline.bulletin.image import render_png
from pipeline.bulletin.story import render_story
from pipeline.bulletin.text import _senamhi_date, is_rain_warning, ravine_span, render_bulletin
from pipeline.client import Client, FetchError, public_text
from pipeline.models import (
    UNITS,
    DailyContext,
    HydroWarning,
    Latest,
    PechpReport,
    PechpRow,
    RainDay,
    RainDayStation,
    RainMapArea,
    RainNow,
    RainWarningDay,
    RavineWarnings,
    Reading,
    Reservoir,
    RiverSummary,
    SourceStatus,
    StationConfig,
    StationState,
    Thresholds,
    Trend,
    WarningMap,
    WeatherWarning,
)
from pipeline.settings import (
    AVISOS_DIR,
    BULLETIN_PNG,
    BULLETIN_TXT,
    CACHE_DIR,
    LATEST_PATH,
    LIMA,
    MIN_FETCH_INTERVAL,
    PECHP_DIR,
    PUBLIC_URL,
    REPO_URL,
    SEASON_PATH,
    SENAMHI_OBSERVATORY_URL,
    SERIES_HOURS,
    STALE_AFTER,
    RAVINE_PLACES_PATH,
    STATUS_PATH,
    STORY_PNG,
    load_config,
    load_yaml_list,
)
from pipeline.sources import pechp, reportes, senamhi_api, senamhi_wfs
from pipeline.transform import derive, history, rain_districts, rain_hourly, ravine_places, ravines
from pipeline.transform.normalize import ResponseMismatch, check_hydrogram, readings_from_hydrogram, thresholds_from_api

log = logging.getLogger("pipeline")

# El contexto diario (type=DAILY) reemplaza la consulta horaria de una estación en calma una vez al día (D10).
# Antes regía solo entre 04:00 y 06:59, cuando el equipo que corre el pipeline suele estar dormido: la caché
# quedaba días atrasada. Ahora corre en la primera corrida del día en que la caché no es de hoy, pero solo si la
# serie horaria de la estación se consultó hace menos de esto: al despertar el equipo, primero va la horaria.
DAILY_FRESH = timedelta(hours=2)
WARNING_LEVEL = {1: "amarillo", 2: "naranja", 3: "rojo"}
# Una lista de avisos que vuelve vacía se conserva, sin confirmar, si se confirmó hace menos de esto.
HOLD_WARNINGS = timedelta(hours=6)
RAVINES_SOURCE = "senamhi_wfs_quebradas"
# Las capas de lo que cae dentro de las zonas (D75), una fuente cada una, y la comprobación de fechas y totales.
RAVINE_LAYER_SOURCE = "senamhi_wfs_quebradas_{}"
RAVINE_CHECK_SOURCE = "senamhi_quebradas_comprobacion"
RAIN_AREAS_SOURCE = "senamhi_wfs_avisos_lluvia"
# Series horarias sin ninguna lectura nueva y con el último dato más viejo que esto: la fuente no queda «OK».
NO_NEW_DATA = timedelta(hours=2)
# SENAMHI marca "Próximo" o "Emitido" un aviso publicado que todavía no empieza.
WARNING_STATUS = {"Vigente": "Vigente", "Próximo": "Próximo", "Emitido": "Próximo"}
# Hasta esta hora de Lima se vuelve a pedir la lluvia diaria de ayer en cada corrida (fetch_rain_day).
RAIN_DAY_RECHECK_UNTIL_HOUR = 12

FIXED_NOTES = [
    "Los umbrales y avisos son los oficiales de SENAMHI. La tendencia y los tiempos de "
    "llegada son estimaciones del observatorio, no pronóstico oficial.",
    "No hay estación hidrométrica aguas abajo de Puente Eguiguren: el Bajo Piura "
    "(Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura) no tiene medición propia.",
    "Datos en tiempo casi real, sujetos a revisión y validación por SENAMHI.",
]


def write_json(path: Path, data: object, compact: bool = False) -> None:
    layout = {"separators": (",", ":")} if compact else {"indent": 1}
    files.write_text(path, json.dumps(data, ensure_ascii=False, **layout) + "\n")


def read_json(path: Path) -> dict | list | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


# Fuentes que se consultan una vez al día (fetch_rain_day): en las demás corridas siguen en status.json y en
# latest.json con la hora de su última consulta, para que «Fuentes y actualización» no las pierda.
ONCE_A_DAY = ("senamhi_api_lluvia_diaria",)


class SourceTracker:
    """Registra éxito o fallo por fuente y conserva la hora del último éxito entre corridas."""

    def __init__(self, now: datetime) -> None:
        self.now = now
        prev = read_json(STATUS_PATH) or {}
        self.prev = {s["source"]: s for s in prev.get("sources", [])}
        self.items: dict[str, SourceStatus] = {}

    def record(
        self, source: str, ok: bool, error: str | None = None, detail: str | None = None, responded: bool = False
    ) -> None:
        """responded: la fuente contestó bien aunque se la marque como falla (series sin lecturas nuevas). Su
        hora queda como última respuesta correcta, para no volver a consultarla antes de MIN_FETCH_INTERVAL."""
        last_ok = self.now if ok or responded else self.prev.get(source, {}).get("last_success_utc")
        # D99: status.json se publica; la dirección del relevo no (public_text, también en el cliente).
        self.items[source] = SourceStatus(
            source=source,
            ok=ok,
            last_attempt_utc=self.now,
            last_success_utc=last_ok,
            error=public_text(error) if error else error,
            detail=public_text(detail) if detail else detail,
        )

    def all(self) -> list[SourceStatus]:
        """Las fuentes de esta corrida y, con su última consulta, las de una vez al día que no tocaba consultar."""
        kept = []
        for source in ONCE_A_DAY:
            if source in self.prev and source not in self.items:
                try:
                    kept.append(SourceStatus.model_validate(self.prev[source]))
                except ValueError:  # un status.json dañado no debe impedir la corrida
                    pass
        return list(self.items.values()) + kept


def record_failure(tracker: SourceTracker, source: str, exc: Exception) -> None:
    """Marca la fuente como fallida. Un error de datos (no de red) deja además su traza en el registro."""
    if isinstance(exc, FetchError):
        tracker.record(source, False, str(exc))
        return
    log.exception("Fuente %s: error inesperado", source)
    tracker.record(source, False, f"error inesperado: {type(exc).__name__}: {exc}")


def safely(tracker: SourceTracker, source: str, fallback, fn, *args):
    """Ejecuta una fuente; si sus datos traen algo inesperado, registra el fallo y devuelve el respaldo.

    Una fuente rara (un "S/D" donde va un número, un campo nulo) no debe impedir publicar las demás.
    """
    try:
        return fn(*args)
    except Exception as exc:  # datos externos sin contrato: cualquier error se trata como fuente caída
        record_failure(tracker, source, exc)
        return fallback


def cached(model, items: list) -> list:
    """Valida lo guardado en la corrida anterior y descarta lo que ya no cumple el esquema."""
    result = []
    for item in items or []:
        try:
            result.append(model.model_validate(item))
        except ValueError:
            continue
    return result


def daily_cache_path(code: str) -> Path:
    return CACHE_DIR / "daily" / f"{code}.json"


def load_daily(code: str) -> DailyContext | None:
    data = read_json(daily_cache_path(code))
    try:
        return DailyContext.model_validate(data) if data else None
    except ValueError:
        return None


def is_calm(prev: dict | None) -> bool:
    if prev is None:
        return False
    return prev.get("status") in (None, "normal") and (prev.get("trend") or {}).get("label") not in derive.TREND_RISES


def resolve_thresholds(st: StationConfig, prev: dict | None) -> tuple[Thresholds, str]:
    if prev and prev.get("thresholds_source") == "api":
        th = Thresholds.model_validate(prev["thresholds"])
        if not th.is_empty():
            return th, "api"
    if st.thresholds and not st.thresholds.is_empty():
        return st.thresholds, "config"
    return Thresholds(), "none"


def gone_since(
    code: str,
    monitoring: dict[str, dict],
    prev: dict | None,
    now: datetime,
    fetch_failed: bool | None = None,
    known: datetime | None = None,
) -> datetime | None:
    """D84. Desde cuándo SENAMHI no tiene la estación en su lista de estaciones hidrológicas (product=MONITORING). Pasó con
    Tambogrande el 23-dic-2026: entre las 07:21 y las 12:43 dejó la lista (de 144 a 143) y su serie responde «No existe
    una estación hidrológica con el código 47E0522C», también para fechas pasadas. Cuenta solo si además falló su serie
    en esta corrida (fetch_failed): una lista que llegue incompleta no marca estaciones que siguen respondiendo. Si la
    serie respondió, o la estación está en la lista, nada. Sin la lista o sin consultar la serie (fetch_failed None),
    queda lo de la corrida anterior; la primera corrida en que falta pone la hora de ahora.

    D92 (a pedido de Luis, 26-dic-2026): known es la fecha conocida de stations.yml (gone_since de la estación). Si la
    estación sigue fuera, manda sobre la guardada: la detección se estrenó el 25-dic a las 10:51 y guardó esa hora, no
    la del 23-dic. No marca nada por sí sola: si la estación vuelve a la lista o su serie responde, None igual."""
    old = None
    if prev and prev.get("gone_since"):
        try:
            old = datetime.fromisoformat(prev["gone_since"])
        except (TypeError, ValueError):
            old = None
    if fetch_failed is False:
        return None
    if not monitoring:
        gone = old
    elif code in monitoring:
        return None
    else:
        gone = (old or now) if fetch_failed else old
    return known if gone and known else gone


def build_state(
    st: StationConfig,
    thresholds: Thresholds,
    thresholds_source: str,
    now: datetime,
    monitoring_row: dict | None,
    daily: DailyContext | None,
    peaks_catalog: list[dict],
    transit_links: list[dict],
    fetched_at: datetime | None,
    from_cache: bool,
    gone: datetime | None = None,
) -> StationState:
    now_local = now.astimezone(LIMA)
    series = history.load_series(st.code, now_local - timedelta(hours=SERIES_HOURS), now_local)
    last = derive.last_valid(series)
    value = time_local = None
    age = None
    quality = "missing"
    if last:
        time_local, value = last
        age = int((now - time_local).total_seconds() // 60)
        quality = "stale" if now - time_local > STALE_AFTER else "ok"

    status = derive.status_for(value, thresholds)
    status_official = None
    if monitoring_row and time_local is not None and monitoring_row.get("lastDate"):
        if senamhi_api.parse_local(monitoring_row["lastDate"]) == time_local:
            status_official = senamhi_api.ALERT_LEVELS.get(str(monitoring_row.get("alertLevel")).upper())
    if status_official and status and status_official != status:
        log.warning("%s: estado calculado %s ≠ estado SENAMHI %s", st.code, status, status_official)

    season_start = derive.hydro_year_start(now_local)
    prev_start = season_start.replace(year=season_start.year - 1)
    season_peaks = [
        sp
        for sp in (
            derive.season_peak(history.load_series(st.code, season_start, now_local), f"{season_start.year}-{season_start.year + 1}"),
            derive.season_peak(history.load_series(st.code, prev_start, season_start - timedelta(hours=1)), f"{prev_start.year}-{season_start.year}"),
        )
        if sp
    ]

    nxt, pct = derive.next_threshold(value, thresholds)
    flat = derive.flat_stretch(series, st.variable)
    revised = derive.revisions(
        history.load_series(st.code, now_local - timedelta(hours=SERIES_HOURS), now_local, with_first=True), thresholds
    )
    return StationState(
        code=st.code,
        name=st.name,
        place=st.place,
        river=st.river,
        river_id=st.river_id,
        basin=st.basin,
        segment=st.segment,
        order=st.order,
        key=st.key,
        lat=st.lat,
        lon=st.lon,
        variable=st.variable,
        unit=UNITS[st.variable],
        note=st.note,
        thresholds=thresholds,
        thresholds_source=thresholds_source,
        value=value,
        time_local=time_local,
        time_utc=time_local.astimezone(UTC) if time_local else None,
        age_minutes=age,
        quality=quality,
        status=status or status_official,
        status_official=status_official,
        next_threshold=nxt,
        pct_next=pct,
        trend=derive.trend(series, st.variable) if quality == "ok" else Trend(),
        peak_72h=derive.peak(series),
        series_72h=[(t.strftime("%Y-%m-%dT%H:%M"), None if v is None else round(v, 2)) for t, v in series],
        daily=daily,
        season_peaks=season_peaks,
        historical_peaks=derive.historical_peaks(st.code, peaks_catalog),
        downstream=derive.downstream(st.code, transit_links, time_local if quality == "ok" else None),
        flat_hours=flat[0] if flat else None,
        flat_range=flat[1] if flat else None,
        revised_72h=revised,
        gone_since=gone,
        source=senamhi_api.SOURCE,
        source_url=SENAMHI_OBSERVATORY_URL,
        fetched_at_utc=fetched_at,
        from_cache=from_cache,
    )


def fetch_stations(
    client: Client | None,
    cfg,
    now: datetime,
    previous: dict,
    tracker: SourceTracker,
    daily_mode: bool,
    peaks_catalog: list[dict],
    transit_links: list[dict],
) -> list[StationState]:
    monitoring: dict[str, dict] = {}
    if client:
        try:
            monitoring = senamhi_api.monitoring_stations(client)
            tracker.record("senamhi_api_stations", True, detail=f"{len(monitoring)} estaciones")
        except Exception as exc:  # una lista rara no debe frenar las series de cada estación
            record_failure(tracker, "senamhi_api_stations", exc)

    today = now.astimezone(LIMA).strftime("%Y-%m-%d")
    states, failed, added, revised = [], [], 0, 0
    mismatched: dict[str, str] = {}
    for st in cfg.stations:
        prev = previous.get(st.code)
        thresholds, th_source = resolve_thresholds(st, prev)
        daily = load_daily(st.code)
        fetched_at = datetime.fromisoformat(prev["fetched_at_utc"]) if prev and prev.get("fetched_at_utc") else None
        from_cache = True
        if client:
            fresh = fetched_at is not None and now - fetched_at <= DAILY_FRESH
            use_daily = (daily_mode or fresh) and (daily is None or daily.date != today) and is_calm(prev)
            try:
                payload = senamhi_api.hydrogram(client, st.code, st.variable, now, "DAILY" if use_daily else "HOURLY")
                # D76 (auditoría B3): otra estación, variable o unidad no entra (ni sus umbrales ni sus lecturas).
                check_hydrogram(payload, st)
                api_th = thresholds_from_api(payload)
                if not api_th.is_empty():
                    thresholds, th_source = api_th, "api"
                if use_daily:
                    daily = derive.daily_context(payload, today, now)
                    if daily:
                        write_json(daily_cache_path(st.code), daily.model_dump(mode="json"))
                else:
                    a, r = history.upsert(readings_from_hydrogram(payload, st, thresholds, now))
                    added, revised = added + a, revised + r
                    fetched_at, from_cache = now, False
            except ResponseMismatch as exc:
                log.error("%s (%s): la respuesta no es de lo pedido: %s", st.name, st.code, exc)
                mismatched[st.code] = str(exc)
                failed.append(st.code)
            except Exception as exc:  # una estación con datos raros no debe frenar a las demás
                log.error("%s (%s): %s: %s", st.name, st.code, type(exc).__name__, exc)
                failed.append(st.code)
        states.append(
            build_state(
                st, thresholds, th_source, now, monitoring.get(st.code), daily,
                peaks_catalog, transit_links, fetched_at, from_cache,
                gone_since(st.code, monitoring, prev, now, (st.code in failed) if client else None, st.gone_since),
            )
        )
    if client:
        ok = len(failed) < len(cfg.stations)
        detail = f"{len(cfg.stations) - len(failed)}/{len(cfg.stations)} estaciones; {fmt.num(added)} lecturas nuevas, {fmt.num(revised)} revisadas"
        error = ", ".join(f"{code} (no es de lo pedido: {mismatched[code]})" if code in mismatched else code for code in failed) or None
        # SENAMHI puede responder sin publicar horas nuevas: si ninguna estación consultada por hora trae una y su
        # último dato tiene más de NO_NEW_DATA, la fuente no queda como correcta, aunque haya respondido. Las que
        # pidieron la serie diaria no cuentan.
        hourly = [s for s in states if not s.from_cache]
        newest = max((s.time_local for s in hourly if s.time_local), default=None)
        stalled = bool(hourly) and added == 0 and (newest is None or now - newest > NO_NEW_DATA)
        if stalled:
            last = f"el último dato es del {fmt.day_hour(newest)}" if newest else "no hay datos en 72 horas"
            error = f"respondió sin lecturas nuevas: {last}" + (f" (fallaron {error})" if error else "")
            detail = f"Sin lecturas nuevas: {last}. {detail}"
        # Una respuesta que no es de lo pedido deja la fuente marcada como falla (D76, B3), aunque SENAMHI respondió: su
        # hora cuenta como respuesta, como la de una serie sin lecturas nuevas.
        tracker.record("senamhi_api_hydrogram", ok and not stalled and not mismatched, error, detail, responded=stalled or bool(mismatched))
    return states


def previous_hold(previous: dict, key: str) -> tuple[bool, datetime | None]:
    """Marca de «sin confirmar» y hora de la última respuesta con avisos, según el latest.json anterior.

    Un latest.json de antes de estas marcas no las trae: si tenía avisos, cuentan como confirmados a la
    hora de esa corrida.
    """
    unconfirmed = bool(previous.get(f"{key}_unconfirmed"))
    field = f"{key}_confirmed_utc"
    stamp = previous.get(field) if field in previous else (previous.get("generated_at_utc") if previous.get(key) else None)
    try:
        return unconfirmed, datetime.fromisoformat(stamp) if stamp else None
    except (TypeError, ValueError):
        return unconfirmed, None


def hold_warnings(fresh: list, kept: list, previous: dict, key: str, now: datetime) -> tuple[list, bool, datetime | None]:
    """Avisos que se publican, si quedan sin confirmar y la hora de la última respuesta con avisos.

    La capa de avisos de SENAMHI a veces responde vacía y a la hora siguiente vuelve con los mismos avisos
    (el 9-dic a las 16:57 el sitio dijo que no había aviso con el Chira en rojo). Si la respuesta viene
    vacía y la corrida anterior tenía avisos confirmados hace menos de HOLD_WARNINGS, se conservan, sin
    confirmar; «no hay avisos» se acepta con dos respuestas vacías seguidas. kept: los de la corrida anterior.
    """
    unconfirmed, confirmed = previous_hold(previous, key)
    if fresh:
        return fresh, False, now
    if kept and not unconfirmed and confirmed is not None and now - confirmed < HOLD_WARNINGS:
        return kept, True, confirmed
    return [], False, confirmed


def fetch_hydro_warnings(
    client: Client | None, now: datetime, tracker: SourceTracker, previous: dict
) -> tuple[list[HydroWarning], bool, datetime | None]:
    """Avisos hidrológicos, si quedan sin confirmar y la hora de la última respuesta con avisos."""
    kept = cached(HydroWarning, previous.get("hydro_warnings", []))
    if not client:
        return (kept, *previous_hold(previous, "hydro_warnings"))
    try:
        rows = senamhi_wfs.hydro_warnings(client)
    except FetchError as exc:
        tracker.record("senamhi_wfs_avisos", False, str(exc))
        return (kept, *previous_hold(previous, "hydro_warnings"))
    warnings = []
    for p in rows:
        issued = p.get("fecha_hora")
        warnings.append(
            HydroWarning(
                number=p.get("num_aviso"),
                station=p.get("nom_estacion") or "",
                title=p.get("titulo") or "",
                level=WARNING_LEVEL.get(p.get("nivel")),
                level_text=p.get("color_text") or "",
                issued_utc=datetime.fromisoformat(issued.replace("Z", "+00:00")) if issued else None,
                danger=p.get("peligro_nivel") or "",
                recommendation=p.get("recomendacion_nivel") or "",
                source=senamhi_wfs.SOURCE,
            )
        )
    result = hold_warnings(warnings, kept, previous, "hydro_warnings", now)
    if result[1]:
        tracker.record("senamhi_wfs_avisos", True, detail=held_detail(len(kept), result[2]))
        return result
    tracker.record("senamhi_wfs_avisos", True, detail=f"{len(warnings)} {'aviso vigente' if len(warnings) == 1 else 'avisos vigentes'} en la DZ01")
    write_json(AVISOS_DIR / "hidrologicos.json", [w.model_dump(mode="json") for w in warnings])
    return result


def kept_ravines(previous: dict) -> RavineWarnings | None:
    """El aviso de quebradas de la corrida anterior, si cumple el esquema."""
    return next(iter(cached(RavineWarnings, [previous["ravine_warnings"]] if previous.get("ravine_warnings") else [])), None)


def unread_ravines(client: Client, fresh: RavineWarnings, problems: list[str], now: datetime, tracker: SourceTracker) -> str | None:
    """D89: por qué no se puede leer una respuesta del aviso de quebradas, o None si se puede. Con zonas que no se
    pudieron leer (ravines.parse), cuáles («708 zonas sin nivel reconocible»). Sin zonas, la comprobación cruzada: si
    ccpp_filter trae centros poblados de Piura de un aviso que todavía rige (desde las 13:00 de su fecha y 24 horas:
    pasada la medianoche, el de ayer; revisión de D89, antes solo los de la fecha de hoy), la capa de zonas no se pudo
    leer, aunque venga vacía. Si ccpp_filter no responde, no hay con qué comparar: la respuesta vale y la falla queda en
    su fuente."""
    if problems:
        return "; ".join(problems)
    if fresh.zones:
        return None
    try:
        rows = senamhi_wfs.ravine_layer(client, "ccpp")
    except FetchError as exc:
        tracker.record(RAVINE_LAYER_SOURCE.format("ccpp"), False, f"comprobación cruzada sin respuesta: {exc}")
        return None
    days = {}
    for r in rows:
        day = str(r.get("fecha") or "")[:10]
        try:
            if day and ravine_span(day)[1] > now:
                days[day] = days.get(day, 0) + 1
        except ValueError:
            continue
    if days:
        day = max(days)
        n = days[day]
        return (f"ccpp_filter trae {n} {'centro poblado' if n == 1 else 'centros poblados'} de Piura del aviso del "
                f"{fmt.short_date(day)}, que rige, y la capa de zonas, ninguna zona")
    return None


def fetch_ravine_warnings(
    client: Client | None, now: datetime, tracker: SourceTracker, previous: dict
) -> tuple[RavineWarnings | None, bool, datetime | None, str | None]:
    """Aviso de activación de quebradas de SENAMHI en Piura (D59), si queda sin confirmar, la hora de la última
    respuesta con zonas y, si la respuesta no se pudo leer, por qué (D89). Misma regla que los avisos (hold_warnings):
    una respuesta sin zonas no borra las confirmadas hace menos de HOLD_WARNINGS. Una que no se pudo leer
    (unread_ravines) deja la fuente con error y el aviso anterior, con su regla de vigencia: nunca «sin zonas con aviso
    en Piura». Archiva cada aviso con zonas en data/avisos/quebradas/{fecha}.json."""
    kept = kept_ravines(previous)
    if not client:
        return (kept, *previous_hold(previous, "ravine_warnings"), previous.get("ravine_warnings_unread"))
    try:
        features = senamhi_wfs.ravine_warnings(client)
    except FetchError as exc:
        tracker.record(RAVINES_SOURCE, False, str(exc))
        return (kept, *previous_hold(previous, "ravine_warnings"), None)
    fresh, other_days, problems = ravines.parse(features, now, senamhi_wfs.SOURCE)
    unread = unread_ravines(client, fresh, problems, now, tracker)
    if unread:
        tracker.record(RAVINES_SOURCE, False, f"no se pudo leer el aviso: {unread}; se conserva el anterior")
        return (kept, *previous_hold(previous, "ravine_warnings"), unread)
    zones, held, confirmed = hold_warnings(fresh.zones, kept.zones if kept else [], previous, "ravine_warnings", now)
    if held:
        tracker.record(RAVINES_SOURCE, True, detail=(
            f"respuesta sin zonas: se conservan sin confirmar las {len(zones)} zonas del aviso del "
            f"{fmt.short_date(kept.date) if kept.date else 'día anterior'}, de la consulta del {fmt.day_hour(confirmed)} (hora de Perú)"
        ))
        return kept, True, confirmed, None
    if fresh.zones:
        by_level = ", ".join(f"nivel {lvl}: {n}" for lvl in (4, 3, 2) if (n := sum(z.level == lvl for z in fresh.zones)))
        detail = f"{len(fresh.zones)} {'zona' if len(fresh.zones) == 1 else 'zonas'} del aviso del {fmt.short_date(fresh.date)} ({by_level})"
        # El archivo lleva además la figura de cada zona (shape), que no va a latest.json.
        archive = fresh.model_dump(mode="json", exclude={"fetched_at_utc"}, context={"shape": True})
        write_json(AVISOS_DIR / "quebradas" / f"{fresh.date}.json", archive, compact=True)
    else:
        detail = "sin zonas con aviso en Piura"
    if other_days:
        detail += f"; se dejaron de lado {other_days} zonas de otros días"
    tracker.record(RAVINES_SOURCE, True, detail=detail)
    try:
        fetch_ravine_places(client, features, fresh, now, tracker)
    except Exception as exc:  # noqa: BLE001 — el aviso por zonas no depende de esto
        log.exception("quebradas por centro poblado")
        tracker.record(RAVINE_CHECK_SOURCE, False, f"no se pudo armar data/quebradas.json: {exc}")
    return fresh, False, confirmed, None


def fetch_ravine_places(client: Client, features: list[dict], fresh: RavineWarnings, now: datetime, tracker: SourceTracker) -> None:
    """D75: lo que cae dentro de las zonas del aviso (centros poblados, escuelas, salud, vías), en data/quebradas.json.
    Cada capa es una fuente: si una no responde, las demás siguen y lo dice «Fuentes y actualización». Si alguna capa no
    es del día del aviso o los centros poblados por nivel no coinciden con los totales de SENAMHI, el archivo lleva solo
    las zonas y la comprobación queda en falla. Sin zonas en Piura no se consultan las capas. El archivo se reescribe
    solo si cambia lo que dice (no la hora de la consulta)."""
    layers: dict[str, list[dict] | Exception] = {}
    for key in senamhi_wfs.RAVINE_LAYERS if fresh.zones else ():
        try:
            layers[key] = senamhi_wfs.ravine_layer(client, key)
        except FetchError as exc:
            layers[key] = exc
            tracker.record(RAVINE_LAYER_SOURCE.format(key), False, str(exc))
            continue
        rows = len(layers[key])
        tracker.record(RAVINE_LAYER_SOURCE.format(key), True, detail=f"{rows} {'fila' if rows == 1 else 'filas'} del aviso del {fmt.short_date(fresh.date) if fresh.date else 'día'}")
    doc = ravine_places.build(features, fresh.date, layers, now)
    result = doc["check"]
    if result["ok"]:
        failed = [k for k, v in doc["layers"].items() if not v["ok"]]
        tracker.record(RAVINE_CHECK_SOURCE, True, detail=(
            "fechas y totales por nivel de centros poblados coinciden con SENAMHI"
            + (f"; sin respuesta: {', '.join(failed)}" if failed else "")) if fresh.zones else "sin zonas en Piura: no hay capas que comprobar")
    else:
        tracker.record(RAVINE_CHECK_SOURCE, False, "no coinciden: " + "; ".join(result["problems"]) + ". Se publican solo las zonas.")
    if not ravine_places.same_content(read_json(RAVINE_PLACES_PATH), doc):
        write_json(RAVINE_PLACES_PATH, doc, compact=True)


def held_detail(count: int, confirmed: datetime) -> str:
    return f"respuesta vacía: se conservan sin confirmar {count} avisos de la consulta del {fmt.day_hour(confirmed)} (hora de Perú)"


def fetch_reservoirs(client: Client | None, cfg, now: datetime, tracker: SourceTracker, previous: list) -> list[Reservoir]:
    old = {r.name: r for r in cached(Reservoir, [{**r, "from_cache": True} for r in previous])}
    if not client:
        return list(old.values())
    try:
        rows = {r.get("nom_reservorio"): r for r in senamhi_wfs.reservoirs(client)}
    except FetchError as exc:
        tracker.record("senamhi_wfs_reservorios", False, str(exc))
        return list(old.values())
    result = []
    for rc in cfg.reservoirs:
        row = rows.get(rc.name)
        if not row or row.get("porcentaje") is None:
            if rc.label in old:
                result.append(old[rc.label])
            continue
        result.append(
            Reservoir(
                name=rc.label,
                basin=rc.basin,
                pct=float(row["porcentaje"]),
                date=str(row.get("fecha") or "").rstrip("Z"),
                source=senamhi_wfs.SOURCE,
                fetched_at_utc=now,
            )
        )
    tracker.record("senamhi_wfs_reservorios", True, detail=f"{len(result)} reservorios")
    return result


def last_24_hours(series: list[tuple], now_local: datetime) -> list[tuple[str, float | None]]:
    """Las 24 horas que terminan en la hora en punto de now_local, de la más vieja a la más nueva, como
    [hora local, mm]. Una hora que no está en el archivo, o sin valor, va con None: el sitio muestra el hueco."""
    end = now_local.replace(minute=0, second=0, microsecond=0)
    by_hour = {t: v for t, v in series}
    hours = [end - timedelta(hours=h) for h in range(23, -1, -1)]
    return [(h.strftime("%Y-%m-%dT%H:%M"), None if by_hour.get(h) is None else round(by_hour[h], 2)) for h in hours]


# D86: el catálogo de estaciones de SENAMHI se consulta una vez al día (hora de Lima) y se guarda aquí, solo con las de
# Piura (rain_hourly.piura_catalog).
RAIN_CATALOG_CACHE = "estaciones_activas.json"


def rain_catalog(client: Client | None, now: datetime) -> dict[str, dict]:
    """{código: estación} del catálogo de SENAMHI en Piura: el guardado si es de hoy; si no, se consulta y se guarda.
    Si la consulta falla, el guardado de otro día (se vuelve a intentar en la corrida siguiente)."""
    path = CACHE_DIR / RAIN_CATALOG_CACHE
    saved = read_json(path)
    saved = saved if isinstance(saved, dict) else {}
    today = now.astimezone(LIMA).strftime("%Y-%m-%d")
    if client and saved.get("date") != today:
        try:
            rows = rain_hourly.piura_catalog(senamhi_api.active_stations(client))
            if rows:
                saved = {"date": today, "fetched_at_utc": now.isoformat().replace("+00:00", "Z"), "stations": rows}
                write_json(path, saved)
        except Exception as exc:  # noqa: BLE001 — sin catálogo nuevo sirve el de otro día
            log.warning("Catálogo de estaciones de SENAMHI no disponible: %s", exc)
    return {str(r["stationId"]): r for r in saved.get("stations") or [] if isinstance(r, dict) and r.get("stationId")}


def rain_meta(code: str, cfg, catalog: dict[str, dict], prev: dict, places: dict[str, dict]) -> dict:
    """Nombre, cuenca, zona y ubicación de una estación de lluvia de cada hora (D86). Las de rain_stations conservan lo
    suyo; el nombre de las demás sale de rain_names, de stations o del catálogo. El distrito, del catálogo; sin catálogo,
    lo de la corrida anterior."""
    st = next((s for s in cfg.rain_stations if s.code == code), None)
    row = catalog.get(code) or {}
    old = prev.get(code) or {}
    ubigeo = rain_hourly.ubigeo_of(row) if row else old.get("ubigeo")
    ubigeo = ubigeo if ubigeo in places else None
    hydro = next((s.name for s in cfg.stations if s.code == code), None)
    name = ((st.name if st else None) or cfg.rain_names.get(code) or hydro
            or (rain_hourly.title_name(row["name"]) if row.get("name") else None) or old.get("name") or code)
    lat = st.lat if st else rain_hourly.coord(row.get("latitude"))
    lon = st.lon if st else rain_hourly.coord(row.get("longitude"))
    if lat is None or lon is None:
        lat, lon = old.get("lat"), old.get("lon")
    return {"name": name, "basin": st.basin if st else None, "zone": st.zone if st else None, "place": st.place if st else None,
            "ubigeo": ubigeo, "district": places[ubigeo]["name"] if ubigeo else None, "lat": lat, "lon": lon}


def rain_archive_code(code: str, cfg, catalog: dict[str, dict]) -> str:
    """Nombre del archivo de lluvia de una estación (data/history/AAAA-MM/<nombre>.csv). Las hidrológicas (las de
    stations o tipo «H» en el catálogo) llevan «-lluvia»: su archivo con el código es el del caudal o el nivel."""
    hydro = any(s.code == code for s in cfg.stations) or (catalog.get(code) or {}).get("typeId") == "H"
    return f"{code}-lluvia" if hydro else code


def fetch_rain(client: Client | None, cfg, now: datetime, tracker: SourceTracker, previous: dict | None = None) -> list[RainNow]:
    """Lluvia de la última hora en las estaciones automáticas de Piura (D86: las de la consulta nacional que el catálogo
    pone en Piura, más las de rain_stations) y, de cada una, sus últimas 48 horas; del archivo, el acumulado de 24 h y
    cada una de esas 24 horas (series_24h). Sin la consulta nacional o sin catálogo, también las de la corrida anterior.
    Si la serie de una falla, queda lo archivado y se marca (series_failed)."""
    catalog = rain_catalog(client, now)
    places = rain_hourly.districts()
    prev = {r["code"]: r for r in (previous or {}).get("rain_now") or [] if isinstance(r, dict) and r.get("code")}
    codes = [st.code for st in cfg.rain_stations]
    failed: list[str] = []
    listed = False
    meta: dict[str, dict] = {}
    if client:
        try:
            rows = {str(r["stationId"]): r for r in senamhi_api.rain_last_hour(client)}
            listed = bool(rows)
            codes += sorted(c for c in rows if c in catalog and c not in codes)
            meta = {c: rain_meta(c, cfg, catalog, prev, places) for c in codes}
            readings = []

            def reading(code: str, t: datetime, value: float | None) -> Reading:
                m = meta[code]
                return Reading(
                    source=senamhi_api.SOURCE, station_code=rain_archive_code(code, cfg, catalog), station_name=m["name"], river="",
                    basin=m["basin"] or "", lat=m["lat"] or 0.0, lon=m["lon"] or 0.0, variable="rain", unit="mm",
                    time_local=t, time_utc=t.astimezone(UTC), value=value, fetched_at_utc=now,
                    quality="ok" if value is not None else "missing",
                )

            for code in codes:
                row = rows.get(code)
                if not row or not row.get("lastValidAt"):
                    continue
                value = row.get("value")
                value = float(value) if isinstance(value, (int, float)) and value >= 0 else None
                readings.append(reading(code, senamhi_api.parse_local(row["lastValidAt"]), value))
            # D83: las últimas 48 horas, para que el acumulado de 24 horas salga completo si el laptop durmió (la consulta
            # nacional da solo la última hora). D86: de todas, una consulta por estación (Client deja 1 s entre consultas).
            for code in codes:
                try:
                    readings += [reading(code, t, value) for t, value in senamhi_api.series_rain(senamhi_api.station_series(client, code))]
                except Exception as exc:  # noqa: BLE001 — sin la serie queda la última hora de la consulta nacional
                    failed.append(code)
                    log.warning("Serie de 48 h de %s (%s) no disponible: %s", meta[code]["name"], code, exc)
            history.upsert(readings)
            detail = f"{len(codes)} estaciones de lluvia horaria en Piura"
            if failed:
                detail += f"; sin su serie de 48 horas: {', '.join(meta[c]['name'] for c in failed)}"
            tracker.record("senamhi_api_lluvia", True, detail=detail)
        except Exception as exc:  # con datos raros se sigue con lo archivado (D31)
            record_failure(tracker, "senamhi_api_lluvia", exc)
    if not listed or not catalog:
        codes += [c for c in prev if c not in codes]
    now_local = now.astimezone(LIMA)
    result = []
    for code in codes:
        m = meta.get(code) or rain_meta(code, cfg, catalog, prev, places)
        series = history.load_series(rain_archive_code(code, cfg, catalog), now_local - timedelta(hours=24), now_local)
        valid = [(t, v) for t, v in series if v is not None]
        last = valid[-1] if valid else None
        result.append(
            RainNow(
                code=code,
                **m,
                time_local=last[0] if last else None,
                last_hour_mm=last[1] if last else None,
                sum_24h_mm=round(sum(v for _, v in valid), 1) if valid else None,
                hours_24h=len(valid),
                quality="missing" if not last else ("stale" if now - last[0] > STALE_AFTER else "ok"),
                series_24h=last_24_hours(series, now_local),
                series_failed=code in failed,
            )
        )
    # Las de rain_stations primero (la sierra y la ciudad, en su orden); las demás, por nombre.
    head = len(cfg.rain_stations)
    return result[:head] + sorted(result[head:], key=lambda r: (plain_name(r.name), r.code))


def plain_name(name: str) -> str:
    return unicodedata.normalize("NFD", name or "").encode("ascii", "ignore").decode().lower()


def fetch_rain_day(client: Client | None, now: datetime, tracker: SourceTracker) -> RainDay | None:
    """Lluvia diaria de ayer en Piura: una sola petición por corrida, a la lista del departamento.

    La lista de la mañana puede traer muchas menos estaciones que la de otros días (la del 9-dic, consultada
    el 10-dic a las 07:34, traía 13; las demás de la temporada, entre 9 y 50). Regla: si la caché no es de
    ayer, se consulta; si ya es de ayer, se vuelve a consultar en cada corrida hasta las 12:00 de Lima y se
    queda la lista con más estaciones (a igual número, la más nueva). Desde las 12:00 se usa la caché.
    """
    cache = CACHE_DIR / "rain_day.json"
    saved = read_json(cache)
    local = now.astimezone(LIMA)
    day = (local - timedelta(days=1)).strftime("%Y-%m-%d")
    same_day = bool(saved) and saved.get("date") == day
    if client and (not same_day or local.hour < RAIN_DAY_RECHECK_UNTIL_HOUR):
        try:
            data = senamhi_api.rain_daily(client, day)
            stations = [
                RainDayStation(
                    code=str(s.get("code") or s.get("key")),
                    name=s.get("name", ""),
                    district=s.get("district") or "",
                    value_mm=float(s["value"]),
                    extreme=(s.get("extreme") or {}).get("label"),
                    extreme_level=(s.get("extreme") or {}).get("level"),
                )
                for s in data.get("stations") or []
                if s.get("value") is not None
            ]
            before = len(saved.get("stations") or []) if same_day else 0
            if stations and len(stations) >= before:
                report = RainDay(
                    date=data.get("date", day),
                    stations=sorted(stations, key=lambda s: -s.value_mm),
                    reporting=len(stations),
                    source="SENAMHI, observaciones diarias de precipitación",
                    fetched_at_utc=now,
                )
                saved = report.model_dump(mode="json")
                write_json(cache, saved)
            kept = f"; se conserva la consulta anterior, con {before}" if stations and len(stations) < before else ""
            tracker.record("senamhi_api_lluvia_diaria", True, detail=f"{len(stations)} estaciones el {day}{kept}")
        except Exception as exc:  # con datos raros se sigue con la caché (D31)
            record_failure(tracker, "senamhi_api_lluvia_diaria", exc)
    return RainDay.model_validate(saved) if saved else None


def fetch_pechp(client: Client | None, now: datetime, tracker: SourceTracker) -> PechpReport | None:
    """Baja el informe diario del PECHP si hay uno nuevo y devuelve el último archivado."""
    archived = sorted(PECHP_DIR.glob("*.csv"))
    fetched_at = None
    if client:
        local = now.astimezone(LIMA)
        try:
            days = pechp.report_days(client, local.year, local.month)
            if not days and local.day <= 5:
                prev = local.replace(day=1) - timedelta(days=1)
                days = pechp.report_days(client, prev.year, prev.month)
            newest = days[-1] if days else None
            if newest and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", newest):
                raise FetchError(f"Fecha de informe del PECHP inesperada: {newest!r}")
            if newest and not (PECHP_DIR / f"{newest}.csv").exists():
                text = pechp.report_csv(client, newest)
                if not pechp.is_valid(text):
                    raise FetchError(f"El informe {newest} del PECHP no tiene el formato CSV esperado")
                files.write_text(PECHP_DIR / f"{newest}.csv", text)
                fetched_at = now
                archived = sorted(PECHP_DIR.glob("*.csv"))
            tracker.record("pechp_csv", True, detail=f"último informe publicado: {newest or 'ninguno'}")
        except Exception as exc:  # con datos raros se sigue con el último informe archivado (D31)
            record_failure(tracker, "pechp_csv", exc)
    valid =[p for p in archived if pechp.is_valid(p.read_text(encoding="utf-8"))]
    if not valid:
        return None
    text = valid[-1].read_text(encoding="utf-8")
    return PechpReport(
        date=pechp.report_date(text) or valid[-1].stem,
        rows=pechp.parse(text),
        source=pechp.SOURCE,
        url=pechp.REPORT_PAGE,
        fetched_at_utc=fetched_at,
    )


def attach_pechp_refs(states: list[StationState], now: datetime) -> None:
    """Lectura de las 07:00 del PECHP en Tambogrande y La Ardilla (pechp_ref), del informe del día o, si ese
    no la tiene, del día anterior. Sirve para comparar cuando el dato de SENAMHI parece trabado."""
    today = now.astimezone(LIMA).date()
    reports = []
    for day in (today, today - timedelta(days=1)):
        path = PECHP_DIR / f"{day.isoformat()}.csv"
        try:
            text = path.read_text(encoding="utf-8")
            if pechp.is_valid(text):
                reports.append((pechp.report_date(text) or day.isoformat(), [PechpRow.model_validate(r) for r in pechp.parse(text)]))
        except (OSError, ValueError):
            continue
    for s in states:
        label = pechp.SAME_STATION.get(s.code)
        if label:
            s.pechp_ref = next((ref for date, rows in reports if (ref := derive.pechp_ref(rows, label, date))), None)


def map_date(value: object) -> str | None:
    """Día de un mapa de aviso como lo da la API (maps[].date), en AAAA-MM-DD de Lima. Acepta ISO 8601 (con zona,
    se pasa a Lima), «16/12/2026» y el texto de SENAMHI («miércoles, 16 de diciembre de 2026»). None si no se entiende:
    el día del mapa sale entonces de la capa (fech_ini)."""
    text = str(value or "").strip()
    match = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", text)
    try:
        if re.match(r"\d{4}-\d{2}-\d{2}", text):
            day = senamhi_api.parse_local(text).date()
        elif match:
            day = datetime(int(match.group(3)), int(match.group(2)), int(match.group(1))).date()
        else:
            day = _senamhi_date(text)
    except ValueError:
        return None
    return day.isoformat() if day else None


def warning_maps(item: dict) -> list[WarningMap]:
    """Mapas de un aviso de la API (maps[]): número, día y viewparams de la capa g_aviso:view_aviso (D61). Un
    viewparams que no tiene la forma «qry:{aviso}_{mapa}_{año}» queda en None: ese mapa no se consulta.

    El viewparams venía en wmsParameters. En diciembre de 2026 (visto el 17-dic) la API dejó de traerlo y lo da solo
    dentro de los enlaces de descarga (downloads.geojson: «…&viewparams=qry:519_1_2026&…»): se busca en los dos."""
    result = []
    for m in item.get("maps") or []:
        if not isinstance(m, dict) or not str(m.get("mapNumber", "")).isdigit():
            continue
        params = m.get("wmsParameters") if isinstance(m.get("wmsParameters"), dict) else {}
        raw = next((str(v) for k, v in params.items() if str(k).lower() == "viewparams"), "")
        if not raw and isinstance(m.get("downloads"), dict):
            raw = " ".join(str(v) for v in m["downloads"].values())
        found = senamhi_wfs.VIEWPARAMS.search(raw)
        result.append(WarningMap(number=int(m["mapNumber"]), date=map_date(m.get("date")), viewparams=found.group() if found else None))
    return sorted(result, key=lambda m: m.number)


def complete_with_national(client: Client, known: dict[int, WeatherWarning]) -> dict[int, WeatherWarning]:
    """Corrige el estado de los avisos con la lista nacional y agrega los de lluvia próximos para Piura.

    La consulta por punto a veces devuelve avisos que todavía no empiezan, sin decirlo, y a veces
    no los devuelve. La lista nacional trae el estado ("Vigente" o "Próximo"). Una consulta a esa
    lista y una más por cada aviso de lluvia próximo que no vino en la consulta por punto.
    """
    found: dict[int, WeatherWarning] = {}
    try:
        national = senamhi_api.national_warnings(client)
    except FetchError as exc:
        log.warning("Lista nacional de avisos: %s", exc)
        return found
    for item in national:
        status = WARNING_STATUS.get(item.get("status") or "", item.get("status") or "")
        if item["id"] in known and status:
            known[item["id"]].status = status
            continue
        if status != "Próximo" or not is_rain_warning(item.get("title", "")):
            continue
        try:
            w = senamhi_api.warning_detail(client, item["id"])
        except FetchError as exc:
            log.warning("Aviso %s: %s", item["id"], exc)
            continue
        departments = {d["name"] for m in w.get("maps") or [] for d in m.get("departments") or []}
        if "PIURA" not in departments:
            continue
        level = w.get("level") or {}
        found[w["id"]] = WeatherWarning(
            id=w["id"],
            number=w.get("number"),
            title=w.get("title", ""),
            description=w.get("description", ""),
            level=level.get("name", ""),
            level_code=level.get("code"),
            start=w.get("startDate", ""),
            end=w.get("endDate", ""),
            published=w.get("publicationDate", ""),
            points=["Departamento de Piura"],
            status="Próximo",
            source=senamhi_api.SOURCE,
            maps=warning_maps(w),
        )
    return found


def fetch_weather_warnings(
    client: Client | None, cfg, now: datetime, tracker: SourceTracker, previous: dict
) -> tuple[list[WeatherWarning], bool, datetime | None]:
    """Avisos meteorológicos, si quedan sin confirmar y la hora de la última respuesta con avisos.

    Misma regla que los avisos de ríos (hold_warnings): si todos los puntos que respondieron vienen vacíos
    y la lista nacional no agrega ninguno, se conservan los de la corrida anterior hasta una segunda
    respuesta vacía.
    """
    kept = cached(WeatherWarning, previous.get("weather_warnings", []))
    if not client:
        return (kept, *previous_hold(previous, "weather_warnings"))
    merged: dict[int, WeatherWarning] = {}
    failures = []
    for point in cfg.warning_points:
        try:
            data = senamhi_api.weather_warnings(client, point.lat, point.lon)
        except FetchError as exc:
            failures.append(f"{point.id}: {exc}")
            continue
        for w in data.get("weatherWarnings") or []:
            if w["id"] in merged:
                merged[w["id"]].points.append(point.label)
                continue
            level = w.get("level") or {}
            merged[w["id"]] = WeatherWarning(
                id=w["id"],
                number=w.get("number"),
                title=w.get("title", ""),
                description=w.get("description", ""),
                level=level.get("name", ""),
                level_code=level.get("code"),
                start=w.get("startDate", ""),
                end=w.get("endDate", ""),
                published=w.get("publicationDate", ""),
                points=[point.label],
                source=senamhi_api.SOURCE,
                maps=warning_maps(w),
            )
    if len(failures) == len(cfg.warning_points):
        tracker.record("senamhi_api_avisos_meteo", False, "; ".join(failures))
        return (kept, *previous_hold(previous, "weather_warnings"))
    merged.update(complete_with_national(client, merged))
    warnings = sorted(merged.values(), key=lambda w: (-(w.level_code or 0), w.id))
    result = hold_warnings(warnings, kept, previous, "weather_warnings", now)
    if result[1]:
        tracker.record("senamhi_api_avisos_meteo", True, "; ".join(failures) or None, held_detail(len(kept), result[2]))
        return result
    tracker.record(
        "senamhi_api_avisos_meteo", True, "; ".join(failures) or None, f"{len(merged)} avisos (vigentes y próximos de lluvia)"
    )
    write_json(AVISOS_DIR / "meteorologicos.json", [w.model_dump(mode="json") for w in warnings])
    return result


def rain_map_path(viewparams: str) -> Path:
    """data/avisos/lluvia/{año}_{aviso}_{mapa}.json"""
    warning, number, year = senamhi_wfs.VIEWPARAMS.fullmatch(viewparams).groups()
    return AVISOS_DIR / "lluvia" / f"{year}_{warning}_{number}.json"


def load_rain_map(viewparams: str) -> RainMapArea | None:
    return next(iter(cached(RainMapArea, [data] if (data := read_json(rain_map_path(viewparams))) else [])), None)


def kept_rain_areas(previous: dict, now: datetime) -> list[RainWarningDay] | None:
    """Los días de la corrida anterior de hoy en adelante; None si la corrida anterior no los tenía."""
    if previous.get("rain_warning_areas") is None:
        return None
    today = now.astimezone(LIMA).strftime("%Y-%m-%d")
    return [d for d in cached(RainWarningDay, previous["rain_warning_areas"]) if d.date >= today]


def fetch_rain_warning_areas(
    client: Client | None, now: datetime, tracker: SourceTracker, previous: dict, warnings: list[WeatherWarning]
) -> list[RainWarningDay]:
    """Nivel de los avisos de lluvias de SENAMHI por distrito de Piura y por lugar, de hoy en adelante (D61).

    Los mapas de cada aviso vienen en la lista de avisos (weather_warnings, maps[]). Cada mapa se baja una sola vez:
    lo calculado queda en data/avisos/lluvia/{año}_{aviso}_{mapa}.json y no se vuelve a pedir. Un mapa que falla o
    que vuelve vacío se pide de nuevo en la corrida siguiente (una vacía se acepta con dos respuestas vacías
    seguidas, como en hold_warnings); nunca más de una consulta por mapa por corrida. Sin client (--offline) solo
    se usa la caché. Si falta un mapa, el aviso queda en pending del día (build_days).
    """
    today = now.astimezone(LIMA).date()
    rain = [w for w in warnings if is_rain_warning(w.title)]
    # Un viewparams raro (de un latest.json editado a mano) no se consulta.
    entries = [(w, m) for w in rain for m in w.maps if m.viewparams and senamhi_wfs.VIEWPARAMS.fullmatch(m.viewparams)]
    version = rain_districts.grid_version()
    areas = {m.viewparams: load_rain_map(m.viewparams) for _, m in entries}

    def dated() -> list[rain_districts.MapEntry]:
        """El día de cada mapa: el de la capa (caché) y, si no se bajó, el de la API."""
        return [(w, m, a.date if (a := areas.get(m.viewparams)) and a.date else m.date) for w, m in entries]

    # La víspera también: si la API diera el día corrido, el mapa de hoy no debe quedar fuera.
    wanted = rain_districts.current_maps(dated(), (today - timedelta(days=1)).isoformat())
    grid = None
    fetched, failed, empty, errors = [], [], [], []
    for _, m, _ in wanted:
        old = areas.get(m.viewparams)
        if client is None or rain_districts.settled(old, version) or m.viewparams in fetched + failed:
            continue
        try:
            features = senamhi_wfs.rain_warning_map(client, m.viewparams)
            started = datetime.now(UTC)
            grid = grid or rain_districts.build_grid()
            area = rain_districts.map_area(
                features, grid, m.viewparams, now, f"{senamhi_wfs.SOURCE}, capa g_aviso:view_aviso", m.date,
                old.empty_answers if old and old.grid == version else 0,
            )
            log.info("Mapa %s: %d polígonos, calculado en %.1f s", m.viewparams, len(features), (datetime.now(UTC) - started).total_seconds())
        except Exception as exc:  # un mapa caído o con datos raros no debe frenar los demás
            failed.append(m.viewparams)
            errors.append(f"{m.viewparams}: {exc}")
            if not isinstance(exc, FetchError):
                log.exception("Mapa %s: error inesperado", m.viewparams)
            continue
        write_json(rain_map_path(m.viewparams), area.model_dump(mode="json"), compact=True)
        areas[m.viewparams] = area
        fetched.append(m.viewparams)
        if not area.polygons and area.empty_answers < 2:
            empty.append(m.viewparams)

    final = rain_districts.current_maps(dated(), today.isoformat())
    ready = {vp: a for vp, a in areas.items() if rain_districts.settled(a, version)}
    previous_days = {d.date: d for d in kept_rain_areas(previous, now) or []}
    days = rain_districts.build_days(final, ready, previous_days)
    if client is not None:
        tracker.record(RAIN_AREAS_SOURCE, not failed, "; ".join(errors) or None, rain_areas_detail(final, ready, fetched, failed, empty, rain))
    return days


def rain_areas_detail(
    final: list, ready: dict, fetched: list[str], failed: list[str], empty: list[str], rain: list[WeatherWarning]
) -> str:
    """«3 mapas del aviso 519: 1 consultado, 2 en caché», con lo que falte."""
    maps = sorted({m.viewparams for _, m, day in final if day})
    numbers = ", ".join(str(n) for n in sorted({w.number for w, _, day in final if day and w.number is not None}))
    if maps:
        from_cache = sum(1 for vp in maps if vp in ready and vp not in fetched)
        detail = (
            f"{len(maps)} {'mapa' if len(maps) == 1 else 'mapas'} {'del aviso' if ',' not in numbers else 'de los avisos'} "
            f"{numbers}: {len(fetched)} {'consultado' if len(fetched) == 1 else 'consultados'}, {from_cache} en caché"
        )
    else:
        detail = "sin avisos de lluvias con mapas de hoy en adelante"
    if empty:
        detail += f"; {len(empty)} vino sin polígonos y se confirma en la próxima corrida"
    if failed:
        detail += f"; falló la consulta de {len(failed)}: se reintenta en la próxima corrida"
    unmapped = [str(w.number) for w in rain if not w.maps]
    if unmapped:
        detail += f"; la API no dio mapas del aviso {', '.join(unmapped)}"
    return detail


def season_overview(cfg, now: datetime) -> dict:
    """Máximo diario archivado por estación clave desde el año hidrológico anterior (data/season.json)."""
    now_local = now.astimezone(LIMA)
    start = derive.hydro_year_start(now_local)
    start = start.replace(year=start.year - 1)
    stations = []
    for st in cfg.stations:
        if not st.key:
            continue
        daily: dict[str, float] = {}
        for t, v in history.load_series(st.code, start, now_local):
            if v is not None:
                day = t.strftime("%Y-%m-%d")
                daily[day] = max(v, daily.get(day, v))
        stations.append(
            {
                "code": st.code,
                "name": st.name,
                "river_id": st.river_id,
                "unit": UNITS[st.variable],
                "daily_max": [[d, round(v, 1)] for d, v in sorted(daily.items())],
            }
        )
    return {"generated_at_utc": now.isoformat(), "from": start.strftime("%Y-%m-%d"), "stations": stations}


def summarize(cfg, states: list[StationState]) -> list[RiverSummary]:
    by_code = {s.code: s for s in states}
    summary = []
    for river in cfg.rivers:
        ref = by_code[river.reference_station]
        members = [s for s in states if s.river_id == river.id and s.quality == "ok"]
        worst = derive.worst([s.status for s in members])
        worst_station = next((s.name for s in members if worst and s.status == worst), None)
        summary.append(
            RiverSummary(
                river_id=river.id,
                name=river.name,
                label=river.reference_label,
                context_only=river.context_only,
                station_code=ref.code,
                station_name=ref.name,
                value=ref.value,
                unit=ref.unit,
                time_local=ref.time_local,
                status=ref.status,
                trend=ref.trend.label,
                quality=ref.quality,
                worst_status=worst,
                worst_station=worst_station,
            )
        )
    return summary


def display_list(name: str, previous: list) -> list:
    """Teléfonos o recomendaciones de config/. Si el YAML no se puede leer, se publica lo de la corrida
    anterior: un error de tipeo en un texto no debe dejar el sitio sin datos de la hora."""
    try:
        return load_yaml_list(name)
    except (OSError, yaml.YAMLError):
        log.exception("No se pudo leer pipeline/config/%s; se publica lo de la corrida anterior", name)
        return previous


def minutes_since_last_fetch(status: object, now: datetime) -> int | None:
    """Minutos desde la última consulta a las series de SENAMHI que respondió, según status.json."""
    if not isinstance(status, dict):
        return None
    for s in status.get("sources", []):
        if s.get("source") == "senamhi_api_hydrogram" and s.get("last_success_utc"):
            try:
                last = datetime.fromisoformat(s["last_success_utc"])
            except (TypeError, ValueError):
                return None
            return int((now - last).total_seconds() // 60)
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--daily", action="store_true", help="forzar consulta del contexto diario")
    parser.add_argument("--offline", action="store_true", help="no consultar fuentes")
    parser.add_argument("--force", action="store_true", help="consultar aunque la última consulta sea reciente")
    parser.add_argument("--log-level", default="INFO")
    args = parser.parse_args(argv)
    logging.basicConfig(level=args.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    now = datetime.now(UTC).replace(microsecond=0)
    if not (args.offline or args.force):
        elapsed = minutes_since_last_fetch(read_json(STATUS_PATH), now)
        limit = int(MIN_FETCH_INTERVAL.total_seconds() // 60)
        if elapsed is not None and 0 <= elapsed < limit:
            log.info(
                "La última consulta a SENAMHI fue hace %d min (mínimo %d): no se consulta de nuevo ni se "
                "escribe data/. Con --force se consulta igual.", elapsed, limit,
            )
            return 0

    previous_latest = read_json(LATEST_PATH) or {}
    if args.offline and previous_latest.get("generated_at_utc"):
        # Sin consulta no hay datos nuevos: se recalcula a la hora de la última corrida, para que el
        # sitio no muestre como recién actualizado lo que no lo está y la salida sea reproducible.
        now = datetime.fromisoformat(previous_latest["generated_at_utc"])
    now_local = now.astimezone(LIMA)

    cfg = load_config()
    peaks_catalog = load_yaml_list("historical_peaks.yml")
    transit_links = load_yaml_list("transit.yml")
    previous_states = {s["code"]: s for s in previous_latest.get("stations", [])}
    tracker = SourceTracker(now)
    client = None if args.offline else Client()
    daily_mode = args.daily

    states = fetch_stations(client, cfg, now, previous_states, tracker, daily_mode, peaks_catalog, transit_links)
    prev_res = previous_latest.get("reservoirs", [])
    hydro_kept = (cached(HydroWarning, previous_latest.get("hydro_warnings", [])), *previous_hold(previous_latest, "hydro_warnings"))
    weather_kept = (cached(WeatherWarning, previous_latest.get("weather_warnings", [])), *previous_hold(previous_latest, "weather_warnings"))
    hydro, hydro_unconfirmed, hydro_confirmed = safely(tracker, "senamhi_wfs_avisos", hydro_kept, fetch_hydro_warnings, client, now, tracker, previous_latest)
    reservoirs = safely(tracker, "senamhi_wfs_reservorios", cached(Reservoir, prev_res), fetch_reservoirs, client, cfg, now, tracker, prev_res)
    pechp_report = safely(tracker, "pechp_csv", None, fetch_pechp, client, now, tracker)
    attach_pechp_refs(states, now)
    rain_day = safely(tracker, "senamhi_api_lluvia_diaria", None, fetch_rain_day, client, now, tracker)
    weather, weather_unconfirmed, weather_confirmed = safely(
        tracker, "senamhi_api_avisos_meteo", weather_kept, fetch_weather_warnings, client, cfg, now, tracker, previous_latest
    )
    # D86: la lluvia de cada hora pide unas 33 series a SENAMHI; va después de la lluvia diaria y los avisos, que usan
    # el mismo servidor, para que dos series caídas (el corte de Client) no los dejen sin consultar. Si falla entera,
    # rain_hourly_districts queda null: el sitio no dice que ningún distrito tiene estación.
    rain_now = safely(tracker, "senamhi_api_lluvia", [], fetch_rain, client, cfg, now, tracker, previous_latest)
    rain_hourly_districts = rain_hourly.by_district(rain_now, rain_hourly.capitals()) if rain_now else None
    ravines_kept = (kept_ravines(previous_latest), *previous_hold(previous_latest, "ravine_warnings"), None)
    ravine, ravine_unconfirmed, ravine_confirmed, ravine_unread = safely(
        tracker, RAVINES_SOURCE, ravines_kept, fetch_ravine_warnings, client, now, tracker, previous_latest
    )
    rain_areas = safely(
        tracker, RAIN_AREAS_SOURCE, kept_rain_areas(previous_latest, now),
        fetch_rain_warning_areas, client, now, tracker, previous_latest, weather,
    )
    if args.offline:
        for s in previous_latest.get("sources", []):
            tracker.items[s["source"]] = SourceStatus.model_validate(s)

    latest = Latest(
        generated_at_utc=now,
        generated_at_local=now_local,
        stale_after_minutes=int(STALE_AFTER.total_seconds() // 60),
        project={
            "name": "Observatorio Río Piura",
            "repo_url": REPO_URL,
            "public_url": PUBLIC_URL,
            "senamhi_url": SENAMHI_OBSERVATORY_URL,
            "license_code": "MIT",
            "license_data": "CC BY 4.0",
        },
        summary=summarize(cfg, states),
        stations=states,
        reservoirs=reservoirs,
        pechp=pechp_report,
        rain_now=rain_now,
        rain_hourly_districts=rain_hourly_districts,
        rain_day=rain_day,
        hydro_warnings=hydro,
        hydro_warnings_unconfirmed=hydro_unconfirmed,
        hydro_warnings_confirmed_utc=hydro_confirmed,
        weather_warnings=weather,
        weather_warnings_unconfirmed=weather_unconfirmed,
        weather_warnings_confirmed_utc=weather_confirmed,
        ravine_warnings=ravine,
        ravine_warnings_unconfirmed=ravine_unconfirmed,
        ravine_warnings_confirmed_utc=ravine_confirmed,
        ravine_warnings_unread=ravine_unread,
        rain_warning_areas=rain_areas,
        sources=tracker.all(),
        contacts=display_list("contacts.yml", previous_latest.get("contacts", [])),
        actions=display_list("actions.yml", previous_latest.get("actions", [])),
        notes=FIXED_NOTES,
    )
    write_json(LATEST_PATH, latest.model_dump(mode="json"), compact=True)
    write_json(STATUS_PATH, {"generated_at_utc": now.isoformat(), "sources": [s.model_dump(mode="json") for s in tracker.all()]})
    runs.record(now, tracker.all(), offline=args.offline)
    write_json(SEASON_PATH, season_overview(cfg, now), compact=True)
    if not args.offline:  # una corrida --offline no consultó nada: su lluvia de ayer ya quedó archivada
        try:
            # Se importa aquí: un error en el módulo (o en temporada_lluvia, de donde toma site_key) tampoco corta la
            # corrida.
            from pipeline import rain_days

            rain_days.update(rain_day, now)
        except Exception:  # el archivo de lluvia diaria es secundario: nunca debe impedir publicar los datos
            log.exception("No se pudo actualizar data/rain_days.json")
    try:
        files.write_text(BULLETIN_TXT, render_bulletin(latest))
    except Exception:  # D77 (auditoría B4): queda el boletín anterior, con su hora; latest.json ya está escrito y se sube
        log.exception("No se pudo generar %s", BULLETIN_TXT)
    try:
        render_png(latest, BULLETIN_PNG)
    except Exception:  # la imagen es secundaria: nunca debe impedir publicar los datos
        log.exception("No se pudo generar %s", BULLETIN_PNG)
    try:
        render_story(STORY_PNG, latest.project.get("public_url") or latest.project.get("repo_url", ""))
    except Exception:  # la tarjeta del río es secundaria: nunca debe impedir publicar los datos (D69)
        log.exception("No se pudo generar %s", STORY_PNG)
    try:
        log.info("Reportes ciudadanos: %s", reportes.update(now, offline=args.offline))
    except Exception:  # los reportes ciudadanos son secundarios: nunca deben impedir publicar los datos (D50)
        log.exception("No se pudieron actualizar los reportes ciudadanos")

    for s in tracker.all():
        log.info("%s: %s %s", s.source, "OK" if s.ok else "FALLO", s.detail or s.error or "")
    for river in latest.summary:
        log.info("%s: %s %s", river.label, fmt.value(river.value, river.unit), river.status)
    return 0


if __name__ == "__main__":
    sys.exit(main())
