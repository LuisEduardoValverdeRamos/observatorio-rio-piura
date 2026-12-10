"""Confianza en el dato: avisos que vuelven vacíos, sin consultar ningún servidor."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from pipeline import run
from tests.test_run import FakeClient

NOW = datetime(2026, 12, 9, 21, 57, tzinfo=UTC)

CHIRA_ROJO = {
    "num_aviso": 1880, "nom_estacion": "PTE. SIMÓN RODRÍGUEZ", "nivel": 3, "color_text": "ROJO",
    "titulo": "SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO CHIRA - ESTACIÓN PTE. SIMÓN RODRÍGUEZ",
    "fecha_hora": "2026-12-09T19:00:00Z", "peligro_nivel": "Probable desborde del río.", "recomendacion_nivel": "",
}


def wfs(*features: dict) -> FakeClient:
    return FakeClient({"geoserver": {"features": [{"properties": f} for f in features]}})


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def latest_from(result: tuple, generated: datetime, key: str = "hydro_warnings") -> dict:
    """Lo que la corrida deja en latest.json para la siguiente."""
    warnings, unconfirmed, confirmed = result
    return {
        "generated_at_utc": generated.isoformat(),
        key: [w.model_dump(mode="json") for w in warnings],
        f"{key}_unconfirmed": unconfirmed,
        f"{key}_confirmed_utc": confirmed.isoformat() if confirmed else None,
    }


def test_empty_answer_keeps_recent_warnings_until_a_second_empty_answer(tracker):
    first = run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW - timedelta(hours=1), tracker, {})
    assert [w.number for w in first[0]] == [1880] and first[1] is False and first[2] == NOW - timedelta(hours=1)

    second = run.fetch_hydro_warnings(wfs(), NOW, tracker, latest_from(first, NOW - timedelta(hours=1)))
    assert [w.number for w in second[0]] == [1880]
    assert second[1] is True and second[2] == NOW - timedelta(hours=1)
    status = tracker.items["senamhi_wfs_avisos"]
    assert status.ok and "sin confirmar" in status.detail and "9 dic, 15:57" in status.detail

    third = run.fetch_hydro_warnings(wfs(), NOW + timedelta(hours=1), tracker, latest_from(second, NOW))
    assert third[0] == [] and third[1] is False and third[2] == NOW - timedelta(hours=1)
    assert tracker.items["senamhi_wfs_avisos"].detail.startswith("0 avisos")


def test_answer_with_warnings_confirms_them_again(tracker):
    held = run.fetch_hydro_warnings(wfs(), NOW, tracker, latest_from(([], False, None), NOW))
    assert held == ([], False, None)
    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW, tracker, {}), NOW)
    previous["hydro_warnings_unconfirmed"] = True
    again = run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW + timedelta(hours=1), tracker, previous)
    assert again[1] is False and again[2] == NOW + timedelta(hours=1)


def test_old_confirmation_does_not_hold_the_list(tracker):
    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW - timedelta(hours=6), tracker, {}), NOW - timedelta(hours=1))
    result = run.fetch_hydro_warnings(wfs(), NOW, tracker, previous)
    assert result[0] == [] and result[1] is False


def test_previous_latest_without_the_new_fields_counts_as_confirmed_at_its_run(tracker):
    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW, tracker, {}), NOW - timedelta(hours=1))
    del previous["hydro_warnings_unconfirmed"], previous["hydro_warnings_confirmed_utc"]
    result = run.fetch_hydro_warnings(wfs(), NOW, tracker, previous)
    assert result[1] is True and result[2] == NOW - timedelta(hours=1)


def test_failed_query_keeps_the_list_and_its_marks(tracker):
    from pipeline.client import FetchError

    previous = latest_from(run.fetch_hydro_warnings(wfs(CHIRA_ROJO), NOW - timedelta(hours=2), tracker, {}), NOW - timedelta(hours=2))
    previous["hydro_warnings_unconfirmed"] = True
    result = run.fetch_hydro_warnings(FakeClient({"geoserver": FetchError("HTTP 503")}), NOW, tracker, previous)
    assert [w.number for w in result[0]] == [1880] and result[1] is True and result[2] == NOW - timedelta(hours=2)
    assert not tracker.items["senamhi_wfs_avisos"].ok


def test_weather_warnings_follow_the_same_rule(tracker):
    from pipeline.settings import load_config

    cfg = load_config()
    rain = {
        "id": 501, "number": 412, "title": "PRECIPITACIONES DE MODERADA A FUERTE INTENSIDAD", "description": "",
        "level": {"name": "Naranja", "code": 3}, "startDate": "", "endDate": "", "publicationDate": "",
    }

    def client(*items):
        return FakeClient({
            "/by-location": {"status": True, "data": {"weatherWarnings": list(items)}},
            "/risks/weather-warnings": {"status": True, "data": [{"id": w["id"], "status": "Vigente"} for w in items]},
        })

    first = run.fetch_weather_warnings(client(rain), cfg, NOW - timedelta(hours=1), tracker, {})
    assert [w.id for w in first[0]] == [501] and first[1] is False
    second = run.fetch_weather_warnings(client(), cfg, NOW, tracker, latest_from(first, NOW - timedelta(hours=1), "weather_warnings"))
    assert [w.id for w in second[0]] == [501] and second[1] is True
    third = run.fetch_weather_warnings(client(), cfg, NOW + timedelta(hours=1), tracker, latest_from(second, NOW, "weather_warnings"))
    assert third[0] == [] and third[1] is False
