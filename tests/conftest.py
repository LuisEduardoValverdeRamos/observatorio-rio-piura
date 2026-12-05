"""Ningún test escribe en data/reportes/ ni usa las credenciales del Worker de este equipo."""

from __future__ import annotations

import pytest

from pipeline.sources import reportes


@pytest.fixture(autouse=True)
def isolate_reports(tmp_path, monkeypatch):
    monkeypatch.setattr(reportes, "REPORTES_DIR", tmp_path / "reportes-aislado")
    monkeypatch.delenv(reportes.ENV_URL, raising=False)
    monkeypatch.delenv(reportes.ENV_TOKEN, raising=False)
