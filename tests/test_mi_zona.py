"""«Mi zona» en el sitio armado (D62, build_site.write_places): el índice del buscador en todas las páginas, la vista de
cada lugar dentro de mi-zona.html y la geometría de los distritos en un archivo aparte, que sw.js guarda."""

from __future__ import annotations

import gzip
import json
import re

import pytest

from pipeline.build_site import DISTRICT_PROPS, PLACE_VIEW, json_script
from pipeline.settings import CONFIG_DIR


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("mizona") / "sitio")


def places() -> list[dict]:
    return json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8"))["places"]


def embedded(page: str, element_id: str):
    m = re.search(rf'<script type="application/json" id="{element_id}">(.*?)</script>', page, re.S)
    assert m, f"falta #{element_id}"
    return json.loads(m.group(1))


def test_every_page_carries_the_search_index_and_no_marker_is_left(site):
    expected = [p["id"] for p in places()]
    for page_path in sorted(site.glob("*.html")):
        page = page_path.read_text(encoding="utf-8")
        assert "<!--PLACES_INDEX-->" not in page and "<!--MZ_CFG-->" not in page, page_path.name
        if 'id="hs"' not in page:
            continue
        index = embedded(page, "lugares")
        assert [p["id"] for p in index] == expected, page_path.name
        # Solo lo que usa el buscador: nada de coordenadas, estaciones ni fuentes.
        assert all(set(p) <= {"id", "name", "kind", "district", "province", "aliases"} for p in index)
        assert all(p.get("aliases") != [] for p in index), "un lugar sin alias no lleva la clave"


def test_search_index_is_small(site):
    index = re.search(r'<script type="application/json" id="lugares">.*?</script>', (site / "lluvia.html").read_text(encoding="utf-8"), re.S).group(0)
    assert len(gzip.compress(index.encode("utf-8"), 9)) < 1500


def test_mi_zona_page_has_the_view_of_every_place(site):
    page = (site / "mi-zona.html").read_text(encoding="utf-8")
    cfg = embedded(page, "mz-cfg")
    assert set(cfg) == {"frame", "places", "zones", "facts", "write", "ravines_doc"}
    assert [p["id"] for p in cfg["places"]] == [p["id"] for p in places()]
    assert all(set(p) == set(PLACE_VIEW) for p in cfg["places"])
    # La proyección es la del mapa de la portada; las zonas y los hechos, los de sus YAML.
    assert set(cfg["frame"]) == {"lon0", "lat0", "kx", "ky"}
    assert cfg["zones"]["ciudad-bajo-piura"] and cfg["zones"]["bajo-chira"]
    assert "Catacaos" in cfg["facts"] and all({"year", "text", "source", "url"} <= set(f) for f in cfg["facts"]["Catacaos"])
    assert cfg["ravines_doc"].endswith("/blob/main/docs/quebradas.md")
    assert 'src="js/mi-zona.js"' in page and 'id="mz-map"' in page


def test_district_geometry_goes_apart_with_only_what_the_site_uses(site):
    geo = json.loads((site / "geo" / "distritos.json").read_text(encoding="utf-8"))
    assert len(geo["features"]) == 65
    assert all(set(f["properties"]) == set(DISTRICT_PROPS) for f in geo["features"])
    assert "INEI" in geo["source"]
    # No va en la carga inicial de ninguna página.
    for page_path in site.glob("*.html"):
        assert "distritos.json" not in page_path.read_text(encoding="utf-8"), page_path.name
    assert len(gzip.compress((site / "geo" / "distritos.json").read_bytes(), 9)) < 25_000


def test_service_worker_keeps_the_districts_but_not_the_basins(site):
    sw = (site / "sw.js").read_text(encoding="utf-8")
    skip = re.search(r"const SKIP = /(.*)/;", sw).group(1)
    assert re.search(skip, "/observatorio-rio-piura/geo/cuencas.json")
    assert not re.search(skip, "/observatorio-rio-piura/geo/distritos.json")


def test_json_script_cannot_close_or_leave_open_its_own_tag():
    text = "</script><script>alert(1)</script> <!--<script"
    tag = json_script("x", {"text": text})
    body = tag[len('<script type="application/json" id="x">'):-len("</script>")]
    assert "<" not in body and tag.endswith("</script>")
    assert json.loads(body) == {"text": text}
