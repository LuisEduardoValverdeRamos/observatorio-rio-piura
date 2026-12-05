"""Arma el sitio publicable en dist/: copia site/ y los archivos públicos de data/.

Inserta el boletín de texto en index.html para que la página muestre el último
dato aun sin JavaScript o si falla la carga del JSON.

Uso:  python pipeline/build_site.py [--out dist]
Vista local:  python -m http.server -d dist 8000
"""

from __future__ import annotations

import sys
from pathlib import Path

if __package__ in (None, ""):
    _root = Path(__file__).resolve().parent.parent
    sys.path = [p for p in sys.path if Path(p or ".").resolve() != _root / "pipeline"]
    sys.path.insert(0, str(_root))

import argparse
import html
import json
import re
import shutil
import urllib.parse

import yaml

from pipeline.bulletin.text import headlines
from pipeline.settings import BULLETIN_TXT, CONFIG_DIR, DATA_DIR, LATEST_PATH, PUBLIC_URL, ROOT

PUBLIC_DATA = ["latest.json", "season.json", "boletin.txt", "boletin.png", "status.json", "schema.md", "avisos", "history", "pechp"]
MARKER = "<!--SNAPSHOT-->"
OG_MARKER = "<!--OPENGRAPH-->"
INCLUDE = re.compile(r"<!--@include ([\w.-]+)-->")


def open_graph(bulletin: str, version: str) -> str:
    """Vista previa al compartir el enlace (WhatsApp, redes): imagen del boletín y estado de cada río."""
    lines = bulletin.splitlines()
    stamp = lines[1].replace(" (hora de Perú)", "") + ". " if len(lines) > 1 else ""
    description = html.escape(stamp + ". ".join(headlines(bulletin)) + ".", quote=True)
    base = html.escape(PUBLIC_URL.rstrip("/") + "/", quote=True)
    return "\n".join(
        [
            '<meta property="og:type" content="website">',
            '<meta property="og:title" content="Observatorio Río Piura">',
            f'<meta property="og:description" content="{description}">',
            f'<meta property="og:url" content="{base}">',
            f'<meta property="og:image" content="{base}data/boletin.png?v={version}">',
            '<meta property="og:image:width" content="1080">',
            '<meta property="og:image:height" content="1350">',
        ]
    )


def expand_includes(out: Path) -> None:
    """Cabecera, pie y mapa compartidos: cada <!--@include x--> se reemplaza por site/_inc/x.

    En el menú se marca la página actual con aria-current.
    """
    parts = {p.name: p.read_text(encoding="utf-8") for p in (ROOT / "site" / "_inc").iterdir()}
    for page in out.glob("*.html"):
        text = page.read_text(encoding="utf-8")
        missing = [name for name in INCLUDE.findall(text) if name not in parts]
        if missing:
            raise SystemExit(f"{page.name}: falta site/_inc/{missing[0]}")
        text = INCLUDE.sub(lambda m: parts[m.group(1)].rstrip("\n"), text)
        href = "./" if page.name == "index.html" else page.name
        text = text.replace(f'<li><a href="{href}">', f'<li><a href="{href}" aria-current="page">', 1)
        page.write_text(text, encoding="utf-8", newline="\n")


def safe_url(url: str) -> str:
    return html.escape(url, quote=True) if re.match(r"(?i)^(https:|tel:)", str(url or "")) else "#"


def write_what_to_do(out: Path) -> None:
    """«Qué hacer» no cambia cada hora: las recomendaciones y los teléfonos se escriben en el HTML
    desde actions.yml y contacts.yml, para que se vean sin JavaScript y sin datos."""
    esc = lambda t: html.escape(str(t), quote=True)
    contacts = yaml.safe_load((CONFIG_DIR / "contacts.yml").read_text(encoding="utf-8")) or []
    actions = yaml.safe_load((CONFIG_DIR / "actions.yml").read_text(encoding="utf-8")) or []
    phones = "".join(
        f'<li><a class="phone-row" href="tel:{esc(c["number"])}"><span class="phone num">{esc(c["number"])}</span><span>{esc(c["label"])}</span></a></li>'
        for c in contacts
    )
    quotes = "".join(
        f'<details class="action"><summary>{esc(a["title"])}</summary><blockquote>«{esc(a["quote"])}»</blockquote>'
        f'<p class="small"><a href="{safe_url(a["url"])}" rel="noopener">{esc(a["source"])}</a></p></details>'
        for a in actions
    )
    by_url = {c["url"]: c for c in contacts}
    sources = ", ".join(f'<a href="{safe_url(u)}" rel="noopener">{esc(c["source"].split(",")[0])}</a>' for u, c in by_url.items())
    page = out / "que-hacer.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--PHONES-->", phones).replace("<!--ACTIONS-->", quotes)
    text = text.replace("<!--PHONES_SOURCES-->", f"Números nacionales publicados en gob.pe: {sources}." if sources else "")
    page.write_text(text, encoding="utf-8", newline="\n")


def write_rain_zones(out: Path) -> None:
    """Las zonas de lluvia (rain_zones.yml) van dentro de lluvia.html: la página no pide otro archivo."""
    zones = yaml.safe_load((CONFIG_DIR / "rain_zones.yml").read_text(encoding="utf-8")) or {}
    data = json.dumps(zones, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = out / "lluvia.html"
    text = page.read_text(encoding="utf-8")
    text = text.replace("<!--RAIN_ZONES-->", f'<script type="application/json" id="rain-zones">{data}</script>')
    page.write_text(text, encoding="utf-8", newline="\n")


def build(out: Path) -> Path:
    out = out.resolve()
    protected = [ROOT, ROOT / "site", ROOT / "data", ROOT / "pipeline", ROOT.parent]
    if out in protected or ROOT.is_relative_to(out):
        raise SystemExit(f"Carpeta de salida no permitida: {out}")
    if out.exists():
        # Solo se borra una carpeta vacía o una salida anterior de este script (lleva .nojekyll).
        if any(out.iterdir()) and not (out / ".nojekyll").exists():
            raise SystemExit(f"{out} no parece una salida de build_site (no tiene .nojekyll): no se borra.")
        shutil.rmtree(out)
    shutil.copytree(ROOT / "site", out, ignore=shutil.ignore_patterns("_inc"))
    expand_includes(out)
    write_what_to_do(out)
    write_rain_zones(out)
    (out / "data").mkdir(exist_ok=True)
    for name in PUBLIC_DATA:
        src = DATA_DIR / name
        if src.is_dir():
            shutil.copytree(src, out / "data" / name)
        elif src.exists():
            shutil.copy2(src, out / "data" / name)

    impacts = yaml.safe_load((CONFIG_DIR / "impacts.yml").read_text(encoding="utf-8"))
    (out / "data" / "impactos.json").write_text(json.dumps(impacts, ensure_ascii=False), encoding="utf-8")

    index = out / "index.html"
    page = index.read_text(encoding="utf-8")
    if BULLETIN_TXT.exists():
        bulletin = BULLETIN_TXT.read_text(encoding="utf-8").strip()
        start = page.index(MARKER)
        end = page.index("</pre>", start)
        page = page[:start] + html.escape(bulletin) + page[end:]
        wa = html.escape("https://wa.me/?text=" + urllib.parse.quote(bulletin + "\n"), quote=True)
        page = page.replace('id="wa" href="data/boletin.txt"', f'id="wa" href="{wa}"', 1)
        if PUBLIC_URL:
            version = LATEST_PATH.stat().st_mtime_ns if LATEST_PATH.exists() else 0
            page = page.replace(OG_MARKER, open_graph(bulletin, str(version)))
        else:
            page = page.replace(OG_MARKER, "")
        index.write_text(page, encoding="utf-8", newline="\n")
    (out / ".nojekyll").touch()
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=str(ROOT / "dist"))
    args = parser.parse_args(argv)
    print(build(Path(args.out)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
