"""Boletín de texto e imagen con estaciones sin dato reciente (regla del dato viejo, D49)."""

from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path

import yaml

from pipeline.bulletin.image import band_lines, render_png
from pipeline.bulletin.text import headlines
from pipeline.bulletin.text import render_bulletin as _render
from pipeline.models import Latest
from pipeline.settings import LIMA, load_yaml_list
from pipeline.transform import derive

FIXTURES = Path(__file__).parent / "fixtures"
ROOT = Path(__file__).resolve().parent.parent
BASIS = {l["from_code"]: l["basis"] for l in yaml.safe_load((ROOT / "pipeline" / "config" / "transit.yml").read_text(encoding="utf-8"))
         if l.get("use_for_eta") and l.get("to_code") == "210503"}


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
    main, detail = band_lines(city, latest.generated_at_utc)
    assert main.replace("\xa0", " ") == "ROJO · 1 950 m³/s · SIN DATO RECIENTE"
    assert "sin dato desde entonces" in detail
    live = next(s for s in latest.stations if s.code == "47E0B1DE")
    assert "SIN DATO RECIENTE" not in band_lines(live, latest.generated_at_utc)[0]


TO_CITY = {"to_code": "210503", "to_name": "Puente Eguiguren (ciudad de Piura)", "source": "prueba", "status": "estimate"}


def test_upstream_cut_while_rising_gets_arrival_from_its_last_reading():
    # Ñácara normal (400 m³/s), subiendo 100 m³/s en 6 h, cortada a las 12:00; el boletín es de las 16:36.
    series = [[f"2026-11-28T{h:02d}:00", 300.0 + (h - 6) * 100 / 6] for h in range(6, 13)]
    latest = _latest({"47E0415A": {"quality": "stale", "value": 400.0, "status": "normal", "time_local": "2026-11-28T12:00:00-05:00",
                                   "trend": STALE_TREND, "series_72h": series, "downstream": [{**TO_CITY, "hours_min": 10.0, "hours_max": 36.0}]}})
    text = render_bulletin(latest)
    assert ("• Aguas arriba, Puente Ñácara: sin dato reciente (último: 400 m³/s, 28 nov, 12:00), subía. Con ese dato, el agua "
            "llegaría a la ciudad entre el 28 nov, 22:00 y el 30 nov, 00:00 (estimación con el último dato)") in text


def test_old_color_expires_after_24_hours():
    # Ñácara cortada en naranja hace 30,6 h: su ventana (hasta 36 h) sigue abierta, pero pasaron 24 h.
    latest = _latest({"47E0415A": {"quality": "stale", "value": 900.0, "status": "naranja", "time_local": "2026-11-27T10:00:00-05:00",
                                   "trend": STALE_TREND, "downstream": [{**TO_CITY, "hours_min": 10.0, "hours_max": 36.0}]}})
    text = render_bulletin(latest)
    assert "• Puente Ñácara: sin dato reciente: el último dato (27 nov, 10:00) estaba en naranja\n" in text
    assert "NARANJA" not in text and "llegaría" not in text


def test_old_color_expires_when_the_arrival_window_is_over():
    # Tambogrande cortada en amarillo hace 20,6 h: menos de 24 h, pero su ventana (7-18 h) ya terminó.
    latest = _latest({"47E0522C": {"quality": "stale", "value": 800.0, "status": "amarillo", "time_local": "2026-11-27T20:00:00-05:00",
                                   "trend": STALE_TREND, "downstream": [{**TO_CITY, "hours_min": 7.0, "hours_max": 18.0}]}})
    text = render_bulletin(latest)
    assert "• Tambogrande: sin dato reciente: el último dato (27 nov, 20:00) estaba en amarillo; la hora estimada de llegada a la ciudad ya pasó" in text
    tambogrande = next(s for s in latest.stations if s.code == "47E0522C")
    assert band_lines(tambogrande, latest.generated_at_utc) == ("SIN DATO RECIENTE", "El último dato (27 nov, 20:00) estaba en amarillo")


def test_image_renders_with_stale_stations(tmp_path):
    latest = _latest({
        "210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND},
        "47E0522C": {"quality": "stale", "time_local": "2026-11-27T10:00:00-05:00", "trend": STALE_TREND},
    })
    out = tmp_path / "boletin.png"
    render_png(latest, out)
    assert out.stat().st_size > 10_000


def test_warnings_follow_the_river_order_and_the_city_names_its_own():
    """Los avisos van como en el sitio: Piura, Chira y el Tumbes al final (el primero que se recorta), y la
    ciudad nombra su propio aviso aunque esté en normal (revisión del 10-dic: salía El Tigre y no Eguiguren)."""
    data = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    base = data["hydro_warnings"][0]
    def aviso(number, station, river, level):
        return {**base, "number": number, "station": station, "level": level, "level_text": level.upper(),
                "title": f"INCREMENTO DEL CAUDAL DEL RÍO {river} - ESTACIÓN {station}"}
    data["hydro_warnings"] = [
        aviso(1903, "EL TIGRE", "TUMBES", "amarillo"),
        aviso(1901, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "naranja"),
        aviso(1895, "PTE. EGUIGUREN", "PIURA", "amarillo"),
        aviso(1891, "TAMBOGRANDE", "PIURA", "naranja"),
    ]
    for s in data["stations"]:
        if s["code"] == "210503":
            s.update({"status": "normal", "next_threshold": "yellow", "pct_next": 93.0})
    text = render_bulletin(Latest.model_validate(data))
    avisos = [ln for ln in text.splitlines() if ln.startswith("• Ríos: aviso")]
    assert [ln.split("N.° ")[1][:4] for ln in avisos] == ["1891", "1895", "1901"]
    assert "• Ríos: otro aviso en la página Avisos del sitio" in text
    assert "• Aviso de SENAMHI para esta estación: N.° 1895 (amarillo)" in text


def test_rain_of_the_day_says_how_senamhi_rates_it():
    """La mayor lluvia del día lleva la calificación de SENAMHI, que dice si fue mucho para esa estación."""
    data = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    # Un aviso de lluvia de nivel extremo: con él, el boletín da la mayor lluvia del día.
    data["weather_warnings"] = [{**data["weather_warnings"][0], "title": "LLUVIAS DE MODERADA A EXTREMA INTENSIDAD EN LA COSTA NORTE", "level_code": 4}]
    data["rain_day"] = {"date": "2026-12-09", "reporting": 2, "source": "SENAMHI", "stations": [
        {"code": "105070", "name": "CHULUCANAS", "district": "CHULUCANAS", "value_mm": 28.9, "extreme": "Día extremadamente lluvioso", "extreme_level": 3},
        {"code": "472F6540", "name": "CHULUCANAS", "district": "CHULUCANAS", "value_mm": 26.6, "extreme": None, "extreme_level": None},
    ]}
    text = render_bulletin(Latest.model_validate(data))
    assert "Mayor lluvia del 9 dic: 28,9 mm en Chulucanas, día extremadamente lluvioso para esa estación según SENAMHI" in text


def test_la_base_de_la_llegada_va_de_transit_yml_a_latest_json():
    links = load_yaml_list("transit.yml")
    t = datetime(2026, 12, 13, 10, tzinfo=LIMA)
    for code in ("47E0415A", "47E0522C"):
        [link] = derive.downstream(code, links, t)
        assert link.basis == BASIS[code] and link.model_dump(mode="json")["basis"] == BASIS[code]
    # Solo los tramos que se usan para la hora de llegada llevan base, sin abreviaturas.
    assert all(("basis" in link) == bool(link.get("use_for_eta")) for link in links)
    assert not any(re.search(r"\d h\b", b) for b in BASIS.values())
