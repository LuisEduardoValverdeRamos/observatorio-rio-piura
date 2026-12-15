"""Aviso de activación de quebradas de SENAMHI (D59): de las zonas del WFS a RavineWarnings.

SENAMHI publica cada zona como un polígono chico (de 1 a 2 km) con su nivel, provincia, distrito y textos; no da
el nombre de la quebrada. Aquí cada zona queda como el centro de su polígono, con los nombres como los escribe el
resto del sitio (tildes de rain_zones.yml y quebradas.yml) y la marca de la ciudad y el Bajo Piura.
"""

from __future__ import annotations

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
        rows.append((str(p.get("fecha") or "")[:10] or None, int(level.group()), p, center))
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
        )
        for _, lvl, p, (lon, lat) in kept
    ]
    texts: dict[int, RavineLevelText] = {}
    for _, lvl, p, _ in kept:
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
