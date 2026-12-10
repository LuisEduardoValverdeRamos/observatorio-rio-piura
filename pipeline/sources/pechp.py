"""Informe hidrometeorológico diario del PECHP (servicio de datos del Gobierno Regional Piura).

Ver docs/fuentes-pendientes.md §6. Un CSV por día con lecturas de las 07:00, promedio y
máximo de 24 h y lluvia de 24 h. Sin autenticación, sin documentación pública de la API.
"""

from __future__ import annotations

import csv
import io
from datetime import datetime

from pipeline.client import Client

BASE = "https://servicios.regionpiura.gob.pe/datosh"
SOURCE = "PECHP (informe hidrometeorológico diario)"
REPORT_PAGE = "https://www.gob.pe/23713-consultar-informe-hidrometeorologico-diario-del-sistema-de-rios-chira-piura"

# (grupo, estación) tal como vienen en el CSV → etiqueta pública.
KEY_ROWS: list[tuple[str, str, str]] = [
    ("PRESA EJIDOS", "PTE. SÁNCHEZ CERRO", "Puente Sánchez Cerro (ciudad de Piura)"),
    ("RÍO PIURA", "PTE. ÑACARA", "Puente Ñácara"),
    ("RÍO PIURA", "TAMBOGRANDE", "Tambogrande"),
    ("RÍO CHIRA", "ARDILLA", "La Ardilla (entrada a Poechos)"),
    ("RESERVORIO POECHOS", "VOLUMEN", "Poechos: volumen almacenado"),
    ("RESERVORIO POECHOS", "COTA REPRESA", "Poechos: cota"),
    ("SALIDA DE RESERVORIO", "TOTAL RIO CHIRA", "Poechos: descarga total al Chira"),
    ("PRESA SULLANA", "RÍO CHIRA(SULLANA)", "Río Chira en la presa Sullana"),
]
_LABEL = {(group, station): label for group, station, label in KEY_ROWS}
# Estaciones de SENAMHI que el PECHP también informa con el mismo nombre: código de SENAMHI → etiqueta de la
# fila. Sirven para comparar cuando el dato de SENAMHI parece trabado (derive.flat_stretch).
SAME_STATION: dict[str, str] = {
    "47E0522C": _LABEL[("RÍO PIURA", "TAMBOGRANDE")],
    "47E09732": _LABEL[("RÍO CHIRA", "ARDILLA")],
}


def report_days(client: Client, year: int, month: int) -> list[str]:
    """Días con informe publicado en un mes ('AAAA-MM-DD'), en orden."""
    data = client.get_json(f"{BASE}/data/{year}/{month:02d}")
    return sorted(row["fkey"] for row in data or [])


def report_csv(client: Client, day: str) -> str:
    return client.get_text(f"{BASE}/csv/{day}")


def _number(text: str | None) -> float | None:
    text = (text or "").strip()
    return float(text) if text else None


def parse(text: str) -> list[dict]:
    """Filas clave del informe con sus valores numéricos."""
    rows = {}
    for row in csv.DictReader(io.StringIO(text.lstrip("﻿"))):
        if row["CUENCA"] is None or row["ESTACION"] is None:
            continue  # fila cortada: no se puede saber a qué estación corresponde
        rows[(row["CUENCA"].strip().upper(), row["ESTACION"].strip().upper())] = row
    result = []
    for group, station, label in KEY_ROWS:
        row = rows.get((group, station))
        if row is None:
            continue
        result.append(
            {
                "label": label,
                "unit": (row["UNIDAD_MEDIDA"] or "").strip(),
                "at_07h": _number(row["CAUDAL07H"]),
                "mean_24h": _number(row["PROMEDIO24H"]),
                "max_24h": _number(row["MAXIMO24H"]),
                "rain_24h": _number(row["PRECIP24H"]),
            }
        )
    return result


def is_valid(text: str) -> bool:
    """True si el texto es un CSV del PECHP con sus columnas y al menos una fila clave."""
    try:
        return bool(parse(text)) and report_date(text) is not None
    except (KeyError, ValueError, AttributeError, csv.Error):
        return False


def report_date(text: str) -> str | None:
    """Fecha del informe en ISO a partir de la columna FECHA (dd/mm/aaaa)."""
    for row in csv.DictReader(io.StringIO(text.lstrip("﻿"))):
        return datetime.strptime(row["FECHA"].strip(), "%d/%m/%Y").strftime("%Y-%m-%d")
    return None
