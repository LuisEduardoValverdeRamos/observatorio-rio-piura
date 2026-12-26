"""Bajo Piura: los hechos de los lugares (pipeline/config/bajo_pueblos.yml) contra data/impactos.json y su paso a Mi zona.
Hasta D94 eran las fichas de los pueblos del esquema de la página Bajo Piura (site/_inc/mapa-bajo.svg); el esquema y la
página se fueron a Mi zona, y con ellos sus pruebas."""

from __future__ import annotations

import json
import re

import pytest
import yaml

from pipeline.settings import CONFIG_DIR, IMPACTS_PATH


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


def test_each_town_is_a_place_of_the_lower_piura_group_in_mi_zona():
    # D94: Mi zona busca los hechos por el nombre del lugar (places.json); todos son del grupo Bajo Piura.
    places = json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8"))["places"]
    group = {p["name"] for p in places if p.get("impacts_anchor") == "impactos.html#bajo-piura"}
    doc = towns_doc()
    assert {t["name"] for t in doc["towns"]} == {"Catacaos", "Cura Mori", "El Tallán", "Pedregal Grande", "Narihualá", "Simbilá"}
    assert {t["name"] for t in doc["towns"]} <= group
    # Los textos de la ficha sin registro eran de la página (Mi zona tiene el suyo, historyHtml).
    assert set(doc) == {"towns"}


def test_towns_go_into_mi_zona_without_their_evidence(site):
    page = (site / "mi-zona.html").read_text(encoding="utf-8")
    raw = re.search(r'<script type="application/json" id="mz-cfg">(.*?)</script>', page, re.S).group(1)
    facts = json.loads(raw)["facts"]
    assert list(facts) == [t["name"] for t in towns_doc()["towns"]]
    for name, items in facts.items():
        for f in items:
            assert set(f) == {"year", "text", "source", "url"}, name
            assert f["url"].startswith("https://")
