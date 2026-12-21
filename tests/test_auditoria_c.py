"""D76 (auditoría del 20-dic, sección C), lo que se prueba del lado de Python: C7, la capital y las distancias de Mi zona
en lluvia.html, y C9, que la base de cada llegada diga las mismas horas que la ventana que se muestra."""

from __future__ import annotations

import json
import re

import yaml

from pipeline.build_site import write_rain_geo
from pipeline.settings import CONFIG_DIR, ROOT


def test_la_base_de_cada_llegada_dice_las_horas_de_su_ventana():
    """C9: la ventana de Ñácara es de 10 a 36 horas y su base solo citaba los picos de 11 crecidas, «de 14 a 37 horas»:
    quien leía la hora de llegada no podía cuadrar las dos. Ahora cada base nombra la ventana que se muestra
    («de hours_min a hours_max horas»); si cita otro rango, dice por qué no coincide."""
    links = yaml.safe_load((CONFIG_DIR / "transit.yml").read_text(encoding="utf-8"))
    eta = [l for l in links if l.get("use_for_eta")]
    assert {l["from_code"] for l in eta} >= {"47E0415A", "47E0522C"}
    for link in eta:
        window = f"de {link['hours_min']:g} a {link['hours_max']:g} horas"
        assert window in link["basis"], (link["from_code"], link["basis"])
        ranges = re.findall(r"de (\d+) a (\d+) horas", link["basis"])
        if len(ranges) > 1:
            assert "se fijó con menos crecidas" in link["basis"], link["basis"]
    # La tarjeta y rio.html toman el pico del primer rango de la base: sigue siendo el de las 11 crecidas.
    nacara = next(l for l in eta if l["from_code"] == "47E0415A")
    assert re.search(r"de (\d+) a (\d+) horas", nacara["basis"]).groups() == ("14", "37")


def test_lluvia_mide_desde_la_capital_con_las_distancias_de_mi_zona(tmp_path):
    """C7: lluvia.html lleva la capital de cada distrito y, si el distrito tiene lugar en Mi zona, la distancia que Mi
    zona da a cada estación de lluvia diaria (Cura Mori: San Miguel a 8,5 km)."""
    page = tmp_path / "lluvia.html"
    page.write_text("<!--RAIN_GEO-->", encoding="utf-8")
    write_rain_geo(tmp_path)
    text = page.read_text(encoding="utf-8")
    capitals = json.loads(re.search(r'<script type="application/json" id="rain-capitals">(.*?)</script>', text).group(1))
    assert len(capitals) == 65
    name, lat, lon, known = capitals["200107"]
    assert name == "Cucungara" and known["105063"] == 8.5
    places = json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8"))["places"]
    cura_mori = next(p for p in places if p["id"] == "cura-mori")
    assert [lat, lon] == [cura_mori["lat"], cura_mori["lon"]]
    # Un distrito sin lugar en Mi zona: sin distancias guardadas, se calculan en la página.
    assert any(not v[3] for v in capitals.values())
    assert (ROOT / "site" / "lluvia.html").read_text(encoding="utf-8").count("<!--RAIN_GEO-->") == 1
