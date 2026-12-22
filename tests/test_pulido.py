"""D77: pulido tras la auditoría del 20-dic (docs/auditoria-2026-12-20.md): titular en el HTML (D1), barra que crece con la
letra grande (D3), tablas con teclado (D5), alerta y alarma y el menú (C11), la guía (B1) y la lista vacía de reportes."""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

import pytest

from pipeline import build_site
from pipeline.bulletin.text import headline
from pipeline.models import Latest
from pipeline.settings import ROOT

FIXTURES = Path(__file__).parent / "fixtures"
DAY = FIXTURES / "latest_2026-12-13.json"


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    mp.setattr(build_site, "LATEST_PATH", DAY)
    try:
        yield build_site.build(tmp_path_factory.mktemp("pulido") / "sitio")
    finally:
        mp.undo()


def read(out: Path, name: str) -> str:
    return (out / name).read_text(encoding="utf-8")


def test_portada_trae_el_titular_en_el_html(site):
    # D1: el titular del boletín, con la hora de la actualización, en el h1; principal.js lo reemplaza con los datos. D81:
    # sin la oración del aviso de lluvias, que en la portada va en su fila.
    page = read(site, "index.html")
    h1 = re.search(r'<h1 id="contenido" tabindex="-1">(.*?)</h1>', page, re.S).group(1)
    text = " ".join(part for part in headline(Latest.model_validate_json(DAY.read_text(encoding="utf-8"))) if part)
    main = re.search(r'<span class="hl-main">(.*?)</span> <span class="hl-time">', h1, re.S).group(1)
    assert html.unescape(re.sub(r"<[^>]+>", "", main)) == text
    assert '<span class="hl-time">Actualizado el 13 dic a las 11:20, hora de Perú.</span>' in h1
    assert "<!--VERDICT-->" not in page and "Ríos Piura y Chira ahora</h1>" not in page


def test_titular_con_la_estimacion_sin_negrita():
    # Como renderHeadline: el paréntesis de la llegada va sin negrita.
    heading = build_site.verdict_heading(FIXTURES / "latest.json")
    assert heading.count('<span class="hl-note">(estimación del observatorio)</span>') == 2, heading


def test_sin_latest_legible_queda_el_texto_fijo(tmp_path):
    bad = tmp_path / "latest.json"
    bad.write_text("{}", encoding="utf-8")
    assert build_site.verdict_heading(bad) is None
    assert build_site.verdict_heading(tmp_path / "no-existe.json") is None


def test_reportar_tiene_su_lista_aunque_el_worker_no_este(site):
    # Menores: reportar.html pide data/reportes/recientes.json; sin el Worker, una lista vacía.
    if (ROOT / "data" / "reportes" / "recientes.json").exists():
        pytest.skip("el pipeline ya escribe la lista")
    doc = json.loads(read(site, "data/reportes/recientes.json"))
    assert doc == {"generado_utc": None, "ventana_horas": 48, "reportes": []}


def test_que_hacer_distingue_alerta_y_alarma(site):
    # C11: la cita de INDECI y la RM 173-2015-PCM, antes de lo que hacer ante cada una.
    page = read(site, "que-hacer.html")
    box = re.search(r'<div class="action" id="alerta-alarma">.*?</div>', page, re.S).group(0)
    assert "un mensaje de alerta, nos avisa que existe la posibilidad de una inundación; un mensaje de alarma, nos confirma que se producirá una inundación y debes evacuar al instante" in box
    assert "173-2015-PCM" in box and "no son una alerta ni una alarma" in box
    assert page.index('id="alerta-alarma"') < page.index("Si su municipalidad o el COER Piura anuncian una alerta")


def test_guia_no_promete_datos_cada_hora(site):
    # B1: algunas noches el sitio no se actualiza; hay que mirar la hora.
    page = read(site, "index.html")
    guide = re.search(r'<dialog class="guide".*?</dialog>', page, re.S).group(0)
    assert "Los datos llegan cada hora" not in guide
    assert "algunas noches no se actualiza: mire siempre la hora de la última actualización" in guide


def test_barra_de_arriba_crece_con_la_letra():
    # D3: la barra y «EN VIVO» con alto mínimo, no fijo (style.css:244 y :252 en la auditoría).
    css = (ROOT / "site" / "css" / "style.css").read_text(encoding="utf-8")
    rules = re.findall(r"\.topbar-row \{[^}]*\}", css) + re.findall(r"\.live-tag \{[^}]*\}", css)
    assert len(rules) >= 3 and not any(re.search(r"(?<![-\w])height:", r) for r in rules), rules
    assert all("min-height" in r for r in rules if "height" in r)
    # En el celular el nombre se parte en renglones.
    phone = css[css.index("@media (max-width: 479px)"):]
    assert ".brand-name { white-space: normal;" in phone[:phone.index("\n}")]


def test_tablas_de_datos_con_teclado(site):
    # D5: la tabla de 72 horas se enfoca con Tab y el lector la anuncia con su título.
    rios = read(site, "rios.html")
    assert '<div class="table-scroll" id="chart-table" tabindex="0" role="region" aria-labelledby="chart-table-sum">' in rios
    js = read(site, "js/principal.js")
    assert '<span id="hydro-table-sum">' in js
    assert 'id="hydro-table" tabindex="0" role="region" aria-labelledby="hydro-table-sum"' in js
