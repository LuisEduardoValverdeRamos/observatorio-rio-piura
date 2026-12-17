"""Bajo Piura, Lluvia y Avisos: lluvia diaria reconsultada en la mañana, zonas de lluvia y páginas armadas."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest
import yaml

from pipeline import run
from pipeline.models import RainDay, RainDayStation
from pipeline.settings import CONFIG_DIR, IMPACTS_PATH, LIMA

NBSP = " "


class CountingClient:
    """Responde a la lista diaria de lluvia con la lista que se le dé y cuenta las consultas."""

    def __init__(self, n_stations: int) -> None:
        self.n = n_stations
        self.calls = 0

    def get_json(self, url, params=None):
        assert "/meteorology/observations" in url, f"consulta no prevista: {url}"
        self.calls += 1
        stations = [{"code": str(100000 + i), "name": f"E{i}", "district": "PIURA", "value": 1.0} for i in range(self.n)]
        return {"status": True, "data": {"date": params["date"], "stations": stations}}


def lima(day: int, hour: int, minute: int = 20) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=LIMA).astimezone(UTC)


def save_cache(folder: Path, date: str, n: int, fetched: datetime | None) -> None:
    report = RainDay(
        date=date,
        stations=[RainDayStation(code=str(i), name=f"E{i}", district="PIURA", value_mm=1.0) for i in range(n)],
        reporting=n,
        source="SENAMHI",
        fetched_at_utc=fetched,
    )
    (folder / "rain_day.json").write_text(report.model_dump_json(), encoding="utf-8")


@pytest.fixture
def cache(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    return tmp_path


def test_rain_day_rechecks_each_run_until_noon_and_keeps_the_longest_list(cache):
    save_cache(cache, "2026-12-09", 13, lima(10, 7, 34))
    # 09:20: SENAMHI ya trae 31 estaciones; se reemplaza, con la hora de esta consulta.
    now = lima(10, 9)
    client = CountingClient(31)
    day = run.fetch_rain_day(client, now, run.SourceTracker(now))
    assert client.calls == 1 and day.reporting == 31 and day.fetched_at_utc == now
    # 10:20: trae menos (20); se queda la de 31 y su hora, y el registro lo dice.
    now2 = lima(10, 10)
    tracker = run.SourceTracker(now2)
    client = CountingClient(20)
    day = run.fetch_rain_day(client, now2, tracker)
    assert client.calls == 1 and day.reporting == 31 and day.fetched_at_utc == now
    assert "se conserva la consulta anterior, con 31" in tracker.items["senamhi_api_lluvia_diaria"].detail
    # 11:20: el mismo número; se queda la más nueva.
    now3 = lima(10, 11)
    day = run.fetch_rain_day(CountingClient(31), now3, run.SourceTracker(now3))
    assert day.reporting == 31 and day.fetched_at_utc == now3
    # 12:20: ya no se consulta.
    client = CountingClient(50)
    tracker = run.SourceTracker(lima(10, 12))
    day = run.fetch_rain_day(client, lima(10, 12), tracker)
    assert client.calls == 0 and day.reporting == 31 and "senamhi_api_lluvia_diaria" not in tracker.items


def test_rain_day_without_yesterday_in_cache_is_fetched_once_even_after_noon(cache):
    save_cache(cache, "2026-12-08", 31, None)
    now = lima(10, 15)
    client = CountingClient(13)
    day = run.fetch_rain_day(client, now, run.SourceTracker(now))
    # Otro día: se reemplaza aunque traiga menos estaciones.
    assert client.calls == 1 and day.date == "2026-12-09" and day.reporting == 13 and day.fetched_at_utc == now
    client = CountingClient(40)
    later = lima(10, 16)
    assert run.fetch_rain_day(client, later, run.SourceTracker(later)).reporting == 13
    assert client.calls == 0


def test_rain_day_empty_answer_keeps_the_cache(cache):
    save_cache(cache, "2026-12-09", 13, lima(10, 7, 34))
    now = lima(10, 8)
    day = run.fetch_rain_day(CountingClient(0), now, run.SourceTracker(now))
    assert day.reporting == 13 and day.fetched_at_utc == lima(10, 7, 34)


def test_old_rain_day_cache_without_fetch_time_still_validates(cache):
    (cache / "rain_day.json").write_text(json.dumps({
        "date": "2026-12-09", "stations": [{"code": "1", "name": "CHULUCANAS", "district": "CHULUCANAS", "value_mm": 2.0}],
        "reporting": 1, "source": "SENAMHI",
    }), encoding="utf-8")
    day = run.fetch_rain_day(None, lima(10, 9), run.SourceTracker(lima(10, 9)))
    assert day.reporting == 1 and day.fetched_at_utc is None


def zone_of(code: str, district: str, cfg: dict) -> str | None:
    """La regla de zoneOf (site/js/lluvia.js): «otras» por código, luego por código (completo o hasta antes de
    un «_»), luego por distrito sin tildes."""
    import unicodedata

    plain = lambda text: unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().upper().strip()
    listed = lambda z: any(code == str(c) or code.startswith(f"{c}_") for c in z.get("stations") or [])
    if listed(cfg["other"]):
        return None
    for z in cfg["zones"]:
        if listed(z):
            return z["id"]
    for z in cfg["zones"]:
        if any(plain(d) == plain(district) for d in z.get("districts") or []):
            return z["id"]
    return None


@pytest.mark.parametrize(
    ("code", "district"),
    [
        # Códigos y distritos como los publicó SENAMHI en rain_day (historial de data/latest.json).
        ("P-5.1753_-80.6165_MIRAFLORES", "MIRAFLORES"),  # 27-nov: con este distrito iba a «Otras estaciones»
        ("P-5.1753_-80.6165_MIRAFLORES", "CASTILLA"),
        ("105063", "CATACAOS"),  # San Miguel
        ("105012", "BERNAL"),
        ("105105", "SECHURA"),  # Chusis
    ],
)
def test_city_and_lower_piura_rain_stations_go_to_their_zone(code, district):
    cfg = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    assert zone_of(code, district, cfg) == "ciudad-bajo-piura"


def test_no_rain_station_code_is_in_two_zones():
    cfg = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    seen = {}
    for z in [*cfg["zones"], {"id": "otras", **cfg["other"]}]:
        for c in z.get("stations") or []:
            assert isinstance(c, str), f"{c!r} debe ir entre comillas en rain_zones.yml"
            assert c not in seen, f"{c} está en {seen[c]} y en {z['id']}"
            seen[c] = z["id"]


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("ahora") / "sitio")


def test_pages_ask_for_latest_json_from_head(site):
    # Como la portada: latest.json se pide en <head>, antes que los scripts; startData usa esa respuesta.
    for name in ["index.html", "bajo-piura.html", "lluvia.html", "avisos.html"]:
        head = (site / name).read_text(encoding="utf-8").split("</head>")[0]
        assert 'window.obsLatest = fetch("data/latest.json"' in head, name


def test_lower_piura_page_has_summary_rain_notice_and_order(site):
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    assert 'id="bajo-sum"' in page and '<div class="bp-rain" id="rain-notice"></div>' in page
    # Riel (veredicto, ciudad, aviso, preguntas, enlaces) y, después, el mapa con lo que viene de aguas arriba antes del
    # dibujo: en el celular, style.css los ordena sin cambiar el HTML.
    order = ['id="bajo-sum"', 'id="bajo"', 'id="rain-notice"', 'class="bp-acc"', 'class="bp-links"', 'id="bajo-more"',
             'class="bp-map"', 'id="bp-tip-m"', 'class="bp-credit"']
    assert [page.index(x) for x in order] == sorted(page.index(x) for x in order)
    # Sin leyenda de estados fija: el color del tramo de la ciudad se explica en el crédito y en la tarjeta.
    assert 'class="map-key"' not in page and "Borde punteado" not in page


def test_lower_piura_comparison_matches_impactos_json(site):
    page = (site / "bajo-piura.html").read_text(encoding="utf-8")
    text = re.search(r'<details id="bajo-compare">(.*?)</details>', page, re.S).group(1)
    impacts = json.loads(IMPACTS_PATH.read_text(encoding="utf-8"))
    rows = next(z for z in impacts["zonas"] if z["id"] == "bajo-piura")["filas"]
    for year, flow in [("2023", 1664), ("2017", 1909)]:
        row = next(r for r in rows if r["anio"] == year and r["caudal"] == flow)
        # El caudal es de Sánchez Cerro, no de Eguiguren, y la página lo dice.
        assert "Sánchez Cerro" in row["donde_se_midio"]
        assert f"{flow // 1000}{NBSP}{flow % 1000:03d}{NBSP}m³/s" in text
        assert any(s["url"] in text for s in row["fuentes"]), f"falta la fuente de {year}"
    assert "Puente Sánchez Cerro" in text and "Puente Eguiguren" in text
    assert 'href="impactos.html#bajo-piura"' in page
