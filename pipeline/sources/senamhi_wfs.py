"""GeoServer PHISIS de SENAMHI (WFS, JSON). Ver docs/fuentes-datos-rio-piura.md §4."""

from __future__ import annotations

from pipeline.client import Client, FetchError
from pipeline.settings import SENAMHI_WFS

SOURCE = "SENAMHI PHISIS (WFS)"


def features(client: Client, layer: str, cql_filter: str | None = None) -> list[dict]:
    params = {
        "service": "WFS",
        "version": "1.0.0",
        "request": "GetFeature",
        "outputFormat": "application/json",
        "typeName": f"g_dbphisis:{layer}",
    }
    if cql_filter:
        params["cql_filter"] = cql_filter
    payload = client.get_json(SENAMHI_WFS, params)
    if not isinstance(payload, dict) or "features" not in payload:
        raise FetchError(f"Respuesta WFS inesperada para {layer}")
    return [f.get("properties", {}) for f in payload["features"]]


def hydro_warnings(client: Client, zone: str = "01") -> list[dict]:
    """Avisos hidrológicos vigentes de una dirección zonal."""
    return features(client, "aviso_hidro_pub", f"cod_zonal='{zone}'")


def reservoirs(client: Client) -> list[dict]:
    return features(client, "reservorios")
