"""Siembra o completa data/rain_days.json con la lluvia diaria de los últimos días, con la calificación de SENAMHI y
el nombre y el distrito de cada estación, leídos del historial de git.

Cada corrida que publicó datos dejó un commit que cambia data/latest.json, con la lluvia de ayer en rain_day. Se
leen esos commits del más nuevo al más viejo y, de cada fecha, queda la lista con más estaciones (la de la mañana
puede traer muchas menos: run.fetch_rain_day). Se deja de leer al tener KEEP_DAYS fechas. Lo que ya tenga
data/rain_days.json se conserva en las fechas que el historial no trae; en las demás se une como en cada corrida.
Se puede volver a correr: así un archivo del formato anterior (sin levels ni places) queda completo.

Uso, desde la raíz del repositorio:
    python pipeline/seed_rain_days.py [--rev main] [--out data/rain_days.json] [--commits 400]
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
from collections.abc import Iterable, Iterator
from datetime import UTC, datetime

from pipeline import files, rain_days, runs
from pipeline.seed_runs import blobs, git

LATEST = "data/latest.json"
# Commits que se leen en cada llamada a git: casi siempre bastan unos pocos tramos para llegar a KEEP_DAYS fechas,
# sin leer los 400 latest.json (unos 70 KB cada uno).
CHUNK = 24


def snapshots(rev: str, max_commits: int) -> Iterator[dict]:
    """data/latest.json en cada commit de `rev` que lo cambió, del más nuevo al más viejo."""
    commits = git("log", f"-n{max_commits}", "--format=%H", rev, "--", LATEST).decode().split()
    for i in range(0, len(commits), CHUNK):
        for raw in blobs(commits[i : i + CHUNK], LATEST):
            if raw is None:
                continue
            try:
                doc = json.loads(raw.decode("utf-8"))
            except ValueError:
                continue
            if isinstance(doc, dict):
                yield doc


def best_days(docs: Iterable[dict], want: int = rain_days.KEEP_DAYS) -> dict[str, tuple[rain_days.Day, rain_days.Places]]:
    """Lista de cada fecha en los latest.json dados, del más nuevo al más viejo, leída con rain_days.read_list: de
    cada fecha, la que tiene más estaciones (a igual número, la más nueva). Con `want` fechas, se deja de leer al
    aparecer otra."""
    best: dict[str, tuple[int, tuple[rain_days.Day, rain_days.Places]]] = {}
    for doc in docs:
        day = doc.get("rain_day")
        day = day if isinstance(day, dict) else {}
        date, stations = day.get("date"), day.get("stations")
        if not isinstance(date, str) or not rain_days.DATE.fullmatch(date) or not isinstance(stations, list) or not stations:
            continue
        if date not in best and len(best) >= want:
            break
        if date not in best or len(stations) > best[date][0]:
            best[date] = (len(stations), rain_days.read_list(stations))
    return {d: v for d, (_, v) in best.items() if v[0]["stations"]}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--rev", default="HEAD", help="rama o commit cuyo historial se lee")
    parser.add_argument("--out", default=str(rain_days.RAIN_DAYS_PATH))
    parser.add_argument("--commits", type=int, default=400, help="máximo de commits de data/latest.json que se leen")
    args = parser.parse_args(argv)
    out = Path(args.out)
    days, places = rain_days.unpack(rain_days.load(out))
    for date, (day, day_places) in sorted(best_days(snapshots(args.rev, args.commits)).items()):
        days, places = rain_days.merge(days, places, date, day, day_places)
    files.write_text(out, rain_days.dumps(rain_days.document(runs.stamp(datetime.now(UTC)), days, places)))
    print(f"{out}: {len(days)} fechas, {len(places)} estaciones con nombre" + "".join(
        f"\n  {d}: {len(v['stations'])} estaciones, {len(v['levels'])} con calificación" for d, v in days.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
