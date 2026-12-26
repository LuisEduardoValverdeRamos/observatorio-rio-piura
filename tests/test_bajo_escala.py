"""Bajo Piura, ajustes del 15-dic-2026: lo que queda después de D94, cuando la página y su esquema (mapa-bajo.svg, de
analysis/mapa/build_map.py) se fueron a Mi zona: el contenedor común de las páginas desde 1440 px y el enlace al autor
(build_site.py, del pie), que ahora va en Mi zona («Qué pasó aquí» sin registro)."""

from __future__ import annotations

import json
import re

import pytest

from pipeline.settings import ROOT

CSS = ROOT / "site" / "css" / "style.css"
FOOTER = ROOT / "site" / "_inc" / "footer.html"


def test_wide_screens_get_the_common_container_and_no_lower_piura_rules():
    css = CSS.read_text(encoding="utf-8")
    # El contenedor de todas las páginas (D60): 1 200 px y 1 360 desde una ventana de 1 440.
    assert ".page .wrap { max-width: 1200px; }" in css
    assert "@media (min-width: 1440px) { .page .wrap { max-width: 1360px; } }" in css
    assert "bp-wrap" not in css
    # D94: sin las reglas de la página Bajo Piura y de su esquema.
    for gone in (".bp-grid", ".bp-rail", ".bp-mapcol", ".bajo-map", ".m-town-g", ".bp-chip", ".bp-tip", "--vbw"):
        assert gone not in css, gone
    assert not (ROOT / "site" / "_inc" / "mapa-bajo.svg").exists()


def test_the_map_script_no_longer_builds_the_lower_piura_drawing():
    src = (ROOT / "analysis" / "mapa" / "build_map.py").read_text(encoding="utf-8")
    assert "def build_bajo(" not in src and "OUT_BAJO" not in src and "osm3.json\")" not in src


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("escala") / "sitio")


def test_places_without_a_record_link_to_the_author_like_the_footer(site):
    from pipeline.build_site import author_url

    footer = FOOTER.read_text(encoding="utf-8")
    href = re.search(r'<a [^>]*href="([^"]+)"[^>]*>Escribir al autor</a>', footer).group(1)
    assert author_url() == href and href.startswith("https://")
    page = (site / "mi-zona.html").read_text(encoding="utf-8")
    raw = re.search(r'<script type="application/json" id="mz-cfg">(.*?)</script>', page, re.S).group(1)
    assert json.loads(raw)["write"] == href
    # Ninguna dirección de correo en los hechos.
    facts = json.dumps(json.loads(raw)["facts"], ensure_ascii=False)
    assert "@" not in facts and "mailto" not in facts
