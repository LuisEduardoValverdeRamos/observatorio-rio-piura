"""Páginas para entender y lo común del armado: vista previa del enlace, ruta y título, «Qué hacer»,
«Qué pasó en cada zona» escrita en el armado y espacio duro en los miles."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from pipeline import build_site

FIXTURES = Path(__file__).parent / "fixtures"
INNER = ["avisos.html", "bajo-piura.html", "lluvia.html", "rios.html", "que-hacer.html", "rio.html", "impactos.html",
         "glosario.html", "estado.html", "acerca.html", "reportar.html"]
URL = "https://ejemplo.org/observatorio/"


@pytest.fixture
def site(tmp_path, monkeypatch):
    # Umbrales y caudales de una copia fija de latest.json (28-nov-2026), no de data/.
    monkeypatch.setattr(build_site, "LATEST_PATH", FIXTURES / "latest.json")
    monkeypatch.setattr(build_site, "PUBLIC_URL", URL)
    return build_site.build(tmp_path / "sitio")


def read(out: Path, name: str) -> str:
    return (out / name).read_text(encoding="utf-8")


def test_every_page_has_its_link_preview_and_canonical(site):
    index = read(site, "index.html")
    image = re.search(r'<meta property="og:image" content="([^"]+)">', index).group(1)
    assert f'<link rel="canonical" href="{URL}">' in index
    for page in sorted(site.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        if page.name == "poechos.html":
            # Redirige a Gráficos por río: conserva su canonical y no lleva otro.
            assert text.count('rel="canonical"') == 1
            continue
        assert text.count('rel="canonical"') == 1, page.name
        if page.name == "index.html":
            continue
        title = re.search(r"<title>(.*?)</title>", text).group(1)
        desc = re.search(r'<meta name="description" content="([^"]*)">', text).group(1)
        assert f'<meta property="og:title" content="{title}">' in text, page.name
        assert f'<meta property="og:description" content="{desc}">' in text, page.name
        assert f'<meta property="og:url" content="{URL}{page.name}">' in text, page.name
        assert f'<meta property="og:image" content="{image}">' in text, page.name
        assert f'<link rel="canonical" href="{URL}{page.name}">' in text, page.name


def test_without_public_url_no_absolute_addresses(tmp_path, monkeypatch):
    monkeypatch.setattr(build_site, "PUBLIC_URL", "")
    out = build_site.build(tmp_path / "sitio")
    assert 'rel="canonical"' not in read(out, "glosario.html")
    assert "og:title" not in read(out, "impactos.html")


def test_inner_pages_share_route_and_title_inside_main(site):
    for name in INNER:
        text = read(site, name)
        crumb = re.search(r'<nav class="breadcrumb" aria-label="Ruta"><a href="./">([^<]+)</a> <span aria-hidden="true">›</span> ([^<]+)</nav>', text)
        assert crumb and crumb.group(1) == "Mapa", name
        main = text[text.index('<main') : text.index("</main>")]
        assert 'id="contenido"' in main[: main.index(">")], name
        assert "<h1" in main and text.count("<h1") == 1, name
        # La ruta usa el mismo nombre que el menú o el pie.
        nav = re.findall(rf'<a href="{re.escape(name)}"(?: aria-current="page")?>([^<]+)</a>', text)
        if name != "reportar.html":  # Reportar va en el menú solo cuando está abierta (D50).
            assert crumb.group(2) in nav, (name, crumb.group(2), nav)
    estado = read(site, "estado.html")
    assert "<title>Fuentes y actualización ·" in estado and "<h1>Fuentes y actualización</h1>" in estado
    assert "Estado del sistema" not in estado


def test_que_hacer_puts_phones_first_and_quotes_in_view(site):
    page = read(site, "que-hacer.html")
    main = re.search(r'<ul class="phones" id="phones">(.*?)</ul>', page).group(1)
    assert re.findall(r'href="tel:(\d+)"', main) == ["115", "116", "106", "105"]
    more = page[page.index("Para dejar o escuchar mensajes de su familia") :]
    assert re.findall(r'href="tel:(\d+)"', more[: more.index("</ul>")]) == ["119"]
    assert page.index('id="phones"') < page.index('id="actions"')
    assert "<details" not in page[page.index('id="actions"') : page.index("</main>")]
    assert page.count('<div class="action">') == 4
    assert "no este observatorio ni el color del río" in page
    assert "verificados el 28 de noviembre de 2026" in page


def test_impacts_are_written_in_the_build(site):
    page = read(site, "impactos.html")
    data = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    city = next(s for s in data["stations"] if s["code"] == "210503")
    assert "Cargando datos" not in page and not re.search(r"<!--(IMPACT|CAPACITY)_", page)
    # Índice de zonas bajo el título y «Volver al índice» al final de cada zona. «¿Cuánto aguanta el río?» ya no está
    # aquí: es un párrafo de rio.html (D68).
    toc = re.search(r'<nav class="toc" id="indice"[^>]*>(.*?)</nav>', page).group(1)
    assert re.findall(r'href="#([\w-]+)"', toc) == ["bajo-piura", "ciudad", "medio-piura", "bajo-chira"]
    assert not toc.rstrip().endswith("·")
    assert page.count('href="#indice">Volver al índice</a>') == 4
    assert 'id="capacidad"' not in page and "Cuánto aguanta" not in page
    for area in ("bajo-piura", "ciudad", "medio-piura", "bajo-chira"):
        section = re.search(rf'<section class="zone" id="{area}".*?</section>', page, re.S).group(0)
        flows = [float(f) for f in re.findall(r'data-flow="([\d.]+)"', section)]
        assert flows == sorted(flows, reverse=True), area
        assert section.count('<details class="src">') == section.count("<tr data-flow"), area
    # Umbrales de latest.json, no escritos a mano, y su fecha.
    ciudad = re.search(r'<section class="zone" id="ciudad".*?</section>', page, re.S).group(0)
    for k in ("yellow", "orange", "red"):
        assert f'data-flow="{city["thresholds"][k]}"' in ciudad
    # 1998 es una estimación (CAF); la otra cifra (CENEPRED) va en «Fuente y detalle» de la fila de 4 424, en la ciudad
    # y en el Bajo Piura.
    assert "MÁXIMO ESTIMADO" in page
    for area in ("bajo-piura", "ciudad"):
        section = re.search(rf'<section class="zone" id="{area}".*?</section>', page, re.S).group(0)
        row = re.search(r'<tr data-flow="4424">.*?</tr>', section, re.S).group(0)
        detail = re.search(r'<details class="src">.*?</details>', row, re.S).group(0)
        assert re.search(r"CENEPRED da otra cifra para 1998 en la misma estación: 3\s367\sm³/s", detail), area
        assert "sigridv3/documento/2654" in detail, area
    assert "Compendio Estadístico 2017, p. 28 (hora" not in page and "201708091706381.pdf" in page
    assert "a la misma hora que la ciudad" not in page and "varios puntos a la vez" not in page
    # Espacio duro en los miles: «2 300 evacuados» no se parte.
    assert "2 300 evacuados" in page and "2 300" not in page


def test_archived_series_link_to_the_site_copy(site):
    page = read(site, "impactos.html")
    if (build_site.DATA_DIR / "history" / "2023-03" / "47E0522C.csv").exists():
        assert 'href="data/history/2023-03/47E0522C.csv"' in page
        impacts = json.loads(read(site, "data/impactos.json"))
        urls = [s["url"] for a in impacts["areas"] for r in a["rows"] for s in r["sources"]]
        assert f"{URL}data/history/2023-03/47E0522C.csv" in urls
    assert "servicios.senamhi.gob.pe/api/hydrology/stations/47E0522C/hydrogram" not in page


def test_hard_spaces_only_touch_text():
    html = '<svg><polygon points="158,258 167,253"/></svg><p>2 300 evacuados en 2017 3 468 m³/s, p. 61-62 y 163</p><script>var a = "1 000";</script>'
    out = build_site.hard_spaces_html(html)
    assert 'points="158,258 167,253"' in out and 'var a = "1 000"' in out
    assert "2 300 evacuados en 2017 3 468 m³/s, p. 61-62 y 163" in out
    assert build_site.hard_spaces("a más de 3 000 m de altitud; 10 h; 5 mamíferos") == "a más de 3 000 m de altitud; 10 h; 5 mamíferos"


def test_runs_file_is_published():
    assert "runs.json" in build_site.PUBLIC_DATA


def test_river_page_gives_the_sample_and_the_sea(site):
    page = read(site, "rio.html")
    # Tiempos con su muestra (transit.yml, docs/tiempos-transito.md) y rotulados como estimación del observatorio.
    assert "En 11 crecidas de 2026" in page and "entre 14 y 37 horas" in page and "entre 7 y 18 horas" in page
    assert "unas 10 horas" not in page and "Ninguna institución ha publicado" not in page
    assert "(estimación)" not in page and "estimación del observatorio" in page.lower()
    # El río sigue al mar por Virrilá, como el mapa del Bajo Piura, y lleva el tramo desde Tambogrande.
    assert "Estuario de Virrilá" in page and "solo en crecidas grandes" not in page and "De Tambogrande a la ciudad" in page
    # Poechos 2023: la cifra con fuente leída (INDECI, Informe 2186) y la cita de 2017 de D49.
    assert "2\u00a0945\u00a0m³/s" in page and "3\u00a0200" not in page and "N.%C2%BA-2186" in page and "2028" not in page
    assert "201708091706381.pdf" in page and "Pte. Simón" not in page


def test_river_page_is_the_river(site):
    import yaml

    page = read(site, "rio.html")
    main = page[page.index('<main class="wrap rio-page"'):page.index("</main>")]
    # D69: la espina, de la lluvia al mar, en este orden; el esquema lateral y «Qué mirar en este sitio» ya no van.
    river = main[main.index('<div class="rio">'):main.index('<section class="rio-tail"')]
    ids = re.findall(r'<(?:section|div) class="rio-[\w -]+" id="([\w-]+)"', river)
    assert ids == ["sierra", "nacara", "tambogrande", "poechos", "ciudad", "capacidad", "sin-estaciones", "laguna", "estuario", "mar"]
    assert re.findall(r'data-station="(\w+)"', river) == ["47E0415A", "47E0522C", "210503"]
    assert "rio-pair" not in page and "Esquema del río Piura" not in page and "Qué mirar en este sitio" not in page
    assert 'class="rio-node rio-node-rain"' in river and 'class="rio-node rio-node-lake"' in river
    # Las fichas de qué mirar llevan a su etapa.
    anchors = re.search(r'<nav class="rio-anchors".*?</nav>', main, re.S).group(0)
    hrefs = re.findall(r'href="#([\w-]+)"', anchors)
    assert hrefs == ["sierra", "nacara", "ciudad", "sin-estaciones"] and all(f'id="{h}"' in river for h in hrefs)
    # Los tiempos en píldoras, con los mismos rangos que usa el sitio para la hora de llegada (transit.yml).
    transit = yaml.safe_load((build_site.CONFIG_DIR / "transit.yml").read_text(encoding="utf-8"))
    eta = {t["from_code"]: t for t in transit if t.get("use_for_eta") and t["to_code"] == "210503"}
    pills = re.findall(r"<li>(.*?)</li>", "".join(re.findall(r'<ul class="rio-pills">(.*?)</ul>', river, re.S)))
    nacara, tambo = eta["47E0415A"], eta["47E0522C"]
    peak = re.search(r"de (\d+) a (\d+) horas", nacara["basis"]).groups()
    assert pills == [
        f"la subida empieza: <strong>{nacara['hours_min']}–{nacara['hours_max']}\u00a0h</strong> después",
        f"el pico llega: <strong>{peak[0]}–{peak[1]}\u00a0h</strong> después",
        f"el pico llega: <strong>{tambo['hours_min']}–{tambo['hours_max']}\u00a0h</strong> después",
    ]
    # ¿Cuánto aguanta el río? va dentro de la ciudad; la tarjeta de Poechos guarda su esquema, plegado.
    ciudad = river[river.index('id="ciudad"'):river.index('id="sin-estaciones"')]
    assert 'id="capacidad"' in ciudad and "probable desborde del río" in ciudad
    poechos = river[river.index('id="poechos"'):river.index('id="ciudad"')]
    assert re.search(r'<details class="rio-more">.*?aria-label="Esquema del río Chira', poechos, re.S)
    assert "canal Daniel Escobar, 70\u00a0m³/s · entra en Curumuy" in river
    # Las altitudes del riel, aproximadas y con su fuente en la nota del final y en las fuentes.
    alts = [re.sub(r"<[^>]+>", "", a) for a in re.findall(r'<p class="rio-alt">(.*?)</p>', river)]
    assert [re.sub(r"^.*?: ", "", a) for a in alts] == ["3\u00a0250\u00a0m", "91\u00a0m", "60\u00a0m", "23\u00a0m", "0\u00a0m"]
    notes = main[main.index('id="tiempos"'):]
    assert "Las altitudes son aproximadas" in notes and "catálogo de estaciones de SENAMHI" in notes
    assert "(§2.4, p. 26)" in notes and "stations/actives" in notes and "normativa/204.pdf" in notes
    # Los nodos vivos: rio.js, después de comun.js.
    assert page.index('src="js/comun.js"') < page.index('src="js/rio.js"')


def test_glossary_terms_have_ids_and_the_map_buttons_link_to_them(site):
    page = read(site, "glosario.html")
    ids = re.findall(r'<dt id="([\w-]+)">', page)
    toc = re.findall(r'href="#([\w-]+)"', re.search(r'<nav class="toc".*?</nav>', page, re.S).group(0))
    assert toc == ids and len(ids) == len(set(ids))
    for term in ("en-vivo", "sin-dato", "estimacion", "aviso-de-rios", "mapa-senamhi"):
        assert term in ids
    js = (Path(build_site.ROOT) / "site" / "js" / "principal.js").read_text(encoding="utf-8")
    gloss = re.search(r"const GLOSS_ID = \{(.*?)\};", js).group(1)
    for anchor in re.findall(r':\s*"([\w-]+)"', gloss):
        assert anchor in ids, anchor
    assert 'href="glosario.html#${GLOSS_ID[key]}"' in js
    # Chulucanas está en la cuenca media; los niveles usan 5 cm para la tendencia.
    assert "5\u00a0cm" in page and "cuenca media (Chulucanas" in page
