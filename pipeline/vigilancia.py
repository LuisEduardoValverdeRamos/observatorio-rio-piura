"""Vigilancia del sitio publicado: avisa si los caudales del sitio dejaron de actualizarse.

Lo corre cada hora .github/workflows/vigilancia.yml (minuto 50; los datos llegan cerca del minuto 20, D14). Mira dos
horas del latest.json publicado: `generated_at_utc` (la última vez que el equipo armó y subió los datos) y, en
`sources`, la última consulta de caudales a SENAMHI que respondió (`senamhi_api_hydrogram`, D63). El corte empieza en
la más vieja de las dos: el equipo apagado o sin conexión, o SENAMHI que no responde aunque el equipo siga
publicando (pasó el 15-dic desde las 19:20). Falla si el corte tiene 2 horas o más y todavía no hubo aviso de él:
GitHub manda un correo por cada corrida que falla (la programada y la lanzada por el disparador de Cloudflare, D102),
y así llega uno por corte y no uno por hora. El
workflow le pasa la hora de la última corrida de vigilancia que falló (--ultimo-aviso); si es posterior al
momento en que el corte cumplió 2 horas, el aviso ya salió. Así no importa si GitHub atrasa u omite una
corrida.

D84: también falla si una estación ya no figura entre las estaciones hidrológicas de SENAMHI (`gone_since` en
`stations`, que pone run.py) y no tiene dato al día: pasó con Tambogrande el 23-dic-2026 y en el sitio solo se veía «sin
dato». Falla una vez por estación, entre las 2 y las 4 horas desde `gone_since` (así un aviso del sitio cortado de días
después no se confunde con este y una corrida atrasada no lo pierde), si la última corrida que falló no es de ese
tramo (con 15 minutos de margen: la hora de la corrida es la de su creación, un poco antes que la del script). Si el
sitio o los caudales están cortados, ese aviso sale primero y nombra también las estaciones retiradas. Queda un
cruce: el aviso de una estación cuenta como «último aviso» para la regla del archivo ilegible (no repite antes de 24
horas) y al revés.

D92 (a pedido de Luis, 26-dic-2026): el correo dice lo mismo que el sitio, «SENAMHI retiró de su monitoreo de caudal…»,
con el día y la primera actualización sin la estación. Una fecha conocida en pipeline/config/stations.yml (la de
Tambogrande, 23-dic) manda sobre la que guardó la detección; si ya pasaron las 4 horas desde ella, no hay correo.

Si no se puede leer el archivo (el sitio caído, latest.json roto o sin la hora), lo vuelve a intentar a los 3 minutos;
si la segunda lectura también falla, falla (D77, auditoría B2). Para no mandar un correo por hora con el sitio caído,
no falla si la última corrida de vigilancia que falló es de las 24 horas anteriores: lo dice en el registro.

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
# Archivo ilegible (D77): segunda lectura a los 3 minutos; un aviso por día como mucho mientras siga ilegible.
RETRY_AFTER_S = 180
UNREADABLE_REPEAT = timedelta(hours=24)
READ_ERRORS = (OSError, ValueError, KeyError, TypeError, AttributeError)
LIMA = timezone(timedelta(hours=-5))
# Las series de caudal: la misma consulta que mira run.py para no repetir consultas (minutes_since_last_fetch).
RIVERS_SOURCE = "senamhi_api_hydrogram"
# D84: estación retirada. Dato al día: 3 horas, como isLive en el sitio; tramo del aviso y margen de la hora de la corrida.
LIVE_FOR = timedelta(hours=3)
GONE_WINDOW = timedelta(hours=2)
RUN_SLACK = timedelta(minutes=15)


def parse_utc(text: str) -> datetime:
    t = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def age_of(latest: dict, now: datetime) -> timedelta:
    return now - parse_utc(latest["generated_at_utc"])


def sources_of(latest: dict) -> list[dict]:
    sources = latest.get("sources")
    return [s for s in sources if isinstance(s, dict)] if isinstance(sources, list) else []


def rivers_fetched(latest: dict) -> datetime | None:
    """Hora de la última consulta de caudales que respondió; None si latest.json no la trae o no se lee."""
    for s in sources_of(latest):
        if s.get("source") == RIVERS_SOURCE and s.get("last_success_utc"):
            try:
                return parse_utc(s["last_success_utc"])
            except (TypeError, ValueError):
                return None
    return None


def gone_stations(latest: dict, now: datetime) -> list[tuple[str, str, datetime, str | None]]:
    """(nombre, código, desde, último dato) de las estaciones que SENAMHI retiró (D84) y no tienen dato al día,
    de la más antigua a la más nueva. Una hora ilegible no cuenta."""
    stations = latest.get("stations")
    out = []
    for s in stations if isinstance(stations, list) else []:
        if not isinstance(s, dict) or not s.get("gone_since"):
            continue
        try:
            since = parse_utc(s["gone_since"])
            last = s.get("time_local")
            if last and s.get("value") is not None and now - parse_utc(last) <= LIVE_FOR:
                continue
            out.append((str(s.get("name") or s.get("code")), str(s.get("code") or ""), since, last))
        except (TypeError, ValueError):
            continue
    return sorted(out, key=lambda g: g[2])


def gone_text(gone: list[tuple[str, str, datetime, str | None]]) -> str:
    """«Tambogrande (47E0522C), el 23-12-2026 (primera actualización sin ella: 12:43; último dato: 22-12-2026 14:00)»;
    varias, separadas por «; »."""
    def last(t: str | None) -> str:
        try:
            return f"último dato: {lima(parse_utc(t))}" if t else "sin dato en 72 horas"
        except (TypeError, ValueError):
            return "último dato ilegible"
    return "; ".join(
        f"{name} ({code}), el {lima(since)[:10]} (primera actualización sin ella: {lima(since)[11:]}; {last(t)})"
        for name, code, since, t in gone
    )


def span(age: timedelta) -> str:
    """«2 h 35 min»."""
    minutes = max(0, int(age.total_seconds() // 60))
    return f"{minutes // 60} h {minutes % 60} min" if minutes >= 60 else f"{minutes} min"


def lima(t: datetime) -> str:
    return t.astimezone(LIMA).strftime("%d-%m-%Y %H:%M")


def verdict(latest: dict, now: datetime, last_alert: datetime | None = None) -> tuple[bool, str]:
    """(falla, mensaje). Primero el corte del sitio o de los caudales (site_verdict); si no falla, falla si una estación
    lleva entre 2 y 4 horas fuera de la lista de SENAMHI y last_alert no es de ese tramo (D84)."""
    failed, message = site_verdict(latest, now, last_alert)
    gone = gone_stations(latest, now)
    if not gone:
        return failed, message
    if failed:
        return True, f"{message} Además, estaciones que SENAMHI retiró de su monitoreo de caudal: {gone_text(gone)}."
    due = [g for g in gone if ALERT_FROM <= now - g[2] < ALERT_FROM + GONE_WINDOW
           and not (last_alert is not None and last_alert >= g[2] + ALERT_FROM - RUN_SLACK)]
    if not due:
        return False, f"{message} Estaciones que SENAMHI retiró de su monitoreo de caudal: {gone_text(gone)}."
    return True, (
        f"SENAMHI retiró de su monitoreo de caudal {'una estación' if len(gone) == 1 else f'{len(gone)} estaciones'}: {gone_text(gone)}. "
        "Ya no figura entre sus estaciones hidrológicas (servicios.senamhi.gob.pe/api/hydrology/stations?product=MONITORING) "
        "y su serie responde «No existe una estación hidrológica con el código…». El sitio dice que SENAMHI la retiró de "
        "su monitoreo de caudal y, si el PECHP la informa, da su dato de las 07:00. Revisar en el Observatorio SENAMHI si "
        "la retiraron o si cambió de código; si cambió, poner el nuevo en pipeline/config/stations.yml. Este aviso sale "
        "una vez por estación."
    )


def site_verdict(latest: dict, now: datetime, last_alert: datetime | None = None) -> tuple[bool, str]:
    """(falla, mensaje). Falla si el corte (desde la más vieja entre la última actualización y la última consulta de
    caudales que respondió) tiene 2 horas o más y last_alert (la última corrida de vigilancia que falló) no es de
    este corte."""
    generated = parse_utc(latest["generated_at_utc"])
    fetched = rivers_fetched(latest)
    start = generated if fetched is None else min(generated, fetched)
    site_stale = now - generated >= ALERT_FROM
    if now - start < ALERT_FROM:
        message = f"Al día: la última actualización tiene {span(now - generated)} ({lima(generated)}, hora de Perú)"
        if fetched is not None:
            message += f"; la última consulta de caudales, {span(now - fetched)}"
        return False, message + "."
    if last_alert is not None and last_alert >= start + ALERT_FROM:
        what = "Sigue sin actualizarse" if site_stale else "Los caudales siguen sin actualizarse"
        return False, (
            f"{what}: {span(now - start)} desde el {lima(start)}, hora de Perú. "
            f"El aviso de este corte salió el {lima(last_alert)}."
        )
    if site_stale:
        return True, (
            f"El sitio no se actualiza hace {span(now - generated)}: la última actualización de latest.json es del "
            f"{lima(generated)}, hora de Perú. "
            "Revisar el equipo que corre pipeline/actualizar_local.ps1 (¿apagado, sin conexión, sin sesión?) y la "
            "pestaña Actions de GitHub (¿falló «Publicar el sitio»?). Este aviso sale una vez por corte."
        )
    failing = [s["source"] for s in sources_of(latest) if s.get("ok") is False and s.get("source")]
    return True, (
        f"SENAMHI no responde: el sitio se actualizó hace {span(now - generated)}, pero la última consulta de caudales "
        f"que respondió es del {lima(fetched)}, hora de Perú (hace {span(now - fetched)}). "
        + (f"Fallan en la última corrida del equipo: {', '.join(failing)}. " if failing else "")
        + "Primero, ¿hay una VPN activa en el equipo que corre pipeline/actualizar_local.ps1? SENAMHI corta las "
        "conexiones que salen por servidores de fuera, como las de una VPN (pasó el 15 y 16-dic). Si no hay VPN y "
        "servicios.senamhi.gob.pe tampoco abre desde otra red (el celular con datos), es una caída de SENAMHI; si "
        "abre, revisar la conexión del equipo (data/cache/actualizar_local.log). Este aviso sale una vez por corte."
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


def check(args: argparse.Namespace, now: datetime, last_alert: datetime | None) -> tuple[bool, str, str]:
    """(falla, título, mensaje) con el latest.json publicado. Lanza READ_ERRORS si no se puede leer o le falta la hora."""
    if args.url:
        latest = download(args.url)
    else:
        with open(args.archivo, encoding="utf-8") as f:
            latest = json.load(f)
    failed, message = verdict(latest, now, last_alert)
    site_failed, _ = site_verdict(latest, now, last_alert)
    if age_of(latest, now) >= ALERT_FROM:
        title = "Sitio desactualizado"
    elif site_failed:
        title = "SENAMHI no responde"
    else:
        title = "Estación retirada por SENAMHI"
    return failed, title, message


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--url")
    source.add_argument("--archivo")
    parser.add_argument("--ahora", help="hora del reloj en ISO 8601 (para probar)")
    parser.add_argument("--ultimo-aviso", default="", help="hora de la última corrida de vigilancia que falló (ISO 8601)")
    parser.add_argument("--pausa", type=int, default=RETRY_AFTER_S, help="segundos antes de la segunda lectura (para probar)")
    args = parser.parse_args(argv)
    now = parse_utc(args.ahora) if args.ahora else datetime.now(timezone.utc)
    try:
        last_alert = parse_utc(args.ultimo_aviso) if args.ultimo_aviso.strip() else None
    except ValueError:
        last_alert = None
    where = args.url or args.archivo
    try:
        failed, title, message = check(args, now, last_alert)
    except READ_ERRORS as err:
        # Formato de anotación de GitHub Actions: queda resaltado en el registro.
        print(f"::warning title=No se pudo leer latest.json::{where}: {err}. Segunda lectura en {args.pausa} s.")
        time.sleep(args.pausa)
        try:
            failed, title, message = check(args, now, last_alert)
        except READ_ERRORS as err2:
            if last_alert is not None and timedelta(0) <= now - last_alert < UNREADABLE_REPEAT:
                print(f"::warning title=No se puede leer latest.json::{where}: {err2}. El último aviso de vigilancia salió el "
                      f"{lima(last_alert)}, hora de Perú: no se repite antes de 24 horas.")
                return 0
            print(f"::error title=No se puede leer latest.json::{where}: {err2}. Falló dos veces seguidas, con "
                  f"{args.pausa} s entre una y otra. Revisar si el sitio abre y si latest.json se publicó entero "
                  "(pestaña Actions de GitHub, «Publicar el sitio»).")
            return 1
    if failed:
        print(f"::error title={title}::{message}")
        return 1
    print(message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
