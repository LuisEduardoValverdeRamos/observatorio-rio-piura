"""Vigilancia del sitio publicado: avisa si latest.json dejó de actualizarse.

Lo corre cada hora .github/workflows/vigilancia.yml (minuto 50; los datos llegan cerca del minuto 20, D14). Lee
`generated_at_utc` del latest.json publicado y falla si tiene 2 horas o más y todavía no hubo aviso de ese corte:
GitHub manda un correo por cada corrida programada que falla, y así llega uno por corte y no uno por hora. El
workflow le pasa la hora de la última corrida de vigilancia que falló (--ultimo-aviso); si es posterior al
momento en que el corte cumplió 2 horas, el aviso ya salió. Así no importa si GitHub atrasa u omite una
corrida. Si no se puede leer el archivo, lo dice en el registro sin fallar (un sitio caído fallaría cada hora).

Solo usa la biblioteca estándar: corre con el Python del sistema, sin instalar nada.

Uso:  python pipeline/vigilancia.py --url https://…/data/latest.json
      python pipeline/vigilancia.py --archivo data/latest.json [--ahora 2026-12-10T19:50:00Z] [--ultimo-aviso ISO]
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

ALERT_FROM = timedelta(hours=2)
LIMA = timezone(timedelta(hours=-5))


def parse_utc(text: str) -> datetime:
    t = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def age_of(latest: dict, now: datetime) -> timedelta:
    return now - parse_utc(latest["generated_at_utc"])


def span(age: timedelta) -> str:
    """«2 h 35 min»."""
    minutes = max(0, int(age.total_seconds() // 60))
    return f"{minutes // 60} h {minutes % 60} min" if minutes >= 60 else f"{minutes} min"


def verdict(latest: dict, now: datetime, last_alert: datetime | None = None) -> tuple[bool, str]:
    """(falla, mensaje). Falla si la última actualización tiene 2 horas o más y last_alert (la última corrida de
    vigilancia que falló) no es de este corte."""
    age = age_of(latest, now)
    generated = parse_utc(latest["generated_at_utc"])
    when = generated.astimezone(LIMA).strftime("%d-%m-%Y %H:%M")
    if age < ALERT_FROM:
        return False, f"Al día: la última actualización tiene {span(age)} ({when}, hora de Perú)."
    if last_alert is not None and last_alert >= generated + ALERT_FROM:
        sent = last_alert.astimezone(LIMA).strftime("%d-%m-%Y %H:%M")
        return False, f"Sigue sin actualizarse: {span(age)} desde el {when}, hora de Perú. El aviso de este corte salió el {sent}."
    return True, (
        f"El sitio no se actualiza hace {span(age)}: la última actualización de latest.json es del {when}, hora de Perú. "
        "Revisar el equipo que corre pipeline/actualizar_local.ps1 (¿apagado, sin conexión, sin sesión?) y la "
        "pestaña Actions de GitHub (¿falló «Publicar el sitio»?). Este aviso sale una vez por corte."
    )


def download(url: str, attempts: int = 3) -> dict:
    """Pide el archivo sin caché intermedia; reintenta con espera creciente."""
    request = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "ObservatorioPiura-vigilancia"})
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.loads(response.read().decode("utf-8"))
        except (OSError, ValueError):
            if attempt == attempts:
                raise
            time.sleep(10 * attempt)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--url")
    source.add_argument("--archivo")
    parser.add_argument("--ahora", help="hora del reloj en ISO 8601 (para probar)")
    parser.add_argument("--ultimo-aviso", default="", help="hora de la última corrida de vigilancia que falló (ISO 8601)")
    args = parser.parse_args(argv)
    now = parse_utc(args.ahora) if args.ahora else datetime.now(timezone.utc)
    try:
        last_alert = parse_utc(args.ultimo_aviso) if args.ultimo_aviso.strip() else None
    except ValueError:
        last_alert = None
    try:
        if args.url:
            latest = download(args.url)
        else:
            with open(args.archivo, encoding="utf-8") as f:
                latest = json.load(f)
        failed, message = verdict(latest, now, last_alert)
    except (OSError, ValueError, KeyError, TypeError) as err:
        # Formato de anotación de GitHub Actions: queda resaltado en el registro, sin hacer fallar la corrida.
        print(f"::warning title=No se pudo leer latest.json::{args.url or args.archivo}: {err}")
        return 0
    if failed:
        print(f"::error title=Sitio desactualizado::{message}")
        return 1
    print(message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
