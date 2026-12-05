"""Boletín de texto e imagen con estaciones sin dato reciente (regla del dato viejo, D49)."""

from __future__ import annotations

import json
from pathlib import Path

from pipeline.bulletin.image import band_lines, render_png
from pipeline.bulletin.text import headlines
from pipeline.bulletin.text import render_bulletin as _render
from pipeline.models import Latest

FIXTURES = Path(__file__).parent / "fixtures"


def _latest(changes: dict[str, dict]) -> Latest:
    """El latest.json de prueba (generado a las 16:36 del 28-nov) con algunas estaciones cambiadas."""
    data = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    for s in data["stations"]:
        s.update(changes.get(s["code"], {}))
    return Latest.model_validate(data)


STALE_TREND = {"delta_1h": None, "delta_3h": None, "delta_6h": None, "label": None}


def render_bulletin(latest: Latest) -> str:
    """El boletín con espacios comunes en lugar de los duros, para comparar el texto."""
    return _render(latest).replace("\xa0", " ")


def test_stale_normal_station_is_not_added_to_current_values():
    latest = _latest({"47E0522C": {"quality": "stale", "time_local": "2026-11-27T10:00:00-05:00", "value": 253.3757, "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert "Tambogrande: sin dato reciente (último: 253 m³/s, 27 nov, 10:00)" in text
    assert "Tambogrande 253" not in text and "Tambogrande 351" not in text
    assert "Aguas arriba: Puente Ñácara 200 m³/s" in text


def test_city_cut_in_red_keeps_its_color_with_the_hour():
    latest = _latest({"210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert headlines(text)[0] == "Río Piura en la ciudad: ROJO (sin dato reciente)"
    assert "• Último dato 12:00: 1 950 m³/s, ROJO; sin dato desde entonces" in text
    assert "Pasa a" not in text.split("\n\n")[1]


def test_city_stale_normal_has_no_status():
    latest = _latest({"210503": {"quality": "stale", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert headlines(text)[0] == "Río Piura en la ciudad: SIN DATO RECIENTE"
    assert "⚪ *Río Piura en la ciudad: SIN DATO RECIENTE*" in text
    assert "• Sin dato reciente (último: 523 m³/s, 28 nov, 12:00)" in text
    city_lines = text.split("\n\n")[1].splitlines()[:2]
    assert not any("NORMAL" in line or "Pasa a" in line for line in city_lines)


def test_upstream_cut_in_orange_is_listed_with_its_last_reading():
    latest = _latest({"47E0415A": {"quality": "stale", "value": 900.0, "status": "naranja", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert "• Aguas arriba, Puente Ñácara: último dato 12:00: 900 m³/s, NARANJA; sin dato desde entonces" in text


def test_image_band_says_when_a_red_reading_is_old():
    latest = _latest({"210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    city = next(s for s in latest.stations if s.code == "210503")
    main, detail = band_lines(city)
    assert main.replace("\xa0", " ") == "ROJO · 1 950 m³/s · SIN DATO RECIENTE"
    assert "sin dato desde entonces" in detail
    live = next(s for s in latest.stations if s.code == "47E0B1DE")
    assert "SIN DATO RECIENTE" not in band_lines(live)[0]


def test_image_renders_with_stale_stations(tmp_path):
    latest = _latest({
        "210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND},
        "47E0522C": {"quality": "stale", "time_local": "2026-11-27T10:00:00-05:00", "trend": STALE_TREND},
    })
    out = tmp_path / "boletin.png"
    render_png(latest, out)
    assert out.stat().st_size > 10_000
