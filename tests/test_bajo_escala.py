"""Bajo Piura, ajustes del 15-dic-2026: el esquema recortado al oeste (analysis/mapa/build_map.py), la proporción de la
caja en style.css igual a la del dibujo, la página más ancha desde 1440 px y el enlace al autor en las fichas de los
pueblos sin registro (build_site.py, del pie)."""

from __future__ import annotations

import importlib.util
import json
import re
import sys

import pytest

from pipeline.settings import ROOT

SVG = ROOT / "site" / "_inc" / "mapa-bajo.svg"
CSS = ROOT / "site" / "css" / "style.css"
FOOTER = ROOT / "site" / "_inc" / "footer.html"


def build_map():
    spec = importlib.util.spec_from_file_location("build_map", ROOT / "analysis" / "mapa" / "build_map.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod  # dataclasses lo busca ahí
    spec.loader.exec_module(mod)
    return mod


def view_box() -> list[float]:
    return [float(v) for v in re.search(r'class="basin-map bajo-map" viewBox="([^"]+)"', SVG.read_text(encoding="utf-8")).group(1).split()]


def mapcol_vars(phone: bool = False) -> dict[str, float]:
    """--vbx, --vbw y --vbh de .bp-mapcol en style.css (o los del celular, hasta 600 px)."""
    css = CSS.read_text(encoding="utf-8")
    pat = r"@media \(max-width: 600px\) \{ \.bp-mapcol \{([^}]*)\} \}" if phone else r"\n\.bp-mapcol \{([^}]*)\}"
    return {k: float(v) for k, v in re.findall(r"--(vb[xwh]):\s*([\d.]+)", re.search(pat, css).group(1))}


def test_the_map_is_cropped_to_the_west_and_the_svg_is_up_to_date():
    m = build_map()
    x0, x1 = m.BAJO_CROP
    assert view_box() == [x0, -m.BAJO_TOP, x1 - x0, round(m.BAJO.height + m.BAJO_TOP)]
    # Recorte al oeste: la bahía queda como franja (antes, x desde 0) y al este no se corta «Puente Eguiguren» (x = 370).
    assert 0 < x0 <= 30 and 380 <= x1 <= m.BAJO.width
    # El archivo versionado es el que arma build_map.py hoy (sin red: con geometria.json).
    g = json.loads(m.GEOM.read_text(encoding="utf-8"))
    assert m.build_bajo(g) == SVG.read_text(encoding="utf-8")


def test_box_proportion_in_css_matches_the_drawing_and_phones_see_it_whole():
    x, y, w, h = view_box()
    assert mapcol_vars() == {"vbx": x, "vbw": w, "vbh": h}
    # Hasta 600 px el dibujo se ve entero: el mar del SVG cubre ese marco (app.js, fitView, cambia el viewBox).
    phone = mapcol_vars(phone=True)
    sea = re.search(r'<rect class="m-sea" x="([\d.]+)" y="[-\d.]+" width="([\d.]+)"', SVG.read_text(encoding="utf-8"))
    assert phone == {"vbx": float(sea.group(1)), "vbw": float(sea.group(2))}


def test_labels_drawn_by_build_map_stay_inside_the_crop():
    svg = SVG.read_text(encoding="utf-8")
    x0, _, w, _ = view_box()
    # La bahía, al medio de su franja; la escala de 10 km, a la derecha y dentro.
    bay = [float(v) for v in re.findall(r'<text class="m-water" x="([\d.]+)" y="[\d.]+" text-anchor="middle">(?:Bahía de|Sechura)</text>', svg)]
    assert len(bay) == 2 and all(x0 + 40 <= x <= 95 for x in bay)
    scale = re.search(r'<path class="m-scale" d="M([\d.]+) [\d.]+V[\d.]+H([\d.]+)V', svg)
    assert x0 < float(scale.group(1)) and float(scale.group(2)) <= x0 + w - 16
    # El conector de las tarjetas empieza en su borde derecho (style.css: 2 % y 132 unidades desde el borde).
    link = re.search(r'<path class="m-link" d="M([\d.]+) ', svg)
    assert abs(float(link.group(1)) - (x0 + 0.02 * w + 132)) < 2


def test_wide_screens_get_a_wider_page_and_rail_only_on_this_page():
    css = CSS.read_text(encoding="utf-8")
    wide = re.search(r"@media \(min-width: 1440px\) \{(.*?)\n\}", css, re.S).group(1)
    # La página crece solo lo que el mapa necesita, entre 1 080 y 1 360 px.
    assert re.search(r"\.bp-wrap \{ max-width: clamp\(1080px, calc\(400px \+ 32px \+ \(100vh - 200px\) \* 364 / 633 \+ 64px\), 1360px\); \}", wide)
    assert ".bp-grid { grid-template-columns: 400px minmax(0, 1fr); }" in wide
    # El mapa, del mismo alto que con menos de 1440 px: cabe entero en la primera pantalla.
    assert "85vh" not in wide and ".bajo-map .m-name { font-size: 12.65px; }" in wide
    page = (ROOT / "site" / "bajo-piura.html").read_text(encoding="utf-8")
    assert page.count('class="wrap bp-wrap"') == 2
    assert not any("bp-wrap" in p.read_text(encoding="utf-8") for p in (ROOT / "site").glob("*.html") if p.name != "bajo-piura.html")


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("escala") / "sitio")


def test_towns_without_a_record_link_to_the_author_like_the_footer(site):
    from pipeline.build_site import author_url

    footer = FOOTER.read_text(encoding="utf-8")
    href = re.search(r'<a [^>]*href="([^"]+)"[^>]*>Escribir al autor</a>', footer).group(1)
    assert author_url() == href and href.startswith("https://")
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    raw = re.search(r'<script type="application/json" id="bajo-pueblos">(.*?)</script>', page, re.S).group(1)
    data = json.loads(raw)
    assert data["write"] == href and data["ask"] == "Escriba al autor"
    assert data["none"].endswith("¿Sabe qué pasó aquí en esas crecidas?")
    # Ninguna dirección de correo en las fichas.
    assert "@" not in raw and "mailto" not in raw
