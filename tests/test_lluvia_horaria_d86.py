"""D86: la lluvia de cada hora en todas las estaciones automáticas de Piura (las de la consulta nacional que el catálogo
de SENAMHI pone en el departamento 20), con el distrito del catálogo y, para cada distrito, sus estaciones y las más
cercanas. Sin consultar ningún servidor."""

from __future__ import annotations

import json
from datetime import timedelta
from types import SimpleNamespace

from pipeline import run
from pipeline.bulletin import text
from pipeline.client import FetchError
from pipeline.models import RainNow
from pipeline.settings import LIMA, load_config
from pipeline.transform import rain_hourly
from tests.test_run import NOW, FakeClient, history_root, tracker  # noqa: F401 — fixtures

LANCONES, NACARA, OTHER = "472FD6CE", "47E0415A", "999999"


def catalog_rows():
    def row(code, name, type_id, dept, prov, dist, lat, lon):
        return {"stationId": code, "name": name, "typeId": type_id, "categoryAbbreviation": "EMA", "subTypeId": "A",
                "departmentId": dept, "provinceId": prov, "districtId": dist, "latitude": str(lat), "longitude": str(lon),
                "altitude": 100}
    return [
        # La estación Lancones: en el catálogo, Lancones (Sullana, 06-04); el cruce con los límites la pone en Querecotillo.
        row(LANCONES, "LANCONES", "M", "20", "06", "04", -4.6429, -80.5472),
        row(NACARA, "PUENTE ÑACARA", "H", "20", "04", "01", -5.112894, -80.172974),
        row(OTHER, "FUERA DE PIURA", "M", "15", "01", "01", -12.0, -77.0),
        row("472F6540", "CHULUCANAS", "M", "20", "04", "01", -5.10844, -80.16954),
    ]


def series(*pairs):
    """La respuesta de /time-series con lluvia a esas horas de Lima del 4-dic: [(«HH:MM», mm)]."""
    return {"status": True, "data": {"columns": ["N_LLUVIA"], "readings": [
        {"date": "04/12/2026", "time": t, "values": [{"column": "N_LLUVIA", "value": v}]} for t, v in pairs]}}


class CountingClient(FakeClient):
    def __init__(self, responses):
        super().__init__(responses)
        self.urls = []

    def get_json(self, url, params=None):
        self.urls.append(url)
        return super().get_json(url, params)


def client(fail=()):
    responses = {f"/stations/{code}/time-series": FetchError("HTTP 500") for code in fail}
    responses.update({
        "/station/stations/actives": {"status": True, "data": catalog_rows()},
        "/station/variables/LLUVIA/stations": {"status": True, "data": [
            {"stationId": LANCONES, "lastValidAt": "2026-12-04T10:00:00", "value": 4.0},
            {"stationId": NACARA, "lastValidAt": "2026-12-04T10:00:00", "value": 1.5},
            {"stationId": OTHER, "lastValidAt": "2026-12-04T10:00:00", "value": 9.0},
            {"stationId": "472F6540", "lastValidAt": "2026-12-04T10:00:00", "value": 0.1},
        ]},
        "/time-series": series(("08:00", 2.0), ("09:00", 0.5), ("10:00", 4.0)),
    })
    return CountingClient(responses)


def test_todas_las_automaticas_de_piura_con_el_distrito_del_catalogo(tmp_path, monkeypatch, tracker, history_root):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    cfg = load_config()
    rain = run.fetch_rain(client(), cfg, NOW, tracker)
    codes = [r.code for r in rain]
    # Primero las de rain_stations, en su orden; después las demás de Piura, por nombre. La de otro departamento, no.
    assert codes[:len(cfg.rain_stations)] == [s.code for s in cfg.rain_stations]
    assert codes[len(cfg.rain_stations):] == [LANCONES, NACARA]
    by = {r.code: r for r in rain}
    lan = by[LANCONES]
    assert (lan.name, lan.ubigeo, lan.district, lan.zone, lan.basin) == ("Lancones", "200604", "Lancones", None, None)
    assert (lan.lat, lan.lon) == (-4.6429, -80.5472)
    assert (lan.last_hour_mm, lan.sum_24h_mm, lan.hours_24h, lan.quality) == (4.0, 6.5, 3, "ok")
    # El nombre de una hidrológica, de stations.yml; las de rain_stations conservan su zona.
    assert by[NACARA].name == "Puente Ñácara" and by[NACARA].ubigeo == "200401"
    assert by["472F6540"].zone == "sierra" and by["472F6540"].district == "Chulucanas"
    assert "13 estaciones de lluvia horaria en Piura" in tracker.items["senamhi_api_lluvia"].detail


def test_la_lluvia_de_una_hidrologica_no_pisa_su_caudal(tmp_path, monkeypatch, tracker, history_root):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    run.fetch_rain(client(), load_config(), NOW, tracker)
    month = history_root / "2026-12"
    assert (month / f"{NACARA}-lluvia.csv").exists()
    assert not (month / f"{NACARA}.csv").exists(), "el archivo con el código es el del caudal"
    assert (month / f"{LANCONES}.csv").exists()


def test_si_falla_la_serie_de_una_queda_lo_archivado_y_se_marca(tmp_path, monkeypatch, tracker, history_root):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    cfg = load_config()
    run.fetch_rain(client(), cfg, NOW, tracker)
    later = NOW + timedelta(hours=1)
    rain = {r.code: r for r in run.fetch_rain(client(fail=[LANCONES]), cfg, later, tracker)}
    lan = rain[LANCONES]
    assert lan.series_failed is True and lan.last_hour_mm == 4.0 and lan.quality == "ok"
    assert rain[NACARA].series_failed is False
    assert "sin su serie de 48 horas: Lancones" in tracker.items["senamhi_api_lluvia"].detail


def test_sin_dato_en_3_horas_queda_vieja(tmp_path, monkeypatch, tracker, history_root):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    rain = {r.code: r for r in run.fetch_rain(client(), load_config(), NOW + timedelta(hours=4), tracker)}
    assert rain[LANCONES].quality == "stale"


def test_el_catalogo_se_consulta_una_vez_al_dia(tmp_path, monkeypatch, tracker, history_root):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    cfg = load_config()
    first = client()
    run.fetch_rain(first, cfg, NOW, tracker)
    saved = json.loads((tmp_path / run.RAIN_CATALOG_CACHE).read_text(encoding="utf-8"))
    assert saved["date"] == "2026-12-04" and {r["stationId"] for r in saved["stations"]} == {LANCONES, NACARA, "472F6540"}
    assert sum("/actives" in u for u in first.urls) == 1
    again = client()
    run.fetch_rain(again, cfg, NOW + timedelta(hours=1), tracker)
    assert not any("/actives" in u for u in again.urls)
    # Otro día (hora de Lima), otra vez; si falla, sirve el guardado.
    tomorrow = (NOW.astimezone(LIMA) + timedelta(days=1)).replace(hour=8).astimezone(NOW.tzinfo)
    broken = client()
    broken.responses = {"/station/stations/actives": FetchError("HTTP 503"), **broken.responses}
    rain = {r.code: r for r in run.fetch_rain(broken, cfg, tomorrow, tracker)}
    assert rain[LANCONES].ubigeo == "200604"


def test_sin_consulta_siguen_las_de_la_corrida_anterior(tmp_path, monkeypatch, tracker, history_root):
    monkeypatch.setattr(run, "CACHE_DIR", tmp_path)
    previous = {"rain_now": [{"code": LANCONES, "name": "Lancones", "ubigeo": "200604", "district": "Lancones",
                              "lat": -4.6429, "lon": -80.5472}]}
    rain = {r.code: r for r in run.fetch_rain(None, load_config(), NOW, tracker, previous)}
    assert rain[LANCONES].district == "Lancones" and rain[LANCONES].last_hour_mm is None


def test_cada_distrito_con_sus_estaciones_y_las_mas_cercanas():
    def st(code, ubigeo, lat, lon):
        return SimpleNamespace(code=code, ubigeo=ubigeo, lat=lat, lon=lon)
    stations = [st("105134", "200104", -5.19323, -80.62098), st("105112", "200104", -5.17528, -80.61654),
                st(LANCONES, "200604", -4.6429, -80.5472)]
    out = rain_hourly.by_district(stations, rain_hourly.capitals())
    assert len(out) == 65
    assert out["200104"]["own"] == ["105112", "105134"]
    piura = out["200101"]
    assert piura["own"] == [] and piura["near"][0] == ("105134", 0.8) and piura["near"][1][0] == "105112"
    assert [c for c, _ in out["200604"]["near"]] == ["105112", "105134"] and out["200604"]["own"] == [LANCONES]
    assert rain_hourly.title_name("CORRAL DEL MEDIO") == "Corral del Medio"
    assert rain_hourly.ubigeo_of({"provinceId": "06", "districtId": "04"}) == "200604"


def test_el_boletin_y_los_latest_anteriores_con_las_estaciones_sin_zona():
    at = NOW.astimezone(LIMA).replace(minute=0, second=0, microsecond=0)
    row = dict(time_local=at, last_hour_mm=30.0, sum_24h_mm=30.0, hours_24h=1, quality="ok")
    other = RainNow(code=LANCONES, name="Lancones", zone=None, **row)
    sierra = RainNow(code="472F6540", name="Chulucanas", basin="Piura", **{**row, "last_hour_mm": 2.0})
    latest = SimpleNamespace(rain_now=[other, sierra])
    # La sierra y la ciudad del boletín no cuentan las demás estaciones.
    assert text._last_hour_line(latest, NOW).endswith("2,0 mm en Chulucanas")
    assert text.city_rain_line(latest, NOW) == ""
    # Un latest.json anterior, sin los campos nuevos: de la sierra, con su cuenca.
    old = RainNow.model_validate({"code": "1", "name": "X", "basin": "Piura", "time_local": None, "last_hour_mm": None,
                                  "sum_24h_mm": None, "hours_24h": 0, "quality": "missing"})
    assert (old.zone, old.ubigeo, old.series_failed) == ("sierra", None, False)
