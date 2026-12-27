"""Imagen de vista previa al compartir el enlace (D106): 1200 × 630, para og:image. Las tarjetas de Facebook y WhatsApp
recortaban el boletín vertical (1080 × 1350), que se queda para descargar y para el botón de WhatsApp.

Izquierda, un panel blanco de 500 px: la marca, «Río Piura, en la ciudad», el caudal grande, la etiqueta de nivel y la
tendencia, la curva de 72 horas con las franjas amarilla y naranja y sus umbrales, una línea con el río Chira en Amotape y
«Datos de SENAMHI» con fecha y hora. Derecha, 700 px: el fondo de OpenStreetMap guardado en el repositorio
(pipeline/config/vista-previa-fondo.png, bajado una vez con analysis/mapa/vista_previa_fondo.py), atenuado al 20 % con
blanco, con las estaciones en su color; las dos principales, grandes. Cada hora cambian solo los puntos, los números y
la curva. Sin dato al día, la imagen lo dice: no muestra un número viejo como actual.
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta
from pathlib import Path

from PIL import Image, ImageDraw

from pipeline import fmt
from pipeline.bulletin.image import (
    BRAND,
    CHART,
    CURVE,
    INK,
    INK_2,
    LINE_2,
    MUTED,
    ON_BRAND,
    SCALE,
    STATUS,
    SURFACE,
    Canvas,
    _arrow,
    _font,
)
from pipeline.bulletin.text import is_live, shown_status, status_label
from pipeline.models import Latest, StationState
from pipeline.settings import CONFIG_DIR

PW, PH = 1200, 630
PANEL = 500
PAD = 44
CITY, CHIRA = "210503", "47E0B1DE"
FONDO_PNG = CONFIG_DIR / "vista-previa-fondo.png"
FONDO_JSON = CONFIG_DIR / "vista-previa-fondo.json"
WASH = 0.20  # el fondo del mapa, atenuado con blanco


class PreviewCanvas(Canvas):
    """El lienzo del boletín (mismas letras y colores), a 1200 × 630."""

    def __init__(self) -> None:
        self.img = Image.new("RGB", (PW * SCALE, PH * SCALE), SURFACE)
        self.draw = ImageDraw.Draw(self.img)

    def save_jpeg(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp.jpg")
        self.img.resize((PW, PH), Image.LANCZOS).save(tmp, "JPEG", quality=86, optimize=True, progressive=True)
        tmp.replace(path)


def _world_px(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 256 * 2 ** z
    s = math.sin(math.radians(lat))
    return (lon + 180) / 360 * n, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def map_xy(lon: float, lat: float, frame: dict) -> tuple[float, float]:
    """Punto del mapa en unidades de la imagen final (la esquina del mapa en x = PANEL)."""
    x, y = _world_px(lon, lat, frame["zoom"])
    return PANEL + (x - frame["x0"]) * (PW - PANEL) / frame["width"], (y - frame["y0"]) * PH / frame["height"]


def _blend(color, alpha: float, base=(255, 255, 255)):
    return tuple(round(b + (c - b) * alpha) for c, b in zip(color, base))


def _mark(c: Canvas, x: float, y: float, size: float) -> None:
    """La marca del sitio: un cuadro con tres ondas (como el ícono de la cabecera)."""
    c.rect((x, y, x + size, y + size), radius=size * 0.22, fill=BRAND)
    for k in range(3):
        yy = y + size * (0.32 + k * 0.18)
        pts = [(x + size * 0.2 + t, yy + size * 0.05 * math.sin((t / (size * 0.6)) * 2 * math.pi)) for t in [i * size * 0.6 / 18 for i in range(19)]]
        c.line(pts, ON_BRAND, size * 0.055)


def _chip(c: Canvas, x: float, y: float, label: str, status: str | None, size: int = 20) -> float:
    """Etiqueta de nivel rellena, como las del sitio; devuelve su ancho."""
    st = STATUS[status]
    tw = c.width(label, size, 800)
    h, pad = size + 16, 14
    fill = st["edge"] if status in ("amarillo", "naranja", "rojo") else st["bg"]
    ink = (43, 22, 0) if status in ("amarillo", "naranja") else (255, 255, 255) if status == "rojo" else st["ink"]
    c.rect((x, y, x + tw + 2 * pad, y + h), radius=6, fill=fill, outline=None if status else LINE_2, width=1.5)
    c.text(x + pad, y + (h - size * 1.2) / 2, label, size, 800, ink)
    return tw + 2 * pad


def _series(s: StationState) -> list[tuple[datetime, float]]:
    out = []
    for t, v in s.series_72h:
        if v is None:
            continue
        out.append((datetime.fromisoformat(t) if isinstance(t, str) else t, v))
    return out


def _curve(c: Canvas, box, s: StationState, live: bool) -> None:
    """La curva de 72 horas con las franjas de los umbrales amarillo y naranja (hasta donde llega la escala) y su
    rótulo dentro de la franja; los días abajo."""
    x0, y0, x1, y1 = box
    pts = _series(s)
    if len(pts) < 12:
        c.text(x0, y0 + 40, "Sin la serie de las últimas 72 horas.", 17, 400, MUTED)
        return
    t_end = pts[-1][0]
    t_start = t_end - timedelta(hours=72)
    pts = [(t, v) for t, v in pts if t >= t_start]
    th = s.thresholds
    vals = [v for _, v in pts]
    top = max(vals) * 1.1
    for v in (th.yellow, th.orange):
        if v is not None and v <= max(vals) * 1.7:
            top = max(top, v * 1.12)
    fx = lambda t: x0 + (x1 - x0) * (t - t_start).total_seconds() / (72 * 3600)
    fy = lambda v: y1 - (y1 - y0) * v / (top or 1)
    # Franjas: amarillo (de su umbral al naranja) y naranja (del naranja al rojo o al borde).
    bands = [("amarillo", th.yellow, th.orange), ("naranja", th.orange, th.red)]
    for status, lo, hi in bands:
        if lo is None or lo >= top:
            continue
        ya, yb = fy(min(hi if hi is not None else top, top)), fy(lo)
        c.rect((x0, ya, x1, yb), fill=_blend(STATUS[status]["edge"], 0.22))
    color = CHART if live else CURVE[None]
    line = [(fx(t), fy(v)) for t, v in pts]
    c.polygon([(line[0][0], y1), *line, (line[-1][0], y1)], CHART_FILL if live else (232, 236, 240))
    for status, lo, _ in bands:
        if lo is None or lo >= top:
            continue
        ly, edge = fy(lo), STATUS[status]["edge"]
        dark = {"amarillo": (138, 104, 0), "naranja": (166, 80, 12)}[status]
        x = x0
        while x < x1:
            c.line([(x, ly), (min(x + 7, x1), ly)], dark, 1.6, None)
            x += 12
        label = f"{status.capitalize()} desde {fmt.value(lo, s.unit)}"
        c.text(x0 + 8, ly - 22, label, 15, 600, dark)
    c.line([(x0, y1), (x1, y1)], LINE_2, 1.4, None)
    c.line(line, color, 3.2)
    c.circle(line[-1][0], line[-1][1], 6, fill=INK if live else CURVE[None], outline=SURFACE, width=2)
    # Días: a medianoche, con el rótulo centrado bajo la marca.
    day = (t_start + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    while day <= t_end:
        x = fx(day)
        c.line([(x, y1), (x, y1 + 5)], LINE_2, 1.4, None)
        label = f"{day.day} {fmt.MONTHS[day.month - 1]}"
        w = c.width(label, 15, 400)
        c.text(x - w / 2, y1 + 8, label, 15, 400, MUTED)
        day += timedelta(days=1)


CHART_FILL = (220, 232, 243)


def _station_dot(c: Canvas, x: float, y: float, s: StationState, now: datetime) -> None:
    status = shown_status(s, now)
    if status is None:
        # Sin dato al día: círculo blanco con borde punteado (como en el sitio).
        c.circle(x, y, 7.5, fill=SURFACE)
        for k in range(10):
            a0 = k * 36
            c.draw.arc(((x - 7.5) * SCALE, (y - 7.5) * SCALE, (x + 7.5) * SCALE, (y + 7.5) * SCALE), a0, a0 + 20, fill=(127, 140, 151), width=round(2.2 * SCALE))
        return
    fill = (121, 160, 196) if status == "normal" else STATUS[status]["edge"]
    c.circle(x, y, 8.5, fill=fill, outline=SURFACE, width=2.6)


def _main_dot(c: Canvas, x: float, y: float, s: StationState, now: datetime) -> None:
    """Las estaciones principales, grandes: halo, círculo en su color y el signo (admiración, visto bueno o punteado)."""
    status = shown_status(s, now)
    if status is None:
        c.circle(x, y, 20, fill=SURFACE)
        for k in range(12):
            a0 = k * 30
            c.draw.arc(((x - 20) * SCALE, (y - 20) * SCALE, (x + 20) * SCALE, (y + 20) * SCALE), a0, a0 + 17, fill=(127, 140, 151), width=round(3 * SCALE))
        return
    edge = (91, 136, 173) if status == "normal" else STATUS[status]["edge"]
    halo = Image.new("RGBA", c.img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(halo)
    r = 52
    d.ellipse(((x - r) * SCALE, (y - r) * SCALE, (x + r) * SCALE, (y + r) * SCALE), fill=edge + (70,))
    base = c.img.convert("RGBA")
    base.alpha_composite(halo)
    c.img = base.convert("RGB")
    c.draw = ImageDraw.Draw(c.img)
    c.circle(x, y, 21, fill=edge, outline=SURFACE, width=3.2)
    ink = (43, 22, 0) if status == "amarillo" else (255, 255, 255)
    if status == "normal":
        c.line([(x - 8, y + 1), (x - 2, y + 7), (x + 9, y - 6)], ink, 3.4)
    else:
        c.line([(x, y - 10), (x, y + 3)], ink, 4, None)
        c.circle(x, y + 9, 2.4, fill=ink)


def _left(c: Canvas, latest: Latest, st: dict[str, StationState], now: datetime) -> None:
    _mark(c, PAD, 34, 44)
    c.text(PAD + 58, 39, latest.project.get("name", "Observatorio Río Piura"), 28, 700, BRAND)
    city = st.get(CITY)
    c.text(PAD, 100, "Río Piura, en la ciudad", 23, 500, INK_2)
    live = bool(city) and is_live(city, now)
    status = shown_status(city, now) if city else None
    if live:
        w = c.text(PAD - 3, 122, fmt.num(city.value, 2 if city.unit == "m" else 0), 88, 800, INK)
        c.text(PAD + w + 10, 172, fmt.UNIT_LABEL.get(city.unit, city.unit), 30, 600, INK_2)
        cw = _chip(c, PAD, 240, status_label(city, now), status)
        trend = city.trend.label or ""
        if trend:
            aw = _arrow(c, PAD + cw + 16, 243, 26, trend, INK)
            c.text(PAD + cw + 16 + aw + 2, 243, trend, 24, 600, INK)
    else:
        # Sin dato al día: lo dice; el último dato, chico y con su hora, nunca como actual.
        c.text(PAD, 136, "Sin dato reciente", 46, 800, MUTED)
        _chip(c, PAD, 200, status_label(city, now) if city else "SIN DATO", status)
        if city and city.value is not None and city.time_local:
            c.text(PAD, 246, f"Último dato: {fmt.value(city.value, city.unit)}, {fmt.day_hour(city.time_local)}", 19, 400, INK_2)
    if city:
        _curve(c, (PAD, 300, PANEL - PAD, 438), city, live)
    # El Chira en Amotape: nombre, caudal y tendencia, y su etiqueta a la derecha.
    chira = st.get(CHIRA)
    y = 486
    c.line([(PAD, y - 12), (PANEL - PAD, y - 12)], (232, 236, 240), 1.4, None)
    c.text(PAD, y, "Río Chira, en Amotape", 21, 600, INK)
    if chira and is_live(chira, now):
        detail = f"{fmt.value(chira.value, chira.unit)}{', ' + chira.trend.label if chira.trend.label else ''}"
    elif chira and chira.value is not None and chira.time_local:
        detail = f"Sin dato reciente; el último, {fmt.value(chira.value, chira.unit)}, es del {fmt.day_hour(chira.time_local)}"
    else:
        detail = "Sin dato reciente"
    label = status_label(chira, now) if chira else ""
    tw = c.width(label, 17, 800) + 28 if chira else 0
    # Hasta dos renglones dentro del panel, sin pasar bajo la etiqueta (con dato al día, uno).
    for k, ln in enumerate(c.wrap(detail, 19, 400, PANEL - 2 * PAD - tw - 12)[:2]):
        c.text(PAD, y + 30 + k * 25, ln, 19, 400, INK_2)
    if chira:
        _chip(c, PANEL - PAD - tw, y + 2, label, shown_status(chira, now), 17)
    # La hora del dato de la ciudad; sin dato al día, la de la última consulta (no la de un dato viejo).
    when = f"{fmt.day_hour(city.time_local)}, hora de Perú" if live else f"consulta del {fmt.day_hour(latest.generated_at_local)}"
    c.text(PAD, 584, f"Datos de SENAMHI · {when}", 18, 400, MUTED)


def _right(c: Canvas, latest: Latest, now: datetime) -> None:
    frame = json.loads(FONDO_JSON.read_text(encoding="utf-8"))
    fondo = Image.open(FONDO_PNG).convert("RGB")
    fondo = Image.blend(fondo, Image.new("RGB", fondo.size, (255, 255, 255)), WASH)
    c.img.paste(fondo.resize(((PW - PANEL) * SCALE, PH * SCALE), Image.LANCZOS), (PANEL * SCALE, 0))
    c.draw = ImageDraw.Draw(c.img)
    c.line([(PANEL, 0), (PANEL, PH)], (214, 221, 227), 1.4, None)
    inside = lambda xy: PANEL + 6 <= xy[0] <= PW - 6 and 6 <= xy[1] <= PH - 6
    main = [s for s in latest.stations if s.code in (CITY, CHIRA)]
    for s in latest.stations:
        if s in main or s.lat is None or s.lon is None:
            continue
        xy = map_xy(s.lon, s.lat, frame)
        if inside(xy):
            _station_dot(c, *xy, s, now)
    for s in main:
        xy = map_xy(s.lon, s.lat, frame)
        if inside(xy):
            _main_dot(c, *xy, s, now)
    # Crédito del mapa (abajo a la izquierda) y la dirección del sitio (abajo a la derecha).
    credit = "Mapa: © colaboradores de OpenStreetMap"
    cw = c.width(credit, 14, 400)
    c.rect((PANEL + 10, PH - 34, PANEL + 10 + cw + 16, PH - 10), radius=5, fill=(255, 255, 255))
    c.text(PANEL + 18, PH - 31, credit, 14, 400, INK_2)
    url = (latest.project.get("public_url") or "https://observatoriopiura.org/").replace("https://", "").rstrip("/")
    uw = c.width(url, 24, 700)
    c.rect((PW - 24 - uw - 32, PH - 72, PW - 24, PH - 22), radius=10, fill=(255, 255, 255), outline=(214, 221, 227), width=1.4)
    c.text(PW - 24 - uw - 16, PH - 62, url, 24, 700, INK)


def render_preview(latest: Latest, path: Path) -> None:
    st = {s.code: s for s in latest.stations}
    now = latest.generated_at_utc
    c = PreviewCanvas()
    _right(c, latest, now)
    _left(c, latest, st, now)
    c.save_jpeg(path)
