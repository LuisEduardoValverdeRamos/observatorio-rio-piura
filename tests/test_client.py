"""Cortacircuito del cliente HTTP: una caída del servidor no debe alargar la corrida."""

from __future__ import annotations

import pytest
import requests

from pipeline.client import Client, FetchError


class FakeSession:
    def __init__(self, error: Exception | None = None, status: int = 200) -> None:
        self.error = error
        self.status = status
        self.calls = 0
        self.headers: dict[str, str] = {}

    def get(self, url, params=None, timeout=None):
        self.calls += 1
        if self.error:
            raise self.error
        resp = requests.Response()
        resp.status_code = self.status
        resp._content = b'{"status": true}'
        return resp


def _client(session: FakeSession) -> Client:
    client = Client(retries=2, backoff=0, min_interval=0, breaker=2)
    client.session = session
    return client


def test_breaker_opens_after_unreachable_host():
    session = FakeSession(error=requests.ConnectionError("refused"))
    client = _client(session)
    for _ in range(2):
        with pytest.raises(FetchError):
            client.get_json("https://servicios.example/a")
    calls = session.calls
    with pytest.raises(FetchError, match="no responde"):
        client.get_json("https://servicios.example/b")
    assert session.calls == calls


def test_client_errors_are_not_retried_and_do_not_open_breaker():
    session = FakeSession(status=404)
    client = _client(session)
    for _ in range(3):
        with pytest.raises(FetchError):
            client.get_json("https://servicios.example/a")
    assert session.calls == 3


def test_server_errors_open_breaker():
    session = FakeSession(status=503)
    client = _client(session)
    for _ in range(2):
        with pytest.raises(FetchError):
            client.get_json("https://servicios.example/a")
    with pytest.raises(FetchError, match="no responde"):
        client.get_json("https://servicios.example/b")
    assert session.calls == 4


def test_success_returns_json():
    client = _client(FakeSession())
    assert client.get_json("https://servicios.example/a") == {"status": True}
