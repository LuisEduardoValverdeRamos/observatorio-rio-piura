"""Aviso de activación de quebradas de SENAMHI (D59): de las zonas del WFS a RavineWarnings.

SENAMHI publica cada zona como un polígono (la mitad mide menos de 2 km; las más grandes, más de 20) con su nivel,
provincia, distrito y textos; no da el nombre de la quebrada. Aquí cada zona queda como el centro de su polígono, con
los nombres como los escribe el resto del sitio (tildes de rain_zones.yml y quebradas.yml) y la marca de la ciudad y
el Bajo Piura. Las zonas grandes llevan además su contorno simplificado (D60), para dibujar su extensión real.
"""

from __future__ import annotations

import math
import re
import unicodedata
from collections.abc import Iterator
from datetime import datetime

import yaml

from pipeline.models import RavineLevelText, RavineWarnings, RavineZone
from pipeline.settings import CONFIG_DIR

# Palabras que van en minúscula dentro de un nombre: «El Carmen de la Frontera», «San Miguel de El Faique».
SMALL_WORDS = {"de", "del", "la", "las", "los", "y"}
LEVEL = re.compile(r"\d")
# Contorno (D60): solo para las zonas cuyo rectángulo envolvente mide más de OUTLINE_MIN_KM de lado. Una zona más chica
# ocupa unos 3 px en el mapa del departamento: basta su figura. El 13-dic-2026 fueron 110 de 249 zonas.
OUTLINE_MIN_KM = 3.0
# Tolerancia de la simplificación (Douglas-Peucker), en grados: 0,003° son unos 330 m, menos de 1,5 px en el mapa de
# quebradas.html (unos 400 a 470 px por grado). Con las 110 zonas grandes del 13-dic, unos 7 KB comprimidos.
OUTLINE_TOLERANCE = 0.003
KM_PER_DEG_LAT = 110.57
KM_PER_DEG_LON = 111.32


def plain(text: str | None) -> str:
    """Mayúsculas sin tildes ni espacios repetidos: «Veintiséis  de Octubre» → «VEINTISEIS DE OCTUBRE»."""
    decomposed = unicodedata.normalize("NFD", " ".join(str(text or "").split()).upper())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def load_names() -> tuple[dict[str, str], set[str]]:
    """Nombres con tildes ({clave sin tildes: nombre}, de rain_zones.yml y quebradas.yml) y los distritos de la
    ciudad y el Bajo Piura (zona ciudad-bajo-piura de rain_zones.yml), sin tildes."""
    rain = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    own = yaml.safe_load((CONFIG_DIR / "quebradas.yml").read_text(encoding="utf-8")) or {}
    names = {plain(k): v for k, v in {**(rain.get("names") or {}), **(own.get("names") or {})}.items()}
    zone = next((z for z in rain.get("zones") or [] if z.get("id") == "ciudad-bajo-piura"), {})
    return names, {plain(d) for d in zone.get("districts") or []}


def place_name(text: str | None, names: dict[str, str]) -> str:
    """«LA BREA» → «La Brea»; con la forma de names si la tiene («TAMBO GRANDE» → «Tambogrande»)."""
    key = plain(text)
    if key in names:
        return names[key]
    words = " ".join(str(text or "").split()).lower().split(" ")
    return " ".join(w if i and w in SMALL_WORDS else w[:1].upper() + w[1:] for i, w in enumerate(words))


def _points(coords: object) -> Iterator[list]:
    """Pares [lon, lat] de un Polygon o MultiPolygon de GeoJSON, a cualquier profundidad."""
    if isinstance(coords, list) and coords and isinstance(coords[0], (int, float)):
        yield coords
        return
    for c in coords if isinstance(coords, list) else []:
        yield from _points(c)


def _rings(geometry: dict | None) -> list[list[list[float]]]:
    """Anillos exteriores de un Polygon o MultiPolygon de GeoJSON (sin los huecos)."""
    g = geometry or {}
    coords = g.get("coordinates") or []
    polygons = coords if g.get("type") == "MultiPolygon" else [coords] if g.get("type") == "Polygon" else []
    return [p[0] for p in polygons if isinstance(p, list) and p and isinstance(p[0], list) and len(p[0]) >= 4]


def _ring_area(ring: list[list[float]]) -> float:
    """Área del anillo en grados², solo para comparar partes de una misma zona."""
    return abs(sum(ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1] for i in range(len(ring)))) / 2


def _span_km(ring: list[list[float]]) -> float:
    """Lado mayor del rectángulo envolvente del anillo, en km."""
    lons, lats = [float(p[0]) for p in ring], [float(p[1]) for p in ring]
    lat0 = (min(lats) + max(lats)) / 2
    return max((max(lons) - min(lons)) * KM_PER_DEG_LON * math.cos(math.radians(lat0)), (max(lats) - min(lats)) * KM_PER_DEG_LAT)


def simplify(points: list[tuple[float, float]], tolerance: float) -> list[tuple[float, float]]:
    """Douglas-Peucker sin librerías: quita los puntos que se apartan menos de tolerance (en grados) de la recta entre
    los que quedan. En un anillo cerrado (primero = último), el primer corte es el punto más lejano del primero."""
    if len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = points[a], points[b]
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        far, at = 0.0, None
        for i in range(a + 1, b):
            x, y = points[i]
            d = abs(dy * (x - x1) - dx * (y - y1)) / length if length else math.hypot(x - x1, y - y1)
            if d > far:
                far, at = d, i
        if at is not None and far > tolerance:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(points, keep) if k]


def outline(geometry: dict | None) -> list[list[float]] | None:
    """Contorno de una zona grande: el anillo exterior de su parte mayor, redondeado a 3 decimales, simplificado y sin
    repetir el primer punto al final. En un MultiPolygon se dibuja solo la parte mayor (el 13-dic ninguna zona de Piura
    tenía más de una parte). None si la zona es chica o si el contorno simplificado queda en menos de 3 puntos."""
    rings = _rings(geometry)
    if not rings:
        return None
    ring = max(rings, key=_ring_area)
    if _span_km(ring) <= OUTLINE_MIN_KM:
        return None
    points = []
    for p in ring:
        q = (round(float(p[0]), 3), round(float(p[1]), 3))
        if not points or q != points[-1]:
            points.append(q)
    if points[0] != points[-1]:
        points.append(points[0])
    kept = simplify(points, OUTLINE_TOLERANCE)[:-1]
    return [[lon, lat] for lon, lat in kept] if len(kept) >= 3 else None


def parse(features: list[dict], fetched_at: datetime, source: str) -> tuple[RavineWarnings, int]:
    """El aviso del día más reciente que trae la capa y cuántas zonas de otros días se dejaron de lado. Una zona
    sin nivel o sin geometría se descarta."""
    names, near = load_names()
    rows = []
    for f in features:
        p = f.get("properties") or {}
        level = LEVEL.search(str(p.get("nivel") or ""))
        pts = [pt for pt in _points((f.get("geometry") or {}).get("coordinates")) if len(pt) >= 2]
        if not level or not pts:
            continue
        lons, lats = [float(pt[0]) for pt in pts], [float(pt[1]) for pt in pts]
        center = ((min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2)
        rows.append((str(p.get("fecha") or "")[:10] or None, int(level.group()), p, center, outline(f.get("geometry"))))
    date = max((r[0] for r in rows if r[0]), default=None)
    kept = [r for r in rows if r[0] == date]
    zones = [
        RavineZone(
            lat=round(lat, 3),
            lon=round(lon, 3),
            level=lvl,
            province=place_name(p.get("nombprov"), names),
            district=place_name(p.get("nombdist"), names),
            city_or_lower=plain(p.get("nombdist")) in near,
            outline=shape,
        )
        for _, lvl, p, (lon, lat), shape in kept
    ]
    texts: dict[int, RavineLevelText] = {}
    for _, lvl, p, _, _ in kept:
        texts.setdefault(lvl, RavineLevelText(
            level=lvl,
            description=" ".join(str(p.get("descripcion") or "").split()),
            recommendation=" ".join(str(p.get("recomendacion") or "").split()),
        ))
    warnings = RavineWarnings(
        date=date,
        zones=sorted(zones, key=lambda z: (-z.level, z.province, z.district, z.lat, z.lon)),
        texts=[texts[k] for k in sorted(texts)],
        source=source,
        fetched_at_utc=fetched_at,
    )
    return warnings, len(rows) - len(kept)
