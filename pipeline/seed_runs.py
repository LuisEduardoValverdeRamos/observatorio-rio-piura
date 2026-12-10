"""Siembra data/runs.json con las corridas pasadas, leídas del historial de git (una sola vez).

Cada corrida que publicó datos dejó un commit que cambia data/latest.json. De cada uno se lee data/status.json
(hora de la corrida y qué fuentes respondieron en ella). Si en ese commit no hay status.json, queda la hora
de latest.json, sin fuentes. Lo que ya tenga data/runs.json se conserva: se une por hora exacta.

Uso, desde la raíz del repositorio:  python pipeline/seed_runs.py [--out data/runs.json] [--commits 400]
"""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in (None, ""):
    _root = Path(__file__).resolve().parent.parent
    sys.path = [p for p in sys.path if Path(p or ".").resolve() != _root / "pipeline"]
    sys.path.insert(0, str(_root))

import argparse
import json
import subprocess
from datetime import datetime

from pipeline import files, runs
from pipeline.settings import ROOT


def git(*args: str, data: bytes | None = None) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, input=data, capture_output=True, check=True).stdout


def blobs(commits: list[str], path: str) -> list[bytes | None]:
    """El archivo `path` en cada commit, con una sola llamada a git (cat-file --batch)."""
    out = git("cat-file", "--batch", data="".join(f"{c}:{path}\n" for c in commits).encode())
    result: list[bytes | None] = []
    pos = 0
    for _ in commits:
        end = out.index(b"\n", pos)
        header = out[pos:end].split()
        pos = end + 1
        if len(header) < 3 or header[1] != b"blob":  # «missing»: el archivo no existe en ese commit
            result.append(None)
            continue
        size = int(header[2])
        result.append(out[pos : pos + size])
        pos += size + 1
    return result


def run_from(status: bytes | None, latest: bytes | None) -> dict | None:
    """La corrida de un commit: hora y fuentes de status.json o, si falta, la hora de latest.json."""
    for raw, read in ((status, from_status), (latest, from_latest)):
        if raw is None:
            continue
        try:
            found = read(json.loads(raw.decode("utf-8")))
        except (ValueError, KeyError, TypeError):
            continue
        if found:
            return found
    return None


def from_status(data: dict) -> dict | None:
    now = datetime.fromisoformat(data["generated_at_utc"].replace("Z", "+00:00"))
    ok = {}
    for s in data.get("sources") or []:
        tried = s.get("last_attempt_utc")
        if tried and datetime.fromisoformat(tried.replace("Z", "+00:00")) == now:
            ok[s["source"]] = bool(s.get("ok"))
    return {"t": runs.stamp(now), "ok": ok}


def from_latest(data: dict) -> dict | None:
    now = datetime.fromisoformat(data["generated_at_utc"].replace("Z", "+00:00"))
    return {"t": runs.stamp(now)}


def seeded(max_commits: int) -> list[dict]:
    commits = git("log", f"-n{max_commits}", "--format=%H", "--", "data/latest.json").decode().split()
    found = [run_from(s, l) for s, l in zip(blobs(commits, "data/status.json"), blobs(commits, "data/latest.json"))]
    return [r for r in found if r]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=str(runs.RUNS_PATH))
    parser.add_argument("--commits", type=int, default=400, help="commits de data/latest.json que se leen")
    args = parser.parse_args(argv)
    out = Path(args.out)
    # Lo que ya está en runs.json gana: lo escribió la corrida misma.
    result = runs.merge(seeded(args.commits), runs.load(out))
    files.write_text(out, runs.dumps(result))
    print(f"{out}: {len(result)} corridas, de {result[0]['t']} a {result[-1]['t']}" if result else f"{out}: sin corridas")
    return 0


if __name__ == "__main__":
    sys.exit(main())
