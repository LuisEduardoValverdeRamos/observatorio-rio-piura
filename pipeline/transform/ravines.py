"""Aviso de activación de quebradas de SENAMHI (D59): de las zonas del WFS a RavineWarnings.

SENAMHI publica cada zona como un polígono (la mitad mide menos de 2 km; las más grandes, más de 20) con su nivel,
provincia, distrito y textos; no da el nombre de la quebrada. Aquí cada zona queda como el centro de su polígono, con
los nombres como los escribe el resto del sitio (tildes de rain_zones.yml y quebradas.yml) y la marca de la ciudad y
el Bajo Piura. Las zonas grandes llevan además su contorno simplificado (D60), para dibujar su extensión real. Todas
llevan su figura (shape), más fina, que solo va al archivo del día (data/avisos/quebradas/), no a latest.json.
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
# Figura de cada zona (shape), solo en el archivo del día: 0,0005° son unos 55 m, cerca de 1 px con el encuadre en que
# quebradas.html muestra las zonas activas (en el mapa de todo el departamento, menos de un cuarto de px). Más fina
# que la del contorno: con 0,003°, 132 de las 249 zonas del 13-dic quedarían en un triángulo o menos. Con esas 249
# zonas, el archivo del día pesa unos 170 KB (36 KB comprimido).
SHAPE_TOLERANCE = 0.0005
SHAPE_DIGITS = 4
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


def level_texts() -> dict[tuple[str, str], int]:
    """D89: {(descripción, recomendación): nivel} con los textos por nivel de quebradas.yml, con los espacios
    normalizados. El 25-dic-2026 SENAMHI quitó el campo «nivel» de view_av_activ_qdra; cada zona trae todavía la
    descripción y la recomendación de su nivel (la descripción de los niveles 2 y 3 es la misma: la recomendación los
    distingue)."""
    own = yaml.safe_load((CONFIG_DIR / "quebradas.yml").read_text(encoding="utf-8")) or {}
    return {(" ".join(str(lv.get("description") or "").split()), " ".join(str(lv.get("recommendation") or "").split())): int(lv["level"])
            for lv in own.get("levels") or []}


def zone_level(p: dict, texts: dict[tuple[str, str], int]) -> int | None:
    """Nivel de una zona: el de su campo «nivel» («Nivel 3») si lo trae; si no, el de su texto, comparando descripción y
    recomendación, con los espacios normalizados, con los de cada nivel (level_texts). None si no se reconoce."""
    level = LEVEL.search(str(p.get("nivel") or ""))
    if level:
        return int(level.group())
    return texts.get((" ".join(str(p.get("descripcion") or "").split()), " ".join(str(p.get("recomendacion") or "").split())))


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


def _rounded(ring: list[list[float]], digits: int) -> list[tuple[float, float]]:
    """El anillo redondeado a digits decimales, sin puntos repetidos seguidos y cerrado (primero = último), como lo
    pide simplify."""
    points = []
    for p in ring:
        q = (round(float(p[0]), digits), round(float(p[1]), digits))
        if not points or q != points[-1]:
            points.append(q)
    if points[0] != points[-1]:
        points.append(points[0])
    return points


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
    kept = simplify(_rounded(ring, 3), OUTLINE_TOLERANCE)[:-1]
    return [[lon, lat] for lon, lat in kept] if len(kept) >= 3 else None


def shape(geometry: dict | None) -> list[list[list[float]]]:
    """Figura de una zona, para el archivo del día: el anillo exterior de cada parte del polígono (sin los huecos),
    redondeado a SHAPE_DIGITS decimales, simplificado con SHAPE_TOLERANCE y, como outline, sin repetir el primer punto
    al final. Si la simplificación deja un anillo en menos de 3 puntos distintos (una zona de menos de unos 55 m de
    ancho; 29 de 249 el 13-dic), queda el anillo sin simplificar. Sale solo el anillo que ni así llega a 3: astillas de
    pocos metros (el 13-dic, 4 zonas de 6 a 105 m²), que quedan sin figura (lista vacía), solo con su centro."""
    rings = []
    for ring in _rings(geometry):
        points = _rounded(ring, SHAPE_DIGITS)
        kept = simplify(points, SHAPE_TOLERANCE)[:-1]
        if len(set(kept)) < 3:
            kept = points[:-1]
        if len(set(kept)) >= 3:
            rings.append([[lon, lat] for lon, lat in kept])
    return rings


def parse(features: list[dict], fetched_at: datetime, source: str) -> tuple[RavineWarnings, int, list[str]]:
    """El aviso del día más reciente que trae la capa, cuántas zonas de otros días se dejaron de lado y, en palabras, las
    zonas que no se pudieron leer: sin nivel reconocible (zone_level), sin geometría o sin fecha («708 zonas sin nivel
    reconocible»). D89: run.py no publica un aviso con zonas sin leer; antes, una zona sin nivel o sin geometría se
    descartaba en silencio (el 25-dic-2026 SENAMHI quitó «nivel» y el sitio dijo «sin aviso» con 708 zonas)."""
    names, near = load_names()
    texts = level_texts()
    rows = []
    unknown = shapeless = undated = 0
    for f in features:
        p = f.get("properties") or {}
        level = zone_level(p, texts)
        pts = [pt for pt in _points((f.get("geometry") or {}).get("coordinates")) if len(pt) >= 2]
        if not pts:
            shapeless += 1
            continue
        if level is None:
            unknown += 1
            continue
        if not str(p.get("fecha") or "")[:10]:
            undated += 1
            continue
        lons, lats = [float(pt[0]) for pt in pts], [float(pt[1]) for pt in pts]
        center = ((min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2)
        geometry = f.get("geometry")
        rows.append((str(p.get("fecha") or "")[:10] or None, level, p, center, outline(geometry), shape(geometry)))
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
            outline=contour,
            shape=figure,
        )
        for _, lvl, p, (lon, lat), contour, figure in kept
    ]
    texts: dict[int, RavineLevelText] = {}
    for _, lvl, p, *_ in kept:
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
    zone = lambda n: f"{n} {'zona' if n == 1 else 'zonas'}"  # noqa: E731
    problems = [f"{zone(n)} {what}" for n, what in ((unknown, "sin nivel reconocible"), (shapeless, "sin geometría"), (undated, "sin fecha")) if n]
    return warnings, len(rows) - len(kept), problems
