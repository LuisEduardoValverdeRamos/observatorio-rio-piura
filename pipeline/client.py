"""Cliente HTTP con User-Agent del proyecto, timeouts, reintentos con backoff y corte por servidor caído."""

from __future__ import annotations

import atexit
import logging
import os
import re
import tempfile
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import certifi
import requests

from pipeline.settings import CONFIG_DIR, SENAMHI_API, SENAMHI_API_PUBLIC, USER_AGENT

log = logging.getLogger(__name__)


class FetchError(RuntimeError):
    """La fuente no respondió con un JSON válido tras los reintentos."""


# D99: con el relevo (SENAMHI_API distinta de la pública), su dirección no sale en lo que se guarda o se publica.
RELAY = SENAMHI_API != SENAMHI_API_PUBLIC


def public_text(text: str, base: str = SENAMHI_API) -> str:
    """El texto con la dirección y el servidor del relevo cambiados por los de SENAMHI: los mensajes de error van a
    data/status.json, que se publica, y a los registros. Sin relevo, igual."""
    if not text or base == SENAMHI_API_PUBLIC:
        return text
    host, public_host = urlsplit(base).netloc, urlsplit(SENAMHI_API_PUBLIC).netloc
    text = str(text).replace(base, SENAMHI_API_PUBLIC)
    # urllib3 escribe el servidor en minúsculas: se cambia sin distinguir mayúsculas. Sin servidor, nada (un reemplazo
    # vacío metería el de SENAMHI entre cada letra).
    return re.sub(re.escape(host), public_host, text, flags=re.IGNORECASE) if host else text


def relay_headers(url: str, base: str = SENAMHI_API) -> dict[str, str]:
    """La clave del relevo (X-Relevo-Clave, de RELEVO_CLAVE) solo para las consultas que van al relevo: nunca al
    GeoServer de SENAMHI, al PECHP ni a otro servidor."""
    key = os.environ.get("RELEVO_CLAVE", "")
    return {"X-Relevo-Clave": key} if key and base != SENAMHI_API_PUBLIC and url.startswith(base + "/") else {}


def ca_bundle() -> str:
    """Raíces de certifi más los certificados intermedios de pipeline/config/certs/.

    Algunos servidores públicos (p. ej. servicios.regionpiura.gob.pe) no envían su certificado
    intermedio. Se agrega aquí el intermedio público de la CA en vez de desactivar la verificación.
    """
    extra = sorted((CONFIG_DIR / "certs").glob("*.pem"))
    if not extra:
        return certifi.where()
    parts = [Path(certifi.where()).read_text(encoding="utf-8")] + [p.read_text(encoding="utf-8") for p in extra]
    fd, bundle = tempfile.mkstemp(prefix="observatorio-piura-ca-", suffix=".pem")
    with open(fd, "w", encoding="utf-8") as fh:
        fh.write("\n".join(parts))
    atexit.register(os.remove, bundle)
    return bundle


class Client:
    """Si un servidor no acepta conexión, no responde o responde 5xx en `breaker` consultas
    seguidas (cada una con sus reintentos), las demás consultas a ese servidor en la misma
    corrida fallan sin conectarse. Así una caída de SENAMHI no alarga la corrida más allá de
    unos minutos. Un 4xx o una respuesta ilegible no cuentan: el servidor sí respondió."""

    def __init__(
        self,
        timeout: tuple[float, float] = (10.0, 60.0),
        retries: int = 3,
        backoff: float = 5.0,
        min_interval: float = 1.0,
        breaker: int = 2,
    ) -> None:
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})
        self.session.verify = ca_bundle()
        self.timeout = timeout
        self.retries = retries
        self.backoff = backoff
        self.min_interval = min_interval
        self.breaker = breaker
        self._failures: dict[str, int] = {}
        self._last_request = 0.0

    def _pace(self) -> None:
        wait = self.min_interval - (time.monotonic() - self._last_request)
        if wait > 0:
            time.sleep(wait)
        self._last_request = time.monotonic()

    def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        return self._get(url, params, lambda resp: resp.json())

    def get_text(self, url: str, params: dict[str, Any] | None = None) -> str:
        return self._get(url, params, lambda resp: resp.content.decode("utf-8-sig"))

    def _get(self, url: str, params: dict[str, Any] | None, parse) -> Any:
        host = urlsplit(url).netloc
        if self._failures.get(host, 0) >= self.breaker:
            raise FetchError(public_text(f"{host} no responde en esta corrida; no se reintenta"))
        headers = relay_headers(url)
        last_error: Exception | None = None
        unreachable = True
        for attempt in range(1, self.retries + 1):
            self._pace()
            try:
                resp = self.session.get(url, params=params, timeout=self.timeout, **({"headers": headers} if headers else {}))
            except (requests.ConnectionError, requests.Timeout) as exc:
                last_error = exc
            except requests.RequestException as exc:
                last_error, unreachable = exc, False
            else:
                if 400 <= resp.status_code < 500 and resp.status_code != 429:
                    # Un 4xx no se arregla reintentando (cortesía con la fuente); el servidor sí respondió.
                    self._failures[host] = 0
                    raise FetchError(public_text(f"{url}: HTTP {resp.status_code}"))
                if resp.status_code < 400:
                    try:
                        data = parse(resp)
                    except ValueError as exc:
                        last_error, unreachable = exc, False
                    else:
                        self._failures[host] = 0
                        return data
                else:
                    # 5xx o 429: el servidor está caído o saturado; cuenta para el corte.
                    last_error = FetchError(f"HTTP {resp.status_code}")
            log.warning("Fallo %s (intento %d/%d): %s", public_text(url), attempt, self.retries, public_text(str(last_error)))
            if attempt < self.retries:
                time.sleep(self.backoff * 2 ** (attempt - 1))
        self._failures[host] = self._failures.get(host, 0) + 1 if unreachable else 0
        raise FetchError(public_text(f"{url}: {last_error}"))
