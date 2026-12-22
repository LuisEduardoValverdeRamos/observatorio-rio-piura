"""rain_warning_areas en latest.json (D61), sin red: los latest.json anteriores, la regla de actualización, la caché de
cada mapa (una consulta por mapa) y el fallo de la fuente. El mapa es la respuesta real recortada de
tests/fixtures/aviso_lluvia_519_2.json (ver test_rain_districts.py)."""

from __future__ import annotations

import copy
import gzip
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pipeline import run
from pipeline.client import FetchError
from pipeline.models import Latest, RainMapArea, RainWarningDay, WarningMap, WeatherWarning
from pipeline.transform import rain_districts as rd

FIXTURES = Path(__file__).parent / "fixtures"
NOW = datetime(2026, 12, 15, 21, 58, tzinfo=UTC)  # 16:58 del 15 dic en Lima
TITLE_519 = "PRECIPITACIONES EN LA COSTA Y SIERRA NORTE Y CENTRO (ACTUALIZACIÓN DEL AVISO 515)"
TITLE_515 = "PRECIPITACIONES EN LA COSTA Y SIERRA NORTE Y CENTRO"


def payload(warning: int, number: int, day: str) -> dict:
    """La respuesta real, como si fuera el mapa number del aviso warning para el día day."""
    data = json.loads((FIXTURES / "aviso_lluvia_519_2.json").read_text(encoding="utf-8"))
    for f in data["features"]:
        f["properties"].update(nro_aviso=warning, nro_mapa=number, fech_ini=f"{day}T05:00:00Z")
    return data


def warning(number: int, days: list[str], title: str = TITLE_515, level: int = 4) -> WeatherWarning:
    return WeatherWarning(
        id=29000 + number, number=number, title=title, description="", level="Extrema", level_code=level,
        start="", end="", published="", points=["Bajo Piura (Catacaos)"], source="SENAMHI",
        maps=[WarningMap(number=i, date=d, viewparams=f"qry:{number}_{i}_2026") for i, d in enumerate(days, 1)],
    )


class MapClient:
    """Responde a la capa g_aviso según viewparams y anota cada consulta."""

    def __init__(self, answers: dict[str, object] | None = None, default: object = None) -> None:
        self.answers, self.default, self.calls = answers or {}, default, []

    def get_json(self, url, params=None):
        assert "g_aviso" in url
        self.calls.append(params["viewparams"])
        answer = copy.deepcopy(self.answers.get(params["viewparams"], self.default))
        if isinstance(answer, Exception):
            raise answer
        if answer is None:
            raise AssertionError(f"consulta no prevista: {params['viewparams']}")
        return answer


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def previous_with(days: list[RainWarningDay]) -> dict:
    """Lo que la corrida deja en latest.json para la siguiente."""
    return {"rain_warning_areas": [d.model_dump(mode="json") for d in days]}


# ---------- latest.json anteriores ----------

@pytest.mark.parametrize("name", ["latest.json", "latest_2026-12-13.json"])
def test_old_latest_has_no_rain_areas_and_asks_for_nothing(name, tracker):
    data = json.loads((FIXTURES / name).read_text(encoding="utf-8"))
    latest = Latest.model_validate(data)
    assert latest.rain_warning_areas is None and all(w.maps == [] for w in latest.weather_warnings)
    # Sus avisos, conservados en una corrida, no tienen mapas: días vacíos, sin consultar nada.
    client = MapClient()
    assert run.fetch_rain_warning_areas(client, NOW, tracker, data, latest.weather_warnings) == [] and client.calls == []
    assert run.kept_rain_areas(data, NOW) is None


# ---------- Días, actualización y peso ----------

def test_update_replaces_the_original_only_on_the_days_it_covers(tracker):
    old = warning(515, ["2026-12-15", "2026-12-16", "2026-12-17"])
    new = warning(519, ["2026-12-16", "2026-12-17"], TITLE_519)
    answers = {"qry:515_1_2026": payload(515, 1, "2026-12-15")}
    answers |= {f"qry:519_{i}_2026": payload(519, i, d) for i, d in enumerate(["2026-12-16", "2026-12-17"], 1)}
    client = MapClient(answers)
    days = run.fetch_rain_warning_areas(client, NOW, tracker, {}, [old, new])
    assert sorted(client.calls) == ["qry:515_1_2026", "qry:519_1_2026", "qry:519_2_2026"]  # 515_2 y 515_3 no se piden
    assert [(d.date, [w.number for w in d.warnings]) for d in days] == [
        ("2026-12-15", [515]), ("2026-12-16", [519]), ("2026-12-17", [519])
    ]
    assert days[1].warnings[0].title == TITLE_519 and days[1].warnings[0].level == 4
    assert days[1].districts["200105"].model_dump() == {"level": 4, "share": 1.0}
    assert days[1].districts["200801"].level == 4 and abs(days[1].districts["200801"].share - 0.4) < 0.02  # Sechura
    assert days[1].places["pedregal-grande"] == 4 and days[1].pending == []


def test_past_maps_and_other_warnings_are_left_out(tracker):
    rain = warning(519, ["2026-12-13", "2026-12-14", "2026-12-15"], TITLE_519)
    heat = warning(516, ["2026-12-15"], "INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA")
    client = MapClient({"qry:519_2_2026": payload(519, 2, "2026-12-14"), "qry:519_3_2026": payload(519, 3, "2026-12-15")})
    days = run.fetch_rain_warning_areas(client, NOW, tracker, {}, [rain, heat])
    # El mapa de ayer se pide por si la API diera el día corrido; el de anteayer y el de calor, no.
    assert sorted(client.calls) == ["qry:519_2_2026", "qry:519_3_2026"]
    assert [d.date for d in days] == ["2026-12-15"]


def test_rain_warning_areas_weigh_little(tracker):
    """Con el mapa real en los tres días del aviso 519, el campo pesa menos de 3 KB comprimido."""
    dates = ["2026-12-15", "2026-12-16", "2026-12-17"]
    client = MapClient({f"qry:519_{i}_2026": payload(519, i, d) for i, d in enumerate(dates, 1)})
    days = run.fetch_rain_warning_areas(client, NOW, tracker, {}, [warning(519, dates, TITLE_519)])
    assert [d.date for d in days] == dates
    text = json.dumps([d.model_dump(mode="json") for d in days], ensure_ascii=False, separators=(",", ":"))
    assert len(gzip.compress(text.encode("utf-8"))) < 3000


# ---------- Caché ----------

def test_a_map_already_downloaded_is_not_requested_again(tracker, tmp_path):
    w = warning(519, ["2026-12-16"], TITLE_519)
    first = MapClient({"qry:519_1_2026": payload(519, 1, "2026-12-16")})
    days = run.fetch_rain_warning_areas(first, NOW, tracker, {}, [w])
    assert first.calls == ["qry:519_1_2026"]
    text = (tmp_path / "avisos" / "lluvia" / "2026_519_1.json").read_text(encoding="utf-8")
    assert "respons" not in text and "coordinates" not in text
    assert RainMapArea.model_validate_json(text).date == "2026-12-16"
    status = tracker.items[run.RAIN_AREAS_SOURCE]
    assert status.ok and status.detail == "1 mapa del aviso 519: 1 consultado, 0 en caché"

    later = MapClient()
    again = run.fetch_rain_warning_areas(later, NOW + timedelta(hours=1), tracker, previous_with(days), [w])
    assert later.calls == [] and again == days
    assert tracker.items[run.RAIN_AREAS_SOURCE].detail == "1 mapa del aviso 519: 0 consultados, 1 en caché"
    # Sin conexión (--offline) también sale de la caché.
    assert run.fetch_rain_warning_areas(None, NOW, tracker, {}, [w]) == days


def test_a_new_grid_recomputes_the_map(tracker, monkeypatch):
    w = warning(519, ["2026-12-16"], TITLE_519)
    client = MapClient({"qry:519_1_2026": payload(519, 1, "2026-12-16")})
    run.fetch_rain_warning_areas(client, NOW, tracker, {}, [w])
    monkeypatch.setattr(rd, "grid_version", lambda: "otra")
    monkeypatch.setattr(rd, "build_grid", lambda: rd.Grid(version="otra", districts={}, places={}))
    run.fetch_rain_warning_areas(client, NOW + timedelta(hours=1), tracker, {}, [w])
    assert client.calls == ["qry:519_1_2026", "qry:519_1_2026"]


def test_an_empty_answer_is_accepted_after_a_second_one(tracker):
    w = warning(519, ["2026-12-16"], TITLE_519)
    client = MapClient(default={"type": "FeatureCollection", "features": []})
    first = run.fetch_rain_warning_areas(client, NOW, tracker, {}, [w])
    assert first[0].pending == [519] and first[0].districts == {}
    assert "se confirma en la próxima corrida" in tracker.items[run.RAIN_AREAS_SOURCE].detail
    second = run.fetch_rain_warning_areas(client, NOW + timedelta(hours=1), tracker, previous_with(first), [w])
    assert second[0].pending == [] and second[0].districts == {} and [x.number for x in second[0].warnings] == [519]
    run.fetch_rain_warning_areas(client, NOW + timedelta(hours=2), tracker, previous_with(second), [w])
    assert client.calls == ["qry:519_1_2026"] * 2


# ---------- Fallo de la fuente ----------

def test_failed_map_is_pending_and_retried_once_per_run(tracker):
    w = warning(519, ["2026-12-16", "2026-12-17"], TITLE_519)
    down = MapClient(default=FetchError("HTTP 503"))
    days = run.fetch_rain_warning_areas(down, NOW, tracker, {}, [w])
    assert down.calls == ["qry:519_1_2026", "qry:519_2_2026"]
    assert [(d.date, d.pending, d.districts) for d in days] == [("2026-12-16", [519], {}), ("2026-12-17", [519], {})]
    status = tracker.items[run.RAIN_AREAS_SOURCE]
    assert not status.ok and "HTTP 503" in status.error and "se reintenta" in status.detail

    up = MapClient({f"qry:519_{i}_2026": payload(519, i, d) for i, d in enumerate(["2026-12-16", "2026-12-17"], 1)})
    fixed = run.fetch_rain_warning_areas(up, NOW + timedelta(hours=1), tracker, previous_with(days), [w])
    assert len(up.calls) == 2 and all(not d.pending and len(d.districts) == 65 for d in fixed)
    assert tracker.items[run.RAIN_AREAS_SOURCE].ok


def test_failed_update_keeps_the_previous_day(tracker):
    """Sale una actualización y su mapa no baja: el día conserva lo de la corrida anterior, con el aviso en pending."""
    old = warning(515, ["2026-12-16"])
    before = run.fetch_rain_warning_areas(MapClient({"qry:515_1_2026": payload(515, 1, "2026-12-16")}), NOW, tracker, {}, [old])
    new = warning(519, ["2026-12-16"], TITLE_519)
    down = MapClient(default=FetchError("HTTP 503"))
    after = run.fetch_rain_warning_areas(down, NOW + timedelta(hours=1), tracker, previous_with(before), [old, new])
    assert down.calls == ["qry:519_1_2026"]
    assert after[0].pending == [519] and [x.number for x in after[0].warnings] == [515]
    assert after[0].districts == before[0].districts


def test_unexpected_error_keeps_previous_days(tracker):
    """Un error inesperado en todo el cálculo (run.safely) deja los días de la corrida anterior, de hoy en adelante."""
    previous = previous_with([
        RainWarningDay(date="2026-12-14", warnings=[], districts={}, places={}),
        RainWarningDay(date="2026-12-16", warnings=[], districts={}, places={"piura": 4}),
    ])

    def broken():
        raise KeyError("rara")

    kept = run.safely(tracker, run.RAIN_AREAS_SOURCE, run.kept_rain_areas(previous, NOW), broken)
    assert [d.date for d in kept] == ["2026-12-16"]  # el día que ya pasó no se conserva
    assert not tracker.items[run.RAIN_AREAS_SOURCE].ok


# ---------- D80: el nivel de cada aviso en Piura ----------

def test_each_warning_says_its_highest_level_in_piura(tracker):
    """piura_level: el nivel más alto que cada aviso da a algún distrito de Piura ese día, con sus propios mapas (el nivel
    del aviso es el del país: el 529 era 3 y en Piura marcaba 2). None si le falta el mapa de ese día."""
    rain = warning(519, ["2026-12-16", "2026-12-17"], TITLE_519)
    other = warning(520, ["2026-12-16"], "PRECIPITACIONES EN LA SIERRA NORTE", level=3)
    low = payload(520, 1, "2026-12-16")
    for f in low["features"]:
        f["properties"]["nivel"] = "Nivel 2"
    client = MapClient({"qry:519_1_2026": payload(519, 1, "2026-12-16"), "qry:519_2_2026": FetchError("HTTP 503"), "qry:520_1_2026": low})
    days = run.fetch_rain_warning_areas(client, NOW, tracker, {}, [rain, other])
    by = {(d.date, w.number): w for d in days for w in d.warnings}
    # Dos avisos el mismo día: cada uno con su nivel en Piura, no el del día combinado.
    assert by[("2026-12-16", 519)].piura_level == 4 and by[("2026-12-16", 520)].piura_level == 2
    assert by[("2026-12-16", 520)].level == 3
    # Sin el mapa del 17: no se sabe.
    assert by[("2026-12-17", 519)].piura_level is None and days[1].pending == [519]
