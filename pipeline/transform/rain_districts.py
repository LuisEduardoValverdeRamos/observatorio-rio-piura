"""Avisos de lluvias de SENAMHI por distrito de Piura y por lugar de «Mi zona» (D61).

SENAMHI publica cada aviso meteorológico como mapas, uno por día, en la capa g_aviso:view_aviso del GeoServer: en cada
mapa, un polígono (MultiPolygon) por nivel. Aquí se cruza un mapa con los 65 distritos de INEI
(config/distritos_piura.geojson) y con los lugares de config/places.json:

- en cada distrito, la fracción de su área bajo cada nivel, con una rejilla de puntos de muestreo (al menos
  MIN_SAMPLES por distrito: más fina en los chicos, como Bellavista, de 2,2 km²);
- el nivel del distrito: el más alto que cubre al menos MIN_SHARE de su área. Es un umbral del observatorio, no de
  SENAMHI: quita las astillas de borde que salen de cruzar los límites de INEI con polígonos de otra resolución;
- el nivel en el punto de cada lugar (punto en polígono, como la consulta por ubicación de SENAMHI).

Los puntos de cada distrito se guardan en la caché de cada mapa en orden, como tramos [nivel, cantidad]. Así, si
dos avisos distintos cubren el mismo día, el nivel de cada punto es el más alto de los dos y la fracción del día es
exacta, sin volver a bajar los polígonos.

Python puro (CLAUDE.md §11: sin dependencias nuevas). Para que un polígono de 8 000 vértices no cueste 8 000
comparaciones por punto, cada anillo reparte sus lados en franjas horizontales y un punto solo mira los de su franja.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from pipeline.models import (
    RainAreaWarning,
    RainDistrictLevel,
    RainMapArea,
    RainMapDistrict,
    RainWarningDay,
    WarningMap,
    WeatherWarning,
)
from pipeline.settings import CONFIG_DIR, LIMA
from pipeline.sources.senamhi_wfs import VIEWPARAMS
from pipeline.transform.ravines import plain

DISTRICTS_PATH = CONFIG_DIR / "distritos_piura.geojson"
PLACES_PATH = CONFIG_DIR / "places.json"
# Umbral del observatorio (decisión de Luis del 15-dic-2026): el nivel de un distrito es el más alto que cubre al
# menos esta fracción de su área.
MIN_SHARE = 0.01
MIN_SAMPLES = 400
# Entra en la huella de la grilla: si cambia el muestreo, la caché de cada mapa se recalcula.
METHOD = "rejilla-centros-1"
LEVELS = (4, 3, 2)
LEVEL = re.compile(r"\d")
UPDATE = re.compile(r"ACTUALIZACION DE(?:L| LOS) AVISOS?\b([^)]*)")

Point = tuple[float, float]
Box = tuple[float, float, float, float]


# ---------- Geometría ----------

class Ring:
    """Un anillo (lista de [lon, lat]) con sus lados repartidos en franjas horizontales: la prueba de punto en
    polígono (rayo hacia el este) solo mira los lados de la franja del punto."""

    __slots__ = ("box", "height", "bands")

    def __init__(self, points: Sequence[Sequence[float]]) -> None:
        pts = [(float(p[0]), float(p[1])) for p in points]
        if pts and pts[0] != pts[-1]:
            pts.append(pts[0])
        edges = [(a[0], a[1], b[0], b[1]) for a, b in zip(pts, pts[1:]) if a[1] != b[1]]
        if not edges:
            self.box, self.height, self.bands = (1.0, 1.0, 0.0, 0.0), 1.0, [[]]
            return
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        self.box = (min(xs), min(ys), max(xs), max(ys))
        count = max(1, min(len(edges) // 2, 4096))
        self.height = (self.box[3] - self.box[1]) / count or 1.0
        self.bands: list[list[tuple[float, float, float, float]]] = [[] for _ in range(count)]
        for edge in edges:
            low, high = sorted((edge[1], edge[3]))
            for i in range(self._band(low), self._band(high) + 1):
                self.bands[i].append(edge)

    def _band(self, y: float) -> int:
        return min(len(self.bands) - 1, max(0, int((y - self.box[1]) / self.height)))

    def contains(self, x: float, y: float) -> bool:
        x0, y0, x1, y1 = self.box
        if not (x0 <= x <= x1 and y0 <= y <= y1):
            return False
        inside = False
        for xa, ya, xb, yb in self.bands[self._band(y)]:
            if (ya > y) != (yb > y) and x < (xb - xa) * (y - ya) / (yb - ya) + xa:
                inside = not inside
        return inside


class Shape:
    """Polygon o MultiPolygon de GeoJSON: cada parte con su anillo exterior y sus huecos."""

    def __init__(self, geometry: dict | None) -> None:
        geometry = geometry or {}
        coords = geometry.get("coordinates") or []
        polygons = [coords] if geometry.get("type") == "Polygon" else coords if geometry.get("type") == "MultiPolygon" else []
        self.parts = [(Ring(p[0]), [Ring(h) for h in p[1:]]) for p in polygons if p and len(p[0]) >= 4]
        self.area = sum(_ring_area(p[0]) - sum(_ring_area(h) for h in p[1:]) for p in polygons if p and len(p[0]) >= 4)
        boxes = [outer.box for outer, _ in self.parts]
        self.box: Box | None = (
            (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
            if boxes else None
        )

    def contains(self, x: float, y: float) -> bool:
        return any(outer.contains(x, y) and not any(h.contains(x, y) for h in holes) for outer, holes in self.parts)

    def touches(self, box: Box) -> bool:
        b = self.box
        return b is not None and not (b[2] < box[0] or b[0] > box[2] or b[3] < box[1] or b[1] > box[3])


def _ring_area(points: Sequence[Sequence[float]]) -> float:
    """Área de un anillo en grados cuadrados (fórmula del cordón de zapato)."""
    s = sum(float(a[0]) * float(b[1]) - float(b[0]) * float(a[1]) for a, b in zip(points, points[1:]))
    return abs(s) / 2


def samples(shape: Shape, minimum: int = MIN_SAMPLES) -> list[Point]:
    """Centros de una rejilla de celdas cuadradas (en grados) que caen dentro del distrito: al menos minimum. Todas
    las celdas miden lo mismo (entre 4° y 6,4° S, un grado de longitud mide casi igual en todo un distrito), así que
    la fracción de puntos bajo un nivel es la fracción del área. La rejilla se achica hasta tener minimum puntos."""
    if shape.box is None:
        return []
    x0, y0, x1, y1 = shape.box
    step = math.sqrt(shape.area / (minimum * 1.2)) if shape.area > 0 else max(x1 - x0, y1 - y0) / 20
    while step > 0:
        nx, ny = int((x1 - x0) / step) + 1, int((y1 - y0) / step) + 1
        centers = ((x0 + (i + 0.5) * step, y0 + (j + 0.5) * step) for i in range(nx) for j in range(ny))
        inside = [p for p in centers if shape.contains(*p)]
        if len(inside) >= minimum:
            return inside
        step /= 1.25
    return []


# ---------- Distritos y lugares ----------

@dataclass(frozen=True)
class Grid:
    """Puntos de muestreo de cada distrito (por ubigeo, con el recuadro del distrito) y punto de cada lugar."""

    version: str
    districts: dict[str, tuple[Box, list[Point]]]
    places: dict[str, Point]


def _inputs(districts_path: Path, places_path: Path) -> tuple[list[dict], list[dict]]:
    districts = json.loads(districts_path.read_text(encoding="utf-8"))["features"]
    places = json.loads(places_path.read_text(encoding="utf-8"))["places"]
    return districts, places


def _version(districts: list[dict], places: list[dict]) -> str:
    """Huella de lo que entra al cálculo: geometría de cada distrito, punto de cada lugar, método y mínimo de puntos.
    Cambiar un texto de places.json o del encabezado del GeoJSON no la cambia."""
    content = [
        METHOD,
        MIN_SAMPLES,
        [(f["properties"]["ubigeo"], f["geometry"]) for f in districts],
        sorted((p["id"], p["lon"], p["lat"]) for p in places),
    ]
    return hashlib.sha256(json.dumps(content, separators=(",", ":")).encode("utf-8")).hexdigest()[:12]


def grid_version(districts_path: Path = DISTRICTS_PATH, places_path: Path = PLACES_PATH) -> str:
    return _version(*_inputs(districts_path, places_path))


def build_grid(districts_path: Path = DISTRICTS_PATH, places_path: Path = PLACES_PATH) -> Grid:
    """La grilla de todos los distritos: unos 29 000 puntos. Solo se arma cuando hay un mapa nuevo que calcular."""
    districts, places = _inputs(districts_path, places_path)
    cells = {}
    for f in districts:
        shape = Shape(f["geometry"])
        if shape.box is not None:
            cells[f["properties"]["ubigeo"]] = (shape.box, samples(shape))
    return Grid(
        version=_version(districts, places),
        districts=cells,
        places={p["id"]: (float(p["lon"]), float(p["lat"])) for p in places},
    )


# ---------- Un mapa ----------

def level_of(feature: dict) -> int | None:
    """«Nivel 4» → 4. None si no es un nivel de 2 a 4."""
    match = LEVEL.search(str((feature.get("properties") or {}).get("nivel") or ""))
    level = int(match.group()) if match else None
    return level if level in LEVELS else None


def encode(levels: Iterable[int]) -> list[tuple[int, int]]:
    """[3, 3, 4, 4, 4] → [(3, 2), (4, 3)]."""
    runs: list[list[int]] = []
    for level in levels:
        if runs and runs[-1][0] == level:
            runs[-1][1] += 1
        else:
            runs.append([level, 1])
    return [(lvl, n) for lvl, n in runs]


def decode(cells: Iterable[Sequence[int]]) -> list[int]:
    return [lvl for lvl, n in cells for _ in range(n)]


def district_level(counts: Counter, total: int) -> int:
    """El nivel más alto que cubre al menos MIN_SHARE del área; 0 si ninguno."""
    return next((lvl for lvl in LEVELS if total and counts.get(lvl, 0) / total >= MIN_SHARE), 0)


def summarize(levels: list[int]) -> RainMapDistrict:
    counts, total = Counter(levels), len(levels)
    return RainMapDistrict(
        level=district_level(counts, total),
        shares={str(lvl): round(counts[lvl] / total, 3) for lvl in LEVELS if counts.get(lvl)},
        cells=encode(levels),
    )


def cross(features: list[dict], grid: Grid) -> tuple[dict[str, RainMapDistrict], dict[str, int], dict[str, int]]:
    """Distritos con algún punto de nivel 2 o más, lugares con nivel 2 o más y polígonos por nivel. En cada punto
    cuenta el nivel más alto que lo cubre (en un mismo mapa los niveles no se montan, pero no se supone)."""
    shapes = sorted(
        ((lvl, Shape(f.get("geometry"))) for f in features if (lvl := level_of(f)) is not None),
        key=lambda item: -item[0],
    )
    shapes = [(lvl, s) for lvl, s in shapes if s.parts]
    polygons = Counter(str(lvl) for lvl, _ in shapes)
    districts = {}
    for ubigeo, (box, points) in grid.districts.items():
        near = [(lvl, s) for lvl, s in shapes if s.touches(box)]
        if not near:
            continue
        levels = [next((lvl for lvl, s in near if s.contains(x, y)), 0) for x, y in points]
        if any(levels):
            districts[ubigeo] = summarize(levels)
    places = {}
    for pid, (x, y) in grid.places.items():
        level = next((lvl for lvl, s in shapes if s.contains(x, y)), 0)
        if level:
            places[pid] = level
    return dict(sorted(districts.items())), dict(sorted(places.items())), dict(sorted(polygons.items()))


def lima_date(value: object) -> str | None:
    """«2026-12-16T05:00:00Z» (UTC) → «2026-12-16» (día en Lima). None si no es una fecha y hora."""
    try:
        t = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return (t.astimezone(LIMA) if t.tzinfo else t).strftime("%Y-%m-%d")


def map_area(
    features: list[dict],
    grid: Grid,
    viewparams: str,
    fetched_at: datetime,
    source: str,
    api_date: str | None = None,
    empty_before: int = 0,
) -> RainMapArea:
    """Lo que se guarda de un mapa: día (de fech_ini; sin polígonos, el de la API), emisión, polígonos por nivel,
    distritos y lugares. Ni la geometría ni respons. Una respuesta de otro aviso o de otro mapa es un error."""
    warning, number, year = (int(g) for g in VIEWPARAMS.fullmatch(viewparams).groups())
    props = [f.get("properties") or {} for f in features]
    for p in props:
        if (p.get("nro_aviso"), p.get("nro_mapa")) not in ((warning, number), (None, None)):
            raise ValueError(f"{viewparams}: llegó el aviso {p.get('nro_aviso')}, mapa {p.get('nro_mapa')}")
    districts, places, polygons = cross(features, grid)
    days = sorted(d for p in props if (d := lima_date(p.get("fech_ini"))))
    issued = sorted(str(p["fecha_emi"])[:10] for p in props if p.get("fecha_emi"))
    return RainMapArea(
        viewparams=viewparams,
        year=year,
        warning=warning,
        map=number,
        date=days[0] if days else api_date,
        issued=issued[0] if issued else None,
        grid=grid.version,
        empty_answers=0 if polygons else empty_before + 1,
        polygons=polygons,
        districts=districts,
        places=places,
        source=source,
        fetched_at_utc=fetched_at,
    )


def settled(area: RainMapArea | None, version: str) -> bool:
    """Un mapa calculado con la grilla de ahora que trajo polígonos, o que vino vacío dos veces seguidas (como
    «no hay avisos» en run.hold_warnings). Un mapa así no se vuelve a pedir."""
    return area is not None and area.grid == version and (bool(area.polygons) or area.empty_answers >= 2)


# ---------- Días ----------

def updated_numbers(title: str) -> set[int]:
    """Avisos que reemplaza una actualización: «… (ACTUALIZACIÓN DEL AVISO 515)» → {515}."""
    match = UPDATE.search(plain(title))
    return {int(n) for n in re.findall(r"\d+", match.group(1))} if match else set()


MapEntry = tuple[WeatherWarning, WarningMap, str | None]


def current_maps(entries: list[MapEntry], since: str) -> list[MapEntry]:
    """Los mapas que cuentan: del día since en adelante (o de día desconocido) y sin los que reemplaza una
    actualización. Si un aviso es «ACTUALIZACIÓN DEL AVISO N», el N se descarta en los días que cubre la
    actualización (decisión de Luis del 15-dic-2026): SENAMHI lo retira de su lista, aunque la API lo siga dando."""
    covered: dict[int, set[str]] = {}
    for w, _, day in entries:
        for n in updated_numbers(w.title):
            if day:
                covered.setdefault(n, set()).add(day)
    return [
        (w, m, day)
        for w, m, day in entries
        if (day is None or day >= since) and not (day and day in covered.get(w.number, set()))
    ]


def combine(areas: list[RainMapArea]) -> tuple[dict[str, RainDistrictLevel], dict[str, int]]:
    """Nivel de cada distrito y de cada lugar en un día con uno o más mapas: en cada punto, el nivel más alto."""
    districts = {}
    for ubigeo in sorted({u for a in areas for u in a.districts}):
        decoded = [decode(a.districts[ubigeo].cells) for a in areas if ubigeo in a.districts]
        if len({len(d) for d in decoded}) != 1:
            raise ValueError(f"Distrito {ubigeo}: mapas calculados con grillas distintas")
        merged = [max(values) for values in zip(*decoded)]
        counts = Counter(merged)
        level = district_level(counts, len(merged))
        if level:
            districts[ubigeo] = RainDistrictLevel(level=level, share=round(counts[level] / len(merged), 2))
    places = {pid: max(a.places.get(pid, 0) for a in areas) for pid in sorted({p for a in areas for p in a.places})}
    return districts, places


def build_days(
    entries: list[MapEntry], areas: dict[str, RainMapArea], previous: dict[str, RainWarningDay]
) -> list[RainWarningDay]:
    """Un día por fecha con algún mapa que cuenta. Si falta el mapa de un aviso (la consulta falló o vino vacía una
    sola vez), el aviso queda en pending y el día se calcula con los mapas que hay; si no hay ninguno y la corrida
    anterior tenía ese día, se conserva el de la corrida anterior, con pending."""
    by_day: dict[str, list[tuple[WeatherWarning, WarningMap]]] = {}
    for w, m, day in entries:
        if day:
            by_day.setdefault(day, []).append((w, m))
    days = []
    for day in sorted(by_day):
        items = sorted(by_day[day], key=lambda item: (item[0].number or 0, item[1].number))
        got = [areas[m.viewparams] for _, m in items if m.viewparams in areas]
        pending = sorted({w.number for w, m in items if m.viewparams not in areas and w.number is not None})
        if pending and not got and day in previous:
            days.append(previous[day].model_copy(update={"pending": pending}))
            continue
        # D80: el nivel más alto que cada aviso da a algún distrito de Piura ese día, con sus propios mapas: el nivel del
        # aviso es el del país (el 529 era 3 y en Piura marcaba 2). None si le falta algún mapa ese día.
        own: dict[int, list[RainMapArea]] = {}
        for w, m in items:
            if w.number is not None and m.viewparams in areas:
                own.setdefault(w.number, []).append(areas[m.viewparams])
        warnings = {
            w.number: RainAreaWarning(
                number=w.number,
                title=w.title,
                level=w.level_code,
                piura_level=None if w.number in pending
                else max((d.level for a in own.get(w.number, []) for d in a.districts.values()), default=0),
            )
            for w, _ in items
            if w.number is not None
        }
        districts, places = combine(got)
        days.append(RainWarningDay(date=day, warnings=list(warnings.values()), districts=districts, places=places, pending=pending))
    return days
