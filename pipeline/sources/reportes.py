"""Reportes ciudadanos revisados (D50, docs/reporte-ciudadano.md).

Si existen las variables de entorno OBSERVATORIO_REPORTES_URL (dirección del Worker, sin «/» al
final) y OBSERVATORIO_REPORTES_TOKEN (el PIPELINE_TOKEN del Worker), baja los reportes que Luis
publicó y sus fotos aprobadas. Con eso y lo ya guardado escribe, en data/reportes/:

- temporada-AAAA-AAAA.csv: archivo abierto de cada temporada (CC BY 4.0), solo con campos
  publicables: ni lo escrito tal cual, ni el código privado del reporte, ni coordenadas originales;
- recientes.json: los reportes vistos en las últimas 48 horas, para site/reportar.html, con la
  dirección de su foto en el Worker;
- fotos/: copia local de las fotos aprobadas, vueltas a guardar sin metadatos. No se versiona
  (.gitignore): las fotos no van al repositorio público y el público las ve desde el Worker.

A cada reporte se le agrega el caudal de su estación de referencia (pipeline/config/reportes.yml)
en la hora entera más cercana a la hora vista y el máximo de las 48 horas previas, del archivo
histórico. Es contexto: no se afirma que el río causara lo reportado.

Si faltan las variables o el Worker no responde, se anota en el registro y la corrida sigue
con lo guardado (principio 3). Este módulo no contiene ni escribe secretos.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import os
import re
import tomllib
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Literal

import requests
import yaml
from PIL import Image
from pydantic import BaseModel, ValidationError

from pipeline import files
from pipeline.settings import CONFIG_DIR, DATA_DIR, HISTORY_DIR, LIMA, ROOT, USER_AGENT
from pipeline.transform import derive, history

log = logging.getLogger(__name__)

ENV_URL = "OBSERVATORIO_REPORTES_URL"
ENV_TOKEN = "OBSERVATORIO_REPORTES_TOKEN"
CONFIG_PATH = CONFIG_DIR / "reportes.yml"
WRANGLER_TOML = ROOT / "worker" / "wrangler.toml"
REPORTES_DIR = DATA_DIR / "reportes"
CELL = 0.005
MAX_SIDE = 1280
MAX_SOURCE_SIDE = 4096  # el mismo tope que aplica el Worker (worker/src/imagen.js)
# Lo que tiene que estar en reportes.yml para abrir la pestaña al público.
REQUIRED_TO_OPEN = ("endpoint", "turnstile_site_key", "contacto_borrado", "fecha_borrado")

CSV_FIELDS = [
    "id", "hora_observada", "hora_publicada", "estado", "tipo", "profundidad", "tendencia", "distrito",
    "lugar_referencia", "nota", "lat_celda", "lon_celda", "estacion_ref", "estacion_nombre",
    "caudal_hora_m3s", "caudal_hora_dato", "caudal_max_48h_m3s", "foto", "fuente_oficial_url",
]

# (url, token) -> (código HTTP, cuerpo). Se reemplaza en los tests.
Getter = Callable[[str, str], tuple[int, bytes]]


class ReportsUnavailable(RuntimeError):
    """El Worker no respondió o respondió algo que no se entiende."""


class Published(BaseModel):
    """Un reporte publicado, tal como lo entrega GET /admin/api/publicados."""

    id: int
    estado: Literal["publicado", "confirmado"]
    tipo: str
    profundidad: str | None = None
    tendencia: str | None = None
    distrito: str
    lugar_publico: str
    nota_publica: str | None = None
    lat_celda: float | None = None
    lon_celda: float | None = None
    visto_en: datetime
    publicado_en: datetime | None = None
    fuente_oficial_url: str | None = None
    foto: bool = False


class Retired(BaseModel):
    """Un reporte que estuvo publicado y se retiró o se borró. La hora vista dice su temporada."""

    id: int
    visto_en: datetime


# Llave de cada reporte en el archivo: (temporada, número). Si un día se recreara la base D1, los
# números volverían a empezar, y sin la temporada un reporte nuevo pisaría a uno viejo.
Key = tuple[str, int]


# ---------- Configuración ----------

def load_config(path: Path | None = None) -> dict:
    """Lee reportes.yml. Usa CONFIG_PATH al momento de la llamada, para poder cambiarlo en los tests."""
    data = yaml.safe_load((path or CONFIG_PATH).read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}


def wrangler_deletion_date() -> str:
    """FECHA_BORRADO de worker/wrangler.toml (la del repositorio; la desplegada se ve en GET / del Worker)."""
    try:
        data = tomllib.loads(WRANGLER_TOML.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError):
        return ""
    return str((data.get("vars") or {}).get("FECHA_BORRADO") or "").strip()


def missing_to_open(cfg: Mapping, today: date | None = None) -> list[str]:
    """Lo que falta para abrir la pestaña al público (vacío: nada). Pasada la fecha de borrado, la
    temporada terminó y la pestaña se cierra sola en el siguiente armado."""
    missing = [key for key in REQUIRED_TO_OPEN if not str(cfg.get(key) or "").strip()]
    endpoint = str(cfg.get("endpoint") or "").strip()
    if endpoint and not re.fullmatch(r"https://[^/\s]+/reportes", endpoint):
        missing.append("endpoint (https://… del Worker, terminado en /reportes)")
    deletion = str(cfg.get("fecha_borrado") or "").strip()
    if deletion:
        try:
            day = datetime.strptime(deletion, "%Y-%m-%d").date()
        except ValueError:
            missing.append("fecha_borrado (formato AAAA-MM-DD)")
        else:
            if (today or datetime.now(LIMA).date()) >= day:
                missing.append("fecha_borrado (ya pasó: la recepción de esta temporada terminó)")
            if wrangler_deletion_date() != deletion:
                missing.append("FECHA_BORRADO en worker/wrangler.toml (debe ser igual a fecha_borrado)")
    if str(cfg.get("anpd") or "pendiente").strip().lower() == "pendiente":
        missing.append("anpd")
    return missing


def is_open(cfg: Mapping, today: date | None = None) -> bool:
    return cfg.get("abierto") is True and not missing_to_open(cfg, today)


def district_stations(cfg: Mapping) -> dict[str, tuple[str, str | None]]:
    """Distrito → (nombre, código de la estación de referencia). «otro» no tiene estación."""
    zones = {z["id"]: str(z["estacion"]) for z in cfg.get("zonas") or []}
    result = {d["id"]: (d["nombre"], zones.get(d.get("zona"))) for d in cfg.get("distritos") or []}
    result["otro"] = ("Otro distrito", None)
    return result


def station_names() -> dict[str, tuple[str, str]]:
    """Código → (nombre de la estación, río), desde stations.yml."""
    data = yaml.safe_load((CONFIG_DIR / "stations.yml").read_text(encoding="utf-8"))
    return {str(s["code"]): (s["name"], s["river"]) for s in data.get("stations") or []}


# ---------- Consulta al Worker ----------

def http_get(url: str, token: str) -> tuple[int, bytes]:
    try:
        resp = requests.get(
            url,
            headers={"Authorization": f"Bearer {token}", "User-Agent": USER_AGENT},
            timeout=(10, 30),
        )
    except requests.RequestException as exc:
        raise ReportsUnavailable(f"{type(exc).__name__}: {exc}") from None
    return resp.status_code, resp.content


def fetch_published(base: str, token: str, since: datetime, getter: Getter) -> tuple[list[Published], list[Key]]:
    """Lo publicado y las llaves (temporada, número) de lo retirado. Un elemento raro se omite; una
    respuesta sin las dos listas se trata como Worker caído."""
    query = since.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    status, body = getter(f"{base}/admin/api/publicados?desde={query}", token)
    if status != 200:
        raise ReportsUnavailable(f"el Worker respondió HTTP {status}")
    try:
        data = json.loads(body)
    except ValueError as exc:
        raise ReportsUnavailable(f"respuesta ilegible: {exc}") from None
    if not isinstance(data, dict) or not isinstance(data.get("publicados"), list) or not isinstance(data.get("retirados"), list):
        raise ReportsUnavailable("respuesta ilegible: faltan las listas «publicados» y «retirados»")
    published: list[Published] = []
    for item in data["publicados"]:
        try:
            published.append(Published.model_validate(item))
        except ValidationError as exc:
            log.warning("Reporte publicado con datos raros; se omite: %s", exc.errors()[:1])
    gone: list[Key] = []
    for item in data["retirados"]:
        try:
            retired = Retired.model_validate(item)
        except ValidationError as exc:
            log.warning("Reporte retirado con datos raros; se omite: %s", exc.errors()[:1])
            continue
        gone.append((season_of(retired.visto_en), retired.id))
    return published, gone


def clean_photo(data: bytes) -> tuple[bytes, int, int]:
    """Vuelve a guardar la foto como JPEG, sin EXIF, comentarios ni otros metadatos, con el lado mayor
    ≤ 1280 px. Antes de decodificarla mira su tamaño en la cabecera: una foto «bomba» (pocos KB que
    dicen medir 60 000 px) se rechaza sin ocupar memoria. Lanza ValueError u OSError si no sirve."""
    with Image.open(io.BytesIO(data)) as img:
        if img.format != "JPEG":
            raise ValueError(f"la foto no es JPEG ({img.format})")
        if max(img.size) > MAX_SOURCE_SIDE:
            raise ValueError(f"la foto dice medir {img.size[0]} × {img.size[1]} px")
        img.draft("RGB", (MAX_SIDE, MAX_SIDE))  # decodifica ya reducida, con menos memoria
        img.load()
        rgb = img.convert("RGB")
    rgb.thumbnail((MAX_SIDE, MAX_SIDE))
    rgb.info.clear()  # sin esto, Pillow vuelve a escribir el comentario y otros datos de la original
    out = io.BytesIO()
    rgb.save(out, "JPEG", quality=80, optimize=True)
    return out.getvalue(), rgb.width, rgb.height


# ---------- Archivo de la temporada ----------

def season_of(t: datetime) -> str:
    start = derive.hydro_year_start(t.astimezone(LIMA))
    return f"{start.year}-{start.year + 1}"


def read_archive(root: Path) -> dict[Key, dict[str, str]]:
    rows: dict[Key, dict[str, str]] = {}
    for path in sorted(root.glob("temporada-*.csv")):
        season = path.stem.removeprefix("temporada-")
        with path.open(encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                if str(row.get("id", "")).isdigit():
                    rows[(season, int(row["id"]))] = {k: row.get(k) or "" for k in CSV_FIELDS}
    return rows


def photo_name(key: Key) -> str:
    """Copia local de la foto: «2026-2027-12.jpg» (temporada y número)."""
    return f"{key[0]}-{key[1]}.jpg"


def write_archive(root: Path, rows: dict[Key, dict[str, str]]) -> None:
    """Un CSV por temporada; solo se reescribe el que cambió."""
    by_season: dict[str, list[dict[str, str]]] = {}
    for (season, _), row in rows.items():
        by_season.setdefault(season, []).append(row)
    for path in root.glob("temporada-*.csv"):
        by_season.setdefault(path.stem.removeprefix("temporada-"), [])
    for season, items in by_season.items():
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=CSV_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(sorted(items, key=lambda r: int(r["id"])))
        path = root / f"temporada-{season}.csv"
        if not path.exists() or path.read_text(encoding="utf-8") != buffer.getvalue():
            files.write_text(path, buffer.getvalue())


def to_cell(value: float | None) -> str:
    return "" if value is None else f"{round(value / CELL) * CELL:.3f}"


def iso_local(t: datetime | None) -> str:
    return t.astimezone(LIMA).isoformat() if t else ""


def flow_context(code: str, seen: datetime, root: Path) -> dict[str, str]:
    """Caudal en la hora entera más cercana a la hora vista y máximo de las 48 h previas."""
    seen = seen.astimezone(LIMA)
    hour = (seen + timedelta(minutes=30)).replace(minute=0, second=0, microsecond=0)
    at_hour = [v for t, v in history.load_series(code, hour, hour, root=root) if t == hour and v is not None]
    window = [v for _, v in history.load_series(code, seen - timedelta(hours=48), seen, root=root) if v is not None]
    return {
        "caudal_hora_m3s": f"{at_hour[0]:.1f}" if at_hour else "",
        "caudal_hora_dato": hour.isoformat() if at_hour else "",
        "caudal_max_48h_m3s": f"{max(window):.1f}" if window else "",
    }


def archive_row(item: Published, cfg: Mapping, stations: Mapping, previous: dict[str, str] | None) -> dict[str, str]:
    name, code = district_stations(cfg).get(item.distrito, (item.distrito, None))
    link = item.fuente_oficial_url or ""
    row = {
        "id": str(item.id),
        "hora_observada": iso_local(item.visto_en),
        "hora_publicada": iso_local(item.publicado_en),
        "estado": item.estado,
        "tipo": item.tipo,
        "profundidad": item.profundidad or "",
        "tendencia": item.tendencia or "",
        "distrito": name,
        "lugar_referencia": item.lugar_publico,
        "nota": item.nota_publica or "",
        "lat_celda": to_cell(item.lat_celda),
        "lon_celda": to_cell(item.lon_celda),
        "estacion_ref": code or "",
        "estacion_nombre": stations.get(code, ("", ""))[0] if code else "",
        "caudal_hora_m3s": "",
        "caudal_hora_dato": "",
        "caudal_max_48h_m3s": "",
        "foto": "sí" if item.foto else "",
        "fuente_oficial_url": link if item.estado == "confirmado" and re.match(r"^https://\S+$", link) else "",
    }
    if previous and previous["hora_observada"] == row["hora_observada"] and previous["estacion_ref"] == row["estacion_ref"]:
        for key in ("caudal_hora_m3s", "caudal_hora_dato", "caudal_max_48h_m3s"):
            row[key] = previous[key]
    return row


# ---------- Corrida ----------

def update(
    now: datetime,
    offline: bool = False,
    getter: Getter = http_get,
    env: Mapping[str, str] | None = None,
    root: Path | None = None,
    history_root: Path = HISTORY_DIR,
) -> str:
    """Actualiza data/reportes/. Devuelve una línea para el registro. No lanza si el Worker falla."""
    env = os.environ if env is None else env
    root = root or REPORTES_DIR
    base = str(env.get(ENV_URL) or "").strip().rstrip("/")
    token = str(env.get(ENV_TOKEN) or "").strip()
    rows = read_archive(root)
    if not rows and not (base and token):
        return "sin credenciales del Worker (OBSERVATORIO_REPORTES_URL y OBSERVATORIO_REPORTES_TOKEN): no se consultan"
    if not rows and offline:
        return "sin reportes guardados y sin consultar el Worker (--offline)"

    cfg = load_config()
    stations = station_names()
    photos = root / "fotos"
    note = "sin consultar el Worker"
    published: list[Published] | None = None
    if base and token and not offline:
        since = derive.hydro_year_start(now.astimezone(LIMA))
        try:
            published, gone = fetch_published(base, token, since.replace(year=since.year - 1), getter)
        except ReportsUnavailable as exc:
            note = f"el Worker no respondió ({exc}); se usa lo guardado"
            log.warning("Reportes ciudadanos: %s", note)
        else:
            for key in gone:
                rows.pop(key, None)
                (photos / photo_name(key)).unlink(missing_ok=True)
            for item in published:
                key = (season_of(item.visto_en), item.id)
                rows[key] = archive_row(item, cfg, stations, rows.get(key))
            note = f"{len(published)} publicados, {len(gone)} retirados"

    # Desde la fecha de borrado, las fotos ya no existen en el Worker: se borran también las copias
    # locales y la página deja de pedirlas. El texto publicado sigue en el archivo.
    expired = deletion_date_passed(cfg, now)
    if expired:
        for path in photos.glob("*.jpg"):
            path.unlink(missing_ok=True)
        note += "; fecha de borrado cumplida: sin fotos"
    elif published is not None:
        sync_photos(published, base, token, getter, photos)
    for row in rows.values():
        seen = datetime.fromisoformat(row["hora_observada"])
        if row["estacion_ref"] and not row["caudal_hora_m3s"] and now - seen < timedelta(days=7):
            row.update(flow_context(row["estacion_ref"], seen, history_root))

    write_archive(root, rows)
    write_recent(root, rows, cfg, stations, now, "" if expired else base)
    return note


def deletion_date_passed(cfg: Mapping, now: datetime) -> bool:
    try:
        day = datetime.strptime(str(cfg.get("fecha_borrado") or "").strip(), "%Y-%m-%d").date()
    except ValueError:
        return False
    return now.astimezone(LIMA).date() >= day


def sync_photos(published: list[Published], base: str, token: str, getter: Getter, photos: Path) -> None:
    """Copia local de las fotos aprobadas (no se versiona: data/reportes/fotos/ está en .gitignore).

    Sirve para comprobar que la foto es una imagen sana y para saber su tamaño. El público la ve
    desde el Worker (GET /fotos/N.jpg). Se borra la copia de la foto que dejó de estar aprobada.
    """
    for item in published:
        path = photos / photo_name((season_of(item.visto_en), item.id))
        if not item.foto:
            path.unlink(missing_ok=True)
            continue
        if not path.exists():
            try:
                status, body = getter(f"{base}/admin/api/publicados/{item.id}/foto", token)
                if status != 200:
                    raise ReportsUnavailable(f"HTTP {status}")
                data = clean_photo(body)[0]
            except Exception as exc:  # una foto mala no debe frenar las demás fotos ni el archivo (D50)
                log.warning("Foto del reporte %s: %s: %s; no se muestra", item.id, type(exc).__name__, exc)
                continue
            files.write_bytes(path, data)


def write_recent(root: Path, rows: dict[Key, dict[str, str]], cfg: Mapping, stations: Mapping, now: datetime, base: str) -> None:
    hours = int(cfg.get("ventana_horas") or 48)
    codes = {name: code for code, (name, _) in district_stations(cfg).items()}
    recent = []
    for key, row in sorted(rows.items(), key=lambda kv: kv[1]["hora_observada"], reverse=True):
        seen = datetime.fromisoformat(row["hora_observada"])
        if not -timedelta(minutes=15) <= now - seen <= timedelta(hours=hours):
            continue
        item = {
            "id": int(row["id"]),
            "estado": row["estado"],
            "tipo": row["tipo"],
            "profundidad": row["profundidad"] or None,
            "tendencia": row["tendencia"] or None,
            "distrito": codes.get(row["distrito"]),
            "distrito_nombre": row["distrito"] if row["distrito"] != "Otro distrito" else "",
            "lugar": row["lugar_referencia"],
            "nota": row["nota"] or None,
            "lat_celda": float(row["lat_celda"]) if row["lat_celda"] else None,
            "lon_celda": float(row["lon_celda"]) if row["lon_celda"] else None,
            "visto_utc": seen.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "estacion": row["estacion_ref"] or None,
            "estacion_nombre": row["estacion_nombre"] or None,
            "rio": stations.get(row["estacion_ref"], ("", ""))[1] or None,
            "caudal_hora": float(row["caudal_hora_m3s"]) if row["caudal_hora_m3s"] else None,
            "caudal_max_48h": float(row["caudal_max_48h_m3s"]) if row["caudal_max_48h_m3s"] else None,
            "fuente_oficial_url": row["fuente_oficial_url"] or None,
            "foto": None,
        }
        # La foto se ve desde el Worker; la copia local solo da el tamaño y confirma que es una imagen sana.
        photo = root / "fotos" / photo_name(key)
        if row["foto"] and base and photo.exists():
            try:
                with Image.open(photo) as img:
                    item["foto_ancho"], item["foto_alto"] = img.size
                item["foto"] = f"{base}/fotos/{row['id']}.jpg"
            except OSError as exc:
                log.warning("Copia local de la foto %s ilegible (%s); no se muestra", row["id"], exc)
        recent.append(item)
    payload = {"generado_utc": now.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "ventana_horas": hours, "reportes": recent}
    files.write_text(root / "recientes.json", json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
