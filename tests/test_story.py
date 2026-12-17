"""Tarjeta vertical del río para los estados de WhatsApp (pipeline/bulletin/story.py, D69)."""

from __future__ import annotations

import yaml
from PIL import Image

from pipeline import build_site
from pipeline.bulletin import story
from pipeline.settings import CONFIG_DIR, STORY_PNG


def test_the_ranges_come_from_transit_yml():
    # Los mismos de rio.html y de la hora de llegada del sitio: si cambia transit.yml, cambia la tarjeta.
    transit = yaml.safe_load((CONFIG_DIR / "transit.yml").read_text(encoding="utf-8"))
    eta = {t["from_code"]: t for t in transit if t.get("use_for_eta") and t.get("to_code") == "210503"}
    ranges = story.transit_ranges()
    assert ranges["nacara_rise"] == f"{eta['47E0415A']['hours_min']}–{eta['47E0415A']['hours_max']} h"
    assert ranges["tambo_peak"] == f"{eta['47E0522C']['hours_min']}–{eta['47E0522C']['hours_max']} h"
    assert ranges["nacara_peak"] == "14–37 h" and "de 14 a 37 horas" in eta["47E0415A"]["basis"]


def test_the_card_is_vertical_and_is_written_only_when_it_changes(tmp_path):
    path = tmp_path / "rio-corredor.png"
    assert story.render_story(path, "https://ejemplo.pe/observatorio/") is True
    with Image.open(path) as img:
        assert img.size == (1080, 1920) and img.mode == "RGB"
    before = path.stat().st_mtime_ns
    # El mismo dibujo no se vuelve a escribir: no suma una imagen al historial en cada corrida.
    assert story.render_story(path, "https://ejemplo.pe/observatorio/") is False
    assert path.stat().st_mtime_ns == before
    # Otra dirección cambia el pie: se escribe.
    assert story.render_story(path, "https://otro.pe/") is True
    assert not (tmp_path / "rio-corredor.tmp.png").exists()


def test_the_card_is_versioned_and_published():
    assert STORY_PNG.name in build_site.PUBLIC_DATA
    assert STORY_PNG.exists()
