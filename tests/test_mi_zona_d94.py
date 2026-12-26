"""D94 (a pedido de Luis, 26-dic-2026): la página Bajo Piura pasó a Mi zona. En el sitio armado: bajo-piura.html es una
redirección (noindex, con enlace a la vista) al grupo Bajo Piura de Mi zona, con los lugares del grupo para los enlaces
#pueblo=…; el aviso de que el río en la ciudad no adelanta al Bajo Piura, en Mi zona, con el texto y las cifras que tenía
la página (rio.html#tiempos y data/impactos.json); y los enlaces que llevaban a la página llevan al grupo. El filtro se
prueba en tests/js/mi-zona-d94.test.mjs; lo que necesita un navegador, en tests/navegador/bajo-piura-94.mjs."""

from __future__ import annotations

import json
import re

import pytest

from pipeline.build_site import LOWER_PIURA_ANCHOR, load_places, plain_key
from pipeline.settings import IMPACTS_PATH, ROOT

GROUP = "mi-zona.html#grupo=bajo-piura"


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("d94") / "sitio")


def test_the_group_is_the_17_places_of_the_lower_piura_impacts_zone():
    group = [p for p in load_places() if p.get("impacts_anchor") == LOWER_PIURA_ANCHOR]
    assert len(group) == 17
    assert sum(p["kind"] == "distrito" for p in group) == 11 and sum(p["kind"] != "distrito" for p in group) == 6
    # La misma regla en mi-zona.js.
    js = (ROOT / "site" / "js" / "mi-zona.js").read_text(encoding="utf-8")
    assert 'has: (p) => p.impacts_anchor === "impactos.html#bajo-piura"' in js


def test_lower_piura_page_is_a_static_redirect_to_the_group(site):
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    head = page.split("</head>")[0]
    assert '<meta name="robots" content="noindex">' in head and '<link rel="canonical" href="mi-zona.html">' in head
    assert f'<noscript><meta http-equiv="refresh" content="0; url={GROUP}"></noscript>' in head
    assert f'var destino = "{GROUP}";' in head and "location.replace(destino);" in head
    # Enlace visible, sin barra, pie, datos ni scripts de la página vieja.
    main = page[page.index("<main") : page.index("</main>")]
    assert f'<a href="{GROUP}">Mi zona</a>' in main
    for gone in ("js/app.js", "data/latest.json", "bajo-pueblos", "basin-map", "<footer>", "<!--@include", "BP_LUGARES"):
        assert gone not in page, gone


def test_town_links_go_to_the_place_if_it_is_in_the_group(site):
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    places = json.loads(re.search(r"var lugares = (\{.*?\});", page).group(1))
    group = {plain_key(p["name"]): p["id"] for p in load_places() if p.get("impacts_anchor") == LOWER_PIURA_ANCHOR}
    assert places == group and len(places) == 17
    # Los 16 pueblos del esquema que tenía la página (data-name de mapa-bajo.svg, D79) tienen su lugar.
    old = ["Catacaos", "Cura Mori", "La Arena", "El Tallán", "La Unión", "Vice", "Bellavista de la Unión", "Rinconada Llicuar",
           "Bernal", "Cristo Nos Valga", "Sechura", "La Legua", "Simbilá", "Narihualá", "Pedregal Grande", "Pedregal Chico"]
    assert all(plain_key(n) in places for n in old)
    assert places["NARIHUALA"] == "narihuala" and places["CURA MORI"] == "cura-mori"
    # Bellavista (Sullana) no es del grupo: un #pueblo=Bellavista va al grupo, no a Sullana.
    assert "BELLAVISTA" not in places


def test_mi_zona_carries_the_lower_piura_notice_with_the_same_figures(site):
    page = (site / "mi-zona.html").read_text(encoding="utf-8")
    box = re.search(r'<div class="notice mz-timing" id="mz-timing" hidden>(.*?)</div></div>', page, re.S).group(1)
    assert "<p><strong>El río en la ciudad no adelanta al Bajo Piura.</strong></p>" in box
    folded = box[box.index("<details") :]
    assert "<summary><span>Por qué</span></summary>" in folded
    # 2017, según INDECI: la fila de data/impactos.json con su fuente.
    impacts = json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))
    rows = next(z for z in impacts["zonas"] if z["id"] == "bajo-piura")["filas"]
    row = next(r for r in rows if r["anio"] == "2017" and "06:00 del 27 de marzo" in r["relato"])
    assert "en la ciudad, en Catacaos, en Cucungará (Cura Mori)" in row["relato"]
    assert "hacia las 06:00 del 27 de marzo, en la ciudad, en Catacaos y en Cucungará (Cura Mori)" in folded
    indeci = next(s["url"] for s in row["fuentes"] if "indeci" in s["url"])
    assert f'href="{indeci}"' in folded
    # Los tiempos de rio.html#tiempos: la subida, 5, 10 y 24 horas después; el pico, entre 14 y 37.
    rio = (ROOT / "site" / "rio.html").read_text(encoding="utf-8")
    assert "el pico llegó a la ciudad entre 14 y 37 horas después que a Puente Ñácara" in rio and "5, 10 y 24 horas después" in rio
    assert "la subida llegó a la ciudad entre 5 y 24 horas después que a Ñácara, y el pico, entre 14 y 37 horas después" in folded
    assert '<a href="rio.html#tiempos">estimación del observatorio</a>' in folded
    # La frase va a la vista; el resto, plegado y cerrado.
    assert box.index("no adelanta") < box.index("<details") and "<details class=\"fold\" open" not in box


def test_links_that_went_to_the_page_go_to_the_group(site):
    impactos = (site / "impactos.html").read_text(encoding="utf-8")
    assert impactos.count(f'<a href="{GROUP}">Bajo Piura ahora</a>') == 2
    assert 'href="bajo-piura.html"' not in impactos.split("<footer>")[0].split("</header>")[-1]
    principal = (ROOT / "site" / "js" / "principal.js").read_text(encoding="utf-8")
    app = (ROOT / "site" / "js" / "app.js").read_text(encoding="utf-8")
    assert f'<a href="{GROUP}">Ver Bajo Piura</a>' in principal
    assert f'<a href=\\"{GROUP}\\">Ver el Bajo Piura en Mi zona</a>' in app
    for name in ("principal.js", "app.js", "mi-zona.js", "comun.js"):
        assert "bajo-piura.html" not in (ROOT / "site" / "js" / name).read_text(encoding="utf-8").replace("bajo-piura.html#pueblo=…", ""), name
    mz = (site / "mi-zona.html").read_text(encoding="utf-8")
    assert "Ver de cerca en el mapa del Bajo Piura" not in mz


def test_app_js_keeps_only_what_rios_and_avisos_use():
    app = (ROOT / "site" / "js" / "app.js").read_text(encoding="utf-8")
    for gone in ("renderBajo", "setupLowerPiura", "setupTowns", "tipSpot", "townHtml", "fitView", "rainNoticeHtml", "bajo-city"):
        assert gone not in app, gone
    comun = (ROOT / "site" / "js" / "comun.js").read_text(encoding="utf-8")
    for gone in ("function cityCard(", "function upstreamCard(", "function stationCard(", "function upstreamNotesHtml(",
                 "function rainNoticeHtml(", "function bajoRainClause(", "BAJO_DISTRICTS"):
        assert gone not in comun, gone
    # Lo que sigue usando Mi zona. D98: bajoVerdict se borró (Mi zona arma su veredicto desde D96).
    assert "function warningNote(" in comun and "function bajoVerdict(" not in comun and "function cityCalm(" not in comun
