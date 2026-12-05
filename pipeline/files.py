"""Escritura de los archivos de data/: completa o nada."""

from __future__ import annotations

import os
from pathlib import Path


def write_text(path: Path, text: str) -> None:
    """Escribe el texto en UTF-8, tal cual, sin convertir los fines de línea (ver write_bytes)."""
    write_bytes(path, text.encode("utf-8"))


def write_bytes(path: Path, data: bytes) -> None:
    """Escribe en un temporal del mismo directorio, lo baja a disco y lo pone en lugar del archivo.

    Si la corrida se corta a la mitad (error, batería, apagón), queda el archivo anterior entero
    y no uno a medio escribir que el sitio o la corrida siguiente no puedan leer.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    try:
        with tmp.open("wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        tmp.replace(path)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
