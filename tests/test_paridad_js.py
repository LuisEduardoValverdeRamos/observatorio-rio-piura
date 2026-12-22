"""Paridad entre el boletín (pipeline/bulletin/text.py) y el sitio (site/js/comun.js).

Las dos copias de la regla del dato viejo (D49) tienen que dar el mismo estado para cada estación: dato al día
(3 horas), color de un último dato sobre un umbral, plazo de 24 horas o fin de la ventana de llegada, ventana de
llegada y tendencia con el último dato (pisos de D09). El boletín se arma en la corrida horaria, con el estado
`quality` que marca el pipeline a esa hora; el sitio lo decide con el reloj del teléfono. Se prueba la copia de
tests/fixtures/latest.json, con algunas estaciones en color, a varias horas: la de la copia, 2,5, 5, 12, 20, 25 y 30
horas después. Con cada hora, el sitio recibe dos versiones: la que armaría el pipeline a esa hora y la copia sin
tocar (la página abierta con un latest.json viejo). El sitio corre en node (tests/js/paridad.mjs).
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import yaml

from pipeline.bulletin import text
from pipeline.models import Latest, StationState

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = ROOT / "tests" / "fixtures" / "latest.json"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node no está instalado")

HOURS = [0, 2.5, 5, 12, 20, 25, 30]
STALE_AFTER = timedelta(hours=3)
# Tramos hacia la ciudad de pipeline/config/transit.yml (use_for_eta); la copia de pruebas es anterior a ellos.
TRANSIT = {"47E0415A": (10, 36), "47E0522C": (7, 18)}
EMPTY_TREND = {"delta_1h": None, "delta_3h": None, "delta_6h": None, "label": None}


def _iso(t: datetime) -> str:
    return t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _flat(station: dict, value: float, status: str) -> None:
    station["value"], station["status"] = value, status
    station["series_72h"] = [[t, value] for t, _ in station["series_72h"]]


def _rising(station: dict, start: float, end: float) -> None:
    """Serie que sube de start a end en las últimas 6 horas."""
    series = station["series_72h"]
    for i, point in enumerate(series):
        k = i - (len(series) - 7)
        point[1] = start if k <= 0 else round(start + (end - start) * k / 6, 2)
    station["value"] = end


def variants() -> dict[str, dict]:
    base = json.loads(FIXTURE.read_text(encoding="utf-8"))
    for s in base["stations"]:
        if s["code"] in TRANSIT:
            low, high = TRANSIT[s["code"]]
            t = datetime.fromisoformat(s["time_local"])
            s["downstream"] = [{
                "to_code": "210503", "to_name": "Puente Eguiguren (ciudad de Piura)", "hours_min": low, "hours_max": high,
                "source": "transit.yml", "status": "estimate",
                "eta_from_local": (t + timedelta(hours=low)).isoformat(), "eta_to_local": (t + timedelta(hours=high)).isoformat(),
            }]
    colored = deepcopy(base)
    by = {s["code"]: s for s in colored["stations"]}
    _flat(by["47E0415A"], 900.0, "naranja")  # Ñácara
    _flat(by["47E0522C"], 800.0, "amarillo")  # Tambogrande
    _flat(by["210503"], 1950.0, "rojo")  # Eguiguren
    _flat(by["47E067B6"], 3.6, "amarillo")  # Salitral (nivel, en metros)
    rising = deepcopy(base)
    by = {s["code"]: s for s in rising["stations"]}
    _rising(by["47E0415A"], 300.0, 400.0)
    _flat(by["47E0522C"], 400.0, "normal")
    return {"copia": base, "en color": colored, "subiendo": rising}


def pipeline_at(raw: dict, now: datetime) -> dict:
    """latest.json como lo escribiría el pipeline a la hora `now`, con los mismos datos (run.build_state)."""
    data = deepcopy(raw)
    data["generated_at_utc"] = _iso(now)
    data["generated_at_local"] = now.astimezone(timezone(timedelta(hours=-5))).isoformat()
    for s in data["stations"]:
        if s["value"] is None:
            s["quality"] = "missing"
            continue
        stale = now - datetime.fromisoformat(s["time_local"]) > STALE_AFTER
        s["quality"] = "stale" if stale else "ok"
        if stale:
            s["trend"] = dict(EMPTY_TREND)
            for link in s["downstream"]:
                link["eta_from_local"] = link["eta_to_local"] = None
    return data


def bulletin_view(data: dict) -> dict[str, dict]:
    latest = Latest.model_validate(data)
    now = latest.generated_at_utc
    ms = lambda t: int(t.timestamp() * 1000)  # noqa: E731
    out = {}
    for s in latest.stations:
        window = text.travel_window(s)
        out[s.code] = {
            "label": text.status_label(s, now),
            "tone": text.shown_status(s, now) or "none",
            "old": text.is_old_alert(s, now),
            "expired": text.is_expired_alert(s, now),
            "window": [ms(window[0]), ms(window[1])] if window else None,
            "trend": text.last_trend(s),
            "arrival": not text.is_live(s, now) and text.arrival(s, now) is not None,
        }
    return out


def site_view(cases: list[tuple[dict, datetime]], trends: list[dict] | None = None) -> dict:
    payload = {"casos": [{"data": d, "ahora": int(now.timestamp() * 1000)} for d, now in cases], "tendencias": trends or []}
    run = subprocess.run(
        [NODE, str(ROOT / "tests" / "js" / "paridad.mjs")],
        input=json.dumps(payload), capture_output=True, text=True, encoding="utf-8", check=True, timeout=60,
    )
    return json.loads(run.stdout)


def test_boletin_y_sitio_dan_el_mismo_estado_por_estacion():
    cases, expected, names = [], [], []
    for name, raw in variants().items():
        generated = datetime.fromisoformat(raw["generated_at_utc"].replace("Z", "+00:00"))
        for hours in HOURS:
            now = generated + timedelta(hours=hours)
            marked = pipeline_at(raw, now)
            want = bulletin_view(marked)
            # La versión del pipeline a esa hora y la copia sin tocar, vista con el reloj de esa hora.
            for kind, data in (("pipeline", marked), ("copia sin tocar", raw)):
                cases.append((data, now))
                expected.append(want)
                names.append(f"{name}, {hours} h, {kind}")
    got = site_view(cases)["casos"]
    differences = []
    for name, want, stations in zip(names, expected, got):
        for s in stations:
            for key, value in s.items():
                if key != "code" and want[s["code"]][key] != value:
                    differences.append(f"{name}, {s['code']}, {key}: boletín {want[s['code']][key]!r}, sitio {value!r}")
    assert not differences, "\n".join(differences)


def test_los_casos_cubren_las_reglas():
    """Que la prueba de arriba no pase por no tocar ninguna regla: hay colores viejos vigentes y vencidos (por
    24 horas y por fin de la ventana), llegadas con el último dato y una tendencia que subía."""
    seen = {"old": set(), "expired": set(), "arrival": set(), "rising": set()}
    for name, raw in variants().items():
        generated = datetime.fromisoformat(raw["generated_at_utc"].replace("Z", "+00:00"))
        for hours in HOURS:
            for code, v in bulletin_view(pipeline_at(raw, generated + timedelta(hours=hours))).items():
                for key in ("old", "expired", "arrival"):
                    if v[key]:
                        seen[key].add((code, hours))
                if v["trend"] == "subiendo":
                    seen["rising"].add(code)
    assert ("47E0522C", 12) in seen["old"] and ("47E0522C", 20) in seen["expired"], "Tambogrande: vence la ventana a las 18 h"
    assert ("47E0415A", 20) in seen["old"] and ("47E0415A", 25) in seen["expired"], "Ñácara: vence el plazo de 24 h"
    assert ("210503", 5) in seen["old"]
    assert any(code == "47E0415A" for code, _ in seen["arrival"]) and "47E0415A" in seen["rising"]


def _trend_station(base: dict, unit: str, prev: float, last: float) -> dict:
    s = deepcopy(base)
    s["unit"], s["variable"] = unit, ("level" if unit == "m" else "flow")
    t0 = datetime.fromisoformat(s["time_local"])
    stamps = [(t0 - timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(6, -1, -1)]
    s["series_72h"] = [[stamps[0], prev], *[[t, None] for t in stamps[1:-1]], [stamps[-1], last]]
    s["value"] = last
    return s


def test_pisos_de_tendencia_iguales_en_el_borde():
    """Cambios en 6 horas justo en el piso de D09 (5 cm, 5 m³/s o el 5 % del valor). Con los valores de la serie
    (dos decimales), la resta en coma flotante queda a veces apenas por debajo del piso: el pipeline redondea el
    cambio a tres decimales antes de comparar (derive.trend) y el sitio tiene que hacer lo mismo."""
    base = json.loads(FIXTURE.read_text(encoding="utf-8"))["stations"][0]
    pairs = []
    for i in range(1, 400):
        last = i / 100
        pairs += [("m", round(last - 0.05, 2), last), ("m", round(last + 0.05, 2), last)]
    for i in range(500, 12000, 7):
        last = i / 100
        floor = max(0.05 * last, 5.0)
        pairs += [("m3/s", round(last - floor, 2), last), ("m3/s", round(last + floor, 2), last)]
    stations = [_trend_station(base, unit, prev, last) for unit, prev, last in pairs if prev >= 0]
    want = [text.last_trend(StationState.model_validate(s)) for s in stations]
    got = site_view([], stations)["tendencias"]
    differences = [f"{s['unit']}: {s['series_72h'][0][1]} → {s['value']}: boletín {w}, sitio {g}" for s, w, g in zip(stations, want, got) if w != g]
    assert not differences, f"{len(differences)} de {len(stations)}:\n" + "\n".join(differences[:20])


def test_tendencia_compuesta_igual_en_el_boletin_y_el_sitio():
    """D76 (auditoría A4): si el cambio de 3 h contradice al de 6 h, «subió y ahora baja» o «bajó y ahora sube», con la
    misma regla en derive.trend_label y en trendLabel (comun.js), también en los bordes del piso."""
    base = json.loads(FIXTURE.read_text(encoding="utf-8"))["stations"][0]
    stations = []
    for prev6 in (300.0, 330.0, 345.0, 360.0, 380.0, 400.0, 420.0):
        for prev3 in (300.0, 330.0, 345.0, 360.0, 380.0, 400.0, 420.0):
            s = _trend_station(base, "m3/s", prev6, 360.0)
            s["series_72h"][3][1] = prev3
            stations.append(s)
    want = [text.last_trend(StationState.model_validate(s)) for s in stations]
    got = site_view([], stations)["tendencias"]
    assert got == want
    assert {"subió y ahora baja", "bajó y ahora sube", "subiendo", "bajando", "estable"} <= set(want)
    # 300 → 400 → 360 m³/s: subió 60 en 6 h y bajó 40 en las últimas 3 (piso: 18 m³/s).
    assert want[5 + 7 * 0] == "subió y ahora baja"


# ---------- Veredicto del boletín y titular de la portada ----------
# El veredicto (segunda línea del boletín) es el titular de la portada sin la hora (headline en site/js/comun.js),
# con las mismas reglas portadas a Python (text.headline). Se prueba con los escenarios de los tests del titular
# (tests/js/escenarios-titular.mjs: los 13 con que se revisó el 5-dic y la copia de pruebas) y con las variantes de
# arriba a varias horas.

def site_headlines(cases: list[tuple[dict, datetime]] = ()) -> dict:
    payload = {"casos": [{"data": d, "ahora": int(now.timestamp() * 1000)} for d, now in cases]}
    # Los casos van en un archivo, no por la entrada estándar (ver tests/js/titular.mjs).
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "casos.json"
        path.write_text(json.dumps(payload), encoding="utf-8")
        run = subprocess.run([NODE, str(ROOT / "tests" / "js" / "titular.mjs"), str(path)],
                             capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert run.returncode == 0, f"node terminó con {run.returncode}: {run.stderr}"
    return json.loads(run.stdout)


def _joined(parts) -> str:
    return " ".join(p for p in parts if p)


def test_veredicto_del_boletin_igual_al_titular_en_los_escenarios_del_titular():
    out = site_headlines()
    assert len(out["escenarios"]) == 14
    differences = []
    for case in out["escenarios"]:
        latest = Latest.model_validate(case["data"])
        now = datetime.fromtimestamp(case["ahora"] / 1000, tz=timezone.utc)
        want = _joined((case["titular"]["bajo"], case["titular"]["river"], case["titular"].get("rain")))
        got = text.verdict(latest, now)
        if got != want:
            differences.append(f"{case['nombre']}:\n  sitio:   {want}\n  boletín: {got}")
    assert not differences, "\n".join(differences)
    # D76 (auditoría A4): la portada lleva la oración del aviso de lluvias que tiene el boletín.
    assert any(c["titular"].get("rain") for c in out["escenarios"])
    # Los escenarios usan la base de la estimación de transit.yml, que llega al paréntesis de la llegada.
    links = yaml.safe_load((ROOT / "pipeline" / "config" / "transit.yml").read_text(encoding="utf-8"))
    basis = {l["from_code"]: l["basis"] for l in links if l.get("use_for_eta") and l.get("to_code") == "210503"}
    assert out["base"] == basis
    assert any(basis["47E0522C"] in _joined(c["titular"].values()) for c in out["escenarios"])


def test_veredicto_del_boletin_igual_al_titular_en_las_variantes_y_a_varias_horas():
    links = yaml.safe_load((ROOT / "pipeline" / "config" / "transit.yml").read_text(encoding="utf-8"))
    basis = {l["from_code"]: l["basis"] for l in links if l.get("use_for_eta") and l.get("to_code") == "210503"}
    raws = variants()
    # Las dos estaciones de aguas arriba suben: la llegada nombra la base de cada una.
    both = deepcopy(raws["subiendo"])
    by = {s["code"]: s for s in both["stations"]}
    _rising(by["47E0522C"], 400.0, 600.0)
    raws["las dos suben"] = both
    # D76 (auditoría A4): Puente Eguiguren sube (con sus dos valores en el titular) y tendencias compuestas.
    city = deepcopy(raws["copia"])
    by = {s["code"]: s for s in city["stations"]}
    _rising(by["210503"], 380.0, 420.0)
    by["210503"]["trend"] = {"delta_1h": 6.67, "delta_3h": 20.0, "delta_6h": 40.0, "label": "subiendo"}
    raws["la ciudad sube"] = city
    turns = deepcopy(raws["copia"])
    by = {s["code"]: s for s in turns["stations"]}
    _rising(by["47E0415A"], 300.0, 360.0)
    by["47E0415A"]["series_72h"][-4][1] = 400.0
    by["47E0415A"]["trend"] = {"delta_1h": -13.33, "delta_3h": -40.0, "delta_6h": 60.0, "label": "subió y ahora baja"}
    by["210503"]["trend"] = {"delta_1h": 8.0, "delta_3h": 25.0, "delta_6h": -40.0, "label": "bajó y ahora sube"}
    raws["subió y ahora baja"] = turns
    cases, names = [], []
    for name, raw in raws.items():
        for s in raw["stations"]:
            for link in s["downstream"]:
                link["basis"] = basis.get(s["code"])
        generated = datetime.fromisoformat(raw["generated_at_utc"].replace("Z", "+00:00"))
        for hours in HOURS:
            now = generated + timedelta(hours=hours)
            for kind, data in (("pipeline", pipeline_at(raw, now)), ("copia sin tocar", raw)):
                cases.append((data, now))
                names.append(f"{name}, {hours} h, {kind}")
    got_site = site_headlines(cases)["casos"]
    differences, seen = [], set()
    for name, (data, now), site in zip(names, cases, got_site):
        want = _joined((site["bajo"], site["river"], site.get("rain")))
        got = text.verdict(Latest.model_validate(data), now)
        seen.add(want)
        if got != want:
            differences.append(f"{name}:\n  sitio:   {want}\n  boletín: {got}")
    assert not differences, "\n".join(differences)
    # Que la prueba toque la llegada con una y con dos estaciones y el caso de todo normal.
    assert any("Desde Puente Ñácara: " in h and "Desde Tambogrande: " in h for h in seen)
    assert any("con el último dato: " in h for h in seen)
    assert any("Río Piura en la ciudad: sube en Puente Eguiguren, de 380" in h for h in seen)
    assert any("el caudal subió y ahora baja en Puente Ñácara" in h for h in seen)


def test_un_solo_criterio_para_contar_estaciones_sin_dato():
    """D76 (auditoría C): el titular y el boletín cuentan igual las estaciones sin dato reciente: las de los ríos Piura
    y Chira, con o sin umbral, que no están al día (staleStations). Antes el boletín contaba solo las que tienen umbral."""
    raw = deepcopy(variants()["copia"])
    now = datetime.fromisoformat(raw["generated_at_utc"].replace("Z", "+00:00"))
    for s in raw["stations"]:
        if s["status"] not in (None, "normal"):
            _flat(s, 1.0 if s["unit"] == "m" else 50.0, "normal")
    old = (now - timedelta(hours=8)).isoformat()
    rated = next(s for s in raw["stations"] if s["thresholds"]["yellow"] and s["river_id"] == "chira")
    bare = next(s for s in raw["stations"] if not s["thresholds"]["yellow"] and s["river_id"] in ("piura", "chira"))
    for s in (rated, bare):
        s["time_local"] = old
    data = pipeline_at(raw, now)
    site = site_headlines([(data, now)])["casos"][0]
    assert text.verdict(Latest.model_validate(data), now) == _joined((site["bajo"], site["river"], site.get("rain")))
    # D80: el último dato, en pasado: «2 de 12 estaciones no tienen dato después de las …».
    assert " 2 de 12 estaciones no tienen dato después " in site["river"], site["river"]


# ---------- D80: el aviso de lluvias por distrito ----------

def _rain_warning(number: int, start: str, end: str) -> dict:
    """El aviso de lluvias 486 de la copia de pruebas con otro número y otras fechas."""
    base = next(w for w in json.loads(FIXTURE.read_text(encoding="utf-8"))["weather_warnings"] if w["number"] == 486)
    return {**base, "id": number, "number": number, "start": start, "end": end}


def _rain_day(day: str, numbers: list[int], levels: dict[str, int], pending: list[int] | None = None) -> dict:
    return {"date": day, "warnings": [{"number": n, "title": "PRECIPITACIONES", "level": 4} for n in numbers],
            "districts": {u: {"level": lvl, "share": 1.0} for u, lvl in levels.items()}, "places": {}, "pending": pending or []}


def test_d80_la_oracion_del_aviso_de_lluvias_igual_en_el_sitio_y_el_boletin():
    """La oración del aviso de lluvias del titular (piuraRainSentence) y del veredicto del boletín (piura_rain_sentence),
    con el aviso por distrito: un nivel, varios, los 65, un día pendiente, sin el día de hoy, dos avisos con un mapa
    que falta y un aviso que ya terminó."""
    base = json.loads(FIXTURE.read_text(encoding="utf-8"))
    now = datetime.fromisoformat(base["generated_at_utc"].replace("Z", "+00:00"))
    today = (now - timedelta(hours=5)).date().isoformat()
    w486 = _rain_warning(486, "viernes, 27 de noviembre de 2026 a las 00:00 horas", "domingo, 29 de noviembre de 2026 a las 23:59 horas")
    w490 = _rain_warning(490, "sábado, 28 de noviembre de 2026 a las 00:00 horas", "lunes, 30 de noviembre de 2026 a las 23:59 horas")
    ended = _rain_warning(480, "lunes, 23 de noviembre de 2026 a las 00:00 horas", "miércoles, 25 de noviembre de 2026 a las 23:59 horas")
    every = {f"2001{i:02d}": 2 for i in range(65)}
    variants = {
        "un nivel": ([w486], [_rain_day(today, [486], {"200105": 2})]),
        "varios niveles": ([w486], [_rain_day(today, [486], {"200101": 4, "200105": 3, "200401": 2, "200402": 2})]),
        "los 65": ([w486], [_rain_day(today, [486], every)]),
        "pendiente": ([w486], [_rain_day(today, [486], {}, [486])]),
        "sin el día de hoy": ([w486], []),
        "un mapa que falta": ([w486, w490], [_rain_day(today, [486], {"200101": 3})]),
        "terminado": ([ended], []),
    }
    cases = []
    for warnings, areas in variants.values():
        data = deepcopy(base)
        data["weather_warnings"], data["rain_warning_areas"] = warnings, areas
        cases.append((data, now))
    got = site_headlines(cases)["casos"]
    differences = []
    for name, (data, _), site in zip(variants, cases, got):
        mine = text.piura_rain_sentence(Latest.model_validate(data), now)
        if (site.get("rain") or "") != mine:
            differences.append(f"{name}:\n  sitio:   {site.get('rain')}\n  boletín: {mine}")
    assert not differences, "\n".join(differences)
    by = dict(zip(variants, got))
    assert by["un nivel"]["rain"] == ("Aviso de lluvias de SENAMHI para hoy: nivel 2 (moderado) en 1 de los 65 distritos de Piura; rige hasta el "
                                      "29 nov. La lluvia puede inundar calles aunque el río esté normal.")
    assert "nivel 4 (extremo) en 1, nivel 3 (fuerte) en 1 y nivel 2 (moderado) en 2" in by["varios niveles"]["rain"]
    assert "en los 65 distritos de Piura" in by["los 65"]["rain"]
    assert by["pendiente"]["rain"].startswith("Rige un aviso de lluvias de SENAMHI hasta el 29 nov, pero aún falta su mapa por distrito.")
    assert by["un mapa que falta"]["rain"].endswith("rige hasta el 30 nov. Falta un mapa por distrito: el nivel puede ser mayor. "
                                                   "La lluvia puede inundar calles aunque el río esté normal.")
    assert not by["terminado"].get("rain")


def test_d80_el_ultimo_dato_igual_en_el_sitio_y_el_boletin():
    """«Normales en su último dato» (staleRiversText y stale_rivers_text): todas sin dato, una con la serie corta (sin
    tendencia), la ciudad sin dato en 72 horas y una sola estación sin dato."""
    base = json.loads(FIXTURE.read_text(encoding="utf-8"))
    for s in base["stations"]:
        if s["status"] not in (None, "normal"):
            _flat(s, 1.0 if s["unit"] == "m" else 50.0, "normal")
    generated = datetime.fromisoformat(base["generated_at_utc"].replace("Z", "+00:00"))
    short = deepcopy(base)
    salitral = next(s for s in short["stations"] if s["code"] == "47E067B6")
    salitral["series_72h"] = salitral["series_72h"][-1:]
    no_city = deepcopy(base)
    city = next(s for s in no_city["stations"] if s["code"] == "210503")
    city.update(value=None, time_local=None, quality="missing", series_72h=[])
    one = deepcopy(base)
    next(s for s in one["stations"] if s["code"] == "47E0B1DE")["time_local"] = (generated - timedelta(hours=8)).isoformat()
    cases = [(base, generated + timedelta(hours=5)), (short, generated + timedelta(hours=5)), (no_city, generated + timedelta(hours=5)),
             (one, generated + timedelta(minutes=10))]
    got = site_headlines(cases)["casos"]
    for (data, now), site in zip(cases, got):
        assert text.headline(Latest.model_validate(data), now)[1] == site["river"], site["river"]
    assert got[0]["river"].startswith("Ríos Piura y Chira: normales en su último dato")
    assert "sin subir" not in got[1]["river"]
    assert "normales en su último dato" not in got[2]["river"]
    assert "Simón Rodríguez no tiene dato después de las" in got[3]["river"]

