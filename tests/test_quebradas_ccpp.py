"""Quebradas hasta el centro poblado (D75): las capas de SENAMHI (centros poblados, escuelas, salud y vías) a
data/quebradas.json, con las zonas como áreas o puntos, la comprobación de fechas y totales, una capa caída, el archivo
que no se reescribe si no cambia, las capitales de distrito y lo que lleva el sitio armado."""

from __future__ import annotations

import gzip
import json
import re
from datetime import UTC, datetime, timedelta

import pytest

from pipeline import run
from pipeline.client import FetchError
from pipeline.settings import CONFIG_DIR
from pipeline.sources import senamhi_wfs
from pipeline.transform import ravine_places as rp

NOW = datetime(2026, 12, 19, 21, 0, tzinfo=UTC)
DAY = "2026-12-19Z"


def zone(district: str, level: int, side: float, province: str, lon: float = -80.7, lat: float = -4.65, date: str = DAY) -> dict:
    """Una zona cuadrada de side grados de lado, como la publica SENAMHI."""
    ring = [[lon, lat], [lon + side, lat], [lon + side, lat + side], [lon, lat + side], [lon, lat]]
    return {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]},
            "properties": {"nivel": f"Nivel {level}", "fecha": date, "descripcion": "x", "recomendacion": "y", "respons": "ANALISTA",
                           "nombdep": "PIURA", "nombprov": province, "nombdist": district}}


ZONES = [zone("MARCAVELICA", 4, 0.005, "SULLANA"), zone("MARCAVELICA", 3, 0.05, "SULLANA"), zone("SALITRAL", 3, 0.005, "MORROPON", lon=-79.85, lat=-5.35)]


def ccpp(name: str, level: int, pop: int, code: str, ubigeo: str = "200605", tot: dict | None = None, date: str = DAY) -> dict:
    return {"arnombre": name, "nomb_pro": "SULLANA", "nomb_dist": "MARCAVELICA", "ubigeo": ubigeo, "codccpp": code, "pob_total": float(pop),
            "viv_total": 3.0, "nivel": level, "longitud": -80.71, "latitud": -4.64, "fecha": date, "tot_dep": 3,
            **{f"tot_dep_niv{lv}": None for lv in (2, 3, 4)}, **(tot or {})}


CCPP = [ccpp("PAJARO BOBO", 3, 13, "0036", tot={"tot_dep_niv3": 2}), ccpp("ANGELITOS", 3, 10, "0027", tot={"tot_dep_niv3": 2}),
        ccpp("PAZUL", 2, 14, "0050", tot={"tot_dep_niv2": 1})]
IIEE = [{"cenedu": "14132", "dircen": "PAZUL", "talumno": "12", "nombdist": "MARCAVELICA", "iddistrito": "200605", "nivel": 3,
         "longitud": -80.71, "latitud": -4.64, "fecha": DAY}]
EESS = [{"nombre_del": "P.S CHOCO", "categoria": "ESTABLECIMIENTO DE SALUD SIN INTERNAMIENTO", "distrito": "MARCAVELICA", "estubigeo": "200605",
         "nivel": 3, "longitud": -80.71, "latitud": -4.64, "fecha": DAY}]
ROAD = lambda dist, prov, m, level=3: {"nivel": level, "nombprov": prov, "nombdist": dist, "longitud": m, "fecha": DAY}  # noqa: E731
ROADS = {"vial_nacional": [], "vial_departamental": [ROAD("MARCAVELICA", "SULLANA", 30000.4), ROAD("MARCAVELICA", "SULLANA", 5200.2)],
         "vial_vecinal": [ROAD("SALITRAL", "MORROPON", 800), ROAD("SALITRAL", "SULLANA", 400), ROAD("NO EXISTE", "PIURA", 10)]}


def layers(**over) -> dict:
    return {"ccpp": CCPP, "iiee": IIEE, "eess": EESS, **ROADS, **over}


def test_zones_keep_their_polygon_unless_smaller_than_one_km2():
    doc = rp.build(ZONES, "2026-12-19", layers(), NOW)
    big = next(z for z in doc["zones"] if z["level"] == 3 and z["ubigeo"] == "200605")
    small = next(z for z in doc["zones"] if z["level"] == 4)
    # 0,05° de lado a 4,65° S: unos 5,5 × 5,5 km.
    assert 29 < big["km2"] < 32 and len(big["rings"][0]) == 4
    assert small["km2"] < 1 and "rings" not in small and small["at"] == [-80.6975, -4.6475]
    # Dos Salitral: la zona va al de su provincia.
    assert next(z for z in doc["zones"] if z["ubigeo"] == "200406")["level"] == 3
    assert "respons" not in json.dumps(doc)


def test_rows_by_district_with_their_fields():
    doc = rp.build(ZONES, "2026-12-19", layers(), NOW)
    assert doc["check"] == {"ok": True, "levels": [{"level": 2, "count": 1, "senamhi": 1}, {"level": 3, "count": 2, "senamhi": 2},
                                                   {"level": 4, "count": 0, "senamhi": 0}], "problems": [], "roads_without_district": 1}
    assert doc["places"][0] == {"name": "Pajaro Bobo", "ubigeo": "200605", "code": "0036", "level": 3, "pop": 13, "homes": 3, "at": [-80.71, -4.64]}
    assert [c["name"] for c in doc["places"]] == ["Pajaro Bobo", "Angelitos", "Pazul"]
    assert doc["schools"] == [{"name": "14132", "place": "Pazul", "students": 12, "ubigeo": "200605", "level": 3, "at": [-80.71, -4.64]}]
    assert doc["health"][0]["name"] == "P.S Choco" and doc["health"][0]["category"] == "Establecimiento de salud sin internamiento"
    # Las vías: metros por tipo, distrito y nivel; dos Salitral, por su provincia; la que no se ubica, contada aparte.
    assert doc["roads"] == [{"type": "vecinal", "ubigeo": "200406", "level": 3, "m": 800}, {"type": "departamental", "ubigeo": "200605", "level": 3, "m": 35201},
                            {"type": "vecinal", "ubigeo": "200608", "level": 3, "m": 400}]


def test_check_dates_and_totals_or_only_zones():
    # Una capa de otro día.
    doc = rp.build(ZONES, "2026-12-19", layers(iiee=[{**IIEE[0], "fecha": "2026-12-18Z"}]), NOW)
    assert doc["check"]["problems"] == ["iiee: fecha 2026-12-18 en vez de 2026-12-19"]
    assert doc["places"] is doc["schools"] is doc["health"] is doc["roads"] is None and len(doc["zones"]) == 3
    # Un nivel que no suma lo que dice SENAMHI.
    doc = rp.build(ZONES, "2026-12-19", layers(ccpp=[*CCPP, ccpp("CEREZAL", 3, 0, "0040", tot={"tot_dep_niv3": 2})]), NOW)
    assert not doc["check"]["ok"] and "ccpp nivel 3: 3 filas y SENAMHI dice 2" in doc["check"]["problems"]
    assert doc["places"] is None
    # El total de todos los niveles también se compara.
    doc = rp.build(ZONES, "2026-12-19", layers(ccpp=[{**c, "tot_dep": 4} for c in CCPP]), NOW)
    assert doc["check"]["problems"] == ["ccpp: 3 filas y SENAMHI dice 4"]


def test_a_layer_that_fails_leaves_the_others():
    doc = rp.build(ZONES, "2026-12-19", layers(iiee=FetchError("HTTP 503")), NOW)
    assert doc["check"]["ok"] and doc["schools"] is None and len(doc["places"]) == 3 and doc["health"]
    assert doc["layers"]["iiee"] == {"ok": False, "rows": None, "error": "HTTP 503"} and doc["layers"]["ccpp"]["rows"] == 3


def test_names_get_a_capital_after_brackets_and_stops():
    assert rp.title("FREJOLITO DE ANDURCO (ANDURCO)", {}) == "Frejolito de Andurco (Andurco)"
    assert rp.title("E.S I-1 CAJAS SHAPAYA", {}) == "E.S I-1 Cajas Shapaya"
    assert rp.title("SAN MIGUEL DE EL FAIQUE", {}) == "San Miguel de El Faique"


class LayerClient:
    """Responde según la capa pedida (typeName), como el GeoServer de SENAMHI."""

    def __init__(self, answers: dict) -> None:
        self.answers = answers
        self.asked: list[tuple[str, dict]] = []

    def get_json(self, url, params=None):
        layer = params["typeName"].split(":")[1]
        self.asked.append((layer, params))
        answer = self.answers[layer]
        if isinstance(answer, Exception):
            raise answer
        return answer if layer == "view_av_activ_qdra" else {"type": "FeatureCollection", "features": [{"properties": p} for p in answer]}


def answers(**over) -> dict:
    names = {k: v[0] for k, v in senamhi_wfs.RAVINE_LAYERS.items()}
    return {"view_av_activ_qdra": {"type": "FeatureCollection", "features": ZONES}, **{names[k]: v for k, v in layers().items()}, **over}


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def test_the_run_writes_the_file_and_one_source_per_layer(tracker):
    client = LayerClient(answers(iiee_filter=FetchError("HTTP 503")))
    run.fetch_ravine_warnings(client, NOW, tracker, {})
    doc = json.loads(run.RAVINE_PLACES_PATH.read_text(encoding="utf-8"))
    assert doc["date"] == "2026-12-19" and len(doc["places"]) == 3 and doc["schools"] is None
    status = {s.source: s for s in tracker.items.values()}
    assert status["senamhi_wfs_quebradas_iiee"].ok is False and status["senamhi_wfs_quebradas_iiee"].error == "HTTP 503"
    assert status["senamhi_wfs_quebradas_ccpp"].ok and status["senamhi_wfs_quebradas_ccpp"].detail == "3 filas del aviso del 19 dic"
    assert status["senamhi_quebradas_comprobacion"].ok and status["senamhi_quebradas_comprobacion"].detail.endswith("; sin respuesta: iiee")
    # Cada capa, filtrada por departamento con su campo y sin respons; las vías, sin geometría.
    asked = dict(client.asked)
    assert asked["eess_filter"]["CQL_FILTER"] == "departamen='PIURA'" and asked["ccpp_filter"]["CQL_FILTER"] == "nomb_dep='PIURA'"
    assert all("respons" not in p.get("propertyName", "") for _, p in client.asked)
    assert "geom" not in asked["vial_vecinal_filter"]["propertyName"]


def test_a_mismatch_is_reported_and_only_zones_are_published(tracker):
    run.fetch_ravine_warnings(LayerClient(answers(ccpp_filter=[{**c, "fecha": "2026-12-18Z"} for c in CCPP])), NOW, tracker, {})
    doc = json.loads(run.RAVINE_PLACES_PATH.read_text(encoding="utf-8"))
    assert doc["places"] is None and len(doc["zones"]) == 3
    check = tracker.items["senamhi_quebradas_comprobacion"]
    assert not check.ok and check.error == "no coinciden: ccpp: fecha 2026-12-18 en vez de 2026-12-19. Se publican solo las zonas."


def test_the_file_is_not_rewritten_when_only_the_hour_changes(tracker):
    run.fetch_ravine_warnings(LayerClient(answers()), NOW, tracker, {})
    first = run.RAVINE_PLACES_PATH.read_text(encoding="utf-8")
    run.fetch_ravine_warnings(LayerClient(answers()), NOW + timedelta(hours=1), tracker, {})
    assert run.RAVINE_PLACES_PATH.read_text(encoding="utf-8") == first
    run.fetch_ravine_warnings(LayerClient(answers(ccpp_filter=CCPP[:2] + [{**CCPP[2], "pob_total": 15.0}])), NOW + timedelta(hours=2), tracker, {})
    assert json.loads(run.RAVINE_PLACES_PATH.read_text(encoding="utf-8"))["fetched_at_utc"] == "2026-12-19T23:00:00Z"


def test_no_zones_no_layer_queries(tracker):
    # D89: sin zonas solo se pide ccpp_filter, para la comprobación cruzada (sus filas son de otro día: «sin zonas»).
    client = LayerClient(answers(view_av_activ_qdra={"type": "FeatureCollection", "features": []},
                                 ccpp_filter=[ccpp("PAZUL", 2, 14, "0050", date="2026-12-18Z")]))
    run.fetch_ravine_warnings(client, NOW, tracker, {})
    assert [layer for layer, _ in client.asked] == ["view_av_activ_qdra", "ccpp_filter"]
    assert tracker.items[run.RAVINES_SOURCE].detail == "sin zonas con aviso en Piura"
    assert tracker.items["senamhi_quebradas_comprobacion"].detail == "sin zonas en Piura: no hay capas que comprobar"


def test_the_65_capitals_of_piura():
    doc = json.loads((CONFIG_DIR / "capitales_piura.json").read_text(encoding="utf-8"))
    caps = doc["capitals"]
    geo = json.loads((CONFIG_DIR / "distritos_piura.geojson").read_text(encoding="utf-8"))["features"]
    assert set(caps) == {f["properties"]["ubigeo"] for f in geo}
    assert sorted(c["rank"] for c in caps.values()).count(1) == 1 and sum(c["rank"] == 2 for c in caps.values()) == 7
    assert all(-6.5 < c["lat"] < -3.9 and -81.4 < c["lon"] < -79 and re.fullmatch(r"\d{4}", c["code"]) for c in caps.values())
    # Con lugar en Mi zona, el punto de Mi zona (el de INEI de Piura cae a 6 km del centro).
    places = {p["ubigeo"]: p for p in json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8"))["places"] if p["kind"] == "distrito"}
    assert caps["200101"]["lat"] == places["200101"]["lat"] and caps["200101"]["point"].startswith("Mi zona")
    assert caps["200206"]["name"] == "Pacaipampa" and caps["200206"]["point"] == "INEI"
    assert "g_siged:centros_poblados" in doc["source"]


def test_the_site_carries_the_file_and_it_stays_light(tmp_path):
    """data/quebradas.json va al sitio. Peso: el del 19-dic-2026 (368 zonas, 879 centros poblados, 897 escuelas) pesó 67 KB
    comprimido; el tope de D75 es 300 KB. Aquí, con un archivo de ese tamaño hecho de las filas de prueba."""
    from pipeline.build_site import PUBLIC_DATA

    assert "quebradas.json" in PUBLIC_DATA
    doc = rp.build(ZONES * 120, "2026-12-19", layers(ccpp=[{**c, "codccpp": f"{i:04d}"} for i, c in enumerate(CCPP * 300)]), NOW)
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    assert len(gzip.compress(raw)) < 300 * 1024
