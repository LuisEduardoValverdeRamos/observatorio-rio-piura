"""Recuperación del histórico horario de SENAMHI hacia atrás, por ventanas de 60 h.

La API devuelve ~80 h hacia atrás desde el parámetro `date`, también para fechas
pasadas. Este script recorre un periodo por ventanas de 60 h, con una consulta cada `--pace` segundos,
en serie, y guarda todo en data/history/ con el mismo esquema del pipeline.

Uso:
  python pipeline/backfill.py --start 2026-01-01 --end 2026-05-31 --stations key
  python pipeline/backfill.py --start 2026-09-01 --stations all
"""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in (None, ""):
    _root = Path(__file__).resolve().parent.parent
    sys.path = [p for p in sys.path if Path(p or ".").resolve() != _root / "pipeline"]
    sys.path.insert(0, str(_root))

import argparse
import logging
from datetime import UTC, datetime, timedelta

from pipeline.client import Client, FetchError
from pipeline.models import Thresholds
from pipeline.settings import LIMA, load_config
from pipeline.sources import senamhi_api
from pipeline.transform import history
from pipeline.transform.normalize import readings_from_hydrogram, thresholds_from_api

log = logging.getLogger("backfill")
# La API devuelve ~78-80 h hacia atrás, pero con 72 h quedaban huecos de 01:00-05:00 cada 3 días.
STEP = timedelta(hours=60)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--start", required=True, help="YYYY-MM-DD (hora de Lima)")
    parser.add_argument("--end", help="YYYY-MM-DD; por defecto, ahora")
    parser.add_argument("--stations", default="key", help="'key', 'all' o códigos separados por coma")
    parser.add_argument("--pace", type=float, default=4.0, help="segundos mínimos entre consultas")
    args = parser.parse_args(argv)
    logging.basicConfig(level="INFO", format="%(asctime)s %(levelname)s %(message)s")

    cfg = load_config()
    if args.stations == "all":
        stations = cfg.stations
    elif args.stations == "key":
        stations = [s for s in cfg.stations if s.key]
    else:
        wanted = set(args.stations.split(","))
        stations = [s for s in cfg.stations if s.code in wanted]

    start = datetime.fromisoformat(args.start).replace(tzinfo=LIMA)
    end = datetime.fromisoformat(args.end).replace(hour=23, tzinfo=LIMA) if args.end else datetime.now(LIMA)
    client = Client(min_interval=args.pace)

    for st in stations:
        cursor = start + STEP
        total_added = 0
        while True:
            at = min(cursor, end)
            try:
                payload = senamhi_api.hydrogram(client, st.code, st.variable, at)
            except FetchError as exc:
                log.error("%s %s: %s", st.code, at.date(), exc)
            else:
                api_th = thresholds_from_api(payload)
                th = api_th if not api_th.is_empty() else (st.thresholds or Thresholds())
                readings = readings_from_hydrogram(payload, st, th, datetime.now(UTC).replace(microsecond=0))
                added, _ = history.upsert(readings)
                total_added += added
            if at >= end:
                break
            cursor += STEP
        log.info("%s (%s): %d lecturas nuevas entre %s y %s", st.name, st.code, total_added, start.date(), end.date())
    return 0


if __name__ == "__main__":
    sys.exit(main())
