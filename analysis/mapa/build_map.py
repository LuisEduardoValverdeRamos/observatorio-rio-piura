"""Arma el mapa base de la portada (site/_inc/mapa.svg) con geometría de OpenStreetMap.

Uso, desde la raíz del proyecto:
    python analysis/mapa/build_map.py            # usa analysis/mapa/geometria.json
    python analysis/mapa/build_map.py --osm      # rehace geometria.json desde osm.json y osm2.json

osm.json y osm2.json son las respuestas de Overpass a las consultas q.txt y q2.txt (no se versionan:
pesan 4 MB). geometria.json es su versión simplificada y sí se versiona.

El mapa es un dibujo estático: ríos, costa, lagunas, reservorios y ciudades. Las estaciones las pone
el navegador con los datos de la hora (site/js/app.js), con la misma proyección: los atributos
data-lon0, data-lat0, data-kx y data-ky del <svg> la describen.

Datos del mapa: © colaboradores de OpenStreetMap (ODbL).
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / "site" / "_inc" / "mapa.svg"
GEOM = HERE / "geometria.json"

WEST, EAST, NORTH, SOUTH = -81.24, -79.42, -4.14, -5.93
WIDTH = 400.0
KX = WIDTH / (EAST - WEST)
KY = KX / math.cos(math.radians((NORTH + SOUTH) / 2))
HEIGHT = round((NORTH - SOUTH) * KY, 1)
CITY = (-5.18792, -80.625)  # Puente Eguiguren: aguas abajo no hay estaciones

MAIN = {"piura": ["Río Piura"], "chira": ["Río Chira", "Chira", "Río Catamayo"]}
TRIBUTARIES = ["Río Huarmaca", "Río Bigote", "Río Corrales", "Río Yapatera", "Rio San Jorge", "Río Quiroz", "Chipillico", "Río Chipillico", "Río Macará"]
CANAL = "Canal de Derivación Daniel Escobar (Chira - Piura)"
LAKES = ["Laguna La Niña", "Laguna Ramón", "Laguna Ñapique"]
RESERVOIRS = ["Reservorio de Poechos", "Reservorio San Lorenzo"]

# Rótulos: (nombre en OSM, texto, dx, dy, ancla). Los del Bajo Piura y la sierra van como zonas.
TOWNS = [
    ("Piura", "Piura", 13, 4, "start"),
    ("Catacaos", "Catacaos", 7, 5, "start"),
    ("Sechura", "Sechura", -7, 4, "end"),
    ("Sullana", "Sullana", 2, 15, "middle"),
    ("Paita", "Paita", 0, 15, "middle"),
    ("Chulucanas", "Chulucanas", -3, 17, "end"),
    ("Tambogrande", "Tambogrande", 6, -8, "start"),
    ("Morropón", "Morropón", 7, 10, "start"),
    ("Canchaque", "Canchaque", -2, 15, "middle"),
    ("Huarmaca", "Huarmaca", -6, 4, "end"),
    ("Chalaco", "Chalaco", 7, 2, "start"),
    ("Ayabaca", "Ayabaca", 0, -8, "middle"),
    ("Amotape", "Amotape", 2, -9, "middle"),
]
TOWN_BOX = {"Chalaco": (-5.2, -4.9), "Salitral": (-5.4, -5.3)}  # hay dos pueblos con ese nombre: se toma el de la sierra


def project(lat: float, lon: float) -> tuple[float, float]:
    return (lon - WEST) * KX, (NORTH - lat) * KY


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


def from_osm() -> dict:
    elements = []
    for name in ("osm.json", "osm2.json"):
        elements += json.loads((HERE / name).read_text(encoding="utf-8"))["elements"]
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
            extra = [geo(w) for w in ways if w.get("tags", {}).get("waterway") == "river" and not w["tags"].get("name")
                     and (geo(w)[0] in ends or geo(w)[-1] in ends)]
            lines = chain(lines + extra)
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
                inside = [p for p in pts if SOUTH < p[0] < NORTH + 0.3 and -80.75 < p[1] < EAST + 0.3]
                if len(inside) > 1:
                    border.append(inside)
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
        return [[round(NORTH - y / KY, 4), round(WEST + x / KX, 4)] for x, y in pts]

    for key in ("tributaries", "canal", "coast", "lakes", "reservoirs", "border"):
        out[key] = [slim(line) for line in out[key]]
    out["rivers"] = {rid: [slim(line) for line in lines] for rid, lines in out["rivers"].items()}
    out["towns"] = {k: [round(v[0], 4), round(v[1], 4)] for k, v in out["towns"].items()}
    return out


def path(line, tol=0.45, close=False) -> str:
    pts = simplify([project(*p) for p in line], tol)
    d = "M" + " ".join(f"{x:.1f} {y:.1f}" for x, y in pts)
    return d + ("Z" if close else "")


def clip(line):
    """Deja solo los puntos dentro del marco, con un margen; parte la línea donde sale."""
    parts, cur = [], []
    for lat, lon in line:
        if SOUTH - 0.15 < lat < NORTH + 0.15 and WEST - 0.15 < lon < EAST + 0.15:
            cur.append((lat, lon))
        elif cur:
            parts.append(cur)
            cur = []
    if cur:
        parts.append(cur)
    return [p for p in parts if len(p) > 1]


def land(coast) -> str:
    """Polígono de tierra: la costa continental de norte a sur, cerrada por el borde este del marco."""
    lines = sorted((l for l in coast if l[0] != l[-1]), key=lambda l: -l[0][0])
    main = []
    for l in lines:
        main += l
    pts = simplify([project(*p) for p in main], 0.3)
    x0, y0 = pts[0]
    x1, y1 = pts[-1]
    ring = [(x0, -40), *pts, (x1, HEIGHT + 40), (WIDTH + 40, HEIGHT + 40), (WIDTH + 40, -40)]
    return "M" + " ".join(f"{x:.1f} {y:.1f}" for x, y in ring) + "Z"


def split_at_city(line):
    """Parte el río Piura en Puente Eguiguren: aguas abajo no hay estaciones."""
    idx = min(range(len(line)), key=lambda i: (line[i][0] - CITY[0]) ** 2 + (line[i][1] - CITY[1]) ** 2)
    return line[: idx + 1], line[idx:]


def build(g: dict) -> str:
    piura = max(g["rivers"]["piura"], key=len)
    upper, lower = split_at_city(piura)
    chira = [seg for line in g["rivers"]["chira"] for seg in clip(line)]
    tribs = [seg for line in g["tributaries"] for seg in clip(line)]
    border = [seg for line in g["border"] for seg in clip(line)]
    t = g["towns"]

    def label(x, y, text, cls, anchor="start"):
        return f'<text class="{cls}" x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}">{text}</text>'

    towns = []
    for name, text, dx, dy, anchor in TOWNS:
        if name not in t:
            continue
        x, y = project(*t[name])
        towns.append(f'<circle class="m-town" cx="{x:.1f}" cy="{y:.1f}" r="1.8"/>' + label(x + dx, y + dy, text, "m-name", anchor))

    px, py = project(-5.42, -80.62)
    sx, sy = project(-4.84, -79.62)
    ox, oy = project(-5.33, -81.19)
    ex, ey = project(-4.31, -79.62)
    nx, ny = project(-5.83, -80.42)
    qx, qy = project(-4.66, -80.60)
    bx, by = project(-5.33, -80.68)

    parts = [
        f'<svg class="basin-map" viewBox="0 0 {WIDTH:.0f} {HEIGHT:.0f}" role="group" aria-labelledby="map-title" '
        f'data-lon0="{WEST}" data-lat0="{NORTH}" data-kx="{KX:.4f}" data-ky="{KY:.4f}">',
        '<title id="map-title">Mapa de las cuencas de los ríos Piura y Chira, con las estaciones de medición. '
        "El río Piura baja de la sierra, pasa por Chulucanas, Tambogrande y la ciudad de Piura, y sigue por el Bajo Piura "
        "hasta la laguna La Niña. El río Chira pasa por el reservorio Poechos y Sullana y llega al mar cerca de Amotape.</title>",
        # El dibujo base es decorativo para el lector de pantalla: lo que se lee son las estaciones.
        '<g aria-hidden="true">',
        f'<rect class="m-sea" x="0" y="0" width="{WIDTH:.0f}" height="{HEIGHT:.0f}"/>',
        f'<path class="m-land" d="{land(g["coast"])}"/>',
        '<g class="m-lake">' + "".join(f'<path d="{path(l, 0.5, True)}"/>' for l in g["lakes"]) + "</g>",
        '<g class="m-border">' + "".join(f'<path d="{path(l, 0.8)}"/>' for l in border) + "</g>",
        '<g class="m-trib">' + "".join(f'<path d="{path(l, 0.5)}"/>' for l in tribs) + "</g>",
        '<g class="m-canal">' + "".join(f'<path d="{path(l, 0.5)}"/>' for l in g["canal"]) + "</g>",
        '<g class="m-reservoir">' + "".join(f'<path d="{path(l, 0.35, True)}"/>' for l in g["reservoirs"]) + "</g>",
        '<g class="m-river">' + "".join(f'<path d="{path(l)}"/>' for l in chira) + f'<path d="{path(upper)}"/></g>',
        f'<path class="m-gap" d="{path(lower)}"/>',
        f'<ellipse class="m-zone" cx="{bx:.1f}" cy="{by + 14:.1f}" rx="33" ry="45" transform="rotate(24 {bx:.1f} {by + 14:.1f})"/>',
        "<g>" + "".join(towns) + "</g>",
        label(px + 30, py + 2, "BAJO PIURA", "m-area"),
        label(px + 30, py + 14, "sin estaciones", "m-note"),
        label(sx, sy, "SIERRA", "m-area", "middle"),
        label(ox, oy, "Océano", "m-water"),
        label(ox, oy + 12, "Pacífico", "m-water"),
        label(ex, ey, "ECUADOR", "m-country", "middle"),
        label(nx, ny, "Laguna La Niña", "m-water", "middle"),
        label(qx, qy, "Poechos", "m-name", "end"),
        label(*project(-4.98, -80.95), "Río Chira", "m-rivername", "middle"),
        label(*project(-5.08, -80.40), "Río Piura", "m-rivername", "middle"),
        "</g>",
        '<g id="map-stations"></g>',
        "</svg>",
    ]
    return "\n".join(parts) + "\n"


def main() -> int:
    if "--osm" in sys.argv:
        GEOM.write_text(json.dumps(from_osm(), ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    g = json.loads(GEOM.read_text(encoding="utf-8"))
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(build(g), encoding="utf-8", newline="\n")
    print(OUT, f"{OUT.stat().st_size / 1024:.1f} KB; geometria.json {GEOM.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
