"""¿Hay que actualizar? (D99) La regla de «un solo equipo escribe a la vez»: el flujo «Actualizar datos» de GitHub
(minuto 20) no corre si data/latest.json tiene menos de 30 minutos; el equipo del autor, de respaldo (minuto 50), solo
corre si tiene más de 45. Lee generated_at_utc de latest.json.

    python -m pipeline.frescura --minimo 30    # código 0: actualizar; 1: no (datos recientes)
    python -m pipeline.frescura --minimo 45

Sin latest.json o sin su hora, se actualiza.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from pipeline.settings import DATA_DIR


def age_minutes(latest: dict | None, now: datetime) -> float | None:
    """Minutos desde generated_at_utc de latest.json; None si no se puede leer."""
    try:
        made = datetime.fromisoformat(str((latest or {})["generated_at_utc"]).replace("Z", "+00:00"))
    except (KeyError, TypeError, ValueError):
        return None
    return (now - made).total_seconds() / 60


def should_update(latest: dict | None, now: datetime, minimum: float) -> bool:
    """True si latest.json tiene al menos `minimum` minutos (o no se puede leer su hora)."""
    age = age_minutes(latest, now)
    return age is None or age >= minimum


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="¿Actualizar los datos? (D99)")
    parser.add_argument("--minimo", type=float, required=True, help="minutos de latest.json desde los que se actualiza")
    parser.add_argument("--latest", type=Path, default=DATA_DIR / "latest.json")
    args = parser.parse_args(argv)
    try:
        latest = json.loads(args.latest.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        latest = None
    now = datetime.now(UTC)
    age = age_minutes(latest, now)
    run = should_update(latest, now, args.minimo)
    when = "sin hora" if age is None else f"{age:.0f} min"
    print(f"latest.json: {when}; mínimo {args.minimo:.0f} min: {'se actualiza' if run else 'no se actualiza (datos recientes)'}")
    return 0 if run else 1


if __name__ == "__main__":
    sys.exit(main())
