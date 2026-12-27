"""D106: la imagen horizontal de la vista previa al compartir (1200 × 630) y su uso como og:image en todas las páginas.
El fondo del mapa está en el repositorio (no se piden teselas al dibujar); cada hora cambian los puntos, los números y la
curva; sin dato al día, la imagen lo dice y no muestra un número viejo como actual."""

from __future__ import annotations

import json
import re
from datetime import timedelta
from pathlib import Path

import pytest
from PIL import Image

from pipeline import build_site
from pipeline.bulletin import preview
from pipeline.models import Latest

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).parent / "fixtures"


def latest() -> Latest:
    return Latest.model_validate(json.loads((ROOT / "data" / "latest.json").read_text(encoding="utf-8")))


def texts_of(data: Latest) -> list[str]:
    """Los textos que escribe el panel izquierdo."""
    seen: list[str] = []
    c = preview.PreviewCanvas()
    original = c.text

    def spy(x, y, text, *a, **k):
        seen.append(text)
        return original(x, y, text, *a, **k)

    c.text = spy
    preview._left(c, data, {s.code: s for s in data.stations}, data.generated_at_utc)
    return seen


def test_the_image_is_1200_by_630_and_light(tmp_path):
    out = tmp_path / "vista-previa.jpg"
    preview.render_preview(latest(), out)
    img = Image.open(out)
    assert img.format == "JPEG" and img.size == (1200, 630)
    # WhatsApp no muestra imágenes de vista previa de más de unos 300 KB.
    assert out.stat().st_size < 300_000


def test_the_map_background_is_in_the_repository_and_the_points_on_it():
    frame = json.loads(preview.FONDO_JSON.read_text(encoding="utf-8"))
    assert (frame["width"], frame["height"]) == (700, 630) and frame["zoom"] == 9
    assert "OpenStreetMap" in frame["source"]
    assert Image.open(preview.FONDO_PNG).size == (700, 630)
    # Ni el dibujo ni el armado piden teselas: solo el script de una vez (analysis/mapa/vista_previa_fondo.py).
    src = Path(preview.__file__).read_text(encoding="utf-8")
    assert "urllib" not in src and "requests" not in src and "tile.openstreetmap.org" not in src
    data = latest()
    by = {s.code: s for s in data.stations}
    for code in ("210503", "47E0B1DE", "47E0415A", "47E0522C"):
        x, y = preview.map_xy(by[code].lon, by[code].lat, frame)
        assert preview.PANEL < x < preview.PW and 0 < y < preview.PH, code
    # La ciudad queda al sureste de Simón Rodríguez (Amotape) en el mapa.
    cx, cy = preview.map_xy(by["210503"].lon, by["210503"].lat, frame)
    ax, ay = preview.map_xy(by["47E0B1DE"].lon, by["47E0B1DE"].lat, frame)
    assert cx > ax and cy > ay


def test_the_main_points_take_their_colour(tmp_path):
    data = latest()
    out = tmp_path / "p.jpg"
    preview.render_preview(data, out)
    img = Image.open(out).convert("RGB")
    frame = json.loads(preview.FONDO_JSON.read_text(encoding="utf-8"))
    by = {s.code: s for s in data.stations}
    for code in ("210503", "47E0B1DE"):
        s = by[code]
        status = preview.shown_status(s, data.generated_at_utc)
        if status not in ("amarillo", "naranja", "rojo"):
            continue
        x, y = preview.map_xy(s.lon, s.lat, frame)
        r, g, b = img.getpixel((round(x) + 14, round(y)))
        er, eg, eb = preview.STATUS[status]["edge"]
        assert abs(r - er) + abs(g - eg) + abs(b - eb) < 60, (code, (r, g, b))


def test_live_data_shows_the_number_and_stale_data_says_so():
    data = latest()
    city = next(s for s in data.stations if s.code == "210503")
    live = texts_of(data)
    assert "Río Piura, en la ciudad" in live and "Río Chira, en Amotape" in live
    assert preview.fmt.num(city.value) in live
    assert any(t.startswith("Datos de SENAMHI · ") and "hora de Perú" in t for t in live)
    # Cinco horas después, sin dato nuevo: «Sin dato reciente», y el último dato solo como «Último dato: …».
    old = data.model_copy(deep=True)
    old.generated_at_utc = data.generated_at_utc + timedelta(hours=5)
    old.generated_at_local = data.generated_at_local + timedelta(hours=5)
    stale = texts_of(old)
    assert "Sin dato reciente" in stale
    assert preview.fmt.num(city.value) not in stale
    assert any(t.startswith("Último dato: ") for t in stale)
    assert any(t.startswith("Sin dato reciente; el último,") for t in stale)
    assert any(t.startswith("Datos de SENAMHI · consulta del ") for t in stale)


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    mp.setattr(build_site, "LATEST_PATH", FIXTURES / "latest.json")
    mp.setattr(build_site, "PUBLIC_URL", "https://observatoriopiura.org/")
    out = build_site.build(tmp_path_factory.mktemp("d106") / "sitio")
    yield out
    mp.undo()


def test_every_page_shares_the_horizontal_image_with_the_version(site):
    pages = [p for p in sorted(site.glob("*.html")) if 'property="og:image"' in p.read_text(encoding="utf-8")]
    assert len(pages) >= 13
    images = set()
    for page in pages:
        text = page.read_text(encoding="utf-8")
        m = re.search(r'<meta property="og:image" content="(https://observatoriopiura\.org/data/vista-previa\.jpg\?v=\d+)">', text)
        assert m, page.name
        images.add(m.group(1))
        assert '<meta property="og:image:width" content="1200">' in text and '<meta property="og:image:height" content="630">' in text
        assert "boletin.png?v=" not in text, page.name
    assert len(images) == 1
    # El boletín vertical sigue publicándose (para descargar y para WhatsApp); la imagen nueva, también.
    assert "boletin.png" in build_site.PUBLIC_DATA and "vista-previa.jpg" in build_site.PUBLIC_DATA
    index = (site / "index.html").read_text(encoding="utf-8")
    assert 'href="data/boletin.png" download=' in index


def test_the_publish_workflow_draws_it_and_git_ignores_it():
    wf = (ROOT / ".github" / "workflows" / "fetch.yml").read_text(encoding="utf-8")
    assert "render_preview(latest, PREVIEW_JPG)" in wf and "render_png(latest, BULLETIN_PNG)" in wf
    assert "data/vista-previa.jpg" in (ROOT / ".gitignore").read_text(encoding="utf-8")
