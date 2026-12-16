"""Archivo de la lluvia diaria por estación (data/rain_days.json) y su siembra desde el historial de git."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta

import pytest

from pipeline import rain_days, seed_rain_days
from pipeline.models import RainDay, RainDayStation

NOW = datetime(2026, 12, 16, 15, 20, 6, tzinfo=UTC)
MORROPON = "P-5.1947_-79.9711"


def _day(when: str, *stations: tuple[str, float]) -> RainDay:
    return RainDay(
        date=when,
        stations=[RainDayStation(code=c, name="", district="", value_mm=v) for c, v in stations],
        reporting=len(stations),
        source="SENAMHI, observaciones diarias de precipitación",
    )


def _doc(when: str, *stations: tuple[str, float]) -> dict:
    """Un data/latest.json del historial, solo con rain_day."""
    return {"rain_day": {"date": when, "stations": [{"code": c, "value_mm": v} for c, v in stations]}}


def test_values_use_the_site_key_and_the_largest_of_repeated_stations():
    found = rain_days.values([
        (f"{MORROPON}_MORROPON", 3.44), (f"{MORROPON}_MORROPON-2", 12.26), ("47E0522C", 6.3), ("104014", 0),
        ("SIN_VALOR", None), ("BOOL", True), ("NAN", float("nan")), ("", 2.0), (None, 1.0),
    ])
    assert found == {"104014": 0.0, "47E0522C": 6.3, MORROPON: 12.3}
    assert list(found) == sorted(found)


def test_update_writes_one_compact_line_per_file(tmp_path):
    path = tmp_path / "rain_days.json"
    doc = rain_days.update(_day("2026-12-15", (f"{MORROPON}_MORROPON", 4.1), (f"{MORROPON}_MORROPON-2", 3.4), ("47E0522C", 6.31)), NOW, path)
    text = path.read_text(encoding="utf-8")
    assert text == (
        '{"updated_at_utc":"2026-12-16T15:20:06Z","days":[{"date":"2026-12-15","stations":'
        '{"47E0522C":6.3,"P-5.1947_-79.9711":4.1}}]}\n'
    )
    assert json.loads(text) == doc


def test_update_unites_with_what_the_date_already_has(tmp_path):
    path = tmp_path / "rain_days.json"
    rain_days.update(_day("2026-12-14", ("A", 1.0)), NOW, path)
    rain_days.update(_day("2026-12-15", ("A", 1.0), ("B", 2.0)), NOW, path)
    # Una lista posterior del mismo día con menos estaciones: gana en las que trae, las demás se conservan.
    doc = rain_days.update(_day("2026-12-15", ("A", 5.0), ("C", 3.0)), NOW + timedelta(hours=1), path)
    assert doc == rain_days.load(path)
    assert doc["updated_at_utc"] == "2026-12-16T16:20:06Z"
    assert [(d["date"], d["stations"]) for d in doc["days"]] == [
        ("2026-12-14", {"A": 1.0}),
        ("2026-12-15", {"A": 5.0, "B": 2.0, "C": 3.0}),
    ]


def test_keeps_only_the_last_days(tmp_path):
    path = tmp_path / "rain_days.json"
    first = date(2026, 11, 20)
    for i in range(rain_days.KEEP_DAYS + 6):
        rain_days.update(_day((first + timedelta(days=i)).isoformat(), ("A", float(i))), NOW, path)
    dates = [d["date"] for d in rain_days.load(path)["days"]]
    assert len(dates) == rain_days.KEEP_DAYS
    assert dates[0] == (first + timedelta(days=6)).isoformat() and dates == sorted(dates)
    # Un día más viejo que los guardados no entra ni cambia el archivo.
    before = path.read_bytes()
    rain_days.update(_day("2026-11-01", ("A", 9.0)), NOW + timedelta(hours=1), path)
    assert path.read_bytes() == before


def test_missing_or_broken_file_counts_as_empty(tmp_path):
    path = tmp_path / "rain_days.json"
    assert rain_days.load(path) == {"updated_at_utc": None, "days": []}
    for broken in ("{", "[]", '{"days": 3}', "á"):
        path.write_text(broken, encoding="utf-8")
        assert rain_days.load(path) == {"updated_at_utc": None, "days": []}
    path.write_text(json.dumps({"updated_at_utc": 5, "days": [
        {"date": "2026-12-14", "stations": {"A": 1.04, "B": "x", f"{MORROPON}_MORROPON": 2}},
        {"date": "14/12/2026", "stations": {"A": 1}},
        {"date": "2026-12-13", "stations": [1, 2]},
        {"date": "2026-12-12", "stations": {"A": None}},
        "2026-12-11",
    ]}), encoding="utf-8")
    assert rain_days.load(path) == {"updated_at_utc": None, "days": [{"date": "2026-12-14", "stations": {"A": 1.0, MORROPON: 2.0}}]}
    # Con un archivo roto, la corrida empieza de cero y lo reemplaza.
    path.write_text("{", encoding="utf-8")
    doc = rain_days.update(_day("2026-12-15", ("A", 1.0)), NOW, path)
    assert json.loads(path.read_text(encoding="utf-8")) == doc and len(doc["days"]) == 1


@pytest.mark.parametrize("rain_day", [None, _day("2026-12-15"), _day("2026-12-14", ("A", 1.0))])
def test_no_new_rain_leaves_the_file_untouched(tmp_path, rain_day):
    # None: la lluvia de ayer no se pudo leer; lista vacía; o la misma lista otra vez (se pide hasta las 12:00).
    path = tmp_path / "rain_days.json"
    saved = rain_days.update(_day("2026-12-14", ("A", 1.0)), NOW, path)
    before = path.read_bytes()
    assert rain_days.update(rain_day, NOW + timedelta(hours=1), path) == saved
    assert path.read_bytes() == before
    assert rain_days.update(None, NOW, tmp_path / "no-existe.json") == {"updated_at_utc": None, "days": []}
    assert not (tmp_path / "no-existe.json").exists()


def test_seed_keeps_the_longest_list_of_each_date_and_stops_reading():
    def docs():  # del commit más nuevo al más viejo
        yield _doc("2026-12-15", ("A", 1.0))
        yield {"rain_day": None}
        yield _doc("2026-12-15", ("A", 2.0), ("B", 3.0))
        yield _doc("2026-12-15", ("A", 4.0), ("C", 5.0))  # igual número de estaciones: gana la más nueva
        yield _doc("2026-12-14", (f"{MORROPON}_MORROPON", 2.0), (f"{MORROPON}_MORROPON-2", 6.0))
        yield _doc("2026-12-13", ("A", 7.0))
        raise AssertionError("no debía seguir leyendo")

    assert seed_rain_days.best_days(docs(), want=2) == {"2026-12-15": {"A": 2.0, "B": 3.0}, "2026-12-14": {MORROPON: 6.0}}


def test_seed_keeps_archived_dates_the_history_does_not_have(tmp_path, monkeypatch):
    out = tmp_path / "rain_days.json"
    rain_days.update(_day("2026-12-10", ("A", 1.0)), NOW, out)
    rain_days.update(_day("2026-12-14", ("A", 1.0), ("B", 2.0)), NOW, out)
    history = [_doc("2026-12-15", ("A", 3.0)), _doc("2026-12-14", ("A", 4.0))]
    monkeypatch.setattr(seed_rain_days, "snapshots", lambda rev, max_commits: iter(history))
    assert seed_rain_days.main(["--rev", "main", "--out", str(out)]) == 0
    days = {d["date"]: d["stations"] for d in rain_days.load(out)["days"]}
    assert days == {"2026-12-10": {"A": 1.0}, "2026-12-14": {"A": 4.0, "B": 2.0}, "2026-12-15": {"A": 3.0}}
