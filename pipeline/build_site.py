"""Arma el sitio publicable en dist/: copia site/ y los archivos públicos de data/.

Inserta el boletín de texto en index.html para que la página muestre el último
dato aun sin JavaScript o si falla la carga del JSON.

Uso:  python pipeline/build_site.py [--out dist]
Vista local:  python -m http.server -d dist 8000
"""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in (None, ""):
    _root = Path(__file__).resolve().parent.parent
    sys.path = [p for p in sys.path if Path(p or ".").resolve() != _root / "pipeline"]
    sys.path.insert(0, str(_root))

import argparse
import csv
import hashlib
import html
import io
import json
import math
import re
import shutil
import unicodedata
import urllib.parse
from datetime import date, datetime

import yaml

from pipeline import fmt
from pipeline.bulletin.text import headlines, piura_rain
from pipeline.models import Latest, PlacesConfig
from pipeline.settings import BULLETIN_TXT, CONFIG_DIR, DATA_DIR, IMPACTS_PATH, LATEST_PATH, PUBLIC_URL, REPO_URL, ROOT, load_config
from pipeline.sources import reportes

PUBLIC_DATA = ["latest.json", "quebradas.json", "season.json", "boletin.txt", "boletin.png", "vista-previa.jpg", "rio-corredor.png", "status.json", "runs.json", "rain_days.json", "schema.md", "avisos", "history", "pechp", "reportes"]
MARKER = "<!--SNAPSHOT-->"
VERDICT_MARKER = "<!--VERDICT-->"
OG_MARKER = "<!--OPENGRAPH-->"
INCLUDE = re.compile(r"<!--@include ([\w.-]+)-->")
SW_VERSION = "__VERSION__"


def open_graph(bulletin: str, version: str) -> str:
    """Vista previa al compartir el enlace (WhatsApp, redes): la imagen horizontal (D106) y estado de cada río."""
    # Del encabezado del boletín, la fecha y la hora del dato: «dom 13 dic · dato de las 11:00».
    head = bulletin.splitlines()[0].split(" · ", 1) if bulletin else []
    stamp = head[1] + ". " if len(head) > 1 else ""
    description = html.escape(stamp + ". ".join(headlines(bulletin)) + ".", quote=True)
    base = html.escape(PUBLIC_URL.rstrip("/") + "/", quote=True)
    return "\n".join(
        [
            '<meta property="og:type" content="website">',
            '<meta property="og:title" content="Observatorio Río Piura">',
            f'<meta property="og:description" content="{description}">',
            f'<meta property="og:url" content="{base}">',
            *preview_tags(base, version),
        ]
    )


# D106: la imagen de la vista previa, horizontal (1200 × 630), con la misma versión que llevaba el boletín (cambia
# cada hora con latest.json). El boletín vertical (1080 × 1350) queda para descargar y para el botón de WhatsApp.
def preview_tags(base: str, version: str) -> list[str]:
    return [
        f'<meta property="og:image" content="{base}data/vista-previa.jpg?v={version}">',
        '<meta property="og:image:type" content="image/jpeg">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="Caudal del río Piura en la ciudad y del Chira, con el mapa de las estaciones de SENAMHI">',
        '<meta name="twitter:card" content="summary_large_image">',
    ]


def page_meta(out: Path, version: str) -> None:
    """Vista previa del enlace y dirección canónica en las demás páginas: og:title (el <title>), og:description
    (la descripción de la página), og:url, la misma imagen que la portada (el boletín) y canonical. La portada
    arma su vista previa con open_graph y aquí recibe solo canonical. Sin PUBLIC_URL no hay direcciones
    absolutas y no se agrega nada; una página que ya tiene canonical (poechos.html, que redirige) se deja."""
    if not PUBLIC_URL:
        return
    base = PUBLIC_URL.rstrip("/") + "/"
    attr = lambda text: html.escape(text, quote=True)
    for page in sorted(out.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        # 404.html no es una página con dirección propia: sin canonical ni vista previa (D77).
        if 'rel="canonical"' in text or "</head>" not in text or page.name == "404.html":
            continue
        url = base if page.name == "index.html" else base + page.name
        tags = [f'<link rel="canonical" href="{attr(url)}">']
        if page.name != "index.html":
            title = re.search(r"<title>(.*?)</title>", text, re.S)
            desc = re.search(r'<meta name="description" content="([^"]*)">', text)
            tags += [
                '<meta property="og:type" content="website">',
                f'<meta property="og:title" content="{attr(html.unescape(title.group(1).strip())) if title else "Observatorio Río Piura"}">',
                f'<meta property="og:description" content="{desc.group(1)}">' if desc else "",
                f'<meta property="og:url" content="{attr(url)}">',
                *preview_tags(attr(base), version),
            ]
        text = text.replace("</head>", "\n".join(tag for tag in tags if tag) + "\n</head>", 1)
        page.write_text(text, encoding="utf-8", newline="\n")


def site_index(out: Path) -> None:
    """sitemap.xml y robots.txt para los buscadores (D101, Google Search Console), con la dirección pública. Entran las
    páginas cuya dirección canónica es la suya: quedan fuera 404.html, las que redirigen (poechos.html, bajo-piura.html,
    con canonical a otra o «noindex») y las que llevan «noindex» (reportar.html mientras esté cerrada). Sin PUBLIC_URL no
    hay direcciones absolutas y no se escribe ninguno de los dos."""
    if not PUBLIC_URL:
        return
    base = PUBLIC_URL.rstrip("/") + "/"
    urls = []
    for page in sorted(out.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        url = base if page.name == "index.html" else base + page.name
        if f'<link rel="canonical" href="{html.escape(url, quote=True)}">' in text and 'name="robots" content="noindex"' not in text:
            urls.append(url)
    # La portada primero.
    urls.sort(key=lambda u: (u != base, u))
    entries = "".join(f"  <url><loc>{html.escape(u)}</loc></url>\n" for u in urls)
    (out / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"{entries}</urlset>\n", encoding="utf-8", newline="\n")
    (out / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {base}sitemap.xml\n", encoding="utf-8", newline="\n")


# Direcciones relativas de una página: ni las que empiezan con esquema (https:, mailto:, tel:, data:), ni «/», ni «#».
RELATIVE_URL = re.compile(r'\b(href|src)="(?![a-z][a-z0-9+.-]*:|/|#)([^"]*)"')


def not_found_page(out: Path) -> None:
    """404.html (D77, auditoría: menores): GitHub Pages la sirve en cualquier dirección que no existe, también dentro de
    una carpeta inventada (…/observatorio-rio-piura/a/b.html), donde las direcciones relativas (la hoja de estilos, el
    menú) no llevan a nada. Con PUBLIC_URL pasan a ser absolutas; los saltos dentro de la página (#…) quedan."""
    page = out / "404.html"
    if not PUBLIC_URL or not page.exists():
        return
    base = PUBLIC_URL.rstrip("/") + "/"
    text = RELATIVE_URL.sub(lambda m: f'{m.group(1)}="{base}{"" if m.group(2) in (".", "./") else m.group(2)}"', page.read_text(encoding="utf-8"))
    page.write_text(text, encoding="utf-8", newline="\n")


WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]


def verdict_heading(path: Path | None = None) -> str | None:
    """D77 (auditoría D1): el título del panel de la portada escrito en el HTML, para que se lea sin esperar a latest.json
    ni a JavaScript; principal.js lo reemplaza al llegar los datos (renderHeadline). D87: «Situación a las 17:20» con el
    día al costado («vie 25 dic · hora de Perú»), como situationTime en principal.js; el titular largo ya no va en la
    portada. None si no se puede leer latest.json: queda el texto fijo de index.html y el sitio se publica igual."""
    try:
        latest = Latest.model_validate_json((path or LATEST_PATH).read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001 — el título es secundario: nunca debe impedir publicar el sitio
        return None
    t = latest.generated_at_utc
    local = t.astimezone(fmt.LIMA)
    when = f"{WEEKDAYS[local.weekday()]} {fmt.short_date(local.date().isoformat())} · hora de Perú"
    return f'<span class="hl-main">Situación a las {html.escape(fmt.hour(t))}</span> <span class="hl-time">{html.escape(when)}</span>'


def expand_includes(out: Path) -> None:
    """Piezas compartidas: cada <!--@include x--> se reemplaza por site/_inc/x (cabecera de <head>, barra
    superior con su sprite de íconos, pie y mapas). Una pieza puede incluir otra.

    En el menú se marca la página actual con aria-current.
    """
    parts = {p.name: p.read_text(encoding="utf-8") for p in (ROOT / "site" / "_inc").iterdir()}
    parts = with_report_link(parts)
    for page in out.glob("*.html"):
        text = page.read_text(encoding="utf-8")
        for _ in range(3):
            missing = [name for name in INCLUDE.findall(text) if name not in parts]
            if missing:
                raise SystemExit(f"{page.name}: falta site/_inc/{missing[0]}")
            text = INCLUDE.sub(lambda m: parts[m.group(1)].rstrip("\n"), text)
        if INCLUDE.search(text):
            raise SystemExit(f"{page.name}: inclusiones anidadas más de tres niveles")
        # D93: el menú tiene una sola entrada para los dos ríos; en rio-chira.html se marca la de rio.html.
        href = "./" if page.name == "index.html" else {"rio-chira.html": "rio.html"}.get(page.name, page.name)
        text = text.replace(f'<li><a href="{href}">', f'<li><a href="{href}" aria-current="page">', 1)
        page.write_text(text, encoding="utf-8", newline="\n")


def safe_url(url: str) -> str:
    return html.escape(url, quote=True) if re.match(r"(?i)^(https:|tel:)", str(url or "")) else "#"


# Teléfonos de urgencia, en este orden, al principio de «Qué hacer»; los demás (el 119) van aparte, debajo.
MAIN_PHONES = ("115", "116", "106", "105")


def as_date(value: object) -> date | None:
    """Una fecha de YAML («2026-11-28», con o sin comillas); None si no se entiende."""
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(str(value).strip(), "%Y-%m-%d").date()
    except ValueError:
        return None


def long_date(day: date) -> str:
    """«28 de noviembre de 2026»."""
    return f"{day.day} de {MONTHS[day.month - 1]} de {day.year}"


def phone_row(c: dict) -> str:
    esc = lambda t: html.escape(str(t), quote=True)
    return f'<li><a class="phone-row" href="tel:{esc(c["number"])}"><span class="phone num">{esc(c["number"])}</span><span>{esc(c["label"])}</span></a></li>'


def rain_in_force(path: Path | None = None) -> bool:
    """D81: si en la última corrida rige hoy un aviso de lluvias de SENAMHI en Piura (piura_rain del boletín: distritos de
    Piura con nivel o un aviso sin mapa por distrito). False si no se puede saber."""
    try:
        latest = Latest.model_validate_json((path or LATEST_PATH).read_text(encoding="utf-8"))
        return piura_rain(latest, latest.generated_at_utc) is not None
    except Exception:  # noqa: BLE001 — solo cambia el orden de Qué hacer: nunca debe impedir publicar el sitio
        return False


def write_what_to_do(out: Path, rain: bool | None = None) -> None:
    """«Qué hacer» no cambia cada hora: las recomendaciones y los teléfonos se escriben en el HTML
    desde actions.yml y contacts.yml, para que se vean sin JavaScript y sin datos. Primero los teléfonos de
    urgencia (MAIN_PHONES), después los demás (el 119, para mensajes de la familia) y las recomendaciones
    a la vista, sin plegar. D81: cada recomendación con su ancla (id de actions.yml), a la que llevan los avisos y el
    recuadro «Qué recomiendan ahora»; mientras rige un aviso de lluvias en Piura (rain_in_force, a la hora del armado),
    las de lluvias van primero, antes de la diferencia entre alerta y alarma."""
    esc = lambda t: html.escape(str(t), quote=True)
    contacts = yaml.safe_load((CONFIG_DIR / "contacts.yml").read_text(encoding="utf-8")) or []
    actions = yaml.safe_load((CONFIG_DIR / "actions.yml").read_text(encoding="utf-8")) or []
    main = sorted((c for c in contacts if str(c["number"]) in MAIN_PHONES), key=lambda c: MAIN_PHONES.index(str(c["number"])))
    more = [c for c in contacts if str(c["number"]) not in MAIN_PHONES]
    phones = "".join(phone_row(c) for c in main)
    phones_more = (
        '<h3 class="phones-more-title">Para dejar o escuchar mensajes de su familia</h3>'
        f'<ul class="phones phones-more">{"".join(phone_row(c) for c in more)}</ul>'
        if more else ""
    )
    def card(a: dict) -> str:
        anchor = f' id="{esc(a["id"])}"' if a.get("id") else ""
        return (
            f'<div class="action"{anchor}><h3>{esc(a["title"])}</h3><blockquote>«{esc(a["quote"])}»</blockquote>'
            f'<p class="small"><a href="{safe_url(a["url"])}" rel="noopener">{esc(a["source"])}</a></p></div>'
        )

    rains = [a for a in actions if a.get("id") == "lluvias" or a.get("level")]
    first = rain_in_force() if rain is None else rain
    quotes = "".join(card(a) for a in actions if not (first and a in rains))
    quotes_first = "".join(card(a) for a in rains) if first else ""
    by_url = {c["url"]: c for c in contacts}
    sources = ", ".join(f'<a href="{safe_url(u)}" rel="noopener">{esc(c["source"].split(",")[0])}</a>' for u, c in by_url.items())
    dates = sorted({d for d in (as_date(c.get("verified")) for c in contacts) if d})
    if len(dates) > 1:
        checked = f", verificados entre el {long_date(dates[0])} y el {long_date(dates[-1])}"
    else:
        checked = f", verificados el {long_date(dates[0])}" if dates else ""
    page = out / "que-hacer.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--PHONES-->", phones).replace("<!--PHONES_MORE-->", phones_more).replace("<!--ACTIONS-->", quotes)
    text = text.replace("<!--ACTIONS_FIRST-->", quotes_first)
    text = text.replace("<!--PHONES_SOURCES-->", f"Números nacionales publicados en gob.pe ({sources}){checked}." if sources else "")
    page.write_text(text, encoding="utf-8", newline="\n")


def write_rain_geo(out: Path) -> None:
    """Lo que necesita Lluvia por distrito (D74) dentro de lluvia.html, sin otra descarga: dónde está cada estación de
    lluvia (rain_geo.json: {código: [latitud, longitud, altitud en m]}; la altitud puede ser null), para la más cercana
    a un distrito sin estación, y el lugar de Mi zona de cada distrito ({ubigeo: id}), para su enlace."""
    doc = json.loads((CONFIG_DIR / "rain_geo.json").read_text(encoding="utf-8"))
    stations = doc.get("stations") or {}
    geo = {code: [s["lat"], s["lon"], s.get("alt")] for code, s in stations.items() if s.get("lat") is not None and s.get("lon") is not None}
    places = {p["ubigeo"]: p["id"] for p in load_places() if p["kind"] == "distrito" and p.get("ubigeo")}
    # D76 (auditoría C7): la estación más cercana se mide desde la capital del distrito, el mismo punto de Mi zona
    # (capitales_piura.json: el de Mi zona si el distrito tiene lugar; si no, el de INEI), y, si el distrito tiene lugar
    # en Mi zona, con la distancia que Mi zona da a cada estación de lluvia diaria (places.json), para que las dos
    # páginas digan el mismo número. {ubigeo: [nombre, lat, lon, {código: km}]}.
    caps = json.loads((CONFIG_DIR / "capitales_piura.json").read_text(encoding="utf-8"))["capitals"]
    known = {p["ubigeo"]: {s["code"]: s["km"] for s in p.get("rain_stations") or [] if s.get("network") == "diaria" and s.get("km") is not None}
             for p in load_places() if p["kind"] == "distrito" and p.get("ubigeo")}
    capitals = {u: [c["name"], c["lat"], c["lon"], known.get(u, {})] for u, c in caps.items()}
    pack = lambda obj: json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "lluvia.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--RAIN_GEO-->", f'<script type="application/json" id="rain-geo">{pack(geo)}</script>\n'
                        f'<script type="application/json" id="rain-places">{pack(places)}</script>\n'
                        f'<script type="application/json" id="rain-capitals">{pack(capitals)}</script>')
    page.write_text(text, encoding="utf-8", newline="\n")


def author_url() -> str:
    """Destino de «Escribir al autor» en el pie (site/_inc/footer.html), o "" si el pie ya no lo tiene."""
    footer = (ROOT / "site" / "_inc" / "footer.html").read_text(encoding="utf-8")
    m = re.search(r'<a [^>]*href="([^"]+)"[^>]*>Escribir al autor</a>', footer)
    return m.group(1) if m else ""


# D94: el grupo «Bajo Piura» de Mi zona: los lugares de places.json con la zona bajo-piura de «Qué pasó en cada zona».
# mi-zona.js usa la misma regla (MZ_GROUPS).
LOWER_PIURA_ANCHOR = "impactos.html#bajo-piura"


def write_lower_piura_redirect(out: Path) -> None:
    """D94: bajo-piura.html es una redirección a Mi zona. Para los enlaces a un pueblo del esquema que tenía
    (bajo-piura.html#pueblo=Narihualá), los lugares del grupo como {nombre sin tildes, en mayúsculas: id}: la página no
    pide otro archivo."""
    page = out / "bajo-piura.html"
    if not page.exists():
        return
    group = {plain_key(p["name"]): p["id"] for p in load_places() if p.get("impacts_anchor") == LOWER_PIURA_ANCHOR}
    data = json.dumps(group, ensure_ascii=False, separators=(",", ":"))[1:-1].replace("<", "\\u003c")
    page.write_text(page.read_text(encoding="utf-8").replace("{/*BP_LUGARES*/}", "{" + data + "}"), encoding="utf-8", newline="\n")


def plain_key(text: str) -> str:
    """Como plain() de comun.js: sin tildes (la ñ queda como n), en mayúsculas y sin espacios al borde."""
    return unicodedata.normalize("NFD", str(text or "")).encode("ascii", "ignore").decode().upper().strip()


def write_ravines(out: Path) -> None:
    """Lo fijo de quebradas.html (D59), sin otra descarga: la línea de INDECI sobre cruzar el río y las quebradas (D90:
    la de la portada, RIVER_ACTION en principal.js), los textos de SENAMHI de cada nivel (quebradas.yml), y, para
    quebradas.js (D75), los textos y la severidad de cada nivel, el lugar de Mi zona de cada distrito ({ubigeo: id}) y
    la capital de cada distrito ({ubigeo: [nombre, código de centro poblado, rango, lat, lon]}, capitales_piura.json)."""
    doc = yaml.safe_load((CONFIG_DIR / "quebradas.yml").read_text(encoding="utf-8")) or {}
    e = html.escape
    flat = lambda text: " ".join(str(text).split())  # noqa: E731
    # D90: en una línea, como en la portada: la paráfrasis de la recomendación de INDECI (actions.yml, rio-crecido).
    safety = (
        '<p class="hl-act qb-safe"><svg class="i s" aria-hidden="true" focusable="false"><use href="#i-triangle-alert"/></svg>'
        '<span>No cruce el río ni las quebradas crecidas, a pie ni en vehículo (INDECI). <a href="que-hacer.html#rio-crecido">Qué hacer</a></span></p>'
    )
    levels = [{k: flat(lv[k]) if isinstance(lv[k], str) else lv[k] for k in ("level", "severity", "description", "recommendation", "action")} for lv in doc.get("levels") or []]
    sev = doc.get("severity_source") or {}
    levels_html = "".join(
        f'<div class="qb-text"><p class="b">Nivel {lv["level"]}: severidad {e(lv["severity"])}</p><p>«{e(lv["description"])}»</p>'
        f'<p><strong>Recomendación:</strong> «{e(lv["recommendation"])}»</p></div>'
        for lv in levels
    )
    places = {p["ubigeo"]: p["id"] for p in load_places() if p["kind"] == "distrito" and p.get("ubigeo")}
    caps = json.loads((CONFIG_DIR / "capitales_piura.json").read_text(encoding="utf-8"))["capitals"]
    capitals = {u: [c["name"], c["code"], c["rank"], c["lat"], c["lon"]] for u, c in caps.items()}
    # La ciudad de Piura y el Bajo Piura (zona ciudad-bajo-piura de rain_zones.yml), por ubigeo: la nota de la ciudad.
    rain = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    city = next((z for z in rain.get("zones") or [] if z.get("id") == "ciudad-bajo-piura"), {})
    geo = json.loads(DISTRICTS_PATH.read_text(encoding="utf-8"))["features"]
    near = sorted(f["properties"]["ubigeo"] for f in geo if plain_key(f["properties"]["name"]) in {plain_key(d) for d in city.get("districts") or []})
    cfg = {"levels": levels, "severity_source": sev, "places": places, "capitals": capitals, "near": near}
    data = json.dumps(cfg, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "quebradas.html"
    text = page.read_text(encoding="utf-8")
    text = (text.replace("<!--QB_SAFETY-->", safety).replace("<!--QB_LEVELS-->", levels_html)
            .replace("<!--QB_CFG-->", f'<script type="application/json" id="qb-cfg">{data}</script>'))
    page.write_text(text, encoding="utf-8", newline="\n")


# ---------- Mi zona (D62) ----------
PLACES_PATH = CONFIG_DIR / "places.json"
DISTRICTS_PATH = CONFIG_DIR / "distritos_piura.geojson"
MZ_MARKER = "<!--MZ_CFG-->"
# Lo que usa la vista de cada lugar en mi-zona.html (sin sources, inei, pechp ni reservoir) y de cada estación de lluvia.
PLACE_VIEW = ("id", "name", "kind", "district", "province", "ubigeo", "aliases", "rain_zone", "river_station", "upstream",
              "rain_stations", "ravines", "impacts_anchor", "lat", "lon")
RAIN_STATION_VIEW = ("code", "name", "network", "scope", "km", "same_as")
# Geometría de los distritos para el sitio: solo lo que usan los mapas de Mi zona.
DISTRICT_PROPS = ("ubigeo", "name", "province")


def json_script(element_id: str, data: object) -> str:
    """Un JSON dentro de la página, como <script type="application/json">. Cada «<» va como \\u003c (JSON válido): ni
    «</script>» ni «<!--» dentro de un texto pueden cerrar o dejar abierto el <script>."""
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return f'<script type="application/json" id="{element_id}">{text}</script>'


def load_places() -> list[dict]:
    """Los lugares de «Mi zona» (pipeline/config/places.json), validados con PlacesConfig."""
    doc = PlacesConfig.model_validate_json(PLACES_PATH.read_text(encoding="utf-8"))
    return [p.model_dump(mode="json") for p in doc.places]


def map_frame() -> dict[str, float]:
    """Proyección del mapa de la portada (data-lon0… de site/_inc/mapa-base.html): el mapa chico de Mi zona usa la
    misma."""
    base = (ROOT / "site" / "_inc" / "mapa-base.html").read_text(encoding="utf-8")
    m = re.search(r'data-lon0="([-\d.]+)" data-lat0="([-\d.]+)" data-kx="([-\d.]+)" data-ky="([-\d.]+)"', base)
    if not m:
        raise SystemExit("site/_inc/mapa-base.html: falta la proyección (data-lon0, data-lat0, data-kx, data-ky)")
    return dict(zip(("lon0", "lat0", "kx", "ky"), map(float, m.groups())))


def base_shapes() -> dict[str, object]:
    """D79: los trazos de la portada (site/_inc/mapa-base.html) para el mapa chico de Mi zona, en las mismas unidades que
    su proyección (map_frame): la tierra (mb-land), el río principal (mb-river y el tramo del Bajo Piura, mb-band) y los
    afluentes (mb-trib)."""
    base = (ROOT / "site" / "_inc" / "mapa-base.html").read_text(encoding="utf-8")

    def path(cls: str) -> str:
        m = re.search(rf'<path class="{cls}" d="([^"]+)"', base)
        if not m:
            raise SystemExit(f"site/_inc/mapa-base.html: falta {cls}")
        return m.group(1)

    def group(cls: str) -> list[str]:
        m = re.search(rf'<g class="{cls}">(.*?)</g>', base, re.S)
        if not m:
            raise SystemExit(f"site/_inc/mapa-base.html: falta {cls}")
        return re.findall(r'<path d="([^"]+)"', m.group(1))

    return {"land": path("mb-land"), "rivers": [*group("mb-river"), path("mb-band")], "tribs": group("mb-trib")}


def place_capitals(places: list[dict]) -> dict[str, list]:
    """D79: la capital de cada distrito con un centro poblado en Mi zona ({ubigeo: [nombre, lat, lon]}, de
    capitales_piura.json): en el mapa chico de un centro poblado va como punto gris."""
    caps = json.loads((CONFIG_DIR / "capitales_piura.json").read_text(encoding="utf-8"))["capitals"]
    wanted = {p["ubigeo"] for p in places if p["kind"] != "distrito" and p.get("ubigeo")}
    return {u: [c["name"], c["lat"], c["lon"]] for u, c in caps.items() if u in wanted}


def place_view(p: dict) -> dict:
    view = {k: p[k] for k in PLACE_VIEW}
    view["rain_stations"] = [{k: s[k] for k in RAIN_STATION_VIEW if s.get(k) is not None} for s in p["rain_stations"]]
    return view


def write_places(out: Path) -> None:
    """«Mi zona» (D62 y D64), sin otra descarga en la carga inicial:
    - en mi-zona.html, la vista de cada lugar, los títulos de las zonas de lluvia (rain_zones.yml), los hechos de los
      pueblos del Bajo Piura (bajo_pueblos.yml), la proyección del mapa, «Escribir al autor» del pie y la dirección de
      docs/quebradas.md (fuente de las quebradas de cada lugar);
    - la geometría de los distritos de INEI en geo/distritos.json, aparte: se pide solo al abrir Mi zona."""
    places = load_places()

    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    towns = yaml.safe_load((CONFIG_DIR / "bajo_pueblos.yml").read_text(encoding="utf-8")) or {}
    cfg = {
        "frame": map_frame(),
        "places": [place_view(p) for p in places],
        "zones": {z["id"]: z["title"] for z in zones.get("zones") or []},
        "facts": {t["name"]: [{k: f[k] for k in ("year", "text", "source", "url")} for f in t.get("facts") or []] for t in towns.get("towns") or []},
        "write": author_url(),
        "ravines_doc": REPO_URL.rstrip("/") + "/blob/main/docs/quebradas.md",
        "base": base_shapes(),
        "capitals": place_capitals(places),
    }
    page = out / "mi-zona.html"
    if page.exists():
        page.write_text(page.read_text(encoding="utf-8").replace(MZ_MARKER, json_script("mz-cfg", cfg)), encoding="utf-8", newline="\n")

    geo = json.loads(DISTRICTS_PATH.read_text(encoding="utf-8"))
    slim = {
        "type": "FeatureCollection",
        "source": geo.get("source", ""),
        "features": [
            {"type": "Feature", "properties": {k: f["properties"][k] for k in DISTRICT_PROPS}, "geometry": f["geometry"]}
            for f in geo["features"]
        ],
    }
    (out / "geo").mkdir(exist_ok=True)
    (out / "geo" / "distritos.json").write_text(json.dumps(slim, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")


# ---------- Qué pasó en cada zona (impactos.html) ----------
NBSP = "\u00a0"
THOUSANDS = re.compile(r"(?<![\d,.])(\d{1,3})((?: \d{3})+)(?!\d)")
CONFIDENCE = {"documentado": "documentado", "prensa": "versión de prensa", "testimonio": "testimonio o crónica", "estimacion": "estimación"}
# Umbrales de SENAMHI: clave de latest.json, nombre, letra del color y su ícono (D51: el color nunca va solo).
THRESHOLDS = [("red", "rojo", "r", "octagon-alert"), ("orange", "naranja", "o", "triangle-alert"), ("yellow", "amarillo", "a", "circle-alert")]
# Resultados que no son daño: la etiqueta va en gris.
QUIET_RESULTS = {"Sin desborde", "Referencia"}
CSV_FIELDS = ["zona", "zona_id", "estacion_referencia", "caudal_m3s", "caudal_aproximado", "anio", "fecha", "resultado", "calidad_cifra",
              "resumen", "relato", "cifras", "donde_se_midio", "confianza", "fuentes", "ancla"]
SENAMHI_SERIES = re.compile(r"^https://servicios\.senamhi\.gob\.pe/api/hydrology/stations/(\w+)/hydrogram\?.*\bdate=(\d{4})-(\d{2})")


UNIT_AFTER = re.compile(r"(\d) (m³/s|m|km²|km|mm|cm|ha|h)(?![\wáéíóúñ])")


def hard_spaces(text: str) -> str:
    """Espacio duro en los miles y antes de la unidad («2 300 evacuados», «3 000 m»), para que la cifra no
    se parta entre dos renglones."""
    text = THOUSANDS.sub(lambda m: m.group(1) + m.group(2).replace(" ", NBSP), text)
    return UNIT_AFTER.sub(lambda m: m.group(1) + NBSP + m.group(2), text)


def hard_spaces_html(page: str) -> str:
    """hard_spaces en el texto de una página, fuera de las etiquetas, los scripts y los estilos."""
    parts = re.split(r"(<script\b.*?</script>|<style\b.*?</style>|<[^>]+>)", page, flags=re.S)
    return "".join(part if part.startswith("<") else hard_spaces(part) for part in parts)


def series_copy(url: str) -> str | None:
    """La copia del sitio (data/history/AAAA-MM/código.csv) de una serie horaria de la API de SENAMHI, si existe."""
    m = SENAMHI_SERIES.match(str(url or ""))
    if not m:
        return None
    path = f"history/{m.group(2)}-{m.group(3)}/{m.group(1)}.csv"
    return f"data/{path}" if (DATA_DIR / path).exists() else None


def impact_sources(sources: list[dict], absolute: bool) -> list[dict]:
    """Las series de SENAMHI apuntan a la copia del sitio. impactos.json la lleva con la dirección completa
    (los enlaces de la portada solo aceptan https); sin PUBLIC_URL queda la de la API."""
    result = []
    for s in sources or []:
        local = series_copy(s.get("url"))
        if local and absolute:
            s = {**s, "url": PUBLIC_URL.rstrip("/") + "/" + local} if PUBLIC_URL else s
        elif local:
            s = {**s, "url": local}
        result.append(s)
    return result


def load_impacts() -> dict:
    """data/impactos.json: lo que pasó en cada zona (D70). Esquema en data/schema.md."""
    return json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))


def row_anchor(zone: dict, row: dict) -> str:
    """Ancla de una fila: #zona-caudal-año («bajo-piura-3468-2017»)."""
    return f"{zone['id']}-{round(row['caudal'])}-{row['anio']}"


def impact_row(zone: dict, r: dict) -> str:
    """Una fila de la escala: un <details> cerrado. Arriba, el caudal con su calidad, el año, el resultado y el resumen;
    al abrir, el relato, las cifras, dónde se midió y las fuentes."""
    esc = lambda t: html.escape(hard_spaces(str(t)), quote=True)
    link = lambda s: f'<a href="{esc(s["url"]) if re.match(r"(?i)^(https:|data/)", str(s.get("url") or "")) else "#"}" rel="noopener">{esc(s["texto"])}</a>' if s.get("url") else esc(s["texto"])
    sources = " · ".join(link(s) for s in impact_sources(r.get("fuentes"), absolute=False))
    flow = ("~" if r.get("caudal_aprox") else "") + fmt.num(r["caudal"])
    result = r.get("resultado") or ""
    tag = f'<span class="imp-tag{" quiet" if result in QUIET_RESULTS else ""}">{esc(result)}</span>' if result else '<span class="imp-tag none"></span>'
    facts = "".join(f'<div><b>{esc(c["numero"])}</b><span>{esc(c["etiqueta"])}</span></div>' for c in r.get("cifras") or [])
    when = f'{esc(r["anio"])}<small>{esc(r["fecha"])}</small>' if r.get("fecha") else esc(r["anio"])
    return (
        f'<details class="imp-row" id="{esc(row_anchor(zone, r))}" data-flow="{r["caudal"]}"><summary>'
        f'<span class="q">{flow}<span class="sr-only">{NBSP}m³/s,</span><small>{esc(r.get("calidad_cifra") or "")}</small></span>'
        f'<span class="y">{when}</span>{tag}<span class="s">{esc(r.get("resumen") or "")}</span>'
        '<svg class="i chev" aria-hidden="true" focusable="false"><use href="#i-chevron-down"/></svg></summary>'
        f'<div class="imp-open"><p>{esc(r["relato"])}</p>'
        + (f'<div class="imp-facts">{facts}</div>' if facts else "")
        + f'<p class="imp-meta"><b>Dónde se midió:</b> {esc(r["donde_se_midio"])}.</p>'
        f'<p class="imp-meta"><b>Fuentes:</b> {sources}. Confianza: {CONFIDENCE.get(r.get("confianza"), esc(r.get("confianza", "")))}.</p>'
        "</div></details>"
    )


def threshold_row(flow: float, level: str, letter: str, icon: str, station: str) -> str:
    """Umbral de SENAMHI: una banda delgada entre las filas, con su número, su nombre y su ícono."""
    return (
        f'<div class="imp-thr imp-thr-{letter}" data-flow="{flow}"><span class="q">{fmt.num(flow)}</span>'
        f'<span><svg class="i" aria-hidden="true" focusable="false"><use href="#i-{icon}"/></svg><b>Umbral {level}</b> de SENAMHI en {html.escape(station)}</span></div>'
    )


def scale_max(values: list[float]) -> float:
    """Fin del eje de la franja: el mayor caudal de la zona y un poco de aire, redondeado a la centena."""
    return math.ceil(max(values) * 1.04 / 100) * 100


def scale_svg(zone: dict, th: dict, station: str, mobile: bool) -> str:
    """Franja de escala (D70): eje lineal de 0 al mayor caudal de la zona; bandas normal, amarillo, naranja y rojo con el
    número de cada umbral (y su nombre en la computadora); una marca por fila con su año, en el nivel más bajo donde
    su rótulo no pisa a otro. El caudal de hoy lo marca impactos.js con data-x0, data-x1, data-max y data-hoy-y. En el
    celular, solo años y números."""
    rows = zone["filas"]
    ths = [(k, level, letter) for k, level, letter, _ in reversed(THRESHOLDS) if th.get(k) is not None]
    top = scale_max([r["caudal"] for r in rows] + [th[k] for k, _, _ in ths])
    if mobile:
        width, x0, x1, band, levels, fs, cw, num_y = 360, 8, 352, 54, [42, 28, 14], 11, 6.4, 80
    else:
        width, x0, x1, band, levels, fs, cw, num_y = 820, 10, 810, 66, [48, 32, 16], 12, 7.0, 94
    x = lambda v: round(x0 + v / top * (x1 - x0), 1)
    parts = []
    # Bandas: de 0 al primer umbral, normal; luego cada umbral hasta el siguiente o el final.
    edges = [0] + [th[k] for k, _, _ in ths] + [top]
    names = ["n"] + [letter for _, _, letter in ths]
    for a, b, letter in zip(edges, edges[1:], names):
        parts.append(f'<rect class="sc-b sc-{letter}" x="{x(a)}" y="{band}" width="{round(x(b) - x(a), 1)}" height="12"/>')
    # Números de los umbrales; si dos se tocan (en el celular), el segundo baja un renglón.
    rows_used, last_end = 1, -99
    for k, level, _ in ths:
        label = fmt.num(th[k])
        w = len(label) * cw * 0.9
        y = num_y if x(th[k]) - w / 2 > last_end + 6 else num_y + fs + 3
        rows_used = max(rows_used, 1 if y == num_y else 2)
        last_end = x(th[k]) + w / 2 if y == num_y else last_end
        parts.append(f'<text class="sc-th" x="{x(th[k])}" y="{y}">{label}</text>')
        if not mobile:
            parts.append(f'<text class="sc-th sc-th-n" x="{x(th[k])}" y="{num_y + 14}">{level}</text>')
    # Marcas: cada rótulo al lado de su punto (a la derecha o, si no cabe, a la izquierda), en el nivel más bajo donde
    # no pisa otro rótulo ni el palo de una marca que sube más alto. Se repite hasta que nada cambia.
    years = [r["anio"] for r in rows]
    items = []
    for r in sorted(rows, key=lambda r: r["caudal"]):
        label = r["anio"] + (f" · {r['fecha']}" if not mobile and years.count(r["anio"]) > 1 and r.get("fecha") else "")
        items.append({"x": x(r["caudal"]), "label": label, "w": len(label) * cw, "level": 0, "right": True})

    def box(it: dict, right: bool) -> tuple[float, float]:
        return (it["x"] + 6, it["x"] + 7 + it["w"]) if right else (it["x"] - 7 - it["w"], it["x"] - 6)

    def free(it: dict, level: int, right: bool) -> bool:
        a, b = box(it, right)
        if b > x1 + 6 or a < 2:
            return False
        for o in items:
            if o is it:
                continue
            oa, ob = box(o, o["right"])
            if o["level"] == level and not (b + 8 < oa or a - 8 > ob):
                return False
            if o["level"] >= level and a - 8 <= o["x"] <= b + 8:
                return False
        return True

    for _ in range(8):
        changed = False
        for it in items:
            fallback = (len(levels) - 1, it["x"] + 7 + it["w"] <= x1 + 6)
            choice = next(((lv, right) for lv in range(len(levels)) for right in (True, False) if free(it, lv, right)), fallback)
            if choice != (it["level"], it["right"]):
                it["level"], it["right"] = choice
                changed = True
        if not changed:
            break
    marks = []
    for it in items:
        cx, y = it["x"], levels[it["level"]]
        anchor = "" if it["right"] else ' text-anchor="end"'
        marks.append(
            f'<line class="sc-stem" x1="{cx}" y1="{band}" x2="{cx}" y2="{y}"/><circle class="sc-dot" cx="{cx}" cy="{y}" r="3.5"/>'
            f'<text class="sc-ev" x="{round(cx + 7 if it["right"] else cx - 7, 1)}" y="{y + 4}"{anchor}>{html.escape(it["label"])}</text>'
        )
    hoy_y = num_y + (14 if not mobile else (fs + 3) * (rows_used - 1)) + fs + 8
    height = hoy_y + 4
    th_text = ", ".join(f"{level} {fmt.num(th[k])}" for k, level, _ in ths)
    ev_text = "; ".join(f"{r['anio']}, {fmt.num(r['caudal'])}" for r in rows)
    aria = f"Escala de caudal en m³/s, de 0 a {fmt.num(top)}. Umbrales de SENAMHI en {station}: {th_text}. Crecidas: {ev_text}."
    return (
        f'<svg class="imp-scale imp-scale-{"m" if mobile else "d"}" viewBox="0 0 {width} {height}" role="img" aria-label="{html.escape(aria, quote=True)}" '
        f'data-x0="{x0}" data-x1="{x1}" data-max="{top}" data-band="{band}" data-hoy-y="{hoy_y}">'
        + "".join(parts) + "".join(marks) + "</svg>"
    )


def zone_live_link(zone: dict, station: str) -> str:
    """Lo de hoy en la zona: el Bajo Piura, su grupo en Mi zona (D94; antes, la página Bajo Piura); las demás, la ficha
    de su estación en el mapa."""
    if zone["id"] == "bajo-piura":
        return '<a href="mi-zona.html#grupo=bajo-piura">Bajo Piura ahora</a>'
    return f'<a href="./#estacion={html.escape(zone["estacion_referencia"])}">{html.escape(station)} ahora</a>'


def impacts_csv(impacts: dict) -> str:
    """La tabla completa, una fila por hecho, para «Datos abiertos»."""
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=CSV_FIELDS, lineterminator="\n")
    w.writeheader()
    for zone in impacts["zonas"]:
        for r in zone["filas"]:
            w.writerow({
                "zona": zone["nombre"], "zona_id": zone["id"], "estacion_referencia": zone["estacion_referencia"],
                "caudal_m3s": r["caudal"], "caudal_aproximado": "sí" if r.get("caudal_aprox") else "no", "anio": r["anio"],
                "fecha": r.get("fecha", ""), "resultado": r.get("resultado", ""), "calidad_cifra": r.get("calidad_cifra", ""),
                "resumen": r.get("resumen", ""), "relato": r["relato"],
                "cifras": "; ".join(f"{c['numero']} {c['etiqueta']}" for c in r.get("cifras") or []),
                "donde_se_midio": r["donde_se_midio"], "confianza": CONFIDENCE.get(r.get("confianza"), r.get("confianza", "")),
                "fuentes": "; ".join(f"{s['texto']} ({s['url']})" if s.get("url") else s["texto"] for s in impact_sources(r.get("fuentes"), absolute=True)),
                "ancla": f"impactos.html#{row_anchor(zone, r)}",
            })
    return buf.getvalue()


def read_latest() -> dict:
    try:
        return json.loads(LATEST_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def write_impacts(out: Path) -> None:
    """«Qué pasó en cada zona» (D70) se escribe en el armado con data/impactos.json y los umbrales de latest.json: se lee
    sin JavaScript, con las cuatro zonas una debajo de la otra. impactos.js las vuelve pestañas y agrega lo de hoy."""
    impacts = load_impacts()
    latest = read_latest()
    stations = {s["code"]: s for s in latest.get("stations") or []}
    backup = {s.code: s for s in load_config().stations}
    esc = lambda t: html.escape(hard_spaces(str(t)), quote=True)

    def thresholds(code: str) -> dict:
        """Umbrales de la estación según latest.json; sin él, la copia de stations.yml."""
        if code in stations and any(v is not None for v in (stations[code].get("thresholds") or {}).values()):
            return stations[code]["thresholds"]
        cfg = backup.get(code)
        return cfg.thresholds.model_dump() if cfg and cfg.thresholds else {}

    tabs, zones = [], []
    author = author_url()
    for zone in impacts["zonas"]:
        code = zone["estacion_referencia"]
        name = (stations.get(code) or {}).get("name") or (backup[code].name if code in backup else code)
        th = thresholds(code)
        ladder = [(r["caudal"], impact_row(zone, r)) for r in zone["filas"]]
        ladder += [(th[k], threshold_row(th[k], level, letter, icon, name)) for k, level, letter, icon in THRESHOLDS if th.get(k) is not None]
        ladder.sort(key=lambda e: -e[0])
        zid = esc(zone["id"])
        tabs.append(f'<a href="#{zid}" data-zone="{zid}">{esc(zone["nombre"])}<small>{esc(zone["distritos"])}</small></a>')
        missing = zone.get("falta_saber") or ""
        missing_html = (
            f'<div class="imp-missing"><p><b>Lo que falta saber</b></p><p>{esc(missing[:1].upper() + missing[1:])}</p>'
            + (f'<p><a href="{esc(author)}" rel="noopener">Escribir al autor</a></p>' if author else "") + "</div>"
        ) if missing else ""
        zones.append(
            f'<section class="imp-zone" id="{zid}" aria-labelledby="h-{zid}" data-station="{esc(code)}">'
            f'<h2 id="h-{zid}">{esc(zone["nombre"])}</h2><p class="imp-towns">{esc(zone["distritos"])}</p>'
            f'<p class="imp-ref">{esc(zone["nota_referencia"])} {zone_live_link(zone, name)}</p>'
            '<div class="imp-today" hidden></div>'
            '<p class="imp-scalecap">Dónde está hoy frente a los umbrales y a las crecidas anteriores, en m³/s:</p>'
            + scale_svg(zone, th, name, mobile=False) + scale_svg(zone, th, name, mobile=True)
            + '<h3 class="imp-sec">La escala, de mayor a menor caudal</h3>'
            '<p class="imp-hint">Toque una fila para ver el relato completo, las cifras y la fuente.</p>'
            f'<div class="imp-ladder">{"".join(e for _, e in ladder)}</div>{missing_html}</section>'
        )

    page = out / "impactos.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--IMPACT_TABS-->", "".join(tabs))
    text = text.replace("<!--IMPACT_AREAS-->", "".join(zones))
    page.write_text(hard_spaces_html(text), encoding="utf-8", newline="\n")


# ---------- Reportar (D50) ----------
MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]
# Pieza, enlace después del cual va «Reportar» y su texto: en el menú, en el grupo «Ahora», después de
# «Avisos de SENAMHI» («Qué hacer» ya no está en el menú: es el botón de la barra); en el pie, después de
# «Qué hacer». El menú, el pie y la ruta usan el mismo nombre.
REPORT_LINKS = {"header.html": ("avisos.html", "Reportar"), "footer.html": ("que-hacer.html", "Reportar")}


def report_config() -> dict | None:
    try:
        return reportes.load_config()
    except (OSError, yaml.YAMLError):
        return None


def with_report_link(parts: dict[str, str]) -> dict[str, str]:
    """Con la pestaña «Reportar» abierta (reportes.yml), su enlace va en el menú, después de «Avisos»,
    y en el pie, después de «Qué hacer». Cerrada, la página existe sin enlaces."""
    cfg = report_config()
    if not cfg or not reportes.is_open(cfg):
        return parts
    for name, (after, label) in REPORT_LINKS.items():
        if name in parts:
            parts[name] = re.sub(
                rf'([ \t]*)(<li><a href="{re.escape(after)}">[^<]*</a></li>)',
                rf'\1\2\n\1<li><a href="reportar.html">{label}</a></li>',
                parts[name],
                count=1,
            )
    return parts


def write_report_page(out: Path) -> None:
    """Escribe en reportar.html los teléfonos de urgencia (contacts.yml) y las listas, textos y claves
    públicas de reportes.yml. Mientras la pestaña esté cerrada, la página lleva «noindex» y un aviso
    de prueba. Si reportes.yml no se puede leer, la página no se publica."""
    page = out / "reportar.html"
    if not page.exists():
        return
    cfg = report_config()
    if cfg is None:
        print("pipeline/config/reportes.yml no se puede leer: reportar.html no se publica.")
        page.unlink()
        return
    esc = lambda t: html.escape(str(t), quote=True)
    is_open = reportes.is_open(cfg)
    if cfg.get("abierto") is True and not is_open:
        print(f"Reportar sigue cerrada. Falta o no cuadra: {', '.join(reportes.missing_to_open(cfg))}.")

    contacts = {str(c["number"]): c for c in yaml.safe_load((CONFIG_DIR / "contacts.yml").read_text(encoding="utf-8")) or []}
    urgent = [contacts[n] for n in map(str, cfg.get("telefonos_urgencia") or []) if n in contacts]
    phones = "".join(
        f'<li><a class="phone-row" href="tel:{esc(c["number"])}"><span class="phone num">{esc(c["number"])}</span><span>{esc(c["label"])}</span></a></li>'
        for c in urgent
    )
    links = [f'<a href="tel:{esc(c["number"])}">{esc(c["number"])}</a>' for c in urgent]
    urgent_text = f'{", ".join(links[:-1])} o {links[-1]}' if len(links) > 1 else "".join(links)

    def radios(name: str, items: list[dict]) -> str:
        html_items = []
        for i in items:
            key = f"{name}-{esc(i['id'])}"
            note = f'<span class="choice-note">{esc(i["cm"])}</span>' if i.get("cm") else ""
            html_items.append(
                f'<label class="choice" for="{key}"><input type="radio" id="{key}" name="{name}" value="{esc(i["id"])}">'
                f"<span>{esc(i['texto'])}{note}</span></label>"
            )
        return "".join(html_items)

    districts = cfg.get("distritos") or []
    options = "".join(
        f'<optgroup label="{esc(z["nombre"])}">'
        + "".join(f'<option value="{esc(d["id"])}">{esc(d["nombre"])}</option>' for d in districts if d.get("zona") == z["id"])
        + "</optgroup>"
        for z in cfg.get("zonas") or []
    ) + '<option value="otro">Otro distrito</option>'

    contact = str(cfg.get("contacto_borrado") or "").strip()
    if "@" in contact:
        contact_html = f'<a href="mailto:{esc(contact)}">{esc(contact)}</a>'
    elif contact.startswith("https://"):
        contact_html = f'<a href="{esc(contact)}" rel="noopener">{esc(contact)}</a>'
    else:
        contact_html = esc(contact) or "[contacto por definir]"
    try:
        day = datetime.strptime(str(cfg.get("fecha_borrado") or "").strip(), "%Y-%m-%d")
        date_html = f"{day.day} de {MONTHS[day.month - 1]} de {day.year}"
    except ValueError:
        date_html = "[fecha por definir]"
    anpd = str(cfg.get("anpd") or "pendiente").strip()
    if anpd.lower() == "no aplica":
        anpd_html = ""
    elif anpd.lower() == "pendiente":
        anpd_html = "<p>[Inscripción del banco de datos ante la Autoridad Nacional de Protección de Datos Personales: por definir.]</p>"
    else:
        anpd_html = f"<p>El banco de datos está inscrito en el Registro Nacional de Protección de Datos Personales con el código {esc(anpd)}.</p>"

    endpoint = str(cfg.get("endpoint") or "").strip()
    endpoint = endpoint if re.fullmatch(r"https://[^/\s]+/reportes", endpoint) else ""
    if is_open:
        notice = ""
    elif endpoint:
        notice = '<p class="banner banner-note"><strong>Página de prueba.</strong> Todavía no está abierta al público: lo que se envíe aquí es de prueba.</p>'
    else:
        notice = '<p class="banner banner-note"><strong>Página en preparación.</strong> Todavía no está abierta al público y no envía reportes.</p>'
    config = {
        "endpoint": endpoint,
        "turnstile_site_key": str(cfg.get("turnstile_site_key") or "").strip(),
        "version_condiciones": str(cfg.get("version_condiciones") or "v1"),
        "ventana_horas": int(cfg.get("ventana_horas") or 48),
        "limites": {k: int(v) for k, v in (cfg.get("limites") or {}).items()},
        "tipos": [{"id": i["id"], "texto": i["texto"]} for i in cfg.get("tipos") or []],
        "profundidades": [{"id": i["id"], "texto": i["texto"], "cm": i.get("cm") or ""} for i in cfg.get("profundidades") or []],
        "tendencias": [{"id": i["id"], "texto": i["texto"]} for i in cfg.get("tendencias") or []],
    }
    replacements = {
        "<!--ROBOTS-->": "" if is_open else '<meta name="robots" content="noindex">',
        "<!--REPORTAR_AVISO-->": notice,
        "<!--URGENT_PHONES-->": phones,
        "<!--URGENT_TEXT-->": urgent_text,
        "<!--TIPOS-->": radios("tipo", cfg.get("tipos") or []),
        "<!--PROFUNDIDADES-->": radios("profundidad", cfg.get("profundidades") or []),
        "<!--TENDENCIAS-->": radios("tendencia", cfg.get("tendencias") or []),
        "<!--DISTRITOS-->": options,
        "<!--CONTACTO_BORRADO-->": contact_html,
        "<!--FECHA_BORRADO-->": date_html,
        "<!--ANPD-->": anpd_html,
        "<!--REPORTAR_CONFIG-->": json.dumps(config, ensure_ascii=False).replace("<", "\\u003c"),
    }
    text = page.read_text(encoding="utf-8")
    for marker, value in replacements.items():
        text = text.replace(marker, value)
    page.write_text(text, encoding="utf-8", newline="\n")


def site_version(site: Path) -> str:
    """Resumen del contenido de site/ (código, estilos, letra, piezas): cambia cuando cambia el sitio y no con cada
    corrida horaria de datos, que no toca site/."""
    digest = hashlib.sha256()
    for path in sorted(p for p in site.rglob("*") if p.is_file()):
        digest.update(path.relative_to(site).as_posix().encode("utf-8") + b"\0" + path.read_bytes() + b"\0")
    return digest.hexdigest()[:12]


# Estilos y código del propio sitio en las páginas: «css/style.css», «js/comun.js» (y «./js/…»), sin consulta.
LOCAL_ASSET = re.compile(r'\b(href|src)="((?:\./)?(?:css|js)/[\w.-]+\.(?:css|js))"')
# El código que se pide desde otro código (principal.js pide el mapa interactivo).
DYNAMIC_ASSETS = ('"js/mapa-interactivo.js"',)


def version_assets(out: Path) -> None:
    """D105: la versión del sitio (site_version) en la dirección de sus estilos y su código, «js/principal.js?v=…».
    GitHub Pages deja guardar esos archivos 10 minutos (max-age=600): sin la versión, un teléfono que ya los tenía
    seguía usando los viejos después de publicar. Con ella, la página nueva pide los nuevos. La versión cambia solo
    cuando cambia site/, no con cada corrida de datos."""
    v = site_version(ROOT / "site")
    for page in sorted(out.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        new = LOCAL_ASSET.sub(lambda m: f'{m.group(1)}="{m.group(2)}?v={v}"', text)
        if new != text:
            page.write_text(new, encoding="utf-8", newline="\n")
    for script in sorted((out / "js").glob("*.js")):
        text = script.read_text(encoding="utf-8")
        new = text
        for name in DYNAMIC_ASSETS:
            new = new.replace(name, f'{name[:-1]}?v={v}"')
        if new != text:
            script.write_text(new, encoding="utf-8", newline="\n")


def write_service_worker(out: Path) -> None:
    """Pone la versión en sw.js: con una versión nueva, el service worker borra las copias de las anteriores."""
    sw = out / "sw.js"
    text = sw.read_text(encoding="utf-8")
    if text.count(SW_VERSION) != 1:
        raise SystemExit(f"site/sw.js: falta la marca {SW_VERSION}")
    sw.write_text(text.replace(SW_VERSION, site_version(ROOT / "site")), encoding="utf-8", newline="\n")


def build(out: Path) -> Path:
    out = out.resolve()
    protected = [ROOT, ROOT / "site", ROOT / "data", ROOT / "pipeline", ROOT.parent]
    if out in protected or ROOT.is_relative_to(out):
        raise SystemExit(f"Carpeta de salida no permitida: {out}")
    if out.exists():
        # Solo se borra una carpeta vacía o una salida anterior de este script (lleva .nojekyll).
        if any(out.iterdir()) and not (out / ".nojekyll").exists():
            raise SystemExit(f"{out} no parece una salida de build_site (no tiene .nojekyll): no se borra.")
        shutil.rmtree(out)
    shutil.copytree(ROOT / "site", out, ignore=shutil.ignore_patterns("_inc"))
    expand_includes(out)
    write_what_to_do(out)
    write_rain_geo(out)
    write_lower_piura_redirect(out)
    write_ravines(out)
    write_places(out)
    write_report_page(out)
    write_impacts(out)
    for name in ("rio.html", "rio-chira.html", "glosario.html", "acerca.html"):
        page = out / name
        page.write_text(hard_spaces_html(page.read_text(encoding="utf-8")), encoding="utf-8", newline="\n")
    write_service_worker(out)
    version_assets(out)
    (out / "data").mkdir(exist_ok=True)
    for name in PUBLIC_DATA:
        src = DATA_DIR / name
        if src.is_dir():
            # data/reportes/fotos/ es la copia local del pipeline: las fotos se publican desde el Worker (D50).
            shutil.copytree(src, out / "data" / name, ignore=shutil.ignore_patterns("fotos"))
        elif src.exists():
            shutil.copy2(src, out / "data" / name)
    # reportar.html pide la lista de reportes revisados (D50). Mientras el Worker no esté configurado, el pipeline no la
    # escribe: una lista vacía evita pedir un archivo que no existe (D77, auditoría: menores).
    recent = out / "data" / "reportes" / "recientes.json"
    if not recent.exists():
        recent.parent.mkdir(parents=True, exist_ok=True)
        recent.write_text(json.dumps({"generado_utc": None, "ventana_horas": 48, "reportes": []}) + "\n", encoding="utf-8")

    # impactos.json con las series de SENAMHI en su copia del sitio (dirección completa) y, al lado, la tabla en CSV
    # para «Datos abiertos» (D70), con BOM para que la hoja de cálculo lea las tildes.
    impacts = load_impacts()
    for zone in impacts["zonas"]:
        for row in zone["filas"]:
            row["fuentes"] = impact_sources(row.get("fuentes"), absolute=True)
    (out / "data" / "impactos.json").write_text(json.dumps(impacts, ensure_ascii=False), encoding="utf-8")
    (out / "data" / "impactos.csv").write_text(impacts_csv(load_impacts()), encoding="utf-8-sig", newline="")

    # La imagen de la vista previa cambia cada hora: la versión hace que WhatsApp y las redes pidan la nueva.
    version = str(LATEST_PATH.stat().st_mtime_ns if LATEST_PATH.exists() else 0)
    index = out / "index.html"
    page = index.read_text(encoding="utf-8")
    heading = verdict_heading()
    if heading and VERDICT_MARKER in page:
        start = page.index(VERDICT_MARKER)
        page = page[:start] + heading + page[page.index("</h1>", start):]
    page = page.replace(VERDICT_MARKER, "")
    index.write_text(page, encoding="utf-8", newline="\n")
    if BULLETIN_TXT.exists():
        bulletin = BULLETIN_TXT.read_text(encoding="utf-8").strip()
        start = page.index(MARKER)
        end = page.index("</pre>", start)
        page = page[:start] + html.escape(bulletin) + page[end:]
        wa = html.escape("https://wa.me/?text=" + urllib.parse.quote(bulletin + "\n"), quote=True)
        # El botón de WhatsApp de la portada (uno solo desde D81) lleva el boletín sin JavaScript.
        page = page.replace('data-share="wa" href="data/boletin.txt"', f'data-share="wa" href="{wa}"')
        if PUBLIC_URL:
            page = page.replace(OG_MARKER, open_graph(bulletin, version))
        else:
            page = page.replace(OG_MARKER, "")
        index.write_text(page, encoding="utf-8", newline="\n")
    page_meta(out, version)
    site_index(out)
    not_found_page(out)
    (out / ".nojekyll").touch()
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=str(ROOT / "dist"))
    args = parser.parse_args(argv)
    print(build(Path(args.out)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
