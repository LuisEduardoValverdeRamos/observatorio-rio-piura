"""D78: el resto de la auditoría del 20-dic (docs/auditoria-2026-12-20.md): la portada impresa entera (D8), el nivel 4
con cuadriculado (D4), los tests antes de publicar código sin probar (B4) y el latido de Healthchecks (B2, en
tests/test_latido.py)."""

from __future__ import annotations

import re

import yaml

from pipeline.settings import ROOT

CSS = (ROOT / "site" / "css" / "style.css").read_text(encoding="utf-8")


def block(css: str, start: str) -> str:
    """El bloque de llaves que empieza en `start` (con sus bloques anidados)."""
    i = css.index(start)
    depth, j = 0, css.index("{", i)
    for k in range(j, len(css)):
        depth += {"{": 1, "}": -1}.get(css[k], 0)
        if depth == 0:
            return css[i:k + 1]
    raise ValueError(start)


def test_portada_impresa_entera():
    # D8: la portada (mapa fijo y panel con su propia barra) salía cortada en una hoja. Impresa va en el orden del
    # documento, sin el mapa ni los botones.
    printed = block(CSS, "@media print")
    assert ".app-page { height: auto; overflow: visible; display: block; }" in printed
    assert ".app .panel { position: static;" in printed and ".app .panel-scroll { overflow: visible; }" in printed
    hidden = re.search(r"\n  ([^{\n]*\.app \.map[^{]*)\{ display: none !important; \}", printed).group(1)
    for sel in (".hl-share", ".hl-mz", ".sheet-bar", ".app .map", ".topbar .call"):
        assert sel in hidden, sel


def test_colores_oscuros_solo_en_pantalla():
    # Al imprimir no sale el fondo: con el modo oscuro, el texto claro quedaba sobre el papel blanco.
    assert "@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"]) {\n    --bg:" not in CSS
    assert "@media screen and (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"]) {\n    --bg:" in CSS
    assert "@media screen {\n:root[data-theme=\"dark\"] {\n  --bg:" in CSS


def test_nivel_4_con_cuadriculado_en_los_mapas_y_las_leyendas():
    # D4: los niveles 3 y 4 se distinguían solo por el color (contraste de 1,6 a 1,9 entre rellenos).
    # D90: en el mapa de distritos de quebradas.html el nivel 4 ya no va cuadriculado: el distrito va en un tono suave y
    # cada zona lleva su marca (triángulo el nivel 4, círculos el 3 y el 2), que lo distingue sin el color.
    for rule, pattern in ((".lv-d.l4", "lv-h4"), (".mz-dd.l4", "mz-h4")):
        assert f"{rule} {{ fill: url(#{pattern}); }}" in CSS, rule
        assert f"#{pattern} .h4-bg {{ fill:" in CSS, pattern
    assert "qc-h4r" not in CSS and ".qc-m.l4 { fill: var(--s-rojo); }" in CSS
    assert ".qc-za.l4 { fill: url(#qc-h4d);" in CSS
    for sw in (".lv-sw.l4", ".qc-sw.l4", ".mz-sw.l4"):
        assert re.search(re.escape(sw) + r" \{[^}]*var\(--h4-sw\)", CSS), sw


def test_rotulos_del_mapa_de_la_region_a_11_px():
    # D6: los rótulos se veían a 6 px en el teléfono; ahora, a 11 px de la pantalla (--k: unidades por píxel).
    assert re.search(r"\.qc-rl \{ font: 600 calc\(11px \* var\(--k, 1\)\)/1 Inter", CSS)
    assert ".qc-cpl, .qc-capl { font: 500 11px/1 Inter" in CSS


def test_publicar_prueba_el_codigo_desde_la_ultima_publicacion_buena():
    # B4: se comparaba con la última corrida terminada, bien o con error: tras una falla de los tests, el commit de datos
    # siguiente publicaba el código sin probar.
    flow = yaml.safe_load((ROOT / ".github" / "workflows" / "fetch.yml").read_text(encoding="utf-8"))
    step = next(s for job in flow["jobs"].values() for s in job["steps"] if s.get("id") == "cambios")
    assert 'select(.status == "completed" and .conclusion == "success")' in step["run"]
    assert '"failure"' not in step["run"]
