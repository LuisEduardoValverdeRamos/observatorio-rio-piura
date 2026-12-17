"""Quebradas (D59): el aviso de activación de quebradas de SENAMHI, de la capa WFS a latest.json (nombres, centro de
cada zona, ciudad y Bajo Piura, respuesta vacía), su línea en el boletín y la página quebradas.html. Copia de 9 zonas
reales del aviso del 13-dic-2026: tests/fixtures/quebradas_2026-12-13.json."""

from __future__ import annotations

import copy
import json
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
import yaml

from pipeline import run
from pipeline.bulletin.text import ravine_line, render_bulletin
from pipeline.client import FetchError
from pipeline.models import Latest
from pipeline.settings import CONFIG_DIR
from pipeline.transform import ravines
from tests.test_run import FakeClient

FIXTURES = Path(__file__).parent / "fixtures"
NOW = datetime(2026, 12, 13, 21, 58, tzinfo=UTC)  # 16:58 del 13 dic en Lima
SOURCE = "SENAMHI PHISIS (WFS)"


def features() -> list[dict]:
    return json.loads((FIXTURES / "quebradas_2026-12-13.json").read_text(encoding="utf-8"))["features"]


def zone(district: str, level: int = 2, date: str = "2026-12-13Z", province: str = "PIURA", lon: float = -80.68, lat: float = -5.27) -> dict:
    """Una zona como la publica SENAMHI: un polígono chico alrededor de (lon, lat)."""
    ring = [[lon - 0.01, lat - 0.01], [lon + 0.01, lat - 0.01], [lon + 0.01, lat + 0.01], [lon - 0.01, lat + 0.01], [lon - 0.01, lat - 0.01]]
    return {
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [ring]},
        "properties": {"nivel": f"Nivel {level}", "fecha": date, "descripcion": "Texto  del nivel.", "recomendacion": "Atentos.",
                       "nombdep": "PIURA", "nombprov": province, "nombdist": district},
    }


def wfs(*feats: dict) -> FakeClient:
    return FakeClient({"g_acti_quebrada": {"type": "FeatureCollection", "features": list(feats)}})


@pytest.fixture
def tracker(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "STATUS_PATH", tmp_path / "status.json")
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    return run.SourceTracker(NOW)


def latest_from(result: tuple, generated: datetime) -> dict:
    """Lo que la corrida deja en latest.json para la siguiente."""
    rw, unconfirmed, confirmed = result
    return {
        "generated_at_utc": generated.isoformat(),
        "ravine_warnings": rw.model_dump(mode="json") if rw else None,
        "ravine_warnings_unconfirmed": unconfirmed,
        "ravine_warnings_confirmed_utc": confirmed.isoformat() if confirmed else None,
    }


# ---------- De la capa a RavineWarnings ----------

def test_parse_real_zones_names_levels_and_centers():
    rw, other = ravines.parse(features(), NOW, SOURCE)
    assert rw.date == "2026-12-13" and other == 0
    assert [z.level for z in rw.zones] == [4, 4, 3, 3, 2, 2, 2, 2, 2]
    assert {z.district for z in rw.zones} == {"Marcavelica", "La Brea", "Suyo", "Tambogrande", "Frías", "El Carmen de la Frontera", "Pariñas", "Sóndor"}
    assert {z.province for z in rw.zones} == {"Sullana", "Talara", "Ayabaca", "Piura", "Huancabamba"}
    # El centro de cada zona cae dentro del departamento y redondeado a 3 decimales (unos 110 m).
    for z in rw.zones:
        assert -6.4 < z.lat < -4.0 and -81.4 < z.lon < -79.1
        assert round(z.lat, 3) == z.lat and round(z.lon, 3) == z.lon
    assert not any(z.city_or_lower for z in rw.zones)
    # Un texto por nivel, tal como viene, sin espacios repetidos.
    assert [t.level for t in rw.texts] == [2, 3, 4]
    assert "magnitud extrema" in rw.texts[2].description and "Reprogramar actividades" in rw.texts[2].recommendation


def test_parse_draws_the_outline_only_of_large_zones():
    """D60: las zonas de más de 3 km de lado llevan su contorno simplificado; las chicas, solo el centro."""
    rw, _ = ravines.parse(features(), NOW, SOURCE)
    big = {z.district: z.outline for z in rw.zones if z.outline}
    # En la copia del 13-dic, 4 de las 9 zonas pasan de 3 km: La Brea (13 km), Suyo (19), Frías (9) y Sóndor (8).
    assert set(big) == {"La Brea", "Suyo", "Frías", "Sóndor"}
    small = [z for z in rw.zones if not z.outline]
    assert len(small) == 5 and all("outline" not in z.model_dump(mode="json") for z in small)
    for ring in big.values():
        # Anillo abierto, con 3 decimales y de menos puntos que el original (539 en Suyo).
        assert 3 <= len(ring) < 60 and ring[0] != ring[-1]
        assert all(round(lon, 3) == lon and round(lat, 3) == lat for lon, lat in ring)
    # El centro de la zona queda dentro de su contorno (ningún punto del contorno se aleja más de la zona).
    for z in rw.zones:
        if z.outline:
            lons, lats = [p[0] for p in z.outline], [p[1] for p in z.outline]
            assert min(lons) <= z.lon <= max(lons) and min(lats) <= z.lat <= max(lats)
    # Ida y vuelta por latest.json.
    again = Latest.model_validate({**json.loads((FIXTURES / "latest_2026-12-13.json").read_text(encoding="utf-8")),
                                   "ravine_warnings": rw.model_dump(mode="json")})
    assert [z.outline for z in again.ravine_warnings.zones] == [z.outline for z in rw.zones]


def test_outline_of_a_synthetic_polygon():
    """Un cuadrado de unos 5,5 km con puntos de más en un lado y un hueco: queda el cuadrado, sin el hueco ni el punto
    final repetido. Uno de 2 km, ninguno. En un MultiPolygon, la parte mayor."""
    lon, lat, d = -80.0, -5.0, 0.025
    side = [[lon - d + i * 0.005, lat - d + 0.0004 * (i % 2)] for i in range(11)]
    square = side + [[lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]
    hole = [[lon - 0.001, lat - 0.001], [lon + 0.001, lat - 0.001], [lon + 0.001, lat + 0.001], [lon - 0.001, lat - 0.001]]
    ring = ravines.outline({"type": "Polygon", "coordinates": [square, hole]})
    assert ring == [[-80.025, -5.025], [-79.975, -5.025], [-79.975, -4.975], [-80.025, -4.975]]
    small = [[lon - 0.009, lat - 0.009], [lon + 0.009, lat - 0.009], [lon + 0.009, lat + 0.009], [lon - 0.009, lat - 0.009]]
    assert ravines.outline({"type": "Polygon", "coordinates": [small]}) is None
    multi = {"type": "MultiPolygon", "coordinates": [[small], [square]]}
    assert ravines.outline(multi) == ring
    assert ravines.outline(None) is None and ravines.outline({"type": "Point", "coordinates": [lon, lat]}) is None
    # Douglas-Peucker: los puntos a menos de la tolerancia de la recta salen; el que se aparta más, queda.
    assert ravines.simplify([(0, 0), (1, 0.001), (2, 0)], 0.003) == [(0, 0), (2, 0)]
    assert ravines.simplify([(0, 0), (1, 0.01), (2, 0)], 0.003) == [(0, 0), (1, 0.01), (2, 0)]


def test_parse_marks_city_and_lower_piura_districts():
    rw, _ = ravines.parse([zone("CATACAOS", 3), zone("VEINTISEIS DE OCTUBRE"), zone("SECHURA", province="SECHURA"), zone("LAS LOMAS")], NOW, SOURCE)
    near = {z.district: z.city_or_lower for z in rw.zones}
    assert near == {"Catacaos": True, "Veintiséis de Octubre": True, "Sechura": True, "Las Lomas": False}
    assert rw.texts[0].description == "Texto del nivel."


def test_parse_keeps_the_latest_day_and_drops_zones_without_level_or_geometry():
    broken = zone("SUYO")
    broken["geometry"] = None
    no_level = zone("PAIMAS")
    no_level["properties"]["nivel"] = "sin nivel"
    rw, other = ravines.parse([zone("LANCONES", date="2026-12-12Z"), zone("SULLANA", date="2026-12-13Z"), broken, no_level], NOW, SOURCE)
    assert rw.date == "2026-12-13" and [z.district for z in rw.zones] == ["Sullana"] and other == 1


def test_parse_empty_answer():
    rw, other = ravines.parse([], NOW, SOURCE)
    assert rw.date is None and rw.zones == [] and rw.texts == [] and other == 0


def test_place_names_follow_the_site():
    names, _ = ravines.load_names()
    assert ravines.place_name("TAMBO GRANDE", names) == "Tambogrande"
    assert ravines.place_name("SAN MIGUEL DE EL FAIQUE", names) == "San Miguel de El Faique"
    assert ravines.place_name("LOS ORGANOS", names) == "Los Órganos"
    assert ravines.place_name("BELLAVISTA DE LA UNION", names) == "Bellavista de la Unión"


# ---------- Consulta, respuesta vacía y archivo ----------

def test_fetch_archives_the_warning_and_records_the_source(tracker, tmp_path):
    rw, unconfirmed, confirmed = run.fetch_ravine_warnings(wfs(*features()), NOW, tracker, {})
    assert len(rw.zones) == 9 and unconfirmed is False and confirmed == NOW
    status = tracker.items[run.RAVINES_SOURCE]
    assert status.ok and status.detail == "9 zonas del aviso del 13 dic (nivel 4: 2, nivel 3: 2, nivel 2: 5)"
    archive = json.loads((tmp_path / "avisos" / "quebradas" / "2026-12-13.json").read_text(encoding="utf-8"))
    # El archivo no lleva la hora de la consulta: no cambia en git si el aviso no cambia.
    assert "fetched_at_utc" not in archive and len(archive["zones"]) == 9


def test_empty_answer_keeps_recent_zones_until_a_second_empty_answer(tracker, tmp_path):
    first = run.fetch_ravine_warnings(wfs(*features()), NOW - timedelta(hours=1), tracker, {})
    second = run.fetch_ravine_warnings(wfs(), NOW, tracker, latest_from(first, NOW - timedelta(hours=1)))
    assert len(second[0].zones) == 9 and second[1] is True and second[2] == NOW - timedelta(hours=1)
    assert "sin confirmar" in tracker.items[run.RAVINES_SOURCE].detail
    third = run.fetch_ravine_warnings(wfs(), NOW + timedelta(hours=1), tracker, latest_from(second, NOW))
    assert third[0].zones == [] and third[1] is False
    assert tracker.items[run.RAVINES_SOURCE].detail == "sin zonas con aviso en Piura"


def test_failed_query_keeps_the_last_warning(tracker):
    first = run.fetch_ravine_warnings(wfs(*features()), NOW - timedelta(hours=1), tracker, {})
    client = FakeClient({"g_acti_quebrada": FetchError("tiempo de espera agotado")})
    kept = run.fetch_ravine_warnings(client, NOW, tracker, latest_from(first, NOW - timedelta(hours=1)))
    assert len(kept[0].zones) == 9 and kept[1] is False
    assert not tracker.items[run.RAVINES_SOURCE].ok


def test_failed_query_keeps_the_hour_of_the_last_success(tmp_path, monkeypatch):
    """quebradas.html distingue «sin aviso vigente» (la consulta respondió) de «no pudimos consultar desde las…» (D60)
    con ok y last_success_utc de la fuente: una consulta caída conserva la hora del último éxito, de status.json."""
    status = tmp_path / "status.json"
    monkeypatch.setattr(run, "STATUS_PATH", status)
    monkeypatch.setattr(run, "AVISOS_DIR", tmp_path / "avisos")
    before = NOW - timedelta(hours=2)
    status.write_text(json.dumps({"sources": [{"source": run.RAVINES_SOURCE, "ok": True, "last_attempt_utc": before.isoformat(),
                                               "last_success_utc": before.isoformat()}]}), encoding="utf-8")
    tracker = run.SourceTracker(NOW)
    client = FakeClient({"g_acti_quebrada": FetchError("tiempo de espera agotado")})
    rw, _, _ = run.fetch_ravine_warnings(client, NOW, tracker, {})
    src = tracker.items[run.RAVINES_SOURCE]
    assert rw is None and not src.ok and src.last_attempt_utc == NOW and src.last_success_utc == before
    # Una respuesta sin zonas sí es un éxito: «sin aviso vigente», a la hora de esta consulta.
    run.fetch_ravine_warnings(wfs(), NOW, tracker, {})
    src = tracker.items[run.RAVINES_SOURCE]
    assert src.ok and src.last_success_utc == NOW


def test_offline_run_and_old_latest_without_the_field(tracker):
    assert run.fetch_ravine_warnings(None, NOW, tracker, {}) == (None, False, None)
    assert run.kept_ravines({"ravine_warnings": {"date": "2026-12-13"}}) is None  # no cumple el esquema


# ---------- Boletín ----------

def bulletin_latest(feats: list[dict], unconfirmed: bool = False) -> Latest:
    data = json.loads((FIXTURES / "latest_2026-12-13.json").read_text(encoding="utf-8"))
    rw, _ = ravines.parse(feats, NOW, SOURCE)
    data.update(ravine_warnings=rw.model_dump(mode="json"), ravine_warnings_unconfirmed=unconfirmed)
    return Latest.model_validate(data)


def test_bulletin_line_only_with_level_3_or_4():
    line = ravine_line(bulletin_latest(features()), NOW)
    # Sin «ninguna en la ciudad ni el Bajo Piura»: el aviso casi nunca marca zonas en terreno plano (D59).
    assert line == ("Quebradas (aviso de SENAMHI hasta el 14 dic a las 13:00): 2 zonas de nivel 4 (La Brea y Marcavelica) "
                    "y 2 de nivel 3 (Suyo y Tambogrande)")
    only_2 = [f for f in features() if f["properties"]["nivel"] == "Nivel 2"]
    assert ravine_line(bulletin_latest(only_2), NOW) == ""


def test_bulletin_line_counts_districts_when_there_are_many_and_names_the_city():
    many = [zone(d, 3, province="AYABACA") for d in ("SUYO", "PAIMAS", "FRIAS", "AYABACA")] + [zone("CATACAOS", 2)]
    line = ravine_line(bulletin_latest(many, unconfirmed=True), NOW)
    assert line == ("Quebradas (aviso de SENAMHI hasta el 14 dic a las 13:00): 4 zonas de nivel 3 en 4 distritos; en la "
                    "ciudad y el Bajo Piura: Catacaos (sin confirmar en la última consulta)")


def test_bulletin_line_follows_the_24_hours_from_13_00():
    latest = bulletin_latest(features())
    # El aviso del 13 dic rige del 13 dic a las 13:00 al 14 dic a las 13:00 (hora de Lima).
    assert ravine_line(latest, datetime(2026, 12, 14, 17, 59, tzinfo=UTC)).startswith("Quebradas (aviso de SENAMHI hasta hoy a las 13:00): ")
    assert ravine_line(latest, datetime(2026, 12, 14, 18, 0, tzinfo=UTC)) == ""
    assert ravine_line(latest, datetime(2026, 12, 13, 15, 0, tzinfo=UTC)).startswith(
        "Quebradas (aviso de SENAMHI desde hoy a las 13:00 hasta el 14 dic a las 13:00): ")
    assert ravine_line(latest, NOW - timedelta(days=1)).startswith("Quebradas (aviso de SENAMHI desde el 13 dic a las 13:00 hasta ")


def test_bulletin_puts_the_line_in_the_rain_block():
    text = render_bulletin(bulletin_latest(features()))
    rain = next(b for b in text.split("\n\n") if b.startswith("🌧️"))
    # La copia de latest.json es de las 11:20 del 13 dic: el aviso de ese día todavía no empezó.
    assert "• Quebradas (aviso de SENAMHI desde hoy a las 13:00 hasta el 14 dic a las 13:00): 2 zonas de nivel 4" in rain


# ---------- Configuración y página ----------

def test_config_levels_history_and_towns():
    doc = yaml.safe_load((CONFIG_DIR / "quebradas.yml").read_text(encoding="utf-8"))
    rw, _ = ravines.parse(features(), NOW, SOURCE)
    # Los textos de respaldo son los de SENAMHI del 13 dic, letra por letra.
    for lv in doc["levels"]:
        real = next(t for t in rw.texts if t.level == lv["level"])
        assert " ".join(lv["description"].split()) == real.description
        assert " ".join(lv["recommendation"].split()) == real.recommendation
    for h in doc["history"]:
        assert re.fullmatch(r"\d{4}", str(h["year"])) and h["text"] and h["source"] and h["url"].startswith("https://")
    rain = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8"))
    w, s, e, n = rain["all"]["bbox"]
    # D60: el encuadre de Lluvia ya no tiene margen y quebradas.js (qbInfo) lo agranda para que entren los pueblos y las
    # zonas; los pueblos lo agrandan poco (Talara, 0,05° al oeste).
    assert all(w - 0.1 < t["lon"] < e + 0.1 and s - 0.1 < t["lat"] < n + 0.1 for t in doc["towns"])


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    from pipeline.build_site import build

    return build(tmp_path_factory.mktemp("quebradas") / "sitio")


def test_page_is_built_with_the_quote_history_and_config(site):
    page = (site / "quebradas.html").read_text(encoding="utf-8")
    assert "<!--QB_" not in page and "<!--@include" not in page
    assert "Nunca se debe intentar cruzar ríos, quebradas" in page and "Nota de Prensa N.° 219-2026" in page
    assert "<strong>2023.</strong>" in page and "Informe de Emergencia N.° 763" in page and "Informe A6787" in page
    # La nota fija: el aviso es para huaicos y no marcó zonas en la ciudad ni el Bajo Piura en los días revisados.
    assert "Este aviso es para huaicos, no para la lluvia en la ciudad." in page
    assert "Nivel 3: severidad fuerte" in page
    cfg = json.loads(re.search(r'<script type="application/json" id="qb-cfg">(.*?)</script>', page).group(1))
    assert cfg["frame"] and [lv["level"] for lv in cfg["levels"]] == [2, 3, 4] and len(cfg["towns"]) == 9
    assert [lv["severity"] for lv in cfg["levels"]] == ["moderada", "fuerte", "extrema"] and cfg["severity_source"]["url"].startswith("https://")
    assert 'id="basemap"' in page and 'src="js/quebradas.js"' in page


def test_verdict_first_then_the_map_and_beside_it_the_rain_quote_and_note(site):
    """D65: el veredicto del aviso va primero y solo; después, la línea de los ríos sin dato reciente. Al lado del mapa,
    en este orden: la lista por distrito, el aviso de lluvias, la cita literal de INDECI (actions.yml, con su fuente), la
    nota fija y la lluvia medida. La paráfrasis «Nunca cruce un cauce…» no va entre comillas."""
    page = (site / "quebradas.html").read_text(encoding="utf-8")
    head = re.search(r'<section class="qb-head" id="qb-head".*?</section>', page, re.S).group(0)
    assert 'id="qb-verdict"' in head and 'id="rain-notice"' not in head
    order = ['id="qb-head"', 'id="stale"', 'id="qb-map"', 'id="qb-list-sec"', 'id="rain-notice"',
             "«Nunca se debe intentar cruzar ríos, quebradas o zonas donde el agua haya incrementado su caudal, ya sea "
             "caminando o en vehículo.»", "https://www.gob.pe/institucion/indeci/noticias/1449826", "Este aviso es para huaicos",
             'id="qb-now"']
    assert [page.index(x) for x in order] == sorted(page.index(x) for x in order)
    assert '<div class="banner thin" id="stale" data-compact="rios"' in page
    assert "Nunca cruce" not in page
    # Nunca «ninguna en la ciudad o el Bajo Piura» ni el ambiguo «todavía no hay dato» (D59, D60).
    js = (Path(__file__).parent.parent / "site" / "js" / "quebradas.js").read_text(encoding="utf-8")
    shown = re.sub(r"<!--.*?-->", "", page, flags=re.S).replace("no marcó ninguna zona en la ciudad", "")
    code = "\n".join(line.split("//")[0] for line in js.splitlines())
    for text in (shown, code):
        assert "Todavía no hay dato" not in text and not re.search(r"[Nn]inguna (zona )?en la ciudad", text)
    # El mapa sin zonas: el rótulo, la ficha y los botones tienen su lugar en la página.
    for el in ('id="qb-empty"', 'id="qb-tt"', 'id="qb-region"', 'id="qb-ml"', 'id="qb-ml-box"', 'id="qb-inset"'):
        assert el in page, el


def test_levels_carry_their_action_and_districts_their_place(site):
    """D65: cada nivel lleva la acción abreviada de la recomendación de SENAMHI, con sus palabras; los distritos con
    vista en Mi zona van con su id, por nombre y provincia sin tildes."""
    page = (site / "quebradas.html").read_text(encoding="utf-8")
    cfg = json.loads(re.search(r'<script type="application/json" id="qb-cfg">(.*?)</script>', page, re.S).group(1))
    actions = {lv["level"]: lv["action"] for lv in cfg["levels"]}
    recs = {lv["level"]: " ".join(lv["recommendation"].split()).lower() for lv in cfg["levels"]}
    assert set(actions) == {2, 3, 4}
    for level, verb in ((2, "atent"), (3, "evitar actividades"), (4, "reprogramar actividades")):
        assert verb in recs[level], level
    assert actions[4].startswith("reprograme") and actions[3].startswith("evite") and "atento" in actions[2]
    places = json.loads((CONFIG_DIR / "places.json").read_text(encoding="utf-8"))["places"]
    districts = [p for p in places if p["kind"] == "distrito"]
    assert len(cfg["places"]) == len(districts)
    assert cfg["places"]["BELLAVISTA DE LA UNION|SECHURA"] == "bellavista-de-la-union"
    assert all(k == k.upper() and "Ñ" not in k for k in cfg["places"])


def test_menu_and_footer_link_the_page(site):
    for name in ("index.html", "lluvia.html", "quebradas.html"):
        page = (site / name).read_text(encoding="utf-8")
        assert page.count('href="quebradas.html"') >= 2, name
    assert '<a href="quebradas.html" aria-current="page">Quebradas</a>' in (site / "quebradas.html").read_text(encoding="utf-8")


def test_latest_json_round_trip_keeps_the_warning():
    data = json.loads((FIXTURES / "latest_2026-12-13.json").read_text(encoding="utf-8"))
    assert Latest.model_validate(data).ravine_warnings is None  # un latest.json anterior a D59
    rw, _ = ravines.parse(features(), NOW, SOURCE)
    again = Latest.model_validate({**copy.deepcopy(data), "ravine_warnings": rw.model_dump(mode="json")})
    # Sin la figura de cada zona (shape), que va solo al archivo del día.
    assert again.ravine_warnings.zones == [z.model_copy(update={"shape": None}) for z in rw.zones]
