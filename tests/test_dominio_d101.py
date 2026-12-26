"""D101: el dominio propio (https://observatoriopiura.org/) y las métricas de GoatCounter. El fragmento está en todas las
páginas (desde site/_inc/head.html), con su huella de integridad; la dirección pública es la del dominio en el equipo del
autor, en la vigilancia y en lo que arma el sitio (canonical y og:url en la raíz, sin la carpeta de github.io); el Worker
de reportes acepta el dominio propio; Acerca dice qué se mide y el README, qué pedido hace el sitio a otro servidor. Que la
ruta de Mi zona no lleve coordenadas se prueba en tests/js/metricas-d101.test.mjs."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from pipeline import build_site

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
FIXTURES = Path(__file__).parent / "fixtures"
NEW = "https://observatoriopiura.org/"
OLD_PATH = "github.io/observatorio-rio-piura"
SNIPPET = re.compile(
    r'<script data-goatcounter="https://observatoriopiura\.goatcounter\.com/count" async src="(?:https://observatoriopiura\.org/)?vendor/goatcounter-4/count\.v4\.js"></script>'
)


@pytest.fixture
def site(tmp_path, monkeypatch):
    monkeypatch.setattr(build_site, "LATEST_PATH", FIXTURES / "latest.json")
    monkeypatch.setattr(build_site, "PUBLIC_URL", NEW)
    # El boletín de data/ lo escribe el pipeline con la dirección de su corrida (la vieja, hasta la primera después del
    # cambio): aquí, uno con la nueva.
    bulletin = tmp_path / "boletin.txt"
    bulletin.write_text(f"Río Piura, prueba.\nVea el dato actual: {NEW}\n", encoding="utf-8")
    monkeypatch.setattr(build_site, "BULLETIN_TXT", bulletin)
    return build_site.build(tmp_path / "sitio")


# ---------- GoatCounter en todas las páginas ----------

def test_the_snippet_is_in_every_page_once(site):
    assert SNIPPET.search((SITE / "_inc" / "head.html").read_text(encoding="utf-8"))
    pages = sorted(SITE.glob("*.html"))
    assert len(pages) >= 15
    for page in pages:
        assert "<!--@include head.html-->" in page.read_text(encoding="utf-8"), page.name
        built = (site / page.name).read_text(encoding="utf-8")
        assert len(SNIPPET.findall(built)) == 1, page.name
        # Ningún script de otro servidor: count.js se sirve desde vendor/ (404.html usa direcciones absolutas del propio sitio).
        others = [u for u in re.findall(r'<script[^>]+src="((?:https?:)?//[^"]+)"', built) if not u.startswith(NEW)]
        assert others == [], page.name


def test_count_js_is_vendored_with_its_license():
    js = (SITE / "vendor" / "goatcounter-4" / "count.v4.js").read_bytes()
    import base64
    import hashlib
    # El mismo archivo que publica GoatCounter (huella de https://www.goatcounter.com/help/countjs-versions).
    assert "sha384-" + base64.b64encode(hashlib.sha384(js).digest()).decode() == "sha384-nRw6qfbWyJha9LhsOtSb2YJDyZdKvvCFh0fJYlkquSFjUxp9FVNugbfy8q1jdxI+"
    assert "ISC" in (SITE / "vendor" / "goatcounter-4" / "LICENSE").read_text(encoding="utf-8")
    assert "goatcounter-4/" in (SITE / "vendor" / "README.md").read_text(encoding="utf-8")


def test_the_service_worker_does_not_keep_the_metrics():
    # Solo guarda pedidos del propio sitio (url.origin === self.location.origin): ni count.js ni el conteo.
    sw = (SITE / "sw.js").read_text(encoding="utf-8")
    assert "url.origin !== self.location.origin" in sw and "goatcounter.com" not in sw
    # La carpeta sale del registro: «/» en el dominio propio, sin la de github.io escrita en el código.
    assert "const SCOPE = new URL(self.registration.scope).pathname;" in sw


# ---------- La dirección pública ----------

def test_the_public_address_is_the_domain():
    ps = (ROOT / "pipeline" / "actualizar_local.ps1").read_text(encoding="utf-8")
    assert f'$env:OBSERVATORIO_PUBLIC_URL = "{NEW}"' in ps
    sh = (ROOT / "pipeline" / "actualizar_local.sh").read_text(encoding="utf-8")
    assert f'OBSERVATORIO_PUBLIC_URL="${{OBSERVATORIO_PUBLIC_URL:-{NEW}}}"' in sh
    vig = (ROOT / ".github" / "workflows" / "vigilancia.yml").read_text(encoding="utf-8")
    assert f'base="${{PUBLIC_URL:-{NEW}}}"' in vig
    # Los flujos la leen de la variable del repositorio.
    for name in ("actualizar.yml", "fetch.yml", "vigilancia.yml"):
        assert "${{ vars.OBSERVATORIO_PUBLIC_URL }}" in (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8"), name
    # Nada que arme el sitio o los datos apunta todavía a la carpeta de github.io.
    for path in [*(ROOT / "pipeline").rglob("*.py"), *(ROOT / "pipeline").glob("*.ps1"), *(ROOT / "pipeline").glob("*.sh"),
                 *(ROOT / ".github" / "workflows").glob("*.yml"), *SITE.rglob("*.html"), *SITE.rglob("*.js"), ROOT / "README.md"]:
        if "vendor" not in path.parts:
            assert OLD_PATH not in path.read_text(encoding="utf-8", errors="ignore"), path


def test_canonical_and_preview_are_at_the_root(site):
    page = (site / "mi-zona.html").read_text(encoding="utf-8")
    assert f'<link rel="canonical" href="{NEW}mi-zona.html">' in page
    assert f'<meta property="og:url" content="{NEW}mi-zona.html">' in page
    index = (site / "index.html").read_text(encoding="utf-8")
    assert f'<meta property="og:url" content="{NEW}">' in index
    for built in site.rglob("*.html"):
        assert OLD_PATH not in built.read_text(encoding="utf-8"), built.name


def test_sitemap_and_robots_with_the_public_address(site):
    import xml.etree.ElementTree as ET
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    urls = [e.findtext(f"{ns}loc") for e in ET.parse(site / "sitemap.xml").getroot()]
    assert urls[0] == NEW and all(u.startswith(NEW) for u in urls)
    names = {u.removeprefix(NEW) or "index.html" for u in urls}
    # Las páginas con dirección propia; fuera las que redirigen, 404 y las que llevan «noindex».
    for name in ("mi-zona.html", "lluvia.html", "quebradas.html", "rio.html", "acerca.html", "estado.html"):
        assert name in names, name
    for name in ("404.html", "poechos.html", "bajo-piura.html"):
        assert name not in names, name
    for name in names:
        page = (site / name).read_text(encoding="utf-8")
        assert 'name="robots" content="noindex"' not in page, name
    assert len(names) == len(urls)
    assert (site / "robots.txt").read_text(encoding="utf-8") == f"User-agent: *\nAllow: /\n\nSitemap: {NEW}sitemap.xml\n"


def test_without_public_address_no_sitemap(tmp_path, monkeypatch):
    monkeypatch.setattr(build_site, "LATEST_PATH", FIXTURES / "latest.json")
    monkeypatch.setattr(build_site, "PUBLIC_URL", "")
    out = build_site.build(tmp_path / "sitio")
    assert not (out / "sitemap.xml").exists() and not (out / "robots.txt").exists()


def test_the_reports_worker_accepts_the_domain():
    vars_ = yaml.safe_load("\n".join(l for l in (ROOT / "worker" / "wrangler.toml").read_text(encoding="utf-8").splitlines()
                                     if l.startswith("ALLOWED_ORIGINS")).replace(" = ", ": "))
    origins = vars_["ALLOWED_ORIGINS"].split(",")
    # El dominio propio y, mientras dure el cambio, github.io: orígenes, sin «/» al final.
    assert origins == ["https://observatoriopiura.org", "https://luiseduardovalverderamos.github.io"]


# ---------- Textos ----------

def test_acerca_says_what_is_measured(site):
    text = re.sub(r"<[^>]+>", "", (site / "acerca.html").read_text(encoding="utf-8"))
    for words in ("páginas vistas", "de dónde llega la visita", "tipo de dispositivo", "idioma", "distrito o centro poblado consultado",
                  "No usa cookies", "No se guardan datos personales", "nunca sus coordenadas", "recibe su dirección IP", "no la guarda"):
        assert words in text, words


def test_the_readme_names_the_other_server():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert "ni pedidos a otros servidores" not in readme
    assert "GoatCounter" in readme and "observatoriopiura.goatcounter.com" in readme and "OpenStreetMap" in readme
    assert "https://observatoriopiura.org/" in readme
