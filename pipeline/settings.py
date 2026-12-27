"""Rutas, constantes y carga de configuración."""

from __future__ import annotations

import os
import re
from datetime import timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import yaml

from pipeline.models import Config

ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = ROOT / "pipeline" / "config"
DATA_DIR = ROOT / "data"
HISTORY_DIR = DATA_DIR / "history"
CACHE_DIR = DATA_DIR / "cache"
AVISOS_DIR = DATA_DIR / "avisos"
PECHP_DIR = DATA_DIR / "pechp"
LATEST_PATH = DATA_DIR / "latest.json"
BULLETIN_TXT = DATA_DIR / "boletin.txt"
BULLETIN_PNG = DATA_DIR / "boletin.png"
# D106: la imagen horizontal de la vista previa al compartir (og:image), 1200 × 630. Como boletin.png, no se versiona:
# se dibuja al publicar (fetch.yml).
PREVIEW_JPG = DATA_DIR / "vista-previa.jpg"
# Lo que pasó en cada zona (D70): la fuente de impactos.html, de la escala de la portada y de impactos.csv.
IMPACTS_PATH = DATA_DIR / "impactos.json"
# Tarjeta vertical del río para los estados de WhatsApp (D69): solo cambia si cambian sus textos.
STORY_PNG = DATA_DIR / "rio-corredor.png"
STATUS_PATH = DATA_DIR / "status.json"
# Aviso de quebradas hasta el centro poblado (D75): zonas, centros poblados, escuelas, salud y vías, aparte de latest.json.
RAVINE_PLACES_PATH = DATA_DIR / "quebradas.json"
SEASON_PATH = DATA_DIR / "season.json"

LIMA = ZoneInfo("America/Lima")

VERSION = "0.1"
REPO_URL = (
    os.environ.get("OBSERVATORIO_REPO_URL")
    or "https://github.com/LuisEduardoValverdeRamos/observatorio-rio-piura"
)
# Contacto del User-Agent: correo si se define OBSERVATORIO_CONTACT; si no, la URL del repositorio.
CONTACT = os.environ.get("OBSERVATORIO_CONTACT") or REPO_URL
USER_AGENT = f"ObservatorioPiura/{VERSION} (+{CONTACT})"
PUBLIC_URL = os.environ.get("OBSERVATORIO_PUBLIC_URL") or ""

STALE_AFTER = timedelta(hours=3)
SERIES_HOURS = 72
# Una consulta por estación por hora (CLAUDE.md §2.8): si la última consulta que respondió fue hace
# menos que esto, run.py no vuelve a consultar. Cubre el equipo que despierta y corre la tarea dos
# veces seguidas, y deja pasar la corrida del minuto 20 que sigue a una corrida de recuperación.
MIN_FETCH_INTERVAL = timedelta(minutes=30)

# D99: la API de SENAMHI no responde a los servidores de GitHub; desde Actions se le pide por el relevo de Cloudflare
# (relevo/), cuya dirección llega en SENAMHI_API_BASE («https://relevo-senamhi.….workers.dev/api», secreto RELEVO_URL
# más «/api») y su clave en RELEVO_CLAVE. Sin la variable (el equipo del autor), directo. SENAMHI_API_PUBLIC es la de
# SENAMHI, la que se escribe en los datos y en los mensajes (client.public_text): la del relevo no se publica.
SENAMHI_API_PUBLIC = "https://servicios.senamhi.gob.pe/api"
SENAMHI_API = (os.environ.get("SENAMHI_API_BASE") or "").strip().rstrip("/") or SENAMHI_API_PUBLIC
# Una base que no es «https://servidor/…» (el secreto vacío da «/api») no se usa: directo (revisión de D99).
if not re.match(r"^https://[^/\s]+/\S*$", SENAMHI_API + "/"):
    SENAMHI_API = SENAMHI_API_PUBLIC
SENAMHI_WFS = "https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows"
# Aviso de activación de quebradas (D59): otro espacio de trabajo del mismo GeoServer.
SENAMHI_RAVINES_WFS = "https://idesep.senamhi.gob.pe/geoserver/g_acti_quebrada/ows"
# Mapas de los avisos meteorológicos (D61): otro espacio de trabajo del mismo GeoServer.
SENAMHI_WARNINGS_WFS = "https://idesep.senamhi.gob.pe/geoserver/g_aviso/ows"
SENAMHI_OBSERVATORY_URL = (
    "https://observatorio.senamhi.gob.pe/investigadores/agua/monitoreo-hidrologico"
)


def load_config(path: Path | None = None) -> Config:
    path = path or CONFIG_DIR / "stations.yml"
    with path.open(encoding="utf-8") as fh:
        return Config.model_validate(yaml.safe_load(fh))


def load_yaml_list(name: str) -> list[dict]:
    """Lee un YAML opcional de config/ que contiene una lista; devuelve [] si no existe."""
    path = CONFIG_DIR / name
    if not path.exists():
        return []
    with path.open(encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return data if isinstance(data, list) else []
