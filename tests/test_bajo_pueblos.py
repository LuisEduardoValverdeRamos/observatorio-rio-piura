"""Bajo Piura: fichas de los pueblos (pipeline/config/bajo_pueblos.yml) contra impacts.yml."""

from __future__ import annotations

import yaml

from pipeline.settings import CONFIG_DIR


def towns_doc() -> dict:
    return yaml.safe_load((CONFIG_DIR / "bajo_pueblos.yml").read_text(encoding="utf-8"))


def lower_piura_rows() -> list[dict]:
    impacts = yaml.safe_load((CONFIG_DIR / "impacts.yml").read_text(encoding="utf-8"))
    return next(a for a in impacts["areas"] if a["id"] == "bajo-piura")["rows"]


def test_each_town_fact_is_in_impacts_yml_with_the_same_year_and_source():
    rows = lower_piura_rows()
    facts = [(t["name"], f) for t in towns_doc()["towns"] for f in t["facts"]]
    assert len(facts) == 8
    for name, f in facts:
        assert f["year"] in ("2017", "2023"), name
        same = [r for r in rows if r["year"] == f["year"] and any(s["label"] == f["label"] and s["url"] == f["url"] for s in r["sources"])]
        assert same, f"{name} {f['year']}: ninguna fila de impacts.yml de ese año con la fuente «{f['label']}»"
        # La fila dice lo que dice la ficha (los trozos que la sostienen están en su texto).
        assert any(all(e in r["text"] for e in f["evidence"]) for r in same), f"{name} {f['year']}: el texto no está en impacts.yml"
        # El nombre corto de la fuente sale de su etiqueta.
        assert f["source"].split()[-1] in f["label"], name


def test_the_2023_seepage_is_in_catacaos_not_in_rinconada_llicuar():
    towns = {t["name"]: t for t in towns_doc()["towns"]}
    assert "Rinconada Llicuar" not in towns
    assert any("Rinconada de Catacaos" in f["text"] and f["source"] == "Correo" for f in towns["Catacaos"]["facts"])
