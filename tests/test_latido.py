"""Latido para Healthchecks.io (D78, pipeline/latido.py): solo con la última consulta de caudales de menos de 2 horas, sin
dirección no hace nada y nunca hace fallar la corrida."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

from pipeline import latido

NOW = datetime(2026, 12, 21, 15, 25, tzinfo=UTC)
URL = "https://hc-ping.com/0000-prueba"


def status(path, minutes_ago: float | None, source: str = "senamhi_api_hydrogram"):
    when = None if minutes_ago is None else (NOW - timedelta(minutes=minutes_ago)).isoformat().replace("+00:00", "Z")
    path.write_text(json.dumps({"sources": [{"source": source, "ok": True, "last_success_utc": when}]}), encoding="utf-8")
    return path


def run(tmp_path, minutes_ago, env=None, url_file=None):
    sent = []
    code = latido.main(NOW, env if env is not None else {latido.ENV_URL: URL}, status(tmp_path / "status.json", minutes_ago),
                       url_file or tmp_path / "no-hay.url", lambda url, text: sent.append((url, text)))
    return code, sent


def test_latido_con_caudales_al_dia(tmp_path):
    code, sent = run(tmp_path, 5)
    assert code == 0 and sent == [(URL, "Datos subidos; última consulta de caudales hace 5 min.")]


def test_sin_latido_si_senamhi_no_responde_hace_2_horas(tmp_path):
    # Como vigilancia.py: 2 horas o más sin respuesta de caudales. Va a /log, que no cambia el estado en Healthchecks.
    assert run(tmp_path, 119)[1][0][0] == URL
    code, sent = run(tmp_path, 120)
    assert code == 0 and sent[0][0] == URL + "/log" and "hace 120 min: SENAMHI no responde" in sent[0][1]
    code, sent = run(tmp_path, None)
    assert sent[0][0] == URL + "/log" and "No se sabe" in sent[0][1]


def test_status_ilegible_no_da_latido(tmp_path):
    bad = tmp_path / "status.json"
    bad.write_text("<html>", encoding="utf-8")
    sent = []
    assert latido.main(NOW, {latido.ENV_URL: URL}, bad, tmp_path / "x.url", lambda u, t: sent.append(u)) == 0
    assert sent == [URL + "/log"]


def test_sin_direccion_no_hace_nada(tmp_path, capsys):
    code, sent = run(tmp_path, 5, env={})
    assert code == 0 and sent == [] and "sin dirección" in capsys.readouterr().out
    # Una dirección que no es https no cuenta.
    assert run(tmp_path, 5, env={latido.ENV_URL: "http://hc-ping.com/x"})[1] == []


def test_direccion_desde_el_archivo_fuera_de_git(tmp_path):
    url_file = tmp_path / "healthchecks.url"
    url_file.write_text(URL + "\n", encoding="utf-8")
    assert run(tmp_path, 5, env={}, url_file=url_file)[1][0][0] == URL
    # La variable de entorno manda sobre el archivo.
    assert run(tmp_path, 5, env={latido.ENV_URL: URL + "-env"}, url_file=url_file)[1][0][0] == URL + "-env"


def test_un_error_de_red_no_hace_fallar_la_corrida(tmp_path, capsys):
    def down(url, text):
        raise OSError("sin red")

    assert latido.main(NOW, {latido.ENV_URL: URL}, status(tmp_path / "status.json", 5), tmp_path / "x.url", down) == 0
    assert "no se pudo avisar a Healthchecks: sin red" in capsys.readouterr().out


def test_la_direccion_no_va_en_el_repositorio():
    ignored = (latido.URL_FILE.parents[2] / ".gitignore").read_text(encoding="utf-8")
    assert "data/cache/*.url" in ignored
    for name in ("actualizar_local.ps1", "actualizar_local.sh"):
        script = (latido.URL_FILE.parents[2] / "pipeline" / name).read_text(encoding="utf-8")
        assert "-m pipeline.latido" in script and "hc-ping.com" not in script, name
