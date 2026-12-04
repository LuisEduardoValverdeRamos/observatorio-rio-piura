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
        text = INCLUDE.sub(lambda m: parts[m.group(1)].rstrip("\n"), text)
        href = "./" if page.name == "index.html" else page.name
        text = text.replace(f'<li><a href="{href}">', f'<li><a href="{href}" aria-current="page">', 1)
        page.write_text(text, encoding="utf-8", newline="\n")


def build(out: Path) -> Path:
    out = out.resolve()
    protected = [ROOT, ROOT / "site", ROOT / "data", ROOT / "pipeline", ROOT.parent]
    if out in protected or ROOT.is_relative_to(out):
        raise SystemExit(f"Carpeta de salida no permitida: {out}")
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / "site", out, ignore=shutil.ignore_patterns("_inc"))
    expand_includes(out)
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
