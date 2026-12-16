"""Configuración de «Mi zona» (D61), sin red: los 65 distritos de INEI y places.json contra su esquema, sus referencias
y los distritos."""

from __future__ import annotations

import json

import yaml

from pipeline.models import PlacesConfig
from pipeline.settings import CONFIG_DIR, load_config
from pipeline.transform.ravines import plain


def places() -> PlacesConfig:
    return PlacesConfig.model_validate(json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8")))


def districts() -> dict:
    return json.loads((CONFIG_DIR / "distritos_piura.geojson").read_text(encoding="utf-8"))


def inside(geometry: dict, x: float, y: float) -> bool:
    """Punto en polígono (rayo hacia el este) en un Polygon o MultiPolygon con huecos."""

    def in_ring(ring: list) -> bool:
        hit = False
        for (xa, ya), (xb, yb) in zip(ring, ring[1:]):
            if (ya > y) != (yb > y) and x < (xb - xa) * (y - ya) / (yb - ya) + xa:
                hit = not hit
        return hit

    polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    return any(in_ring(p[0]) and not any(in_ring(h) for h in p[1:]) for p in polygons)


def test_districts_geojson_has_the_65_districts_of_piura():
    geo = districts()
    assert geo["source"].startswith("Fuente: INEI.") and "0,002 grados" in geo["processing"]
    props = [f["properties"] for f in geo["features"]]
    assert len(props) == 65 and len({p["ubigeo"] for p in props}) == 65 and len({p["id"] for p in props}) == 65
    assert all(p["ubigeo"].startswith("20") and p["name"] and p["name_inei"] and p["province"] for p in props)
    assert all(f["geometry"]["type"] in ("Polygon", "MultiPolygon") for f in geo["features"])
    # Bellavista es un enclave: un hueco del polígono de Sullana.
    by_id = {f["properties"]["id"]: f["geometry"] for f in geo["features"]}
    x, y = -80.6802, -4.8901
    assert inside(by_id["bellavista"], x, y) and not inside(by_id["sullana"], x, y)


def test_places_json_schema_and_references():
    cfg = places()
    assert len({p.id for p in cfg.places}) == len(cfg.places) == 38
    stations = {s.code for s in load_config().stations}
    labels = {r.label for r in load_config().reservoirs}
    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    names = {plain(k): v for k, v in zones["names"].items()}
    members = {z["id"]: {plain(names.get(plain(d), d)) for d in z["districts"]} for z in zones["zones"]}
    areas = {a["id"] for a in yaml.safe_load((CONFIG_DIR / "impacts.yml").read_text(encoding="utf-8"))["areas"]}
    for p in cfg.places:
        assert p.river_station is None or p.river_station in stations, p.id
        assert set(p.upstream) <= stations, p.id
        assert p.reservoir is None or p.reservoir in labels, p.id
        assert p.rain_zone is None or plain(p.district) in members[p.rain_zone], p.id
        assert p.impacts_anchor is None or p.impacts_anchor.split("#")[1] in areas, p.id
        assert {"name", "lat_lon", "rain_stations"} <= set(p.sources), p.id
        codes = {s.code for s in p.rain_stations}
        assert all(s.same_as is None or s.same_as in codes for s in p.rain_stations), p.id
    by_id = {p.id: p for p in cfg.places}
    # Decisiones de Luis del 15-dic-2026 (D61).
    assert {by_id[i].rain_zone for i in ("bellavista", "salitral-sullana", "miguel-checa", "arenal")} == {"bajo-chira"}
    assert by_id["paita"].rain_zone is None and by_id["paita"].river_station is None
    assert by_id["morropon"].river_station == "47E067B6"
    assert (by_id["pedregal-grande"].lat, by_id["pedregal-grande"].lon) == (-5.3064, -80.6852)
    assert "D61" in by_id["pedregal-grande"].sources["lat_lon"] and "D61" in by_id["morropon"].sources["river_station"]


def test_each_place_falls_inside_its_district():
    """Con los límites de INEI simplificados, los 38 lugares caen dentro del distrito de su ubigeo. Si un lugar nuevo
    cayera fuera (un pueblo en el borde, la costa simplificada), va en outside_ok con su razón."""
    outside_ok: dict[str, str] = {}
    geo = {f["properties"]["ubigeo"]: f for f in districts()["features"]}
    for p in places().places:
        district = geo[p.ubigeo]
        assert district["properties"]["name"] == p.district, p.id
        assert inside(district["geometry"], p.lon, p.lat) or p.id in outside_ok, p.id


def test_place_names_match_the_site_spelling():
    """Los nombres con tildes son los de rain_zones.yml (Tambogrande en una palabra, Colán, La Unión)."""
    by_id = {p.id: p for p in places().places}
    assert by_id["tambogrande"].name == "Tambogrande" and "Tambo Grande" in by_id["tambogrande"].aliases
    assert by_id["colan"].name == "Colán" and by_id["la-union"].name == "La Unión"
    assert {plain(p.name) for p in places().places} >= {"SALITRAL", "BELLAVISTA"}
