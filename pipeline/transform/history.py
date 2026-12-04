"""Archivo histórico append-only: data/history/YYYY-MM/{station_code}.csv.

Una fila por hora y estación. Si SENAMHI revisa un valor, se guarda el nuevo en `value`
y el primero que se publicó queda en `value_first` (lo que vio el público en su momento).
"""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

from pipeline import files
from pipeline.models import Reading
from pipeline.settings import HISTORY_DIR, LIMA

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
    code: str, start: datetime, end: datetime, root: Path = HISTORY_DIR
) -> list[tuple[datetime, float | None]]:
    """Serie (hora local, valor) archivada entre start y end, inclusive."""
    months = []
    cursor = start.astimezone(LIMA).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    while cursor <= end:
        months.append(cursor.strftime("%Y-%m"))
        cursor = (cursor + timedelta(days=32)).replace(day=1)
    series = []
    for month in months:
        for row in _read(_path(code, month, root)).values():
            t = datetime.fromisoformat(row["time_local"]).astimezone(LIMA)
            if start <= t <= end:
                value = float(row["value"]) if row["value"] and row["quality"] != "suspect" else None
                series.append((t, value))
    return sorted(series)
