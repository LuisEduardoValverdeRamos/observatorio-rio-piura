"""D99: la actualización cada hora desde GitHub con el relevo de Cloudflare hacia la API de SENAMHI. La base de la API se
cambia por variable (SENAMHI_API_BASE) y la clave (RELEVO_CLAVE) va solo a las consultas al relevo; la dirección del
relevo no sale en lo que se publica (data/status.json); la regla de los 30 minutos (GitHub) y los 45 (el equipo del
autor, de respaldo); el commit de data/ solo si algo cambió; y el flujo «Actualizar datos». Las rutas que el relevo
acepta y rechaza se prueban en relevo/test/relevo.test.js."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
import yaml

from pipeline import client, frescura

ROOT = Path(__file__).resolve().parent.parent
RELAY = "https://relevo-senamhi.ejemplo.workers.dev/api"
PUBLIC = "https://servicios.senamhi.gob.pe/api"


def run_py(code: str, **env: str) -> str:
    """Un fragmento de Python con estas variables de entorno (la base se lee al importar pipeline.settings)."""
    base = {k: v for k, v in os.environ.items() if k not in ("SENAMHI_API_BASE", "RELEVO_CLAVE")}
    out = subprocess.run([sys.executable, "-c", code], cwd=ROOT, env={**base, **env}, capture_output=True, text=True, check=True)
    return out.stdout.strip()


# ---------- La base de la API, por variable ----------

def test_the_api_base_comes_from_an_environment_variable():
    show = "from pipeline import settings, client; print(settings.SENAMHI_API, client.RELAY)"
    assert run_py(show) == f"{PUBLIC} False"
    assert run_py(show, SENAMHI_API_BASE=RELAY + "/") == f"{RELAY} True"
    # Las rutas del pipeline se arman sobre la base.
    assert run_py("from pipeline.sources import senamhi_api; print(senamhi_api.HYDRO)", SENAMHI_API_BASE=RELAY) == f"{RELAY}/hydrology"
    # Vacía, directo.
    assert run_py(show, SENAMHI_API_BASE="  ") == f"{PUBLIC} False"


def test_the_key_goes_only_to_the_relay(monkeypatch):
    monkeypatch.setenv("RELEVO_CLAVE", "clave")
    assert client.relay_headers(f"{RELAY}/hydrology/stations", RELAY) == {"X-Relevo-Clave": "clave"}
    for url in ("https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows", "https://servicios.regionpiura.gob.pe/datosh/csv/2026-12-24",
                f"{PUBLIC}/hydrology/stations", "https://relevo-senamhi.ejemplo.workers.dev/otra"):
        assert client.relay_headers(url, RELAY) == {}, url
    # Sin relevo (la base es la pública) o sin clave, nunca.
    assert client.relay_headers(f"{PUBLIC}/hydrology/stations", PUBLIC) == {}
    monkeypatch.delenv("RELEVO_CLAVE")
    assert client.relay_headers(f"{RELAY}/hydrology/stations", RELAY) == {}


def test_the_relay_address_is_not_published():
    text = f"{RELAY}/hydrology/stations: HTTPSConnectionPool(host='relevo-senamhi.ejemplo.workers.dev', port=443): Max retries"
    shown = client.public_text(text, RELAY)
    assert "workers.dev" not in shown and shown.startswith(f"{PUBLIC}/hydrology/stations: ") and "host='servicios.senamhi.gob.pe'" in shown
    assert client.public_text(text, PUBLIC) == text
    # En una corrida con el relevo, el error que va a status.json y el corte por servidor dicen SENAMHI.
    code = (
        "from pipeline import run, client\n"
        "from datetime import datetime, UTC\n"
        "t = run.SourceTracker(datetime(2026, 12, 26, tzinfo=UTC))\n"
        "t.record('senamhi_api_stations', False, client.SENAMHI_API + '/hydrology/stations: HTTP 503')\n"
        "c = client.Client(); host = client.urlsplit(client.SENAMHI_API).netloc; c._failures[host] = 9\n"
        "try:\n    c.get_json(client.SENAMHI_API + '/hydrology/stations')\nexcept client.FetchError as e:\n    print(e)\n"
        "print(t.items['senamhi_api_stations'].error)"
    )
    out = run_py(code, SENAMHI_API_BASE=RELAY)
    assert "workers.dev" not in out and "servicios.senamhi.gob.pe no responde en esta corrida" in out and f"{PUBLIC}/hydrology/stations: HTTP 503" in out


# ---------- La regla de los 30 y 45 minutos ----------

NOW = datetime(2026, 12, 26, 20, 20, tzinfo=UTC)


def latest_at(minutes: float) -> dict:
    return {"generated_at_utc": (NOW - timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")}


def test_github_runs_from_30_minutes_and_the_laptop_from_45():
    # GitHub (minuto 20): con latest.json de menos de 30 minutos, no hace nada.
    assert not frescura.should_update(latest_at(29.5), NOW, 30)
    assert frescura.should_update(latest_at(30), NOW, 30) and frescura.should_update(latest_at(60), NOW, 30)
    # El equipo del autor (minuto 50): solo con más de 45. Con GitHub al día (actualizó a los 20), a los 50 hay 30 min.
    assert not frescura.should_update(latest_at(30), NOW, 45)
    assert frescura.should_update(latest_at(75), NOW, 45)
    # Sin latest.json o sin hora, se actualiza.
    assert frescura.should_update(None, NOW, 30) and frescura.should_update({"generated_at_utc": "no"}, NOW, 45)


def test_the_freshness_command_exit_codes(tmp_path):
    p = tmp_path / "latest.json"
    now = datetime.now(UTC)
    p.write_text(json.dumps({"generated_at_utc": (now - timedelta(minutes=10)).isoformat()}), encoding="utf-8")
    assert frescura.main(["--minimo", "30", "--latest", str(p)]) == 1
    p.write_text(json.dumps({"generated_at_utc": (now - timedelta(minutes=50)).isoformat()}), encoding="utf-8")
    assert frescura.main(["--minimo", "30", "--latest", str(p)]) == 0
    assert frescura.main(["--minimo", "45", "--latest", str(p)]) == 0
    assert frescura.main(["--minimo", "45", "--latest", str(tmp_path / "no-existe.json")]) == 0


# ---------- El commit de data/ ----------

@pytest.mark.skipif(not shutil.which("bash") or not shutil.which("git"), reason="necesita bash y git")
def test_no_commit_when_nothing_changed(tmp_path):
    repo = tmp_path / "repo"
    (repo / "data").mkdir(parents=True)
    (repo / "pipeline").mkdir()
    shutil.copy(ROOT / "pipeline" / "subir_datos.sh", repo / "pipeline" / "subir_datos.sh")
    git = lambda *a: subprocess.run(["git", *a], cwd=repo, capture_output=True, text=True, check=True).stdout  # noqa: E731
    git("init", "-q")
    git("config", "user.email", "prueba@ejemplo")
    git("config", "user.name", "Prueba")
    (repo / "data" / "latest.json").write_text("{}", encoding="utf-8")
    (repo / "data" / "schema.md").write_text("esquema", encoding="utf-8")
    git("add", ".")
    git("commit", "-q", "-m", "inicio")
    env = {**os.environ, "SUBIR_SIN_PUSH": "1", "GITHUB_OUTPUT": str(tmp_path / "out.txt")}
    sh = lambda: subprocess.run(["bash", "pipeline/subir_datos.sh"], cwd=repo, env=env, capture_output=True, text=True, check=True).stdout  # noqa: E731
    # Sin cambios: no hay commit.
    assert "Sin cambios en data/" in sh()
    assert git("rev-list", "--count", "HEAD").strip() == "1"
    # Un cambio en schema.md no cuenta (queda fuera, como en la tarea del equipo del autor).
    (repo / "data" / "schema.md").write_text("otro", encoding="utf-8")
    assert "Sin cambios en data/" in sh()
    # Un cambio en data/: un commit con el mensaje de siempre, solo con data/.
    (repo / "data" / "latest.json").write_text('{"a": 1}', encoding="utf-8")
    sh()
    assert git("rev-list", "--count", "HEAD").strip() == "2"
    assert git("log", "-1", "--format=%s").startswith("Actualizar datos 20")
    assert git("show", "--name-only", "--format=", "HEAD").split() == ["data/latest.json"]
    assert "subido=no" in (tmp_path / "out.txt").read_text(encoding="utf-8")


# ---------- El flujo y la tarea de respaldo ----------

def test_the_workflow_runs_hourly_alone_with_the_relay_and_publishes():
    wf = yaml.safe_load((ROOT / ".github" / "workflows" / "actualizar.yml").read_text(encoding="utf-8"))
    on = wf.get("on", wf.get(True))
    assert on["schedule"] == [{"cron": "20 * * * *"}] and "workflow_dispatch" in on
    assert wf["concurrency"] == {"group": "actualizar-datos", "cancel-in-progress": False}
    job = wf["jobs"]["actualizar"]
    assert job["timeout-minutes"] == 10 and job["permissions"] == {"contents": "write", "actions": "write"}
    steps = {s.get("name", ""): s for s in job["steps"]}
    assert "--minimo 30" in steps["¿Hay que actualizar? (latest.json de 30 minutos o más)"]["run"]
    pipe = steps["Pipeline, con la API de SENAMHI por el relevo"]
    assert pipe["env"] == {"SENAMHI_API_BASE": "${{ secrets.RELEVO_URL }}/api", "RELEVO_CLAVE": "${{ secrets.RELEVO_CLAVE }}"}
    assert "bash pipeline/subir_datos.sh" in steps["Commit y push de data/"]["run"]
    pub = steps["Publicar el sitio"]
    assert pub["if"] == "steps.subir.outputs.subido == 'si'" and "gh workflow run fetch.yml" in pub["run"]
    # La publicación acepta workflow_dispatch.
    fetch = yaml.safe_load((ROOT / ".github" / "workflows" / "fetch.yml").read_text(encoding="utf-8"))
    assert "workflow_dispatch" in fetch.get("on", fetch.get(True))
    # Ni la dirección ni la clave del relevo en el repositorio.
    for path in [ROOT / ".github" / "workflows" / "actualizar.yml", ROOT / "relevo" / "wrangler.toml", ROOT / "relevo" / "src" / "index.js"]:
        assert "observatorio-rio-piura.workers.dev" not in path.read_text(encoding="utf-8")


def test_the_laptop_is_the_backup_at_minute_50_with_45_minutes():
    ps = (ROOT / "pipeline" / "actualizar_local.ps1").read_text(encoding="utf-8")
    assert "python -m pipeline.frescura --minimo 45" in ps
    assert ps.index("pipeline.frescura --minimo 45") < ps.index('python pipeline\\run.py')
    assert "-Minute 50" in ps and "-Minute 20" not in ps
    # Sin relevo: el equipo del autor consulta a SENAMHI directo.
    assert "SENAMHI_API_BASE" not in ps and "RELEVO" not in ps
