"""Boletín en imagen PNG de una sola pantalla (1080 × 1350) para compartir por WhatsApp."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from pipeline import fmt
from pipeline.bulletin.text import (
    NEAR_PCT,
    PHONES,
    is_expired_alert,
    is_live,
    is_old_alert,
    old_label,
    poechos_line,
    piura_rain_sentence,
    short_label,
    shown_status,
    status_label,
)
from pipeline.models import Latest, StationState

W, H = 1080, 1350
MARGIN = 56
INK = (26, 26, 25)
MUTED = (100, 100, 95)
LINE = (220, 220, 213)
BG = (246, 246, 243)
STATUS_COLORS = {
    "normal": ((227, 235, 242), INK),
    "amarillo": ((250, 178, 25), INK),
    "naranja": ((236, 131, 90), INK),
    "rojo": ((194, 52, 52), (255, 255, 255)),
    None: ((236, 236, 231), INK),
}
FONT_CANDIDATES = {
    False: ["DejaVuSans.ttf", "segoeui.ttf", "arial.ttf"],
    True: ["DejaVuSans-Bold.ttf", "segoeuib.ttf", "arialbd.ttf"],
}


def _font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for name in FONT_CANDIDATES[bold]:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def _status_label(s: StationState | None, now: datetime) -> str:
    return "SIN DATO" if s is None else status_label(s, now)


def _since(s: StationState) -> str:
    return fmt.day_hour(s.time_local) if s.time_local else "hace más de 72 horas"


def band_lines(s: StationState | None, now: datetime) -> tuple[str, str]:
    """Línea grande y línea de detalle de la franja de un río. Regla del dato viejo (D49): un último dato en
    color conserva el color y la línea grande lo dice («ROJO · 1 770 m³/s · SIN DATO RECIENTE») hasta que
    vence su plazo; si era normal o sin umbral, o si venció, la franja va en gris."""
    if s is None or s.value is None:
        return "SIN DATO", "Sin dato en las últimas 72 horas"
    if s.quality == "ok":
        trend = s.trend.label or "sin dato de tendencia"
        # «casi en amarillo», como el título del río en el boletín de texto; el color sigue siendo el de SENAMHI.
        near = f" · casi en {fmt.THRESHOLD_LABEL[s.next_threshold]}" if is_live(s, now) and s.next_threshold and (s.pct_next or 0) >= NEAR_PCT else ""
        return f"{_status_label(s, now)} · {fmt.value(s.value, s.unit)}", f"Dato de las {fmt.hour(s.time_local)} · {trend}{near}"
    if is_old_alert(s, now):
        # D80: la hora del dato en lugar de «SIN DATO RECIENTE» (old_label: «DATO DE LAS 05:00»).
        return f"{_status_label(s, now)} · {fmt.value(s.value, s.unit)} · {old_label(s, now)}", f"Último dato: {_since(s)} · sin dato desde entonces"
    # D80: la etiqueta del sitio y del boletín (old_label): «ESTABA NORMAL · 07:00» o «DATO DE LAS 07:00».
    if is_expired_alert(s, now):
        return status_label(s, now), f"El último dato ({_since(s)}) estaba en {s.status}"
    return status_label(s, now), f"Último dato: {fmt.value(s.value, s.unit)}, {_since(s)}"


def _fitted(draw: ImageDraw.ImageDraw, text: str, size: int, width: float) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """La fuente negrita más grande, desde size, con la que el texto cabe en el ancho."""
    while size > 28 and draw.textlength(text, font=_font(size, True)) > width:
        size -= 2
    return _font(size, True)


def _band(draw: ImageDraw.ImageDraw, y: int, title: str, s: StationState | None, now: datetime) -> int:
    fill, ink = STATUS_COLORS[shown_status(s, now) if s else None]
    h = 172
    draw.rounded_rectangle((MARGIN, y, W - MARGIN, y + h), radius=22, fill=fill)
    draw.text((MARGIN + 30, y + 18), title, font=_font(34, True), fill=ink)
    main, detail = band_lines(s, now)
    draw.text((MARGIN + 30, y + 62), main, font=_fitted(draw, main, 54, W - 2 * MARGIN - 60), fill=ink)
    draw.text((MARGIN + 30, y + 126), detail, font=_font(30), fill=ink)
    return y + h + 20


def _wrapped(draw: ImageDraw.ImageDraw, y: int, text: str, size: int, bold: bool = False, fill=INK) -> int:
    """Escribe el texto en líneas que caben en el ancho útil y devuelve la y siguiente. Solo corta en los espacios
    comunes: el espacio duro de miles y entre número y unidad («2 000 m³/s») no se corta."""
    font = _font(size, bold)
    line = ""
    for word in text.split(" "):
        candidate = f"{line} {word}".strip()
        if line and draw.textlength(candidate, font=font) > W - 2 * MARGIN:
            draw.text((MARGIN, y), line, font=font, fill=fill)
            y += int(size * 1.35)
            line = word
        else:
            line = candidate
    if line:
        draw.text((MARGIN, y), line, font=font, fill=fill)
        y += int(size * 1.35)
    return y


def _row(draw: ImageDraw.ImageDraw, y: int, s: StationState, now: datetime) -> int:
    fill, ink = STATUS_COLORS[shown_status(s, now)]
    draw.line((MARGIN, y - 10, W - MARGIN, y - 10), fill=LINE, width=2)
    draw.text((MARGIN, y), s.name, font=_font(34, True), fill=INK)
    detail = (s.trend.label or "sin dato de tendencia") if s.quality == "ok" else f"sin dato desde {_since(s)}"
    draw.text((MARGIN, y + 44), f"{s.place} · {detail}", font=_font(26), fill=MUTED)
    # Un dato viejo normal, o en color pero vencido, no se muestra como caudal de ahora.
    value = fmt.value(s.value, s.unit) if s.quality == "ok" or is_old_alert(s, now) else "—"
    vw = draw.textlength(value, font=_font(34, True))
    draw.text((W - MARGIN - vw, y), value, font=_font(34, True), fill=INK)
    label = _status_label(s, now)
    lw = draw.textlength(label, font=_font(24, True))
    draw.rounded_rectangle((W - MARGIN - lw - 28, y + 44, W - MARGIN, y + 80), radius=18, fill=fill)
    draw.text((W - MARGIN - lw - 14, y + 48), label, font=_font(24, True), fill=ink)
    return y + 96


def render_png(latest: Latest, path: Path) -> None:
    """Una pantalla: primero el río Piura y el Bajo Piura, después el Chira, separados."""
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    st = {s.code: s for s in latest.stations}

    draw.text((MARGIN, 44), "OBSERVATORIO RÍO PIURA", font=_font(50, True), fill=INK)
    draw.text(
        (MARGIN, 106),
        f"{fmt.date_long(latest.generated_at_local)} · {fmt.hour(latest.generated_at_utc)} (hora de Perú)",
        font=_font(30),
        fill=MUTED,
    )
    y = 162
    # El aviso de lluvias como en el veredicto del boletín: su nivel en los distritos de Piura (D80; antes, el del país).
    rain = piura_rain_sentence(latest, latest.generated_at_utc, tail=False)
    if rain:
        y = _wrapped(draw, y, rain, 28, True) + 12

    now = latest.generated_at_utc
    y = _band(draw, y, "Río Piura en la ciudad (Puente Eguiguren)", st.get("210503"), now)
    draw.text((MARGIN, y - 8), "Bajo Piura: no tiene estación. La referencia es la ciudad.", font=_font(28, True), fill=INK)
    y += 46
    draw.text((MARGIN, y), "Aguas arriba de la ciudad", font=_font(28, True), fill=MUTED)
    y += 50
    for code in ("47E0415A", "47E0522C"):
        if code in st:
            y = _row(draw, y, st[code], now)

    y += 6
    y = _band(draw, y, "Río Chira en Amotape (Puente Simón Rodríguez)", st.get("47E0B1DE"), now)
    text = "El Chira pasa por Sullana y Amotape, no por el Bajo Piura."
    # La descarga de Poechos, como en el boletín de texto: solo si la lectura de las 07:00 tiene menos de 24 horas.
    poechos = poechos_line(latest, now)
    if poechos:
        text += f" {poechos}."
    y = _wrapped(draw, y - 8, text, 26) + 24

    phones = [c for c in latest.contacts if c.number in PHONES]
    if phones:
        # Cada teléfono con su nombre en una sola línea («106 SAMU» no se corta).
        entries = [f"{c.number} {short_label(c.label)}".replace(" ", fmt.NBSP) for c in phones]
        y = _wrapped(draw, y, "Emergencias: " + " · ".join(entries) + ".", 30, True)
        # D80: la imagen se reenvía sola: dice que el observatorio no es oficial, como el texto.
        _wrapped(draw, y + 4, "Este observatorio no es oficial: la alerta y la orden de evacuar las dan su municipalidad o el COER Piura.", 28, True)

    sources = "SENAMHI y PECHP" if latest.pechp else "SENAMHI"
    footer = [f"Fuente: {sources}. Datos provisionales.", "Tendencias: estimación del observatorio, no pronóstico oficial."]
    url = latest.project.get("public_url") or latest.project.get("repo_url", "")
    if url:
        footer.append(url.replace("https://", ""))
    fy = H - 36 - 36 * len(footer)
    for line in footer:
        draw.text((MARGIN, fy), line, font=_font(25), fill=MUTED)
        fy += 36

    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp.png")
    img.save(tmp, "PNG", optimize=True)
    tmp.replace(path)
