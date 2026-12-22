"""D82 (paquete 3 del diagnóstico de usabilidad del 22-dic): la hora de llegada solo desde la mitad del umbral amarillo, igual
en el sitio y en el boletín; el titular con «el amarillo de SENAMHI»; la lluvia de la última hora solo en mm."""

from __future__ import annotations

import shutil
from copy import deepcopy
from datetime import datetime

import pytest

from pipeline.bulletin import text
from pipeline.models import Latest
from tests.test_paridad_js import _rising, site_headlines, variants

NODE = shutil.which("node")


@pytest.mark.skipif(not NODE, reason="sin node")
def test_una_subida_chica_no_da_hora_de_llegada_en_el_sitio_ni_en_el_boletin():
    base = variants()["subiendo"]
    nacara = next(s for s in base["stations"] if s["code"] == "47E0415A")
    yellow = nacara["thresholds"]["yellow"]
    small, big = deepcopy(base), deepcopy(base)
    # Sin la crecida que pasó hace 36 h en la copia de pruebas, que el titular dice antes que la subida.
    for data, (start, end) in ((small, (0.3, 0.45)), (big, (0.4, 0.6))):
        st = next(s for s in data["stations"] if s["code"] == "47E0415A")
        _rising(st, start * yellow, end * yellow)
        st["peak_72h"] = None
        rise = (end - start) * yellow
        st["trend"] = {"delta_1h": rise / 6, "delta_3h": rise / 2, "delta_6h": rise, "label": "subiendo"}
    now = datetime.fromisoformat(base["generated_at_utc"].replace("Z", "+00:00"))
    got = site_headlines([(small, now), (big, now)])["casos"]
    for data, site in zip((small, big), got):
        assert text.headline(Latest.model_validate(data), now)[0] == site["bajo"], site["bajo"]
    assert got[0]["bajo"] == "Hacia el Bajo Piura: el caudal sube en Puente Ñácara, lejos del amarillo de SENAMHI."
    assert "Esa agua llegaría a la ciudad" in got[1]["bajo"]


def test_el_titular_dice_el_amarillo_de_senamhi_y_no_umbral():
    data = deepcopy(variants()["copia"])
    for s in data["stations"]:
        if s["status"]:
            s["status"] = "normal"
    now = datetime.fromisoformat(data["generated_at_utc"].replace("Z", "+00:00"))
    river = text.headline(Latest.model_validate(data), now)[1]
    assert river.endswith("amarillo de SENAMHI.") and "umbral" not in river
