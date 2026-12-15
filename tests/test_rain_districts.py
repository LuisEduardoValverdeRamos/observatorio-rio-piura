"""Avisos de lluvias por distrito y lugar (D61), sin red: la consulta a la capa g_aviso:view_aviso.

tests/fixtures/aviso_lluvia_519_2.json: respuesta real de g_aviso:view_aviso con viewparams=qry:519_2_2026 (16-dic-2026),
consultada el 15-dic-2026, sin el Nivel 1 ni el campo respons, con los anillos simplificados (Douglas-Peucker, 0,001°)
y 4 decimales. Con la respuesta completa, ninguna fracción por distrito cambia en más de 0,004 y ningún nivel cambia.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline.client import FetchError
from pipeline.sources import senamhi_wfs
from tests.test_run import FakeClient

FIXTURES = Path(__file__).parent / "fixtures"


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
