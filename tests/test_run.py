"""Orquestador: fuentes con respuestas raras, sin consultar ningún servidor."""

from __future__ import annotations

import functools
import json
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pipeline import run
from pipeline.client import FetchError
from pipeline.models import RainDay, RainDayStation, Reading
from pipeline.settings import LIMA, load_config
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
        "AVISOS_DIR": tmp_path / "avisos",
    }.items():
        monkeypatch.setattr(run, name, path)
    monkeypatch.setattr(run, "render_png", lambda latest, path: None)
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


def test_pechp_tolerates_short_rows():
    from pipeline.sources import pechp

    text = (FIXTURES / "pechp_2026-11-27.csv").read_text(encoding="utf-8")
    cut = text + '27/11/2026,"RÍO PIURA"\n27/11/2026\n'
    assert pechp.is_valid(cut)
    assert len(pechp.parse(cut)) == len(pechp.parse(text))
    assert not pechp.is_valid("FECHA,CUENCA,ESTACION,UNIDAD_MEDIDA\n27/11/2026\n")
