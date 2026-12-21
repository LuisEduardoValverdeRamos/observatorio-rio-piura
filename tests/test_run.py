"""Orquestador: fuentes con respuestas raras, sin consultar ningún servidor."""

from __future__ import annotations

import functools
import json
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
import yaml

from pipeline import run, settings
from pipeline.client import FetchError
from pipeline.models import Action, Contact, RainDay, RainDayStation, Reading, Thresholds
from pipeline.settings import LIMA, load_config, load_yaml_list
from pipeline.transform import history
from pipeline.transform.normalize import readings_from_hydrogram, thresholds_from_api

FIXTURES = Path(__file__).parent / "fixtures"
NOW = datetime(2026, 12, 4, 15, 20, tzinfo=UTC)


class FakeClient:
    """Responde según un fragmento de la URL; si no hay respuesta prevista, la prueba falla."""

    def __init__(self, responses: dict[str, object]) -> None:
        self.responses = responses

    def _answer(self, url: str):
        for fragment, answer in self.responses.items():
            if fragment in url:
                if isinstance(answer, Exception):
                    raise answer
                return answer
        raise AssertionError(f"consulta no prevista: {url}")

    def get_json(self, url, params=None):
        return self._answer(url)

    def get_text(self, url, params=None):
        return self._answer(url)


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    return run.SourceTracker(NOW)


@pytest.fixture
def history_root(tmp_path, monkeypatch):
    root = tmp_path / "history"
    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=root))
    monkeypatch.setattr(history, "upsert", functools.partial(history.upsert, root=root))
    return root


def test_record_failure_traces_only_data_errors(tracker, caplog):
    try:
        raise FetchError("sin respuesta")
    except FetchError as exc:
        run.record_failure(tracker, "red", exc)
    try:
        {}["code"]
    except KeyError as exc:
        run.record_failure(tracker, "datos", exc)
    assert [r.getMessage() for r in caplog.records if r.exc_info] == ["Fuente datos: error inesperado"]
    assert tracker.items["red"].error == "sin respuesta"
    assert tracker.items["datos"].error.startswith("error inesperado: KeyError")


def test_one_station_failing_does_not_stop_the_others(tracker, history_root):
    cfg = load_config()
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))
    client = FakeClient({
        "/stations/210503/hydrogram": payload,
        "/hydrogram": FetchError("HTTP 500"),
        "/hydrology/stations": {"status": True, "data": [{"sin": "code"}]},
    })

    states = run.fetch_stations(client, cfg, NOW, {}, tracker, False, [], [])

    assert len(states) == len(cfg.stations)
    city = next(s for s in states if s.code == "210503")
    assert not city.from_cache and city.fetched_at_utc == NOW and city.thresholds_source == "api"
    assert all(s.from_cache for s in states if s.code != "210503")
    hydro = tracker.items["senamhi_api_hydrogram"]
    assert hydro.ok and hydro.detail.startswith(f"1/{len(cfg.stations)} ") and "210503" not in hydro.error
    assert not tracker.items["senamhi_api_stations"].ok


def test_stale_reading_keeps_value_but_not_trend_or_arrival(history_root):
    station = next(s for s in load_config().stations if s.code == "47E0415A")
    t0 = datetime(2026, 12, 4, 6, tzinfo=LIMA)
    history.upsert([
        Reading(
            source="SENAMHI", station_code=station.code, station_name=station.name, river=station.river,
            basin=station.basin, lat=station.lat, lon=station.lon, variable="flow", unit="m3/s",
            time_local=t0 - timedelta(hours=h), time_utc=(t0 - timedelta(hours=h)).astimezone(UTC),
            value=160.0 - 10 * h, fetched_at_utc=NOW, quality="ok",
        )
        for h in range(7)
    ])
    links = load_yaml_list("transit.yml")
    th = Thresholds(yellow=300, orange=450, red=600)

    def state(after: timedelta):
        return run.build_state(station, th, "api", (t0 + after).astimezone(UTC), None, None, [], links, None, False)

    fresh, stale = state(timedelta(hours=2, minutes=59)), state(timedelta(hours=3, minutes=1))
    assert fresh.quality == "ok" and fresh.trend.label == "subiendo" and fresh.trend.delta_6h == 60
    assert fresh.downstream and fresh.downstream[0].eta_from_local == t0 + timedelta(hours=10)
    assert stale.quality == "stale" and stale.value == fresh.value == 160 and stale.age_minutes == 181
    assert stale.trend.label is None and all(link.eta_from_local is None for link in stale.downstream)
    assert stale.status == "normal" and stale.next_threshold == "yellow"


def test_pechp_keeps_archived_report_when_listing_is_odd(tmp_path, monkeypatch, tracker):
    archive = tmp_path / "pechp"
    archive.mkdir()
    shutil.copy(FIXTURES / "pechp_2026-11-27.csv", archive / "2026-11-27.csv")
    monkeypatch.setattr(run, "PECHP_DIR", archive)
    client = FakeClient({"/datosh/data/": [{"sin_fkey": "2026-12-04"}]})

    report = run.fetch_pechp(client, NOW, tracker)

    assert report is not None and report.date == "2026-11-27"
    status = tracker.items["pechp_csv"]
    assert not status.ok and "KeyError" in status.error


def test_rain_keeps_archive_when_rows_are_odd(tracker, history_root):
    cfg = load_config()
    st = cfg.rain_stations[0]
    t = NOW.astimezone(LIMA).replace(minute=0, second=0) - timedelta(hours=2)
    history.upsert([
        Reading(
            source="SENAMHI", station_code=st.code, station_name=st.name, river="", basin=st.basin,
            lat=st.lat, lon=st.lon, variable="rain", unit="mm", time_local=t, time_utc=t.astimezone(UTC),
            value=3.5, fetched_at_utc=NOW, quality="ok",
        )
    ])
    client = FakeClient({"/station/variables/LLUVIA/stations": {"status": True, "data": [{"sin": "stationId"}]}})

    rain = {r.code: r for r in run.fetch_rain(client, cfg, NOW, tracker)}

    assert len(rain) == len(cfg.rain_stations)
    assert rain[st.code].last_hour_mm == 3.5 and rain[st.code].quality == "ok"
    assert not tracker.items["senamhi_api_lluvia"].ok


def test_rain_now_carries_the_last_24_hours_with_gaps(tracker, history_root):
    cfg = load_config()
    st = cfg.rain_stations[0]
    end = NOW.astimezone(LIMA).replace(minute=0, second=0, microsecond=0)  # 10:00 de Lima

    def reading(hours_before: int, value: float | None) -> Reading:
        t = end - timedelta(hours=hours_before)
        return Reading(
            source="SENAMHI", station_code=st.code, station_name=st.name, river="", basin=st.basin,
            lat=st.lat, lon=st.lon, variable="rain", unit="mm", time_local=t, time_utc=t.astimezone(UTC),
            value=value, fetched_at_utc=NOW, quality="ok" if value is not None else "missing",
        )

    # 30 horas antes queda fuera; 23 horas antes es la primera; sin lecturas de 20 a 5 horas antes (la noche).
    history.upsert([reading(30, 9.0), reading(23, 0.4), reading(22, 1.3), reading(21, None),
                    reading(4, 0.0), reading(1, 2.3), reading(0, 0.1)])

    rain = {r.code: r for r in run.fetch_rain(None, cfg, NOW, tracker)}

    series = rain[st.code].series_24h
    assert len(series) == 24
    assert series[0] == ("2026-12-03T11:00", 0.4) and series[1] == ("2026-12-03T12:00", 1.3)
    assert series[-1] == ("2026-12-04T10:00", 0.1) and series[-2] == ("2026-12-04T09:00", 2.3)
    # Hora sin valor y horas que no están en el archivo: None, para mostrar el hueco.
    assert series[2] == ("2026-12-03T13:00", None)
    assert [v for _, v in series[3:19]] == [None] * 16
    assert series[19] == ("2026-12-04T06:00", 0.0)
    # El acumulado sigue sumando las mismas horas con dato.
    assert rain[st.code].sum_24h_mm == 4.1 and rain[st.code].hours_24h == 5
    # Una estación sin nada archivado: 24 horas vacías.
    other = rain[cfg.rain_stations[1].code]
    assert len(other.series_24h) == 24 and all(v is None for _, v in other.series_24h)
    # Un latest.json viejo, sin el campo, se sigue leyendo.
    old = rain[st.code].model_dump(mode="json")
    del old["series_24h"]
    assert run.RainNow.model_validate(old).series_24h == []


def test_rain_day_keeps_cache_when_values_are_odd(tmp_path, monkeypatch, tracker):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    saved = RainDay(
        date="2026-12-02",
        stations=[RainDayStation(code="1", name="CHULUCANAS", district="CHULUCANAS", value_mm=12.0)],
        reporting=1,
        source="SENAMHI",
    )
    (tmp_path / "rain_day.json").write_text(saved.model_dump_json(), encoding="utf-8")
    odd = {"status": True, "data": {"stations": [{"code": "2", "name": "MORROPON", "value": "S/D"}]}}
    client = FakeClient({"/meteorology/observations": odd})

    day = run.fetch_rain_day(client, NOW, tracker)

    assert day is not None and day.date == "2026-12-02"
    status = tracker.items["senamhi_api_lluvia_diaria"]
    assert not status.ok and "ValueError" in status.error


def test_minutes_since_last_fetch():
    status = {"sources": [
        {"source": "pechp_csv", "last_success_utc": "2026-12-04T15:15:00Z"},
        {"source": "senamhi_api_hydrogram", "last_success_utc": "2026-12-04T15:05:00Z"},
    ]}
    assert run.minutes_since_last_fetch(status, NOW) == 15
    assert run.minutes_since_last_fetch({"sources": [{"source": "senamhi_api_hydrogram", "last_success_utc": None}]}, NOW) is None
    assert run.minutes_since_last_fetch(None, NOW) is None
    assert run.minutes_since_last_fetch([], NOW) is None


class NoNetwork:
    def __init__(self, *args, **kwargs) -> None:
        raise AssertionError("no debía consultar")


def _status_file(path: Path, minutes_ago: int) -> None:
    when = (datetime.now(UTC) - timedelta(minutes=minutes_ago)).isoformat()
    source = {"source": "senamhi_api_hydrogram", "ok": True, "last_attempt_utc": when, "last_success_utc": when}
    path.write_text(json.dumps({"generated_at_utc": when, "sources": [source]}), encoding="utf-8")


def test_recent_fetch_ends_run_without_consulting_or_writing(tmp_path, monkeypatch):
    status = tmp_path / "status.json"
    _status_file(status, 5)
    monkeypatch.setattr(run, "STATUS_PATH", status)
    monkeypatch.setattr(run, "LATEST_PATH", tmp_path / "latest.json")
    monkeypatch.setattr(run, "Client", NoNetwork)

    assert run.main([]) == 0
    assert [p.name for p in tmp_path.iterdir()] == ["status.json"]
    with pytest.raises(AssertionError, match="no debía consultar"):
        run.main(["--force"])


@pytest.mark.parametrize("minutes_ago", [45, -90])
def test_old_or_future_fetch_does_not_block(tmp_path, monkeypatch, minutes_ago):
    status = tmp_path / "status.json"
    _status_file(status, minutes_ago)
    monkeypatch.setattr(run, "STATUS_PATH", status)
    monkeypatch.setattr(run, "LATEST_PATH", tmp_path / "latest.json")
    monkeypatch.setattr(run, "Client", NoNetwork)
    with pytest.raises(AssertionError, match="no debía consultar"):
        run.main([])


def test_offline_recomputes_as_of_last_run_and_is_repeatable(tmp_path, monkeypatch, history_root):
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    station = next(s for s in load_config().stations if s.code == "210503")
    history.upsert(readings_from_hydrogram(payload, station, thresholds_from_api(payload), NOW))
    latest = tmp_path / "latest.json"
    shutil.copy(FIXTURES / "latest.json", latest)
    previous = json.loads(latest.read_text(encoding="utf-8"))
    for name, path in {
        "LATEST_PATH": latest, "STATUS_PATH": tmp_path / "status.json", "SEASON_PATH": tmp_path / "season.json",
        "BULLETIN_TXT": tmp_path / "boletin.txt", "CACHE_DIR": tmp_path / "cache", "PECHP_DIR": tmp_path / "pechp",
        "AVISOS_DIR": tmp_path / "avisos", "STORY_PNG": tmp_path / "rio-corredor.png",
    }.items():
        monkeypatch.setattr(run, name, path)
    monkeypatch.setattr(run, "render_png", lambda latest, path: None)
    # La tarjeta del río (D69) se escribe aquí, no en data/: sin esto, correr los tests la reescribía con otra dirección.
    monkeypatch.setattr(run, "render_story", lambda path, url: None)
    monkeypatch.setattr(run, "Client", NoNetwork)

    assert run.main(["--offline"]) == 0
    first = latest.read_bytes()
    assert run.main(["--offline"]) == 0
    assert latest.read_bytes() == first

    result = json.loads(first)
    assert result["generated_at_utc"] == previous["generated_at_utc"]
    assert result["sources"] == previous["sources"]
    city = next(s for s in result["stations"] if s["code"] == "210503")
    assert city["time_local"] == "2026-11-28T15:00:00-05:00" and city["quality"] == "ok"
    assert city["age_minutes"] == 96  # 16:36 menos 15:00, a la hora de la corrida original


def test_bulletin_error_does_not_stop_the_run(tmp_path, monkeypatch, history_root):
    # D77 (auditoría B4): un error al armar el boletín dejaba la corrida en falla y actualizar_local.ps1 no subía nada.
    latest = tmp_path / "latest.json"
    shutil.copy(FIXTURES / "latest.json", latest)
    bulletin = tmp_path / "boletin.txt"
    bulletin.write_text("boletín anterior\n", encoding="utf-8")
    for name, path in {
        "LATEST_PATH": latest, "STATUS_PATH": tmp_path / "status.json", "SEASON_PATH": tmp_path / "season.json",
        "BULLETIN_TXT": bulletin, "CACHE_DIR": tmp_path / "cache", "PECHP_DIR": tmp_path / "pechp",
        "AVISOS_DIR": tmp_path / "avisos", "STORY_PNG": tmp_path / "rio-corredor.png",
    }.items():
        monkeypatch.setattr(run, name, path)
    monkeypatch.setattr(run, "render_story", lambda path, url: None)
    monkeypatch.setattr(run, "Client", NoNetwork)
    reached = []

    def broken(latest):
        raise ValueError("dato raro")

    monkeypatch.setattr(run, "render_bulletin", broken)
    monkeypatch.setattr(run, "render_png", lambda latest, path: reached.append("imagen"))
    assert run.main(["--offline"]) == 0
    # latest.json se escribió antes; la corrida siguió con la imagen y el boletín anterior quedó.
    assert json.loads(latest.read_text(encoding="utf-8"))["stations"] and reached == ["imagen"]
    assert bulletin.read_text(encoding="utf-8") == "boletín anterior\n"


def test_broken_display_yaml_keeps_previous_list(tmp_path, monkeypatch):
    # El error del 4-dic: dos puntos sin comillas dentro de un texto.
    (tmp_path / "contacts.yml").write_text('- number: "119"\n  label: Mensajes de voz: marque 1\n', encoding="utf-8")
    monkeypatch.setattr(settings, "CONFIG_DIR", tmp_path)
    previous = [{"number": "115", "label": "Bomberos", "source": "MININTER", "url": "https://www.gob.pe"}]
    assert run.display_list("contacts.yml", previous) == previous


def test_config_files_parse_and_match_their_models():
    config = Path(settings.CONFIG_DIR)
    for path in sorted(config.glob("*.yml")):
        assert yaml.safe_load(path.read_text(encoding="utf-8")) is not None, path.name
    for item in settings.load_yaml_list("contacts.yml"):
        Contact.model_validate(item)
    for item in settings.load_yaml_list("actions.yml"):
        Action.model_validate(item)


def test_pechp_tolerates_short_rows():
    from pipeline.sources import pechp

    text = (FIXTURES / "pechp_2026-11-27.csv").read_text(encoding="utf-8")
    cut = text + '27/11/2026,"RÍO PIURA"\n27/11/2026\n'
    assert pechp.is_valid(cut)
    assert len(pechp.parse(cut)) == len(pechp.parse(text))
    assert not pechp.is_valid("FECHA,CUENCA,ESTACION,UNIDAD_MEDIDA\n27/11/2026\n")
