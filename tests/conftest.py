"""Ningún test escribe en data/reportes/ ni en data/quebradas.json, ni usa las credenciales del Worker de este equipo."""

from __future__ import annotations

import pytest

from pipeline import run
from pipeline.sources import reportes


@pytest.fixture(autouse=True)
def isolate_reports(tmp_path, monkeypatch):
    monkeypatch.setattr(reportes, "REPORTES_DIR", tmp_path / "reportes-aislado")
    monkeypatch.delenv(reportes.ENV_URL, raising=False)
    monkeypatch.delenv(reportes.ENV_TOKEN, raising=False)


@pytest.fixture(autouse=True)
def isolate_ravine_places(tmp_path, monkeypatch):
    """D75: fetch_ravine_warnings escribe data/quebradas.json; en las pruebas, en una carpeta temporal."""
    monkeypatch.setattr(run, "RAVINE_PLACES_PATH", tmp_path / "quebradas-aislado.json")
