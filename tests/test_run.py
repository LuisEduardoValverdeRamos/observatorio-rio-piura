"""Orquestador: fuentes con respuestas raras, sin consultar ningún servidor."""

from __future__ import annotations

import functools
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pipeline import run
from pipeline.models import RainDay, RainDayStation, Reading
from pipeline.settings import LIMA, load_config
from pipeline.transform import history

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


def test_pechp_tolerates_short_rows():
    from pipeline.sources import pechp

    text = (FIXTURES / "pechp_2026-11-27.csv").read_text(encoding="utf-8")
    cut = text + '27/11/2026,"RÍO PIURA"\n27/11/2026\n'
    assert pechp.is_valid(cut)
    assert len(pechp.parse(cut)) == len(pechp.parse(text))
    assert not pechp.is_valid("FECHA,CUENCA,ESTACION,UNIDAD_MEDIDA\n27/11/2026\n")
