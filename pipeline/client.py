"""Cliente HTTP con User-Agent del proyecto, timeouts y reintentos con backoff."""

from __future__ import annotations

import logging
import time
from typing import Any

import requests

from pipeline.settings import USER_AGENT

log = logging.getLogger(__name__)


class FetchError(RuntimeError):
    """La fuente no respondió con un JSON válido tras los reintentos."""


class Client:
    def __init__(
        self,
        timeout: float = 60.0,
        retries: int = 3,
        backoff: float = 5.0,
        min_interval: float = 1.0,
    ) -> None:
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})
        self.timeout = timeout
        self.retries = retries
        self.backoff = backoff
        self.min_interval = min_interval
        self._last_request = 0.0

    def _pace(self) -> None:
        wait = self.min_interval - (time.monotonic() - self._last_request)
        if wait > 0:
            time.sleep(wait)
        self._last_request = time.monotonic()

    def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        last_error: Exception | None = None
        for attempt in range(1, self.retries + 1):
            self._pace()
            try:
                resp = self.session.get(url, params=params, timeout=self.timeout)
                if resp.status_code >= 500 or resp.status_code == 429:
                    raise FetchError(f"HTTP {resp.status_code}")
                resp.raise_for_status()
                return resp.json()
            except (requests.RequestException, ValueError, FetchError) as exc:
                last_error = exc
                log.warning("Fallo %s (intento %d/%d): %s", url, attempt, self.retries, exc)
                if attempt < self.retries:
                    time.sleep(self.backoff * 2 ** (attempt - 1))
        raise FetchError(f"{url}: {last_error}")
