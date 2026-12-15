"""GeoServer PHISIS de SENAMHI (WFS, JSON). Ver docs/fuentes-datos-rio-piura.md §4."""

from __future__ import annotations

import re

from pipeline.client import Client, FetchError
from pipeline.settings import SENAMHI_RAVINES_WFS, SENAMHI_WFS

SOURCE = "SENAMHI PHISIS (WFS)"
# Un mapa de g_aviso:view_aviso: «qry:{aviso}_{mapa}_{año}» (mapa 1 = primer día del aviso).
VIEWPARAMS = re.compile(r"qry:(\d+)_(\d+)_(\d{4})")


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


def ravine_warnings(client: Client, department: str = "PIURA") -> list[dict]:
    """Zonas del aviso de activación de quebradas de un departamento, con su geometría (polígonos de 1 a 2 km).
    Cada zona trae nivel («Nivel 2»), fecha, descripción, recomendación, provincia y distrito; no el nombre de la
    quebrada."""
    params = {
        "service": "WFS",
        "version": "1.0.0",
        "request": "GetFeature",
        "outputFormat": "application/json",
        "typeName": "g_acti_quebrada:view_av_activ_qdra",
        "cql_filter": f"nombdep='{department}'",
    }
    payload = client.get_json(SENAMHI_RAVINES_WFS, params)
    if not isinstance(payload, dict) or "features" not in payload:
        raise FetchError("Respuesta WFS inesperada para view_av_activ_qdra")
    return payload["features"]
