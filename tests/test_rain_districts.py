"""Avisos de lluvias por distrito y lugar (D61), sin red: la consulta a la capa g_aviso:view_aviso y el cruce de un
mapa con los distritos (polígonos sintéticos y un mapa real), la regla de actualización y la suma de dos avisos.

tests/fixtures/aviso_lluvia_519_2.json: respuesta real de g_aviso:view_aviso con viewparams=qry:519_2_2026 (16-dic-2026),
consultada el 15-dic-2026, sin el Nivel 1 ni el campo respons, con los anillos simplificados (Douglas-Peucker, 0,001°)
y 4 decimales. Con la respuesta completa, ninguna fracción por distrito cambia en más de 0,004 y ningún nivel cambia.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from pipeline.client import FetchError
from pipeline.models import RainMapArea
from pipeline.sources import senamhi_wfs
from pipeline.transform import rain_districts as rd
from tests.test_run import FakeClient

FIXTURES = Path(__file__).parent / "fixtures"
NOW = datetime(2026, 12, 15, 21, 58, tzinfo=UTC)  # 16:58 del 15 dic en Lima


def fixture() -> dict:
    return json.loads((FIXTURES / "aviso_lluvia_519_2.json").read_text(encoding="utf-8"))


# ---------- Consulta ----------

def test_query_asks_only_for_levels_2_to_4_around_piura():
    class Capture:
        def get_json(self, url, params=None):
            self.url, self.params = url, params
            return fixture()

    client = Capture()
    assert len(senamhi_wfs.rain_warning_map(client, "qry:519_2_2026")) == 3
    assert client.url == "https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows"
    assert client.params["typeName"] == "g_aviso:view_aviso" and client.params["viewparams"] == "qry:519_2_2026"
    assert client.params["cql_filter"] == "cod_even<>13 AND nivel<>'Nivel 1' AND BBOX(geom,-81.4,-6.4,-79.1,-4.0)"
    with pytest.raises(FetchError):
        senamhi_wfs.rain_warning_map(FakeClient({"g_aviso": {"error": "x"}}), "qry:519_2_2026")


# ---------- Cruce con polígonos sintéticos ----------

def square(x0: float, y0: float, x1: float, y1: float) -> list:
    return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]


def polygon(level: int, *rings: list) -> dict:
    return {"type": "Feature", "properties": {"nivel": f"Nivel {level}"}, "geometry": {"type": "MultiPolygon", "coordinates": list(rings)}}


@pytest.fixture
def toy_grid(tmp_path) -> rd.Grid:
    """Dos distritos cuadrados de 0,1° de lado, uno al lado del otro, y tres lugares."""
    districts = {"features": [
        {"properties": {"ubigeo": "209901"}, "geometry": {"type": "Polygon", "coordinates": square(-80.0, -5.1, -79.9, -5.0)}},
        {"properties": {"ubigeo": "209902"}, "geometry": {"type": "Polygon", "coordinates": square(-79.9, -5.1, -79.8, -5.0)}},
    ]}
    places = {"places": [
        {"id": "oeste", "lon": -79.97, "lat": -5.05},
        {"id": "esquina", "lon": -79.895, "lat": -5.098},
        {"id": "fuera", "lon": -79.5, "lat": -5.05},
    ]}
    (tmp_path / "d.geojson").write_text(json.dumps(districts), encoding="utf-8")
    (tmp_path / "p.json").write_text(json.dumps(places), encoding="utf-8")
    return rd.build_grid(tmp_path / "d.geojson", tmp_path / "p.json")


def test_half_and_half_district_takes_the_highest_level_with_both_shares(toy_grid):
    features = [polygon(4, square(-80.0, -5.1, -79.95, -5.0)), polygon(3, square(-79.95, -5.1, -79.9, -5.0))]
    districts, places, polygons = rd.cross(features, toy_grid)
    half = districts["209901"]
    assert half.level == 4
    assert set(half.shares) == {"4", "3"} and abs(half.shares["4"] - 0.5) < 0.05 and abs(sum(half.shares.values()) - 1) < 0.001
    assert len(rd.decode(half.cells)) >= rd.MIN_SAMPLES
    assert "209902" not in districts  # el vecino no tiene polígonos
    assert places == {"oeste": 4} and polygons == {"3": 1, "4": 1}


def test_border_sliver_under_one_percent_does_not_set_the_level(toy_grid):
    # Nivel 3 en todo el distrito y un rincón de nivel 4 de un 0,5 % de su área.
    features = [polygon(3, square(-79.9, -5.1, -79.8, -5.0)), polygon(4, square(-79.9, -5.1, -79.89, -5.095))]
    districts, places, _ = rd.cross(features, toy_grid)
    sliver = districts["209902"]
    assert 0 < sliver.shares["4"] < rd.MIN_SHARE
    assert sliver.level == 3
    # En el punto, en cambio, manda el polígono que lo cubre.
    assert places == {"esquina": 4}


def test_level_1_and_odd_levels_are_ignored(toy_grid):
    features = [polygon(1, square(-80.0, -5.1, -79.8, -5.0)), {"properties": {"nivel": "S/N"}, "geometry": None}]
    assert rd.cross(features, toy_grid) == ({}, {}, {})


def test_holes_are_left_out():
    shape = rd.Shape({"type": "Polygon", "coordinates": square(0, 0, 10, 10) + square(4, 4, 6, 6)})
    assert shape.contains(1, 1) and not shape.contains(5, 5) and not shape.contains(11, 5)


def test_two_warnings_on_the_same_day_combine_point_by_point(toy_grid):
    west = rd.cross([polygon(4, square(-80.0, -5.1, -79.995, -5.0))], toy_grid)[0]["209901"]  # ~5 %
    east = rd.cross([polygon(4, square(-79.905, -5.1, -79.9, -5.0)), polygon(2, square(-80.0, -5.1, -79.9, -5.0))], toy_grid)[0]["209901"]

    def area(district) -> RainMapArea:
        return RainMapArea(viewparams="qry:1_1_2026", year=2026, warning=1, map=1, date="2026-12-16", issued=None,
                           grid=toy_grid.version, polygons={"4": 1}, districts={"209901": district}, places={}, source="x",
                           fetched_at_utc=NOW)

    districts, _ = rd.combine([area(west), area(east)])
    # Las dos franjas de nivel 4 no se montan: la del día suma las dos.
    assert districts["209901"].level == 4
    assert districts["209901"].share == round(west.shares["4"] + east.shares["4"], 2)


# ---------- Mapa real ----------

@pytest.fixture(scope="module")
def grid() -> rd.Grid:
    return rd.build_grid()


def test_real_map_519_2(grid):
    area = rd.map_area(fixture()["features"], grid, "qry:519_2_2026", NOW, "SENAMHI")
    assert (area.date, area.issued, area.polygons) == ("2026-12-16", "2026-12-14", {"2": 1, "3": 1, "4": 1})
    assert len(area.districts) == 65 and {d.level for d in area.districts.values()} == {4}
    sechura = area.districts["200801"]
    assert abs(sechura.shares["4"] - 0.40) < 0.02 and abs(sechura.shares["3"] - 0.60) < 0.02
    assert abs(area.districts["200307"].shares["4"] - 0.17) < 0.02  # Sóndor: nivel 4 en una parte
    # El Carmen de la Frontera: una astilla de nivel 2 por debajo del 1 %.
    assert 0 < area.districts["200303"].shares["2"] < rd.MIN_SHARE
    # D95: los 65 distritos y 6 centros poblados. La capital de Sóndor queda en la parte de nivel 3 (el distrito es de
    # nivel 4 por el 17 % de su área).
    assert len(area.places) == 71 and area.places["sondor"] == 3
    assert {v for k, v in area.places.items() if k != "sondor"} == {4}
    saved = json.dumps(area.model_dump(mode="json"))
    assert "respons" not in saved and "coordinates" not in saved


def test_answer_from_another_warning_is_an_error(grid):
    with pytest.raises(ValueError, match="aviso 519"):
        rd.map_area(fixture()["features"], grid, "qry:520_2_2026", NOW, "SENAMHI")


def test_empty_answer_counts_and_is_settled_only_the_second_time(grid):
    first = rd.map_area([], grid, "qry:519_2_2026", NOW, "SENAMHI", api_date="2026-12-16")
    assert (first.date, first.empty_answers, rd.settled(first, grid.version)) == ("2026-12-16", 1, False)
    second = rd.map_area([], grid, "qry:519_2_2026", NOW, "SENAMHI", api_date="2026-12-16", empty_before=1)
    assert rd.settled(second, grid.version) and not rd.settled(second, "otra")


# ---------- Regla de actualización ----------

def test_update_numbers():
    assert rd.updated_numbers("PRECIPITACIONES EN LA COSTA Y SIERRA NORTE Y CENTRO (ACTUALIZACIÓN DEL AVISO 515)") == {515}
    assert rd.updated_numbers("LLUVIAS (actualizacion del aviso N° 510)") == {510}
    assert rd.updated_numbers("PRECIPITACIONES (ACTUALIZACIÓN DE LOS AVISOS 510 Y 515)") == {510, 515}
    assert rd.updated_numbers("PRECIPITACIONES EN LA COSTA Y SIERRA NORTE Y CENTRO") == set()
