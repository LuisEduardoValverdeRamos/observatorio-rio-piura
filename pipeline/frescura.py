"""¿Hay que actualizar? (D99) La regla de «un solo equipo escribe a la vez»: el flujo «Actualizar datos» de GitHub
(minuto 20) no corre si los datos tienen menos de 20 minutos (30 hasta D100); el equipo del autor, de respaldo (minuto 50), solo corre si
tienen más de 45. Los datos cuentan como recientes si data/latest.json se escribió hace menos de ese tiempo y la última
consulta de caudales a SENAMHI que respondió (fuente senamhi_api_hydrogram en latest.json) también es de hace menos: si el
relevo falla, GitHub sigue escribiendo latest.json cada hora, pero sin caudales nuevos, y el respaldo tiene que entrar
(revisión de D99).

    python -m pipeline.frescura --minimo 20    # código 0: actualizar; 3: no (datos recientes)
    python -m pipeline.frescura --minimo 45

Cualquier otro código (un error) cuenta como «actualizar» para quien lo llama: ante la duda, se corre. Sin latest.json,
sin su hora o con una hora en el futuro, se actualiza.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from pipeline.settings import DATA_DIR

FRESH = 3


def _minutes(stamp: object, now: datetime) -> float | None:
    """Minutos desde una hora ISO («…Z» o con desfase; sin zona, UTC); None si no se puede leer."""
    try:
        made = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if made.tzinfo is None:
        made = made.replace(tzinfo=UTC)
    return (now - made).total_seconds() / 60


def age_minutes(latest: dict | None, now: datetime) -> float | None:
    """Minutos desde generated_at_utc de latest.json; None si no se puede leer."""
    return _minutes(latest.get("generated_at_utc"), now) if isinstance(latest, dict) and latest.get("generated_at_utc") else None


def flow_age_minutes(latest: dict | None, now: datetime) -> float | None:
    """Minutos desde la última consulta de caudales a SENAMHI que respondió (senamhi_api_hydrogram, last_success_utc);
    None si latest.json no la trae."""
    for s in latest.get("sources", []) if isinstance(latest, dict) else []:
        if isinstance(s, dict) and s.get("source") == "senamhi_api_hydrogram" and s.get("last_success_utc"):
            return _minutes(s.get("last_success_utc"), now)
    return None


def should_update(latest: dict | None, now: datetime, minimum: float) -> bool:
    """True si hay que actualizar: latest.json de `minimum` minutos o más (o sin hora, o con una hora futura), o la última
    consulta de caudales que respondió de `minimum` minutos o más."""
    age = age_minutes(latest, now)
    if age is None or age < 0 or age >= minimum:
        return True
    flow = flow_age_minutes(latest, now)
    return flow is not None and flow >= minimum


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="¿Actualizar los datos? (D99)")
    parser.add_argument("--minimo", type=float, required=True, help="minutos desde los que se actualiza")
    parser.add_argument("--latest", type=Path, default=DATA_DIR / "latest.json")
    args = parser.parse_args(argv)
    try:
        latest = json.loads(args.latest.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        latest = None
    now = datetime.now(UTC)
    age, flow = age_minutes(latest, now), flow_age_minutes(latest, now)
    run = should_update(latest, now, args.minimo)
    say = lambda m: "sin hora" if m is None else f"{m:.0f} min"  # noqa: E731
    print(f"latest.json: {say(age)}; caudales: {say(flow)}; mínimo {args.minimo:.0f} min: "
          f"{'se actualiza' if run else 'no se actualiza (datos recientes)'}")
    return 0 if run else FRESH


if __name__ == "__main__":
    sys.exit(main())
