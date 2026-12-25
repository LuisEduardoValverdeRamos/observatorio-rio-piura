"""API del Observatorio SENAMHI (no documentada; ver docs/fuentes-datos-rio-piura.md §1).

Las horas que devuelve la API son locales (America/Lima) sin zona horaria.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pipeline.client import Client, FetchError
from pipeline.settings import LIMA, SENAMHI_API

HYDRO = f"{SENAMHI_API}/hydrology"
SOURCE = "SENAMHI"

API_VARIABLE = {"flow": "FLOW", "level": "LEVEL"}

ALERT_LEVELS = {
    "NORMAL": "normal",
    "YELLOW": "amarillo",
    "AMARILLO": "amarillo",
    "ORANGE": "naranja",
    "NARANJA": "naranja",
    "RED": "rojo",
    "ROJO": "rojo",
}


def _data(payload: Any) -> Any:
    if not isinstance(payload, dict) or payload.get("status") is not True:
        raise FetchError(f"Respuesta inesperada de SENAMHI: {str(payload)[:200]}")
    return payload.get("data")


def parse_local(value: str) -> datetime:
    """'2026-11-28T15:00:00' (hora de Lima) → datetime con zona. Si la API envía zona, se respeta."""
    t = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return t.astimezone(LIMA) if t.tzinfo else t.replace(tzinfo=LIMA)


def query_hour(at: datetime) -> str:
    return at.astimezone(LIMA).strftime("%Y-%m-%dT%H:00")


def monitoring_stations(client: Client) -> dict[str, dict]:
    """Estado de todas las estaciones de monitoreo, indexado por código."""
    data = _data(client.get_json(f"{HYDRO}/stations", {"product": "MONITORING"}))
    return {row["code"]: row for row in data}


def hydrogram(client: Client, code: str, variable: str, at: datetime, kind: str = "HOURLY") -> dict:
    """Serie de una estación hacia atrás desde `at` (~80 h si kind=HOURLY) y sus umbrales."""
    params = {"type": kind, "variable": API_VARIABLE[variable], "date": query_hour(at)}
    return _data(client.get_json(f"{HYDRO}/stations/{code}/hydrogram", params))


def national_warnings(client: Client) -> list[dict]:
    """Avisos meteorológicos nacionales con su estado ("Vigente" o "Próximo")."""
    return _data(client.get_json(f"{SENAMHI_API}/risks/weather-warnings")) or []


def warning_detail(client: Client, warning_id: int) -> dict:
    return _data(client.get_json(f"{SENAMHI_API}/risks/weather-warnings/{warning_id}"))["weatherWarning"]


def weather_warnings(client: Client, lat: float, lon: float) -> dict:
    url = f"{SENAMHI_API}/risks/weather-warnings/by-location"
    return _data(client.get_json(url, {"latitude": lat, "longitude": lon}))


def rain_last_hour(client: Client) -> list[dict]:
    """Última lectura horaria válida de lluvia (mm) de cada estación automática del país."""
    return _data(client.get_json(f"{SENAMHI_API}/station/variables/LLUVIA/stations")) or []


def active_stations(client: Client) -> list[dict]:
    """Catálogo de estaciones activas de SENAMHI (D86): código, nombre, tipo, ubigeo (departmentId, provinceId,
    districtId) y coordenadas de cada una, de todo el país."""
    return _data(client.get_json(f"{SENAMHI_API}/station/stations/actives")) or []


def station_series(client: Client, code: str) -> dict:
    """Últimas 48 lecturas horarias de una estación automática (D83): {columns, readings: [{date: "DD/MM/AAAA", time:
    "HH:MM", values: [{column, value}]}]}, en hora local. La lluvia va en la columna N_LLUVIA (mm/h)."""
    return _data(client.get_json(f"{SENAMHI_API}/station/stations/{code}/time-series"))


def series_rain(payload: dict) -> list[tuple[datetime, float | None]]:
    """[(hora local, mm)] de station_series; mm es None si la hora no trae dato."""
    out = []
    for row in (payload or {}).get("readings") or []:
        try:
            t = datetime.strptime(f"{row['date']} {row['time']}", "%d/%m/%Y %H:%M").replace(tzinfo=LIMA)
        except (KeyError, ValueError, TypeError):
            continue
        value = next((v.get("value") for v in row.get("values") or [] if v.get("column") == "N_LLUVIA"), None)
        out.append((t, float(value) if isinstance(value, (int, float)) and value >= 0 else None))
    return out


def rain_daily(client: Client, day: str, department: str = "PIURA") -> dict:
    """Lluvia diaria por estación de un departamento, con calificación de extremos."""
    params = {"variable": "PREC", "date": day, "department": department}
    return _data(client.get_json(f"{SENAMHI_API}/meteorology/observations", params))
