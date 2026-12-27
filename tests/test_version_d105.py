"""D105: la versión del sitio en la dirección de sus estilos y su código (para que un teléfono no siga con los archivos
viejos después de publicar), el mapa interactivo directo en el celular con 4G y la sección «Dos mediciones oficiales en
la ciudad» de rio.html, con las cifras comprobadas con data/pechp y data/history."""

from __future__ import annotations

import csv
import re
from pathlib import Path

import pytest

from pipeline import build_site

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    mp.setattr(build_site, "LATEST_PATH", FIXTURES / "latest.json")
    mp.setattr(build_site, "PUBLIC_URL", "https://observatoriopiura.org/")
    out = build_site.build(tmp_path_factory.mktemp("d105") / "sitio")
    yield out
    mp.undo()


def test_every_local_style_and_script_carries_the_site_version(site):
    v = build_site.site_version(ROOT / "site")
    assert re.fullmatch(r"[0-9a-f]{12}", v)
    for page in sorted(site.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        refs = re.findall(r'\b(?:href|src)="((?:\./|https://observatoriopiura\.org/)?(?:css|js)/[\w.-]+\.(?:css|js)(?:\?[^"]*)?)"', text)
        assert refs, page.name
        for ref in refs:
            assert ref.endswith(f"?v={v}"), (page.name, ref)
    # El mapa interactivo, que pide principal.js, también.
    assert f'"js/mapa-interactivo.js?v={v}"' in (site / "js" / "principal.js").read_text(encoding="utf-8")
    # El original de site/ no cambia.
    assert 'const ML_JS = "js/mapa-interactivo.js";' in (ROOT / "site" / "js" / "principal.js").read_text(encoding="utf-8")


def test_the_version_changes_with_the_site_not_with_the_data(tmp_path):
    site = tmp_path / "site"
    (site / "js").mkdir(parents=True)
    (site / "js" / "a.js").write_text("1", encoding="utf-8")
    first = build_site.site_version(site)
    (site / "js" / "a.js").write_text("2", encoding="utf-8")
    assert build_site.site_version(site) != first


def test_the_phone_loads_the_interactive_map_with_4g():
    js = (ROOT / "site" / "js" / "principal.js").read_text(encoding="utf-8")
    # Antes: (!NARROW.matches && connectionAllows()). Ahora, con 4G informada, en cualquier ancho.
    assert "map.auto = connectionAllows() || ((detailOn() || interactiveChosen()) && !saveData);" in js
    assert "!NARROW.matches && connectionAllows()" not in js
    assert 'c.effectiveType === "4g"' in js and "!c.saveData" in js


def test_two_official_measurements_section_and_its_figures(site):
    page = (site / "rio.html").read_text(encoding="utf-8")
    sec = re.search(r'<div class="rio-inset" id="dos-mediciones">(.*?)</div>', page, re.S).group(1)
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", sec)).replace(" ", " ")
    assert "Dos mediciones oficiales en la ciudad" in text
    assert "SENAMHI mide en el puente Eguiguren y el Proyecto Especial Chira-Piura (PECHP) mide en el puente Sánchez Cerro" in text
    assert "en los 15 días con ambos datos: entre 8 % y 114 % más" in text
    assert "En ese caso, considere el más alto." in text
    # Las cifras, comprobadas: PECHP (Sánchez Cerro, 07:00) contra SENAMHI (Puente Eguiguren, 07:00), 1 al 24 de diciembre.
    pechp = {}
    for f in sorted((ROOT / "data" / "pechp").glob("2026-12-*.csv")):
        for r in csv.DictReader(f.open(encoding="utf-8")):
            if "SÁNCHEZ CERRO" in r["ESTACION"].upper() and r["CAUDAL07H"]:
                d, m, y = r["FECHA"].split("/")
                pechp[f"{y}-{m}-{d}"] = float(r["CAUDAL07H"])
    senamhi = {r["time_local"][:10]: float(r["value"]) for r in csv.DictReader((ROOT / "data" / "history" / "2026-12" / "210503.csv").open(encoding="utf-8"))
               if r["time_local"][11:16] == "07:00" and r["value"]}
    days = sorted(d for d in set(pechp) & set(senamhi) if "2026-12-01" <= d <= "2026-12-24")
    diffs = [100 * (pechp[d] - senamhi[d]) / senamhi[d] for d in days]
    assert len(days) == 15 and all(x > 0 for x in diffs)
    assert (round(min(diffs)), round(max(diffs))) == (8, 114)
