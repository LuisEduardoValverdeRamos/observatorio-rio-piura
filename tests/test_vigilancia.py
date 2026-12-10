"""Vigilancia del sitio publicado (pipeline/vigilancia.py): falla una vez por corte de 2 horas o más."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest

from pipeline import vigilancia

GENERATED = "2026-12-10T17:20:09Z"
T0 = datetime(2026, 12, 10, 17, 20, 9, tzinfo=timezone.utc)


@pytest.mark.parametrize(
    ("hours", "fails"),
    [(-0.1, False), (0.5, False), (1.5, False), (1.99, False), (2.0, True), (2.5, True), (3.0, True), (8.0, True)],
)
def test_falla_desde_2_horas_si_el_corte_no_se_aviso(hours, fails):
    failed, message = vigilancia.verdict({"generated_at_utc": GENERATED}, T0 + timedelta(hours=hours))
    assert failed is fails
    assert message


def test_no_repite_el_aviso_del_mismo_corte_pero_si_el_de_otro():
    latest = {"generated_at_utc": GENERATED}
    now = T0 + timedelta(hours=5)
    # El aviso de este corte salió a las 2 h 30 min: no se repite.
    assert vigilancia.verdict(latest, now, T0 + timedelta(hours=2, minutes=30))[0] is False
    # El último aviso fue de un corte anterior (antes de que este cumpliera 2 horas): se avisa.
    assert vigilancia.verdict(latest, now, T0 + timedelta(hours=1))[0] is True
    assert vigilancia.verdict(latest, now, T0 - timedelta(days=2))[0] is True


def test_mensaje_claro_con_la_hora_de_peru():
    failed, message = vigilancia.verdict({"generated_at_utc": GENERATED}, T0 + timedelta(hours=2, minutes=30))
    assert failed
    assert message.startswith("El sitio no se actualiza hace 2 h 30 min: la última actualización de latest.json es del 10-12-2026 12:20, hora de Perú.")
    assert "actualizar_local.ps1" in message


def test_un_aviso_por_corte_aunque_github_atrase_u_omita_corridas():
    """Corridas cada hora con atrasos irregulares y una omitida: un corte da una sola falla, sea cual sea el
    minuto del corte (la revisión del 10-dic mostró que la ventana de 2 a 3 horas podía no avisar)."""
    delays = [0, 35, 5, None, 50, 10, 0, 45, 20, 0]  # None: GitHub omitió esa corrida
    for last_minute in range(0, 60, 5):
        last = datetime(2026, 12, 10, 10, last_minute, tzinfo=timezone.utc)
        alert = None
        failures = []
        for h, delay in zip(range(10, 20), delays):
            if delay is None:
                continue
            run_at = datetime(2026, 12, 10, h, 50, tzinfo=timezone.utc) + timedelta(minutes=delay)
            if vigilancia.verdict({"generated_at_utc": last.isoformat()}, run_at, alert)[0]:
                failures.append(run_at)
                alert = run_at
        assert len(failures) == 1, (last_minute, failures)


def test_main_con_archivo(tmp_path, capsys):
    path = tmp_path / "latest.json"
    path.write_text(json.dumps({"generated_at_utc": GENERATED}), encoding="utf-8")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T18:00:00Z"]) == 0
    assert capsys.readouterr().out.startswith("Al día: la última actualización tiene 39 min")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T19:50:00Z"]) == 1
    assert capsys.readouterr().out.startswith("::error title=Sitio desactualizado::El sitio no se actualiza hace 2 h 29 min")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T21:50:00Z", "--ultimo-aviso", "2026-12-10T19:50:30Z"]) == 0
    assert capsys.readouterr().out.startswith("Sigue sin actualizarse")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T21:50:00Z", "--ultimo-aviso", "null"]) == 1


def test_si_no_se_puede_leer_no_falla(tmp_path, capsys):
    assert vigilancia.main(["--archivo", str(tmp_path / "no-existe.json")]) == 0
    assert capsys.readouterr().out.startswith("::warning title=No se pudo leer latest.json::")
    bad = tmp_path / "malo.json"
    bad.write_text("<html>", encoding="utf-8")
    assert vigilancia.main(["--archivo", str(bad)]) == 0
    no_field = tmp_path / "sin-campo.json"
    no_field.write_text("{}", encoding="utf-8")
    assert vigilancia.main(["--archivo", str(no_field)]) == 0
