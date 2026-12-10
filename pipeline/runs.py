"""Registro de corridas: data/runs.json guarda las últimas corridas del pipeline, con su hora (UTC) y si
respondió cada fuente consultada en esa corrida. «Fuentes y actualización» (estado.html) lo usa para
decir cuándo el sitio quedó sin actualizar: por ejemplo, porque el equipo que lo actualiza estaba apagado.

Formato: una lista de corridas, de la más vieja a la más nueva, una por línea (el commit horario cambia
dos líneas): {"t": "2026-12-10T17:20:09Z", "ok": {"senamhi_api_hydrogram": true, ...}}.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path

from pipeline import files
from pipeline.models import SourceStatus
from pipeline.settings import DATA_DIR

log = logging.getLogger(__name__)

RUNS_PATH = DATA_DIR / "runs.json"
# Unas 200 corridas: algo más de 8 días con una corrida por hora.
MAX_RUNS = 200


def stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def load(path: Path | None = None) -> list[dict]:
    """Corridas guardadas. Un archivo que falta o no se puede leer cuenta como vacío."""
    path = path or RUNS_PATH
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [r for r in data if isinstance(r, dict) and isinstance(r.get("t"), str)] if isinstance(data, list) else []


def entry(now: datetime, sources: Iterable[SourceStatus]) -> dict:
    """La corrida de ahora: solo las fuentes consultadas en ella (las que no tocaba consultar, como la
    lluvia del día, conservan en status.json la hora de su última consulta, que es otra)."""
    return {"t": stamp(now), "ok": {s.source: s.ok for s in sources if s.last_attempt_utc == now}}


def dumps(runs: list[dict]) -> str:
    lines = [json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in runs]
    return "[\n" + ",\n".join(lines) + "\n]\n" if lines else "[]\n"


def merge(old: list[dict], new: Iterable[dict], limit: int = MAX_RUNS) -> list[dict]:
    """Une dos listas de corridas: una por hora exacta (gana la nueva), ordenadas, las últimas `limit`."""
    by_time = {r["t"]: r for r in old}
    by_time.update({r["t"]: r for r in new})
    return [by_time[t] for t in sorted(by_time)][-limit:]


def record(now: datetime, sources: Iterable[SourceStatus], offline: bool = False, path: Path | None = None) -> list[dict]:
    """Agrega la corrida de ahora a data/runs.json. Una corrida --offline no consultó nada: no se anota."""
    path = path or RUNS_PATH
    runs = load(path)
    if offline:
        return runs
    runs = merge(runs, [entry(now, sources)])
    try:
        files.write_text(path, dumps(runs))
    except OSError:  # el registro es secundario: nunca debe impedir publicar los datos
        log.exception("No se pudo escribir %s", path)
    return runs
