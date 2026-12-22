"""D81 (paquete 2 del diagnóstico de usabilidad del 22-dic): lo que recomiendan SENAMHI e INDECI según lo que pasa, en el
boletín (action_lines) y en el sitio (actionsNow, con paridad); las recomendaciones de actions.yml citadas tal cual, con su
ancla en Qué hacer, y las de lluvias primero mientras rige un aviso de lluvias; el titular de la portada sin la oración del
aviso de lluvias, que va en su fila."""

from __future__ import annotations

import json
import re
import shutil
from copy import deepcopy
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from pipeline import build_site
from pipeline.bulletin import text
from pipeline.models import Action, Latest
from pipeline.settings import ROOT, load_yaml_list

FIXTURE = ROOT / "tests" / "fixtures" / "latest.json"
ACTIONS = load_yaml_list("actions.yml")


def _latest(chira: str = "rojo", rain: dict[str, int] | None = None) -> dict:
    """La copia de pruebas (28-nov-2026, 16:36 en Lima; Simón Rodríguez en rojo) con las recomendaciones de actions.yml y,
    si se pide, el aviso 486 por distrito de hoy."""
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    data["actions"] = deepcopy(ACTIONS)
    next(s for s in data["stations"] if s["code"] == "47E0B1DE")["status"] = chira
    data["rain_warning_areas"] = [{
        "date": "2026-11-28", "warnings": [{"number": 486, "title": "PRECIPITACIONES", "level": 4}], "places": {}, "pending": [],
        "districts": {u: {"level": lvl, "share": 1.0} for u, lvl in rain.items()},
    }] if rain else []
    return data


def _now(data: dict) -> datetime:
    return datetime.fromisoformat(data["generated_at_utc"].replace("Z", "+00:00")) + timedelta(minutes=10)


def test_las_recomendaciones_son_citas_literales_con_su_ancla():
    # Cada cita está tal cual en docs/acciones-contactos.md (verificada con su fuente), y cada id es único. Sin distinguir
    # mayúsculas: la de INDECI de lluvias intensas empieza a mitad de una oración de la nota de prensa («se recomienda…»).
    doc = re.sub(r"\s+", " ", (ROOT / "docs" / "acciones-contactos.md").read_text(encoding="utf-8")).lower()
    ids = [a["id"] for a in ACTIONS]
    assert len(ids) == len(set(ids))
    # Los que usan el sitio (actionsFor, avisos, Qué hacer) y el boletín.
    assert {"alerta", "alarma", "lluvias", "lluvias-3", "lluvias-4", "rio-crecido"} <= set(ids)
    for a in ACTIONS:
        Action.model_validate(a)
        assert re.sub(r"\s+", " ", a["quote"]).lower() in doc, a["id"]
    assert {a["id"]: a.get("level") for a in ACTIONS if a.get("level")} == {"lluvias-3": 3, "lluvias-4": 4}


def test_boletin_dice_que_recomiendan_con_el_rio_en_rojo_y_el_aviso_de_nivel_3():
    data = _latest(rain={"200101": 3, "200104": 2})
    latest = Latest.model_validate(data)
    now = _now(data)
    # El río y el aviso ya están arriba en el boletín: la línea lleva el título de la recomendación y la cita.
    assert text.action_lines(latest, now) == [
        "🛟 Con el río crecido, INDECI: «Nunca se debe intentar cruzar ríos, quebradas o zonas donde el agua haya incrementado "
        "su caudal, ya sea caminando o en vehículo.»",
        "🛟 Con un aviso de lluvias de nivel 3 (fuerte, naranja), SENAMHI: «Mantente informado y sigue las recomendaciones de "
        "las autoridades.»",
    ]
    latest = latest.model_copy(update={"generated_at_utc": now})
    bulletin = text.render_bulletin(latest)
    assert bulletin.index("🛟 Con el río crecido") < bulletin.index("☎️ Este observatorio no es oficial")
    # Revisión: el mensaje va en un enlace de WhatsApp; con las dos líneas y nivel 4, sigue bajo los 2000 caracteres.
    heavy = Latest.model_validate(_latest(rain={"200101": 4, "200104": 3, "200105": 2}))
    assert len(text.render_bulletin(heavy.model_copy(update={"generated_at_utc": now}))) < 2000
    # Amarillo y nivel 2: nada.
    calm = Latest.model_validate(_latest(chira="amarillo", rain={"200101": 2}))
    assert text.action_lines(calm, now) == []
    # Un latest.json de antes de D81 (recomendaciones sin id): nada.
    old = _latest()
    for a in old["actions"]:
        a.pop("id"), a.pop("level", None)
    assert text.action_lines(Latest.model_validate(old), now) == []


NODE = shutil.which("node")


@pytest.mark.skipif(not NODE, reason="sin node")
def test_lo_que_recomiendan_igual_en_el_sitio_y_el_boletin():
    from tests.test_paridad_js import site_headlines

    variants = {
        "río en rojo": _latest(),
        "río en naranja y lluvia de nivel 4": _latest(chira="naranja", rain={"200101": 4, "200105": 3}),
        "lluvia de nivel 3 en los 65": _latest(chira="normal", rain={f"2001{i:02d}": 3 for i in range(65)}),
        "nada": _latest(chira="amarillo", rain={"200101": 2}),
        "río en rojo con el dato viejo": _latest(),
        "río en rojo con el color vencido": _latest(),
    }
    later = {"río en rojo con el dato viejo": timedelta(hours=5), "río en rojo con el color vencido": timedelta(hours=30)}
    cases = [(data, _now(data) + later.get(name, timedelta(0))) for name, data in variants.items()]
    got = site_headlines(cases)["acciones"]
    for (name, (data, now)), site in zip(zip(variants, cases), got):
        mine = [{"why": why, "ids": ids} for why, ids in text.actions_now(Latest.model_validate(data), now)]
        assert site == mine, name
    by = dict(zip(variants, got))
    assert by["lluvia de nivel 3 en los 65"] == [{"why": "Aviso de lluvias de SENAMHI de nivel 3 (fuerte) en los 65 distritos de Piura.",
                                                 "ids": ["lluvias-3", "lluvias"]}]
    assert [g["ids"][0] for g in by["río en naranja y lluvia de nivel 4"]] == ["rio-crecido", "lluvias-4"]
    assert by["nada"] == [] and by["río en rojo con el color vencido"] == []
    # Revisión: el color del último dato aún vigente (D49) cuenta, dicho en pasado.
    assert by["río en rojo con el dato viejo"] == [{"why": "El río Chira estaba en rojo en Pte. Simón Rodríguez a las 16:00; no hay dato después.",
                                                   "ids": ["rio-crecido"]}]


def test_que_hacer_con_anclas_y_las_de_lluvias_primero_si_rige_un_aviso(tmp_path):
    def page(rain: bool) -> str:
        shutil.copy(ROOT / "site" / "que-hacer.html", tmp_path / "que-hacer.html")
        build_site.write_what_to_do(tmp_path, rain=rain)
        return (tmp_path / "que-hacer.html").read_text(encoding="utf-8")

    calm = page(False)
    order = [m for m in re.findall(r'<div class="action" id="([\w-]+)">', calm)]
    assert order == ["alerta-alarma", "alerta", "alarma", "lluvias", "lluvias-3", "lluvias-4", "rio-crecido"]
    rain = page(True)
    order = [m for m in re.findall(r'<div class="action" id="([\w-]+)">', rain)]
    assert order == ["lluvias", "lluvias-3", "lluvias-4", "alerta-alarma", "alerta", "alarma", "rio-crecido"]
    assert "<!--ACTIONS" not in rain
    # rain_in_force: con la copia del 28-nov (aviso 486 sin mapa por distrito) rige; sin latest.json legible, no.
    assert build_site.rain_in_force(FIXTURE) is True
    assert build_site.rain_in_force(tmp_path / "no-existe.json") is False


def test_titular_de_la_portada_sin_la_oracion_del_aviso_de_lluvias():
    # La copia del 28-nov tiene el aviso 486 vigente: el boletín lo dice en el veredicto; el h1 de la portada, no.
    heading = build_site.verdict_heading(FIXTURE)
    assert "aviso de lluvias" not in heading.lower()
    latest = Latest.model_validate_json(FIXTURE.read_text(encoding="utf-8"))
    assert "aviso de lluvias" in text.verdict(latest).lower()
