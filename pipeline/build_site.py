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
import hashlib
import html
import json
import re
import shutil
import urllib.parse
from datetime import date, datetime

import yaml

from pipeline import fmt
from pipeline.bulletin.text import headlines
from pipeline.models import PlacesConfig
from pipeline.settings import BULLETIN_TXT, CONFIG_DIR, DATA_DIR, LATEST_PATH, LIMA, PUBLIC_URL, REPO_URL, ROOT, load_config
from pipeline.sources import reportes

PUBLIC_DATA = ["latest.json", "season.json", "boletin.txt", "boletin.png", "status.json", "runs.json", "schema.md", "avisos", "history", "pechp", "reportes"]
MARKER = "<!--SNAPSHOT-->"
OG_MARKER = "<!--OPENGRAPH-->"
INCLUDE = re.compile(r"<!--@include ([\w.-]+)-->")
SW_VERSION = "__VERSION__"


def open_graph(bulletin: str, version: str) -> str:
    """Vista previa al compartir el enlace (WhatsApp, redes): imagen del boletín y estado de cada río."""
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
            f'<meta property="og:image" content="{base}data/boletin.png?v={version}">',
            '<meta property="og:image:width" content="1080">',
            '<meta property="og:image:height" content="1350">',
        ]
    )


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
        if 'rel="canonical"' in text or "</head>" not in text:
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
                f'<meta property="og:image" content="{attr(base)}data/boletin.png?v={version}">',
                '<meta property="og:image:width" content="1080">',
                '<meta property="og:image:height" content="1350">',
            ]
        text = text.replace("</head>", "\n".join(tag for tag in tags if tag) + "\n</head>", 1)
        page.write_text(text, encoding="utf-8", newline="\n")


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
        href = "./" if page.name == "index.html" else page.name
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


def write_what_to_do(out: Path) -> None:
    """«Qué hacer» no cambia cada hora: las recomendaciones y los teléfonos se escriben en el HTML
    desde actions.yml y contacts.yml, para que se vean sin JavaScript y sin datos. Primero los teléfonos de
    urgencia (MAIN_PHONES), después los demás (el 119, para mensajes de la familia) y las recomendaciones
    a la vista, sin plegar."""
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
    quotes = "".join(
        f'<div class="action"><h3>{esc(a["title"])}</h3><blockquote>«{esc(a["quote"])}»</blockquote>'
        f'<p class="small"><a href="{safe_url(a["url"])}" rel="noopener">{esc(a["source"])}</a></p></div>'
        for a in actions
    )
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
    text = text.replace("<!--PHONES_SOURCES-->", f"Números nacionales publicados en gob.pe ({sources}){checked}." if sources else "")
    page.write_text(text, encoding="utf-8", newline="\n")


def write_rain_zones(out: Path) -> None:
    """Las zonas de lluvia (rain_zones.yml) van dentro de lluvia.html: la página no pide otro archivo."""
    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    data = json.dumps(zones, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "lluvia.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--RAIN_ZONES-->", f'<script type="application/json" id="rain-zones">{data}</script>')
    page.write_text(text, encoding="utf-8", newline="\n")


def write_rain_geo(out: Path) -> None:
    """Ubicación de las estaciones de lluvia (rain_geo.json) dentro de lluvia.html, para el mapa, sin otra descarga.
    Solo lo que usa el mapa: {código: [latitud, longitud, altitud en m]}; la altitud puede ser null. Además, la red de
    «¿Dónde se mide la lluvia?» (rain-net): los códigos de la lluvia de cada hora (rain_stations de stations.yml) y los
    que dieron lluvia diaria en la temporada («daily» de rain_geo.json, de pipeline/temporada_lluvia.py)."""
    doc = json.loads((CONFIG_DIR / "rain_geo.json").read_text(encoding="utf-8"))
    stations = doc.get("stations") or {}
    geo = {code: [s["lat"], s["lon"], s.get("alt")] for code, s in stations.items() if s.get("lat") is not None and s.get("lon") is not None}
    data = json.dumps(geo, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    daily = doc.get("daily") or {}
    net = {"hourly": [st.code for st in load_config().rain_stations], "daily": daily.get("codes") or []}
    net_data = json.dumps(net, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "lluvia.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--RAIN_GEO-->", f'<script type="application/json" id="rain-geo">{data}</script>\n'
                        f'<script type="application/json" id="rain-net">{net_data}</script>')
    page.write_text(text, encoding="utf-8", newline="\n")


def author_url() -> str:
    """Destino de «Escribir al autor» en el pie (site/_inc/footer.html), o "" si el pie ya no lo tiene."""
    footer = (ROOT / "site" / "_inc" / "footer.html").read_text(encoding="utf-8")
    m = re.search(r'<a [^>]*href="([^"]+)"[^>]*>Escribir al autor</a>', footer)
    return m.group(1) if m else ""


def write_lower_piura_towns(out: Path) -> None:
    """Las fichas de los pueblos del esquema del Bajo Piura (bajo_pueblos.yml: hechos de 2017 y 2023 de impacts.yml,
    con su fuente) van dentro de bajo-piura.html: la página no pide otro archivo. Solo lo que muestra la ficha. Los
    pueblos sin hecho llevan el enlace de «Escribir al autor» del pie (write) con el texto de ask."""
    doc = yaml.safe_load((CONFIG_DIR / "bajo_pueblos.yml").read_text(encoding="utf-8")) or {}
    towns = [
        {"name": t["name"], "facts": [{k: f[k] for k in ("year", "text", "source", "url")} for f in t.get("facts") or []]}
        for t in doc.get("towns") or []
    ]
    info = {"none": doc.get("none", ""), "ask": doc.get("ask", ""), "write": author_url(), "towns": towns}
    data = json.dumps(info, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "bajo-piura.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--BAJO_PUEBLOS-->", f'<script type="application/json" id="bajo-pueblos">{data}</script>')
    page.write_text(text, encoding="utf-8", newline="\n")


def write_ravines(out: Path) -> None:
    """Lo fijo de quebradas.html (D59), sin otra descarga: la cita de INDECI sobre cruzar quebradas (actions.yml),
    los textos de SENAMHI de cada nivel y los hechos con fuente (quebradas.yml), y, para quebradas.js, el encuadre
    de «Todo» de la página de Lluvia (rain_zones.yml), los pueblos y los textos de cada nivel."""
    doc = yaml.safe_load((CONFIG_DIR / "quebradas.yml").read_text(encoding="utf-8")) or {}
    rain = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    actions = yaml.safe_load((CONFIG_DIR / "actions.yml").read_text(encoding="utf-8")) or []
    e = html.escape
    flat = lambda text: " ".join(str(text).split())  # noqa: E731
    quote = next((a for a in actions if "quebradas" in a.get("quote", "")), None)
    safety = (
        '<div class="notice qb-safe"><svg class="i" aria-hidden="true" focusable="false"><use href="#i-triangle-alert"/></svg>'
        f'<p><strong>«{e(flat(quote["quote"]))}»</strong> <a href="{e(quote["url"])}" rel="noopener">{e(quote["source"])}</a></p></div>'
        if quote else ""
    )
    levels = [{k: flat(lv[k]) if isinstance(lv[k], str) else lv[k] for k in ("level", "severity", "description", "recommendation")} for lv in doc.get("levels") or []]
    sev = doc.get("severity_source") or {}
    levels_html = "".join(
        f'<div class="qb-text"><p class="b">Nivel {lv["level"]}: severidad {e(lv["severity"])}</p><p>«{e(lv["description"])}»</p>'
        f'<p><strong>Recomendación:</strong> «{e(lv["recommendation"])}»</p></div>'
        for lv in levels
    )
    history = "".join(
        f'<p><strong>{h["year"]}.</strong> {e(flat(h["text"]).rstrip("."))} (<a href="{e(h["url"])}" rel="noopener">{e(h["source"])}</a>).</p>'
        for h in doc.get("history") or []
    )
    cfg = {"frame": (rain.get("all") or {}).get("bbox"), "towns": doc.get("towns") or [], "levels": levels, "severity_source": sev}
    data = json.dumps(cfg, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "quebradas.html"
    text = page.read_text(encoding="utf-8")
    text = (text.replace("<!--QB_SAFETY-->", safety).replace("<!--QB_LEVELS-->", levels_html)
            .replace("<!--QB_HISTORY-->", history)
            .replace("<!--QB_CFG-->", f'<script type="application/json" id="qb-cfg">{data}</script>'))
    page.write_text(text, encoding="utf-8", newline="\n")


# ---------- Mi zona (D62) ----------
PLACES_PATH = CONFIG_DIR / "places.json"
DISTRICTS_PATH = CONFIG_DIR / "distritos_piura.geojson"
PLACES_MARKER = "<!--PLACES_INDEX-->"
MZ_MARKER = "<!--MZ_CFG-->"
# Lo que usa la vista de cada lugar en mi-zona.html (sin sources, inei, pechp ni reservoir) y de cada estación de lluvia.
PLACE_VIEW = ("id", "name", "kind", "district", "province", "ubigeo", "aliases", "rain_zone", "river_station", "upstream",
              "rain_stations", "ravines", "impacts_anchor", "bajo_piura_card", "lat", "lon")
RAIN_STATION_VIEW = ("code", "name", "network", "scope", "km", "same_as")
# Geometría de los distritos para el sitio: solo lo que usan el mapa chico de Mi zona y la capa de la portada.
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


def place_index(places: list[dict]) -> list[dict]:
    """Índice del buscador (D62), dentro de todas las páginas: de cada lugar, solo su id (para el enlace), nombre, alias,
    distrito, provincia y tipo. Los alias van solo si los hay."""
    index = []
    for p in places:
        item = {k: p[k] for k in ("id", "name", "kind", "district", "province")}
        if p["aliases"]:
            item["aliases"] = p["aliases"]
        index.append(item)
    return index


def map_frame() -> dict[str, float]:
    """Proyección del mapa de la portada (data-lon0… de site/_inc/mapa-base.html): el mapa chico de Mi zona usa la
    misma."""
    base = (ROOT / "site" / "_inc" / "mapa-base.html").read_text(encoding="utf-8")
    m = re.search(r'data-lon0="([-\d.]+)" data-lat0="([-\d.]+)" data-kx="([-\d.]+)" data-ky="([-\d.]+)"', base)
    if not m:
        raise SystemExit("site/_inc/mapa-base.html: falta la proyección (data-lon0, data-lat0, data-kx, data-ky)")
    return dict(zip(("lon0", "lat0", "kx", "ky"), map(float, m.groups())))


def place_view(p: dict) -> dict:
    view = {k: p[k] for k in PLACE_VIEW}
    view["rain_stations"] = [{k: s[k] for k in RAIN_STATION_VIEW if s.get(k) is not None} for s in p["rain_stations"]]
    return view


def write_places(out: Path) -> None:
    """«Mi zona» (D62), sin otra descarga en la carga inicial:
    - el índice del buscador en todas las páginas (<!--PLACES_INDEX--> de site/_inc/header.html);
    - en mi-zona.html, la vista de cada lugar, los títulos de las zonas de lluvia (rain_zones.yml), los hechos de los
      pueblos del Bajo Piura (bajo_pueblos.yml), la proyección del mapa, «Escribir al autor» del pie y la dirección de
      docs/quebradas.md (fuente de las quebradas de cada lugar);
    - la geometría de los distritos de INEI en geo/distritos.json, aparte: se pide solo al abrir Mi zona o al encender la
      capa de distritos de la portada."""
    places = load_places()
    index = json_script("lugares", place_index(places))
    for page in out.glob("*.html"):
        text = page.read_text(encoding="utf-8")
        if PLACES_MARKER in text:
            page.write_text(text.replace(PLACES_MARKER, index), encoding="utf-8", newline="\n")

    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    towns = yaml.safe_load((CONFIG_DIR / "bajo_pueblos.yml").read_text(encoding="utf-8")) or {}
    cfg = {
        "frame": map_frame(),
        "places": [place_view(p) for p in places],
        "zones": {z["id"]: z["title"] for z in zones.get("zones") or []},
        "facts": {t["name"]: [{k: f[k] for k in ("year", "text", "source", "url")} for f in t.get("facts") or []] for t in towns.get("towns") or []},
        "write": author_url(),
        "ravines_doc": REPO_URL.rstrip("/") + "/blob/main/docs/quebradas.md",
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
KIND_LABEL = {"record": "MÁXIMO REGISTRADO", "impact": "QUÉ PASÓ", "nodamage": "SIN DESBORDE", "reference": "REFERENCIA"}
CONFIDENCE = {"documented": "documentado", "press": "versión de prensa", "testimony": "testimonio o crónica", "estimate": "estimación"}
THRESHOLD_ROWS = [("red", "UMBRAL ROJO", "s-r", "octagon-alert"), ("orange", "UMBRAL NARANJA", "s-o", "triangle-alert"), ("yellow", "UMBRAL AMARILLO", "s-a", "circle-alert")]
# Tabla «¿Cuánto aguanta el río?»: los umbrales de la estación de referencia de cada río.
CAPACITY_STATIONS = [("210503", "Río Piura en la ciudad"), ("47E0B1DE", "Río Chira en Amotape")]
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


def impact_row(r: dict) -> str:
    esc = lambda t: html.escape(hard_spaces(str(t)), quote=True)
    kind = "MÁXIMO ESTIMADO" if r.get("kind") == "record" and r.get("estimated") else KIND_LABEL.get(r.get("kind"), "QUÉ PASÓ")
    link = lambda s: f'<a href="{esc(s["url"]) if re.match(r"(?i)^(https:|data/)", str(s.get("url") or "")) else "#"}" rel="noopener">{esc(s["label"])}</a>' if s.get("url") else esc(s["label"])
    sources = "; ".join(link(s) for s in impact_sources(r.get("sources"), absolute=False))
    flow = ("~" if r.get("flow_approx") else "") + fmt.num(r["flow"])
    return (
        f'<tr data-flow="{r["flow"]}"><td class="r num flow">{flow}<span class="m-unit">{NBSP}m³/s</span></td><td>'
        f'<p class="imp-head"><span class="chip s-x">{kind}</span> <strong>{esc(r["year"])}</strong></p>'
        f'<p>{esc(r["text"])}</p>'
        f'<details class="src"><summary><span>Fuente y detalle</span></summary><p class="small">Medición: {esc(r["reference"])}.</p>'
        f'<p class="small">Fuente: {sources}. Confianza: {CONFIDENCE.get(r.get("confidence"), esc(r.get("confidence", "")))}.</p></details>'
        "</td></tr>"
    )


def threshold_row(flow: float, label: str, cls: str, icon: str, station: str) -> str:
    return (
        f'<tr class="th-row" data-flow="{flow}"><td class="r num flow"><strong>{fmt.num(flow)}</strong><span class="m-unit">{NBSP}m³/s</span></td>'
        f'<td><span class="chip {cls}"><svg class="i" aria-hidden="true" focusable="false"><use href="#i-{icon}"/></svg>{label}</span> '
        f'<span class="small muted">SENAMHI, {html.escape(station)}</span></td></tr>'
    )


def read_latest() -> dict:
    try:
        return json.loads(LATEST_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def write_impacts(out: Path) -> None:
    """«Qué pasó en cada zona» se escribe en el armado con impacts.yml y los umbrales de latest.json: se lee sin
    JavaScript y si falla la descarga. impactos.js solo agrega la fila del caudal de hoy."""
    impacts = yaml.safe_load((CONFIG_DIR / "impacts.yml").read_text(encoding="utf-8")) or {}
    latest = read_latest()
    stations = {s["code"]: s for s in latest.get("stations") or []}
    backup = {s.code: s for s in load_config().stations}
    esc = lambda t: html.escape(hard_spaces(str(t)), quote=True)

    def thresholds(code: str) -> tuple[dict, str]:
        """Umbrales de la estación según latest.json; sin él, la copia de stations.yml."""
        if code in stations and any(v is not None for v in (stations[code].get("thresholds") or {}).values()):
            return stations[code]["thresholds"], stations[code].get("thresholds_source") or "api"
        cfg = backup.get(code)
        return (cfg.thresholds.model_dump() if cfg and cfg.thresholds else {}), "config"

    index, areas = [], []
    for area in impacts.get("areas") or []:
        code = area["station_code"]
        name = (stations.get(code) or {}).get("name") or (backup[code].name if code in backup else code)
        rows = [(r["flow"], impact_row(r)) for r in area.get("rows") or []]
        th, _ = thresholds(code)
        rows += [(th[k], threshold_row(th[k], label, cls, icon, name)) for k, label, cls, icon in THRESHOLD_ROWS if th.get(k) is not None]
        rows.sort(key=lambda r: -r[0])
        title = re.match(r"^(.*?)\s*(?:\((.*)\))?$", area["title"])
        places = f'<span class="zone-places">{esc(title.group(2))}</span>' if title.group(2) else ""
        index.append(f'<a href="#{esc(area["id"])}">{esc(area.get("short") or title.group(1))}</a>')
        gaps = f'<p class="small muted">Sin dato verificado: {esc(area["gaps"])}</p>' if area.get("gaps") else ""
        areas.append(
            f'<section class="zone" id="{esc(area["id"])}" aria-labelledby="h-{esc(area["id"])}">'
            f'<h2 id="h-{esc(area["id"])}">{esc(title.group(1))}{places}</h2>'
            f'<p class="zone-note">{esc(area["note"])}</p>'
            f'<div class="table-wrap"><table class="impacts" data-station="{esc(code)}"><thead><tr><th scope="col" class="r">m³/s</th>'
            f'<th scope="col">Qué pasó</th></tr></thead><tbody>{"".join(r for _, r in rows)}</tbody></table></div>'
            f'{gaps}<p class="small back-top"><a href="#indice">Volver al índice</a></p></section>'
        )

    capacity = []
    sources = set()
    for code, label in CAPACITY_STATIONS:
        th, source = thresholds(code)
        sources.add(source)
        name = (stations.get(code) or {}).get("name") or (backup[code].name if code in backup else code)
        cells = "".join(f'<td class="r num">{fmt.num(th.get(k)) if th.get(k) is not None else "—"}</td>' for k in ("yellow", "orange", "red"))
        capacity.append(f'<tr><th scope="row">{html.escape(label)}<span class="cell-note">{html.escape(name)}</span></th>{cells}</tr>')
    when = latest.get("generated_at_utc")
    try:
        moment = datetime.fromisoformat(when.replace("Z", "+00:00")).astimezone(LIMA) if when else None
        stamp = f"{long_date(moment.date())}, {moment:%H:%M}" if moment else ""
    except ValueError:
        stamp = ""
    if stamp and sources == {"api"}:
        date_note = f"Umbrales de SENAMHI según la consulta del {stamp} (hora de Perú)."
    elif stamp:
        date_note = f"Umbrales de SENAMHI; para alguna estación, la copia guardada por el observatorio, porque la consulta del {stamp} no los trajo."
    else:
        date_note = "Umbrales de SENAMHI de la copia guardada por el observatorio."

    page = out / "impactos.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--IMPACT_INDEX-->", " · ".join(index) + (" · " if index else ""))
    text = text.replace("<!--IMPACT_AREAS-->", "".join(areas))
    text = text.replace("<!--CAPACITY_ROWS-->", "".join(capacity)).replace("<!--CAPACITY_DATE-->", date_note)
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
    write_rain_zones(out)
    write_rain_geo(out)
    write_lower_piura_towns(out)
    write_ravines(out)
    write_places(out)
    write_report_page(out)
    write_impacts(out)
    for name in ("rio.html", "glosario.html", "acerca.html"):
        page = out / name
        page.write_text(hard_spaces_html(page.read_text(encoding="utf-8")), encoding="utf-8", newline="\n")
    write_service_worker(out)
    (out / "data").mkdir(exist_ok=True)
    for name in PUBLIC_DATA:
        src = DATA_DIR / name
        if src.is_dir():
            # data/reportes/fotos/ es la copia local del pipeline: las fotos se publican desde el Worker (D50).
            shutil.copytree(src, out / "data" / name, ignore=shutil.ignore_patterns("fotos"))
        elif src.exists():
            shutil.copy2(src, out / "data" / name)

    impacts = yaml.safe_load((CONFIG_DIR / "impacts.yml").read_text(encoding="utf-8"))
    for area in impacts.get("areas") or []:
        for row in area.get("rows") or []:
            row["sources"] = impact_sources(row.get("sources"), absolute=True)
    (out / "data" / "impactos.json").write_text(json.dumps(impacts, ensure_ascii=False), encoding="utf-8")

    # La imagen de la vista previa cambia cada hora: la versión hace que WhatsApp y las redes pidan la nueva.
    version = str(LATEST_PATH.stat().st_mtime_ns if LATEST_PATH.exists() else 0)
    index = out / "index.html"
    page = index.read_text(encoding="utf-8")
    if BULLETIN_TXT.exists():
        bulletin = BULLETIN_TXT.read_text(encoding="utf-8").strip()
        start = page.index(MARKER)
        end = page.index("</pre>", start)
        page = page[:start] + html.escape(bulletin) + page[end:]
        wa = html.escape("https://wa.me/?text=" + urllib.parse.quote(bulletin + "\n"), quote=True)
        # Los dos botones de WhatsApp de la portada (bajo el titular y al final) llevan el boletín sin JavaScript.
        page = page.replace('data-share="wa" href="data/boletin.txt"', f'data-share="wa" href="{wa}"')
        if PUBLIC_URL:
            page = page.replace(OG_MARKER, open_graph(bulletin, version))
        else:
            page = page.replace(OG_MARKER, "")
        index.write_text(page, encoding="utf-8", newline="\n")
    page_meta(out, version)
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
