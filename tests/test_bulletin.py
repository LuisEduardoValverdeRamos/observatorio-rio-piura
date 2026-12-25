"""Boletín de WhatsApp (acordado con Luis el 13-dic-2026) y su imagen: una prueba por regla, más las del dato viejo
(D49). Copias: tests/fixtures/latest.json (28-nov, 16:36) y latest_2026-12-13.json (13-dic, 11:20)."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta
from pathlib import Path

import yaml
from PIL import ImageDraw

from pipeline.build_site import open_graph
from pipeline.bulletin import image
from pipeline.bulletin.image import band_lines, render_png
from pipeline.bulletin.text import headline, headlines
from pipeline.bulletin.text import render_bulletin as _render
from pipeline.models import Latest
from pipeline.settings import LIMA, load_yaml_list
from pipeline.transform import derive

FIXTURES = Path(__file__).parent / "fixtures"
TODAY = FIXTURES / "latest_2026-12-13.json"
ROOT = Path(__file__).resolve().parent.parent
BASIS = {l["from_code"]: l["basis"] for l in yaml.safe_load((ROOT / "pipeline" / "config" / "transit.yml").read_text(encoding="utf-8"))
         if l.get("use_for_eta") and l.get("to_code") == "210503"}
STALE_TREND = {"delta_1h": None, "delta_3h": None, "delta_6h": None, "label": None}
TO_CITY = {"to_code": "210503", "to_name": "Puente Eguiguren (ciudad de Piura)", "source": "prueba", "status": "estimate"}


def _from(path: Path, changes: dict[str, dict] | None = None, **top) -> Latest:
    data = json.loads(path.read_text(encoding="utf-8"))
    for s in data["stations"]:
        s.update((changes or {}).get(s["code"], {}))
    data.update(top)
    return Latest.model_validate(data)


def _latest(changes: dict[str, dict] | None = None, **top) -> Latest:
    """El latest.json de prueba (generado a las 16:36 del 28-nov) con algunas estaciones cambiadas."""
    return _from(FIXTURES / "latest.json", changes, **top)


# D80: el aviso de lluvias por distrito (rain_warning_areas, D61), que la copia del 13-dic no trae. El 510 (extremo en el
# país) da nivel 4 en Chulucanas, 3 en Piura y Castilla y 2 en Catacaos; el 515, próximo, nivel 3 en Piura.
def _rain_day(day: str, number: int, levels: dict[str, int], piura: int | None = None) -> dict:
    return {"date": day, "warnings": [{"number": number, "title": "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", "level": 4, "piura_level": piura}],
            "districts": {u: {"level": lvl, "share": 1.0} for u, lvl in levels.items()}, "places": {}, "pending": []}


LEVELS_510 = {"200101": 3, "200104": 3, "200105": 2, "200401": 4}
AREAS = [_rain_day("2026-12-13", 510, LEVELS_510, 4), _rain_day("2026-12-14", 510, LEVELS_510, 4),
         _rain_day("2026-12-15", 515, {"200101": 3}, 3)]


def _today(changes: dict[str, dict] | None = None, **top) -> Latest:
    """El latest.json del 13-dic a las 11:20 con algunas estaciones cambiadas y, salvo que se pida otro, el aviso por
    distrito de AREAS."""
    return _from(TODAY, changes, **{"rain_warning_areas": AREAS, **top})


def render_bulletin(latest: Latest) -> str:
    """El boletín con espacios comunes en lugar de los duros, para comparar el texto."""
    return _render(latest).replace("\xa0", " ")


def _block(text: str, start: str) -> list[str]:
    """Líneas del bloque que empieza con `start` (bloques separados por una línea en blanco)."""
    return next(b for b in text.split("\n\n") if b.startswith(start)).splitlines()


def _with_basis(links: list[dict], code: str) -> list[dict]:
    return [{**link, "basis": BASIS[code]} for link in links]


def _today_station(code: str) -> dict:
    return next(s for s in json.loads(TODAY.read_text(encoding="utf-8"))["stations"] if s["code"] == code)


TAMBO_YELLOW = {"value": 800.0, "status": "amarillo", "next_threshold": "orange", "pct_next": 72.7,
                "trend": {"delta_1h": 40.0, "delta_3h": 130.0, "delta_6h": 254.2, "label": "subiendo"},
                "downstream": _with_basis(_today_station("47E0522C")["downstream"], "47E0522C")}


# ---------- Base de la llegada (transit.yml) ----------

def test_la_base_de_la_llegada_va_de_transit_yml_a_latest_json():
    links = load_yaml_list("transit.yml")
    t = datetime(2026, 12, 13, 10, tzinfo=LIMA)
    for code in ("47E0415A", "47E0522C"):
        [link] = derive.downstream(code, links, t)
        assert link.basis == BASIS[code] and link.model_dump(mode="json")["basis"] == BASIS[code]
    # Solo los tramos que se usan para la hora de llegada llevan base, sin abreviaturas.
    assert all(("basis" in link) == bool(link.get("use_for_eta")) for link in links)
    assert not any(re.search(r"\d h\b", b) for b in BASIS.values())


# ---------- El mensaje del 13-dic ----------

def test_el_boletin_del_13_dic_es_el_acordado():
    raw = _render(_today())
    assert raw.replace("\xa0", " ") == (FIXTURES / "boletin_2026-12-13.txt").read_text(encoding="utf-8")
    # 15 líneas con texto en 21 (el pie va en tres párrafos; D80: el aviso de hoy y el próximo van en dos líneas); espacio
    # duro entre número y unidad y en los miles.
    assert len(raw.rstrip("\n").split("\n")) == 21 and sum(1 for ln in raw.splitlines() if ln.strip()) == 15
    assert "397\xa0m³/s" in raw and "900\xa0m³/s" in raw and "33,1\xa0mm" in raw


# ---------- Encabezado ----------

def test_encabezado_con_el_dia_y_la_hora_del_dato_de_la_ciudad():
    text = render_bulletin(_today())
    assert text.splitlines()[0] == "*🌊 Observatorio Río Piura* · dom 13 dic · dato de las 11:00"
    # La hora de la corrida (11:20) no va en ninguna parte: solo la del dato.
    assert "11:20" not in text
    stale = render_bulletin(_today({"210503": {"time_local": "2026-12-13T05:00:00-05:00", "quality": "stale", "trend": STALE_TREND}}))
    assert stale.splitlines()[0] == "*🌊 Observatorio Río Piura* · dom 13 dic · último dato de la ciudad: 13 dic, 05:00"
    empty = render_bulletin(_today({"210503": {"value": None, "time_local": None, "quality": "missing", "status": None, "trend": STALE_TREND}}))
    assert empty.splitlines()[0].endswith("· sin dato de la ciudad en 72 horas")


# ---------- Veredicto ----------

def test_veredicto_con_las_reglas_del_titular_y_el_aviso_de_lluvias():
    latest = _today()
    lines = render_bulletin(latest).splitlines()
    # D76 (auditoría A4): Puente Eguiguren sube (de 370 a 397 m³/s en 6 h): el titular lo dice con sus dos valores y horas.
    # D80: el aviso de lluvias con el nivel de los distritos de Piura, no el del aviso (extremo en el país).
    assert lines[1] == ("*Río Piura en la ciudad: sube en Puente Eguiguren, de 370 m³/s a las 05:00 a 397 m³/s a las 11:00. "
                        "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI. Aviso de lluvias de SENAMHI para hoy "
                        "en 4 de los 65 distritos de Piura: nivel 4 (extremo) en 1, nivel 3 (fuerte) en 2 y nivel 2 (moderado) en 1; "
                        "rige hasta el 14 dic. La lluvia puede inundar calles aunque el río esté normal.*")
    assert headline(latest) == ("", "Río Piura en la ciudad: sube en Puente Eguiguren, de 370\xa0m³/s a las 05:00 a 397\xa0m³/s a las 11:00. "
                                "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI.")
    # Con una llegada, el paréntesis lleva la base de transit.yml.
    yellow = render_bulletin(_today({"47E0522C": TAMBO_YELLOW})).splitlines()[1]
    assert yellow.startswith("*Hacia el Bajo Piura: Tambogrande en amarillo. Esa agua llegaría a la ciudad entre el 13 dic a las 17:00 y el "
                             "14 dic a las 04:00 (estimación del observatorio: en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, "
                             "el tiempo puede ser otro). Río Piura en la ciudad: sube en Puente Eguiguren, de 370 m³/s a las 05:00 a "
                             "397 m³/s a las 11:00. Aviso de lluvias")


def test_veredicto_con_el_nivel_de_los_distritos_de_piura():
    """D80: la oración del aviso de lluvias dice el nivel de hoy en los distritos de Piura (rain_warning_areas), con
    cualquier nivel; antes, solo con un aviso de nivel fuerte o más en el país, con ese nivel."""
    data = json.loads(TODAY.read_text(encoding="utf-8"))
    rain = next(w for w in data["weather_warnings"] if w["number"] == 510)
    soon = next(w for w in data["weather_warnings"] if w["number"] == 515)

    def second_line(warnings, areas):
        return render_bulletin(Latest.model_validate({**data, "weather_warnings": warnings, "rain_warning_areas": areas})).splitlines()[1]

    # Nivel 2 en un distrito: va, con su nivel (el aviso es extremo en el país).
    moderate = second_line([rain], [_rain_day("2026-12-13", 510, {"200105": 2})])
    assert moderate.endswith("Aviso de lluvias de SENAMHI para hoy: nivel 2 (moderado) en 1 de los 65 distritos de Piura; rige hasta el 14 dic. "
                             "La lluvia puede inundar calles aunque el río esté normal.*")
    assert "extremo" not in moderate
    # Los 65 distritos.
    every = {f"2001{i:02d}": 2 for i in range(65)}
    assert "nivel 2 (moderado) en los 65 distritos de Piura" in second_line([rain], [_rain_day("2026-12-13", 510, every)])
    # Sin el mapa por distrito de hoy: que falta, sin nivel ni número de aviso.
    assert second_line([rain], []).endswith("Rige un aviso de lluvias de SENAMHI hasta el 14 dic, pero aún falta su mapa por distrito. "
                                           "La lluvia puede inundar calles aunque el río esté normal.*")
    # Con un día pendiente (el mapa no llegó), lo mismo.
    pending = {**_rain_day("2026-12-13", 510, {}), "pending": [510]}
    assert "pero aún falta su mapa por distrito" in second_line([rain], [pending])
    # Solo un aviso próximo, sin día de hoy: no va.
    assert "Aviso de lluvias" not in second_line([soon], [AREAS[2]]) and "Rige" not in second_line([soon], [AREAS[2]])
    # Un aviso de temperatura de nivel extremo no es de lluvias.
    assert "Rige" not in second_line([w for w in data["weather_warnings"] if w["number"] == 508], [])
    # Un aviso que ya terminó (una lista que se repite sin confirmar) no rige ni se lista.
    ended = {**rain, "end": "viernes, 11 de diciembre de 2026 a las 23:59 horas"}
    assert "Rige" not in second_line([ended], [])
    assert "hasta el 11 dic" not in render_bulletin(Latest.model_validate({**data, "weather_warnings": [ended]}))


# ---------- Bloques de río ----------

def test_casi_en_el_umbral_siguiente_sin_cambiar_el_color():
    text = render_bulletin(_today())
    assert "🔵 *Río Chira en Amotape (Puente Simón Rodríguez): NORMAL, casi en amarillo*" in text
    assert "🔵 *Río Piura en la ciudad (Puente Eguiguren): NORMAL*" in text
    assert headlines(text) == ["Río Piura en la ciudad (Puente Eguiguren): NORMAL",
                               "Río Chira en Amotape (Puente Simón Rodríguez): NORMAL, casi en amarillo"]
    assert "NORMAL*" in _block(render_bulletin(_today({"47E0B1DE": {"pct_next": 89.9}})), "🔵 *Río Chira")[0]
    # Con dato viejo no se dice «casi».
    old = render_bulletin(_today({"47E0B1DE": {"time_local": "2026-12-13T07:00:00-05:00", "quality": "stale", "trend": STALE_TREND}}))
    assert "casi en" not in old
    city = {"value": 1250.0, "status": "amarillo", "next_threshold": "orange", "pct_next": 96.9}
    assert "🟡 *Río Piura en la ciudad (Puente Eguiguren): AMARILLO, casi en naranja*" in render_bulletin(_today({"210503": city}))


def test_cambio_en_6_horas_con_su_unidad_y_el_umbral_siguiente():
    text = render_bulletin(_today())
    assert "• 397 m³/s. Subió 27 m³/s en las últimas 6 horas. El amarillo empieza en 900 m³/s\n" in text
    assert "• 591 m³/s. Bajó 152 m³/s en las últimas 6 horas. El amarillo empieza en 600 m³/s\n" in text
    # Bajo el piso de la tendencia (D09), «casi igual»; sin el dato de hace 6 horas, el de 3.
    calm = {"trend": {"delta_1h": 1.0, "delta_3h": 2.0, "delta_6h": 10.0, "label": "estable"}}
    assert "• 397 m³/s. Casi igual que hace 6 horas. El amarillo empieza en 900 m³/s" in render_bulletin(_today({"210503": calm}))
    three = {"trend": {"delta_1h": -5.0, "delta_3h": -30.4, "delta_6h": None, "label": "bajando"}}
    assert "• 397 m³/s. Bajó 30 m³/s en las últimas 3 horas." in render_bulletin(_today({"210503": three}))
    red = {"value": 1400.0, "status": "rojo", "next_threshold": None, "pct_next": None}
    assert "• 1 400 m³/s. Bajó 152 m³/s en las últimas 6 horas. Está sobre el umbral rojo, 1 300 m³/s" in render_bulletin(_today({"47E0B1DE": red}))
    # Sin abreviaturas en los bloques de los ríos.
    rivers = "\n".join(b for b in text.split("\n\n") if b.startswith(("🔵", "🟡", "🟠", "🔴", "⚪")))
    assert not re.search(r"\d h\b|Δ", rivers)


def test_aguas_arriba_con_la_hora_solo_si_no_es_la_del_encabezado():
    assert ("• Aguas arriba: Puente Ñácara (Chulucanas), 223 m³/s, y Tambogrande, 546 m³/s, a las 10:00. "
            "Los dos en normal y con menos agua que hace 6 horas\n") in render_bulletin(_today())
    # Cada una a su hora.
    text = render_bulletin(_today({"47E0415A": {"time_local": "2026-12-13T09:00:00-05:00"}}))
    assert "• Aguas arriba: Puente Ñácara (Chulucanas), 223 m³/s a las 09:00, y Tambogrande, 546 m³/s a las 10:00. Los dos" in text
    # A la hora del encabezado, sin hora; y una frase por estación si no están igual.
    same = {"time_local": "2026-12-13T11:00:00-05:00"}
    calm = {**same, "trend": {"delta_1h": 0.0, "delta_3h": 1.0, "delta_6h": 2.0, "label": "estable"}}
    text = render_bulletin(_today({"47E0415A": calm, "47E0522C": same}))
    assert ("• Aguas arriba: Puente Ñácara (Chulucanas), 223 m³/s, y Tambogrande, 546 m³/s. Puente Ñácara en normal y casi igual "
            "que hace 6 horas. Tambogrande en normal y con menos agua que hace 6 horas\n") in text


def test_aguas_arriba_en_amarillo_da_la_llegada_con_su_base_y_el_pie_lo_dice():
    text = render_bulletin(_today({"47E0522C": TAMBO_YELLOW}))
    # La llegada con su base va en el veredicto (segunda línea) y no se repite en la viñeta de aguas arriba.
    assert ("Esa agua llegaría a la ciudad entre el 13 dic a las 17:00 y el 14 dic a las 04:00 (estimación del observatorio: en 5 "
            "crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro)") in text.splitlines()[1]
    assert ("• Aguas arriba: Puente Ñácara (Chulucanas), 223 m³/s, y Tambogrande, 800 m³/s, a las 10:00. Puente Ñácara en normal y "
            "con menos agua que hace 6 horas. Tambogrande en amarillo y con más agua que hace 6 horas\n") in text
    assert text.count("Esa agua llegaría") == 1
    # Sobre un umbral sin aviso de SENAMHI para la estación (D53).
    assert ("• Tambogrande: pasó el umbral amarillo de SENAMHI y en la consulta de las 11:20 SENAMHI no tenía un aviso de ríos "
            "vigente para esta estación\n") in text
    assert "Datos de SENAMHI, provisionales. Tendencias y llegadas: estimación del observatorio.\n" in text
    # Un latest.json anterior a la base de la estimación: el paréntesis queda como antes.
    old = render_bulletin(_today({"47E0522C": {**TAMBO_YELLOW, "downstream": _today_station("47E0522C")["downstream"]}}))
    assert "04:00 (estimación del observatorio)." in old.splitlines()[1]


def test_bajo_piura_con_la_estacion_mas_cercana():
    base = "• Bajo Piura: no tiene estación. La más cercana es Puente Eguiguren, en la ciudad, antes de Catacaos: "
    assert base + "397 m³/s\n" in render_bulletin(_today())
    stale = {"time_local": "2026-12-13T05:00:00-05:00", "quality": "stale", "trend": STALE_TREND}
    assert base + "397 m³/s a las 05:00 del 13 dic, sin dato reciente\n" in render_bulletin(_today({"210503": stale}))


def _warning(number: int, station: str, river: str, level: str, issued: str = "2026-12-13T14:00:00Z") -> dict:
    return {"number": number, "station": station, "title": f"INCREMENTO DEL CAUDAL DEL RÍO {river} - ESTACIÓN {station}", "level": level,
            "level_text": level.upper(), "issued_utc": issued, "danger": "Posible desborde.", "recommendation": "-", "source": "SENAMHI"}


def test_avisos_de_rios_en_el_bloque_de_cada_rio_y_sin_el_tumbes():
    """Cada río nombra el aviso de su estación y, en una línea al final, los de otras estaciones del mismo río (en el orden
    del sitio). El Tumbes no va. No hay bloque de avisos de ríos."""
    warnings = [
        _warning(1903, "EL TIGRE", "TUMBES", "amarillo"),
        _warning(1901, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "naranja"),
        _warning(1899, "LA ARDILLA", "CHIRA", "amarillo"),
        _warning(1895, "PTE. EGUIGUREN", "PIURA", "amarillo"),
        _warning(1891, "TAMBO GRANDE", "PIURA", "naranja"),
        _warning(1890, "PUENTE ÑÁCARA", "PIURA", "amarillo"),
    ]
    text = render_bulletin(_today(hydro_warnings=warnings))
    piura, chira = _block(text, "🔵 *Río Piura"), _block(text, "🔵 *Río Chira")
    assert piura[2] == "• SENAMHI tiene un aviso amarillo para esta estación (N.° 1895)"
    assert piura[-1] == "• Otras estaciones del río Piura con aviso de SENAMHI: Puente Ñácara (amarillo, N.° 1890) y Tambogrande (naranja, N.° 1891)"
    assert chira[2] == "• SENAMHI tiene un aviso naranja para esta estación (N.° 1901)"
    assert chira[-1] == "• Otras estaciones del río Chira con aviso de SENAMHI: La Ardilla (amarillo, N.° 1899)"
    assert "El Tigre" not in text and "Tumbes" not in text and "Avisos de SENAMHI*" not in text
    # Con la lista sin confirmar (D53), cada bloque que nombra un aviso lo dice.
    held = render_bulletin(_today(hydro_warnings=warnings, hydro_warnings_unconfirmed=True, hydro_warnings_confirmed_utc="2026-12-13T15:20:08Z"))
    note = "• La consulta de las 11:20 no trajo avisos de ríos; se repiten los de la consulta de las 10:20 hasta confirmarlo"
    assert _block(held, "🔵 *Río Piura")[-1] == note and _block(held, "🔵 *Río Chira")[-1] == note
    # Sin avisos para el río, no hay línea ni nota.
    only_chira = render_bulletin(_today(hydro_warnings=warnings[1:2], hydro_warnings_unconfirmed=True, hydro_warnings_confirmed_utc="2026-12-13T15:20:08Z"))
    assert "no trajo avisos de ríos" not in "\n".join(_block(only_chira, "🔵 *Río Piura"))


def _hydro_failing(hours: float) -> list[dict]:
    """Las fuentes del 13-dic con la consulta de avisos de ríos sin responder a las 11:20; la última que respondió, `hours`
    antes."""
    data = json.loads(TODAY.read_text(encoding="utf-8"))
    generated = datetime.fromisoformat(data["generated_at_utc"].replace("Z", "+00:00"))
    for src in data["sources"]:
        if src["source"] == "senamhi_wfs_avisos":
            src.update(ok=False, last_attempt_utc=data["generated_at_utc"], last_success_utc=(generated - timedelta(hours=hours)).isoformat())
    return data["sources"]


def test_avisos_de_rios_sin_respuesta_6_horas_se_dicen_como_los_de_la_ultima_consulta():
    """D77 (auditoría B4): con la consulta de avisos de ríos sin responder 6 horas o más, la lista que se conserva se dice
    como la de la última consulta que respondió, como en el sitio (heldWhy en comun.js). Antes de las 6 horas, igual que
    hasta ahora."""
    red = {"value": 1400.0, "status": "rojo", "next_threshold": None, "pct_next": None}
    warnings = [_warning(1901, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "naranja")]
    fresh = render_bulletin(_today({"47E0B1DE": red}, hydro_warnings=warnings, sources=_hydro_failing(5.9)))
    assert "el aviso vigente de SENAMHI para esta estación es naranja (N.° 1901" in fresh and "no respondió" not in fresh
    old = render_bulletin(_today({"47E0B1DE": red}, hydro_warnings=warnings, sources=_hydro_failing(7)))
    assert ("• Pasó el umbral rojo de SENAMHI; en la consulta de las 04:20, el aviso vigente de SENAMHI para esta estación era "
            "naranja (N.° 1901, emitido el 13 dic a las 09:00). SENAMHI no respondió a la consulta de avisos de ríos de las 11:20\n") in old
    # Con el aviso del mismo nivel que el estado, la nota va al final del bloque del río, como la de la lista sin confirmar.
    named = render_bulletin(_today(hydro_warnings=warnings, sources=_hydro_failing(7)))
    assert _block(named, "🔵 *Río Chira")[-1] == ("• SENAMHI no respondió a la consulta de avisos de ríos de las 11:20; se repiten los "
                                                  "de la consulta de las 04:20 hasta confirmarlo")
    none = render_bulletin(_today({"47E0B1DE": red}, sources=_hydro_failing(30)))
    assert ("• Pasó el umbral rojo de SENAMHI. SENAMHI no respondió a la consulta de avisos de ríos de las 11:20; en la del 12 dic "
            "a las 05:20, SENAMHI no tenía un aviso vigente para esta estación") in none


def test_avisos_de_nivel_menor_y_sin_aviso_sobre_un_umbral():
    red = {"value": 1400.0, "status": "rojo", "next_threshold": None, "pct_next": None}
    text = render_bulletin(_today({"47E0B1DE": red}, hydro_warnings=[_warning(1901, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "naranja")]))
    assert ("• Pasó el umbral rojo de SENAMHI; el aviso vigente de SENAMHI para esta estación es naranja (N.° 1901, emitido el "
            "13 dic a las 09:00)") in text
    held = render_bulletin(_today({"47E0B1DE": red}, hydro_warnings=[_warning(1901, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "naranja")],
                                  hydro_warnings_unconfirmed=True, hydro_warnings_confirmed_utc="2026-12-13T15:20:08Z"))
    assert ("• Pasó el umbral rojo de SENAMHI; en la consulta de las 10:20, el aviso vigente de SENAMHI para esta estación era naranja "
            "(N.° 1901, emitido el 13 dic a las 09:00). La consulta de las 11:20 no trajo avisos de ríos\n") in held
    assert "se repiten los de la consulta" not in held
    none = render_bulletin(_today({"47E0B1DE": red}))
    assert "• Pasó el umbral rojo de SENAMHI y en la consulta de las 11:20 SENAMHI no tenía un aviso de ríos vigente para esta estación" in none


def test_poechos_solo_con_la_lectura_de_las_7_de_menos_de_24_horas():
    data = json.loads(TODAY.read_text(encoding="utf-8"))
    # El informe del 10 dic tiene más de 3 días: no va.
    assert "Poechos" not in render_bulletin(Latest.model_validate(data))
    for day, shown in (("2026-12-13", True), ("2026-12-12", False)):
        data["pechp"]["date"] = day
        chira = _block(render_bulletin(Latest.model_validate(data)), "🔵 *Río Chira")
        assert ("• Poechos descargaba 2 000 m³/s al Chira a las 07:00 del 13 dic (PECHP)" in chira) is shown, day
        assert any("Poechos" in ln for ln in chira) is shown, day


# ---------- Lluvia ----------

def test_lluvia_con_y_sin_la_ultima_hora():
    # D80: el aviso de hoy en el Bajo Piura (el veredicto ya dice el de todo Piura) y el próximo con su nivel en Piura.
    rain = _block(render_bulletin(_today()), "🌧️ *Lluvia*")
    assert rain == ["🌧️ *Lluvia*", "• Aviso de lluvias de hoy en el Bajo Piura: nivel 2 (moderado) en Catacaos",
                    "• Próximo aviso de lluvias de SENAMHI, del 15 al 17 dic: nivel 3 (fuerte) en Piura",
                    "• Ayer (12 dic), 33,1 mm en Chulucanas: un día extremadamente lluvioso para esa estación, según SENAMHI"]
    # Sin distritos del Bajo Piura, lo dice; sin mapa, que falta; el próximo sin mapa, con el nivel del país.
    city = _block(render_bulletin(_today(rain_warning_areas=[_rain_day("2026-12-13", 510, {"200101": 3})])), "🌧️ *Lluvia*")
    assert city[1:3] == ["• El aviso de lluvias de hoy no incluye los distritos del Bajo Piura",
                         "• Próximo aviso de lluvias de SENAMHI, del 15 al 17 dic: aún sin mapa por distrito; en el país, nivel 4 (extremo)"]
    assert _block(render_bulletin(_today(rain_warning_areas=[])), "🌧️ *Lluvia*")[1] == (
        "• Aún falta el mapa por distrito del aviso de lluvias de hoy: no se sabe si incluye el Bajo Piura")
    data = {**json.loads(TODAY.read_text(encoding="utf-8")), "rain_warning_areas": AREAS}
    for r in data["rain_now"]:
        if r["name"] == "Canchaque":
            r.update(last_hour_mm=6.2, time_local="2026-12-13T11:00:00-05:00")
    rain = _block(render_bulletin(Latest.model_validate(data)), "🌧️ *Lluvia*")
    assert rain[3] == "• Última hora (11:00): llovió en la sierra; la mayor, 6,2 mm en Canchaque"
    # Menos de 1 mm, o un dato de hace más de 3 horas, no va.
    for change in ({"last_hour_mm": 0.8}, {"time_local": "2026-12-13T08:00:00-05:00"}):
        for r in data["rain_now"]:
            if r["name"] == "Canchaque":
                r.update({"last_hour_mm": 6.2, "time_local": "2026-12-13T11:00:00-05:00", **change})
        assert "Última hora" not in render_bulletin(Latest.model_validate(data)), change


def test_lluvia_del_dia_con_su_fecha_y_su_calificacion():
    data = json.loads(TODAY.read_text(encoding="utf-8"))
    data["rain_day"]["date"] = "2026-12-10"
    data["rain_day"]["stations"][0].update(extreme=None, extreme_level=None)
    text = render_bulletin(Latest.model_validate(data))
    assert "• El 10 dic, 33,1 mm en Chulucanas: la mayor del día\n" in text
    data["rain_day"]["stations"] = [{"code": "47E9177A", "name": "EL CIRUELO", "district": "SUYO", "value_mm": 10.0, "extreme": "Día muy lluvioso", "extreme_level": 2}]
    assert "• El 10 dic, 10,0 mm en El Ciruelo (Suyo): un día muy lluvioso para esa estación, según SENAMHI\n" in render_bulletin(Latest.model_validate(data))
    # Sin avisos ni lluvia, el bloque no va.
    data["weather_warnings"], data["rain_day"] = [], None
    assert "Lluvia" not in render_bulletin(Latest.model_validate(data))


def test_lluvia_con_la_lista_de_avisos_sin_confirmar():
    text = render_bulletin(_today(weather_warnings_unconfirmed=True, weather_warnings_confirmed_utc="2026-12-13T15:20:08Z"))
    assert _block(text, "🌧️ *Lluvia*")[3] == ("• La consulta de las 11:20 no trajo avisos de lluvia ni del tiempo; se repiten los de la "
                                             "consulta de las 10:20 hasta confirmarlo")


# ---------- Pie ----------

def test_pie_en_tres_lineas():
    # Tres párrafos separados por una línea en blanco.
    footer = render_bulletin(_today()).rstrip("\n").split("\n\n")[-3:]
    assert footer == [
        # D80: el mensaje se reenvía sin el sitio: dice que no es oficial.
        "☎️ Este observatorio no es oficial: la alerta y la orden de evacuar las dan su municipalidad o el COER Piura. "
        "Emergencias: 115 Defensa Civil · 116 Bomberos · 105 Policía · 106 SAMU",
        "Datos de SENAMHI, provisionales. Tendencias: estimación del observatorio.",
        "Si lo recibe horas después, vea el dato actual: https://luiseduardovalverderamos.github.io/observatorio-rio-piura/",
    ]
    # La vista previa del enlace toma la fecha del encabezado y el titular de cada río.
    assert ('content="dom 13 dic · dato de las 11:00. Río Piura en la ciudad (Puente Eguiguren): NORMAL. Río Chira en Amotape '
            '(Puente Simón Rodríguez): NORMAL, casi en amarillo."') in open_graph(_render(_today()), "1")


# ---------- Datos viejos (D49) ----------

def test_stale_normal_station_is_not_added_to_current_values():
    latest = _latest({"47E0522C": {"quality": "stale", "time_local": "2026-11-27T10:00:00-05:00", "value": 253.3757, "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert "• Aguas arriba, Tambogrande: sin dato reciente (último: 253 m³/s, 27 nov, 10:00)" in text
    assert "Tambogrande, 253" not in text and "Tambogrande, 351" not in text
    assert "• Aguas arriba: Puente Ñácara (Chulucanas), 200 m³/s, a las 15:00, en normal y con menos agua que hace 6 horas" in text


def test_city_cut_in_red_keeps_its_color_with_the_hour():
    latest = _latest({"210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert headlines(text)[0] == "Río Piura en la ciudad (Puente Eguiguren): ROJO (sin dato reciente)"
    assert text.splitlines()[0].endswith("· último dato de la ciudad: 28 nov, 12:00")
    city = _block(text, "🔴 *Río Piura")
    assert city[1] == "• Último dato 12:00: 1 950 m³/s, ROJO; sin dato desde entonces"
    assert not any("empieza en" in line for line in city)
    assert "Río Piura en la ciudad: rojo en Puente Eguiguren a las 12:00; sin dato desde entonces." in text.splitlines()[1]


def test_city_stale_normal_has_no_status():
    # D80: en gris (sin color), pero dice que estaba normal y a qué hora (antes, «SIN DATO RECIENTE»); nunca «NORMAL» solo.
    latest = _latest({"210503": {"quality": "stale", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert headlines(text)[0] == "Río Piura en la ciudad (Puente Eguiguren): ESTABA NORMAL · 12:00"
    city = _block(text, "⚪ *Río Piura")
    assert city[:2] == ["⚪ *Río Piura en la ciudad (Puente Eguiguren): ESTABA NORMAL · 12:00*", "• Sin dato reciente (último: 523 m³/s, 28 nov, 12:00)"]
    assert not any(": NORMAL" in line or "empieza en" in line for line in city)


def test_upstream_cut_in_orange_is_listed_with_its_last_reading():
    latest = _latest({"47E0415A": {"quality": "stale", "value": 900.0, "status": "naranja", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    text = render_bulletin(latest)
    assert "• Aguas arriba, Puente Ñácara (Chulucanas): último dato 12:00: 900 m³/s, NARANJA; sin dato desde entonces" in text


def test_upstream_cut_while_rising_gets_arrival_from_its_last_reading():
    # Ñácara normal (400 m³/s), subiendo 100 m³/s en 6 h, cortada a las 12:00; el boletín es de las 16:36.
    series = [[f"2026-11-28T{h:02d}:00", 300.0 + (h - 6) * 100 / 6] for h in range(6, 13)]
    latest = _latest({"47E0415A": {"quality": "stale", "value": 400.0, "status": "normal", "time_local": "2026-11-28T12:00:00-05:00",
                                   "trend": STALE_TREND, "series_72h": series, "downstream": [{**TO_CITY, "hours_min": 10.0, "hours_max": 36.0}]}})
    text = render_bulletin(latest)
    # La llegada con el último dato la da el veredicto; la viñeta de aguas arriba no la repite.
    assert "• Aguas arriba, Puente Ñácara (Chulucanas): sin dato reciente (último: 400 m³/s, 28 nov, 12:00), subía\n" in text
    assert text.count("Esa agua llegaría") == 1
    assert "Tendencias y llegadas: estimación del observatorio." in text


def test_old_color_expires_after_24_hours():
    # Ñácara cortada en naranja hace 30,6 h: su ventana (hasta 36 h) sigue abierta, pero pasaron 24 h.
    latest = _latest({"47E0415A": {"quality": "stale", "value": 900.0, "status": "naranja", "time_local": "2026-11-27T10:00:00-05:00",
                                   "trend": STALE_TREND, "downstream": [{**TO_CITY, "hours_min": 10.0, "hours_max": 36.0}]}})
    text = render_bulletin(latest)
    assert "• Aguas arriba, Puente Ñácara (Chulucanas): sin dato reciente: el último dato (27 nov, 10:00) estaba en naranja\n" in text
    assert "NARANJA" not in text and "llegaría" not in text


def test_old_color_expires_when_the_arrival_window_is_over():
    # Tambogrande cortada en amarillo hace 20,6 h: menos de 24 h, pero su ventana (7-18 h) ya terminó.
    latest = _latest({"47E0522C": {"quality": "stale", "value": 800.0, "status": "amarillo", "time_local": "2026-11-27T20:00:00-05:00",
                                   "trend": STALE_TREND, "downstream": [{**TO_CITY, "hours_min": 7.0, "hours_max": 18.0}]}})
    text = render_bulletin(latest)
    assert ("• Aguas arriba, Tambogrande: sin dato reciente: el último dato (27 nov, 20:00) estaba en amarillo; la hora estimada de llegada "
            "a la ciudad ya pasó") in text
    tambogrande = next(s for s in latest.stations if s.code == "47E0522C")
    assert band_lines(tambogrande, latest.generated_at_utc) == ("DATO DEL 27 NOV, 20:00", "El último dato (27 nov, 20:00) estaba en amarillo")


def test_everything_18_hours_late():
    data = json.loads(TODAY.read_text(encoding="utf-8"))
    data["generated_at_utc"], data["generated_at_local"] = "2026-12-14T10:20:11Z", "2026-12-14T05:20:11-05:00"
    for s in data["stations"]:
        s.update(quality="stale", trend=STALE_TREND)
    text = render_bulletin(Latest.model_validate(data))
    lines = text.splitlines()
    assert lines[0] == "*🌊 Observatorio Río Piura* · lun 14 dic · último dato de la ciudad: 13 dic, 11:00"
    # D80: lo que dijo el último dato, en pasado, con la ciudad que subía y la hora.
    assert lines[1].startswith("*Hacia el Bajo Piura: sin dato reciente de Puente Ñácara y Tambogrande. Ríos Piura y Chira: normales en su "
                               "último dato, pero Puente Eguiguren subía. Ninguna estación tiene dato después del 13 dic a las 11:00.")
    assert headlines(text) == ["Río Piura en la ciudad (Puente Eguiguren): ESTABA NORMAL · 13 DIC, 11:00",
                               "Río Chira en Amotape (Puente Simón Rodríguez): ESTABA NORMAL · 13 DIC, 11:00"]
    assert "• Aguas arriba, Tambogrande: sin dato reciente (último: 546 m³/s, 13 dic, 10:00)" in text
    assert "• El 12 dic, 33,1 mm en Chulucanas" in text and "Última hora" not in text


# ---------- Imagen ----------

def test_image_band_says_when_a_red_reading_is_old():
    latest = _latest({"210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND}})
    city = next(s for s in latest.stations if s.code == "210503")
    main, detail = band_lines(city, latest.generated_at_utc)
    # D80: con la hora del dato, como en el sitio (antes, «SIN DATO RECIENTE»).
    assert main.replace("\xa0", " ") == "ROJO · 1 950 m³/s · DATO DE LAS 12:00"
    assert "sin dato desde entonces" in detail
    live = next(s for s in latest.stations if s.code == "47E0B1DE")
    assert "DATO DE LAS" not in band_lines(live, latest.generated_at_utc)[0]


def test_image_renders_with_stale_stations(tmp_path):
    latest = _latest({
        "210503": {"quality": "stale", "value": 1950.0, "status": "rojo", "time_local": "2026-11-28T12:00:00-05:00", "trend": STALE_TREND},
        "47E0522C": {"quality": "stale", "time_local": "2026-11-27T10:00:00-05:00", "trend": STALE_TREND},
    })
    out = tmp_path / "boletin.png"
    render_png(latest, out)
    assert out.stat().st_size > 10_000


def _drawn(monkeypatch, latest: Latest, tmp_path) -> list[tuple[float, float, str, float, float]]:
    """Textos que dibuja la imagen, en píxeles de la imagen final (se dibuja al doble, image.SCALE): (x, y, texto,
    ancho, tamaño de letra)."""
    calls = []
    original = ImageDraw.ImageDraw.text
    k = image.SCALE

    def text(self, xy, txt, *args, font=None, **kwargs):
        calls.append((xy[0] / k, xy[1] / k, txt, self.textlength(txt, font=font) / k, getattr(font, "size", 0) / k))
        return original(self, xy, txt, *args, font=font, **kwargs)

    monkeypatch.setattr(ImageDraw.ImageDraw, "text", text)
    render_png(latest, tmp_path / "boletin.png")
    return calls


FOOT = "No es una fuente oficial"
# D87: los estados de la imagen que deben caber: normal, amarillo, rojo, dato viejo en rojo y con la línea de Poechos.
CITY_YELLOW = {"value": 1000.0, "status": "amarillo", "next_threshold": "orange", "pct_next": 76.9}
CITY_OLD_RED = {"quality": "stale", "value": 1950.0, "status": "rojo", "next_threshold": None, "time_local": "2026-12-13T08:00:00-05:00", "trend": STALE_TREND}


def _image_states() -> dict[str, Latest]:
    data = json.loads(TODAY.read_text(encoding="utf-8"))
    data["pechp"]["date"] = "2026-12-13"
    return {
        "normal": _today(),
        "amarillo": _today({"210503": CITY_YELLOW, "47E0522C": TAMBO_YELLOW}),
        "rojo": _today({"210503": {"value": 2100.0, "status": "rojo", "next_threshold": None}, "47E0B1DE": {"value": 1400.0, "status": "rojo", "next_threshold": None}}),
        "dato viejo en rojo": _today({"210503": CITY_OLD_RED}),
        "Poechos": Latest.model_validate(data),
    }


def test_image_text_fits_and_matches_the_bulletin(monkeypatch, tmp_path):
    """Ningún texto de la imagen se sale del ancho ni pisa el pie, en los cinco estados, y dice lo mismo que el boletín
    de texto (avisos de lluvia sin número, «casi en amarillo», teléfonos cortos y Poechos solo con la lectura del día)."""
    for name, latest in _image_states().items():
        calls = _drawn(monkeypatch, latest, tmp_path)
        over = [(x, w, t) for x, y, t, w, _ in calls if x < image.MARGIN - 1 or x + w > image.W - image.MARGIN + 1]
        assert not over, (name, over)
        foot = next(i for i, c in enumerate(calls) if c[2].startswith(FOOT))
        # El contenido termina antes del pie (el alto de una línea de su letra), y el pie dentro de la imagen.
        bottom = max(y + size * 1.15 for _, y, _, _, size in calls[:foot])
        assert bottom <= calls[foot][1], (name, bottom, calls[foot][1])
        assert max(y + size * 1.15 for _, y, _, _, size in calls[foot:]) <= image.H, name
    texts = [t.replace(" ", " ") for _, _, t, _, _ in _drawn(monkeypatch, _today(), tmp_path)]
    joined = " ".join(texts)
    # D80: el aviso de lluvias como en el veredicto, con el nivel de los distritos de Piura y sin número de aviso. D87: el
    # comienzo de la oración va de título de la tarjeta.
    assert "Aviso de lluvias de SENAMHI" in texts and "Hoy en 4 de los 65 distritos de Piura" in joined and "N.° 510" not in joined
    assert "extremo en el país" not in joined
    assert "Puente Eguiguren · dato de las 11:00" in texts and "Subiendo" in texts and " · El amarillo empieza en 900 m³/s" in texts
    # En el Chira, cerca del umbral: «casi en amarillo», con el umbral.
    chira = texts[texts.index("Río Chira en Amotape"):]
    assert "Puente Simón Rodríguez · dato de las 11:00" in chira and "Bajando" in chira
    assert any(t.startswith(" · casi en amarillo (") and t.endswith(" m³/s)") for t in chira)
    assert ["105", "Policía", "106", "SAMU"] == texts[texts.index("105"):texts.index("105") + 4] and "Poechos" not in joined
    poechos = " ".join(t.replace(" ", " ") for _, _, t, _, _ in _drawn(monkeypatch, _image_states()["Poechos"], tmp_path))
    assert "2 000 m³/s al Chira a las 07:00 del 13 dic" in poechos
    old = [t.replace(" ", " ") for _, _, t, _, _ in _drawn(monkeypatch, _image_states()["dato viejo en rojo"], tmp_path)]
    assert "ROJO · 1 950 m³/s · DATO DE LAS 08:00" in old


def test_image_font_is_the_site_inter_with_its_weight_axis():
    """D87: Pillow carga la Inter del sitio (woff2) y cambia el peso por su eje: no hace falta otra copia en TTF."""
    regular, bold = image._font(30, 400), image._font(30, 800)
    assert str(image.FONT_PATH).endswith("inter-subset-wght-normal.woff2")
    assert regular.get_variation_axes()[0]["name"] == b"Weight"
    assert bold.getlength("Río Piura 1 478 m³/s") > regular.getlength("Río Piura 1 478 m³/s")
