"""Copia sin conexión (site/sw.js): el armado le pone una versión que solo cambia cuando cambia el sitio."""

from __future__ import annotations

import re
import shutil

from pipeline.build_site import ROOT, build, site_version


def test_el_armado_pone_la_version_en_sw_js(tmp_path):
    out = build(tmp_path / "sitio")
    sw = (out / "sw.js").read_text(encoding="utf-8")
    assert "__VERSION__" not in sw
    version = re.search(r'const VERSION = "([0-9a-f]{12})";', sw).group(1)
    assert version == site_version(ROOT / "site")
    # Lo registra ui.js, que está en todas las páginas, con una ruta relativa (sirve en la raíz del dominio propio, D101, y serviría en una carpeta).
    assert 'navigator.serviceWorker.register("sw.js")' in (out / "js" / "ui.js").read_text(encoding="utf-8")


def test_la_version_cambia_con_el_sitio_y_no_con_los_datos(tmp_path):
    site = tmp_path / "site"
    shutil.copytree(ROOT / "site" / "js", site / "js")
    first = site_version(site)
    assert site_version(site) == first
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "latest.json").write_text("{}", encoding="utf-8")
    assert site_version(site) == first
    path = site / "js" / "ui.js"
    path.write_text(path.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    assert site_version(site) != first
    (site / "js" / "nuevo.js").write_text("", encoding="utf-8")
    assert len({first, site_version(site)}) == 2
