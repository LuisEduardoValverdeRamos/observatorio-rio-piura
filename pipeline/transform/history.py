"""Archivo histórico append-only: data/history/YYYY-MM/{station_code}.csv.

Una fila por hora y estación. Si SENAMHI revisa un valor, se guarda el nuevo en `value`
y el primero que se publicó queda en `value_first` (lo que vio el público en su momento).

Un archivo dañado (una fila cortada, marcas de conflicto de git) no frena la corrida: al leer
la serie se saltan las filas que no se entienden. Si hay filas sin hora, upsert falla en vez de
reescribir el archivo, y la estación queda anotada como fallida hasta que alguien lo revise.
"""

from __future__ import annotations

import csv
import io
import logging
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

from pipeline import files
from pipeline.models import Reading
from pipeline.settings import HISTORY_DIR, LIMA

log = logging.getLogger(__name__)

FIELDS = [*Reading.model_fields, "value_first"]


def _path(code: str, month: str, root: Path) -> Path:
    return root / month / f"{code}.csv"


def _read(path: Path) -> dict[str, dict[str, str]]:
    if not path.exists():
        return {}
    with path.open(encoding="utf-8", newline="") as fh:
        return {row["time_utc"]: row for row in csv.DictReader(fh)}


def _row(reading: Reading) -> dict[str, str]:
    data = reading.model_dump(mode="json")
    data["value_first"] = data["value"]
    return {k: "" if data[k] is None else str(data[k]) for k in FIELDS}


def upsert(readings: list[Reading], root: Path = HISTORY_DIR) -> tuple[int, int]:
    """Agrega lecturas nuevas y actualiza las revisadas. Devuelve (nuevas, revisadas)."""
    by_file: dict[tuple[str, str], list[Reading]] = defaultdict(list)
    for r in readings:
        by_file[(r.station_code, r.time_local.strftime("%Y-%m"))].append(r)

    added = revised = 0
    for (code, month), group in by_file.items():
        path = _path(code, month, root)
        rows = _read(path)
        changed = False
        for r in group:
            new = _row(r)
            key = new["time_utc"]
            old = rows.get(key)
            if old is None:
                rows[key] = new
                added += 1
                changed = True
            elif new["value"] and old["value"] != new["value"]:
                if old["value"]:
                    new["value_first"] = old.get("value_first") or old["value"]
                    revised += 1
                else:
                    added += 1  # la hora estaba archivada sin valor: este es su primer valor publicado
                rows[key] = new
                changed = True
        if changed:
            buffer = io.StringIO()
            writer = csv.DictWriter(buffer, fieldnames=FIELDS, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows[k] for k in sorted(rows))
            files.write_text(path, buffer.getvalue())
    return added, revised


def load_series(
    code: str, start: datetime, end: datetime, root: Path = HISTORY_DIR, with_first: bool = False
) -> list[tuple]:
    """Serie (hora local, valor) archivada entre start y end, inclusive.

    Con with_first, cada punto lleva además el valor que se publicó primero: (hora, valor, valor_primero).
    """
    months = []
    cursor = start.astimezone(LIMA).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    while cursor <= end:
        months.append(cursor.strftime("%Y-%m"))
        cursor = (cursor + timedelta(days=32)).replace(day=1)
    series = []
    for month in months:
        path = _path(code, month, root)
        try:
            rows = list(_read(path).values())
        except (KeyError, ValueError, csv.Error) as exc:
            log.warning("%s no se puede leer (%s: %s); se omite", path, type(exc).__name__, exc)
            continue
        skipped = 0
        for row in rows:
            try:
                t = datetime.fromisoformat(row["time_local"]).astimezone(LIMA)
                value = float(row["value"]) if row["value"] and row["quality"] != "suspect" else None
                first = float(row["value_first"]) if with_first and row.get("value_first") and value is not None else None
            except (TypeError, ValueError):
                skipped += 1
                continue
            if start <= t <= end:
                series.append((t, value, first) if with_first else (t, value))
        if skipped:
            log.warning("%s: %d filas dañadas no se usan", path, skipped)
    return sorted(series)
