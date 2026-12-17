"""Estaciones de lluvia de la temporada y recuadros de las zonas del mapa de Lluvia (pipeline/temporada_lluvia.py)."""

from __future__ import annotations

import json
import subprocess

import pytest
import yaml

from pipeline import temporada_lluvia as tl
from pipeline.settings import CONFIG_DIR, load_config


def doc(date: str, *stations: tuple[str, str]) -> dict:
    return {"rain_day": {"date": date, "stations": [{"code": c, "name": "X", "district": d, "value_mm": 1.0} for c, d in stations]}}


def test_season_keeps_codes_since_the_date_once_per_station():
    docs = [
        doc("2026-12-09", ("105070", "CHULUCANAS"), ("P-5.3398_-79.8579_MALACASI-2", "SALITRAL")),
        doc("2026-12-01", ("P-5.3398_-79.8579_MALACASI", "SALITRAL"), ("SPM00001", "NN")),
        doc("2026-11-26", ("104080", "EL ALTO")),  # antes del 27-nov: no cuenta
        {"rain_day": None},
        {},
    ]
    season = tl.season_stations(docs, "2026-11-27")
    # La misma estación con dos nombres («…_MALACASI» y «…_MALACASI-2») cuenta una vez, con sus días.
    assert sorted(season) == ["105070", "P-5.3398_-79.8579", "SPM00001"]
    assert season["P-5.3398_-79.8579"] == {"district": "SALITRAL", "days": ["2026-12-01", "2026-12-09"]}


def test_place_comes_from_the_catalog_or_from_the_code():
    geo = {"105070": {"lat": -5.10843, "lon": -80.16956}}
    assert tl.place("105070", geo) == (-5.10843, -80.16956)
    assert tl.place("P-5.1947_-79.9711", geo) == (-5.1947, -79.9711)
    assert tl.place("SPM00001", geo) is None


def test_zone_rule_is_the_one_of_the_site():
    cfg = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    # «Otras» por código antes que por distrito: Porculla, con sus dos códigos, aunque su distrito sea Huarmaca.
    assert tl.zone_of("100105", "HUARMACA", cfg) is None
    assert tl.zone_of("P-5.8396_-79.5057", "HUARMACA", cfg) is None
    assert tl.zone_of("472761E6", "HUARMACA", cfg) == "piura-alto"
    # Por código aunque el distrito sea otro (Miraflores el 27-nov) y por distrito sin tildes.
    assert tl.zone_of("P-5.1753_-80.6165", "MIRAFLORES", cfg) == "ciudad-bajo-piura"
    assert tl.zone_of("104090", "COLAN", cfg) == "bajo-chira"
    assert tl.zone_of("P-5.2468_-79.4540", "HUANCABAMBA", cfg) is None


def test_new_bajo_chira_districts_do_not_move_known_stations():
    """Bellavista, Salitral, Miguel Checa y Arenal van al Bajo Chira (D61). Salitral entra por distrito, pero las dos
    estaciones del Salitral de Morropón siguen en piura-alto por código. Paita queda fuera."""
    cfg = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    for district in ("BELLAVISTA", "SALITRAL", "MIGUEL CHECA", "ARENAL"):
        assert tl.zone_of("X", district, cfg) == "bajo-chira"
    assert tl.zone_of("X", "BELLAVISTA DE LA UNION", cfg) == "ciudad-bajo-piura"
    assert tl.zone_of("X", "PAITA", cfg) is None
    assert tl.zone_of("47E067B6", "SALITRAL", cfg) == "piura-alto"
    assert tl.zone_of("P-5.3398_-79.8579_MALACASI", "SALITRAL", cfg) == "piura-alto"


def test_bbox_has_a_margin_and_is_rounded_outwards():
    pts = [(-5.0, -80.0), (-5.5, -79.2)]
    b = tl.bbox(pts, 0.10, 0.05)
    # Lado mayor 0,8°: margen de 0,08° a cada lado.
    assert b == [-80.08, -5.58, -79.12, -4.92]
    # Con un solo punto, el margen mínimo.
    assert tl.bbox([(-5.12345, -80.12345)], 0.10, 0.05) == [-80.174, -5.174, -80.073, -5.073]
    # «Todo»: sin margen (D60: lo pone el mapa, en px); con pad, el pad de cada lado.
    assert tl.all_bbox(pts) == [-80.0, -5.5, -79.2, -5.0]
    assert tl.all_bbox(pts, 0.08) == [-80.064, -5.54, -79.136, -4.96]


def test_boxes_use_the_season_stations_and_the_hourly_ones_by_basin():
    cfg = {
        "zones": [{"id": "piura-alto", "districts": ["Chulucanas"]}, {"id": "chira-alto", "districts": ["Ayabaca"]}, {"id": "vacia", "districts": ["X"]}],
        "other": {"stations": []},
        "towns": [{"name": "Piura", "lat": -5.2, "lon": -80.6}],
    }
    season = {"105070": {"district": "CHULUCANAS", "days": []}, "104058": {"district": "AYABACA", "days": []}}
    geo = {"105070": {"lat": -5.1, "lon": -80.2}, "104058": {"lat": -4.6, "lon": -79.7}}
    hourly = [{"code": "472F86B2", "basin": "Piura", "lat": -5.4, "lon": -79.6}]
    found = tl.boxes(season, hourly, geo, cfg)
    # La horaria de la cuenca del Piura entra en la zona alta del Piura; una zona sin estaciones no lleva recuadro.
    assert set(found) == {"piura-alto", "chira-alto", "all"}
    w, s, e, n = found["piura-alto"]
    assert w < -80.2 and e > -79.6 and s < -5.4 and n > -5.1
    # «Todo» contiene las estaciones y los pueblos, sin margen (D60).
    assert found["all"] == [-80.6, -5.4, -79.6, -4.6]


TEXT = """# comentario que se conserva
all:
  title: Todo
  bbox: [0, 0, 0, 0]

zones:
  - id: a
    short: A
    title: Zona A
    meaning: algo
  - id: b
    title: Zona B
    bbox: [1, 1, 1, 1]
    districts: [X]
other:
  title: Otras
"""


def test_set_bboxes_replaces_or_inserts_once_and_keeps_the_rest():
    found = {"a": [-80.5, -5.5, -80.0, -5.0], "b": [-81.0, -5.0, -80.5, -4.5], "all": [-81.0, -6.0, -79.0, -4.0]}
    out = tl.set_bboxes(TEXT, found)
    cfg = yaml.safe_load(out)
    assert cfg["all"]["bbox"] == [-81.0, -6.0, -79.0, -4.0]
    assert [z["bbox"] for z in cfg["zones"]] == [[-80.5, -5.5, -80.0, -5.0], [-81.0, -5.0, -80.5, -4.5]]
    assert out.count("bbox:") == 3 and "# comentario que se conserva" in out and "short: A" in out
    # Volver a correrlo no cambia nada.
    assert tl.set_bboxes(out, found) == out
    with pytest.raises(ValueError):
        tl.set_bboxes(TEXT, {"c": [0, 0, 0, 0]})


def test_snapshots_read_every_version_from_git(tmp_path):
    def git(*args):
        subprocess.run(["git", "-C", str(tmp_path), *args], check=True, capture_output=True)

    git("init", "-q")
    git("config", "user.email", "prueba@example.org")
    git("config", "user.name", "Prueba")
    (tmp_path / "data").mkdir()
    for day in ["2026-11-27", "2026-11-28"]:
        (tmp_path / "data" / "latest.json").write_text(json.dumps(doc(day, ("105070", "CHULUCANAS"))), encoding="utf-8")
        git("add", "data/latest.json")
        git("commit", "-q", "-m", day)
    dates = [d["rain_day"]["date"] for d in tl.snapshots(tmp_path)]
    assert dates == ["2026-11-28", "2026-11-27"]


def test_committed_boxes_are_what_the_script_computes_from_the_committed_season():
    """rain_zones.yml y rain_geo.json van juntos: si cambia la lista de la temporada, hay que volver a correr el script."""
    geo_doc = json.loads((CONFIG_DIR / "rain_geo.json").read_text(encoding="utf-8"))
    cfg = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    season = tl.season_from_geo(geo_doc)
    assert len(season) >= 50 and geo_doc["daily"]["since"] == "2026-11-27"
    hourly = [st.model_dump() for st in load_config().rain_stations]
    found = tl.boxes(season, hourly, geo_doc["stations"], cfg)
    assert cfg["all"]["bbox"] == found["all"]
    assert {z["id"]: z.get("bbox") for z in cfg["zones"]} == {k: v for k, v in found.items() if k != "all"}
    # Cada estación de la temporada con lugar cae en el recuadro de su zona y en el de «Todo».
    inside = lambda p, b: b[0] <= p[1] <= b[2] and b[1] <= p[0] <= b[3]
    zones = {z["id"]: z["bbox"] for z in cfg["zones"]}
    for key, item in season.items():
        p = tl.place(key, geo_doc["stations"])
        if not p:
            continue
        assert inside(p, cfg["all"]["bbox"]), key
        zone = tl.zone_of(key, item["district"], cfg)
        if zone:
            assert inside(p, zones[zone]), f"{key} fuera de {zone}"


def test_towns_have_the_coordinates_of_the_base_map():
    """Los pueblos rotulados del mapa de lluvia usan las coordenadas de OpenStreetMap del mapa de la portada."""
    from pipeline.settings import ROOT

    towns = json.loads((ROOT / "analysis" / "mapa" / "geometria.json").read_text(encoding="utf-8"))["towns"]
    cfg = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    assert len(cfg["towns"]) == 8
    for t in cfg["towns"]:
        assert [t["lat"], t["lon"]] == towns[t["name"]], t["name"]
        assert t["anchor"] in {"start", "end", "above"}


def test_catalog_stations_that_never_gave_daily_rain_are_not_in_the_season():
    geo_doc = json.loads((CONFIG_DIR / "rain_geo.json").read_text(encoding="utf-8"))
    codes = set(geo_doc["daily"]["codes"])
    # PIURA 105134 y MIRAFLORES 105100 están en el catálogo pero nunca publicaron lluvia diaria desde el 27-nov.
    assert "105134" not in codes and "105100" not in codes
    assert {"105070", "P-5.1753_-80.6165"} <= codes


def test_rain_page_carries_the_network(tmp_path):
    """lluvia.html lleva la red (rain-net): las 8 estaciones de cada hora y las de la temporada, sin otra descarga."""
    import re

    from pipeline.build_site import build

    page = (build(tmp_path / "sitio") / "lluvia.html").read_text(encoding="utf-8")
    net = json.loads(re.search(r'<script type="application/json" id="rain-net">(.*?)</script>', page).group(1))
    assert net["hourly"] == [st.code for st in load_config().rain_stations] and len(net["hourly"]) == 8
    geo_doc = json.loads((CONFIG_DIR / "rain_geo.json").read_text(encoding="utf-8"))
    assert net["daily"] == geo_doc["daily"]["codes"]
    # Los distritos y las fechas se quedan en el repositorio: la página no los necesita.
    assert "districts" not in net and "rain_geo.json" not in page
    # D60, D66 y D67: arriba, el título y el veredicto; después, la semana por zona y el mapa con su lista; al final,
    # plegado, dónde se mide, y una sola nota. «Por zona» ya no va (es la última columna de la semana).
    assert "<h1>Lluvia</h1>" in page
    assert 'id="rain-zones-sec"' not in page
    order = ['id="rain-verdict"', 'id="rain-notice"', 'id="rain-week"', 'id="rain-body"', 'id="rm-q"', 'id="rain-net-sec"', 'id="rain-source"']
    assert [page.index(x) for x in order] == sorted(page.index(x) for x in order)
    assert re.search(r'<details class="rnet" id="rain-net-sec" hidden>\s*<summary>¿Dónde se mide la lluvia\?', page)
