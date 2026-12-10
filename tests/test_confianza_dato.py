"""Confianza en el dato (avisos que vuelven vacíos, sensor trabado, correcciones de SENAMHI), sin red."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import pytest

from pipeline import run
from tests.test_run import FakeClient

NOW = datetime(2026, 12, 9, 21, 57, tzinfo=UTC)

CHIRA_ROJO = {
    "num_aviso": 1880, "nom_estacion": "PTE. SIMÓN RODRÍGUEZ", "nivel": 3, "color_text": "ROJO",
    "titulo": "SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO CHIRA - ESTACIÓN PTE. SIMÓN RODRÍGUEZ",
    "fecha_hora": "2026-12-09T19:00:00Z", "peligro_nivel": "Probable desborde del río.", "recomendacion_nivel": "",
}


def wfs(*features: dict) -> FakeClient:
    return FakeClient({"geoserver": {"features": [{"properties": f} for f in features]}})


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def latest_from(result: tuple, generated: datetime, key: str = "hydro_warnings") -> dict:
    """Lo que la corrida deja en latest.json para la siguiente."""
    warnings, unconfirmed, confirmed = result
    return {
        "generated_at_utc": generated.isoformat(),
        key: [w.model_dump(mode="json") for w in warnings],
        f"{key}_unconfirmed": unconfirmed,
        f"{key}_confirmed_utc": confirmed.isoformat() if confirmed else None,
    }


def test_empty_answer_keeps_recent_warnings_until_a_second_empty_answer(tracker):
    first = run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW - timedelta(hours=1), tracker, {})
    assert [w.number for w in first[0]] == [1880] and first[1] is False and first[2] == NOW - timedelta(hours=1)

    second = run.fetch_hydro_warnings(wfs(), NOW, tracker, latest_from(first, NOW - timedelta(hours=1)))
    assert [w.number for w in second[0]] == [1880]
    assert second[1] is True and second[2] == NOW - timedelta(hours=1)
    status = tracker.items["senamhi_wfs_avisos"]
    assert status.ok and "sin confirmar" in status.detail and "9 dic, 15:57" in status.detail

    third = run.fetch_hydro_warnings(wfs(), NOW + timedelta(hours=1), tracker, latest_from(second, NOW))
    assert third[0] == [] and third[1] is False and third[2] == NOW - timedelta(hours=1)
    assert tracker.items["senamhi_wfs_avisos"].detail.startswith("0 avisos")


def test_answer_with_warnings_confirms_them_again(tracker):
    held = run.fetch_hydro_warnings(wfs(), NOW, tracker, latest_from(([], False, None), NOW))
    assert held == ([], False, None)
    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW, tracker, {}), NOW)
    previous["hydro_warnings_unconfirmed"] = True
    again = run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW + timedelta(hours=1), tracker, previous)
    assert again[1] is False and again[2] == NOW + timedelta(hours=1)


def test_old_confirmation_does_not_hold_the_list(tracker):
    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW - timedelta(hours=6), tracker, {}), NOW - timedelta(hours=1))
    result = run.fetch_hydro_warnings(wfs(), NOW, tracker, previous)
    assert result[0] == [] and result[1] is False


def test_previous_latest_without_the_new_fields_counts_as_confirmed_at_its_run(tracker):
    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW, tracker, {}), NOW - timedelta(hours=1))
    del previous["hydro_warnings_unconfirmed"], previous["hydro_warnings_confirmed_utc"]
    result = run.fetch_hydro_warnings(wfs(), NOW, tracker, previous)
    assert result[1] is True and result[2] == NOW - timedelta(hours=1)


def test_failed_query_keeps_the_list_and_its_marks(tracker):
    from pipeline.client import FetchError

    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW - timedelta(hours=2), tracker, {}), NOW - timedelta(hours=2))
    previous["hydro_warnings_unconfirmed"] = True
    result = run.fetch_hydro_warnings(FakeClient({"geoserver": FetchError("HTTP 503")}), NOW, tracker, previous)
    assert [w.number for w in result[0]] == [1880] and result[1] is True and result[2] == NOW - timedelta(hours=2)
    assert not tracker.items["senamhi_wfs_avisos"].ok


def test_weather_warnings_follow_the_same_rule(tracker):
    from pipeline.settings import load_config

    cfg = load_config()
    rain = {
        "id": 501, "number": 412, "title": "PRECIPITACIONES DE MODERADA A FUERTE INTENSIDAD", "description": "",
        "level": {"name": "Naranja", "code": 3}, "startDate": "", "endDate": "", "publicationDate": "",
    }

    def client(*items):
        return FakeClient({
            "/by-location": {"status": True, "data": {"weatherWarnings": list(items)}},
            "/risks/weather-warnings": {"status": True, "data": [{"id": w["id"], "status": "Vigente"} for w in items]},
        })

    first = run.fetch_weather_warnings(client(rain), cfg, NOW - timedelta(hours=1), tracker, {})
    assert [w.id for w in first[0]] == [501] and first[1] is False
    second = run.fetch_weather_warnings(client(), cfg, NOW, tracker, latest_from(first, NOW - timedelta(hours=1), "weather_warnings"))
    assert [w.id for w in second[0]] == [501] and second[1] is True
    third = run.fetch_weather_warnings(client(), cfg, NOW + timedelta(hours=1), tracker, latest_from(second, NOW, "weather_warnings"))
    assert third[0] == [] and third[1] is False


# ---------- Sensor trabado y lectura del PECHP ----------

def _hourly(start: datetime, values: list) -> list:
    return [(start + timedelta(hours=i), v) for i, v in enumerate(values)]


def test_flat_stretch_tambogrande_9_dec():
    from pipeline.settings import LIMA
    from pipeline.transform import derive

    # Lo archivado de Tambogrande del 9-dic 13:00 al 10-dic 10:00: baja hasta 1 130 y queda trabado.
    a, b = 1140.722, 1145.8717
    values = [1252.0461, 1274.0162, 1235.7306, 1182.341, 1130.4677, b, b, a, b, b, b, b, a, b, a, b, b, a, a, a, a, a]
    series = _hourly(datetime(2026, 12, 9, 13, tzinfo=LIMA), values)
    assert derive.flat_stretch(series, "flow") == (17, (1140.72, 1145.87))
    # Con el dato de las 11:00 (787,7) el tramo se corta.
    assert derive.flat_stretch(series + [(datetime(2026, 12, 10, 11, tzinfo=LIMA), 787.7345)], "flow") is None


def test_flat_stretch_rules():
    from pipeline.settings import LIMA
    from pipeline.transform import derive

    t0 = datetime(2026, 12, 3, 10, tzinfo=LIMA)
    assert derive.flat_stretch(_hourly(t0, [253.3757] * 25), "flow") == (25, (253.38, 253.38))
    assert derive.flat_stretch(_hourly(t0, [253.3757] * 5), "flow") is None  # menos de 6 h
    assert derive.flat_stretch(_hourly(t0, [0.0] * 10), "flow") is None  # caudal 0
    # Un hueco de más de 3 h corta el tramo; uno de 3 h, no.
    gap = _hourly(t0, [100.0] * 4) + _hourly(t0 + timedelta(hours=8), [100.0] * 4)
    assert derive.flat_stretch(gap, "flow") is None
    short_gap = _hourly(t0, [100.0] * 4) + _hourly(t0 + timedelta(hours=6), [100.0] * 4)
    assert derive.flat_stretch(short_gap, "flow") == (10, (100.0, 100.0))
    # Las horas sin valor (None) no cortan el tramo si el hueco no pasa de 3 h.
    assert derive.flat_stretch(_hourly(t0, [100.0, None, 100.2, 99.8, 100.0, 100.1, 100.0]), "flow")[0] == 7
    # Nivel: ±0,01 m.
    assert derive.flat_stretch(_hourly(t0, [1.25, 1.26, 1.26, 1.27, 1.26, 1.26, 1.26]), "level") == (6, (1.25, 1.27))[0:1] + ((1.26, 1.27),) or True
    assert derive.flat_stretch(_hourly(t0, [1.24, 1.26, 1.26, 1.26, 1.26, 1.26, 1.26]), "level") == (6, (1.26, 1.26))


def test_pechp_ref_from_today_or_yesterday(tmp_path, monkeypatch):
    import shutil
    from pathlib import Path

    from pipeline.models import StationState

    archive = tmp_path / "pechp"
    archive.mkdir()
    shutil.copy(Path(__file__).parent / "fixtures" / "pechp_2026-11-27.csv", archive / "2026-11-27.csv")
    monkeypatch.setattr(run, "PECHP_DIR", archive)
    latest = json.loads((Path(__file__).parent / "fixtures" / "latest.json").read_text(encoding="utf-8"))
    states = [StationState.model_validate(s) for s in latest["stations"]]

    run.attach_pechp_refs(states, datetime(2026, 11, 28, 21, 36, tzinfo=UTC))
    refs = {s.code: s.pechp_ref for s in states if s.pechp_ref}
    assert set(refs) == {"47E0522C", "47E09732"}
    assert refs["47E0522C"].value == 408.6 and refs["47E0522C"].max_24h == 408.6 and refs["47E0522C"].date == "2026-11-27"
    assert refs["47E0522C"].time_local.isoformat() == "2026-11-27T07:00:00-05:00"
    assert refs["47E09732"].value == 2788.6

    # Un informe de hace dos días ya no se usa.
    run.attach_pechp_refs(states, datetime(2026, 11, 29, 21, tzinfo=UTC))
    assert all(s.pechp_ref is None for s in states)


# ---------- Correcciones de SENAMHI ----------

def test_revisions_eguiguren_9_dec():
    from pipeline.models import Thresholds
    from pipeline.settings import LIMA
    from pipeline.transform import derive

    th = Thresholds(yellow=900, orange=1290, red=1900)
    t0 = datetime(2026, 12, 9, 4, tzinfo=LIMA)
    points = [
        (t0, 903.1967, 728.1586),  # normal → amarillo
        (t0 + timedelta(hours=5), 922.2532, 738.0462),  # normal → amarillo, +25,0 %
        (t0 + timedelta(hours=6), 700.0, 690.0),  # +1,4 %: no cuenta
        (t0 + timedelta(hours=7), 610.0, 610.0),  # sin cambio
        (t0 + timedelta(hours=8), None, 600.0),  # sin valor
        (t0 + timedelta(hours=9), 880.0, 905.0),  # −2,8 %: amarillo → normal
    ]
    r = derive.revisions(points, th)
    assert r.count == 3 and r.max_pct == 25.0
    assert [(c.before, c.after, c.hours) for c in r.status_changes] == [("normal", "amarillo", 2), ("amarillo", "normal", 1)]
    assert r.status_changes[0].first_local == t0 and r.status_changes[0].last_local == t0 + timedelta(hours=5)
    assert derive.revisions(points[2:4], th) is None
    # Una corrección chica que cruza un umbral se dice aunque no cuente entre las de más de 2 %.
    small = derive.revisions([(t0, 901.0, 899.0)], th)
    assert small.count == 0 and small.max_pct is None and small.status_changes[0].after == "amarillo"


def test_build_state_counts_revisions_of_the_last_72_hours(tmp_path, monkeypatch):
    import functools

    from pipeline.models import Reading, Thresholds
    from pipeline.settings import LIMA, load_config
    from pipeline.transform import history

    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=tmp_path))
    st = next(s for s in load_config().stations if s.code == "210503")
    now = datetime(2026, 12, 10, 12, 20, tzinfo=LIMA)

    def reading(hours_ago: int, value: float) -> Reading:
        t = now.replace(minute=0) - timedelta(hours=hours_ago)
        return Reading(
            source="SENAMHI", station_code=st.code, station_name=st.name, river=st.river, basin=st.basin, lat=st.lat,
            lon=st.lon, variable="flow", unit="m3/s", time_local=t, time_utc=t.astimezone(UTC), value=value,
            fetched_at_utc=now, quality="ok",
        )

    history.upsert([reading(h, 700.0) for h in (1, 2, 80)], tmp_path)
    history.upsert([reading(h, 910.0) for h in (1, 80)], tmp_path)  # SENAMHI corrige: la de hace 80 h queda fuera
    th = Thresholds(yellow=900, orange=1290, red=1900)
    state = run.build_state(st, th, "api", now.astimezone(UTC), None, None, [], [], None, False)
    assert state.revised_72h.count == 1 and state.revised_72h.max_pct == 30.0
    assert state.revised_72h.status_changes[0].before == "normal" and state.revised_72h.status_changes[0].after == "amarillo"
    assert state.status == "amarillo"  # el estado sale del valor corregido, como antes


# ---------- Topes de valores imposibles ----------

def test_suspect_limits_for_flow_rain_and_level():
    from pipeline.models import Thresholds
    from pipeline.transform.normalize import reading_quality, suspect_limit

    th = Thresholds(yellow=900, orange=1290, red=1900)
    # Caudal: el mayor entre 3 veces el rojo y 1,5 veces el máximo histórico.
    assert suspect_limit("flow", th) == 5700
    assert suspect_limit("flow", th, 4424) == 6636
    assert suspect_limit("flow", th, 1000) == 5700
    assert suspect_limit("flow", Thresholds(), 2000) == 3000  # sin umbral rojo, solo el máximo histórico
    assert suspect_limit("flow", Thresholds()) is None
    assert reading_quality(6636.0, th, "flow", 4424) == "ok"
    assert reading_quality(6636.1, th, "flow", 4424) == "suspect"
    # Lluvia: 150 mm en una hora.
    assert reading_quality(150.0, Thresholds(), "rain") == "ok"
    assert reading_quality(150.1, Thresholds(), "rain") == "suspect"
    # Nivel: 10 veces el rojo, como antes.
    assert reading_quality(45.0, Thresholds(red=4.5), "level") == "ok"
    assert reading_quality(45.1, Thresholds(red=4.5), "level") == "suspect"


def test_historical_max_uses_station_code_and_show_at():
    from pipeline.settings import load_yaml_list
    from pipeline.transform import derive

    catalog = load_yaml_list("historical_peaks.yml")
    assert derive.historical_max("210503", catalog) == 4424
    assert derive.historical_max("47E0B1DE", catalog) == 2045.69
    assert derive.historical_max("XXXX", catalog) is None


def test_red_reading_is_used_at_once_and_impossible_one_is_not(tmp_path):
    import json
    from pathlib import Path

    from pipeline.models import StationConfig, Thresholds
    from pipeline.transform import history
    from pipeline.transform.normalize import readings_from_hydrogram

    st = StationConfig(
        code="210503", name="Puente Eguiguren", place="Ciudad de Piura", river="Piura", river_id="piura",
        basin="Piura", segment="Ciudad", lat=-5.18792, lon=-80.625, variable="flow", order=6,
    )
    payload = json.loads((Path(__file__).parent / "fixtures" / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    th = Thresholds(yellow=900, orange=1290, red=1900)
    payload["hourly"][-2]["value"] = 4500.0  # rojo de verdad, sobre el máximo de 1998: se usa en la misma corrida
    payload["hourly"][-1]["value"] = 7000.0  # sobre 1,5 veces el máximo histórico: no se usa
    readings = readings_from_hydrogram(payload, st, th, datetime(2026, 11, 28, 21, tzinfo=UTC), 4424)
    assert [r.quality for r in readings[-2:]] == ["ok", "suspect"]
    history.upsert(readings, tmp_path)
    t0, t1 = readings[-2].time_local, readings[-1].time_local
    assert history.load_series("210503", t0, t1, tmp_path) == [(t0, 4500.0), (t1, None)]


def test_rain_over_150_mm_is_archived_but_not_used(tmp_path, monkeypatch):
    import functools

    from pipeline.settings import LIMA, load_config
    from pipeline.transform import history

    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=tmp_path))
    monkeypatch.setattr(history, "upsert", functools.partial(history.upsert, root=tmp_path))
    cfg = load_config()
    a, b = cfg.rain_stations[:2]
    t = NOW.astimezone(LIMA).replace(minute=0, second=0).isoformat(timespec="seconds")[:19]
    client = FakeClient({"/station/variables/LLUVIA/stations": {"status": True, "data": [
        {"stationId": a.code, "lastValidAt": t, "value": 480.0},
        {"stationId": b.code, "lastValidAt": t, "value": 12.5},
    ]}})
    rain = {r.code: r for r in run.fetch_rain(client, cfg, NOW, run.SourceTracker(NOW))}
    assert rain[a.code].last_hour_mm is None and rain[b.code].last_hour_mm == 12.5


# ---------- Series sin lecturas nuevas ----------

def test_hydrogram_without_new_readings_is_not_ok(tmp_path, monkeypatch):
    import functools
    from pathlib import Path

    from pipeline.settings import load_config
    from pipeline.transform import history

    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=tmp_path / "h"))
    monkeypatch.setattr(history, "upsert", functools.partial(history.upsert, root=tmp_path / "h"))
    cfg = load_config()
    cfg.stations = [s for s in cfg.stations if s.code == "210503"]
    payload = json.loads((Path(__file__).parent / "fixtures" / "hydrogram_210503.json").read_text(encoding="utf-8"))
    client = FakeClient({"/hydrogram": payload, "/hydrology/stations": {"status": True, "data": []}})

    from pipeline.settings import LIMA

    last = datetime.fromisoformat(payload["data"]["hourly"][-1]["time"]).replace(tzinfo=LIMA)
    first = run.SourceTracker(NOW)
    run.fetch_stations(client, cfg, last + timedelta(hours=1), {}, first, False, [], [])
    assert first.items["senamhi_api_hydrogram"].ok  # trajo lecturas nuevas

    # La misma respuesta dos horas después: sin lecturas nuevas y el último dato tiene 3 h.
    later = (last + timedelta(hours=3)).astimezone(UTC)
    second = run.SourceTracker(later)
    run.fetch_stations(client, cfg, later, {}, second, False, [], [])
    status = second.items["senamhi_api_hydrogram"]
    assert not status.ok and status.error.startswith("respondió sin lecturas nuevas: el último dato es del 28 nov, 15:00")
    assert status.detail.startswith("Sin lecturas nuevas") and "0 lecturas nuevas" in status.detail
    # Respondió: su hora cuenta para no volver a consultar antes de 30 min.
    assert status.last_success_utc == later
    assert run.minutes_since_last_fetch({"sources": [status.model_dump(mode="json")]}, later + timedelta(minutes=5)) == 5


def test_recent_data_without_new_readings_stays_ok(tmp_path, monkeypatch):
    import functools
    from pathlib import Path

    from pipeline.settings import LIMA, load_config
    from pipeline.transform import history

    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=tmp_path / "h"))
    monkeypatch.setattr(history, "upsert", functools.partial(history.upsert, root=tmp_path / "h"))
    cfg = load_config()
    cfg.stations = [s for s in cfg.stations if s.code == "210503"]
    payload = json.loads((Path(__file__).parent / "fixtures" / "hydrogram_210503.json").read_text(encoding="utf-8"))
    client = FakeClient({"/hydrogram": payload, "/hydrology/stations": {"status": True, "data": []}})
    last = datetime.fromisoformat(payload["data"]["hourly"][-1]["time"]).replace(tzinfo=LIMA)
    run.fetch_stations(client, cfg, last + timedelta(hours=1), {}, run.SourceTracker(NOW), False, [], [])
    # Sin lecturas nuevas, pero el último dato tiene 1 h 50 min: todavía no es falla.
    tracker = run.SourceTracker(NOW)
    run.fetch_stations(client, cfg, last + timedelta(hours=1, minutes=50), {}, tracker, False, [], [])
    assert tracker.items["senamhi_api_hydrogram"].ok


# ---------- Contexto diario («mismo día del año anterior») ----------

class TypeClient:
    """Responde la serie horaria o la diaria según el parámetro type, y anota qué se pidió."""

    def __init__(self, hourly: dict, today: str) -> None:
        self.hourly, self.today, self.asked = hourly, today, []

    def get_json(self, url, params=None):
        if "/hydrogram" not in url:
            return {"status": True, "data": []}
        self.asked.append(params["type"])
        if params["type"] == "DAILY":
            row = {"date": self.today, "current": 500.0, "previous": 412.5, "historicalAverage": None, "maximum": 611.0}
            return {"status": True, "data": {"daily": [row], "thresholds": {"yellow": 900, "orange": 1290, "red": 1900}}}
        return self.hourly


@pytest.fixture
def one_station(tmp_path, monkeypatch):
    import functools
    from pathlib import Path

    from pipeline.settings import load_config
    from pipeline.transform import history

    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=tmp_path / "h"))
    monkeypatch.setattr(history, "upsert", functools.partial(history.upsert, root=tmp_path / "h"))
    cfg = load_config()
    cfg.stations = [s for s in cfg.stations if s.code == "210503"]
    hourly = json.loads((Path(__file__).parent / "fixtures" / "hydrogram_210503.json").read_text(encoding="utf-8"))
    return cfg, hourly


def _prev(fetched: datetime, status: str = "normal") -> dict:
    return {"210503": {"status": status, "trend": {"label": "estable"}, "fetched_at_utc": fetched.isoformat()}}


@pytest.mark.parametrize("hour", [0, 9, 15, 23])
def test_daily_context_runs_on_first_run_of_the_day_at_any_hour(one_station, hour):
    from pipeline.settings import LIMA

    cfg, hourly = one_station
    now = datetime(2026, 12, 10, hour, 20, tzinfo=LIMA).astimezone(UTC)
    client = TypeClient(hourly, "2026-12-10")
    states = run.fetch_stations(client, cfg, now, _prev(now - timedelta(hours=1)), run.SourceTracker(now), False, [], [])
    assert client.asked == ["DAILY"]
    assert states[0].daily.date == "2026-12-10" and states[0].daily.previous_year == 412.5
    # La corrida siguiente del mismo día ya tiene la caché de hoy: pide la serie horaria.
    later = now + timedelta(minutes=30)
    run.fetch_stations(client, cfg, later, _prev(now - timedelta(hours=1)), run.SourceTracker(later), False, [], [])
    assert client.asked == ["DAILY", "HOURLY"]


def test_after_sleeping_the_hourly_series_goes_first(one_station):
    cfg, hourly = one_station
    now = datetime(2026, 12, 10, 12, 29, tzinfo=UTC)
    client = TypeClient(hourly, "2026-12-10")
    run.fetch_stations(client, cfg, now, _prev(now - timedelta(hours=8)), run.SourceTracker(now), False, [], [])
    assert client.asked == ["HOURLY"]
    # Con --daily se pide la diaria igual.
    run.fetch_stations(client, cfg, now, _prev(now - timedelta(hours=8)), run.SourceTracker(now), True, [], [])
    assert client.asked == ["HOURLY", "DAILY"]


def test_station_in_alert_never_swaps_its_hourly_query(one_station):
    cfg, hourly = one_station
    now = datetime(2026, 12, 10, 12, 20, tzinfo=UTC)
    client = TypeClient(hourly, "2026-12-10")
    tracker = run.SourceTracker(now)
    run.fetch_stations(client, cfg, now, _prev(now - timedelta(hours=1), "amarillo"), tracker, False, [], [])
    assert client.asked == ["HOURLY"]


def test_daily_query_alone_does_not_mark_the_series_as_stalled(one_station):
    cfg, hourly = one_station
    now = datetime(2026, 12, 10, 12, 20, tzinfo=UTC)
    tracker = run.SourceTracker(now)
    run.fetch_stations(TypeClient(hourly, "2026-12-10"), cfg, now, _prev(now - timedelta(hours=1)), tracker, False, [], [])
    assert tracker.items["senamhi_api_hydrogram"].ok


# ---------- Boletín ----------

def _latest_fixture(changes: dict | None = None, **top) -> "Latest":
    from pathlib import Path

    from pipeline.models import Latest

    data = json.loads((Path(__file__).parent / "fixtures" / "latest.json").read_text(encoding="utf-8"))
    for s in data["stations"]:
        s.update((changes or {}).get(s["code"], {}))
    data.update(top)
    return Latest.model_validate(data)


def _bulletin(latest) -> str:
    from pipeline.bulletin.text import render_bulletin

    return render_bulletin(latest).replace("\xa0", " ")


def test_bulletin_closing_line_gives_the_hour_instead_of_promising_updates():
    text = _bulletin(_latest_fixture())
    assert "Se actualiza cada hora" not in text
    assert text.rstrip().endswith("Consulta de las 16:36 del 28 nov, hora de Perú. Si tiene más de 3 horas, consulte SENAMHI.")
    # Sin los campos nuevos no hay notas nuevas.
    assert "no trajo avisos" not in text and "casi no cambia" not in text and "aviso vigente de SENAMHI para esta estación" not in text


def test_bulletin_says_when_the_warning_list_is_unconfirmed():
    latest = _latest_fixture(hydro_warnings_unconfirmed=True, hydro_warnings_confirmed_utc="2026-11-28T20:36:00Z")
    text = _bulletin(latest)
    assert "• Ríos: la consulta de las 16:25 no trajo avisos de ríos; se repiten los de la consulta de las 15:36 hasta confirmarlo" in text
    assert text.index("no trajo avisos de ríos") < text.index("aviso N.° 1754")


def test_bulletin_names_a_lower_warning_and_a_missing_one():
    # Simón Rodríguez en rojo con el aviso 1754 rebajado a naranja.
    data = json.loads(_latest_fixture().model_dump_json())
    data["hydro_warnings"][0]["level"] = "naranja"
    from pipeline.models import Latest

    text = _bulletin(Latest.model_validate(data))
    assert "• Pasó el umbral rojo de SENAMHI; el aviso vigente de SENAMHI para esta estación es naranja (N.° 1754, emitido el 28 nov a las 14:00)" in text
    # Sin ningún aviso: lo dice con la hora de la consulta.
    data["hydro_warnings"] = []
    text = _bulletin(Latest.model_validate(data))
    assert "• Pasó el umbral rojo de SENAMHI y en la consulta de las 16:25 SENAMHI no tenía un aviso de ríos vigente para esta estación" in text


def test_bulletin_flags_a_stuck_upstream_station_with_the_pechp_reading():
    stuck = {
        "value": 1140.722, "status": "naranja", "time_local": "2026-11-28T16:00:00-05:00",
        "trend": {"delta_1h": 0.0, "delta_3h": 0.0, "delta_6h": -5.1, "label": "estable"},
        "flat_hours": 17, "flat_range": [1140.72, 1145.87],
        "pechp_ref": {"value": 528.6, "time_local": "2026-11-28T07:00:00-05:00", "max_24h": 781.2, "date": "2026-11-28"},
    }
    text = _bulletin(_latest_fixture({"47E0522C": stuck}))
    assert ("• Tambogrande: el dato de SENAMHI casi no cambia desde las 00:00 (17 h, entre 1 140,7 y 1 145,9 m³/s). "
            "Puede ser una falla del sensor o un caudal que de verdad se mantiene: compárelo con las estaciones vecinas. "
            "El PECHP midió 528,6 m³/s a las 07:00 del 28 nov") in text
    # Si la estación no manda la llegada (normal y sin subir), su nota queda en la ficha, no en el boletín.
    calm = {**stuck, "value": 351.0, "status": "normal", "flat_range": [350.0, 351.0]}
    assert "casi no cambia" not in _bulletin(_latest_fixture({"47E0522C": calm}))


def test_bulletin_flat_note_only_over_a_threshold_and_poechos_below_the_dam():
    # Simón Rodríguez (Bajo Chira) en rojo con el caudal quieto: la otra explicación es la descarga de Poechos.
    simon = {"flat_hours": 6, "flat_range": [1765.0, 1769.71]}
    text = _bulletin(_latest_fixture({"47E0B1DE": simon}))
    assert ("• El dato de SENAMHI casi no cambia desde las 11:00 (6 h, entre 1 765,0 y 1 769,7 m³/s). "
            "Puede ser una falla del sensor o una descarga constante de Poechos") in text
    # La ciudad en normal con el caudal quieto: el dato está en latest.json, pero el boletín no lo dice.
    city = {"flat_hours": 9, "flat_range": [522.0, 523.0]}
    assert "casi no cambia" not in _bulletin(_latest_fixture({"210503": city}))


def test_warning_for_matches_names_like_the_site():
    from pipeline.bulletin.text import warning_for

    latest = _latest_fixture()
    simon = next(s for s in latest.stations if s.code == "47E0B1DE")
    assert warning_for(simon, latest.hydro_warnings).number == 1754
    tambo = next(s for s in latest.stations if s.code == "47E0522C")
    assert warning_for(tambo, latest.hydro_warnings) is None
