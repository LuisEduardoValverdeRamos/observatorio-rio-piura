"""pipeline/actualizar_local.sh (D76, auditoría): el equivalente en bash de actualizar_local.ps1 para un equipo Linux con
cron, preparado y sin activar. Se prueba en un repositorio de juguete con su remoto, un run.py falso y, si el equipo no
tiene flock (Git Bash en Windows), uno que siempre da el bloqueo."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "pipeline" / "actualizar_local.sh"


def _bash() -> str | None:
    # En Windows, el bash de Git; el de System32 es el de WSL, otro sistema.
    for candidate in (r"C:\Program Files\Git\bin\bash.exe", shutil.which("bash")):
        if candidate and Path(candidate).exists() and "system32" not in candidate.lower():
            return candidate
    return None


BASH = _bash()
pytestmark = pytest.mark.skipif(BASH is None, reason="sin bash")
FAKE_RUN = 'from pathlib import Path\nPath("data/latest.json").write_text("{\\"ok\\": true}\\n")\nPath("data/schema.md").write_text("cambiado\\n")\n'


def _git(cwd: Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    remote, work = tmp_path / "remoto.git", tmp_path / "trabajo"
    _git(tmp_path, "init", "--bare", "-b", "main", str(remote))
    _git(tmp_path, "clone", "-q", str(remote), str(work))
    for key, value in (("user.name", "Prueba"), ("user.email", "prueba@example.org"), ("core.autocrlf", "false")):
        _git(work, "config", key, value)
    (work / "pipeline").mkdir()
    (work / "data").mkdir()
    (work / "pipeline" / "actualizar_local.sh").write_bytes(SCRIPT.read_bytes())
    (work / "pipeline" / "run.py").write_text(FAKE_RUN, encoding="utf-8")
    # El latido de Healthchecks (D78): uno falso que solo deja su línea en el registro.
    (work / "pipeline" / "latido.py").write_text('print("latido: prueba")\n', encoding="utf-8")
    (work / "data" / "schema.md").write_text("esquema\n", encoding="utf-8")
    (work / ".gitignore").write_text("data/cache/\n", encoding="utf-8")
    _git(work, "add", ".")
    _git(work, "commit", "-q", "-m", "inicio")
    _git(work, "push", "-q", "-u", "origin", "main")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (bin_dir / "flock").write_text("#!/bin/sh\nexit 0\n", encoding="utf-8", newline="\n")
    (bin_dir / "flock").chmod(0o755)
    return work


def _run(work: Path) -> subprocess.CompletedProcess:
    env = dict(os.environ, OBSERVATORIO_PYTHON=sys.executable.replace("\\", "/"))
    bin_dir = (work.parent / "bin").as_posix()
    # Git Bash entiende C:/…; el PATH se arma dentro de bash para no mezclar separadores de Windows.
    command = f'export PATH="$(cygpath -u "{bin_dir}" 2>/dev/null || echo "{bin_dir}"):$PATH"; bash pipeline/actualizar_local.sh'
    return subprocess.run([BASH, "-c", command], cwd=work, env=env, capture_output=True, text=True, timeout=120)


def test_el_script_es_bash_valido_con_saltos_de_linea_lf():
    assert b"\r\n" not in SCRIPT.read_bytes()
    assert subprocess.run([BASH, "-n", str(SCRIPT)], capture_output=True).returncode == 0


def test_corre_el_pipeline_y_sube_solo_data_sin_el_esquema(repo: Path):
    result = _run(repo)
    assert result.returncode == 0, result.stderr
    remote = repo.parent / "remoto.git"
    assert _git(remote, "log", "-1", "--format=%s").startswith("Actualizar datos ")
    assert _git(remote, "show", "--name-only", "--format=", "HEAD").splitlines() == ["data/latest.json"]
    # data/schema.md cambió en el equipo, pero no se sube.
    assert "data/schema.md" in _git(repo, "status", "--porcelain")
    log = (repo / "data" / "cache" / "actualizar_local.log").read_text(encoding="utf-8")
    assert " INFO actualizar_local: Inicio (PID " in log and log.rstrip().endswith("Fin: 1 commit(s) subido(s).\nlatido: prueba")
    # Otra corrida sin cambios: nada que subir, y el latido igual.
    assert _run(repo).returncode == 0
    log = (repo / "data" / "cache" / "actualizar_local.log").read_text(encoding="utf-8")
    assert log.rstrip().endswith("Fin: sin cambios que subir.\nlatido: prueba")


def test_d99_con_datos_recientes_no_corre_el_pipeline_y_manda_el_latido(repo: Path):
    # Un pipeline.frescura falso que dice «datos recientes» (código 3): GitHub ya actualizó.
    (repo / "pipeline" / "frescura.py").write_text('import sys\nprint("frescura: prueba")\nsys.exit(3)\n', encoding="utf-8")
    _git(repo, "add", ".")
    _git(repo, "commit", "-q", "-m", "frescura")
    _git(repo, "push", "-q")
    before = _git(repo.parent / "remoto.git", "rev-parse", "HEAD")
    result = _run(repo)
    assert result.returncode == 0, result.stderr
    assert _git(repo.parent / "remoto.git", "rev-parse", "HEAD") == before
    log = (repo / "data" / "cache" / "actualizar_local.log").read_text(encoding="utf-8")
    assert "este equipo no corre el pipeline" in log and log.rstrip().endswith("latido: prueba")
    assert not (repo / "data" / "latest.json").exists()


def test_fuera_de_main_no_consulta_ni_sube(repo: Path):
    _git(repo, "switch", "-q", "-c", "otra")
    result = _run(repo)
    assert result.returncode == 1
    log = (repo / "data" / "cache" / "actualizar_local.log").read_text(encoding="utf-8")
    assert "ERROR actualizar_local: La rama actual es 'otra', no main: no se consulta ni se sube nada." in log
    # Sin terminar bien no hay latido (D78): Healthchecks avisa cuando vence el plazo.
    assert "latido" not in log
    assert not (repo / "data" / "latest.json").exists()
