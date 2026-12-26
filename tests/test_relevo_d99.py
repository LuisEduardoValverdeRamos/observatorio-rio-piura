"""D99: la actualización cada hora desde GitHub con el relevo de Cloudflare hacia la API de SENAMHI. La base de la API se
cambia por variable (SENAMHI_API_BASE) y la clave (RELEVO_CLAVE) va solo a las consultas al relevo; la dirección del
relevo no sale en lo que se publica (data/status.json); la regla de los 20 minutos (GitHub; 30 hasta D100) y los 45 (el equipo del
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
    # Vacía o mal escrita (el secreto vacío da «/api»; sin https://), directo.
    for bad in ("  ", "/api", "relevo.ejemplo.workers.dev/api", "http://relevo.ejemplo.workers.dev/api"):
        assert run_py(show, SENAMHI_API_BASE=bad) == f"{PUBLIC} False", bad
    # Sin servidor, public_text no toca el texto.
    assert client.public_text("algo", "/api") == "algo"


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


def with_flow(latest: dict, minutes: float | None) -> dict:
    stamp = None if minutes is None else (NOW - timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")
    return {**latest, "sources": [{"source": "pechp_csv", "last_success_utc": latest["generated_at_utc"]},
                                  {"source": "senamhi_api_hydrogram", "ok": stamp is not None, "last_success_utc": stamp}]}


def test_github_runs_from_20_minutes_and_the_laptop_from_45():
    # GitHub (minuto 20): con latest.json de menos de 20 minutos (30 hasta D100), no hace nada.
    assert not frescura.should_update(latest_at(19.5), NOW, 20)
    assert frescura.should_update(latest_at(20), NOW, 20) and frescura.should_update(latest_at(28), NOW, 20)
    # El equipo del autor (minuto 50): solo con más de 45. Con GitHub al día (actualizó a los 20), a los 50 hay 30 min.
    assert not frescura.should_update(latest_at(30), NOW, 45)
    assert frescura.should_update(latest_at(75), NOW, 45)
    # Sin latest.json o sin hora, se actualiza; una hora en el futuro, también; sin zona, es UTC.
    assert frescura.should_update(None, NOW, 30) and frescura.should_update({"generated_at_utc": "no"}, NOW, 45)
    assert frescura.should_update(latest_at(-10), NOW, 45)
    assert not frescura.should_update({"generated_at_utc": (NOW - timedelta(minutes=10)).replace(tzinfo=None).isoformat()}, NOW, 30)


def test_the_backup_runs_when_github_wrote_without_flows():
    # Revisión de D99: si el relevo falla, GitHub escribe latest.json cada hora, pero sin caudales nuevos: el respaldo
    # entra cuando la última consulta de caudales que respondió tiene 45 minutos o más.
    assert not frescura.should_update(with_flow(latest_at(30), 30), NOW, 45)
    assert frescura.should_update(with_flow(latest_at(30), 90), NOW, 45)
    # GitHub, igual: con caudales de hace 70 minutos, corre aunque latest.json tenga 20.
    assert frescura.should_update(with_flow(latest_at(20), 70), NOW, 30)
    # Sin la fuente de caudales en latest.json (o sin hora de éxito), solo cuenta latest.json.
    assert not frescura.should_update(with_flow(latest_at(20), None), NOW, 30)


def test_the_freshness_command_exit_codes(tmp_path):
    p = tmp_path / "latest.json"
    now = datetime.now(UTC)
    p.write_text(json.dumps({"generated_at_utc": (now - timedelta(minutes=10)).isoformat()}), encoding="utf-8")
    # Código 3: datos recientes (otro código, un error, cuenta como «actualizar» para quien llama).
    assert frescura.main(["--minimo", "30", "--latest", str(p)]) == frescura.FRESH == 3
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


@pytest.mark.skipif(not shutil.which("bash") or not shutil.which("git"), reason="necesita bash y git")
def test_another_machine_already_pushed_data_is_not_an_error(tmp_path):
    """Revisión de D99: si el equipo del autor subió datos de la misma hora, el push de GitHub choca; no es un error (valen
    los suyos), y un push de código de por medio se resuelve trayendo main."""
    remote, a, b = tmp_path / "remoto.git", tmp_path / "github", tmp_path / "laptop"
    run = lambda cwd, *args: subprocess.run(list(args), cwd=cwd, capture_output=True, text=True, check=True).stdout  # noqa: E731
    run(tmp_path, "git", "init", "-q", "--bare", "-b", "main", str(remote))
    run(tmp_path, "git", "clone", "-q", str(remote), str(a))
    for repo in (a,):
        run(repo, "git", "config", "user.email", "p@e")
        run(repo, "git", "config", "user.name", "P")
    (a / "data").mkdir()
    (a / "pipeline").mkdir()
    shutil.copy(ROOT / "pipeline" / "subir_datos.sh", a / "pipeline" / "subir_datos.sh")
    (a / "data" / "latest.json").write_text("{}", encoding="utf-8")
    run(a, "git", "add", ".")
    run(a, "git", "commit", "-q", "-m", "inicio")
    run(a, "git", "push", "-q", "-u", "origin", "main")
    run(tmp_path, "git", "clone", "-q", str(remote), str(b))
    run(b, "git", "config", "user.email", "l@e")
    run(b, "git", "config", "user.name", "L")
    # El laptop sube datos de la hora.
    (b / "data" / "latest.json").write_text('{"de": "laptop"}', encoding="utf-8")
    run(b, "git", "commit", "-q", "-am", "Actualizar datos (laptop)")
    run(b, "git", "push", "-q")
    # GitHub escribió los suyos y choca al subir: termina bien, sin subir.
    (a / "data" / "latest.json").write_text('{"de": "github"}', encoding="utf-8")
    out = tmp_path / "out.txt"
    res = subprocess.run(["bash", "pipeline/subir_datos.sh"], cwd=a, env={**os.environ, "GITHUB_OUTPUT": str(out)}, capture_output=True, text=True, encoding="utf-8")
    assert res.returncode == 0, res.stdout + res.stderr
    assert "Otro equipo ya subió datos" in res.stdout and "subido=no" in out.read_text(encoding="utf-8")
    assert run(b, "git", "ls-remote", str(remote), "main").split()[0] == run(b, "git", "rev-parse", "HEAD").strip()


# ---------- D100: laptop a los 50, GitHub a los 20, laptop a los 50 ----------

def _minimum(text: str) -> float:
    import re
    return float(re.search(r"pipeline\.frescura --minimo (\d+)", text).group(1))


def simulate(github_min: float, github_force: bool, laptop_min: float, hours: int = 3) -> list[str]:
    """Quién escribe en cada turno, empezando por el laptop a las 15:50 (hora de Perú; 20:50 UTC): el laptop a los 50,
    GitHub a los 20. Una corrida que escribe deja los caudales al minuto siguiente y latest.json a los 2 minutos. GitHub
    pasa por frescura y luego por run.py, que sin --force no consulta si los caudales tienen menos de MIN_FETCH_INTERVAL."""
    from pipeline.run import minutes_since_last_fetch
    from pipeline.settings import MIN_FETCH_INTERVAL

    stamp = lambda t: t.isoformat().replace("+00:00", "Z")  # noqa: E731
    start = datetime(2026, 12, 26, 20, 50, tzinfo=UTC)
    latest = {"generated_at_utc": stamp(start - timedelta(hours=2))}  # datos viejos: el laptop entra
    log = []
    for i in range(hours * 2 + 1):
        now = start + timedelta(minutes=30 * i)
        who, minimum = ("laptop", laptop_min) if i % 2 == 0 else ("github", github_min)
        writes = frescura.should_update(latest, now, minimum)
        if writes and who == "github" and not github_force:
            elapsed = minutes_since_last_fetch(latest, now)
            writes = not (elapsed is not None and 0 <= elapsed < MIN_FETCH_INTERVAL.total_seconds() // 60)
        if writes:
            latest = {"generated_at_utc": stamp(now + timedelta(minutes=2)),
                      "sources": [{"source": "senamhi_api_hydrogram", "ok": True, "last_success_utc": stamp(now + timedelta(minutes=1))}]}
        log.append(f"{now:%H:%M} {who} {'escribe' if writes else 'no'}")
    return log


def test_d100_after_the_laptop_github_takes_over_and_the_laptop_stays_quiet():
    workflow = (ROOT / ".github" / "workflows" / "actualizar.yml").read_text(encoding="utf-8")
    laptop = (ROOT / "pipeline" / "actualizar_local.ps1").read_text(encoding="utf-8")
    github_min, laptop_min = _minimum(workflow), _minimum(laptop)
    force = "python -m pipeline.run --force" in workflow
    assert (github_min, laptop_min, force) == (20, 45, True)
    # Laptop a los 50 (datos viejos), GitHub a los 20 (28 minutos después de que el laptop escribió) y laptop a los 50:
    # GitHub retoma y el laptop se queda quieto, hora tras hora.
    assert simulate(github_min, force, laptop_min) == [
        "20:50 laptop escribe", "21:20 github escribe", "21:50 laptop no", "22:20 github escribe",
        "22:50 laptop no", "23:20 github escribe", "23:50 laptop no"]
    # Con 30 minutos, GitHub se saltaba y el respaldo quedaba de titular.
    assert simulate(30, True, laptop_min)[:4] == ["20:50 laptop escribe", "21:20 github no", "21:50 laptop escribe", "22:20 github no"]
    # Y con 20 sin --force, también: run.py no consultaba con caudales de 29 minutos (MIN_FETCH_INTERVAL de 30).
    assert simulate(20, False, laptop_min)[:4] == ["20:50 laptop escribe", "21:20 github no", "21:50 laptop escribe", "22:20 github no"]


# ---------- El flujo y la tarea de respaldo ----------

def test_the_workflow_runs_hourly_alone_with_the_relay_and_publishes():
    wf = yaml.safe_load((ROOT / ".github" / "workflows" / "actualizar.yml").read_text(encoding="utf-8"))
    on = wf.get("on", wf.get(True))
    assert on["schedule"] == [{"cron": "20 * * * *"}] and "workflow_dispatch" in on
    assert wf["concurrency"] == {"group": "actualizar-datos", "cancel-in-progress": False}
    job = wf["jobs"]["actualizar"]
    assert job["timeout-minutes"] == 10 and job["permissions"] == {"contents": "write", "actions": "write"}
    steps = {s.get("name", ""): s for s in job["steps"]}
    assert "--minimo 20" in steps["¿Hay que actualizar? (datos de 20 minutos o más)"]["run"]
    pipe = steps["Pipeline, con la API de SENAMHI por el relevo"]
    assert pipe["env"] == {"RELEVO_URL": "${{ secrets.RELEVO_URL }}", "RELEVO_CLAVE": "${{ secrets.RELEVO_CLAVE }}",
                           "OBSERVATORIO_PUBLIC_URL": "${{ vars.OBSERVATORIO_PUBLIC_URL }}"}
    # La base, sin «/» doble aunque el secreto termine en «/».
    assert 'export SENAMHI_API_BASE="${RELEVO_URL%/}/api"' in pipe["run"] and "python -m pipeline.run --force" in pipe["run"]
    # Código 3 (datos recientes) es lo único que hace no correr.
    assert '"$code" -eq 3' in steps["¿Hay que actualizar? (datos de 20 minutos o más)"]["run"]
    assert "bash pipeline/subir_datos.sh" in steps["Commit y push de data/"]["run"]
    pub = steps["Publicar el sitio"]
    assert pub["if"] == "steps.subir.outputs.subido == 'si'" and "gh workflow run fetch.yml" in pub["run"]
    # La publicación acepta workflow_dispatch.
    fetch = yaml.safe_load((ROOT / ".github" / "workflows" / "fetch.yml").read_text(encoding="utf-8"))
    assert "workflow_dispatch" in fetch.get("on", fetch.get(True))
    # La URL pública del sitio, como en el equipo del autor (sin ella, el boletín enlazaría al repositorio).
    assert pipe["env"]["OBSERVATORIO_PUBLIC_URL"] == "${{ vars.OBSERVATORIO_PUBLIC_URL }}"
    # Ni la dirección ni la clave del relevo en el repositorio: ningún «….workers.dev» con subdominio (los ejemplos usan
    # «ejemplo»).
    import re
    for path in [*(ROOT / ".github" / "workflows").glob("*.yml"), *(ROOT / "relevo").rglob("*.*"), ROOT / "docs" / "decisiones.md",
                 ROOT / "docs" / "publicar.md", ROOT / "docs" / "bitacora.md", ROOT / "CLAUDE.md"]:
        if path.is_file() and ".wrangler" not in path.parts:
            found = re.findall(r"[a-z0-9-]+\.([a-z0-9-]+)\.workers\.dev", path.read_text(encoding="utf-8", errors="ignore"))
            assert not [f for f in found if f not in ("ejemplo", "SU-SUBDOMINIO", "su-subdominio")], (path, found)


def test_the_laptop_is_the_backup_at_minute_50_with_45_minutes():
    ps = (ROOT / "pipeline" / "actualizar_local.ps1").read_text(encoding="utf-8")
    assert "python -m pipeline.frescura --minimo 45" in ps
    assert ps.index("pipeline.frescura --minimo 45") < ps.index('python pipeline\\run.py')
    assert "-Minute 50" in ps and "-Minute 20" not in ps
    # Sin relevo: el equipo del autor consulta a SENAMHI directo.
    assert "SENAMHI_API_BASE" not in ps and "RELEVO" not in ps
    # El script va sin BOM y PowerShell 5.1 lo lee como ANSI: fuera de los comentarios, solo ASCII (una tilde en un
    # mensaje salía como «estÃ¡n» en el registro, 26-dic).
    code = [line for line in ps.splitlines() if not line.lstrip().startswith("#")]
    assert not [line for line in code if not line.isascii()]
