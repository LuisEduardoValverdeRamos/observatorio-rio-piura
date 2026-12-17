"""Archivo de la lluvia diaria por estación (data/rain_days.json) y su siembra desde el historial de git."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta

import pytest

from pipeline import rain_days, seed_rain_days
from pipeline.models import RainDay, RainDayStation

NOW = datetime(2026, 12, 16, 15, 20, 6, tzinfo=UTC)
MORROPON = "P-5.1947_-79.9711"
CHULUCANAS = "P-5.1084_-80.1696"
LANCONES = "P-4.6429_-80.5472"


def _st(code: str, mm: float, level: int | None = None, extreme: str | None = None, name: str = "", district: str = "") -> RainDayStation:
    return RainDayStation(code=code, name=name, district=district, value_mm=mm, extreme=extreme, extreme_level=level)


def _day(when: str, *stations: tuple[str, float] | RainDayStation) -> RainDay:
    """La lista de un día; cada estación, como (código, mm) o completa (_st)."""
    rows = [s if isinstance(s, RainDayStation) else _st(*s) for s in stations]
    return RainDay(date=when, stations=rows, reporting=len(rows), source="SENAMHI, observaciones diarias de precipitación")


def _doc(when: str, *stations: tuple[str, float] | RainDayStation) -> dict:
    """Un data/latest.json del historial, solo con rain_day."""
    return {"rain_day": _day(when, *stations).model_dump(mode="json")}


def _stations(doc: dict) -> dict[str, dict[str, float]]:
    return {d["date"]: d["stations"] for d in doc["days"]}


def _levels(doc: dict) -> dict[str, dict[str, int]]:
    return {d["date"]: d["levels"] for d in doc["days"]}


EMPTY = {"updated_at_utc": None, "days": [], "places": {}}


def test_values_use_the_site_key_and_the_largest_of_repeated_stations():
    found = rain_days.values([
        (f"{MORROPON}_MORROPON", 3.44), (f"{MORROPON}_MORROPON-2", 12.26), ("47E0522C", 6.3), ("104014", 0),
        ("SIN_VALOR", None), ("BOOL", True), ("NAN", float("nan")), ("", 2.0), (None, 1.0),
    ])
    assert found == {"104014": 0.0, "47E0522C": 6.3, MORROPON: 12.3}
    assert list(found) == sorted(found)


@pytest.mark.parametrize(("extreme_level", "extreme", "level"), [
    (3, "Día extremadamente lluvioso", 3),
    (2, None, 2),
    ("1", None, 1),
    (None, "Día extremadamente lluvioso", 3),
    (None, "DIA MUY LLUVIOSO", 2),
    (0, "día muy lluvioso", 2),  # como rainClass: un 0 cuenta como que falta
    (None, "Día lluvioso", 1),
    (None, "Normal", 0),
    (None, None, 0),
    (True, None, 0),
    (7, None, 3),
    (-1, None, 0),
    ("x", None, 0),
])
def test_level_from_extreme_level_or_its_text(extreme_level, extreme, level):
    assert rain_days.level(extreme_level, extreme) == level


def test_read_list_keeps_levels_only_with_rain_and_the_largest_of_repeated_stations():
    day, places = rain_days.read_list(s.model_dump() for s in [
        _st(f"{CHULUCANAS}_CHULUCANAS", 45.8, 3, "Día extremadamente lluvioso", "CHULUCANAS", "CHULUCANAS"),
        _st(f"{LANCONES}_LANCONES", 24.6, 2, "Día muy lluvioso", "LANCONES", "LANCONES"),
        # La repetida de menor valor llega a un nivel mayor (por el texto): queda la mayor calificación.
        _st(f"{LANCONES}_LANCONES-2", 17.5, None, "Día extremadamente lluvioso", "LANCONES 2", "LANCONES"),
        _st(f"{MORROPON}_MORROPON", 0.3, None, "Día lluvioso", "MORROPON", "MORROPON"),
        _st(f"{MORROPON}_MORROPON-2", 0.7, None, None, "MORROPON-2", "MORROPON"),
        _st("47E9177A", 10.0, name="EL CIRUELO", district="SUYO"),  # sin calificación
        _st("104014", 0.0, 1, "Día lluvioso", "SECA", "PIURA"),  # sin lluvia no hay calificación
        _st("104079", 0.04, 1, None, "CASI", "PIURA"),  # 0,0 mm al redondear
        _st("105012", 5.0, 0, None, "CERO", "PIURA"),
    ])
    assert day["stations"] == {
        "104014": 0.0, "104079": 0.0, "105012": 5.0, "47E9177A": 10.0, CHULUCANAS: 45.8, LANCONES: 24.6, MORROPON: 0.7,
    }
    assert day["levels"] == {CHULUCANAS: 3, LANCONES: 3, MORROPON: 1}
    # El nombre y el distrito, tal como vienen, de la entrada que da los mm.
    assert places[LANCONES] == {"name": "LANCONES", "district": "LANCONES"}
    assert places[MORROPON] == {"name": "MORROPON-2", "district": "MORROPON"}
    assert set(places) == set(day["stations"])


def test_update_writes_one_compact_line_per_file(tmp_path):
    path = tmp_path / "rain_days.json"
    doc = rain_days.update(_day(
        "2026-12-15",
        _st(f"{MORROPON}_MORROPON", 4.1, 1, "Día lluvioso", "MORROPON", "MORROPON"),
        _st(f"{MORROPON}_MORROPON-2", 3.4, None, None, "MORROPON", "MORROPON"),
        _st("47E0522C", 6.31, None, None, "PUENTE ÑACARA", "CHULUCANAS"),
    ), NOW, path)
    text = path.read_text(encoding="utf-8")
    assert text == (
        '{"updated_at_utc":"2026-12-16T15:20:06Z","days":[{"date":"2026-12-15","stations":'
        '{"47E0522C":6.3,"P-5.1947_-79.9711":4.1},"levels":{"P-5.1947_-79.9711":1}}],"places":'
        '{"47E0522C":{"name":"PUENTE ÑACARA","district":"CHULUCANAS"},"P-5.1947_-79.9711":{"name":"MORROPON","district":"MORROPON"}}}\n'
    )
    assert json.loads(text) == doc == rain_days.load(path)


def test_stations_stay_as_mi_zona_reads_them(tmp_path):
    # «Mi zona» lee days[].date y days[].stations ({clave: mm}): la calificación y los nombres van aparte.
    path = tmp_path / "rain_days.json"
    doc = rain_days.update(_day(
        "2026-12-16",
        _st(f"{CHULUCANAS}_CHULUCANAS", 45.8, 3, "Día extremadamente lluvioso", "CHULUCANAS", "CHULUCANAS"),
        _st(f"{LANCONES}_LANCONES", 24.6, 2, "Día muy lluvioso", "LANCONES", "LANCONES"),
        _st(f"{LANCONES}_LANCONES-2", 17.5, 2, "Día muy lluvioso", "LANCONES", "LANCONES"),
    ), NOW, path)
    assert _stations(doc) == {"2026-12-16": {CHULUCANAS: 45.8, LANCONES: 24.6}}
    assert [sorted(d) for d in doc["days"]] == [["date", "levels", "stations"]]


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


def test_levels_unite_like_the_stations(tmp_path):
    path = tmp_path / "rain_days.json"
    rain_days.update(_day("2026-12-15", _st("A", 20.0, 2), _st("B", 8.0, 1), _st("D", 30.0, 3)), NOW, path)
    # La lista posterior trae A sin calificación (gana: A queda sin ella), sube B y trae C; D se conserva.
    doc = rain_days.update(_day("2026-12-15", _st("A", 20.0), _st("B", 40.0, 3), _st("C", 6.0, 1)), NOW + timedelta(hours=1), path)
    assert _stations(doc) == {"2026-12-15": {"A": 20.0, "B": 40.0, "C": 6.0, "D": 30.0}}
    assert _levels(doc) == {"2026-12-15": {"B": 3, "C": 1, "D": 3}}


def test_keeps_only_the_last_days(tmp_path):
    path = tmp_path / "rain_days.json"
    first = date(2026, 11, 20)
    for i in range(rain_days.KEEP_DAYS + 6):
        when = (first + timedelta(days=i)).isoformat()
        rain_days.update(_day(when, _st("A", float(i), name=f"A {i}"), _st(f"S{i}", 1.0, 1, name=f"S {i}")), NOW, path)
    doc = rain_days.load(path)
    dates = [d["date"] for d in doc["days"]]
    assert len(dates) == rain_days.KEEP_DAYS
    assert dates[0] == (first + timedelta(days=6)).isoformat() and dates == sorted(dates)
    # places: solo las estaciones de los días que quedan; el nombre, del día más reciente.
    assert set(doc["places"]) == {"A"} | {f"S{i}" for i in range(6, rain_days.KEEP_DAYS + 6)}
    assert doc["places"]["A"]["name"] == f"A {rain_days.KEEP_DAYS + 5}"
    # Un día más viejo que los guardados no entra ni cambia el archivo.
    before = path.read_bytes()
    rain_days.update(_day("2026-11-01", _st("A", 9.0, name="VIEJO"), ("Z", 1.0)), NOW + timedelta(hours=1), path)
    assert path.read_bytes() == before


def test_places_come_from_the_most_recent_day_of_each_station():
    days, places = {}, {}
    for when, stations in [
        ("2026-12-02", [_st("A", 1.0, name="A nuevo", district="D"), _st("B", 2.0, name="B", district="D")]),
        ("2026-12-01", [_st("A", 3.0, name="A viejo", district="D"), _st("C", 4.0, name="C", district="E")]),
    ]:
        days, places = rain_days.merge(days, places, when, *rain_days.read_list(s.model_dump() for s in stations))
    # Una fecha anterior no cambia el nombre que dio una posterior, pero sí aporta las estaciones que esta no trae.
    assert places == {"A": {"name": "A nuevo", "district": "D"}, "B": {"name": "B", "district": "D"}, "C": {"name": "C", "district": "E"}}
    # Al recortar a las últimas fechas, se van también los nombres de las estaciones que ya no aparecen.
    days, places = rain_days.merge(days, places, "2026-12-03", *rain_days.read_list([_st("C", 1.0, name="C3", district="E").model_dump()]), keep=2)
    assert sorted(days) == ["2026-12-02", "2026-12-03"]
    assert places == {"A": {"name": "A nuevo", "district": "D"}, "B": {"name": "B", "district": "D"}, "C": {"name": "C3", "district": "E"}}
    days, places = rain_days.merge(days, places, "2026-12-04", *rain_days.read_list([_st("C", 1.0, name="C4", district="E").model_dump()]), keep=2)
    assert places == {"C": {"name": "C4", "district": "E"}}


def test_old_format_file_loads_and_gets_completed(tmp_path):
    path = tmp_path / "rain_days.json"
    path.write_text(json.dumps({"updated_at_utc": "2026-12-16T15:20:06Z", "days": [
        {"date": "2026-12-14", "stations": {"A": 1.0}},
        {"date": "2026-12-15", "stations": {"A": 5.0, "B": 2.0}},
    ]}), encoding="utf-8")
    assert rain_days.load(path) == {"updated_at_utc": "2026-12-16T15:20:06Z", "days": [
        {"date": "2026-12-14", "stations": {"A": 1.0}, "levels": {}},
        {"date": "2026-12-15", "stations": {"A": 5.0, "B": 2.0}, "levels": {}},
    ], "places": {}}
    # La misma lista otra vez trae la calificación y los nombres: el archivo cambia una vez y queda completo.
    again = _day("2026-12-15", _st("A", 5.0, 2, name="A", district="D"), _st("B", 2.0, name="B", district="D"))
    doc = rain_days.update(again, NOW, path)
    assert _stations(doc) == {"2026-12-14": {"A": 1.0}, "2026-12-15": {"A": 5.0, "B": 2.0}}
    assert _levels(doc) == {"2026-12-14": {}, "2026-12-15": {"A": 2}}
    assert doc["places"] == {"A": {"name": "A", "district": "D"}, "B": {"name": "B", "district": "D"}}
    before = path.read_bytes()
    assert rain_days.update(again, NOW + timedelta(hours=1), path) == doc
    assert path.read_bytes() == before


def test_missing_or_broken_file_counts_as_empty(tmp_path):
    path = tmp_path / "rain_days.json"
    assert rain_days.load(path) == EMPTY
    for broken in ("{", "[]", '{"days": 3}', "á"):
        path.write_text(broken, encoding="utf-8")
        assert rain_days.load(path) == EMPTY
    path.write_text(json.dumps({"updated_at_utc": 5, "days": [
        {"date": "2026-12-14", "stations": {"A": 1.04, "B": "x", f"{MORROPON}_MORROPON": 2, "C": 0},
         "levels": {"A": 2, "B": 1, "C": 1, "D": 3, f"{MORROPON}_MORROPON": True, "E": 4}},
        {"date": "14/12/2026", "stations": {"A": 1}},
        {"date": "2026-12-13", "stations": [1, 2]},
        {"date": "2026-12-12", "stations": {"A": None}},
        "2026-12-11",
    ], "places": {"A": {"name": "A", "district": "D"}, "Z": {"name": "Z", "district": "D"}, MORROPON: {"name": 3, "district": "D"}, "C": "C"}}), encoding="utf-8")
    assert rain_days.load(path) == {
        "updated_at_utc": None,
        "days": [{"date": "2026-12-14", "stations": {"A": 1.0, "C": 0.0, MORROPON: 2.0}, "levels": {"A": 2}}],
        "places": {"A": {"name": "A", "district": "D"}},
    }
    path.write_text(json.dumps({"days": [{"date": "2026-12-14", "stations": {"A": 1.0}, "levels": [1]}], "places": [1]}), encoding="utf-8")
    assert rain_days.load(path) == {"updated_at_utc": None, "days": [{"date": "2026-12-14", "stations": {"A": 1.0}, "levels": {}}], "places": {}}
    # Con un archivo roto, la corrida empieza de cero y lo reemplaza.
    path.write_text("{", encoding="utf-8")
    doc = rain_days.update(_day("2026-12-15", ("A", 1.0)), NOW, path)
    assert json.loads(path.read_text(encoding="utf-8")) == doc and len(doc["days"]) == 1


@pytest.mark.parametrize("rain_day", [None, _day("2026-12-15"), _day("2026-12-14", _st("A", 1.0, 1, name="A"))])
def test_no_new_rain_leaves_the_file_untouched(tmp_path, rain_day):
    # None: la lluvia de ayer no se pudo leer; lista vacía; o la misma lista otra vez (se pide hasta las 12:00).
    path = tmp_path / "rain_days.json"
    saved = rain_days.update(_day("2026-12-14", _st("A", 1.0, 1, name="A")), NOW, path)
    before = path.read_bytes()
    assert rain_days.update(rain_day, NOW + timedelta(hours=1), path) == saved
    assert path.read_bytes() == before
    assert rain_days.update(None, NOW, tmp_path / "no-existe.json") == EMPTY
    assert not (tmp_path / "no-existe.json").exists()


def test_seed_keeps_the_longest_list_of_each_date_and_stops_reading():
    def docs():  # del commit más nuevo al más viejo
        yield _doc("2026-12-15", ("A", 1.0))
        yield {"rain_day": None}
        yield _doc("2026-12-15", _st("A", 2.0, 2, name="A"), ("B", 3.0))
        yield _doc("2026-12-15", ("A", 4.0), ("C", 5.0))  # igual número de estaciones: gana la más nueva
        yield _doc("2026-12-14", (f"{MORROPON}_MORROPON", 2.0), (f"{MORROPON}_MORROPON-2", 6.0))
        yield _doc("2026-12-13", ("A", 7.0))
        raise AssertionError("no debía seguir leyendo")

    best = seed_rain_days.best_days(docs(), want=2)
    assert {d: day["stations"] for d, (day, _) in best.items()} == {"2026-12-15": {"A": 2.0, "B": 3.0}, "2026-12-14": {MORROPON: 6.0}}
    assert best["2026-12-15"][0]["levels"] == {"A": 2}
    assert best["2026-12-15"][1]["A"] == {"name": "A", "district": ""}


def test_seed_keeps_archived_dates_the_history_does_not_have(tmp_path, monkeypatch):
    out = tmp_path / "rain_days.json"
    rain_days.update(_day("2026-12-10", ("A", 1.0)), NOW, out)
    rain_days.update(_day("2026-12-14", ("A", 1.0), ("B", 2.0)), NOW, out)
    history = [_doc("2026-12-15", ("A", 3.0)), _doc("2026-12-14", ("A", 4.0))]
    monkeypatch.setattr(seed_rain_days, "snapshots", lambda rev, max_commits: iter(history))
    assert seed_rain_days.main(["--rev", "main", "--out", str(out)]) == 0
    assert _stations(rain_days.load(out)) == {"2026-12-10": {"A": 1.0}, "2026-12-14": {"A": 4.0, "B": 2.0}, "2026-12-15": {"A": 3.0}}


def test_seed_fills_levels_and_places_of_an_old_format_file(tmp_path, monkeypatch):
    out = tmp_path / "rain_days.json"
    out.write_text(json.dumps({"updated_at_utc": None, "days": [{"date": "2026-12-15", "stations": {CHULUCANAS: 45.8, LANCONES: 24.6}}]}), encoding="utf-8")
    history = [_doc(
        "2026-12-15",
        # Como en el historial: la calificación a veces solo en el texto.
        _st(f"{CHULUCANAS}_CHULUCANAS", 45.8, None, "Día extremadamente lluvioso", "CHULUCANAS", "CHULUCANAS"),
        _st(f"{LANCONES}_LANCONES", 24.6, 2, "Día muy lluvioso", "LANCONES", "LANCONES"),
        _st(f"{LANCONES}_LANCONES-2", 17.5, 2, "Día muy lluvioso", "LANCONES", "LANCONES"),
    )]
    monkeypatch.setattr(seed_rain_days, "snapshots", lambda rev, max_commits: iter(history))
    assert seed_rain_days.main(["--out", str(out)]) == 0
    doc = rain_days.load(out)
    assert _stations(doc) == {"2026-12-15": {CHULUCANAS: 45.8, LANCONES: 24.6}}
    assert _levels(doc) == {"2026-12-15": {CHULUCANAS: 3, LANCONES: 2}}
    assert doc["places"] == {CHULUCANAS: {"name": "CHULUCANAS", "district": "CHULUCANAS"}, LANCONES: {"name": "LANCONES", "district": "LANCONES"}}
