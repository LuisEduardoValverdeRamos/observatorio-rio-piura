"""Bajo Piura: fichas de los pueblos (pipeline/config/bajo_pueblos.yml) contra data/impactos.json, su inserción en la página
y el esquema del río (site/_inc/mapa-bajo.svg, de analysis/mapa/build_map.py)."""

from __future__ import annotations

import json
import re

import pytest
import yaml

from pipeline.settings import CONFIG_DIR, IMPACTS_PATH, ROOT

SVG = ROOT / "site" / "_inc" / "mapa-bajo.svg"


def towns_doc() -> dict:
    return yaml.safe_load((CONFIG_DIR / "bajo_pueblos.yml").read_text(encoding="utf-8"))


def lower_piura_rows() -> list[dict]:
    impacts = json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))
    return next(z for z in impacts["zonas"] if z["id"] == "bajo-piura")["filas"]


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("bajo") / "sitio")


def test_each_town_fact_is_in_impactos_json_with_the_same_year_and_source():
    rows = lower_piura_rows()
    facts = [(t["name"], f) for t in towns_doc()["towns"] for f in t["facts"]]
    assert len(facts) == 8
    for name, f in facts:
        assert f["year"] in ("2017", "2023"), name
        same = [r for r in rows if r["anio"] == f["year"] and any(s["texto"] == f["label"] and s["url"] == f["url"] for s in r["fuentes"])]
        assert same, f"{name} {f['year']}: ninguna fila de impactos.json de ese año con la fuente «{f['label']}»"
        # La fila dice lo que dice la ficha (los trozos que la sostienen están en su texto).
        assert any(all(e in r["relato"] for e in f["evidence"]) for r in same), f"{name} {f['year']}: el texto no está en impactos.json"
        # El nombre corto de la fuente sale de su etiqueta.
        assert f["source"].split()[-1] in f["label"], name


def test_the_2023_seepage_is_in_catacaos_not_in_rinconada_llicuar():
    towns = {t["name"]: t for t in towns_doc()["towns"]}
    assert "Rinconada Llicuar" not in towns
    assert any("Rinconada de Catacaos" in f["text"] and f["source"] == "Correo" for f in towns["Catacaos"]["facts"])


def test_towns_are_on_the_map_and_the_rest_say_there_is_no_fact():
    svg = SVG.read_text(encoding="utf-8")
    on_map = re.findall(r'<g class="m-town-g" data-name="([^"]+)">', svg)
    # D79: con Pedregal Chico (un centro poblado de Mi zona), 16.
    assert len(on_map) == 16 and len(set(on_map)) == 16 and "Pedregal Chico" in on_map
    doc = towns_doc()
    assert {t["name"] for t in doc["towns"]} == {"Catacaos", "Cura Mori", "El Tallán", "Pedregal Grande", "Narihualá", "Simbilá"}
    assert {t["name"] for t in doc["towns"]} <= set(on_map)
    assert doc["none"] == "Sin registro de 2017 ni 2023 en el archivo del observatorio. ¿Sabe qué pasó aquí en esas crecidas?"
    assert doc["ask"] == "Escriba al autor"


def test_lower_piura_svg_has_the_extended_canvas_and_no_old_labels():
    svg = SVG.read_text(encoding="utf-8")
    # El lienzo, recortado al oeste (tests/test_bajo_escala.py); el mar cubre el marco entero.
    assert 'viewBox="24 -50 364 633"' in svg and '<rect class="m-sea" x="0" y="-50" width="400" height="633"/>' in svg
    assert "Viene de Tambogrande" not in svg and "124 km" not in svg.split("<desc")[0] + svg.split("</desc>")[1]
    # El río en capas (corredor, flujo, tramo de la ciudad), el conector de las tarjetas y el punto de la estación.
    for part in ('class="m-corr"', 'class="m-flow"', 'id="bajo-reach"', 'class="m-link"', 'id="bajo-station"'):
        assert part in svg, part


def test_towns_go_into_the_page_as_json_without_their_evidence(site):
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    assert "<!--BAJO_PUEBLOS-->" not in page
    raw = re.search(r'<script type="application/json" id="bajo-pueblos">(.*?)</script>', page, re.S).group(1)
    data = json.loads(raw)
    assert data["none"] == towns_doc()["none"]
    assert [t["name"] for t in data["towns"]] == [t["name"] for t in towns_doc()["towns"]]
    for town in data["towns"]:
        for f in town["facts"]:
            assert set(f) == {"year", "text", "source", "url"}
            assert f["url"].startswith("https://")


def test_lower_piura_page_works_without_javascript(site):
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    main = page.split('<main id="contenido"', 1)[1].split("</main>", 1)[0]
    # El esquema, las dos preguntas, el aviso de que hace falta JavaScript y los 124 km se ven sin datos.
    assert 'class="basin-map bajo-map"' in main and "<noscript>" in main
    assert main.count("<details") == 2 and "<details hidden" not in main
    assert "¿Cuánto tarda el agua en llegar al Bajo Piura?" in main and "¿Qué pasó con caudales parecidos?" in main
    assert re.search(r'<span class="bp-gap" style="right: 2%; top: [\d.]+%">124 km sin estación<br>hasta el mar</span>', main)
    # Lo que dice «toque un pueblo» solo aparece cuando las fichas funcionan.
    assert '<span id="bp-tap" hidden>' in main
