"""La letra del sitio (Inter recortada, site/vendor/README.md) trae los caracteres latinos que muestra el sitio.

Un carácter que falta en la letra sale con la del sistema: se nota poco, pero cambia el aspecto (así pasó con «›»
en las migas de pan al hacer el recorte). Se miran Latin-1, la puntuación general y el euro, los bloques que la
letra cubre enteros; flechas, signos matemáticos y emojis no están en la letra y salen con la del sistema.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
# Bloques que la letra debe cubrir; los invisibles (anchos cero, marcas de dirección, BOM) no cuentan.
CHECKED = [(0x00A0, 0x00FF), (0x2000, 0x206F), (0x20AC, 0x20AC)]
INVISIBLE = set(range(0x200B, 0x2010)) | set(range(0x2060, 0x2070)) | {0x00AD}


def font_face() -> tuple[Path, list[tuple[int, int]]]:
    css = (SITE / "css" / "style.css").read_text(encoding="utf-8")
    face = re.search(r"@font-face\s*\{(.*?)\n\}", css, re.S).group(1)
    src = re.search(r'url\("\.\./(vendor/[^"]+\.woff2)"\)', face).group(1)
    ranges = []
    for part in re.search(r"unicode-range:\s*([^;]+);", face).group(1).split(","):
        first, _, last = part.strip().removeprefix("U+").partition("-")
        ranges.append((int(first, 16), int(last or first, 16)))
    return SITE / src, ranges


def test_la_letra_existe():
    path, ranges = font_face()
    assert path.exists(), path
    assert path.stat().st_size < 40_000, "la letra recortada pesa unos 36 KB"
    assert ranges


def test_caracteres_latinos_del_sitio_en_la_letra():
    _, ranges = font_face()
    covered = lambda c: any(a <= c <= b for a, b in ranges)
    files = [p for p in SITE.rglob("*") if p.suffix in (".html", ".js", ".svg") and "vendor" not in p.parts]
    files += list((SITE / "_inc").iterdir()) + list((ROOT / "pipeline" / "config").glob("*.yml"))
    missing = {}
    for path in files:
        for ch in set(path.read_text(encoding="utf-8")):
            c = ord(ch)
            if c in INVISIBLE or covered(c) or not any(a <= c <= b for a, b in CHECKED):
                continue
            missing.setdefault(f"U+{c:04X} {ch}", path.relative_to(ROOT).as_posix())
    assert not missing, f"Caracteres que el sitio muestra y no están en la letra (agregarlos al recorte): {missing}"
