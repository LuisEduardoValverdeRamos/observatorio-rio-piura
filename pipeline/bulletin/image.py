"""Boletín en imagen PNG de una sola pantalla (1080 × 1350) para compartir por WhatsApp.

Propuesta de rediseño (25-dic-2026) para pipeline/bulletin/image.py. Mismo contrato: render_png(latest, path),
band_lines(s, now), W, H y MARGIN. Cambia el dibujo: la tipografía del sitio (Inter), sus colores de estado, una tarjeta
por río con la franja del color, el caudal grande, la curva de las últimas 72 horas y los teléfonos en una fila.
Se dibuja al doble de tamaño (SCALE) y se reduce al guardar, para que los bordes y la curva salgan limpios.
"""

from __future__ import annotations

import math
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from pipeline import fmt
from pipeline.bulletin.text import (
    NEAR_PCT,
    PHONES,
    gone_text,
    is_expired_alert,
    is_live,
    is_old_alert,
    old_label,
    piura_rain,
    piura_rain_sentence,
    poechos_line,
    short_label,
    shown_status,
    status_label,
)
from pipeline.models import Latest, StationState

W, H = 1080, 1350
MARGIN = 48
SCALE = 2  # se dibuja a 2160 × 2700 y se reduce

# Colores del sitio (site/css/style.css, :root).
BG = (246, 248, 249)
SURFACE = (255, 255, 255)
LINE = (225, 230, 234)
LINE_2 = (205, 213, 220)
INK = (18, 32, 43)
INK_2 = (58, 73, 85)
MUTED = (93, 107, 119)
BRAND = (15, 46, 68)
ON_BRAND = (255, 255, 255)
ON_BRAND_2 = (184, 200, 212)
CHART = (47, 111, 166)
# edge: la franja y la curva; bg: el fondo de la etiqueta; ink: su texto; solid: etiqueta rellena (naranja y rojo).
STATUS = {
    "normal": {"edge": (91, 136, 173), "bg": (230, 238, 245), "ink": (29, 68, 102), "solid": False},
    "amarillo": {"edge": (246, 200, 26), "bg": (253, 243, 196), "ink": (90, 69, 0), "solid": False},
    "naranja": {"edge": (238, 132, 39), "bg": (238, 132, 39), "ink": (43, 22, 0), "solid": True},
    "rojo": {"edge": (192, 39, 28), "bg": (192, 39, 28), "ink": (255, 255, 255), "solid": True},
    None: {"edge": (127, 140, 151), "bg": (236, 239, 241), "ink": (58, 73, 85), "solid": False},
}
CARD_TINT = {"naranja": (254, 244, 235), "rojo": (253, 240, 238)}
# La curva: el azul de los gráficos del sitio en normal; en color, un tono que se lea sobre blanco.
CURVE = {"normal": CHART, "amarillo": (176, 134, 0), "naranja": (201, 98, 10), "rojo": (192, 39, 28), None: (127, 140, 151)}
RAIN_STATUS = {2: "amarillo", 3: "naranja", 4: "rojo"}

# La tipografía del sitio: una sola fuente variable; el peso se pide por eje.
FONT_PATH = Path(__file__).resolve().parents[2] / "site" / "vendor" / "inter-5.1.0" / "inter-subset-wght-normal.woff2"
FALLBACK = {False: ["DejaVuSans.ttf", "segoeui.ttf", "arial.ttf"], True: ["DejaVuSans-Bold.ttf", "segoeuib.ttf", "arialbd.ttf"]}
WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]


@lru_cache(maxsize=None)
def _font(size: int, weight: int = 400) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    px = size * SCALE
    try:
        font = ImageFont.truetype(str(FONT_PATH), px)
        font.set_variation_by_axes([weight])
        return font
    except (OSError, ValueError, AttributeError):
        for name in FALLBACK[weight >= 600]:
            try:
                return ImageFont.truetype(name, px)
            except OSError:
                continue
    return ImageFont.load_default(px)


class Canvas:
    """Dibujo en unidades de la imagen final (1080 × 1350); por dentro, al doble."""

    def __init__(self) -> None:
        self.img = Image.new("RGB", (W * SCALE, H * SCALE), BG)
        self.draw = ImageDraw.Draw(self.img)

    def width(self, text: str, size: int, weight: int = 400) -> float:
        return self.draw.textlength(text, font=_font(size, weight)) / SCALE

    def text(self, x: float, y: float, text: str, size: int, weight: int = 400, fill=INK, right: bool = False) -> float:
        """Escribe y devuelve el ancho. right: x es el borde derecho."""
        w = self.width(text, size, weight)
        self.draw.text(((x - w if right else x) * SCALE, y * SCALE), text, font=_font(size, weight), fill=fill)
        return w

    def rect(self, box, radius: float = 0, fill=None, outline=None, width: float = 1) -> None:
        x0, y0, x1, y1 = (v * SCALE for v in box)
        self.draw.rounded_rectangle((x0, y0, x1, y1), radius=radius * SCALE, fill=fill, outline=outline, width=round(width * SCALE))

    def line(self, pts, fill, width: float = 2, joint: str | None = "curve") -> None:
        self.draw.line([(x * SCALE, y * SCALE) for x, y in pts], fill=fill, width=round(width * SCALE), joint=joint)

    def circle(self, cx: float, cy: float, r: float, fill=None, outline=None, width: float = 2) -> None:
        self.draw.ellipse(((cx - r) * SCALE, (cy - r) * SCALE, (cx + r) * SCALE, (cy + r) * SCALE), fill=fill, outline=outline, width=round(width * SCALE))

    def polygon(self, pts, fill) -> None:
        self.draw.polygon([(x * SCALE, y * SCALE) for x, y in pts], fill=fill)

    def wrap(self, text: str, size: int, weight: int, width: float) -> list[str]:
        """Líneas que caben en el ancho. Solo corta en los espacios comunes: «2 000 m³/s» no se parte."""
        lines, line = [], ""
        for word in text.split(" "):
            candidate = f"{line} {word}".strip()
            if line and self.width(candidate, size, weight) > width:
                lines.append(line)
                line = word
            else:
                line = candidate
        return lines + ([line] if line else [])

    def paragraph(self, x: float, y: float, text: str, size: int, weight: int = 400, fill=INK, width: float = W - 2 * MARGIN, leading: float = 1.32) -> float:
        for ln in self.wrap(text, size, weight, width):
            self.text(x, y, ln, size, weight, fill)
            y += size * leading
        return y

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp.png")
        self.img.resize((W, H), Image.LANCZOS).save(tmp, "PNG", optimize=True)
        tmp.replace(path)


def _status_label(s: StationState | None, now: datetime) -> str:
    return "SIN DATO" if s is None else status_label(s, now)


def _since(s: StationState) -> str:
    return fmt.day_hour(s.time_local) if s.time_local else "hace más de 72 horas"


def band_lines(s: StationState | None, now: datetime) -> tuple[str, str]:
    """Línea grande y línea de detalle de un río. Regla del dato viejo (D49): un último dato en color conserva el
    color y la línea grande lo dice («ROJO · 1 770 m³/s · DATO DE LAS 05:00») hasta que vence su plazo; si era normal
    o sin umbral, o si venció, va en gris. (Sin cambios respecto de la versión anterior.)"""
    if s is None or s.value is None:
        return "SIN DATO", "Sin dato en las últimas 72 horas"
    if s.quality == "ok":
        trend = s.trend.label or "sin dato de tendencia"
        near = f" · casi en {fmt.THRESHOLD_LABEL[s.next_threshold]}" if is_live(s, now) and s.next_threshold and (s.pct_next or 0) >= NEAR_PCT else ""
        return f"{_status_label(s, now)} · {fmt.value(s.value, s.unit)}", f"Dato de las {fmt.hour(s.time_local)} · {trend}{near}"
    if is_old_alert(s, now):
        return f"{_status_label(s, now)} · {fmt.value(s.value, s.unit)} · {old_label(s, now)}", f"Último dato: {_since(s)} · sin dato desde entonces"
    if is_expired_alert(s, now):
        return status_label(s, now), f"El último dato ({_since(s)}) estaba en {s.status}"
    return status_label(s, now), f"Último dato: {fmt.value(s.value, s.unit)}, {_since(s)}"


def threshold_note(s: StationState) -> str:
    """«El amarillo empieza en 900 m³/s» o «Sobre el umbral rojo, 1 300 m³/s». "" sin umbrales."""
    th = s.thresholds
    if s.next_threshold:
        limit = getattr(th, s.next_threshold)
        return f"El {fmt.THRESHOLD_LABEL[s.next_threshold]} empieza en {fmt.value(limit, s.unit)}" if limit is not None else ""
    return f"Sobre el umbral rojo, {fmt.value(th.red, s.unit)}" if th.red is not None and s.status == "rojo" else ""


# ---------- Piezas ----------

def _icon(c: Canvas, cx: float, cy: float, r: float, status: str | None, color) -> None:
    """El estado nunca va solo en color: visto bueno (normal), admiración (color) o círculo punteado (sin dato)."""
    if status is None:
        for k in range(8):
            a0, a1 = k * 45 + 8, k * 45 + 30
            c.draw.arc(((cx - r) * SCALE, (cy - r) * SCALE, (cx + r) * SCALE, (cy + r) * SCALE), a0, a1, fill=color, width=round(2.4 * SCALE))
        return
    c.circle(cx, cy, r, outline=color, width=2.4)
    if status == "normal":
        c.line([(cx - r * 0.42, cy + r * 0.02), (cx - r * 0.1, cy + r * 0.34), (cx + r * 0.44, cy - r * 0.3)], color, 2.6)
    else:
        c.line([(cx, cy - r * 0.5), (cx, cy + r * 0.12)], color, 2.8, None)
        c.circle(cx, cy + r * 0.46, 1.9, fill=color)


def _chip(c: Canvas, right: float, y: float, label: str, status: str | None, size: int = 26) -> None:
    st = STATUS[status]
    tw = c.width(label, size, 800)
    h, pad, ir = size + 22, 16, size * 0.42
    x0 = right - (tw + pad * 2 + ir * 2 + 10)
    c.rect((x0, y, right, y + h), radius=h / 2, fill=st["bg"], outline=None if st["solid"] else st["edge"], width=1.5)
    _icon(c, x0 + pad + ir, y + h / 2, ir, status, st["ink"])
    c.text(x0 + pad + ir * 2 + 10, y + (h - size * 1.2) / 2 - 1, label, size, 800, st["ink"])


def _arrow(c: Canvas, x: float, y: float, size: float, label: str, color) -> float:
    """Flecha de la tendencia; devuelve el ancho que ocupó (0 si la etiqueta no es de las conocidas)."""
    word = (label or "").split(" ")[-1]
    kind = "up" if word in ("subiendo", "sube") else "down" if word in ("bajando", "baja") else "flat" if word == "estable" else None
    if kind is None:
        return 0
    cy = y + size * 0.62
    dy = {"up": -size * 0.26, "down": size * 0.26, "flat": 0}[kind]
    x1, y1 = x + size * 0.86, cy + dy
    x0, y0 = x + size * 0.1, cy - dy
    c.line([(x0, y0), (x1, y1)], color, 3.2, None)
    ang = math.atan2(y1 - y0, x1 - x0)
    for da in (2.5, -2.5):
        c.line([(x1, y1), (x1 + size * 0.34 * math.cos(ang + da), y1 + size * 0.34 * math.sin(ang + da))], color, 3.2, None)
    return size * 1.15


def _spark(c: Canvas, box, s: StationState, color) -> None:
    """La curva de las últimas 72 horas, con el umbral siguiente si cae dentro de la escala."""
    x0, y0, x1, y1 = box
    pts = [(i, v) for i, (_, v) in enumerate(s.series_72h) if v is not None]
    if len(pts) < 12:
        return
    n = len(s.series_72h) - 1
    vals = [v for _, v in pts]
    # Umbrales que se dibujan: el que ya pasó (el de su color) y el siguiente, si caen dentro de la escala.
    names = [k for k, label in fmt.THRESHOLD_LABEL.items() if label == s.status] + ([s.next_threshold] if s.next_threshold else [])
    limits = [(k, getattr(s.thresholds, k)) for k in names if getattr(s.thresholds, k) is not None]
    top = max(vals) * 1.12
    limits = [(k, v) for k, v in limits if v <= max(vals) * 1.6]
    if limits:
        top = max(top, max(v for _, v in limits) * 1.06)
    low = min(0.0, min(vals))
    fx = lambda i: x0 + (x1 - x0) * i / n
    fy = lambda v: y1 - (y1 - y0) * (v - low) / (top - low or 1)
    line = [(fx(i), fy(v)) for i, v in pts]
    tint = tuple(round(ch + (255 - ch) * 0.86) for ch in color)
    c.polygon([(line[0][0], y1), *line, (line[-1][0], y1)], tint)
    c.line([(x0, y1), (x1, y1)], LINE_2, 1.5, None)
    for k, v in limits:
        ly, lc = fy(v), STATUS[fmt.THRESHOLD_LABEL[k]]["edge"]
        x = x0
        while x < x1:
            c.line([(x, ly), (min(x + 9, x1), ly)], lc, 2, None)
            x += 16
    c.line(line, color, 3.4)
    c.circle(line[-1][0], line[-1][1], 6.5, fill=color, outline=SURFACE, width=2.2)


def _river_card(c: Canvas, y: float, title: str, s: StationState | None, now: datetime, rows: list[StationState] = (), notes: list[str] = ()) -> float:
    status = shown_status(s, now) if s else None
    st = STATUS[status]
    left, right = MARGIN, W - MARGIN
    pad, stripe = 26, 14
    x = left + stripe + pad
    inner_right = right - pad
    main, detail = band_lines(s, now)
    live = s is not None and s.quality == "ok" and s.value is not None

    # Alto: se calcula antes de dibujar el fondo.
    h = 24 + 44 + 34
    h += 98 if live else 78
    h += 44
    if rows:
        h += 22 + 30 + 52 * len(rows)
    note_lines = [ln for note in notes for ln in c.wrap(note, 26, 400, inner_right - x)]
    h += (10 + 34 * len(note_lines)) if note_lines else 0
    h += 20

    c.rect((left, y, right, y + h), radius=22, fill=CARD_TINT.get(status, SURFACE), outline=LINE_2 if status not in CARD_TINT else st["edge"], width=1.5)
    c.rect((left, y, left + stripe + 22, y + h), radius=22, fill=st["edge"])
    c.rect((left + stripe, y + 1.5, left + stripe + 24, y + h - 1.5), fill=CARD_TINT.get(status, SURFACE))

    cy = y + 24
    c.text(x, cy, title, 34, 700, INK)
    _chip(c, inner_right, cy - 2, _status_label(s, now) if live or s is None else status_label(s, now).split(" · ")[0], status)
    cy += 44
    place = s.name if s else ""
    when = f"dato de las {fmt.hour(s.time_local)}" if live else ""
    c.text(x, cy, " · ".join(p for p in (place, when) if p), 26, 400, MUTED)
    cy += 34

    if live:
        number, unit = fmt.value(s.value, s.unit).rsplit(fmt.NBSP, 1)
        nw = c.text(x - 4, cy - 12, number, 96, 800, INK)
        c.text(x + nw + 10, cy + 40, unit, 38, 600, MUTED)
        _spark(c, (inner_right - 330, cy + 2, inner_right - 8, cy + 80), s, CURVE[status])
        cy += 98
        trend = s.trend.label or "sin dato de tendencia"
        aw = _arrow(c, x, cy, 30, trend, INK)
        tw = c.text(x + aw, cy, trend[0].upper() + trend[1:], 30, 700, INK)
        # «casi en naranja (1 300 m³/s)» o, lejos del umbral, «El amarillo empieza en 900 m³/s».
        near = detail.split(" · ")[2] if detail.count(" · ") >= 2 else ""
        limit = getattr(s.thresholds, s.next_threshold) if s.next_threshold else None
        tail = f"{near} ({fmt.value(limit, s.unit)})" if near and limit is not None else near or threshold_note(s)
        room = inner_right - 330 - 14 - (x + aw + tw)
        label_fits = True
        if tail:
            size = 27
            while size > 23 and c.width(f" · {tail}", size, 400) > room:
                size -= 1
            label_fits = c.width(f" · {tail}", size, 400) <= room
            c.text(x + aw + tw, cy + 3 + (27 - size) * 0.5, f" · {tail}", size, 400, INK_2)
        if label_fits:
            c.text(inner_right - 8, cy + 6, "últimas 72 horas", 22, 400, MUTED, right=True)
    else:
        # Dato viejo o sin dato: la línea grande de band_lines, tan grande como quepa.
        size = 60
        while size > 30 and c.width(main, size, 800) > inner_right - x:
            size -= 2
        c.text(x, cy + 4, main, size, 800, INK)
        cy += 78
        c.text(x, cy, detail, 28, 400, INK_2)
    cy += 44

    if rows:
        cy += 10
        c.line([(x, cy), (inner_right, cy)], LINE if status not in CARD_TINT else LINE_2, 1.5, None)
        cy += 12
        c.text(x, cy, "Aguas arriba de la ciudad", 24, 600, MUTED)
        cy += 30
        for r in rows:
            rs = shown_status(r, now)
            ok = r.quality == "ok"
            c.circle(x + 9, cy + 26, 8, fill=STATUS[rs]["edge"] if ok else None, outline=STATUS[rs]["edge"], width=2.4)
            nw = c.text(x + 30, cy + 8, r.name, 29, 700, INK)
            # D92: la estación que SENAMHI retiró lo dice con el texto del sitio (gone_text), no «sin dato desde…».
            what = (r.trend.label or "sin dato de tendencia") if ok else (gone_text(r, now) or f"sin dato desde {_since(r)}")
            label = f"{r.place} · {what}" if r.place != r.name else what
            value = fmt.value(r.value, r.unit) if ok or is_old_alert(r, now) else "—"
            # Achica la letra (hasta 21) si la línea no cabe antes del valor.
            room = inner_right - (x + 30 + nw + 12) - c.width(value, 29, 700) - 16
            size = 25
            while size > 21 and c.width(label, size, 400) > room:
                size -= 1
            c.text(x + 30 + nw + 12, cy + 11 + (25 - size) * 0.5, label, size, 400, MUTED)
            c.text(inner_right, cy + 8, value, 29, 700, INK if ok else MUTED, right=True)
            cy += 52
    if note_lines:
        cy += 10
        for ln in note_lines:
            c.text(x, cy, ln, 26, 400, INK_2)
            cy += 34
    return y + h


RAIN_PREFIX = "Aviso de lluvias de SENAMHI para hoy"


def _rain_card(c: Canvas, y: float, latest: Latest, now: datetime) -> float:
    """El aviso de lluvias de hoy con la oración del veredicto (piura_rain_sentence): su comienzo va de título."""
    sentence = piura_rain_sentence(latest, now, tail=False)
    if not sentence:
        return y
    title, body = "Lluvias", sentence
    if sentence.startswith(RAIN_PREFIX):
        title, body = "Aviso de lluvias de SENAMHI", "Hoy" + sentence[len(RAIN_PREFIX):]
    body = body.replace("nivel ", f"nivel{fmt.NBSP}")
    r = piura_rain(latest, now) or {}
    level = r["counts"][0][0] if r.get("counts") else None
    status = RAIN_STATUS.get(level)
    st = STATUS[status]
    left, right, pad, stripe = MARGIN, W - MARGIN, 26, 14
    x, inner_right = left + stripe + pad, right - pad
    lines = c.wrap(body, 27, 400, inner_right - x)
    h = 20 + 46 + 36 * len(lines) + 14
    c.rect((left, y, right, y + h), radius=22, fill=SURFACE, outline=LINE_2, width=1.5)
    c.rect((left, y, left + stripe + 22, y + h), radius=22, fill=st["edge"])
    c.rect((left + stripe, y + 1.5, left + stripe + 24, y + h - 1.5), fill=SURFACE)
    c.text(x, y + 20, title, 34, 700, INK)
    if level:
        _chip(c, inner_right, y + 18, f"NIVEL {level}", status)
    cy = y + 20 + 46
    for ln in lines:
        c.text(x, cy, ln, 27, 400, INK_2)
        cy += 36
    return y + h


def _phones(c: Canvas, y: float, latest: Latest) -> float:
    phones = [p for p in latest.contacts if p.number in PHONES]
    if not phones:
        return y
    gap, h = 12, 76
    cw = (W - 2 * MARGIN - gap * (len(phones) - 1)) / len(phones)
    labels = [short_label(p.label) for p in phones]
    size = 24
    while size > 17 and any(c.width(lb, size, 600) > cw - c.width(p.number, 38, 800) - 16 - 10 - 12 for lb, p in zip(labels, phones)):
        size -= 1
    for i, (p, label) in enumerate(zip(phones, labels)):
        x = MARGIN + i * (cw + gap)
        c.rect((x, y, x + cw, y + h), radius=16, fill=BRAND)
        nw = c.text(x + 16, y + 15, p.number, 38, 800, ON_BRAND)
        c.text(x + 16 + nw + 10, y + 15 + (38 - size) * 0.72, label, size, 600, ON_BRAND_2)
    return y + h


def _header(c: Canvas, latest: Latest) -> float:
    h = 112
    c.rect((0, 0, W, h), fill=BRAND)
    # La marca del sitio: tres ondas.
    bx, by, bs = MARGIN, 25, 62
    c.rect((bx, by, bx + bs, by + bs), radius=14, fill=(38, 72, 96))
    for k in range(3):
        yy = by + 20 + k * 11
        pts = [(bx + 13 + t, yy + 3.2 * math.sin((t / 36) * 2 * math.pi)) for t in range(0, 37, 2)]
        c.line(pts, ON_BRAND, 3)
    c.text(bx + bs + 18, 23, latest.project.get("name", "Observatorio Río Piura"), 36, 700, ON_BRAND)
    c.text(bx + bs + 18, 69, "Piloto ciudadano · no oficial", 24, 400, ON_BRAND_2)
    t = latest.generated_at_local
    c.text(W - MARGIN, 9, fmt.hour(latest.generated_at_utc), 60, 800, ON_BRAND, right=True)
    c.text(W - MARGIN, 77, f"{WEEKDAYS[t.weekday()]} {fmt.date_long(t)} · hora de Perú", 23, 400, ON_BRAND_2, right=True)
    return h


def _draw(c: Canvas, latest: Latest, gap: float, notes: bool) -> float:
    """Dibuja todo menos el pie y devuelve dónde termina."""
    st = {s.code: s for s in latest.stations}
    now = latest.generated_at_utc
    y = _header(c, latest) + gap + 4
    upstream = [st[code] for code in ("47E0415A", "47E0522C") if code in st]
    y = _river_card(c, y, "Río Piura en la ciudad", st.get("210503"), now, upstream,
                    ["El Bajo Piura no tiene estación: su referencia es la ciudad."] if notes else []) + gap
    chira = ["El Chira pasa por Sullana y Amotape, no por el Bajo Piura."] if notes else []
    poechos = poechos_line(latest, now)
    if poechos:
        chira.append(f"{poechos}.")
    y = _river_card(c, y, "Río Chira en Amotape", st.get("47E0B1DE"), now, notes=chira) + gap
    y = _rain_card(c, y, latest, now) + gap
    return _phones(c, y, latest)


def render_png(latest: Latest, path: Path) -> None:
    """Una pantalla: el río Piura y el Bajo Piura, el Chira, el aviso de lluvias, los teléfonos y el pie."""
    sources = "SENAMHI y PECHP" if latest.pechp else "SENAMHI"
    url = (latest.project.get("public_url") or latest.project.get("repo_url", "")).replace("https://", "").rstrip("/")
    probe = Canvas()
    foot = probe.wrap("No es una fuente oficial: la alerta y la orden de evacuar las dan su municipalidad o el COER Piura.", 24, 600, W - 2 * MARGIN)
    small = [f"Datos de {sources}, provisionales. Tendencias: estimación del observatorio."] + ([url] if url else [])
    foot_top = H - 24 - 30 * len(foot) - 28 * len(small)

    # El contenido debe terminar 14 px antes del pie: primero con aire, después más apretado y, si no, sin las notas.
    options = [(18, True), (14, True), (10, True), (10, False)]
    gap, notes = next((o for o in options if _draw(Canvas(), latest, *o) <= foot_top - 14), options[-1])
    c = Canvas()
    _draw(c, latest, gap, notes)

    fy = foot_top
    for ln in foot:
        c.text(MARGIN, fy, ln, 24, 600, INK_2)
        fy += 30
    for ln in small:
        c.text(MARGIN, fy, ln, 22, 400, MUTED)
        fy += 28
    c.save(path)
