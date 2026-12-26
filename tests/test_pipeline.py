"""Tests mínimos: umbrales, tendencia, parseo de la API, archivo histórico, boletín y esquema."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pipeline import fmt
from pipeline.bulletin.text import headlines, render_bulletin
from pipeline.models import Latest, StationConfig, Thresholds
from pipeline.settings import LIMA, load_config
from pipeline.transform import derive, history
from pipeline.transform.normalize import reading_quality, readings_from_hydrogram, thresholds_from_api

FIXTURES = Path(__file__).parent / "fixtures"
TH = Thresholds(yellow=900, orange=1290, red=1900)
STATION = StationConfig(
    code="210503", name="Puente Eguiguren", place="Ciudad de Piura", river="Piura", river_id="piura",
    basin="Piura", segment="Ciudad", lat=-5.18792, lon=-80.625, variable="flow", order=6,
)


@pytest.mark.parametrize(
    ("value", "expected"),
    [(None, None), (0, "normal"), (899.9, "normal"), (900, "amarillo"), (1290, "naranja"), (1899, "naranja"), (1900, "rojo"), (5000, "rojo")],
)
def test_status_for(value, expected):
    assert derive.status_for(value, TH) == expected


def test_status_without_thresholds():
    assert derive.status_for(500, Thresholds()) is None


def test_next_threshold():
    assert derive.next_threshold(450, TH) == ("yellow", 50.0)
    assert derive.next_threshold(1000, TH) == ("orange", 77.5)
    assert derive.next_threshold(2000, TH) == (None, None)
    assert derive.next_threshold(100, Thresholds(red=1000)) == ("red", 10.0)


def _series(values, start=datetime(2026, 11, 28, 0, tzinfo=LIMA)):
    return [(start + timedelta(hours=i), v) for i, v in enumerate(values)]


def test_trend_labels():
    assert derive.trend(_series([100, 100, 100, 100]), "flow").label == "estable"
    assert derive.trend(_series([100, 110, 120, 130]), "flow").label == "subiendo"
    falling = derive.trend(_series([500, 480, 470, 400]), "flow")
    assert falling.label == "bajando" and falling.delta_3h == -100
    assert derive.trend(_series([100, None, None]), "flow").label is None


def test_trend_ignores_noise_on_small_flows():
    # +3 m³/s en 3 h sobre 10 m³/s no supera el piso absoluto de 5 m³/s.
    assert derive.trend(_series([10, 11, 12, 13]), "flow").label == "estable"


def test_peak_and_worst():
    peak = derive.peak(_series([1, 5, None, 3]))
    assert peak and peak.value == 5
    assert derive.worst(["normal", None, "naranja", "amarillo"]) == "naranja"
    assert derive.worst([None]) is None


def test_hydrogram_parsing():
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    th = thresholds_from_api(payload)
    assert (th.yellow, th.orange, th.red) == (900.0, 1290.0, 1900.0)
    now = datetime(2026, 11, 28, 21, tzinfo=UTC)
    readings = readings_from_hydrogram(payload, STATION, th, now)
    assert len(readings) == len(payload["hourly"])
    first = readings[0]
    assert first.time_local.utcoffset() == timedelta(hours=-5)
    assert first.time_utc == first.time_local.astimezone(UTC)
    assert all(r.quality in ("ok", "missing") for r in readings)


def test_history_upsert_is_idempotent_and_records_revisions(tmp_path):
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    now = datetime(2026, 11, 28, 21, tzinfo=UTC)
    readings = readings_from_hydrogram(payload, STATION, TH, now)
    added, revised = history.upsert(readings, tmp_path)
    assert added == len(readings) and revised == 0
    assert history.upsert(readings, tmp_path) == (0, 0)
    changed = readings[-1].model_copy(update={"value": readings[-1].value + 1})
    assert history.upsert([changed], tmp_path) == (0, 1)
    last = readings[-1].time_local
    series = history.load_series("210503", last - timedelta(hours=2), last, tmp_path)
    assert series[-1][1] == pytest.approx(changed.value)


def test_config_is_consistent():
    cfg = load_config()
    codes = [s.code for s in cfg.stations]
    assert len(codes) == len(set(codes))
    for river in cfg.rivers:
        assert river.reference_station in codes
    for st in cfg.stations:
        if st.thresholds and not st.thresholds.is_empty():
            values = [v for v in (st.thresholds.yellow, st.thresholds.orange, st.thresholds.red) if v is not None]
            assert values == sorted(values), st.code


def test_number_format():
    assert fmt.num(1900) == "1 900"
    assert fmt.num(30.82, 1) == "30,8"
    assert fmt.value(1.3, "m") == "1,30 m"
    assert fmt.signed(-0.4, "m3/s") == "±0 m³/s"
    assert fmt.signed(-12.1, "m3/s") == "−12 m³/s"


def test_latest_fixture_validates_and_renders_bulletin():
    data = json.loads((FIXTURES / "latest.json").read_text(encoding="utf-8"))
    latest = Latest.model_validate(data)
    text = render_bulletin(latest)
    assert text.startswith("*🌊 Observatorio Río Piura* · sáb 28 nov · dato de las 16:00")
    assert "Puente Eguiguren" in text and "Datos de SENAMHI, provisionales." in text
    assert len(text) < 2000
    # Bloques cortos con viñetas, y un titular por río que también sirve para la vista previa del enlace.
    assert "\n• " in text and "\n\n" in text
    assert headlines(text) == ["Río Piura en la ciudad (Puente Eguiguren): NORMAL", "Río Chira en Amotape (Pte. Simón Rodríguez): ROJO"]


def test_site_build_expands_shared_parts(tmp_path):
    from pipeline.build_site import build

    out = build(tmp_path / "sitio")
    pages = sorted(p.name for p in out.glob("*.html"))
    assert {"index.html", "rios.html", "bajo-piura.html", "avisos.html", "lluvia.html", "poechos.html", "que-hacer.html"} <= set(pages)
    for name in pages:
        page = (out / name).read_text(encoding="utf-8")
        assert "<!--@include" not in page
        # Redirecciones para los enlaces viejos (D94: también bajo-piura.html), sin barra ni pie.
        if name in ("poechos.html", "bajo-piura.html"):
            continue
        assert "<footer>" in page and 'class="service-nav"' in page
        # Poechos es una tarjeta de Gráficos por río: ninguna página enlaza a la página vieja.
        assert 'href="poechos.html"' not in page, name
        # Barra superior compartida con su sprite de íconos (D51).
        assert 'class="topbar"' in page and '<symbol id="i-phone"' in page and 'href="css/style.css"' in page
    assert 'href="rios.html" aria-current="page"' in (out / "rios.html").read_text(encoding="utf-8")
    # Portada (D51): mapa base liviano con el encuadre, los rótulos y las estaciones del armado.
    index = (out / "index.html").read_text(encoding="utf-8")
    assert 'class="basin-map basemap" id="basemap"' in index
    import json
    import re

    info = json.loads(re.search(r'<script type="application/json" id="mapa-datos">(.*?)</script>', index).group(1))
    assert len(info["view"]) == 4 and info["labels"] and len(info["stations"]) >= 10
    assert (out / "geo" / "cuencas.json").exists()
    # El botón de WhatsApp de la portada (uno solo desde D81) lleva el boletín aun sin JavaScript, y no hay
    # identificadores repetidos.
    assert index.count('data-share="wa" href="https://wa.me/?text=') == 1
    assert 'data-share="wa" href="data/boletin.txt"' not in index
    ids = re.findall(r'\sid="([^"]+)"', index)
    assert len(ids) == len(set(ids)), sorted({i for i in ids if ids.count(i) > 1})
    # D94: bajo-piura.html lleva al grupo Bajo Piura de Mi zona.
    assert '<noscript><meta http-equiv="refresh" content="0; url=mi-zona.html#grupo=bajo-piura"></noscript>' in (out / "bajo-piura.html").read_text(encoding="utf-8")
    assert not (out / "_inc").exists()


def test_menu_has_two_groups_and_the_footer_keeps_the_rest(tmp_path):
    import re

    from pipeline.build_site import build

    out = build(tmp_path / "sitio")
    page = (out / "glosario.html").read_text(encoding="utf-8")
    menu = re.search(r'<nav class="service-nav".*?</nav>', page, re.S).group(0)
    # «Ahora» en el orden de D66 (Mapa, Lluvia, Quebradas, Mi zona…) y «Para entender»; «Qué hacer» y «Mi zona» son
    # también botones de la barra. D91: sin Bajo Piura, Glosario ni Fuentes y actualización en el menú; Glosario y Fuentes
    # siguen en el pie (Bajo Piura ya no), y en el glosario la página actual se marca en el pie.
    hrefs = re.findall(r'<a href="([^"]+)"', menu)
    assert hrefs == ["./", "lluvia.html", "quebradas.html", "mi-zona.html", "avisos.html", "rios.html", "rio.html", "impactos.html", "acerca.html"]
    assert "aria-current" not in menu
    assert re.search(r'<a class="btn mz-go" href="mi-zona.html">.*?Mi zona</span></a>', page)
    assert 'aria-labelledby="menu-ahora"' in menu and 'aria-labelledby="menu-entender"' in menu and "data-theme-toggle" in menu
    foot = re.search(r"<footer>.*?</footer>", page, re.S).group(0)
    assert 'href="glosario.html"' in foot and 'href="estado.html"' in foot and 'href="que-hacer.html"' in foot
    assert '<li><a href="glosario.html" aria-current="page">Glosario</a></li>' in foot and "bajo-piura.html" not in foot


def test_every_page_has_the_guide_and_its_button(tmp_path):
    from pipeline.build_site import build

    out = build(tmp_path / "sitio")
    for page in out.glob("*.html"):
        if page.name in ("poechos.html", "bajo-piura.html"):
            continue
        text = page.read_text(encoding="utf-8")
        # Guía de uso (tres pantallas) y su botón «?» en la barra de todas las páginas.
        assert '<dialog class="guide" id="guide" aria-label="Guía de uso">' in text, page.name
        assert 'data-guide-open aria-label="Guía de uso"' in text and text.count('class="guide-page"') == 3, page.name
        assert '<symbol id="i-circle-help"' in text, page.name


def test_capacity_is_a_paragraph_in_rio(tmp_path):
    from pipeline.build_site import build

    out = build(tmp_path / "sitio")
    impacts = (out / "impactos.html").read_text(encoding="utf-8")
    # D68: «¿Cuánto aguanta el río?» ya no es una sección de Qué pasó en cada zona; lo que solo decía ella es un párrafo
    # de Cómo funciona el río, sin tabla, con sus dos fuentes.
    assert 'id="capacidad"' not in impacts and "Cuánto aguanta" not in impacts
    river = (out / "rio.html").read_text(encoding="utf-8")
    # D69: va dentro de la ciudad, en la espina del río.
    paragraph = re.search(r'<div class="rio-inset" id="capacidad">.*?</div>', river, re.S).group(0)
    assert "No hay una cifra oficial" in paragraph and "«probable desborde del río»" in paragraph
    assert re.search(r"4\s000\sm³/s después de 1983", paragraph) and re.search(r"unos 2\s000\sm³/s", paragraph)
    # D93: con enlace a la escala del Chira.
    assert 'Para el Chira no hay cifra publicada (<a href="rio-chira.html#capacidad">ver río Chira</a>).' in paragraph
    for url in ("sigridv3/documento/972/descargar", "udep.edu.pe/hoy/2023/03/"):
        assert url in paragraph and river.count(url) == 2, url
    assert "<table" not in river
    # Todos los enlaces llevan al párrafo nuevo.
    pages = list(out.glob("*.html")) + list((out / "js").glob("*.js"))
    for page in pages:
        assert "impactos.html#capacidad" not in page.read_text(encoding="utf-8"), page.name
    for name in ("glosario.html", "js/principal.js"):
        assert 'href="rio.html#capacidad"' in (out / name).read_text(encoding="utf-8"), name


def test_poechos_page_sends_to_the_card_in_rios(tmp_path):
    from pipeline.build_site import build

    out = build(tmp_path / "sitio")
    page = (out / "poechos.html").read_text(encoding="utf-8")
    # Enlaces viejos: lleva a la tarjeta de Poechos con y sin JavaScript, y no se indexa.
    assert '<meta http-equiv="refresh" content="0; url=rios.html#poechos">' in page
    assert 'location.replace("rios.html#poechos")' in page
    assert '<a href="rios.html#poechos">' in page
    assert '<link rel="canonical" href="rios.html">' in page and '<meta name="robots" content="noindex">' in page


def test_rain_zones_have_each_district_once():
    """rain_zones.yml (Mi zona, Quebradas): un distrito en una sola zona, y una estación de «otras» sin zona por código.
    Ya no va en lluvia.html (D74)."""
    import unicodedata

    import yaml

    from pipeline.settings import CONFIG_DIR

    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    assert zones["other"]["title"]
    plain = lambda text: unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().upper().strip()
    seen = {}
    for z in zones["zones"]:
        assert z["id"] and z["title"] and z["meaning"]
        for d in z.get("districts", []):
            assert plain(d) not in seen, f"{d} está en {seen[plain(d)]} y en {z['id']}"
            seen[plain(d)] = z["id"]
    by_code = {str(c) for z in zones["zones"] for c in z.get("stations", [])}
    assert not by_code & {str(c) for c in zones["other"].get("stations", [])}


def test_downstream_eta_uses_data_time():
    links = [
        {"from_code": "47E0415A", "to_code": "210503", "to_name": "Ciudad", "hours_min": 8, "hours_max": 12,
         "source": "SENAMHI DZ01", "status": "official", "use_for_eta": True},
        {"from_code": "47E0415A", "to_code": None, "to_name": "Ciudad", "hours_min": 1, "hours_max": 2,
         "source": "prensa", "status": "press"},
        {"from_code": "47E0522C", "to_code": "210503", "to_name": "Ciudad", "hours_min": 6, "hours_max": 9,
         "source": "otro", "status": "estimate"},
    ]
    t = datetime(2026, 11, 28, 15, tzinfo=LIMA)
    result = derive.downstream("47E0415A", links, t)
    assert len(result) == 1
    assert result[0].eta_from_local == t + timedelta(hours=8)
    assert result[0].eta_to_local == t + timedelta(hours=12)
    assert derive.downstream("47E0415A", links, None)[0].eta_from_local is None


def test_hydro_year_and_season_peak():
    assert derive.hydro_year_start(datetime(2026, 11, 28, tzinfo=LIMA)) == datetime(2026, 9, 1, tzinfo=LIMA)
    assert derive.hydro_year_start(datetime(2026, 3, 14, tzinfo=LIMA)) == datetime(2025, 9, 1, tzinfo=LIMA)
    sp = derive.season_peak(_series([None, 3, 9, 4]), "2026-2027")
    assert sp and sp.value == 9 and sp.data_from == datetime(2026, 11, 28, 1, tzinfo=LIMA)
    assert derive.season_peak(_series([None]), "2026-2027") is None


def test_historical_peaks_only_shown_where_marked():
    catalog = [
        {"station_code": "210503", "event": "2017", "date": "2017-03-27", "value": 3468, "show_at": ["210503"],
         "reference_station": "Los Ejidos", "source": "PECHP"},
        {"station_code": "210503", "event": "1983", "date": "1983", "value": 2478, "source": "CAF"},
    ]
    shown = derive.historical_peaks("210503", catalog)
    assert [p.event for p in shown] == ["2017"]


def test_pechp_csv_parsing():
    from pipeline.sources import pechp

    text = (FIXTURES / "pechp_2026-11-27.csv").read_text(encoding="utf-8")
    assert pechp.report_date(text) == "2026-11-27"
    rows = {r["label"]: r for r in pechp.parse(text)}
    city = rows["Puente Sánchez Cerro (ciudad de Piura)"]
    assert (city["at_07h"], city["max_24h"], city["unit"]) == (499.0, 636.0, "m3/s")
    assert rows["Poechos: descarga total al Chira"]["at_07h"] == 1045.0
    assert rows["Poechos: volumen almacenado"]["unit"] == "mmc"


def test_short_date_from_senamhi_text():
    assert fmt.short_from_text("lunes, 30 de noviembre de 2026 a las 00:00 horas") == "30 nov"
    assert fmt.short_from_text("martes, 01 de septiembre de 2026") == "1 set"
    assert fmt.short_from_text("sin fecha") == "sin fecha"


def test_revision_keeps_first_published_value(tmp_path):
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    readings = readings_from_hydrogram(payload, STATION, TH, datetime(2026, 11, 28, 21, tzinfo=UTC))
    history.upsert(readings, tmp_path)
    first = readings[-1]
    history.upsert([first.model_copy(update={"value": first.value + 10})], tmp_path)
    history.upsert([first.model_copy(update={"value": first.value + 20})], tmp_path)
    month = first.time_local.strftime("%Y-%m")
    rows = (tmp_path / month / "210503.csv").read_text(encoding="utf-8").splitlines()
    header, last = rows[0].split(","), rows[-1].split(",")
    assert float(last[header.index("value_first")]) == pytest.approx(first.value)
    assert float(last[header.index("value")]) == pytest.approx(first.value + 20)


def test_first_value_after_missing_hour_is_not_a_revision(tmp_path):
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    reading = readings_from_hydrogram(payload, STATION, TH, datetime(2026, 11, 28, 21, tzinfo=UTC))[-1]
    history.upsert([reading.model_copy(update={"value": None, "quality": "missing"})], tmp_path)
    assert history.upsert([reading], tmp_path) == (1, 0)
    rows = (tmp_path / reading.time_local.strftime("%Y-%m") / "210503.csv").read_text(encoding="utf-8").splitlines()
    header, last = rows[0].split(","), rows[-1].split(",")
    assert float(last[header.index("value_first")]) == pytest.approx(reading.value)


def test_damaged_history_file_is_read_but_not_rewritten(tmp_path):
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    readings = readings_from_hydrogram(payload, STATION, TH, datetime(2026, 11, 28, 21, tzinfo=UTC))
    history.upsert(readings[:-1], tmp_path)
    path = tmp_path / readings[0].time_local.strftime("%Y-%m") / "210503.csv"
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    # Marcas de conflicto de git y una última fila cortada a la mitad.
    damaged = "".join([lines[0], "<<<<<<< HEAD\n", *lines[1:], "=======\n", ">>>>>>> abc123\n", lines[-1][:40] + "\n"])
    path.write_text(damaged, encoding="utf-8", newline="")
    start, end = readings[0].time_local, readings[-1].time_local
    assert len(history.load_series("210503", start, end, tmp_path)) == len(readings) - 1
    with pytest.raises(TypeError):
        history.upsert(readings[-1:], tmp_path)
    assert path.read_text(encoding="utf-8") == damaged
    path.write_text("basura sin cabecera\n1,2\n", encoding="utf-8")
    assert history.load_series("210503", start, end, tmp_path) == []


def test_trend_uses_six_hours_when_available():
    # Subida lenta: +30 m³/s en 3 h no llega al piso (5 % de 960 = 48), +60 en 6 h sí.
    series = _series([900, 910, 920, 930, 940, 950, 960])
    assert derive.trend(series, "flow").label == "subiendo"


def test_trend_floor_for_level_stations():
    # Estación de nivel: +0,04 m en 6 h no llega al piso (0,05 m o 5 %); +0,06 m sí.
    assert derive.trend(_series([1.00, 1.01, 1.02, 1.02, 1.03, 1.03, 1.04]), "level").label == "estable"
    assert derive.trend(_series([1.00, 1.01, 1.02, 1.03, 1.04, 1.05, 1.06]), "level").label == "subiendo"


def test_suspect_readings_are_archived_but_not_used(tmp_path):
    assert reading_quality(None, TH) == "missing"
    assert reading_quality(-1.0, TH) == "suspect"
    assert reading_quality(float("nan"), TH) == "suspect"
    assert reading_quality(19_000.0, TH) == "ok"
    assert reading_quality(19_000.1, TH) == "suspect"  # más de 10 veces el umbral rojo
    payload = json.loads((FIXTURES / "hydrogram_210503.json").read_text(encoding="utf-8"))["data"]
    reading = readings_from_hydrogram(payload, STATION, TH, datetime(2026, 11, 28, 21, tzinfo=UTC))[-1]
    odd = reading.model_copy(update={"value": -5.0, "quality": "suspect"})
    history.upsert([odd], tmp_path)
    t = reading.time_local
    assert history.load_series("210503", t, t, tmp_path) == [(t, None)]


def test_invalid_thresholds_are_discarded():
    assert thresholds_from_api({"thresholds": {"yellow": 900, "orange": 1290, "red": 1900}}).red == 1900
    assert thresholds_from_api({"thresholds": {"yellow": 0, "orange": 1, "red": 2}}).is_empty()
    assert thresholds_from_api({"thresholds": {"yellow": 900, "orange": 800, "red": 1900}}).is_empty()
    assert thresholds_from_api({"thresholds": {"yellow": "S/D", "red": 1900}}).is_empty()


def test_parse_local_respects_explicit_zone():
    from pipeline.sources.senamhi_api import parse_local

    assert parse_local("2026-11-28T15:00:00").hour == 15
    assert parse_local("2026-11-28T20:00:00Z").hour == 15


def test_pechp_rejects_html():
    from pipeline.sources import pechp

    assert pechp.is_valid((FIXTURES / "pechp_2026-11-27.csv").read_text(encoding="utf-8"))
    assert not pechp.is_valid("<html><body>Mantenimiento</body></html>\n<p>vuelva luego</p>")
    assert not pechp.is_valid("")


def test_rain_station_places_go_inside_the_rain_page(tmp_path):
    """lluvia.html (D74) lleva dónde está cada estación de lluvia (para la más cercana a un distrito sin estación) y el
    lugar de Mi zona de cada distrito, sin otra descarga."""
    import re

    from pipeline.build_site import build, load_places
    from pipeline.settings import CONFIG_DIR, load_config

    out = build(tmp_path / "sitio")
    page = (out / "lluvia.html").read_text(encoding="utf-8")
    assert "<!--RAIN_GEO-->" not in page and "<!--RAIN_ZONES-->" not in page
    geo = json.loads(re.search(r'<script type="application/json" id="rain-geo">(.*?)</script>', page).group(1))
    source = json.loads((CONFIG_DIR / "rain_geo.json").read_text(encoding="utf-8"))["stations"]
    assert set(geo) == set(source)
    # Solo latitud, longitud y altitud, sin nombres ni tipo.
    for code, (lat, lon, alt) in geo.items():
        assert (lat, lon, alt) == (source[code]["lat"], source[code]["lon"], source[code]["alt"])
        assert -6.5 < lat < -3.5 and -81.5 < lon < -79, code
    assert {st.code for st in load_config().rain_stations} <= set(geo)
    # El enlace a Mi zona de cada distrito que tiene vista: {ubigeo: id}.
    places = json.loads(re.search(r'<script type="application/json" id="rain-places">(.*?)</script>', page).group(1))
    assert places["200105"] == "catacaos"
    assert places == {p["ubigeo"]: p["id"] for p in load_places() if p["kind"] == "distrito"}
    assert "rain_geo.json" not in page


def test_trend_says_when_the_last_three_hours_contradict_the_six():
    """D76 (auditoría A4): si el cambio de 3 h contradice al de 6 h, «subió y ahora baja» o «bajó y ahora sube»."""
    # 300 → 400 → 360 m³/s: +60 en 6 h y −40 en las últimas 3 (piso: 18 m³/s).
    turned = derive.trend(_series([300, 330, 370, 400, 390, 375, 360]), "flow")
    assert turned.label == "subió y ahora baja" and turned.delta_6h == 60 and turned.delta_3h == -40
    assert derive.trend(_series([420, 380, 340, 300, 320, 340, 360]), "flow").label == "bajó y ahora sube"
    # Un cambio de 3 h que no llega al piso no contradice: sigue «subiendo».
    assert derive.trend(_series([300, 330, 370, 370, 370, 365, 360]), "flow").label == "subiendo"
    # Sin el dato de hace 6 h no hay con qué contradecir.
    assert derive.trend(_series([400, 380, 360, 340]), "flow").label == "bajando"
    assert "subió y ahora baja" in derive.TREND_RISES and "bajó y ahora sube" in derive.TREND_UP_NOW
