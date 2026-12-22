"""D79: Mi zona, el mapa chico y el bloque de compartir, en el sitio armado: los trazos de la portada para el mapa chico,
las capitales de los distritos de los centros poblados, el enlace al mapa del Bajo Piura (con Pedregal Chico en ese
mapa) y «Ver el mensaje» junto al botón de WhatsApp. El dibujo y el mensaje se prueban en tests/js/mi-zona-d79.test.mjs;
lo que necesita un navegador, en tests/navegador/mi-zona-38.mjs."""

from __future__ import annotations

import json
import math
import re

import pytest
import yaml

from pipeline.build_site import bajo_map_towns, base_shapes, load_places, map_frame, place_capitals
from pipeline.settings import CONFIG_DIR, ROOT

CPS = {"pedregal-grande", "pedregal-chico", "narihuala", "simbila", "la-legua", "cucungara"}


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("mizona79") / "sitio")


def embedded(page: str, element_id: str):
    m = re.search(rf'<script type="application/json" id="{element_id}">(.*?)</script>', page, re.S)
    assert m, f"falta #{element_id}"
    return json.loads(m.group(1))


def test_los_trazos_de_la_portada_en_las_unidades_del_mapa_chico():
    shapes = base_shapes()
    assert shapes["land"].startswith("M") and len(shapes["rivers"]) == 7 and len(shapes["tribs"]) == 9
    # Las mismas unidades que la proyección (map_frame): el río pasa a menos de 1 km de Puente Eguiguren.
    f = map_frame()
    st = next(s for s in yaml.safe_load((CONFIG_DIR / "stations.yml").read_text(encoding="utf-8"))["stations"] if s["code"] == "210503")
    x, y = (st["lon"] - f["lon0"]) * f["kx"], (f["lat0"] - st["lat"]) * f["ky"]
    nums = [float(v) for d in shapes["rivers"] for v in re.findall(r"-?\d+(?:\.\d+)?", d)]
    near = min(math.hypot(nums[i] - x, nums[i + 1] - y) for i in range(0, len(nums) - 1, 2))
    assert near < f["ky"] / 110.6, near


def test_los_seis_centros_poblados_tienen_su_pueblo_en_el_mapa_del_bajo_piura():
    towns = bajo_map_towns(load_places())
    assert set(towns) == CPS
    # Cucungará es la capital de Cura Mori: en ese mapa va con el nombre del distrito.
    assert towns["cucungara"] == "Cura Mori" and towns["pedregal-chico"] == "Pedregal Chico"
    svg = (ROOT / "site" / "_inc" / "mapa-bajo.svg").read_text(encoding="utf-8")
    assert all(f'data-name="{name}"' in svg for name in towns.values())
    # Pedregal Chico, con las coordenadas de places.json.
    geo = json.loads((ROOT / "analysis" / "mapa" / "geometria.json").read_text(encoding="utf-8"))
    pc = next(p for p in load_places() if p["id"] == "pedregal-chico")
    assert geo["bajo"]["places"]["Pedregal Chico"] == [pc["lat"], pc["lon"]]


def test_capitales_de_los_distritos_de_los_centros_poblados():
    caps = place_capitals(load_places())
    assert set(caps) == {"200105", "200107"}
    assert caps["200105"][0] == "Catacaos" and caps["200107"][0] == "Cucungara"


def test_mi_zona_armada_lleva_los_datos_del_mapa_chico(site):
    cfg = embedded((site / "mi-zona.html").read_text(encoding="utf-8"), "mz-cfg")
    assert cfg["base"] == base_shapes() and set(cfg["bajo_towns"]) == CPS and set(cfg["capitals"]) == {"200105", "200107"}


def test_compartir_junto_al_boton_y_la_columna_solo_con_el_mapa(site):
    page = (site / "mi-zona.html").read_text(encoding="utf-8")
    assert "mz-wa-prev" not in page and "Así sale el mensaje de WhatsApp" not in page
    actions = re.search(r'<div id="mz-actions" hidden>(.*?)</details>', page, re.S).group(1)
    order = ['id="mz-wa"', 'data-share="copy"', 'href="que-hacer.html"', 'data-share="msg"', '<details class="fold mz-wa-fold" id="mz-wa-fold">']
    assert [actions.index(k) for k in order] == sorted(actions.index(k) for k in order)
    assert "<summary><span>Ver el mensaje</span></summary>" in actions
    # Cerrado al abrir la página.
    assert '<details class="fold mz-wa-fold" id="mz-wa-fold">' in page and 'id="mz-wa-fold" open' not in page
    side = re.search(r'<div class="mz-side" id="mz-side">(.*?)\n          </div>', page, re.S).group(1)
    assert re.findall(r'<(figure|p|section)\b[^>]*\bid="([^"]+)"', side) == [("figure", "mz-map"), ("p", "mz-credit"), ("p", "mz-bajo")]
    assert "Línea azul: río Piura y afluentes. Puntos de color: estaciones de río de SENAMHI, con su estado. El nombre en negrita es el lugar. Límites distritales referenciales de INEI (2023)." in side
    assert '<a href="bajo-piura.html">Ver de cerca en el mapa del Bajo Piura</a>' in side
