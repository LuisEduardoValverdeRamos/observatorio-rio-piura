"""Pestaña «Reportar» (D50): configuración y archivo de reportes revisados."""

from __future__ import annotations

import csv
import io
import json
import re
import zlib
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from PIL import Image

from pipeline.models import Reading
from pipeline.settings import LIMA, ROOT
from pipeline.sources import reportes
from pipeline.transform import history

NOW = datetime(2026, 12, 5, 19, 0, tzinfo=UTC)  # 14:00 en Piura
ENV = {reportes.ENV_URL: "https://reportes.example.workers.dev/", reportes.ENV_TOKEN: "p" * 43}
WORKER_LISTS = (ROOT / "worker" / "src" / "listas.js").read_text(encoding="utf-8")


def js_object(name: str) -> dict[str, str]:
    block = re.search(rf"export const {name} = \{{(.*?)\n\}};", WORKER_LISTS, re.S).group(1)
    return dict(re.findall(r'^\s*"?([\w-]+)"?: "([^"]*)",', block, re.M))


def test_lists_match_the_worker():
    cfg = reportes.load_config()
    assert js_object("TIPOS") == {i["id"]: i["texto"] for i in cfg["tipos"]}
    assert js_object("TENDENCIAS") == {i["id"]: i["texto"] for i in cfg["tendencias"]}
    depths = {i["id"]: i["texto"] + (f" ({i['cm']})" if i["cm"] else "") for i in cfg["profundidades"]}
    assert js_object("PROFUNDIDADES") == depths
    assert js_object("DISTRITOS") == {**{d["id"]: d["nombre"] for d in cfg["distritos"]}, "otro": "Otro distrito"}


def test_limits_match_the_worker():
    source = (ROOT / "worker" / "src" / "validar.js").read_text(encoding="utf-8")
    worker = {name: int(value) for name, value in re.findall(r"export const (MAX_\w+) = (\d+);", source)}
    limits = reportes.load_config()["limites"]
    assert (limits["lugar"], limits["detalle"], limits["dias_atras"]) == (worker["MAX_LUGAR"], worker["MAX_DETALLE"], worker["MAX_DAYS_BACK"])


def test_districts_point_to_real_reference_stations():
    cfg = reportes.load_config()
    names = reportes.station_names()
    zones = {z["id"]: z["estacion"] for z in cfg["zonas"]}
    assert names[zones["ciudad"]][0] == names[zones["bajo_piura"]][0] == "Puente Eguiguren"
    assert names[zones["bajo_chira"]][0] == "Puente Simón Rodríguez"
    ids = [d["id"] for d in cfg["distritos"]]
    assert len(ids) == len(set(ids)) and "otro" not in ids
    assert all(d["zona"] in zones for d in cfg["distritos"])
    stations = reportes.district_stations(cfg)
    assert stations["catacaos"] == ("Catacaos", "210503")
    assert stations["amotape"] == ("Amotape", "47E0B1DE")
    assert stations["otro"] == ("Otro distrito", None)


def test_the_tab_only_opens_with_everything_in_place():
    cfg = reportes.load_config()
    # Si alguien pone abierto: true sin completar lo demás, este test lo avisa antes de publicar.
    assert not cfg["abierto"] or not reportes.missing_to_open(cfg)


def test_open_requires_the_same_deletion_date_in_wrangler_toml():
    cfg = reportes.load_config()
    if cfg["abierto"]:
        assert reportes.wrangler_deletion_date() == str(cfg["fecha_borrado"]), "FECHA_BORRADO de wrangler.toml"


def _wrangler(tmp_path, monkeypatch, deletion: str) -> None:
    path = tmp_path / "wrangler.toml"
    path.write_text(f'name = "x"\n[vars]\nFECHA_BORRADO = "{deletion}"\n', encoding="utf-8")
    monkeypatch.setattr(reportes, "WRANGLER_TOML", path)


def test_what_is_missing_to_open(tmp_path, monkeypatch):
    _wrangler(tmp_path, monkeypatch, "2027-05-31")
    today = date(2026, 12, 5)
    ready = {"abierto": True, "endpoint": "https://w.example/reportes", "turnstile_site_key": "0x4AAA", "contacto_borrado": "datos@example.pe", "fecha_borrado": "2027-05-31", "anpd": "no aplica"}
    assert reportes.is_open(ready, today)
    missing = lambda **change: reportes.missing_to_open({**ready, **change}, today)
    assert missing(anpd="pendiente") == ["anpd"]
    for wrong in ("http://w.example/reportes", "https://w.example", "https://w.example/reportes/", "https://w.example/admin"):
        assert missing(endpoint=wrong) == ["endpoint (https://… del Worker, terminado en /reportes)"], wrong
    assert missing(fecha_borrado="31-05-2027") == ["fecha_borrado (formato AAAA-MM-DD)"]
    assert missing(fecha_borrado="2027-06-30") == ["FECHA_BORRADO en worker/wrangler.toml (debe ser igual a fecha_borrado)"]
    assert not reportes.is_open({**ready, "abierto": False}, today)
    assert not reportes.is_open({**ready, "contacto_borrado": ""}, today)


def test_the_tab_closes_by_itself_on_the_deletion_date(tmp_path, monkeypatch):
    _wrangler(tmp_path, monkeypatch, "2027-05-31")
    ready = {"abierto": True, "endpoint": "https://w.example/reportes", "turnstile_site_key": "0x4AAA", "contacto_borrado": "datos@example.pe", "fecha_borrado": "2027-05-31", "anpd": "no aplica"}
    assert reportes.is_open(ready, date(2027, 5, 30))
    assert reportes.missing_to_open(ready, date(2027, 5, 31)) == ["fecha_borrado (ya pasó: la recepción de esta temporada terminó)"]


# ---------- Archivo de reportes ----------

def _flow(root: Path, values: dict[datetime, float]) -> None:
    history.upsert(
        [
            Reading(
                source="SENAMHI", station_code="210503", station_name="Puente Eguiguren", river="Piura", basin="Piura",
                lat=-5.18792, lon=-80.625, variable="flow", unit="m3/s", time_local=t, time_utc=t.astimezone(UTC),
                value=v, fetched_at_utc=NOW, quality="ok",
            )
            for t, v in values.items()
        ],
        root,
    )


def _photo_with_exif() -> bytes:
    img = Image.new("RGB", (3000, 2000), (120, 150, 170))
    exif = Image.Exif()
    exif[0x010F] = "Samsung"
    exif[0x010E] = "GPS -5.27183 -80.68021 Juan Perez"
    out = io.BytesIO()
    img.save(out, "JPEG", exif=exif.tobytes())
    return out.getvalue()


def _published(**extra) -> dict:
    item = {
        "id": 12, "estado": "publicado", "tipo": "rio", "profundidad": "rodilla", "tendencia": "sube", "distrito": "catacaos",
        "lugar_publico": "Pedregal Grande, junto al puente del dren", "nota_publica": "El agua entró a la pista.",
        "lat_celda": -5.27, "lon_celda": -80.68, "visto_en": "2026-12-05T17:20:00Z", "publicado_en": "2026-12-05T18:00:00Z",
        "fuente_oficial_url": None, "foto": True, "actualizado_en": "2026-12-05T18:00:00Z",
    }
    return {**item, **extra}


class FakeWorker:
    """photo: la misma foto para todos, o un diccionario {id: foto}."""

    def __init__(self, published: list[dict], retired: list[int] | None = None, photo: bytes | dict | None = None) -> None:
        self.published, self.retired, self.photo = published, retired or [], photo
        self.calls: list[str] = []

    def __call__(self, url: str, token: str) -> tuple[int, bytes]:
        self.calls.append(url)
        assert token == "p" * 43
        if "/foto" in url:
            photo = self.photo.get(int(url.split("/")[-2])) if isinstance(self.photo, dict) else self.photo
            return (200, photo) if photo else (404, b"{}")
        body = {"ok": True, "publicados": self.published, "retirados": self.retired}
        return 200, json.dumps(body).encode()


def _archive(root: Path) -> list[dict[str, str]]:
    with (root / "temporada-2026-2027.csv").open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def test_without_credentials_nothing_is_written(tmp_path):
    note = reportes.update(NOW, getter=FakeWorker([]), env={}, root=tmp_path / "reportes")
    assert "sin credenciales" in note
    assert not (tmp_path / "reportes").exists()


def test_published_reports_become_archive_recent_list_and_clean_photos(tmp_path):
    hist, root = tmp_path / "history", tmp_path / "reportes"
    base = datetime(2026, 12, 5, 0, tzinfo=LIMA)
    # 900 m³/s el 3 de diciembre a las 18:00, dentro de las 48 h previas; 990 a las 13:00, después de la hora vista.
    _flow(hist, {base + timedelta(hours=h): 300 + 10 * h for h in range(0, 13)} | {base - timedelta(hours=6): 900.0, base + timedelta(hours=13): 990.0})
    worker = FakeWorker(
        [
            _published(),
            _published(id=13, estado="confirmado", distrito="otro", foto=False, lat_celda=None, lon_celda=None,
                       fuente_oficial_url="https://portal.indeci.gob.pe/r.pdf", visto_en="2026-12-02T15:00:00Z"),
            _published(id=14, tipo="sin_agua", profundidad=None, tendencia=None, foto=False, fuente_oficial_url="javascript:x",
                       lat_celda=-5.27183, lon_celda=-80.68021),
        ],
        photo=_photo_with_exif(),
    )
    note = reportes.update(NOW, getter=worker, env=ENV, root=root, history_root=hist)
    assert note == "3 publicados, 0 retirados"
    assert worker.calls[0].startswith("https://reportes.example.workers.dev/admin/api/publicados?desde=2025-09-01T05:00:00Z")

    rows = {r["id"]: r for r in _archive(root)}
    assert list(rows["12"]) == reportes.CSV_FIELDS
    first = rows["12"]
    assert first["distrito"] == "Catacaos" and first["lugar_referencia"] == "Pedregal Grande, junto al puente del dren"
    assert first["hora_observada"] == "2026-12-05T12:20:00-05:00"
    assert (first["lat_celda"], first["lon_celda"]) == ("-5.270", "-80.680")
    # 12:20 → hora entera más cercana: 12:00 (420 m³/s). Máximo de las 48 h previas: 900 m³/s.
    assert (first["caudal_hora_m3s"], first["caudal_hora_dato"]) == ("420.0", "2026-12-05T12:00:00-05:00")
    assert first["caudal_max_48h_m3s"] == "900.0"
    assert first["foto"] == "sí", "el archivo dice si hubo foto; la foto no va al repositorio"
    assert rows["13"]["distrito"] == "Otro distrito" and rows["13"]["estacion_ref"] == ""
    assert rows["13"]["fuente_oficial_url"] == "https://portal.indeci.gob.pe/r.pdf"
    assert rows["14"]["fuente_oficial_url"] == "" and rows["14"]["lat_celda"] == "-5.270", "se vuelve a redondear"
    text = (root / "temporada-2026-2027.csv").read_text(encoding="utf-8")
    assert "codigo" not in text and "R-" not in text

    photo = root / "fotos" / "2026-2027-12.jpg"
    with Image.open(photo) as img:
        assert max(img.size) == 1280 and not img.getexif()
    assert b"Juan" not in photo.read_bytes() and b"Samsung" not in photo.read_bytes()

    recent = json.loads((root / "recientes.json").read_text(encoding="utf-8"))
    assert [r["id"] for r in recent["reportes"]] == [12, 14], "el del 2 de diciembre ya salió de las 48 h"
    item = recent["reportes"][0]
    assert item["foto"] == "https://reportes.example.workers.dev/fotos/12.jpg", "la foto se ve desde el Worker"
    assert (item["foto_ancho"], item["foto_alto"]) == (1280, 853)
    assert item["estacion_nombre"] == "Puente Eguiguren" and item["rio"] == "Piura" and item["caudal_hora"] == 420.0
    assert item["visto_utc"] == "2026-12-05T17:20:00Z" and item["distrito"] == "catacaos"


def test_retired_reports_leave_the_archive_and_their_photo(tmp_path):
    root = tmp_path / "reportes"
    reportes.update(NOW, getter=FakeWorker([_published(), _published(id=13, foto=False)], photo=_photo_with_exif()), env=ENV, root=root, history_root=tmp_path)
    assert (root / "fotos" / "2026-2027-12.jpg").exists()
    reportes.update(NOW, getter=FakeWorker([_published(id=13, foto=False)], retired=[{"id": 12, "visto_en": "2026-12-05T17:20:00Z"}]), env=ENV, root=root, history_root=tmp_path)
    assert [r["id"] for r in _archive(root)] == ["13"]
    assert not (root / "fotos" / "2026-2027-12.jpg").exists()


def test_rejected_photo_after_publication_is_deleted(tmp_path):
    root = tmp_path / "reportes"
    reportes.update(NOW, getter=FakeWorker([_published()], photo=_photo_with_exif()), env=ENV, root=root, history_root=tmp_path)
    reportes.update(NOW, getter=FakeWorker([_published(foto=False)]), env=ENV, root=root, history_root=tmp_path)
    assert not (root / "fotos" / "2026-2027-12.jpg").exists()
    assert _archive(root)[0]["foto"] == ""


@pytest.mark.parametrize("failure", ["caido", "500", "basura"])
def test_worker_down_keeps_what_was_saved(tmp_path, failure, caplog):
    root = tmp_path / "reportes"
    reportes.update(NOW, getter=FakeWorker([_published(foto=False)]), env=ENV, root=root, history_root=tmp_path)
    before = (root / "temporada-2026-2027.csv").read_text(encoding="utf-8")

    def broken(url, token):
        if failure == "caido":
            raise reportes.ReportsUnavailable("ConnectionError: sin red")
        return (500, b"") if failure == "500" else (200, b"<html>")

    later = NOW + timedelta(hours=47)  # 49 h 40 min después de la hora vista
    note = reportes.update(later, getter=broken, env=ENV, root=root, history_root=tmp_path)
    assert "no respondió" in note
    assert (root / "temporada-2026-2027.csv").read_text(encoding="utf-8") == before
    recent = json.loads((root / "recientes.json").read_text(encoding="utf-8"))
    assert recent["generado_utc"] == "2026-12-07T18:00:00Z" and recent["reportes"] == [], "la ventana de 48 h avanza igual"


def test_offline_does_not_ask_the_worker(tmp_path):
    root = tmp_path / "reportes"

    def forbidden(url, token):
        raise AssertionError("no debía consultar")

    assert "--offline" in reportes.update(NOW, offline=True, getter=forbidden, env=ENV, root=root)
    reportes.update(NOW, getter=FakeWorker([_published(foto=False)]), env=ENV, root=root, history_root=tmp_path)
    assert reportes.update(NOW, offline=True, getter=forbidden, env=ENV, root=root, history_root=tmp_path) == "sin consultar el Worker"


PHONE = (ROOT / "worker" / "test" / "fixtures" / "telefono.jpg").read_bytes()


def _with_size(jpeg: bytes, width: int, height: int) -> bytes:
    """La misma foto con otra medida escrita en su cabecera (SOF0): así se arma una foto «bomba».
    Se recorren los segmentos: la miniatura que va dentro del EXIF también tiene un SOF0."""
    data = bytearray(jpeg)
    i = 2
    while data[i + 1] != 0xC0:
        i += 2 + int.from_bytes(data[i + 2:i + 4], "big")
    data[i + 5:i + 9] = height.to_bytes(2, "big") + width.to_bytes(2, "big")
    return bytes(data)


def _png_bomb() -> bytes:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return len(body).to_bytes(4, "big") + kind + body + zlib.crc32(kind + body).to_bytes(4, "big")

    header = (60000).to_bytes(4, "big") * 2 + bytes([8, 0, 0, 0, 0])
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"\0" * 60001 * 20)) + chunk(b"IEND", b"")


def test_clean_photo_drops_comment_and_every_metadata_block():
    data, width, height = reportes.clean_photo(PHONE)
    assert (width, height) == (640, 480)
    for gone in (b"\xff\xfe", b"COMENTARIO", b"Exif", b"SAMSUNG", b"XMP_CIUDAD", b"ICC_PROFILE", b"IPTC", b"SEGUNDA"):
        assert gone not in data, gone
    with Image.open(io.BytesIO(data)) as img:
        assert not img.info.get("comment") and not img.getexif()


@pytest.mark.parametrize("bad", [_with_size(PHONE, 60000, 60000), _png_bomb(), b"<html>no es una foto</html>"])
def test_clean_photo_refuses_bombs_and_non_jpeg_without_decoding(bad):
    with pytest.raises(Exception):
        reportes.clean_photo(bad)


def test_a_bomb_photo_does_not_stop_the_run(tmp_path):
    root = tmp_path / "reportes"
    worker = FakeWorker([_published(), _published(id=13)], photo={12: _with_size(PHONE, 60000, 60000), 13: PHONE})
    assert reportes.update(NOW, getter=worker, env=ENV, root=root, history_root=tmp_path) == "2 publicados, 0 retirados"
    assert not (root / "fotos" / "2026-2027-12.jpg").exists() and (root / "fotos" / "2026-2027-13.jpg").exists()
    assert [r["id"] for r in _archive(root)] == ["12", "13"]
    recent = {r["id"]: r for r in json.loads((root / "recientes.json").read_text(encoding="utf-8"))["reportes"]}
    assert recent[12]["foto"] is None and recent[13]["foto"].endswith("/fotos/13.jpg")


def test_on_the_deletion_date_the_local_photo_copies_are_deleted(tmp_path, monkeypatch):
    root = tmp_path / "reportes"
    reportes.update(NOW, getter=FakeWorker([_published()], photo=PHONE), env=ENV, root=root, history_root=tmp_path)
    assert (root / "fotos" / "2026-2027-12.jpg").exists()
    cfg = tmp_path / "reportes.yml"
    cfg.write_text(reportes.CONFIG_PATH.read_text(encoding="utf-8").replace('fecha_borrado: ""', 'fecha_borrado: "2026-12-05"'), encoding="utf-8")
    monkeypatch.setattr(reportes, "CONFIG_PATH", cfg)
    note = reportes.update(NOW, getter=FakeWorker([]), env=ENV, root=root, history_root=tmp_path)
    assert "fecha de borrado cumplida" in note
    assert not list((root / "fotos").glob("*.jpg"))
    assert _archive(root)[0]["lugar_referencia"], "el texto publicado queda"
    assert json.loads((root / "recientes.json").read_text(encoding="utf-8"))["reportes"][0]["foto"] is None


def test_invalid_items_are_skipped(tmp_path):
    root = tmp_path / "reportes"
    worker = FakeWorker(
        [_published(foto=False), {"id": "x", "estado": "recibido"}, _published(id=15, estado="descartado", foto=False)],
        retired=[{"id": 99, "visto_en": "2026-12-01T10:00:00Z"}, 12, "1; DROP", {"id": 7}],
    )
    assert reportes.update(NOW, getter=worker, env=ENV, root=root, history_root=tmp_path) == "1 publicados, 1 retirados"
    assert [r["id"] for r in _archive(root)] == ["12"], "un retirado sin temporada no borra nada"


@pytest.mark.parametrize("body", [
    b"<html>error</html>", b"null", b"[]", b'{"publicados": {"a": 1}, "retirados": []}',
    b'{"publicados": [], "retirados": 5}', b'{"publicados": [], "retirados": null}', b'{"publicados": []}',
])
def test_a_garbled_answer_is_treated_as_worker_down(tmp_path, body):
    root = tmp_path / "reportes"
    reportes.update(NOW, getter=FakeWorker([_published(foto=False)]), env=ENV, root=root, history_root=tmp_path)
    note = reportes.update(NOW, getter=lambda url, token: (200, body), env=ENV, root=root, history_root=tmp_path)
    assert "no respondió" in note
    assert [r["id"] for r in _archive(root)] == ["12"]


def test_a_new_season_does_not_overwrite_the_previous_one(tmp_path):
    """Revisión de seguridad: si la base D1 se recreara, los números volverían a 1. La llave es
    (temporada, número), y lo retirado se saca solo de su temporada."""
    root = tmp_path / "reportes"

    def item(report_id, seen):
        return _published(id=report_id, visto_en=seen, publicado_en=seen, lugar_publico=f"lugar {seen}", foto=False)

    old = FakeWorker([item(1, "2026-12-05T18:00:00Z"), item(2, "2026-12-06T18:00:00Z")])
    reportes.update(datetime(2026, 12, 7, tzinfo=UTC), getter=old, env=ENV, root=root, history_root=tmp_path)
    new = FakeWorker([item(1, "2027-12-05T18:00:00Z")], retired=[{"id": 2, "visto_en": "2027-12-06T18:00:00Z"}])
    reportes.update(datetime(2027, 12, 7, tzinfo=UTC), getter=new, env=ENV, root=root, history_root=tmp_path)

    def season(name):
        with (root / f"temporada-{name}.csv").open(encoding="utf-8", newline="") as fh:
            return [(r["id"], r["lugar_referencia"]) for r in csv.DictReader(fh)]

    assert season("2026-2027") == [("1", "lugar 2026-12-05T18:00:00Z"), ("2", "lugar 2026-12-06T18:00:00Z")]
    assert season("2027-2028") == [("1", "lugar 2027-12-05T18:00:00Z")]
