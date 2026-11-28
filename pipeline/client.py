"""Cliente HTTP con User-Agent del proyecto, timeouts, reintentos con backoff y corte por servidor caído."""

from __future__ import annotations

import logging
import tempfile
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import certifi
import requests

from pipeline.settings import CONFIG_DIR, USER_AGENT

log = logging.getLogger(__name__)


class FetchError(RuntimeError):
    """La fuente no respondió con un JSON válido tras los reintentos."""


def ca_bundle() -> str:
    """Raíces de certifi más los certificados intermedios de pipeline/config/certs/.

    Algunos servidores públicos (p. ej. servicios.regionpiura.gob.pe) no envían su certificado
    intermedio. Se agrega aquí el intermedio público de la CA en vez de desactivar la verificación.
    """
    extra = sorted((CONFIG_DIR / "certs").glob("*.pem"))
    if not extra:
        return certifi.where()
    bundle = Path(tempfile.gettempdir()) / "observatorio-piura-ca.pem"
    parts = [Path(certifi.where()).read_text(encoding="utf-8")] + [p.read_text(encoding="utf-8") for p in extra]
    bundle.write_text("\n".join(parts), encoding="utf-8")
    return str(bundle)


class Client:
    """Si un servidor no acepta conexión o no responde en `breaker` consultas seguidas
    (cada una con sus reintentos), las demás consultas a ese servidor en la misma corrida
    fallan sin conectarse. Así una caída de SENAMHI no alarga la corrida más allá de unos
    minutos. Un error HTTP de una estación puntual no cuenta: el servidor sí respondió."""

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
            raise FetchError(f"{host} no responde en esta corrida; no se reintenta")
        last_error: Exception | None = None
        unreachable = True
        for attempt in range(1, self.retries + 1):
            self._pace()
            try:
                resp = self.session.get(url, params=params, timeout=self.timeout)
                if resp.status_code >= 500 or resp.status_code == 429:
                    raise FetchError(f"HTTP {resp.status_code}")
                resp.raise_for_status()
                data = parse(resp)
            except (requests.RequestException, ValueError, FetchError) as exc:
                last_error = exc
                if not isinstance(exc, (requests.ConnectionError, requests.Timeout)):
                    unreachable = False
                log.warning("Fallo %s (intento %d/%d): %s", url, attempt, self.retries, exc)
                if attempt < self.retries:
                    time.sleep(self.backoff * 2 ** (attempt - 1))
                continue
            self._failures[host] = 0
            return data
        self._failures[host] = self._failures.get(host, 0) + 1 if unreachable else 0
        raise FetchError(f"{url}: {last_error}")
