"""D93: «Cómo funciona el río», una página por río. rio-chira.html con el molde de rio.html: sus estaciones en el orden de
stations.yml, la escala de «¿Cuánto aguanta el río?» con los hechos de data/impactos.json (zona bajo-chira) y los
umbrales de Puente Simón Rodríguez, sin hora de llegada (transit.yml no trae ninguna para el Chira) y armada con espacio
duro en los miles."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
import yaml

from pipeline import build_site
from pipeline.settings import CONFIG_DIR, DATA_DIR, IMPACTS_PATH, ROOT

FIXTURES = Path(__file__).parent / "fixtures"
NBSP = " "
CHIRA_PAGE = ROOT / "site" / "rio-chira.html"


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    # Umbrales y caudales de una copia fija de latest.json (28-nov-2026), no de data/.
    mp = pytest.MonkeyPatch()
    mp.setattr(build_site, "LATEST_PATH", FIXTURES / "latest.json")
    mp.setattr(build_site, "PUBLIC_URL", "https://ejemplo.org/observatorio/")
    out = build_site.build(tmp_path_factory.mktemp("d93") / "sitio")
    yield out
    mp.undo()


def read(out: Path, name: str) -> str:
    return (out / name).read_text(encoding="utf-8")


def plain(html: str) -> str:
    return re.sub(r"<[^>]+>", "", html).replace(NBSP, " ")


def chira_stations() -> list[dict]:
    cfg = yaml.safe_load((CONFIG_DIR / "stations.yml").read_text(encoding="utf-8"))
    return sorted((s for s in cfg["stations"] if s["river_id"] == "chira"), key=lambda s: s["order"])


def test_the_page_is_built_with_route_title_preview_and_hard_spaces(site):
    page = read(site, "rio-chira.html")
    assert "<title>Cómo funciona el río Chira · Observatorio Río Piura</title>" in page
    assert page.count("<h1") == 1 and "<h1>Cómo funciona el río Chira</h1>" in page
    # La ruta usa el nombre de la entrada del menú, que es una sola y lleva a rio.html.
    assert '<nav class="breadcrumb" aria-label="Ruta"><a href="./">Mapa</a> <span aria-hidden="true">›</span> Cómo funciona el río</nav>' in page
    menu = re.search(r'<nav class="service-nav".*?</nav>', page, re.S).group(0)
    assert menu.count("Cómo funciona el río") == 1 and "rio-chira.html" not in menu
    assert '<link rel="canonical" href="https://ejemplo.org/observatorio/rio-chira.html">' in page
    # build_site pone el espacio duro también en esta página (lista de páginas de texto).
    assert f"2{NBSP}945{NBSP}m³/s" in page and f"40,91{NBSP}km" in page
    assert "<!--@include" not in page


def test_stations_follow_stations_yml_and_carry_their_live_slots():
    page = CHIRA_PAGE.read_text(encoding="utf-8")
    codes = re.findall(r'data-station="(\w+)"', page)
    assert codes == [s["code"] for s in chira_stations()]
    # Cada estación con su nombre en el aria-label del nodo (rio.js lo reemplaza con el estado).
    for s in chira_stations():
        assert f'aria-label="Estación {s["name"]}"' in page, s["name"]


def test_scale_has_the_five_facts_of_impactos_and_the_thresholds_of_simon_rodriguez(site):
    zone = next(z for z in json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))["zonas"] if z["id"] == "bajo-chira")
    code = zone["estacion_referencia"]
    th = next(s for s in chira_stations() if s["code"] == code)["thresholds"]
    page = CHIRA_PAGE.read_text(encoding="utf-8")
    scale = re.search(r'<ol class="rio-scale">(.*?)</ol>', page, re.S).group(1)
    items = re.findall(r'<li data-flow="(\d+)"( class="rio-scale-th" data-level="(\w+)")?>(.*?)</li>', scale, re.S)
    flows = [int(f) for f, *_ in items]
    assert flows == sorted(flows, reverse=True)
    facts = [(int(f), body) for f, th_attr, _, body in items if not th_attr]
    assert len(facts) == len(zone["filas"]) == 5
    for (flow, body), row in zip(facts, sorted(zone["filas"], key=lambda r: -r["caudal"])):
        assert flow == round(row["caudal"])
        assert f'href="impactos.html#{build_site.row_anchor(zone, row)}"' in body
        assert f'<span class="y">{row["anio"]}' in body and (row["fecha"] in body if row["fecha"] else True)
        assert f'<span class="s">{row["resumen"]}</span>' in body
        if row["calidad_cifra"] == "media diaria":
            assert "<small>media diaria</small>" in body
    levels = {"amarillo": "yellow", "naranja": "orange", "rojo": "red"}
    thresholds = [(int(f), level) for f, th_attr, level, _ in items if th_attr]
    assert sorted(thresholds) == sorted((round(th[levels[level]]), level) for level in levels)
    # Los umbrales escritos bajo la estación, los mismos.
    line = plain(re.search(r'<p class="rio-th">(.*?)</p>', page).group(1))
    n = lambda v: f"{v:,.0f}".replace(",", " ")
    assert line == f"Umbrales de SENAMHI: amarillo {n(th['yellow'])} m³/s, naranja {n(th['orange'])} m³/s y rojo {n(th['red'])} m³/s."
    # Cada fila lleva a su ancla de «Qué pasó en cada zona».
    impacts = read(site, "impactos.html")
    for row in zone["filas"]:
        assert f'id="{build_site.row_anchor(zone, row)}"' in impacts
    # Sin cifra de capacidad del cauce, y los caudales de otra estación, dichos.
    inset = page[page.index('id="capacidad"'):page.index('id="desembocadura"')]
    assert "No hay una cifra publicada de la capacidad del cauce del Chira" in inset
    assert "Puente Sullana, otra estación" in inset and 'href="impactos.html#bajo-chira"' in inset


def test_no_arrival_time_for_the_chira():
    links = yaml.safe_load((CONFIG_DIR / "transit.yml").read_text(encoding="utf-8"))
    codes = {s["code"] for s in chira_stations()}
    assert not [l for l in links if l["from_code"] in codes or l.get("to_code") in codes]
    page = CHIRA_PAGE.read_text(encoding="utf-8")
    assert "El observatorio no tiene estimación de cuánto tarda el agua en bajar por el Chira" in page
    assert "el sitio no da horas de llegada para este río" in page
    # Las dos distancias oficiales son las de docs/tiempos-transito.md §3.
    doc = (ROOT / "docs" / "tiempos-transito.md").read_text(encoding="utf-8")
    assert "**40,91 km** [oficial]" in doc and "**63 km** [oficial]" in doc
    assert "40,91 km" in page and "63 km" in page


def test_altitudes_are_those_of_the_senamhi_catalog():
    cache = DATA_DIR / "cache" / "estaciones_activas.json"
    if not cache.exists():
        pytest.skip("sin copia del catálogo de estaciones")
    alt = {s["stationId"]: s["altitude"] for s in json.loads(cache.read_text(encoding="utf-8"))["stations"]}
    page = CHIRA_PAGE.read_text(encoding="utf-8")
    river = page[page.index('<div class="rio">'):page.index('<section class="rio-tail"')]
    rail = dict(re.findall(r'data-station="(\w+)"[^>]*>\s*<p class="rio-alt">.*?</span>(\d+) m</p>', river, re.S))
    # Solo el cauce principal va en el riel (los afluentes no): El Ciruelo, La Ardilla y Simón Rodríguez.
    assert rail == {"47E9177A": "225", "47E09732": "134", "47E0B1DE": "12"}
    assert all(alt[c] == int(v) for c, v in rail.items())


def test_rio_html_keeps_its_anchors_and_leads_to_the_chira(site):
    page = read(site, "rio.html")
    assert "<h1>Cómo funciona el río Piura</h1>" in page
    for anchor in ("capacidad", "tiempos", "poechos"):
        assert page.count(f'id="{anchor}"') == 1, anchor
    assert 'href="rio-chira.html#poechos"' in page and 'href="rio-chira.html#capacidad"' in page
    chira = read(site, "rio-chira.html")
    for anchor in ("poechos", "capacidad", "tiempos"):
        assert chira.count(f'id="{anchor}"') == 1, anchor


def test_internal_links_of_both_pages_lead_somewhere(site):
    # Los saltos (#…) a un id de la página; las demás páginas, que existan. rios.html arma #chira y #poechos con los
    # datos (app.js); mi-zona.html, #grupo= (agente 4, D93).
    built = {p.name for p in site.glob("*.html")}
    for name in ("rio.html", "rio-chira.html"):
        page = read(site, name)
        main = page[page.index("<main"):page.index("</main>")]
        for href in re.findall(r'href="([^"]+)"', main):
            if re.match(r"^(https:|mailto:|tel:)", href):
                continue
            target, _, frag = href.partition("#")
            if not target:
                assert f'id="{frag}"' in page, (name, href)
            elif target.startswith("data/"):
                assert (DATA_DIR / target[len("data/"):]).exists(), (name, href)
            else:
                assert target in built, (name, href)
