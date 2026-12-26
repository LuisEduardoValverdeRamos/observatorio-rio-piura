"""Configuración de «Mi zona» (D61), sin red: los 65 distritos de INEI y places.json contra su esquema, sus referencias
y los distritos."""

from __future__ import annotations

import json

import yaml

from pipeline.models import PlacesConfig
from pipeline.settings import CONFIG_DIR, IMPACTS_PATH, load_config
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
    assert len({p.id for p in cfg.places}) == len(cfg.places) == 71
    stations = {s.code for s in load_config().stations}
    labels = {r.label for r in load_config().reservoirs}
    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    names = {plain(k): v for k, v in zones["names"].items()}
    members = {z["id"]: {plain(names.get(plain(d), d)) for d in z["districts"]} for z in zones["zones"]}
    areas = {z["id"] for z in json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))["zonas"]}
    for p in cfg.places:
        assert p.river_station is None or p.river_station in stations, p.id
        assert set(p.upstream) <= stations, p.id
        assert p.reservoir is None or p.reservoir in labels, p.id
        # D95: el Salitral de Morropón va en piura-alto por código de estación (encabezado de rain_zones.yml); el Salitral
        # de la lista de bajo-chira es el de Sullana.
        assert p.rain_zone is None or plain(p.district) in members[p.rain_zone] or p.id == "salitral-morropon", p.id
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
    """Con los límites de INEI simplificados, los 71 lugares caen dentro del distrito de su ubigeo. Si un lugar nuevo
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


def test_the_65_districts_of_piura_are_places():
    """D95 (a pedido de Luis, 26-dic-2026): los 65 distritos de INEI tienen lugar en Mi zona, cada uno con el ubigeo, el
    nombre, la provincia y el id del GeoJSON (el mismo que va al sitio en geo/distritos.json); hay dos Salitral y dos
    Bellavista, que el ubigeo distingue."""
    geo = {f["properties"]["ubigeo"]: f["properties"] for f in districts()["features"]}
    own = [p for p in places().places if p.kind == "distrito"]
    assert len(own) == 65 and {p.ubigeo for p in own} == set(geo)
    for p in own:
        g = geo[p.ubigeo]
        assert (p.id, p.name, p.district, p.province) == (g["id"], g["name"], g["name"], g["province"]), p.id
        assert p.inei.code.startswith(p.ubigeo), p.id
    assert sum(p.kind != "distrito" for p in places().places) == 6
    by_ubigeo = {p.ubigeo: p for p in own}
    assert (by_ubigeo["200406"].id, by_ubigeo["200608"].id) == ("salitral-morropon", "salitral-sullana")
    assert (by_ubigeo["200602"].id, by_ubigeo["200802"].id) == ("bellavista", "bellavista-de-la-union")


def test_new_districts_take_a_river_station_only_from_their_own_district():
    """D95: de los 33 distritos nuevos, solo cuatro tienen estación de río en el distrito (stations.yml); los demás quedan
    sin estación de referencia, nunca la más cercana. Lancones tiene dos: La Ardilla (la de referencia) y Alamor (la
    primera de aguas arriba)."""
    by_id = {p.id: p for p in places().places}
    new = {"ayabaca", "frias", "jilili", "lagunas", "montero", "pacaipampa", "paimas", "sapillica", "sicchez", "suyo",
           "huancabamba", "canchaque", "el-carmen-de-la-frontera", "huarmaca", "lalaquiz", "san-miguel-de-el-faique", "sondor",
           "sondorillo", "buenos-aires", "chalaco", "la-matanza", "salitral-morropon", "san-juan-de-bigote",
           "santa-catalina-de-mossa", "santo-domingo", "yamango", "lancones", "parinas", "el-alto", "la-brea", "lobitos",
           "los-organos", "mancora"}
    assert len(new) == 33 and new <= set(by_id)
    with_station = {i: (by_id[i].river_station, by_id[i].upstream) for i in new if by_id[i].river_station}
    assert with_station == {
        "salitral-morropon": ("47E067B6", []),
        "san-juan-de-bigote": ("47E074C0", []),
        "suyo": ("47E9177A", ["47E0C74E"]),
        # D97: Alamor no va aguas arriba (su estación queda 1,6 km al noroeste de La Ardilla): «También en el distrito».
        "lancones": ("47E09732", ["47E9177A"]),
    }
    assert all("cercanía" in by_id[i].sources["river_station"] for i in new - set(with_station))
    # La estación de cada uno cae en el polígono de su distrito.
    geo = {f["properties"]["ubigeo"]: f["geometry"] for f in districts()["features"]}
    stations = {s.code: s for s in load_config().stations}
    for i in ("salitral-morropon", "san-juan-de-bigote", "suyo", "lancones"):
        s = stations[by_id[i].river_station]
        assert inside(geo[by_id[i].ubigeo], s.lon, s.lat), i
    alamor = stations["47E0D438"]
    assert inside(geo[by_id["lancones"].ubigeo], alamor.lon, alamor.lat) and by_id["lancones"].also_in_district == ["47E0D438"]
    # Las estaciones de lluvia diaria del Salitral de Morropón no son las del de Sullana.
    codes = lambda i: {s.code for s in by_id[i].rain_stations}  # noqa: E731
    assert {"47E067B6", "P-5.3398_-79.8579"} <= codes("salitral-morropon") and not codes("salitral-morropon") & codes("salitral-sullana")
    assert by_id["salitral-morropon"].rain_zone == "piura-alto" and by_id["salitral-sullana"].rain_zone == "bajo-chira"
    assert by_id["parinas"].aliases == ["Talara"]
