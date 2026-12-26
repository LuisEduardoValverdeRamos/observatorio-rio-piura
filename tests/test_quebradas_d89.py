"""D89: el aviso de quebradas sin el campo «nivel». El 25-dic-2026 SENAMHI quitó «nivel» de view_av_activ_qdra y
ravines.parse descartaba toda zona: el sitio dijo «sin aviso» con 708 zonas en Piura. Ahora el nivel se reconoce por el
texto (quebradas.yml), una respuesta con zonas que no se pueden leer deja la fuente con error y el aviso anterior, y una
capa de zonas vacía con centros poblados de hoy en ccpp_filter tampoco es «sin aviso»."""

from __future__ import annotations

import copy
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pipeline import run
from pipeline.bulletin.text import ravine_line
from pipeline.client import FetchError
from pipeline.models import Latest
from pipeline.transform import ravine_places, ravines
from tests.test_quebradas import NOW, SOURCE, features, latest_from

FIXTURES = Path(__file__).parent / "fixtures"


def without_level(feats: list[dict]) -> list[dict]:
    out = copy.deepcopy(feats)
    for f in out:
        f["properties"].pop("nivel", None)
    return out


class LayerClient:
    """Responde según la capa pedida (typeName). ccpp: filas de ccpp_filter."""

    def __init__(self, zones: list[dict], ccpp: list[dict] | Exception | None = None) -> None:
        self.zones, self.ccpp, self.asked = zones, ccpp if ccpp is not None else [], []

    def get_json(self, url, params=None):
        layer = params["typeName"].split(":")[1]
        self.asked.append(layer)
        if layer == "view_av_activ_qdra":
            return {"type": "FeatureCollection", "features": self.zones}
        if layer == "ccpp_filter" and isinstance(self.ccpp, Exception):
            raise self.ccpp
        if layer == "ccpp_filter":
            return {"type": "FeatureCollection", "features": [{"properties": p} for p in self.ccpp]}
        return {"type": "FeatureCollection", "features": []}


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def test_the_13_dec_warning_without_level_gives_the_same_9_zones_and_levels():
    with_level, _, _ = ravines.parse(features(), NOW, SOURCE)
    no_level, other, problems = ravines.parse(without_level(features()), NOW, SOURCE)
    assert problems == [] and other == 0 and len(no_level.zones) == 9
    assert [(z.district, z.level, z.lat, z.lon) for z in no_level.zones] == [(z.district, z.level, z.lat, z.lon) for z in with_level.zones]
    assert no_level.texts == with_level.texts
    # Lo mismo en data/quebradas.json (ravine_places.zones_of).
    by_pair, by_name, _ = ravine_places.district_index()
    assert ravine_places.zones_of(without_level(features()), "2026-12-13", by_pair, by_name) == ravine_places.zones_of(features(), "2026-12-13", by_pair, by_name)


def test_level_by_text_is_exact_after_normalizing_spaces():
    texts = ravines.level_texts()
    assert sorted(texts.values()) == [2, 3, 4]
    p = without_level(features())[0]["properties"]
    level = ravines.zone_level(p, texts)
    spaced = {**p, "descripcion": "  " + p["descripcion"].replace(" ", "   ") + "\n", "recomendacion": p["recomendacion"].replace(" ", "\t ")}
    assert ravines.zone_level(spaced, texts) == level
    # Una palabra distinta (o la tilde) ya no es el mismo texto.
    assert ravines.zone_level({**p, "recomendacion": p["recomendacion"] + " Más."}, texts) is None
    # El campo «nivel», si viene, manda.
    assert ravines.zone_level({**p, "nivel": "Nivel 4", "recomendacion": "otro texto"}, texts) == 4


def test_a_zone_with_unknown_text_leaves_the_source_failing_and_keeps_the_previous_warning(tracker):
    first = run.fetch_ravine_warnings(LayerClient(features()), NOW - timedelta(hours=1), tracker, {})
    odd = without_level(features())
    odd[0]["properties"]["recomendacion"] = "Un texto que SENAMHI no usaba."
    rw, unconfirmed, confirmed, unread = run.fetch_ravine_warnings(LayerClient(odd), NOW, tracker, latest_from(first, NOW - timedelta(hours=1)))
    src = tracker.items[run.RAVINES_SOURCE]
    assert not src.ok and src.error == "no se pudo leer el aviso: 1 zona sin nivel reconocible; se conserva el anterior"
    assert unread == "1 zona sin nivel reconocible"
    # El aviso anterior, con su regla de vigencia (sus marcas de la corrida anterior), no «sin zonas».
    assert len(rw.zones) == 9 and unconfirmed is False and confirmed == NOW - timedelta(hours=1)
    assert "sin zonas" not in (src.detail or "") + (src.error or "")


def test_zones_with_none_recognized_never_give_no_warning(tracker):
    odd = without_level(features())
    for f in odd:
        f["properties"]["descripcion"] = "Descripción nueva."
    rw, unconfirmed, confirmed, unread = run.fetch_ravine_warnings(LayerClient(odd), NOW, tracker, {})
    src = tracker.items[run.RAVINES_SOURCE]
    assert rw is None and unread == "9 zonas sin nivel reconocible" and not src.ok
    assert "sin zonas" not in (src.detail or "") + (src.error or "")
    # data/quebradas.json no se reescribe sin zonas leídas.
    assert run.RAVINE_CHECK_SOURCE not in tracker.items


def test_empty_zones_with_places_of_a_warning_in_force_is_an_error(tracker):
    today = {"arnombre": "PAZUL", "nivel": 3, "fecha": "2026-12-13Z", "tot_dep": 1, "tot_dep_niv3": 1}
    rw, _, _, unread = run.fetch_ravine_warnings(LayerClient([], [today]), NOW, tracker, {})
    src = tracker.items[run.RAVINES_SOURCE]
    assert rw is None and not src.ok
    assert unread == "ccpp_filter trae 1 centro poblado de Piura del aviso del 13 dic, que rige, y la capa de zonas, ninguna zona"
    # Revisión de D89: pasada la medianoche (07:00 del 14 dic en Lima), el aviso del 13 rige hasta las 13:00: sigue siendo error.
    morning = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)
    _, _, _, unread = run.fetch_ravine_warnings(LayerClient([], [today]), morning, tracker, {})
    assert unread and "del aviso del 13 dic" in unread
    # A las 20:00 de Lima (en UTC, ya el día siguiente), el aviso del día rige: error.
    night = datetime(2026, 12, 14, 1, 0, tzinfo=UTC)
    assert run.fetch_ravine_warnings(LayerClient([], [today]), night, tracker, {})[3]
    # Centros poblados de un aviso que ya venció (el del 12, después de las 13:00 del 13): «sin zonas».
    yesterday = {**today, "fecha": "2026-12-12Z"}
    rw, _, _, unread = run.fetch_ravine_warnings(LayerClient([], [yesterday]), NOW, tracker, {})
    assert unread is None and tracker.items[run.RAVINES_SOURCE].ok and tracker.items[run.RAVINES_SOURCE].detail == "sin zonas con aviso en Piura"


def test_zones_without_geometry_are_not_dropped_silently(tracker):
    shapeless = copy.deepcopy(features())
    for f in shapeless:
        f["geometry"] = None
    rw, _, _, unread = run.fetch_ravine_warnings(LayerClient(shapeless), NOW, tracker, {})
    assert rw is None and unread == "9 zonas sin geometría" and not tracker.items[run.RAVINES_SOURCE].ok


def test_the_cross_check_without_answer_is_recorded(tracker):
    rw, _, _, unread = run.fetch_ravine_warnings(LayerClient([], FetchError("tiempo de espera agotado")), NOW, tracker, {})
    assert unread is None and tracker.items[run.RAVINES_SOURCE].detail == "sin zonas con aviso en Piura"
    ccpp = tracker.items[run.RAVINE_LAYER_SOURCE.format("ccpp")]
    assert not ccpp.ok and "comprobación cruzada sin respuesta" in ccpp.error


def test_a_readable_answer_clears_the_unread_mark(tracker):
    rw, _, _, unread = run.fetch_ravine_warnings(LayerClient(without_level(features())), NOW, tracker, {"ravine_warnings_unread": "9 zonas sin nivel reconocible"})
    assert unread is None and len(rw.zones) == 9 and tracker.items[run.RAVINES_SOURCE].ok


def test_bulletin_says_it_could_not_be_read():
    base = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    base["ravine_warnings"] = None
    base["ravine_warnings_unread"] = "708 zonas sin nivel reconocible"
    latest = Latest.model_validate(base)
    line = ravine_line(latest, NOW)
    assert line.startswith("Quebradas: no se pudo leer el aviso de SENAMHI") and "no quiere decir que no haya aviso" in line
    base["ravine_warnings_unread"] = None
    assert ravine_line(Latest.model_validate(base), NOW) == ""
    # Con el aviso anterior vigente (zonas de nivel 4): sus zonas y que el último no se pudo leer.
    rw, _, _ = ravines.parse(features(), NOW, SOURCE)
    base["ravine_warnings"] = rw.model_dump(mode="json")
    base["ravine_warnings_unread"] = "708 zonas sin nivel reconocible"
    held = ravine_line(Latest.model_validate(base), NOW)
    assert held.startswith("Quebradas (aviso de SENAMHI") and held.endswith("(el aviso de la última consulta no se pudo leer)")
    # Vencido: la línea de que no se pudo leer.
    assert ravine_line(Latest.model_validate(base), NOW + timedelta(days=2)).startswith("Quebradas: no se pudo leer el aviso")
