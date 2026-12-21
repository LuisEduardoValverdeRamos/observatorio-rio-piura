"""Latido para Healthchecks.io (D78, auditoría B2): al terminar bien una corrida de actualizar_local, avisa que el sitio
recibió datos de los ríos.

La vigilancia de GitHub (vigilancia.py) corre muchas menos veces de lo programado (del 14 al 21-dic, de 1 a 5 veces por
día en vez de 24), así que sus avisos llegan con horas de atraso. Este aviso va al revés: lo manda el equipo que sube los
datos. Si Healthchecks no lo recibe en el plazo configurado allá (1 hora y 1 hora de gracia), avisa por los medios que se
elijan allá (Telegram, ntfy, correo) a todas las personas del proyecto. Así cubre el equipo apagado, dormido o sin red y,
como solo se manda con la última consulta de caudales a SENAMHI de menos de 2 horas (la misma regla de vigilancia.py),
también SENAMHI que no responde (o una VPN activa en el equipo, D63).

La dirección del aviso (https://hc-ping.com/…) es privada: quien la tenga puede mandar latidos falsos. No va en el
repositorio: se lee de la variable de entorno OBSERVATORIO_HC_URL o del archivo data/cache/healthchecks.url (fuera de git).
Sin dirección no hace nada. Nunca hace fallar la corrida: cualquier error queda en el registro.

Uso:  python -m pipeline.latido   (lo llaman actualizar_local.ps1 y actualizar_local.sh al final)
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request
from datetime import UTC, datetime, timedelta
from pathlib import Path

from pipeline.settings import CACHE_DIR, STATUS_PATH, USER_AGENT

URL_FILE = CACHE_DIR / "healthchecks.url"
ENV_URL = "OBSERVATORIO_HC_URL"
# La misma regla que vigilancia.py (ALERT_FROM): con la última consulta de caudales de 2 horas o más, no hay latido.
FRESH = timedelta(hours=2)
RIVERS_SOURCE = "senamhi_api_hydrogram"


def ping_url(env: dict | None = None, url_file: Path = URL_FILE) -> str:
    """Dirección del aviso, o "" si no está configurada."""
    env = os.environ if env is None else env
    url = (env.get(ENV_URL) or "").strip()
    if not url and url_file.exists():
        url = url_file.read_text(encoding="utf-8").strip()
    return url if url.startswith("https://") else ""


def rivers_fetched(status: dict) -> datetime | None:
    """Hora de la última consulta de caudales que respondió, según data/status.json; None si no se sabe."""
    for src in status.get("sources") or []:
        if isinstance(src, dict) and src.get("source") == RIVERS_SOURCE and src.get("last_success_utc"):
            try:
                t = datetime.fromisoformat(str(src["last_success_utc"]).replace("Z", "+00:00"))
            except ValueError:
                return None
            return t if t.tzinfo else t.replace(tzinfo=UTC)
    return None


def beat(status: dict, now: datetime) -> tuple[bool, str]:
    """(latido, texto para el registro de Healthchecks). Latido solo con la última consulta de caudales de menos de 2 h."""
    fetched = rivers_fetched(status)
    if fetched is None:
        return False, "No se sabe cuándo respondió la última consulta de caudales a SENAMHI (data/status.json)."
    minutes = int((now - fetched).total_seconds() // 60)
    if now - fetched >= FRESH:
        return False, f"Datos subidos, pero la última consulta de caudales que respondió es de hace {minutes} min: SENAMHI no responde (¿VPN activa?)."
    return True, f"Datos subidos; última consulta de caudales hace {minutes} min."


def send(url: str, text: str, timeout: float = 15) -> None:
    request = urllib.request.Request(url, data=text.encode("utf-8"), headers={"User-Agent": USER_AGENT}, method="POST")
    with urllib.request.urlopen(request, timeout=timeout):
        pass


def main(now: datetime | None = None, env: dict | None = None, status_path: Path = STATUS_PATH, url_file: Path = URL_FILE, sender=send) -> int:
    url = ping_url(env, url_file)
    if not url:
        print("latido: sin dirección de Healthchecks (OBSERVATORIO_HC_URL o data/cache/healthchecks.url): no se avisa.")
        return 0
    try:
        status = json.loads(status_path.read_text(encoding="utf-8"))
        ok, text = beat(status, now or datetime.now(UTC))
    except (OSError, ValueError) as err:
        ok, text = False, f"No se pudo leer data/status.json: {err}"
    # Sin latido, /log deja la razón en Healthchecks sin cambiar el estado: el aviso sale cuando vence el plazo.
    target = url if ok else url.rstrip("/") + "/log"
    try:
        sender(target, text)
    except Exception as err:  # noqa: BLE001 — el latido nunca debe hacer fallar la corrida
        print(f"latido: no se pudo avisar a Healthchecks: {err}")
        return 0
    print(f"latido: {'enviado' if ok else 'sin latido'}. {text}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
