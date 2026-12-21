"""D76 (auditoría B3): la serie de SENAMHI tiene que ser de la estación, la variable y la unidad pedidas. Si no, error:
la estación conserva su último dato y la fuente senamhi_api_hydrogram queda marcada."""

from __future__ import annotations

import functools
import json
from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path

import pytest

from pipeline import run
from pipeline.settings import load_config
from pipeline.transform import history
from pipeline.transform.normalize import ResponseMismatch, check_hydrogram, readings_from_hydrogram
from pipeline.models import Thresholds

FIXTURES = Path(__file__).parent / "fixtures"
PAYLOAD = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
NOW = datetime(2026, 11, 28, 21, 20, tzinfo=UTC)
CITY = next(s for s in load_config().stations if s.code == "210503")


def _with(**changes) -> dict:
    payload = deepcopy(PAYLOAD)
    for key, value in changes.items():
        if key == "code":
            payload["station"]["code"] = value
        elif value is None:
            payload.pop(key)
        else:
            payload[key] = value
    return payload


def test_la_serie_de_lo_pedido_pasa():
    check_hydrogram(PAYLOAD, CITY)
    assert readings_from_hydrogram(PAYLOAD, CITY, Thresholds(), NOW)


@pytest.mark.parametrize(("changes", "message"), [
    ({"code": "47E0415A"}, "se pidió 210503, FLOW, m3/s y llegó 47E0415A, FLOW, m3/s"),
    ({"variable": "LEVEL"}, "se pidió 210503, FLOW, m3/s y llegó 210503, LEVEL, m3/s"),
    ({"unit": "m"}, "se pidió 210503, FLOW, m3/s y llegó 210503, FLOW, m"),
    ({"unit": None}, "se pidió 210503, FLOW, m3/s y llegó 210503, FLOW, sin dato"),
])
def test_otra_estacion_variable_o_unidad_es_error(changes, message):
    with pytest.raises(ResponseMismatch, match=message):
        check_hydrogram(_with(**changes), CITY)
    with pytest.raises(ResponseMismatch):
        readings_from_hydrogram(_with(**changes), CITY, Thresholds(), NOW)


class Client:
    def __init__(self, answers: dict[str, dict]) -> None:
        self.answers = answers

    def get_json(self, url, params=None):
        for fragment, answer in self.answers.items():
            if fragment in url:
                return {"status": True, "data": answer}
        raise AssertionError(url)


def test_la_estacion_conserva_su_ultimo_dato_y_la_fuente_queda_marcada(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(history, "load_series", functools.partial(history.load_series, root=tmp_path / "h"))
    monkeypatch.setattr(history, "upsert", functools.partial(history.upsert, root=tmp_path / "h"))
    cfg = load_config()
    cfg.stations = [CITY]
    # Primera hora: la serie de Puente Eguiguren, como se pidió.
    first = run.SourceTracker(NOW)
    before = run.fetch_stations(Client({"/hydrogram": PAYLOAD, "/hydrology/stations": []}), cfg, NOW, {}, first, False, [], [])[0]
    assert first.items["senamhi_api_hydrogram"].ok and before.value is not None
    # Una hora después llega la de Ñácara con otros valores y umbrales: no entra.
    later = NOW.replace(hour=22)
    other = _with(code="47E0415A")
    other["thresholds"] = {"yellow": 10.0, "orange": 20.0, "red": 30.0}
    for row in other["hourly"]:
        row["value"] = 1.0
    tracker = run.SourceTracker(later)
    prev = {"210503": {**before.model_dump(mode="json"), "thresholds_source": "api"}}
    after = run.fetch_stations(Client({"/hydrogram": other, "/hydrology/stations": []}), cfg, later, prev, tracker, False, [], [])[0]
    assert after.value == before.value and after.time_local == before.time_local and after.from_cache
    assert after.thresholds.red == before.thresholds.red
    status = tracker.items["senamhi_api_hydrogram"]
    assert not status.ok
    assert status.error == "210503 (no es de lo pedido: se pidió 210503, FLOW, m3/s y llegó 47E0415A, FLOW, m3/s)"
    # SENAMHI respondió: su hora cuenta como respuesta (no se vuelve a consultar antes de tiempo ni avisa la vigilancia).
    assert status.last_success_utc == later
