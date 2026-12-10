"""Pestaña «Reportar» (D50): armado de reportar.html, abierta o cerrada según reportes.yml."""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

from pipeline import build_site
from pipeline.sources import reportes


def _config_file(tmp_path: Path, monkeypatch, **changes) -> Path:
    """reportes.yml de prueba, y un wrangler.toml con la misma fecha de borrado."""
    cfg = reportes.load_config()
    cfg.update(changes)
    path = tmp_path / "reportes.yml"
    path.write_text(yaml.safe_dump(cfg, allow_unicode=True), encoding="utf-8")
    wrangler = tmp_path / "wrangler.toml"
    wrangler.write_text(f'[vars]\nFECHA_BORRADO = "{cfg.get("fecha_borrado") or ""}"\n', encoding="utf-8")
    monkeypatch.setattr(reportes, "CONFIG_PATH", path)
    monkeypatch.setattr(reportes, "WRANGLER_TOML", wrangler)
    return path


# Fecha lejana: el armado cierra la pestaña cuando pasa la fecha de borrado.
OPEN = {"abierto": True, "endpoint": "https://reportes.example.workers.dev/reportes", "turnstile_site_key": "0x4AAAAAAA",
        "contacto_borrado": "datos@example.pe", "fecha_borrado": "2099-05-31", "anpd": "no aplica"}


def test_closed_page_is_built_without_links_and_with_noindex(tmp_path, monkeypatch):
    _config_file(tmp_path, monkeypatch, abierto=False)
    out = build_site.build(tmp_path / "sitio")
    page = (out / "reportar.html").read_text(encoding="utf-8")
    assert '<meta name="robots" content="noindex">' in page
    assert "Página en preparación" in page
    for name in ("index.html", "que-hacer.html", "reportar.html"):
        assert 'href="reportar.html"' not in (out / name).read_text(encoding="utf-8"), name
    # Teléfonos de contacts.yml, en el orden de reportes.yml; nada escrito a mano.
    assert re.findall(r'class="phone-row" href="tel:(\d+)"', page) == ["116", "105", "115", "106"]
    assert "<span>Bomberos</span>" in page
    assert not re.search(r"<!--(?!@)[A-Z_]+-->", page), "quedó un marcador sin reemplazar"
    assert page.count('name="tipo"') == 8 and 'value="sin_agua"' in page and '<option value="otro">' in page
    assert "[fecha por definir]" in page and "[contacto por definir]" in page
    # Sin JavaScript no se ve un formulario que no se puede enviar: solo los teléfonos y el aviso.
    assert "<noscript><style>#reporte, #revisados { display: none; }</style></noscript>" in page
    config = json.loads(re.search(r'<script type="application/json" id="reportar-config">(.*?)</script>', page).group(1))
    assert config["endpoint"] == "" and config["version_condiciones"] == "v1"


def test_open_page_is_linked_after_avisos_and_que_hacer(tmp_path, monkeypatch):
    _config_file(tmp_path, monkeypatch, **OPEN)
    out = build_site.build(tmp_path / "sitio")
    index = (out / "index.html").read_text(encoding="utf-8")
    # En el menú, en el grupo «Ahora», después de «Avisos de SENAMHI»; en el pie, después de «Qué hacer».
    assert re.search(r'href="avisos\.html">Avisos de SENAMHI</a></li>\s*<li><a href="reportar\.html">Reportar</a></li>', index)
    assert re.search(r'href="que-hacer\.html">Qué hacer y teléfonos</a></li>\s*<li><a href="reportar\.html">Reportar</a></li>', index)
    page = (out / "reportar.html").read_text(encoding="utf-8")
    assert 'href="reportar.html" aria-current="page"' in page
    assert "noindex" not in page and "Página en preparación" not in page
    assert '<a href="mailto:datos@example.pe">datos@example.pe</a>' in page and "31 de mayo de 2099" in page
    assert "Protección de Datos Personales: por definir" not in page
    assert '"endpoint": "https://reportes.example.workers.dev/reportes"' in page


def test_open_flag_without_the_rest_keeps_the_page_closed(tmp_path, monkeypatch, capsys):
    _config_file(tmp_path, monkeypatch, **{**OPEN, "anpd": "pendiente", "contacto_borrado": ""})
    out = build_site.build(tmp_path / "sitio")
    assert 'href="reportar.html"' not in (out / "index.html").read_text(encoding="utf-8")
    assert "noindex" in (out / "reportar.html").read_text(encoding="utf-8")
    assert "Falta o no cuadra: contacto_borrado, anpd." in capsys.readouterr().out


def test_after_the_deletion_date_the_page_closes_by_itself(tmp_path, monkeypatch, capsys):
    _config_file(tmp_path, monkeypatch, **{**OPEN, "fecha_borrado": "2020-05-31"})
    out = build_site.build(tmp_path / "sitio")
    assert 'href="reportar.html"' not in (out / "index.html").read_text(encoding="utf-8")
    assert "noindex" in (out / "reportar.html").read_text(encoding="utf-8")
    assert "ya pasó" in capsys.readouterr().out


def test_unreadable_config_drops_the_page_but_not_the_site(tmp_path, monkeypatch):
    bad = tmp_path / "reportes.yml"
    bad.write_text("abierto: [sin cerrar\n", encoding="utf-8")
    monkeypatch.setattr(reportes, "CONFIG_PATH", bad)
    out = build_site.build(tmp_path / "sitio")
    assert not (out / "reportar.html").exists()
    assert (out / "index.html").exists()
