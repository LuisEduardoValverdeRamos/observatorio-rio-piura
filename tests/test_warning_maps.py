"""Mapas de cada aviso meteorológico en la lista de avisos (D61), sin red: maps[] de la consulta por punto y del
detalle de los avisos próximos, con su día y su viewparams, y los latest.json anteriores, que no los traen."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from pipeline import run
from pipeline.models import Latest, WarningMap
from pipeline.settings import load_config
from tests.test_run import FakeClient

FIXTURES = Path(__file__).parent / "fixtures"
NOW = datetime(2026, 12, 15, 21, 58, tzinfo=UTC)  # 16:58 del 15 dic en Lima
TITLE_519 = "PRECIPITACIONES EN LA COSTA Y SIERRA NORTE Y CENTRO (ACTUALIZACIÓN DEL AVISO 515)"


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def test_warning_maps_from_the_api():
    item = {"maps": [
        {"mapNumber": 2, "date": "2026-12-16", "wmsParameters": {"viewparams": "qry:519_2_2026", "cql_filter": "cod_even<>13"}},
        {"mapNumber": "1", "date": "martes, 15 de diciembre de 2026", "wmsParameters": {"VIEWPARAMS": "qry:519_1_2026;"}},
        {"mapNumber": 3, "date": "17/12/2026", "wmsParameters": {"viewparams": "otra cosa"}},
        {"mapNumber": 4, "date": "2026-12-18T05:00:00Z"},
        {"date": "2026-12-19"},
        # Como responde la API desde diciembre de 2026: sin wmsParameters, con el viewparams en los enlaces de descarga.
        {"mapNumber": 5, "date": "sábado, 19 de diciembre de 2026", "pmtilesUrl": "https://servicios.senamhi.gob.pe/api/tiles/x.pmtiles",
         "downloads": {"geojson": "https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows?service=WFS&typeName=g_aviso:view_aviso"
                       "&outputFormat=application/json&viewparams=qry:522_3_2026&cql_filter=cod_even%3C%3E13"}},
    ]}
    assert [m.model_dump() for m in run.warning_maps(item)] == [
        {"number": 1, "date": "2026-12-15", "viewparams": "qry:519_1_2026"},
        {"number": 2, "date": "2026-12-16", "viewparams": "qry:519_2_2026"},
        {"number": 3, "date": "2026-12-17", "viewparams": None},
        {"number": 4, "date": "2026-12-18", "viewparams": None},
        {"number": 5, "date": "2026-12-19", "viewparams": "qry:522_3_2026"},
    ]
    assert run.map_date("31/02/2026") is None and run.map_date("") is None and run.map_date("2026-13-40") is None
    assert run.warning_maps({}) == [] and run.warning_maps({"maps": None}) == []


def test_weather_warnings_keep_their_maps(tracker):
    rain = {
        "id": 29462, "number": 519, "title": TITLE_519, "description": "", "level": {"name": "Extrema", "code": 4},
        "startDate": "", "endDate": "", "publicationDate": "",
        "maps": [{"mapNumber": 1, "date": "2026-12-15", "wmsParameters": {"viewparams": "qry:519_1_2026"}}],
    }
    client = FakeClient({
        "/by-location": {"status": True, "data": {"weatherWarnings": [rain]}},
        "/risks/weather-warnings": {"status": True, "data": [{"id": 29462, "status": "Vigente"}]},
    })
    warnings, _, _ = run.fetch_weather_warnings(client, load_config(), NOW, tracker, {})
    assert warnings[0].maps == [WarningMap(number=1, date="2026-12-15", viewparams="qry:519_1_2026")]


def test_national_list_brings_the_maps_of_upcoming_warnings():
    detail = {
        "id": 29470, "number": 523, "title": "LLUVIAS EN LA SIERRA NORTE", "description": "", "level": {"name": "Fuerte", "code": 3},
        "startDate": "", "endDate": "", "publicationDate": "",
        "maps": [{"mapNumber": 1, "date": "2026-12-18", "departments": [{"name": "PIURA"}], "wmsParameters": {"viewparams": "qry:523_1_2026"}}],
    }
    client = FakeClient({
        "/risks/weather-warnings/29470": {"status": True, "data": {"weatherWarning": detail}},
        "/risks/weather-warnings": {"status": True, "data": [{"id": 29470, "status": "Próximo", "title": detail["title"]}]},
    })
    assert run.complete_with_national(client, {})[29470].maps == [WarningMap(number=1, date="2026-12-18", viewparams="qry:523_1_2026")]


@pytest.mark.parametrize("name", ["latest.json", "latest_2026-12-13.json"])
def test_old_latest_without_maps_still_validates(name):
    latest = Latest.model_validate(json.loads((FIXTURES / name).read_text(encoding="utf-8")))
    assert latest.weather_warnings and all(w.maps == [] for w in latest.weather_warnings)
