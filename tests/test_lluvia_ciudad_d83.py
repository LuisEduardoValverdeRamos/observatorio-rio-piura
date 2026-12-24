"""D83: la lluvia de cada hora en la ciudad de Piura y el Bajo Piura (las automáticas de SENAMHI Piura y Miraflores, en
Castilla, y San Miguel, en Catacaos): la serie de 48 horas, la línea del boletín, la sierra aparte y la configuración."""

from __future__ import annotations

import json
from datetime import datetime, timedelta

from pipeline.bulletin import text
from pipeline.models import Latest, PlacesConfig
from pipeline.settings import CONFIG_DIR, LIMA, ROOT, load_config
from pipeline.sources import senamhi_api

FIXTURE = ROOT / "tests" / "fixtures" / "latest.json"
AT = datetime(2026, 12, 22, 22, 0, tzinfo=LIMA)


def test_la_serie_de_48_horas_da_la_lluvia_de_cada_hora():
    payload = {"columns": [], "readings": [
        {"date": "22/12/2026", "time": "22:00", "values": [{"column": "N_AIRTEMP_INST", "value": 24.1}, {"column": "N_LLUVIA", "value": 43.8}]},
        {"date": "22/12/2026", "time": "23:00", "values": [{"column": "N_LLUVIA", "value": None}]},
        {"date": "mal", "time": "00:00", "values": []},
    ]}
    assert senamhi_api.series_rain(payload) == [(AT, 43.8), (AT + timedelta(hours=1), None)]
    assert senamhi_api.series_rain({}) == []


def _latest(rain: bool = True) -> Latest:
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    data["generated_at_utc"] = "2026-12-23T03:20:00Z"
    row = lambda code, name, zone, place, mm, total, hours=24: {  # noqa: E731
        "code": code, "name": name, "basin": "Piura", "zone": zone, "place": place, "time_local": AT.isoformat(),
        "last_hour_mm": mm, "sum_24h_mm": total, "hours_24h": hours, "quality": "ok", "series_24h": []}
    data["rain_now"] = [
        row("472F6540", "Chulucanas", "sierra", None, 0.5, 0.5),
        row("105134", "Piura", "ciudad", "Castilla", 43.8 if rain else 0, 124.8 if rain else 0),
        row("105112", "Miraflores", "ciudad", "Castilla", 0, 22.8 if rain else 0, 5),
        row("105143", "San Miguel", "ciudad", "Catacaos", 34.7 if rain else 0, 86.5 if rain else 0),
    ]
    return Latest.model_validate(data)


def test_el_boletin_dice_la_lluvia_de_la_ciudad():
    now = AT + timedelta(minutes=30)
    line = text.city_rain_line(_latest(), now).replace("\xa0", " ")
    assert line == ("Lluvia en la ciudad, última hora (22:00): 43,8 mm en Piura (Castilla) y 34,7 mm en San Miguel (Catacaos); "
                    "en 24 horas, 124,8 mm en Piura (Castilla), 86,5 mm en San Miguel (Catacaos) y 22,8 mm en Miraflores "
                    "(Castilla) (faltan 19 horas)")
    assert text.city_rain_line(_latest(rain=False), now) == ""
    # La sierra no cuenta las de la ciudad (Chulucanas, 0,5 mm: menos de 1 mm, sin línea).
    assert text._last_hour_line(_latest(), now) == ""
    # Un latest.json anterior a D83: todas de la sierra, sin línea de la ciudad.
    assert text.city_rain_line(Latest.model_validate_json(FIXTURE.read_text(encoding="utf-8")), now) == ""


def test_las_tres_de_la_ciudad_en_la_configuracion_y_en_mi_zona():
    city = [s for s in load_config().rain_stations if s.zone == "ciudad"]
    assert [(s.code, s.name, s.place) for s in city] == [("105134", "Piura", "Castilla"), ("105112", "Miraflores", "Castilla"),
                                                         ("105143", "San Miguel", "Catacaos")]
    places = PlacesConfig.model_validate_json((CONFIG_DIR / "places.json").read_text(encoding="utf-8")).places
    with_city = {p.id for p in places for s in p.rain_stations if s.network == "horaria" and s.code in {c.code for c in city}}
    assert {"piura", "castilla", "veintiseis-de-octubre", "catacaos", "cura-mori", "la-arena"} <= with_city
    assert "sechura" not in with_city
    assert all(s.km <= 12 for p in places for s in p.rain_stations if s.code in {c.code for c in city})
