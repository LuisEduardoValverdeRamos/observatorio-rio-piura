"""Páginas para entender y lo común del armado: vista previa del enlace, ruta y título, «Qué hacer»,
«Qué pasó en cada zona» escrita en el armado y espacio duro en los miles."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from pipeline import build_site

FIXTURES = Path(__file__).parent / "fixtures"
INNER = ["avisos.html", "lluvia.html", "rios.html", "que-hacer.html", "rio.html", "impactos.html",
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
        if page.name in ("poechos.html", "bajo-piura.html"):
            # Redirigen a Gráficos por río y a Mi zona (D94): conservan su canonical y no llevan otro.
            assert text.count('rel="canonical"') == 1
            continue
        if page.name == "404.html":
            # D77: no es una página con dirección propia.
            assert 'rel="canonical"' not in text and "og:url" not in text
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
        if name not in ("reportar.html", "bajo-piura.html"):  # Reportar, solo abierta (D50); Bajo Piura, ni en menú ni en pie (D91).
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
    # D81: cada recomendación con su ancla; las de un aviso de lluvias de nivel 3 y 4 (SENAMHI) junto a las de INDECI.
    ids = re.findall(r'<div class="action" id="([\w-]+)">', page)
    assert sorted(ids) == ["alarma", "alerta", "alerta-alarma", "lluvias", "lluvias-3", "lluvias-4", "rio-crecido"]
    assert "no este observatorio ni el color del río" in page
    assert "verificados el 28 de noviembre de 2026" in page


def test_impacts_are_written_in_the_build(site):
    page = read(site, "impactos.html")
    data = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    city = next(s for s in data["stations"] if s["code"] == "210503")
    assert "Cargando datos" not in page and not re.search(r"<!--(IMPACT|CAPACITY)_", page)
    main = page[page.index('<main class="wrap imp"'):page.index("</main>")]
    # D70: pestañas de zona en este orden; sin el índice lateral ni «¿Cuánto aguanta el río?».
    tabs = re.search(r'<nav class="imp-tabs"[^>]*>(.*?)</nav>', main, re.S).group(1)
    assert re.findall(r'href="#([\w-]+)"', tabs) == ["bajo-piura", "ciudad", "tambogrande", "bajo-chira"]
    assert 'class="toc"' not in main and "En esta página" not in page and "Volver al índice" not in main
    assert 'id="capacidad"' not in page and "Cuánto aguanta" not in page
    zones = re.findall(r'<section class="imp-zone" id="([\w-]+)"', main)
    assert zones == ["bajo-piura", "ciudad", "tambogrande", "bajo-chira"]
    impacts = json.loads(build_site.IMPACTS_PATH.read_text(encoding="utf-8"))
    for zone in impacts["zonas"]:
        section = re.search(rf'<section class="imp-zone" id="{zone["id"]}".*?</section>', main, re.S).group(0)
        # Orden fijo: nombre, distritos, nota y enlace; hoy; franja (computadora y celular); escala; lo que falta saber.
        order = ["<h2", 'class="imp-towns"', 'class="imp-ref"', 'class="imp-today"', 'class="imp-scale imp-scale-d"',
                 'class="imp-scale imp-scale-m"', 'class="imp-sec"', 'class="imp-ladder"', 'class="imp-missing"']
        where = [section.index(k) for k in order]
        assert where == sorted(where), zone["id"]
        # Filas de mayor a menor caudal, con los umbrales intercalados; todas cerradas, cada una con su ancla.
        flows = [float(f) for f in re.findall(r'data-flow="([\d.]+)"', section)]
        assert flows == sorted(flows, reverse=True), zone["id"]
        assert section.count('<details class="imp-row"') == len(zone["filas"]) and "<details open" not in section
        for r in zone["filas"]:
            assert f'id="{zone["id"]}-{r["caudal"]}-{r["anio"]}"' in section
        # Una marca por fila en cada franja.
        for svg in re.findall(r'<svg class="imp-scale.*?</svg>', section, re.S):
            assert svg.count('class="sc-dot"') == len(zone["filas"]), zone["id"]
        assert "Escribir al autor" in section
    # Umbrales de latest.json, como bandas delgadas, con su número y su nombre (el color nunca va solo).
    ciudad = re.search(r'<section class="imp-zone" id="ciudad".*?</section>', main, re.S).group(0)
    for k, name in (("yellow", "amarillo"), ("orange", "naranja"), ("red", "rojo")):
        assert f'data-flow="{city["thresholds"][k]}"' in ciudad and f"<b>Umbral {name}</b>" in ciudad
        assert re.search(rf'<text class="sc-th"[^>]*>{build_site.fmt.num(city["thresholds"][k])}</text>', ciudad)
    # Etiquetas en minúscula normal; la nota de método, una sola vez, en el pie de la página.
    assert "MÁXIMO" not in main and "QUÉ PASÓ" not in main and "UMBRAL" not in main
    assert main.count("Cómo leer esta página") == 1 and main.count("Borrador en revisión") == 1
    assert main.index("Cómo leer esta página") > main.rindex('class="imp-zone"')
    assert 'href="data/impactos.csv"' in main
    assert re.findall(r'<p class="imp-more">(.*?)</p>', main)[0].count("<a ") == 4
    # 1998 es una estimación (CAF); la otra cifra (CENEPRED) va en «Dónde se midió» de la fila de 4 424, en la ciudad
    # y en el Bajo Piura.
    for zone in ("bajo-piura", "ciudad"):
        row = re.search(rf'<details class="imp-row" id="{zone}-4424-1998".*?</details>', main, re.S).group(0)
        assert "<small>estimado</small>" in row
        assert re.search(r"CENEPRED da otra cifra para 1998 en la misma estación: 3\s367\sm³/s", row), zone
        assert "sigridv3/documento/2654" in row, zone
    assert "Compendio Estadístico 2017, p. 28 (hora" not in page and "201708091706381.pdf" in page
    assert "a la misma hora que la ciudad" not in page and "varios puntos a la vez" not in page
    # Espacio duro en los miles: «2 300 evacuados» no se parte.
    assert "2\u00a0300 evacuados" in page and "2 300" not in page


def test_archived_series_link_to_the_site_copy(site):
    page = read(site, "impactos.html")
    if (build_site.DATA_DIR / "history" / "2023-03" / "47E0522C.csv").exists():
        assert 'href="data/history/2023-03/47E0522C.csv"' in page
        impacts = json.loads(read(site, "data/impactos.json"))
        urls = [s["url"] for z in impacts["zonas"] for r in z["filas"] for s in r["fuentes"]]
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
    # Poechos 2023: la cifra con fuente leída (INDECI, Informe 2186) y la cita de 2017 de D49. D93: Poechos se mudó a la
    # página del Chira; en rio.html quedan dos líneas.
    chira = read(site, "rio-chira.html")
    assert "2\u00a0945\u00a0m³/s" in chira and "3\u00a0200" not in chira and "N.%C2%BA-2186" in chira and "2028" not in chira
    assert "2\u00a0945" not in page and "N.%C2%BA-2186" not in page
    assert "201708091706381.pdf" in page and "Pte. Simón" not in page and "Pte. Simón" not in chira


def test_river_page_is_the_river(site):
    import yaml

    page = read(site, "rio.html")
    main = page[page.index('<main class="wrap rio-page prose-page"'):page.index("</main>")]
    # D69: la espina, de la lluvia al mar, en este orden; el esquema lateral y «Qué mirar en este sitio» ya no van.
    river = main[main.index('<div class="rio">'):main.index('<section class="rio-tail"')]
    ids = re.findall(r'<(?:section|div) class="rio-[\w -]+" id="([\w-]+)"', river)
    assert ids == ["sierra", "nacara", "tambogrande", "poechos", "ciudad", "capacidad", "dos-mediciones", "sin-estaciones", "laguna", "estuario", "mar"]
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
    # D93: la tarjeta de Poechos queda en dos líneas; su esquema está en rio-chira.html#poechos.
    poechos = river[river.index('id="poechos"'):river.index('id="ciudad"')]
    assert "rio-more" not in poechos and 'href="rio-chira.html#poechos"' in poechos
    assert "canal Daniel Escobar, 70\u00a0m³/s · entra en Curumuy" in river
    # Las altitudes del riel, aproximadas y con su fuente en la nota del final y en las fuentes.
    alts = [re.sub(r"<[^>]+>", "", a) for a in re.findall(r'<p class="rio-alt">(.*?)</p>', river)]
    assert [re.sub(r"^.*?: ", "", a) for a in alts] == ["3\u00a0250\u00a0m", "91\u00a0m", "60\u00a0m", "23\u00a0m", "0\u00a0m"]
    notes = main[main.index('id="tiempos"'):]
    assert "Las altitudes son aproximadas" in notes and "catálogo de estaciones de SENAMHI" in notes
    assert "(§2.4, p. 26)" in notes and "stations/actives" in notes and "normativa/204.pdf" in notes
    # Los nodos vivos: rio.js, después de comun.js.
    assert page.index('src="js/comun.js?v=') < page.index('src="js/rio.js?v=')


def test_glossary_terms_have_ids_and_the_map_buttons_link_to_them(site):
    page = read(site, "glosario.html")
    ids = re.findall(r'<dt id="([\w-]+)">', page)
    toc = re.findall(r'href="#([\w-]+)"', re.search(r'<nav class="toc".*?</nav>', page, re.S).group(0))
    assert toc == ids and len(ids) == len(set(ids))
    for term in ("en-vivo", "sin-dato", "estimacion", "aviso-de-rios", "mapa-senamhi"):
        assert term in ids
    # D82: los botones «i» están en comun.js (también fuera de la portada).
    js = (Path(build_site.ROOT) / "site" / "js" / "comun.js").read_text(encoding="utf-8")
    gloss = re.search(r"const GLOSS_ID = \{(.*?)\};", js, re.S).group(1)
    for anchor in re.findall(r':\s*"([\w-]+)"', gloss):
        assert anchor in ids, anchor
    assert 'href="glosario.html#${GLOSS_ID[key]}"' in js
    # Chulucanas está en la cuenca media; los niveles usan 5 cm para la tendencia.
    assert "5\u00a0cm" in page and "cuenca media (Chulucanas" in page


def test_about_page_order_and_the_author_link_everywhere(site):
    page = read(site, "acerca.html")
    main = page[page.index('<main class="wrap about prose-page"'):page.index("</main>")]
    # D71: entradilla, para quién es, el aviso y las secciones en este orden (D101: «Qué se mide de las visitas»); lo de
    # antes ya no va.
    assert re.findall(r"<h2[^>]*>(.*?)</h2>", main) == [
        "Qué es oficial y qué calcula el observatorio", "Cómo se actualiza", "Qué se mide de las visitas", "Quién lo hace",
        "Usar los datos o avisar de un error"]
    assert main.index('class="lead"') < main.index("Está pensado para quienes") < main.index('class="about-alert"') < main.index("<h2")
    for gone in ("Por qué existe", "Qué hace", "Cómo funciona", "Errores y aportes", "openstreetmap.org", "Tesis en el repositorio", "Página personal"):
        assert gone not in main, gone
    assert main.count('href="estado.html"') == 1 and main.count('href="glosario.html"') == 1
    # Un solo bloque con borde y fondo, además del aviso y la cita; sin viñetas sueltas fuera del bloque.
    assert main.count('class="about-split"') == 1 and main.count('class="about-alert"') == 1 and main.count('class="about-cite"') == 1
    split = re.search(r'<div class="about-split">.*?</ul>\s*</div>\s*</div>', main, re.S).group(0)
    assert main.count("<ul") == split.count("<ul") == 2
    assert "«Observatorio Río Piura, con datos de SENAMHI y del PECHP»" in main
    actions = re.search(r'<p class="about-actions">(.*?)</p>', main, re.S).group(1)
    assert re.findall(r'href="([^"]+)"', actions) == [
        "https://github.com/LuisEduardoValverdeRamos/observatorio-rio-piura/issues/new",
        "https://www.linkedin.com/in/luisvalverderamos/",
        "https://github.com/LuisEduardoValverdeRamos/observatorio-rio-piura",
    ]
    assert 'href="https://hdl.handle.net/20.500.12404/32370" rel="noopener">tesis de licenciatura</a>' in main
    # El nombre del autor, cada vez que aparece, enlaza a su perfil de LinkedIn (D107).
    for name in INNER + ["index.html"]:
        text = read(site, name)
        bare = text.count("Luis Valverde Ramos") - text.count('href="https://www.linkedin.com/in/luisvalverderamos/" rel="noopener">Luis Valverde Ramos</a>')
        assert bare == 0, name


def test_rivers_page_has_tabs_strips_and_one_stale_line(site):
    page = read(site, "rios.html")
    # D72: pestañas de río, la línea de estaciones sin dato reciente bajo el veredicto y el aviso de arriba solo para
    # cuando toda la página está desactualizada; sin el resumen de tarjetas, la tabla de estaciones ni el gráfico grande.
    assert 'id="rios-tabs"' in page and 'id="rios-stale"' in page and 'data-scope="update"' in page
    assert page.index('id="rios-verdict"') < page.index('id="rios-stale"') < page.index('id="rios-tabs"')
    for gone in ("Cómo están los ríos</h2>", 'id="river-summary"', 'class="stations"', 'id="chart"', 'id="tab-72"'):
        assert gone not in page, gone
    # El detalle: umbrales, para comparar, tabla y descarga.
    for part in ('id="chart-legend"', 'id="chart-refs"', 'id="chart-table"', 'id="chart-csv"'):
        assert part in page, part


def test_not_found_page_works_from_any_folder(site):
    # D77 (auditoría, menores): GitHub Pages sirve 404.html en cualquier dirección que no existe, también dentro de una
    # carpeta inventada: sus direcciones son absolutas, menos los saltos dentro de la página.
    page = read(site, "404.html")
    assert '<meta name="robots" content="noindex">' in page and "<h1>Esta página no existe</h1>" in page
    # D105: con la versión del sitio en la dirección.
    assert re.search(rf'<link rel="stylesheet" href="{re.escape(URL)}css/style\.css\?v=[0-9a-f]{{12}}">', page)
    assert re.search(rf'<script src="{re.escape(URL)}js/ui\.js\?v=[0-9a-f]{{12}}" defer></script>', page)
    assert f'<a href="{URL}">Mapa de los ríos Piura y Chira, ahora</a>' in page and f'<a href="{URL}que-hacer.html">' in page
    assert '<a class="skip" href="#contenido">' in page and '<use href="#i-waves"/>' in page
    relative = re.findall(r'\b(?:href|src)="(?!https?:|#|mailto:|tel:|data:)([^"]*)"', page)
    assert relative == [], relative

