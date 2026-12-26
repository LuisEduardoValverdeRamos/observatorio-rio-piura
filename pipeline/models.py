"""Esquemas del pipeline. Ver data/schema.md."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, SerializationInfo, model_serializer

Variable = Literal["flow", "level", "rain", "volume"]
Quality = Literal["ok", "stale", "missing", "suspect"]
Status = Literal["normal", "amarillo", "naranja", "rojo"]
# «subió y ahora baja» y «bajó y ahora sube»: el cambio de 3 h contradice al de 6 h (D76, derive.trend_label).
TrendLabel = Literal["subiendo", "estable", "bajando", "subió y ahora baja", "bajó y ahora sube"]

UNITS: dict[str, str] = {"flow": "m3/s", "level": "m", "rain": "mm", "volume": "MMC"}


class Thresholds(BaseModel):
    yellow: float | None = None
    orange: float | None = None
    red: float | None = None

    def is_empty(self) -> bool:
        return self.yellow is None and self.orange is None and self.red is None


class StationConfig(BaseModel):
    code: str
    name: str
    place: str
    river: str
    river_id: str
    basin: str
    segment: str
    lat: float
    lon: float
    variable: Variable
    order: int
    thresholds: Thresholds | None = None
    key: bool = False
    note: str | None = None
    # D92: fecha conocida en que SENAMHI la retiró de su monitoreo de caudal (run.gone_since la respeta).
    gone_since: datetime | None = None


class RiverConfig(BaseModel):
    id: str
    name: str
    reference_station: str
    reference_label: str
    context_only: bool = False


class ReservoirConfig(BaseModel):
    name: str
    label: str
    basin: str


class WarningPoint(BaseModel):
    id: str
    label: str
    lat: float
    lon: float


class RainStationConfig(BaseModel):
    """Estación automática de lluvia horaria. zone (D83): «sierra», la parte alta de los ríos (el indicador adelantado), o
    «ciudad», la ciudad de Piura y el Bajo Piura; place: el distrito donde está, para nombrarla."""

    code: str
    name: str
    basin: str
    lat: float
    lon: float
    zone: Literal["sierra", "ciudad"] = "sierra"
    place: str | None = None


class PlaceRainStation(BaseModel):
    """Estación de lluvia de un lugar de «Mi zona». scope: «distrito» si está en el distrito; «zona», si es de su zona
    de rain_zones.yml. km: distancia en línea recta al punto del lugar (cálculo propio)."""

    model_config = ConfigDict(extra="forbid")

    code: str
    name: str
    network: Literal["horaria", "diaria"]
    scope: Literal["distrito", "zona"]
    km: float
    senamhi_district: str | None = None
    same_as: str | None = Field(None, description="Código de otra estación del mismo sitio: no contar dos veces su lluvia.")


class PlaceRavine(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    fact: str
    source: str


class PlaceINEI(BaseModel):
    """Registro de INEI del lugar: la capital del distrito o el centro poblado (capa ig_centropoblado)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    code: str = Field(pattern=r"^\d{10}$")


class Place(BaseModel):
    """Un lugar de «Mi zona» (pipeline/config/places.json, D61). sources: la fuente de cada campo."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str
    kind: Literal["distrito", "centro poblado"]
    district: str
    province: str
    ubigeo: str = Field(pattern=r"^20\d{4}$", description="Ubigeo de INEI del distrito (el del lugar o el que lo contiene).")
    aliases: list[str] = []
    inei: PlaceINEI
    rain_zone: str | None
    river_station: str | None
    upstream: list[str] = []
    # D97: otras estaciones de río dentro del distrito que no están aguas arriba de la de referencia (Lancones: Alamor).
    also_in_district: list[str] = []
    reservoir: str | None = None
    pechp: list[str] = []
    rain_stations: list[PlaceRainStation] = []
    ravines: list[PlaceRavine] = []
    impacts_anchor: str | None = None
    lat: float = Field(ge=-6.4, le=-4.0)
    lon: float = Field(ge=-81.4, le=-79.1)
    sources: dict[str, str]


class PlacesConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str
    places: list[Place]


class Config(BaseModel):
    rivers: list[RiverConfig]
    stations: list[StationConfig]
    reservoirs: list[ReservoirConfig]
    warning_points: list[WarningPoint]
    rain_stations: list[RainStationConfig] = []
    # D86: nombre de cada estación automática de lluvia de Piura que no está en rain_stations ni en stations (el catálogo
    # de SENAMHI los da en mayúsculas y sin tildes: «MALACASI», «PUENTE ÑACARA»). {código: nombre}.
    rain_names: dict[str, str] = {}


class Reading(BaseModel):
    """Una fila = una lectura (esquema común, data/schema.md)."""

    source: str
    station_code: str
    station_name: str
    river: str
    basin: str
    lat: float
    lon: float
    variable: Variable
    unit: str
    time_local: datetime
    time_utc: datetime
    value: float | None
    threshold_yellow: float | None = None
    threshold_orange: float | None = None
    threshold_red: float | None = None
    fetched_at_utc: datetime
    quality: Quality


class Trend(BaseModel):
    delta_1h: float | None = None
    delta_3h: float | None = None
    delta_6h: float | None = None
    label: TrendLabel | None = None


class Peak(BaseModel):
    value: float
    time_local: datetime


class SeasonPeak(BaseModel):
    """Máximo archivado por el observatorio en un año hidrológico (1-set a 31-ago)."""

    season: str
    value: float
    time_local: datetime
    data_from: datetime


class DailyContext(BaseModel):
    """Contexto diario de SENAMHI (type=DAILY): año hidrológico actual y anterior."""

    date: str
    current: float | None = None
    previous_year: float | None = None
    historical_average: float | None = None
    season_max: float | None = None
    season_max_date: str | None = None
    fetched_at_utc: datetime


class HistoricalPeak(BaseModel):
    event: str
    date: str
    value: float
    reference_station: str
    source: str
    url: str | None = None
    note: str | None = None


class TransitLink(BaseModel):
    to_code: str | None
    to_name: str
    hours_min: float | None
    hours_max: float | None
    source: str
    url: str | None = None
    status: str
    eta_from_local: datetime | None = None
    eta_to_local: datetime | None = None
    # Base de la estimación en una frase corta (transit.yml), para «(estimación del observatorio: …)». Los
    # latest.json anteriores al 13-dic-2026 no la traen.
    basis: str | None = None


class PechpRef(BaseModel):
    """Lectura del PECHP en la misma estación, del informe del día o del anterior, para comparar."""

    value: float
    time_local: datetime
    max_24h: float | None = None
    date: str


class StatusChange(BaseModel):
    """Horas en que una corrección de SENAMHI cambió el estado, con los umbrales de la estación."""

    before: Status
    after: Status
    hours: int
    first_local: datetime
    last_local: datetime


class Revisions(BaseModel):
    """Correcciones de SENAMHI en las últimas 72 h: horas en que `value` difiere en más de un 2 % de
    `value_first` (lo que se publicó primero) y horas en que una corrección cambió el estado."""

    count: int
    max_pct: float | None = Field(description="Mayor corrección en %, con signo (+ si el valor subió).")
    status_changes: list[StatusChange] = []


class StationState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    name: str
    place: str
    river: str
    river_id: str
    basin: str
    segment: str
    order: int
    key: bool
    lat: float
    lon: float
    variable: Variable
    unit: str
    note: str | None
    thresholds: Thresholds
    thresholds_source: Literal["api", "config", "none"]
    value: float | None
    time_local: datetime | None
    time_utc: datetime | None
    age_minutes: int | None
    quality: Quality
    status: Status | None
    status_official: Status | None
    next_threshold: Literal["yellow", "orange", "red"] | None
    pct_next: float | None
    trend: Trend
    peak_72h: Peak | None
    series_72h: list[tuple[str, float | None]] = Field(
        description="Pares [hora local ISO, valor] de las últimas 72 h."
    )
    daily: DailyContext | None = None
    season_peaks: list[SeasonPeak] = []
    historical_peaks: list[HistoricalPeak] = []
    downstream: list[TransitLink] = []
    # Confianza en el dato: no cambian el estado ni el color, que son de SENAMHI.
    flat_hours: int | None = Field(None, description="Horas seguidas, hasta el último dato, casi sin cambio.")
    flat_range: tuple[float, float] | None = None
    pechp_ref: PechpRef | None = None
    revised_72h: Revisions | None = None
    gone_since: datetime | None = Field(
        None, description="D84: desde cuándo la estación no está en la lista de estaciones de caudal de SENAMHI (UTC)."
    )
    source: str
    source_url: str
    fetched_at_utc: datetime | None
    from_cache: bool = False


class Reservoir(BaseModel):
    name: str
    basin: str
    pct: float
    date: str
    source: str
    fetched_at_utc: datetime
    from_cache: bool = False


class HydroWarning(BaseModel):
    number: int | None
    station: str
    title: str
    level: Status | None
    level_text: str
    issued_utc: datetime | None
    danger: str
    recommendation: str
    source: str


class WarningMap(BaseModel):
    """Un mapa de un aviso meteorológico de SENAMHI: un día de calendario, de 00:00 a 23:59 en Lima."""

    number: int = Field(description="Número del mapa dentro del aviso (1 = primer día).")
    date: str | None = Field(None, description="Día del mapa (AAAA-MM-DD, Lima); None si SENAMHI no lo dio legible.")
    viewparams: str | None = Field(None, description="Parámetro de la capa g_aviso:view_aviso, como «qry:519_2_2026».")


class WeatherWarning(BaseModel):
    id: int
    number: int | None
    title: str
    description: str
    level: str
    level_code: int | None
    start: str
    end: str
    published: str
    points: list[str]
    status: str = "Vigente"
    source: str
    # Mapas del aviso, uno por día (D61). Los latest.json anteriores al 15-dic-2026 no los traen.
    maps: list[WarningMap] = []


class RavineZone(BaseModel):
    """Una zona del aviso de activación de quebradas de SENAMHI: el centro de su polígono (la mitad mide menos de 2 km),
    si es grande, su contorno simplificado (D60) y, solo en el archivo del día, su figura (shape)."""

    lat: float
    lon: float
    level: int
    province: str
    district: str
    city_or_lower: bool = Field(description="En la ciudad de Piura o el Bajo Piura (zona ciudad-bajo-piura de rain_zones.yml).")
    outline: list[list[float]] | None = Field(
        default=None,
        description="Solo en las zonas de más de 3 km de lado: el anillo exterior simplificado, [[lon, lat], …], con 3 "
        "decimales y sin repetir el primer punto al final (transform/ravines.py).",
    )
    # Fuera de latest.json, que cargan todas las páginas (el 13-dic-2026 fueron 249 zonas): solo se escribe en el
    # archivo del día, con model_dump(context={"shape": True}). Las zonas leídas de latest.json no la traen (None).
    shape: list[list[list[float]]] | None = Field(
        default=None,
        exclude=True,
        description="Solo en data/avisos/quebradas/: el anillo exterior de cada parte del polígono, simplificado, "
        "[[[lon, lat], …], …], con 4 decimales y sin repetir el primer punto al final; [] en las astillas de pocos metros "
        "(transform/ravines.py).",
    )

    @model_serializer(mode="wrap")
    def _without_empty_outline(self, handler, info: SerializationInfo):
        """Las zonas chicas no llevan «outline» en latest.json (ni como null): son la mayoría y no pesan de más. La
        figura va solo si se pide (archivo del día)."""
        data = handler(self)
        if isinstance(data, dict):
            if data.get("outline") is None:
                data.pop("outline", None)
            if (info.context or {}).get("shape") and self.shape is not None:
                data["shape"] = self.shape
        return data


class RavineLevelText(BaseModel):
    level: int
    description: str
    recommendation: str


class RavineWarnings(BaseModel):
    """Aviso de activación de quebradas de SENAMHI en Piura para un día (D59). zones vacía: SENAMHI no marca
    ninguna zona."""

    date: str | None
    zones: list[RavineZone]
    texts: list[RavineLevelText]
    source: str
    fetched_at_utc: datetime


class RainMapDistrict(BaseModel):
    """Un distrito en un mapa de aviso de lluvias (D61): su nivel, la fracción de su área bajo cada nivel y los puntos
    de muestreo en orden, comprimidos como pares [nivel, cantidad]."""

    level: int = Field(description="El nivel más alto que cubre al menos el 1 % del área (0: ninguno).")
    shares: dict[str, float] = Field(description="Fracción del área bajo cada nivel (2 a 4), como {\"4\": 0.79}.")
    cells: list[tuple[int, int]] = Field(description="Nivel de cada punto de muestreo, en tramos [nivel, cantidad].")


class RainMapArea(BaseModel):
    """Lo calculado con un mapa de un aviso de lluvias (data/avisos/lluvia/{año}_{aviso}_{mapa}.json, D61). No guarda
    la geometría de SENAMHI ni el usuario del analista (respons)."""

    model_config = ConfigDict(extra="forbid")

    viewparams: str
    year: int
    warning: int
    map: int
    date: str | None = Field(description="Día del mapa (AAAA-MM-DD, Lima), de fech_ini; si no hay polígonos, el de la API.")
    issued: str | None = Field(description="Fecha de emisión (fecha_emi).")
    grid: str = Field(description="Huella de los distritos y lugares con que se calculó; si cambian, se recalcula.")
    empty_answers: int = Field(0, description="Respuestas vacías seguidas: una vacía se confirma con una segunda.")
    polygons: dict[str, int] = Field(description="Polígonos de nivel 2 a 4 que trajo la consulta, por nivel.")
    districts: dict[str, RainMapDistrict] = Field(description="Por ubigeo, los distritos con algún punto de nivel 2 o más.")
    places: dict[str, int] = Field(description="Por id de places.json, los lugares con nivel 2 o más en su punto.")
    source: str
    fetched_at_utc: datetime


class RainAreaWarning(BaseModel):
    number: int
    title: str
    level: int | None = Field(description="Nivel del aviso según SENAMHI (el más alto del aviso), no el de Piura.")
    piura_level: int | None = Field(
        default=None,
        description="D80: nivel más alto que este aviso da a algún distrito de Piura ese día (0: ninguno); None si falta su "
        "mapa o si el día es de una corrida anterior a D80.",
    )


class RainDistrictLevel(BaseModel):
    level: int
    share: float = Field(description="Fracción del área del distrito bajo ese nivel.")


class RainWarningDay(BaseModel):
    """Avisos de lluvias de SENAMHI de un día, por distrito de Piura y por lugar (D61)."""

    date: str
    warnings: list[RainAreaWarning]
    districts: dict[str, RainDistrictLevel] = Field(description="Por ubigeo, solo los distritos con nivel 2 o más.")
    places: dict[str, int] = Field(description="Por id de places.json, nivel en el punto del lugar; solo 2 o más.")
    pending: list[int] = Field(
        default_factory=list,
        description="Avisos cuyo mapa de ese día todavía no se tiene: la consulta falló o vino vacía una sola vez.",
    )


class SourceStatus(BaseModel):
    source: str
    ok: bool
    last_attempt_utc: datetime
    last_success_utc: datetime | None
    error: str | None = None
    detail: str | None = None


class RiverSummary(BaseModel):
    river_id: str
    name: str
    label: str
    context_only: bool
    station_code: str
    station_name: str
    value: float | None
    unit: str
    time_local: datetime | None
    status: Status | None
    trend: TrendLabel | None
    quality: Quality
    worst_status: Status | None
    worst_station: str | None


class PechpRow(BaseModel):
    label: str
    unit: str
    at_07h: float | None
    mean_24h: float | None
    max_24h: float | None
    rain_24h: float | None


class PechpReport(BaseModel):
    """Informe diario del PECHP: lecturas de las 07:00 del día del informe."""

    date: str
    rows: list[PechpRow]
    source: str
    url: str
    fetched_at_utc: datetime | None


class RainNow(BaseModel):
    """Lluvia horaria de una estación automática y su acumulado archivado de 24 h."""

    code: str
    name: str
    # D86: las estaciones que no están en rain_stations (stations.yml) no traen cuenca ni zona.
    basin: str | None = None
    # D83: «sierra» o «ciudad» y el distrito de la estación. Los latest.json anteriores no los traen: son de la sierra.
    # D86: None en las demás estaciones automáticas de Piura (no cuentan en la sierra ni en la ciudad).
    zone: Literal["sierra", "ciudad"] | None = "sierra"
    place: str | None = None
    # D86: dónde está, del catálogo de SENAMHI (/api/station/stations/actives): el distrito es «20» + provinceId +
    # districtId, no el cruce con los límites distritales (que pone la estación Lancones en Querecotillo).
    ubigeo: str | None = None
    district: str | None = None
    lat: float | None = None
    lon: float | None = None
    # D86: la consulta de sus últimas 48 horas falló en esta corrida: lo demás es lo que había en el archivo.
    series_failed: bool = False
    time_local: datetime | None
    last_hour_mm: float | None
    sum_24h_mm: float | None
    hours_24h: int
    quality: Quality
    # Los latest.json anteriores al 10-dic-2026 no lo tienen: el sitio dibuja el gráfico solo si viene.
    series_24h: list[tuple[str, float | None]] = Field(
        default_factory=list,
        description="Pares [hora local, mm] de las 24 horas que terminan en la hora en punto de la corrida; mm es null si la hora falta en el archivo.",
    )


class RainHourlyDistrict(BaseModel):
    """D86: las estaciones de lluvia de cada hora de un distrito (own, en el distrito según el catálogo de SENAMHI) y las
    más cercanas de fuera (near: [código, km desde la capital del distrito], de la más cercana a la más lejana)."""

    own: list[str] = []
    near: list[tuple[str, float]] = []


class RainDayStation(BaseModel):
    code: str
    name: str
    district: str
    value_mm: float
    extreme: str | None = None
    extreme_level: int | None = None


class RainDay(BaseModel):
    """Lluvia diaria por estación en el departamento de Piura (SENAMHI, observaciones)."""

    date: str
    stations: list[RainDayStation]
    reporting: int
    source: str
    # Hora de la consulta que trajo esta lista (las cachés anteriores al 10-dic-2026 no la tienen).
    fetched_at_utc: datetime | None = None


class Contact(BaseModel):
    number: str
    label: str
    source: str
    url: str


class Action(BaseModel):
    """Recomendación oficial citada literalmente (capa 4). id: su ancla en que-hacer.html (D81); level: la de un aviso de
    lluvias de SENAMHI de ese nivel."""

    id: str = ""
    title: str
    quote: str
    source: str
    url: str
    level: int | None = None


class Latest(BaseModel):
    schema_version: int = 1
    generated_at_utc: datetime
    generated_at_local: datetime
    stale_after_minutes: int
    project: dict[str, str]
    summary: list[RiverSummary]
    stations: list[StationState]
    reservoirs: list[Reservoir]
    pechp: PechpReport | None = None
    rain_now: list[RainNow] = []
    # D86: {ubigeo: estaciones de cada hora del distrito y las más cercanas}, para los 65 distritos. None: anterior a D86.
    rain_hourly_districts: dict[str, RainHourlyDistrict] | None = None
    rain_day: RainDay | None = None
    hydro_warnings: list[HydroWarning]
    # Una respuesta vacía no borra los avisos confirmados hace menos de 6 h: se conservan sin confirmar
    # hasta una segunda respuesta (run.hold_warnings). confirmed_utc: última respuesta con avisos.
    hydro_warnings_unconfirmed: bool = False
    hydro_warnings_confirmed_utc: datetime | None = None
    weather_warnings: list[WeatherWarning]
    weather_warnings_unconfirmed: bool = False
    weather_warnings_confirmed_utc: datetime | None = None
    # Con la misma regla de respuesta vacía que los avisos (run.hold_warnings). None: nunca se consultó.
    ravine_warnings: RavineWarnings | None = None
    ravine_warnings_unconfirmed: bool = False
    ravine_warnings_confirmed_utc: datetime | None = None
    # D89: por qué no se pudo leer la última respuesta del aviso de quebradas («708 zonas sin nivel reconocible»), o None.
    # No es «sin aviso»: el sitio, el boletín y WhatsApp dicen que no se pudo leer.
    ravine_warnings_unread: str | None = None
    # Nivel de los avisos de lluvias por distrito y lugar, de hoy en adelante (D61). None: nunca se calculó.
    rain_warning_areas: list[RainWarningDay] | None = None
    sources: list[SourceStatus]
    contacts: list[Contact] = []
    actions: list[Action] = []
    notes: list[str]
