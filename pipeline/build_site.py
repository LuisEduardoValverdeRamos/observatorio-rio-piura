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
import shutil

from pipeline.settings import BULLETIN_TXT, DATA_DIR, ROOT

PUBLIC_DATA = ["latest.json", "season.json", "boletin.txt", "boletin.png", "status.json", "schema.md", "avisos", "history"]
MARKER = "<!--SNAPSHOT-->"


def build(out: Path) -> Path:
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / "site", out)
    (out / "data").mkdir(exist_ok=True)
    for name in PUBLIC_DATA:
        src = DATA_DIR / name
        if src.is_dir():
            shutil.copytree(src, out / "data" / name)
        elif src.exists():
            shutil.copy2(src, out / "data" / name)

    index = out / "index.html"
    page = index.read_text(encoding="utf-8")
    if BULLETIN_TXT.exists() and MARKER in page:
        start = page.index(MARKER)
        end = page.index("</pre>", start)
        snapshot = html.escape(BULLETIN_TXT.read_text(encoding="utf-8").strip())
        page = page[:start] + snapshot + page[end:]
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
