"""Tarjeta vertical del río Piura (1080 × 1920) para los estados de WhatsApp (D69).

Es el mismo río de rio.html, de la lluvia en la sierra al mar: las tres estaciones, los tiempos de tránsito de
transit.yml (los mismos de la página y de la hora de llegada del sitio) y el tramo de 124 km sin estaciones del Bajo
Piura. No lleva el dato de la hora: para eso está boletin.png. Se escribe solo si el dibujo cambió, para no sumar una
imagen nueva al historial en cada corrida."""

from __future__ import annotations

import math
import re
from pathlib import Path

import yaml
from PIL import Image, ImageChops, ImageDraw, ImageFont

from pipeline.bulletin.image import _font as _system_font
from pipeline.settings import CONFIG_DIR, ROOT

W, H = 1080, 1920
# Se dibuja al doble y se reduce: las líneas y los círculos quedan suaves.
SCALE = 2
INTER = ROOT / "site" / "vendor" / "inter-5.1.0" / "inter-subset-wght-normal.woff2"
# Paleta del sitio (style.css, modo claro).
BG = (246, 248, 249)
INK = (18, 32, 43)
INK_2 = (58, 73, 85)
MUTED = (93, 107, 119)
RIVER = (47, 111, 166)
LAKE = (198, 217, 231)
PILL = (230, 238, 245)
PILL_INK = (29, 68, 102)
HATCH = (222, 229, 235)
SURFACE = (255, 255, 255)
# Distancia por el río de la ciudad al mar (eje de la ANA, docs/tiempos-transito.md), la misma de rio.html.
GAP_KM = 124
SPINE_X = 150
TEXT_X = 220
RIGHT = 1008

_fonts: dict[tuple[int, int], ImageFont.FreeTypeFont | ImageFont.ImageFont] = {}


def _font(size: int, weight: int = 400) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Inter, la letra del sitio, con su peso; sin ella (FreeType sin WOFF2), la del boletín."""
    key = (size, weight)
    if key not in _fonts:
        try:
            font = ImageFont.truetype(str(INTER), size * SCALE)
            font.set_variation_by_axes([weight])
        except (OSError, ValueError):
            font = _system_font(size * SCALE, weight >= 600)
        _fonts[key] = font
    return _fonts[key]


def _hours(v: float) -> str:
    return f"{v:g}".replace(".", ",")


def transit_ranges() -> dict[str, str]:
    """Los rangos de las píldoras, de transit.yml: el tramo que usa el sitio para la hora de llegada desde Ñácara (la
    subida), el pico de su base («de 14 a 37 horas») y el de Tambogrande."""
    transit = yaml.safe_load((CONFIG_DIR / "transit.yml").read_text(encoding="utf-8"))
    eta = {t["from_code"]: t for t in transit if t.get("use_for_eta") and t.get("to_code") == "210503"}
    nacara, tambo = eta["47E0415A"], eta["47E0522C"]
    peak = re.search(r"de (\d+) a (\d+) horas", nacara["basis"]).groups()
    return {
        "nacara_rise": f"{_hours(nacara['hours_min'])}–{_hours(nacara['hours_max'])} h",
        "nacara_peak": f"{peak[0]}–{peak[1]} h",
        "tambo_peak": f"{_hours(tambo['hours_min'])}–{_hours(tambo['hours_max'])} h",
    }


class _Card:
    """Lienzo al doble de tamaño con coordenadas de la tarjeta final."""

    def __init__(self) -> None:
        self.img = Image.new("RGB", (W * SCALE, H * SCALE), BG)
        self.draw = ImageDraw.Draw(self.img)

    def text(self, x: float, y: float, text: str, size: int, weight: int = 400, fill: tuple = INK) -> float:
        """Escribe y devuelve el borde derecho, en coordenadas de la tarjeta."""
        font = _font(size, weight)
        self.draw.text((x * SCALE, y * SCALE), text, font=font, fill=fill)
        return x + self.draw.textlength(text, font=font) / SCALE

    def wrapped(self, x: float, y: float, text: str, size: int, weight: int = 400, fill: tuple = INK, right: float = RIGHT) -> float:
        """Escribe en renglones hasta right y devuelve la altura del siguiente renglón."""
        font = _font(size, weight)
        line = ""
        for word in text.split(" "):
            test = f"{line} {word}".strip()
            if line and self.draw.textlength(test, font=font) / SCALE > right - x:
                self.text(x, y, line, size, weight, fill)
                y += size * 1.35
                line = word
            else:
                line = test
        if line:
            self.text(x, y, line, size, weight, fill)
            y += size * 1.35
        return y

    def line(self, points: list[tuple[float, float]], fill: tuple, width: float) -> None:
        self.draw.line([(x * SCALE, y * SCALE) for x, y in points], fill=fill, width=round(width * SCALE))

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, fill: tuple | None, outline: tuple | None = None, width: float = 0) -> None:
        box = [(cx - rx) * SCALE, (cy - ry) * SCALE, (cx + rx) * SCALE, (cy + ry) * SCALE]
        self.draw.ellipse(box, fill=fill, outline=outline, width=round(width * SCALE))

    def pill(self, x: float, y: float, label: str, value: str) -> float:
        """Píldora «el pico llega: 14–37 h»; devuelve su borde inferior."""
        size, pad, h = 28, 20, 52
        font, bold = _font(size), _font(size, 700)
        w = (self.draw.textlength(label, font=font) + self.draw.textlength(value, font=bold)) / SCALE + 2 * pad
        self.draw.rounded_rectangle([x * SCALE, y * SCALE, (x + w) * SCALE, (y + h) * SCALE], radius=h / 2 * SCALE, fill=PILL)
        end = self.text(x + pad, y + 9, label, size, 400, PILL_INK)
        self.text(end, y + 9, value, size, 700, PILL_INK)
        return y + h

    def station(self, y: float, name: str, sub: str) -> None:
        self.ellipse(SPINE_X, y, 19, 19, SURFACE, INK_2, 7)
        self.text(TEXT_X, y - 30, name, 44, 700)
        self.text(TEXT_X, y + 22, sub, 28, 400, MUTED)

    def hatch(self, top: float, bottom: float) -> None:
        """Trama rayada del tramo sin estaciones, desde la espina hasta el borde."""
        w, h = round((RIGHT + 40 - SPINE_X) * SCALE), round((bottom - top) * SCALE)
        layer = Image.new("RGB", (w, h), BG)
        d = ImageDraw.Draw(layer)
        for x in range(-h, w, 22 * SCALE):
            d.line([(x, h), (x + h, 0)], fill=HATCH, width=4 * SCALE)
        self.img.paste(layer, (round(SPINE_X * SCALE), round(top * SCALE)))


def draw_story(url: str = "") -> Image.Image:
    t = transit_ranges()
    c = _Card()
    c.text(72, 84, "Cómo funciona", 72, 700)
    c.text(72, 168, "el río Piura", 72, 700, RIVER)
    c.text(72, 268, "De la lluvia en la sierra al mar, en el orden del agua", 30, 400, MUTED)

    gap_top, gap_bottom, sea = 1176, 1572, 1740
    c.hatch(gap_top, gap_bottom)
    c.line([(SPINE_X, 372), (SPINE_X, gap_top)], RIVER, 12)
    for y in range(gap_top + 8, gap_bottom - 8, 40):
        c.line([(SPINE_X, y), (SPINE_X, min(y + 24, gap_bottom - 8))], RIVER, 12)
    c.line([(SPINE_X, gap_bottom), (SPINE_X, sea)], RIVER, 12)

    # Llueve en la sierra: nodo punteado, no es una estación.
    c.ellipse(SPINE_X, 372, 21, 21, BG)
    for k in range(12):
        a = 2 * math.pi * k / 12
        c.ellipse(SPINE_X + 18 * math.cos(a), 372 + 18 * math.sin(a), 3.6, 3.6, RIVER)
    c.text(TEXT_X, 342, "Llueve en la sierra", 44, 700)
    c.text(TEXT_X, 394, "La primera señal: ahí empieza la crecida", 28, 400, MUTED)

    c.station(536, "Puente Ñácara", "Chulucanas")
    c.text(TEXT_X, 626, "DE ÑÁCARA A LA CIUDAD", 22, 700, MUTED)
    y = c.pill(TEXT_X, 660, "la subida empieza: ", t["nacara_rise"])
    c.pill(TEXT_X, y + 12, "el pico llega: ", t["nacara_peak"])

    c.station(856, "Tambogrande", "Cuenca media")
    c.text(TEXT_X, 946, "DE TAMBOGRANDE A LA CIUDAD", 22, 700, MUTED)
    c.pill(TEXT_X, 980, "el pico llega: ", t["tambo_peak"])

    c.station(1100, "Ciudad de Piura", "Puente Eguiguren: la última estación")

    c.text(TEXT_X, 1208, f"{GAP_KM} km", 120, 800)
    c.text(TEXT_X, 1352, "sin estaciones", 52, 700)
    c.text(TEXT_X, 1430, "Bajo Piura: Catacaos · Cura Mori · El Tallán", 28, 400, INK_2)
    c.text(TEXT_X, 1468, "La Arena · La Unión", 28, 400, INK_2)
    c.wrapped(TEXT_X, 1518, "Para el Bajo Piura, la señal está aguas arriba.", 30, 700)

    c.ellipse(SPINE_X, 1616, 54, 20, LAKE, RIVER, 4)
    c.text(TEXT_X, 1594, "Laguna La Niña", 36, 700)
    c.ellipse(SPINE_X, 1684, 10, 10, RIVER, BG, 5)
    c.text(TEXT_X, 1662, "Estuario de Virrilá", 36, 700)
    wave = [(SPINE_X - 30 + i * 2.5, sea + 8 * math.sin(i * 2.5 / 30 * math.pi)) for i in range(0, 121)]
    c.line(wave, RIVER, 5)
    c.text(TEXT_X + 110, sea + 14, "Océano Pacífico", 26, 400, MUTED)

    c.text(72, 1800, "Tiempos: estimación del observatorio con crecidas de 2026, no un pronóstico.", 24, 400, MUTED)
    c.text(72, 1834, "Observatorio Río Piura · piloto ciudadano, no oficial", 24, 400, MUTED)
    if url:
        c.text(72, 1868, url.replace("https://", "").rstrip("/"), 24, 600, RIVER)
    return c.img.resize((W, H), Image.LANCZOS)


def render_story(path: Path, url: str = "") -> bool:
    """Escribe la tarjeta si cambió; devuelve si la escribió."""
    img = draw_story(url)
    if path.exists():
        try:
            with Image.open(path) as old:
                if old.size == img.size and ImageChops.difference(old.convert("RGB"), img).getbbox() is None:
                    return False
        except OSError:
            pass
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp.png")
    img.save(tmp, "PNG", optimize=True)
    tmp.replace(path)
    return True
