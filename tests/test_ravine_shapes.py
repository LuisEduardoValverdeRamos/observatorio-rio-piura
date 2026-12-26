"""Figura de cada zona del aviso de quebradas (shape): el anillo exterior de cada parte del polígono, simplificado a
SHAPE_TOLERANCE, que va al archivo del día (data/avisos/quebradas/) y no a latest.json. Con la copia de 9 zonas del
aviso del 13-dic-2026 (tests/fixtures/quebradas_2026-12-13.json) y polígonos hechos a mano."""

from __future__ import annotations

import json

import pytest

from pipeline import run
from pipeline.models import Latest, RavineWarnings
from pipeline.transform import ravines
from tests.test_quebradas import FIXTURES, NOW, SOURCE, features, latest_from, wfs


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def square(lon: float, lat: float, d: float) -> list[list[float]]:
    """Anillo cerrado de un cuadrado de lado 2d alrededor de (lon, lat), con un punto de más en cada lado."""
    return [[lon - d, lat - d], [lon, lat - d], [lon + d, lat - d], [lon + d, lat], [lon + d, lat + d], [lon, lat + d],
            [lon - d, lat + d], [lon - d, lat], [lon - d, lat - d]]


def test_every_real_zone_gets_a_shape():
    rw, _, _ = ravines.parse(features(), NOW, SOURCE)
    for z in rw.zones:
        assert z.shape, z.district
        for ring in z.shape:
            # Anillo abierto, como outline, de al menos 3 puntos distintos y con 4 decimales.
            assert len({tuple(p) for p in ring}) >= 3 and ring[0] != ring[-1]
            assert all(round(lon, 4) == lon and round(lat, 4) == lat for lon, lat in ring)
        # El centro de la zona cae dentro del recuadro de su figura.
        lons, lats = [p[0] for ring in z.shape for p in ring], [p[1] for ring in z.shape for p in ring]
        assert min(lons) <= z.lon <= max(lons) and min(lats) <= z.lat <= max(lats)
        # Más fina que el contorno de las zonas grandes (0,0005° contra 0,003°).
        if z.outline:
            assert len(z.shape[0]) > len(z.outline)
    # Suyo, la zona mayor: 539 puntos en la capa, unos 150 en la figura.
    suyo = next(z for z in rw.zones if z.district == "Suyo")
    assert 100 < len(suyo.shape[0]) < 200


def test_shape_of_every_part_without_holes():
    """Un MultiPolygon da un anillo por parte, en su orden; los huecos no cuentan. Los puntos a menos de 55 m de la
    recta salen."""
    big = square(-80.0, -5.0, 0.02)
    big[1] = [-80.0, -5.0 - 0.02 + 0.0003]  # se aparta 33 m del lado: sale
    hole = square(-80.0, -5.0, 0.005)
    other = square(-79.9, -5.1, 0.01)
    shape = ravines.shape({"type": "MultiPolygon", "coordinates": [[big, hole], [other]]})
    assert shape == [
        [[-80.02, -5.02], [-79.98, -5.02], [-79.98, -4.98], [-80.02, -4.98]],
        [[-79.91, -5.11], [-79.89, -5.11], [-79.89, -5.09], [-79.91, -5.09]],
    ]
    assert ravines.shape({"type": "Polygon", "coordinates": [big, hole]}) == shape[:1]
    assert ravines.shape(None) == [] and ravines.shape({"type": "Point", "coordinates": [-80.0, -5.0]}) == []


def test_a_tiny_zone_keeps_its_unsimplified_shape():
    """Una zona de 33 m o una franja de 30 m de ancho se simplificarían a 1 o 2 puntos: queda el anillo sin
    simplificar, redondeado. Una astilla de unos 2 m, que a 4 decimales no llega a 3 puntos, queda sin figura."""
    tiny = square(-80.12345678, -5.12345678, 0.00015)
    assert ravines.shape({"type": "Polygon", "coordinates": [tiny]}) == [
        [[-80.1236, -5.1236], [-80.1235, -5.1236], [-80.1233, -5.1236], [-80.1233, -5.1235], [-80.1233, -5.1233],
         [-80.1235, -5.1233], [-80.1236, -5.1233], [-80.1236, -5.1235]],
    ]
    strip = [[-80.0 + i * 0.002, -5.0] for i in range(10)] + [[-80.0 + i * 0.002, -5.0003] for i in range(9, -1, -1)]
    strip.append(strip[0])
    (ring,) = ravines.shape({"type": "Polygon", "coordinates": [strip]})
    assert len(ring) == 20 and ring[0] == [-80.0, -5.0]
    sliver = [[-80.0, -5.0], [-80.00002, -5.0], [-80.00002, -5.00002], [-80.0, -5.0]]
    assert ravines.shape({"type": "Polygon", "coordinates": [sliver]}) == []
    # En parse, la zona chica conserva su figura.
    feature = {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [tiny]},
               "properties": {"nivel": "Nivel 2", "fecha": "2026-12-13Z", "nombprov": "PIURA", "nombdist": "CASTILLA"}}
    rw, _, _ = ravines.parse([feature], NOW, SOURCE)
    assert rw.zones[0].shape == ravines.shape(feature["geometry"]) and rw.zones[0].outline is None


def test_the_archive_has_shapes_and_latest_json_does_not(tracker, tmp_path):
    rw, unconfirmed, confirmed, unread = run.fetch_ravine_warnings(wfs(*features()), NOW, tracker, {})
    path = tmp_path / "avisos" / "quebradas" / "2026-12-13.json"
    archive = json.loads(path.read_text(encoding="utf-8"))
    assert [z["shape"] for z in archive["zones"]] == [z.shape for z in rw.zones]
    # latest.json, como hasta ahora: sin «shape» (ni como null) y «outline» solo en las zonas grandes.
    dumped = rw.model_dump(mode="json")
    for z in dumped["zones"]:
        assert set(z) - {"outline"} == {"lat", "lon", "level", "province", "district", "city_or_lower"}
    assert [{k: v for k, v in z.items() if k != "shape"} for z in archive["zones"]] == dumped["zones"]
    latest = Latest.model_validate({**json.loads((FIXTURES / "latest_2026-12-13.json").read_text(encoding="utf-8")),
                                    "ravine_warnings": dumped})
    assert '"shape"' not in json.dumps(latest.model_dump(mode="json"))
    # La corrida siguiente relee latest.json: valida, sin figura.
    kept = run.kept_ravines(latest_from((rw, unconfirmed, confirmed), NOW))
    assert kept is not None and len(kept.zones) == 9 and all(z.shape is None for z in kept.zones)
    # El archivo se lee de vuelta con su figura.
    again = RavineWarnings.model_validate({**archive, "fetched_at_utc": NOW.isoformat()})
    assert [z.shape for z in again.zones] == [z.shape for z in rw.zones]


def test_archive_size(tracker, tmp_path):
    """Peso del archivo del día. La copia de 9 zonas pesa 9,5 KB, 5,6 KB de ellos en figuras. Con las 249 zonas del
    13-dic (la capa completa, 668 KB, fuera del repo) pesó 172 KB sin comprimir y 36 KB con gzip: 59 KB sin las
    figuras. El límite deja un 25 % de margen sobre lo medido con la copia."""
    run.fetch_ravine_warnings(wfs(*features()), NOW, tracker, {})
    size = (tmp_path / "avisos" / "quebradas" / "2026-12-13.json").stat().st_size
    assert size < 12_000, size
