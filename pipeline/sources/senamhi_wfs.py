"""GeoServer PHISIS de SENAMHI (WFS, JSON). Ver docs/fuentes-datos-rio-piura.md §4."""

from __future__ import annotations

import re

from pipeline.client import Client, FetchError
from pipeline.settings import SENAMHI_RAVINES_WFS, SENAMHI_WARNINGS_WFS, SENAMHI_WFS

SOURCE = "SENAMHI PHISIS (WFS)"
# Un mapa de g_aviso:view_aviso: «qry:{aviso}_{mapa}_{año}» (mapa 1 = primer día del aviso).
VIEWPARAMS = re.compile(r"qry:(\d+)_(\d+)_(\d{4})")
# Recuadro del departamento de Piura con margen ([oeste, sur, este, norte], grados) para pedir los mapas de avisos.
PIURA_BBOX = (-81.4, -6.4, -79.1, -4.0)
# Sin el evento 13 (lo excluye también el enlace «Descargar Shapefile» de la web de SENAMHI; no se sabe qué es) y sin
# el Nivel 1, que cubre casi todo el país (el mapa 2 del aviso 519 pesó 2,4 MB con él). Con BBOX el GeoServer
# devuelve los polígonos enteros que tocan el recuadro, sin recortarlos.
RAIN_MAP_FILTER = "cod_even<>13 AND nivel<>'Nivel 1' AND BBOX(geom,{},{},{},{})".format(*PIURA_BBOX)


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


def rain_warning_map(client: Client, viewparams: str) -> list[dict]:
    """Polígonos de nivel 2 a 4 de un mapa (un día) de un aviso meteorológico que tocan Piura, con su geometría
    (MultiPolygon). viewparams: «qry:{aviso}_{mapa}_{año}», como lo da la API de avisos en maps[].wmsParameters.
    Cada polígono trae nro_aviso, nro_mapa, nivel («Nivel 4»), fecha_emi, fech_ini y fech_fin (UTC), cod_fen,
    cod_even, cod_sede, pub, cap y respons (el usuario del analista: no se guarda)."""
    params = {
        "service": "WFS",
        "version": "1.0.0",
        "request": "GetFeature",
        "outputFormat": "application/json",
        "typeName": "g_aviso:view_aviso",
        "viewparams": viewparams,
        "cql_filter": RAIN_MAP_FILTER,
    }
    payload = client.get_json(SENAMHI_WARNINGS_WFS, params)
    if not isinstance(payload, dict) or not isinstance(payload.get("features"), list):
        raise FetchError(f"Respuesta WFS inesperada para view_aviso ({viewparams})")
    return payload["features"]
