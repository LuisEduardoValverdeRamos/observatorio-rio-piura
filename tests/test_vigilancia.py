"""Vigilancia del sitio publicado (pipeline/vigilancia.py): falla solo entre 2 y 3 horas sin actualizar."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest

from pipeline import vigilancia

GENERATED = "2026-12-10T17:20:09Z"
T0 = datetime(2026, 12, 10, 17, 20, 9, tzinfo=timezone.utc)


@pytest.mark.parametrize(
    ("hours", "fails"),
    [(-0.1, False), (0.5, False), (1.5, False), (1.99, False), (2.0, True), (2.5, True), (2.99, True), (3.0, False), (8.0, False)],
)
def test_falla_solo_entre_2_y_3_horas(hours, fails):
    failed, message = vigilancia.verdict({"generated_at_utc": GENERATED}, T0 + timedelta(hours=hours))
    assert failed is fails
    assert message


def test_mensaje_claro_con_la_hora_de_peru():
    failed, message = vigilancia.verdict({"generated_at_utc": GENERATED}, T0 + timedelta(hours=2, minutes=30))
    assert failed
    assert message.startswith("El sitio no se actualiza hace 2 h 30 min: la última actualización de latest.json es del 10-12-2026 12:20, hora de Perú.")
    assert "actualizar_local.ps1" in message


def test_una_corrida_por_hora_avisa_una_sola_vez():
    """Con corridas en el minuto 50 de cada hora, un corte da una sola falla, sea cual sea el minuto del corte."""
    for last_minute in range(0, 60, 5):
        last = datetime(2026, 12, 10, 10, last_minute, tzinfo=timezone.utc)
        runs = [datetime(2026, 12, 10, h, 50, tzinfo=timezone.utc) for h in range(10, 20)]
        failures = [r for r in runs if vigilancia.verdict({"generated_at_utc": last.isoformat()}, r)[0]]
        assert len(failures) == 1, (last_minute, failures)


def test_main_con_archivo(tmp_path, capsys):
    path = tmp_path / "latest.json"
    path.write_text(json.dumps({"generated_at_utc": GENERATED}), encoding="utf-8")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T18:00:00Z"]) == 0
    assert capsys.readouterr().out.startswith("Al día: la última actualización tiene 39 min")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T19:50:00Z"]) == 1
    assert capsys.readouterr().out.startswith("::error title=Sitio desactualizado::El sitio no se actualiza hace 2 h 29 min")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T21:50:00Z"]) == 0


def test_si_no_se_puede_leer_no_falla(tmp_path, capsys):
    assert vigilancia.main(["--archivo", str(tmp_path / "no-existe.json")]) == 0
    assert capsys.readouterr().out.startswith("::warning title=No se pudo leer latest.json::")
    bad = tmp_path / "malo.json"
    bad.write_text("<html>", encoding="utf-8")
    assert vigilancia.main(["--archivo", str(bad)]) == 0
    no_field = tmp_path / "sin-campo.json"
    no_field.write_text("{}", encoding="utf-8")
    assert vigilancia.main(["--archivo", str(no_field)]) == 0
