"""Escritura de data/: un corte a la mitad no deja archivos a medio escribir."""

from __future__ import annotations

import pytest

from pipeline import files


def test_write_text_replaces_whole_file(tmp_path):
    path = tmp_path / "sub" / "latest.json"
    files.write_text(path, '{"a":1}\n')
    files.write_text(path, '{"a":2}\n')
    assert path.read_bytes() == b'{"a":2}\n'
    assert [p.name for p in path.parent.iterdir()] == ["latest.json"]


def test_write_text_keeps_previous_file_if_interrupted(tmp_path, monkeypatch):
    path = tmp_path / "210503.csv"
    files.write_text(path, "cabecera\nfila 1\n")

    def cut(_fd):
        raise OSError("corte simulado")

    monkeypatch.setattr(files.os, "fsync", cut)
    with pytest.raises(OSError):
        files.write_text(path, "cabecera\nfila 1\nfila 2\n")
    assert path.read_text(encoding="utf-8") == "cabecera\nfila 1\n"
    assert [p.name for p in tmp_path.iterdir()] == ["210503.csv"]
