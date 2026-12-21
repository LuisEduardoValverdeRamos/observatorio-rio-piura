"""Arma los mapas base del sitio con geometría de OpenStreetMap.

- site/_inc/mapa-base.html: mapa liviano de la portada (D51). Un SVG con la geometría (mar, tierra,
  lagunas, frontera, afluentes, ríos Piura y Chira, el Bajo Piura rayado) y un JSON con los rótulos,
  el encuadre inicial y la posición de las estaciones de stations.yml. Los colores van por clases y
  variables de CSS (modo oscuro sin otro archivo); los trazos no cambian de grosor con el zoom.
- site/geo/cuencas.json: la misma geometría en GeoJSON, para el mapa interactivo (MapLibre). Se pide
  solo junto con MapLibre, no en la carga inicial.
- site/_inc/mapa-bajo.svg: el río Piura de la ciudad al mar (página Bajo Piura), el esquema que ordena la página:
  el río con su corredor, el tramo de la ciudad (que el navegador pinta con el color de Puente Eguiguren), el punto
  de la estación y los pueblos, cada uno en un <g data-name> que el navegador vuelve botón para abrir su ficha.

Uso, desde la raíz del proyecto:
    python analysis/mapa/build_map.py            # usa analysis/mapa/geometria.json
    python analysis/mapa/build_map.py --osm      # rehace geometria.json desde osm.json, osm2.json y osm3.json

osm.json, osm2.json y osm3.json son las respuestas de Overpass a las consultas q.txt, q2.txt y q3.txt
(no se versionan: pesan 4 MB). geometria.json es su versión simplificada y sí se versiona.

Los mapas son dibujos estáticos. Las estaciones y los rótulos los pone el navegador en HTML
(site/js/principal.js y site/js/app.js), con la misma proyección: los atributos data-lon0, data-lat0,
data-kx y data-ky del <svg> la describen.

Datos de los mapas: © colaboradores de OpenStreetMap (ODbL).
"""

from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT_BASE = ROOT / "site" / "_inc" / "mapa-base.html"
OUT_GEO = ROOT / "site" / "geo" / "cuencas.json"
OUT_BAJO = ROOT / "site" / "_inc" / "mapa-bajo.svg"
GEOM = HERE / "geometria.json"
STATIONS = ROOT / "pipeline" / "config" / "stations.yml"


@dataclass(frozen=True)
class Frame:
    """Marco del mapa y su proyección equirrectangular (x hacia el este, y hacia el sur)."""

    west: float
    east: float
    north: float
    south: float
    width: float = 400.0

    @property
    def kx(self) -> float:
        return self.width / (self.east - self.west)

    @property
    def ky(self) -> float:
        return self.kx / math.cos(math.radians((self.north + self.south) / 2))

    @property
    def height(self) -> float:
        return round((self.north - self.south) * self.ky, 1)

    def project(self, lat: float, lon: float) -> tuple[float, float]:
        return (lon - self.west) * self.kx, (self.north - lat) * self.ky


BASIN = Frame(-81.24, -79.42, -4.14, -5.93)
# Bajo Piura: de la ciudad (Puente Eguiguren) a la laguna La Niña y el estuario de Virrilá.
BAJO = Frame(-80.98, -80.47, -5.15, -5.89)
# El lienzo del Bajo Piura sigue 50 unidades al norte del marco: ahí entra el río y van, en la computadora, las
# tarjetas de aguas arriba (HTML, arriba a la izquierda), sin tapar pueblos.
BAJO_TOP = 50
# Parte del marco que se ve (x de 24 a 388): la Bahía de Sechura queda como franja de contexto (21 % del ancho donde
# es más honda, x = 102; con el marco entero era el 25 %) y el corredor entre Sechura y el río, al centro. No se
# recorta más al oeste porque, con los nombres 15 % más grandes de las pantallas de 1440 px o más (style.css),
# «Bellavista de la Unión» empieza en x = 42 y debe quedar a 16 px del borde; al este, «Puente Eguiguren» termina en
# x = 370. En el celular, con los nombres más grandes, el dibujo se ve entero (app.js, fitView).
BAJO_CROP = (24, 388)
# Borde derecho de las tarjetas de aguas arriba en el lienzo (style.css: 2 % del ancho y 132 unidades desde el borde
# izquierdo) y altura de su conector punteado.
CARDS_EDGE = (164, -24)
CITY = (-5.18792, -80.625)  # Puente Eguiguren: aguas abajo no hay estaciones

MAIN = {"piura": ["Río Piura"], "chira": ["Río Chira", "Chira", "Río Catamayo"]}
TRIBUTARIES = ["Río Huarmaca", "Río Bigote", "Río Corrales", "Río Yapatera", "Rio San Jorge", "Río Quiroz", "Chipillico", "Río Chipillico", "Río Macará"]
CANAL = "Canal de Derivación Daniel Escobar (Chira - Piura)"
LAKES = ["Laguna La Niña", "Laguna Ramón", "Laguna Ñapique"]
RESERVOIRS = ["Reservorio de Poechos", "Reservorio San Lorenzo"]
BAJO_WATER = ["Laguna La Niña", "Laguna Ramón", "Laguna Ñapique", "Laguna Ñapique Chico", "Estuario de Virrilá"]

# Pueblos rotulados en el mapa de la portada: (nombre en OSM, texto, dx, dy, ancla), con el
# desplazamiento del rótulo en píxeles de pantalla. Amotape no va: ahí está el punto de Puente Simón
# Rodríguez. Chulucanas, Tambogrande y Piura se corren para no quedar bajo el punto mayor de su estación
# (36 px de diámetro en amarillo, naranja o rojo), a cualquier zoom.
TOWNS = [
    ("Piura", "Piura", 22, 4, "start"),
    ("Catacaos", "Catacaos", 8, 5, "start"),
    ("Sechura", "Sechura", -8, 4, "end"),
    ("Sullana", "Sullana", 2, 16, "middle"),
    ("Paita", "Paita", 0, 16, "middle"),
    ("Chulucanas", "Chulucanas", -28, 4, "end"),
    ("Tambogrande", "Tambogrande", 22, -10, "start"),
    ("Morropón", "Morropón", 8, 10, "start"),
    ("Canchaque", "Canchaque", -2, 16, "middle"),
    ("Huarmaca", "Huarmaca", -8, 4, "end"),
    ("Chalaco", "Chalaco", 8, 4, "start"),
    ("Ayabaca", "Ayabaca", 0, -8, "middle"),
]
# Zonas, mar y ríos: (lat, lon, texto, clase, dx, dy, ancla).
AREAS = [
    (-5.47, -80.56, "BAJO PIURA", "lb-area", 0, 0, "start"),
    (-5.47, -80.56, "sin estación de medición", "lb-sub", 0, 16, "start"),
    (-4.98, -79.75, "SIERRA", "lb-area", 0, 0, "middle"),
    (-4.33, -79.80, "ECUADOR", "lb-area", 0, 0, "middle"),
    (-5.20, -81.12, "Océano Pacífico", "lb-sea", 0, 0, "middle"),
    (-4.99, -80.86, "Río Chira", "lb-river", 0, 0, "middle"),
    (-5.04, -80.43, "Río Piura", "lb-river", 0, 0, "middle"),
    (-4.66, -80.60, "Poechos", "lb-place", 0, 0, "end"),
]
# Encuadre inicial de la portada: de la frontera con Ecuador al Bajo Piura. Se puede mover hasta el marco BASIN.
VIEW_NW = (-4.24, -81.27)
VIEW_SE = (-5.74, -79.60)
# Escala de la portada en escritorio (píxeles por unidad del dibujo): con ella se fija el grosor inicial de
# la franja rayada del Bajo Piura, que el navegador recalcula al acercar o alejar.
DESK_SCALE = 2.44
TOWN_BOX = {"Chalaco": (-5.2, -4.9), "Salitral": (-5.4, -5.3)}  # hay dos pueblos con ese nombre: se toma el de la sierra

# Mapa del Bajo Piura: cada distrito se rotula en su capital (Cucungará es la capital de Cura Mori;
# Sinchao, de El Tallán; Bellavista, de Bellavista de la Unión; Rinconada, de Rinconada Llicuar;
# San Cristo, de Cristo Nos Valga). Los caseríos de Catacaos van en letra menor.
# (nombre en OSM, texto, dx, dy, ancla, clase).
BAJO_LABELS = [
    ("Catacaos", "Catacaos", -11, 4, "end", "m-name"),
    ("Cucungará", "Cura Mori", 7, 5, "start", "m-name"),
    ("La Arena", "La Arena", -7, 4, "end", "m-name"),
    ("Sinchao", "El Tallán", 0, 15, "middle", "m-name"),
    ("La Unión", "La Unión", 0, -8, "middle", "m-name"),
    ("Vice", "Vice", -7, 4, "end", "m-name"),
    ("Bellavista", "Bellavista de la Unión", -7, 4, "end", "m-name"),
    ("Rinconada", "Rinconada Llicuar", -7, 6, "end", "m-name"),
    ("Bernal", "Bernal", 7, 5, "start", "m-name"),
    ("San Cristo", "Cristo Nos Valga", -7, 5, "end", "m-name"),
    ("Sechura", "Sechura", -7, 4, "end", "m-name"),
    ("La Legua", "La Legua", -6, 2, "end", "m-place"),
    ("Simbilá", "Simbilá", 6, 5, "start", "m-place"),
    # El río pasa justo al oeste de Narihualá y Pedregal Grande: un rótulo va al este y el otro, más afuera.
    ("Narihualá", "Narihualá", 7, 3, "start", "m-place"),
    ("Pedregal Grande", "Pedregal Grande", -28, 8, "end", "m-place"),
    # D79: Pedregal Chico (un centro poblado de Mi zona), al oeste de Pedregal Grande, con el rótulo a su izquierda.
    ("Pedregal Chico", "Pedregal Chico", -7, -2, "end", "m-place"),
]
BAJO_PLACE_TYPES = ("city", "town", "village", "hamlet")


def project(lat: float, lon: float, frame: Frame = BASIN) -> tuple[float, float]:
    return frame.project(lat, lon)


def unproject(x: float, y: float, frame: Frame) -> list[float]:
    return [round(frame.north - y / frame.ky, 4), round(frame.west + x / frame.kx, 4)]


def simplify(points: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    """Douglas-Peucker sobre puntos ya proyectados."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = points[a], points[b]
        dx, dy = x2 - x1, y2 - y1
        norm = math.hypot(dx, dy) or 1e-12
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            x, y = points[i]
            dist = abs(dy * (x - x1) - dx * (y - y1)) / norm if norm > 1e-9 else math.hypot(x - x1, y - y1)
            if dist > best:
                best, idx = dist, i
        if best > tol and idx > 0:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]


def chain(ways: list[list[tuple[float, float]]]) -> list[list[tuple[float, float]]]:
    """Une tramos que comparten extremo (sin invertirlos: la costa y los ríos de OSM ya van en orden)."""
    ways = [list(w) for w in ways if len(w) > 1]
    merged = True
    while merged:
        merged = False
        for i, a in enumerate(ways):
            for j, b in enumerate(ways):
                if i != j and a[-1] == b[0]:
                    ways[i] = a + b[1:]
                    del ways[j]
                    merged = True
                    break
            if merged:
                break
    return ways


def inside(ring, frame: Frame, margin: float = 0.1) -> bool:
    return all(frame.south - margin < lat < frame.north + margin and frame.west - margin < lon < frame.east + margin for lat, lon in ring)


def bajo_from_osm(ways: list[dict], relations: list[dict], nodes: list[dict]) -> dict:
    """Lagunas, estuario y pueblos del mapa del Bajo Piura, simplificados en su proyección (unos 20 m).

    Se omiten las aguas que no caben en el marco: OSM tiene, además de la laguna La Niña, un polígono
    intermitente con el mismo nombre que llega hasta Lambayeque.
    """

    def slim(line):
        return [unproject(x, y, BAJO) for x, y in simplify([BAJO.project(*p) for p in line], 0.15)]

    geo = lambda pts: [(p["lat"], p["lon"]) for p in pts]
    water = []
    for w in ways:
        tags = w.get("tags", {})
        ring = geo(w["geometry"])
        if tags.get("natural") == "water" and tags.get("name") in BAJO_WATER and inside(ring, BAJO):
            water.append({"name": tags["name"], "intermittent": tags.get("intermittent") == "yes", "rings": [slim(ring)]})
    for r in relations:
        tags = r.get("tags", {})
        if tags.get("natural") != "water" or tags.get("name") not in BAJO_WATER:
            continue
        outer = chain([geo(m["geometry"]) for m in r["members"] if m.get("geometry") and m.get("role") == "outer"])
        inner = chain([geo(m["geometry"]) for m in r["members"] if m.get("geometry") and m.get("role") == "inner"])
        if outer and all(inside(o, BAJO) for o in outer):
            water.append({"name": tags["name"], "intermittent": tags.get("intermittent") == "yes", "rings": [slim(o) for o in outer + inner]})

    wanted = {name for name, *_ in BAJO_LABELS}
    places = {}
    for n in nodes:
        tags = n.get("tags", {})
        if tags.get("name") in wanted and tags.get("place") in BAJO_PLACE_TYPES and inside([(n["lat"], n["lon"])], BAJO, 0):
            places[tags["name"]] = [round(n["lat"], 4), round(n["lon"], 4)]
    return {"water": sorted(water, key=lambda w: w["name"]), "places": dict(sorted(places.items()))}


def from_osm() -> dict:
    elements = []
    for name in ("osm.json", "osm2.json"):
        elements += json.loads((HERE / name).read_text(encoding="utf-8"))["elements"]
    extra = json.loads((HERE / "osm3.json").read_text(encoding="utf-8"))["elements"]
    seen, ways = set(), []
    for e in elements:
        if e["type"] == "way" and e["id"] not in seen:
            seen.add(e["id"])
            ways.append(e)
    geo = lambda e: [(p["lat"], p["lon"]) for p in e["geometry"]]
    named = lambda names, kinds=("river",): [geo(w) for w in ways if w.get("tags", {}).get("waterway") in kinds and w["tags"].get("name") in names]

    out: dict = {"rivers": {}, "tributaries": [], "towns": {}}
    for rid, names in MAIN.items():
        lines = chain(named(names))
        # El Chira pasa por dentro del reservorio Poechos con tramos sin nombre: se toman los que tocan a los nombrados.
        if rid == "chira":
            ends = {w[0] for w in lines} | {w[-1] for w in lines}
            extra_ways = [geo(w) for w in ways if w.get("tags", {}).get("waterway") == "river" and not w["tags"].get("name")
                          and (geo(w)[0] in ends or geo(w)[-1] in ends)]
            lines = chain(lines + extra_ways)
        out["rivers"][rid] = lines
    out["tributaries"] = chain(named(TRIBUTARIES))
    out["canal"] = chain(named([CANAL], ("canal", "river")))
    out["coast"] = chain([geo(w) for w in ways if w.get("tags", {}).get("natural") == "coastline"])
    out["lakes"] = [geo(w) for w in ways if w.get("tags", {}).get("natural") == "water" and w["tags"].get("name") in LAKES]
    out["reservoirs"] = []
    border = []
    for e in elements:
        if e["type"] != "relation":
            continue
        tags = e.get("tags", {})
        rings = chain([[(p["lat"], p["lon"]) for p in m["geometry"]] for m in e["members"] if m.get("geometry") and m.get("role") in ("outer", "")])
        if tags.get("name") in RESERVOIRS:
            out["reservoirs"] += [r for r in rings if len(r) > 30]
        elif tags.get("admin_level") == "2":
            for m in e["members"]:
                pts = [(p["lat"], p["lon"]) for p in m.get("geometry", [])]
                in_box = [p for p in pts if BASIN.south < p[0] < BASIN.north + 0.3 and -80.75 < p[1] < BASIN.east + 0.3]
                if len(in_box) > 1:
                    border.append(in_box)
    out["border"] = chain(border)
    for e in elements:
        if e["type"] == "node" and e.get("tags", {}).get("place"):
            name = e["tags"]["name"]
            box = TOWN_BOX.get(name)
            if box and not (box[0] < e["lat"] < box[1]):
                continue
            if name == "Santo Domingo" and e["lon"] < -80.5:
                continue
            out["towns"][name] = (e["lat"], e["lon"])

    # Se guarda ya simplificado (unos 100 m) para que el archivo versionado sea chico.
    def slim(line):
        pts = simplify([project(*p) for p in line], 0.05)
        return [unproject(x, y, BASIN) for x, y in pts]

    for key in ("tributaries", "canal", "coast", "lakes", "reservoirs", "border"):
        out[key] = [slim(line) for line in out[key]]
    out["rivers"] = {rid: [slim(line) for line in lines] for rid, lines in out["rivers"].items()}
    out["towns"] = {k: [round(v[0], 4), round(v[1], 4)] for k, v in out["towns"].items()}

    bajo_ways = [w for w in ways if w.get("tags", {}).get("natural") == "water"]
    relations = [e for e in elements + extra if e["type"] == "relation"]
    nodes = [e for e in elements + extra if e["type"] == "node"]
    out["bajo"] = bajo_from_osm(bajo_ways, relations, nodes)
    return out


def path(line, tol=0.45, close=False, frame: Frame = BASIN) -> str:
    pts = simplify([frame.project(*p) for p in line], tol)
    d = "M" + " ".join(f"{x:.1f} {y:.1f}" for x, y in pts)
    return d + ("Z" if close else "")


def clip(line, frame: Frame = BASIN, margin: float = 0.15):
    """Deja solo los puntos dentro del marco, con un margen; parte la línea donde sale."""
    parts, cur = [], []
    for lat, lon in line:
        if frame.south - margin < lat < frame.north + margin and frame.west - margin < lon < frame.east + margin:
            cur.append((lat, lon))
        elif cur:
            parts.append(cur)
            cur = []
    if cur:
        parts.append(cur)
    return [p for p in parts if len(p) > 1]


def land(coast, frame: Frame = BASIN, top: float = -40) -> str:
    """Polígono de tierra: la costa continental de norte a sur, cerrada por el borde este del marco. top: y del
    borde de arriba del polígono, sobre el lienzo."""
    lines = sorted((l for l in coast if l[0] != l[-1]), key=lambda l: -l[0][0])
    main = []
    for l in lines:
        main += l
    pts = simplify([frame.project(*p) for p in main], 0.3)
    x0, y0 = pts[0]
    x1, y1 = pts[-1]
    ring = [(x0, top), *pts, (x1, frame.height + 40), (frame.width + 40, frame.height + 40), (frame.width + 40, top)]
    return "M" + " ".join(f"{x:.1f} {y:.1f}" for x, y in ring) + "Z"


def split_at_city(line):
    """Parte el río Piura en Puente Eguiguren: aguas abajo no hay estaciones."""
    idx = min(range(len(line)), key=lambda i: (line[i][0] - CITY[0]) ** 2 + (line[i][1] - CITY[1]) ** 2)
    return line[: idx + 1], line[idx:]


def label(x, y, text, cls, anchor="start"):
    return f'<text class="{cls}" x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}">{text}</text>'


def land_far(coast, frame: Frame = BASIN) -> list[tuple[float, float]]:
    """Tierra de la portada: la costa de norte a sur, cerrada muy lejos al este, para que el dibujo
    cubra cualquier encuadre de la pantalla y cualquier desplazamiento dentro del marco."""
    lines = sorted((l for l in coast if l[0] != l[-1]), key=lambda l: -l[0][0])
    main = []
    for l in lines:
        main += l
    pts = simplify([frame.project(*p) for p in main], 0.12)
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    return [(x0 - 40, -700), *pts, (x1 - 60, frame.height + 700), (frame.width + 900, frame.height + 700), (frame.width + 900, -700)]


def base_layers(g: dict) -> dict[str, list[list[tuple[float, float]]]]:
    """Capas del mapa de la portada, en coordenadas del marco BASIN, ya simplificadas (unos 60 m)."""
    piura = max(g["rivers"]["piura"], key=len)
    upper, lower = split_at_city(piura)
    clipped = lambda key: [seg for line in g[key] for seg in clip(line)]
    tol = 0.12
    proj = lambda lines, t=tol: [simplify([BASIN.project(*p) for p in l], t) for l in lines]
    return {
        "land": [land_far(g["coast"])],
        "lake": proj(g["lakes"] + g["reservoirs"], 0.25),
        "border": proj(clipped("border"), 0.3),
        "trib": proj(clipped("tributaries")),
        "canal": proj(g["canal"]),
        "river": proj([seg for line in g["rivers"]["chira"] for seg in clip(line)] + [upper]),
        # El río Piura de la ciudad al mar: sin estación de medición.
        "gap": proj([lower]),
    }


def d_attr(line, close=False) -> str:
    return "M" + " ".join(f"{x:.1f} {y:.1f}" for x, y in line) + ("Z" if close else "")


def stations_on_map() -> list[list]:
    """Código y coordenadas de las estaciones dentro del marco, para los puntos de la pantalla de carga."""
    cfg = yaml.safe_load(STATIONS.read_text(encoding="utf-8"))
    return [[s["code"], s["lat"], s["lon"]] for s in cfg["stations"] if inside([(s["lat"], s["lon"])], BASIN, 0)]


def build_base(g: dict) -> str:
    """Mapa liviano de la portada (D51): SVG con clases de CSS y un JSON con rótulos y encuadre."""
    layers = base_layers(g)
    nw, se = BASIN.project(*VIEW_NW), BASIN.project(*VIEW_SE)
    view = [round(nw[0], 1), round(nw[1], 1), round(se[0] - nw[0], 1), round(se[1] - nw[1], 1)]
    u = 1 / DESK_SCALE  # unidades del dibujo por píxel de pantalla, en el encuadre de escritorio
    group = lambda cls, key, close=False: f'<g class="{cls}">' + "".join(f'<path d="{d_attr(l, close)}"/>' for l in layers[key]) + "</g>"
    gap = d_attr(layers["gap"][0])
    svg = [
        f'<svg class="basin-map basemap" id="basemap" viewBox="{" ".join(map(str, view))}" preserveAspectRatio="xMidYMid meet" '
        f'aria-hidden="true" focusable="false" data-lon0="{BASIN.west}" data-lat0="{BASIN.north}" data-kx="{BASIN.kx:.4f}" data-ky="{BASIN.ky:.4f}">',
        f'<defs><pattern id="mb-hatch" width="{7 * u:.2f}" height="{7 * u:.2f}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
        f'<line x1="0" y1="0" x2="0" y2="{7 * u:.2f}" stroke-width="{1.6 * u:.2f}"/></pattern></defs>',
        '<rect class="mb-sea" x="-900" y="-900" width="2400" height="2400"/>',
        f'<path class="mb-land" d="{d_attr(layers["land"][0], True)}"/>',
        group("mb-lake", "lake", True),
        group("mb-border", "border"),
        group("mb-trib", "trib"),
        group("mb-canal", "canal"),
        f'<path class="mb-band" d="{gap}" stroke-width="{26 * u:.1f}"/>',
        group("mb-river", "river"),
        f'<path class="mb-gap" d="{gap}"/>',
        "</svg>",
    ]
    towns = [
        [*g["towns"][name], text, "lb-town", dx, dy, anchor]
        for name, text, dx, dy, anchor in TOWNS
        if name in g["towns"]
    ]
    data = {
        "view": view,
        "bounds": [0, 0, BASIN.width, BASIN.height],
        "labels": towns + [list(a) for a in AREAS],
        "stations": stations_on_map(),
    }
    script = f'<script type="application/json" id="mapa-datos">{json.dumps(data, ensure_ascii=False, separators=(",", ":"))}</script>'
    return "\n".join(svg) + "\n" + script + "\n"


def build_geojson(g: dict) -> str:
    """La geometría de la portada en GeoJSON (longitud, latitud), para MapLibre. Cada objeto lleva su capa en «k»."""
    layers = base_layers(g)
    to_ll = lambda line: [[round(BASIN.west + x / BASIN.kx, 4), round(BASIN.north - y / BASIN.ky, 4)] for x, y in line]
    features = []
    for key, lines in layers.items():
        for line in lines:
            coords = to_ll(line)
            if key in ("land", "lake"):
                if coords[0] != coords[-1]:
                    coords.append(coords[0])
                geom = {"type": "Polygon", "coordinates": [coords]}
            else:
                geom = {"type": "LineString", "coordinates": coords}
            features.append({"type": "Feature", "properties": {"k": key}, "geometry": geom})
    collection = {
        "type": "FeatureCollection",
        "attribution": "© colaboradores de OpenStreetMap (ODbL)",
        "bounds": [BASIN.west, BASIN.south, BASIN.east, BASIN.north],
        "view": [VIEW_NW[1], VIEW_SE[0], VIEW_SE[1], VIEW_NW[0]],
        "features": features,
    }
    return json.dumps(collection, ensure_ascii=False, separators=(",", ":"))


def build_bajo(g: dict) -> str:
    """Esquema del Bajo Piura: el río de la ciudad al mar, lagunas, estuario y pueblos.

    El río va en tres capas: un corredor gris, el agua con una animación de flujo (CSS) y, encima, el tramo de la
    ciudad hasta Puente Eguiguren, sólido. El color de ese tramo y del punto de la estación lo pone el navegador
    con el estado de la estación (site/js/app.js); sin datos quedan en gris. Los pueblos van cada uno en un <g>
    con data-name: el navegador los vuelve botones que abren su ficha (pipeline/config/bajo_pueblos.yml). La
    etiqueta «124 km sin estación» y las tarjetas de aguas arriba son HTML sobre el dibujo (site/bajo-piura.html).
    """
    f = BAJO
    piura = max(g["rivers"]["piura"], key=len)
    river = clip(piura, f, 0.05)
    b = g["bajo"]
    at = lambda lat, lon: f.project(lat, lon)

    def water(w):
        d = "".join(path(r, 0.3, True, f) for r in w["rings"])
        cls = "m-lake-temp" if w["intermittent"] else "m-lake-bajo"
        return f'<path class="{cls}" d="{d}" fill-rule="evenodd"/>'

    towns = []
    for osm_name, text, dx, dy, anchor, cls in BAJO_LABELS:
        if osm_name not in b["places"]:
            continue
        x, y = at(*b["places"][osm_name])
        r = 2.4 if cls == "m-name" else 1.8
        towns.append(f'<g class="m-town-g" data-name="{text}"><circle class="m-town" cx="{x:.1f}" cy="{y:.1f}" r="{r}"/>'
                     + label(x + dx, y + dy, text, cls, anchor) + "</g>")

    cx, cy = at(*CITY)
    # Tramo de la ciudad: del borde de arriba del dibujo a Puente Eguiguren. Aguas abajo, 124 km sin estación.
    reach = next((split_at_city(l)[0] for l in river if min((p[0] - CITY[0]) ** 2 + (p[1] - CITY[1]) ** 2 for p in l) < 1e-4), [])
    lines = "".join(path(l, 0.4, False, f) for l in river)
    # Conector de las tarjetas de aguas arriba a la entrada del río (en la computadora; CSS lo oculta en el celular).
    ex, ey = f.project(*river[0][0]) if river else (cx, cy)
    x0, x1 = BAJO_CROP
    ex, ey = min(ex, x1), max(ey, -BAJO_TOP + 4)
    (lx, ly) = CARDS_EDGE
    link = f'<path class="m-link" d="M{lx} {ly} C {lx + 43} {ly}, {ex - 30:.1f} {ey:.1f}, {ex - 3:.1f} {ey:.1f}"/><circle class="m-link-dot" cx="{ex:.1f}" cy="{ey:.1f}" r="3"/>'
    # Escala de 10 km en la esquina de abajo a la derecha, a 16 px del borde también en la pantalla más chica.
    km10 = 10 / (111.32 * math.cos(math.radians((f.north + f.south) / 2))) * f.kx
    sx, sy = x1 - 18 - km10, f.height - 16
    title = "Mapa del Bajo Piura: el río Piura desde la ciudad hasta el mar."
    desc = (
        "El río Piura sale de la ciudad de Piura, donde está la estación Puente Eguiguren, y baja hacia el sur entre "
        "Catacaos, Cura Mori, La Arena y El Tallán. Pasa junto a las lagunas Ramón y Ñapique, llega a la laguna La Niña "
        "y sale al mar por el estuario de Virrilá, al sur de Sechura. De la ciudad al mar son 124 km de río sin estación "
        "de medición; el tramo entre La Niña y Virrilá no está trazado en OpenStreetMap. "
        "Al oeste del río están La Unión, Vice, Bellavista de la Unión, Rinconada Llicuar, Bernal, Cristo Nos Valga y Sechura."
    )
    height = f.height + BAJO_TOP
    parts = [
        f'<svg class="basin-map bajo-map" viewBox="{x0} {-BAJO_TOP} {x1 - x0} {height:.0f}" role="img" aria-labelledby="bajo-map-title bajo-map-desc" '
        f'data-lon0="{f.west}" data-lat0="{f.north}" data-kx="{f.kx:.4f}" data-ky="{f.ky:.4f}">',
        f'<title id="bajo-map-title">{title}</title>',
        f'<desc id="bajo-map-desc">{desc}</desc>',
        # El mar cubre el marco entero: en el celular se ve desde x = 0.
        f'<rect class="m-sea" x="0" y="{-BAJO_TOP}" width="{f.width:.0f}" height="{height:.0f}"/>',
        f'<path class="m-land" d="{land(g["coast"], f, -BAJO_TOP - 10)}"/>',
        "<g>" + "".join(water(w) for w in b["water"]) + "</g>",
        f'<path class="m-corr" d="{lines}"/>',
        f'<path class="m-flow" d="{lines}"/>',
        f'<path class="m-reach" id="bajo-reach" d="{path(reach, 0.4, False, f)}"/>' if reach else "",
        link,
        '<g class="m-towns">' + "".join(towns) + "</g>",
        # Rótulos que no son botones: los lectores de pantalla leen la descripción de arriba.
        '<g aria-hidden="true">',
        label(*at(-5.505, -80.605), "Laguna Ramón", "m-water"),
        label(*at(-5.568, -80.676), "Laguna Ñapique", "m-water", "end"),
        label(*at(-5.700, -80.580), "Laguna", "m-water"),
        label(*at(-5.715, -80.580), "La Niña", "m-water"),
        label(*at(-5.842, -80.795), "Estuario de Virrilá", "m-water", "middle"),
        # La bahía, al medio de la franja de mar que queda con el recorte (de x = 24 a la costa, x = 102).
        label(*at(-5.66, -80.892), "Bahía de", "m-water", "middle"),
        label(*at(-5.675, -80.892), "Sechura", "m-water", "middle"),
        label(*at(-5.60, -80.672), "Río Piura", "m-rivername", "end"),
        label(cx + 12, cy + 4, "Piura", "m-name m-city-name"),
        label(cx + 12, cy + 18, "Puente Eguiguren", "m-note"),
        f'<path class="m-scale" d="M{sx:.1f} {sy - 4:.1f}V{sy:.1f}H{sx + km10:.1f}V{sy - 4:.1f}"/>',
        label(sx + km10 / 2, sy - 6, "10 km", "m-note", "middle"),
        "</g>",
        f'<g id="bajo-station"><circle class="m-st-halo" cx="{cx:.1f}" cy="{cy:.1f}" r="11"/>'
        f'<circle class="m-st" cx="{cx:.1f}" cy="{cy:.1f}" r="6"/></g>',
        "</svg>",
    ]
    return "\n".join(p for p in parts if p) + "\n"


def main() -> int:
    if "--osm" in sys.argv:
        GEOM.write_text(json.dumps(from_osm(), ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    g = json.loads(GEOM.read_text(encoding="utf-8"))
    OUT_BASE.parent.mkdir(exist_ok=True)
    OUT_GEO.parent.mkdir(exist_ok=True)
    OUT_BASE.write_text(build_base(g), encoding="utf-8", newline="\n")
    OUT_GEO.write_text(build_geojson(g), encoding="utf-8", newline="\n")
    OUT_BAJO.write_text(build_bajo(g), encoding="utf-8", newline="\n")
    for out in (OUT_BASE, OUT_GEO, OUT_BAJO):
        print(out, f"{out.stat().st_size / 1024:.1f} KB")
    print(f"geometria.json {GEOM.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
