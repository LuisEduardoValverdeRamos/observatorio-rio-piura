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


def test_si_no_se_puede_leer_dos_veces_seguidas_falla(tmp_path, capsys):
    # D77 (auditoría B2): antes lo decía en el registro sin fallar; ahora falla si la segunda lectura también falla.
    bad = tmp_path / "malo.json"
    bad.write_text("<html>", encoding="utf-8")
    no_field = tmp_path / "sin-campo.json"
    no_field.write_text("{}", encoding="utf-8")
    a_list = tmp_path / "lista.json"
    a_list.write_text("[]", encoding="utf-8")
    for path in (tmp_path / "no-existe.json", bad, no_field, a_list):
        assert vigilancia.main(["--archivo", str(path), "--pausa", "0"]) == 1
        out = capsys.readouterr().out.splitlines()
        assert out[0].startswith("::warning title=No se pudo leer latest.json::") and out[0].endswith("Segunda lectura en 0 s.")
        assert out[1].startswith("::error title=No se puede leer latest.json::") and "Falló dos veces seguidas" in out[1]


def test_si_la_segunda_lectura_responde_no_falla(tmp_path, monkeypatch, capsys):
    path = tmp_path / "latest.json"
    path.write_text("<html>", encoding="utf-8")
    # Entre la primera y la segunda lectura se publica el archivo bueno (un corte de unos segundos de GitHub Pages).
    monkeypatch.setattr(vigilancia.time, "sleep", lambda s: path.write_text(json.dumps({"generated_at_utc": GENERATED}), encoding="utf-8"))
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T18:00:00Z"]) == 0
    assert capsys.readouterr().out.splitlines()[-1].startswith("Al día:")


def test_archivo_ilegible_un_aviso_por_dia(tmp_path, capsys):
    path = str(tmp_path / "no-existe.json")
    now = "2026-12-10T19:50:00Z"
    # El aviso salió hace 23 horas: no se repite.
    assert vigilancia.main(["--archivo", path, "--pausa", "0", "--ahora", now, "--ultimo-aviso", "2026-12-09T20:50:00Z"]) == 0
    assert "no se repite antes de 24 horas" in capsys.readouterr().out
    # Hace 24 horas o más (o nunca): falla otra vez.
    assert vigilancia.main(["--archivo", path, "--pausa", "0", "--ahora", now, "--ultimo-aviso", "2026-12-09T19:50:00Z"]) == 1
    assert vigilancia.main(["--archivo", path, "--pausa", "0", "--ahora", now]) == 1


# ---------- SENAMHI no responde aunque el sitio se actualice (D63) ----------

def with_sources(generated: datetime, fetched: str | None, failing: tuple[str, ...] = ("senamhi_api_stations", "senamhi_api_hydrogram")) -> dict:
    """Un latest.json como el del 16-dic: el equipo publica cada hora y la API de caudales no responde."""
    sources = [
        {"source": "senamhi_api_stations", "ok": "senamhi_api_stations" not in failing, "last_success_utc": fetched},
        {"source": "senamhi_api_hydrogram", "ok": "senamhi_api_hydrogram" not in failing, "last_success_utc": fetched},
        {"source": "senamhi_wfs_avisos", "ok": True, "last_success_utc": generated.isoformat()},
    ]
    return {"generated_at_utc": generated.isoformat(), "sources": sources}


@pytest.mark.parametrize(("hours", "fails"), [(1.0, False), (1.99, False), (2.0, True), (11.0, True)])
def test_falla_si_los_caudales_no_responden_2_horas_aunque_el_sitio_se_actualice(hours, fails):
    now = T0 + timedelta(hours=hours)
    latest = with_sources(now - timedelta(minutes=30), GENERATED)
    failed, message = vigilancia.verdict(latest, now)
    assert failed is fails
    if fails:
        assert message.startswith("SENAMHI no responde: el sitio se actualizó hace 30 min, pero la última consulta de caudales que respondió es del 10-12-2026 12:20")
        assert "Fallan en la última corrida del equipo: senamhi_api_stations, senamhi_api_hydrogram." in message
    else:
        assert message.startswith("Al día: la última actualización tiene 30 min")
        assert message.endswith("; la última consulta de caudales, " + vigilancia.span(now - T0) + ".")


def test_sin_la_fuente_o_con_una_hora_ilegible_mira_solo_la_actualizacion():
    now = T0 + timedelta(hours=3)
    fresh = (now - timedelta(minutes=30)).isoformat()
    for latest in (
        {"generated_at_utc": fresh},
        {"generated_at_utc": fresh, "sources": None},
        {"generated_at_utc": fresh, "sources": [{"source": "senamhi_api_hydrogram", "ok": False, "last_success_utc": None}]},
        {"generated_at_utc": fresh, "sources": [{"source": "senamhi_api_hydrogram", "ok": False, "last_success_utc": "ayer"}]},
        {"generated_at_utc": fresh, "sources": ["senamhi_api_hydrogram"]},
    ):
        assert vigilancia.verdict(latest, now) == (False, f"Al día: la última actualización tiene 30 min ({vigilancia.lima(now - timedelta(minutes=30))}, hora de Perú).")


def test_un_solo_aviso_si_senamhi_cae_y_despues_se_apaga_el_equipo():
    """El 15 y 16-dic: SENAMHI dejó de responder a las 19:20 (00:20Z), el laptop siguió publicando hasta las 21:21 y
    se durmió hasta las 06:17. Es un solo corte del dato de los ríos: un correo, a las 2 horas de la última consulta
    que respondió, y ninguno al apagarse el equipo ni al volver con SENAMHI todavía caído."""
    fetched = datetime(2026, 12, 15, 23, 20, 9, tzinfo=timezone.utc)
    sleep, wake = datetime(2026, 12, 16, 2, 21, tzinfo=timezone.utc), datetime(2026, 12, 16, 11, 22, tzinfo=timezone.utc)
    alert = None
    failures = []
    for h in range(14):
        run_at = datetime(2026, 12, 15, 23, 50, tzinfo=timezone.utc) + timedelta(hours=h)
        published = run_at - timedelta(minutes=30)
        generated = published if published <= sleep else (wake if run_at >= wake else sleep)
        failed, message = vigilancia.verdict(with_sources(generated, fetched.isoformat()), run_at, alert)
        if failed:
            failures.append((run_at, message))
            alert = run_at
    assert [t for t, _ in failures] == [datetime(2026, 12, 16, 1, 50, tzinfo=timezone.utc)]
    assert failures[0][1].startswith("SENAMHI no responde")


def test_si_el_equipo_se_apaga_primero_el_aviso_es_del_sitio():
    generated = T0
    latest = with_sources(generated, GENERATED, failing=())
    failed, message = vigilancia.verdict(latest, T0 + timedelta(hours=2, minutes=30))
    assert failed
    assert message.startswith("El sitio no se actualiza hace 2 h 30 min")


def test_main_titulo_del_aviso_de_senamhi(tmp_path, capsys):
    path = tmp_path / "latest.json"
    path.write_text(json.dumps(with_sources(datetime(2026, 12, 10, 19, 20, tzinfo=timezone.utc), GENERATED)), encoding="utf-8")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T19:50:00Z"]) == 1
    assert capsys.readouterr().out.startswith("::error title=SENAMHI no responde::SENAMHI no responde: el sitio se actualizó hace 30 min")
    assert vigilancia.main(["--archivo", str(path), "--ahora", "2026-12-10T20:50:00Z", "--ultimo-aviso", "2026-12-10T19:50:30Z"]) == 0
    assert capsys.readouterr().out.startswith("Los caudales siguen sin actualizarse: 3 h 29 min desde el 10-12-2026 12:20")
