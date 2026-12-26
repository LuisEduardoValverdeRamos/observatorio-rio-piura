"use strict";

// Reglas y formato que comparten la portada (principal.js) y las demás páginas con datos (app.js).
// Todo lo que muestra el sitio viene de data/latest.json; aquí no hay valores ni umbrales fijos.
// Estas funciones estaban en app.js y se movieron sin cambiar su lógica (D51).
const DATA_URL = "data/latest.json";
const BULLETIN_URL = "data/boletin.txt";
const SEASON_URL = "data/season.json";
const CACHE_KEY = "observatorio-piura:latest";
// Marca de sw.js en lo que sirve de su copia porque no hubo red.
const SW_COPY_HEADER = "X-Observatorio-Copia";
const REFRESH_MS = 10 * 60 * 1000;
const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;
const NBSP = " ";

// Estados de SENAMHI: nombre escrito, clase de color y un ícono distinto para cada uno (D51: nunca
// solo el color). D82: las etiquetas van en tres familias. Con color, un nivel o estado (s-n, s-a, s-o, s-r); en gris
// liso, lo conocido y tranquilo (s-x: «SIN AVISO POR AHORA», «FUERA DEL AVISO»); con borde punteado, lo que no se sabe
// (s-u: sin dato, dato viejo, sin umbral, no se sabe, sin consulta). Antes las dos últimas iban iguales y «sin dato» se
// leía como «normal».
const STATUS = {
  normal: { label: "NORMAL", cls: "s-n", icon: "circle-check" },
  amarillo: { label: "AMARILLO", cls: "s-a", icon: "circle-alert" },
  naranja: { label: "NARANJA", cls: "s-o", icon: "triangle-alert" },
  rojo: { label: "ROJO", cls: "s-r", icon: "octagon-alert" },
};
const NO_STATUS = { label: "SIN UMBRAL", cls: "s-u", icon: "circle-dashed" };
const NO_DATA = { label: "SIN DATO", cls: "s-u", icon: "circle-dashed" };
const OLD_DATA = { label: "SIN DATO RECIENTE", cls: "s-u", icon: "circle-dashed" };
const LEVEL_RANK = { normal: 0, amarillo: 1, naranja: 2, rojo: 3 };
const COUNT_WORD = { 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco", 6: "seis", 7: "siete", 8: "ocho", 9: "nueve", 10: "diez" };
const TH_KEYS = ["yellow", "orange", "red"];
const TH_NAME = { yellow: "amarillo", orange: "naranja", red: "rojo" };
const UNIT = { "m3/s": "m³/s", m: "m", mm: "mm", MMC: "millones de m³", mmc: "millones de m³", msnm: "m s. n. m." };
const TREND_WORD = { subiendo: "Subiendo", estable: "Estable", bajando: "Bajando", "subió y ahora baja": "Subió y ahora baja", "bajó y ahora sube": "Bajó y ahora sube" };
const TREND_ICON = { subiendo: "trending-up", estable: "arrow-right", bajando: "trending-down", "subió y ahora baja": "trending-down", "bajó y ahora sube": "trending-up" };
// D76 (auditoría A4): tendencias que cuentan como subida para la llegada a la ciudad y el titular: «subiendo» y las dos
// en que el cambio de 3 h contradice al de 6 h (subió en 6 h: esa agua sigue en camino; bajó en 6 h, pero ahora sube).
// TREND_RISES en pipeline/bulletin/text.py. TREND_UP_NOW: las que suben ahora, lo último que hizo el río.
const TREND_RISES = ["subiendo", "subió y ahora baja", "bajó y ahora sube"];
const TREND_UP_NOW = ["subiendo", "bajó y ahora sube"];
const RIVER_NAME = { piura: "Río Piura", chira: "Río Chira", tumbes: "Río Tumbes" };
// Ñácara y Tambogrande: lo que viene hacia la ciudad y el Bajo Piura.
const UPSTREAM = ["47E0415A", "47E0522C"];
const CITY = "210503";
const AMOTAPE = "47E0B1DE";
const TZ = "America/Lima";
const SENAMHI_URL = "https://observatorio.senamhi.gob.pe/investigadores/agua/monitoreo-hidrologico";
const hourFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, weekday: "short", day: "numeric" });
const monthFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, month: "short" });
const monthLongFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, month: "long" });

const $ = (id) => document.getElementById(id);
// Estado de la página. Cada página le agrega lo suyo (app.js, principal.js). searching: hay una copia guardada en
// pantalla y se está descargando latest.json.
const state = { data: null, fromCache: false, searching: false, liveKey: "", bulletin: "" };

// ---------- Formato ----------

function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function num(v, dec = 0) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const [int, frac] = Math.abs(v).toFixed(dec).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return (v < 0 ? "−" : "") + grouped + (frac ? "," + frac : "");
}

function decimals(unit) {
  return unit === "m" ? 2 : 0;
}

function unitLabel(unit) {
  return UNIT[unit] || esc(unit);
}

function val(v, unit) {
  if (v === null || v === undefined) return "sin dato";
  return `${num(v, decimals(unit))}${NBSP}${unitLabel(unit)}`;
}

function signed(v, unit) {
  if (v === null || v === undefined) return "—";
  const shown = Number(Math.abs(v).toFixed(decimals(unit)));
  const sign = shown === 0 ? "±" : v > 0 ? "+" : "−";
  return sign + val(shown, unit);
}

function hour(iso) {
  return iso ? hourFmt.format(new Date(iso)) : "—";
}

function day(iso) {
  return dayFmt.format(new Date(iso)).replace(".", "");
}

function dayHour(iso) {
  return iso ? `${day(iso)}, ${hour(iso)}` : "—";
}

function dateLabel(isoDay) {
  const [, mo, d] = isoDay.split("-").map(Number);
  return `${d} ${["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"][mo - 1]}`;
}

// Un día con su nombre relativo, en hora de Lima: «hoy, 15 dic», «ayer, 14 dic» o, si no es ninguno de los dos,
// «12 dic» (D60: botones de Lluvia y veredicto).
function relDay(isoDay) {
  const lima = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(ms));
  const label = dateLabel(isoDay);
  if (isoDay === lima(Date.now())) return `hoy, ${label}`;
  return isoDay === lima(Date.now() - DAY_MS) ? `ayer, ${label}` : label;
}

function ago(iso) {
  if (!iso) return "";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `hace ${h} h${min % 60 ? " " + (min % 60) + " min" : ""}`;
  return `hace ${Math.floor(h / 24)} días`;
}

// Ícono del sprite de Lucide (site/_inc/icons.svg).
function icon(name, cls = "") {
  return `<svg class="i${cls ? " " + cls : ""}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
}

// Etiqueta de estado: ícono y nombre escrito.
function chip(st, extra = "") {
  return `<span class="chip ${st.cls}${extra}">${icon(st.icon)}${st.label}</span>`;
}

// ---------- Reglas del dato ----------

function isStale(iso, data) {
  if (!iso) return true;
  return Date.now() - new Date(iso).getTime() > data.stale_after_minutes * 60000;
}

function hasThresholds(s) {
  const th = s.thresholds || {};
  return TH_KEYS.some((k) => th[k] !== null && th[k] !== undefined);
}

// Dato al día: existe, el pipeline lo marcó al día y desde su hora no pasaron más de 3 horas.
function isLive(s, data) {
  return s.value !== null && s.quality === "ok" && !isStale(s.time_local, data);
}

// Plazo del dato viejo (D49, confirmado por Luis el 5-dic-2026): el color o la hora
// de llegada de una estación cortada se dan, como máximo, hasta 24 horas después de su último dato.
// pipeline/bulletin/text.py usa el mismo plazo para el boletín.
const OLD_DATA_HOURS = 24;

// Ventana de llegada a la ciudad calculada desde la hora del último dato, con los tiempos de tránsito
// que trae latest.json (transit.yml). null si la estación no tiene tramo hacia la ciudad.
function travelWindow(s) {
  const links = (s.downstream || []).filter((l) => isCity(l) && typeof l.hours_min === "number" && typeof l.hours_max === "number");
  if (!links.length || !s.time_local) return null;
  const t0 = new Date(s.time_local).getTime();
  return { from: t0 + Math.min(...links.map((l) => l.hours_min)) * HOUR_MS, to: t0 + Math.max(...links.map((l) => l.hours_max)) * HOUR_MS };
}

// Un último dato deja de usarse para color u hora de llegada si tiene 24 horas o más, o si ya terminó
// la ventana estimada de llegada a la ciudad.
function oldExpired(s) {
  if (!s.time_local) return true;
  const win = travelWindow(s);
  return Date.now() - new Date(s.time_local).getTime() >= OLD_DATA_HOURS * HOUR_MS || (win !== null && win.to < Date.now());
}

// Regla asimétrica para el dato viejo (D49): si el último dato estaba en amarillo, naranja o rojo, ese
// color se mantiene, con su hora y una marca de dato viejo, para que no se lea como normal, mientras no
// venza el plazo de oldExpired. Si era normal o sin umbral, la estación queda en gris, «Sin dato reciente».
function isOldAlert(s, data) {
  return s.value !== null && !isLive(s, data) && hasThresholds(s) && LEVEL_RANK[s.status] > 0 && !oldExpired(s);
}

// Último dato en color cuyo plazo ya venció: va en gris y solo se cuenta en texto, con su fecha.
function isExpiredAlert(s, data) {
  return s.value !== null && !isLive(s, data) && hasThresholds(s) && LEVEL_RANK[s.status] > 0 && oldExpired(s);
}

// Estado que se muestra: el de los umbrales de SENAMHI con dato al día; sin dato al día, solo el color
// de un último dato sobre un umbral (marcado como viejo).
function stateOf(s, data) {
  if (s.value === null) return NO_DATA;
  if (isOldAlert(s, data)) return { ...STATUS[s.status], old: true };
  if (!isLive(s, data)) return oldState(s);
  if (!hasThresholds(s)) return NO_STATUS;
  return STATUS[s.status] || NO_STATUS;
}

// D80: la etiqueta de una estación sin dato al día dice de cuándo es su último dato y, si estaba normal, que estaba
// normal: «ESTABA NORMAL · 07:00» o «DATO DEL 21 DIC, 22:00». Antes era «SIN DATO RECIENTE», que no decía si el río
// estaba bien. Nunca «NORMAL» en presente con el dato viejo. En gris, como antes. status_label en
// pipeline/bulletin/text.py.
function oldState(s) {
  if (!s.time_local) return OLD_DATA;
  const today = day(s.time_local) === day(Date.now());
  const when = today ? hour(s.time_local) : dayHour(s.time_local);
  const label = wasNormal(s) ? `ESTABA NORMAL · ${when}` : `DATO ${today ? "DE LAS" : "DEL"} ${when}`;
  return { ...OLD_DATA, label: label.toUpperCase() };
}

// Color de la estación en mapas y recuadros: "none" si no hay estado actual ni un último dato en color.
function toneOf(s, data) {
  if (isOldAlert(s, data)) return s.status;
  return isLive(s, data) && hasThresholds(s) && STATUS[s.status] ? s.status : "none";
}

// Un último dato en color va con su etiqueta de borde punteado y, al lado, la hora de ese dato (D80; antes, «Sin dato
// reciente»).
function stationPill(s, data) {
  const st = stateOf(s, data);
  if (st.old) return `${chip(st, " chip-old")} ${chip(oldState(s))}`;
  return chip(st);
}

// Estado en palabras, para lectores de pantalla y textos: «rojo, sin dato reciente». D80: sin dato al día y normal,
// «estaba normal, sin dato reciente» (antes, solo «sin dato reciente»); sin la hora, que el texto ya dice aparte.
function stateWords(s, data) {
  const st = stateOf(s, data);
  if (st.old) return `${st.label.toLowerCase()}, sin dato reciente`;
  if (s.value !== null && !isLive(s, data)) return `${wasNormal(s) ? "estaba normal, " : ""}sin dato reciente`;
  return st.label.toLowerCase();
}

// Sin dato al día, el último dato era normal (con umbrales de SENAMHI).
function wasNormal(s) {
  return s.value !== null && s.status === "normal" && hasThresholds(s);
}

function levelPill(level) {
  return chip(STATUS[level] || NO_STATUS);
}

// «a las 05:00» si es de hoy; «el 4 dic a las 10:00» si no.
function atTime(iso) {
  return day(iso) === day(Date.now()) ? `a las ${hour(iso)}` : `el ${day(iso)} a las ${hour(iso)}`;
}

// «Último dato: 253 m³/s, 4 dic, 10:00»; si estaba sobre un umbral, «Último dato, 05:00: 1 950 m³/s, ROJO»;
// y si ese color ya venció, «El último dato (3 dic, 07:00) estaba en naranja; la hora estimada de llegada
// a la ciudad ya pasó». Sin punto final.
function lastData(s, data) {
  if (!s.time_local || s.value === null) return "Sin dato en 72 horas";
  if (data && isOldAlert(s, data)) {
    const when = day(s.time_local) === day(Date.now()) ? hour(s.time_local) : `${day(s.time_local)} a las ${hour(s.time_local)}`;
    return `Último dato, ${when}: ${val(s.value, s.unit)}, ${STATUS[s.status].label}`;
  }
  if (data && isExpiredAlert(s, data)) {
    const win = travelWindow(s);
    const passed = win && win.to < Date.now() ? "; la hora estimada de llegada a la ciudad ya pasó" : "";
    return `El último dato (${dayHour(s.time_local)}) estaba en ${s.status}${passed}`;
  }
  return `Último dato: ${val(s.value, s.unit)}, ${dayHour(s.time_local)}`;
}

// Tendencia con el último dato de una estación cortada, con la regla del pipeline (D09): cambio en 6 h
// (o en 3 h) de al menos el 5 % del valor o 5 m³/s (0,05 m en nivel). Si el cambio de 3 h contradice al de 6 h,
// «subió y ahora baja» o «bajó y ahora sube» (D76, trendLabel). Estimación del observatorio.
function lastTrend(s) {
  const pts = seriesOf(s).filter(([, v]) => v !== null);
  if (!pts.length) return null;
  const [t0, v0] = pts[pts.length - 1];
  const at = new Map(pts);
  // El cambio se redondea a tres decimales antes de compararlo, como en el pipeline (derive.trend): sin eso,
  // un cambio justo en el piso (0,30 − 0,25 m) da 0,0499… en coma flotante y no cuenta.
  const delta = (h) => (at.has(t0 - h * HOUR_MS) ? Math.round((v0 - at.get(t0 - h * HOUR_MS)) * 1000) / 1000 : null);
  const d6 = delta(6), d3 = delta(3);
  if (d6 === null && d3 === null) return null;
  return trendLabel(d6, d3, Math.max(0.05 * Math.abs(v0), s.unit === "m" ? 0.05 : 5));
}

// La palabra de la tendencia (derive.trend_label en el pipeline): la del cambio de 6 h (o de 3 h, si falta el de 6)
// contra el piso; si hay los dos y el de 3 h va al revés, la compuesta (D76, auditoría A4).
function trendLabel(d6, d3, floor) {
  const word = (d) => (d >= floor ? "subiendo" : d <= -floor ? "bajando" : "estable");
  const main = word(d6 !== null ? d6 : d3);
  const recent = d6 !== null && d3 !== null ? word(d3) : null;
  if (main === "subiendo" && recent === "bajando") return "subió y ahora baja";
  if (main === "bajando" && recent === "subiendo") return "bajó y ahora sube";
  return main;
}

// Estado de SENAMHI en su mapa, si no coincide con el de sus umbrales para la misma hora (D08, D49).
function officialDiffers(s, data) {
  return isLive(s, data) && hasThresholds(s) && STATUS[s.status_official] && s.status_official !== s.status;
}

// Aviso hidrológico de SENAMHI vigente para la estación. El nombre se compara sin tildes ni espacios
// («PTE. SIMÓN RODRÍGUEZ», «TAMBO GRANDE»); si el título del aviso nombra un río, tiene que ser el de la
// estación o el de su cuenca (un «SAN PEDRO» del Tumbes no es San Pedro del Charanal). Entre varios,
// el de mayor nivel y, a igual nivel, el más reciente.
function warningFor(s, data) {
  const squash = (text) => plain(stationLabel(text)).replace(/[^A-Z0-9]/g, "");
  const key = squash(s.name);
  const rivers = [s.river, s.basin].map(plain);
  const fits = (w) => w.level && STATUS[w.level] && squash(w.station) === key && (!riverOf(w) || rivers.includes(plain(riverOf(w))));
  return (data.hydro_warnings || []).filter(fits)
    .sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || String(b.issued_utc || "").localeCompare(String(a.issued_utc || "")))[0] || null;
}

const SENAMHI_HYDRO_URL = "https://www.senamhi.gob.pe/?p=avisos-hidrologicos";

// Aviso hidrológico vigente para la estación: el de warningFor sin contar un aviso «Próximo». Los avisos de
// ríos de PHISIS no traen ese estado (el pipeline guarda los publicados); los de lluvia, sí.
function warningInForce(s, data) {
  return warningFor(s, { hydro_warnings: (data.hydro_warnings || []).filter((w) => w.status !== "Próximo") });
}

// Estación con dato al día sobre un umbral de SENAMHI y sin aviso hidrológico vigente de SENAMHI para ella, o
// con un aviso vigente de un nivel menor que el de su dato (lowerWarning).
function overWithoutWarning(s, data) {
  return isLive(s, data) && hasThresholds(s) && LEVEL_RANK[s.status] > 0 && (!warningInForce(s, data) || !!lowerWarning(s, data));
}

// Aviso vigente de SENAMHI para una estación con dato al día sobre un umbral, si es de un nivel menor que el
// de su dato (el 8-dic a las 13:20, Simón Rodríguez estaba en naranja con el aviso amarillo N.° 1870). null
// si no hay aviso o si es del mismo nivel o mayor.
function lowerWarning(s, data) {
  if (!isLive(s, data) || !hasThresholds(s) || !(LEVEL_RANK[s.status] > 0)) return null;
  const w = warningInForce(s, data);
  return w && LEVEL_RANK[w.level] < LEVEL_RANK[s.status] ? w : null;
}

// Hora de la última consulta del observatorio a los avisos hidrológicos de SENAMHI que respondió.
function warningsCheckedAt(data) {
  return checkedAt(data, "senamhi_wfs_avisos");
}

function checkedAt(data, source) {
  const src = (data.sources || []).find((x) => x.source === source);
  return (src && src.last_success_utc) || data.generated_at_utc;
}

// Listas de avisos que el pipeline conserva sin confirmar: la última consulta volvió vacía y se repiten los
// avisos de la consulta anterior hasta una segunda respuesta (run.hold_warnings). Un latest.json anterior a
// esta marca no la trae y cuenta como confirmado.
const HELD = {
  hydro: { key: "hydro_warnings", source: "senamhi_wfs_avisos", what: "avisos de ríos" },
  weather: { key: "weather_warnings", source: "senamhi_api_avisos_meteo", what: "avisos del tiempo" },
};

// D77 (auditoría B4): si la consulta de avisos de ríos no responde, el pipeline conserva los de la última que respondió,
// sin plazo (run.fetch_hydro_warnings). Con 6 horas o más sin respuesta, a la hora de la corrida, esa lista deja de
// decirse como la de ahora: se dice como una sin confirmar, con la hora de la consulta que respondió (failed_since en
// pipeline/bulletin/text.py).
const FAILED_HOLD_MS = 6 * 3600e3;
function failedSince(data, kind) {
  const src = (data.sources || []).find((x) => x.source === HELD[kind].source);
  if (!src || src.ok !== false || !src.last_success_utc) return null;
  return Date.parse(data.generated_at_utc) - Date.parse(src.last_success_utc) >= FAILED_HOLD_MS ? src.last_success_utc : null;
}

// Hora de la última consulta que trajo avisos, si la lista está sin confirmar (o, la de ríos, sin respuesta hace 6 horas
// o más); si no, null.
function heldSince(data, kind) {
  const k = HELD[kind].key;
  if (data[`${k}_unconfirmed`] && data[`${k}_confirmed_utc`]) return data[`${k}_confirmed_utc`];
  return kind === "hydro" ? failedSince(data, kind) : null;
}

// «de las 16:57» si es de hoy; «del 9 dic a las 16:57» si no.
function ofTime(iso) {
  return atTime(iso).replace(/^a las/, "de las").replace(/^el /, "del ");
}

// Por qué la lista está sin confirmar: «La consulta de las 16:57 no trajo avisos de ríos» o, si no responde (D77),
// «SENAMHI no respondió a la consulta de avisos de ríos de las 16:20». who: « del observatorio». Texto plano.
function heldWhy(data, kind, who = "") {
  const k = HELD[kind].key;
  const src = (data.sources || []).find((x) => x.source === HELD[kind].source) || {};
  if (!data[`${k}_unconfirmed`] && src.last_attempt_utc) return `SENAMHI no respondió a la consulta${who} de ${HELD[kind].what} ${ofTime(src.last_attempt_utc)}`;
  return `La consulta${who} ${ofTime(checkedAt(data, HELD[kind].source))} no trajo ${HELD[kind].what}`;
}

// «La consulta de las 16:57 no trajo avisos de ríos; se muestran los de la consulta de las 15:57 hasta
// confirmarlo.» (one: «se muestra el de…»). Texto plano, o "" si la lista está confirmada.
function heldText(data, kind, one = false) {
  const since = heldSince(data, kind);
  if (!since) return "";
  return `${heldWhy(data, kind)}; se muestra${one ? " el" : "n los"} de la consulta ${ofTime(since)} hasta confirmarlo.`;
}

// «emitido el 8 dic a las 09:00», o "" si el aviso no trae la hora.
function issuedText(w) {
  return w.issued_utc ? `emitido el ${day(w.issued_utc)} a las ${hour(w.issued_utc)}` : "";
}

// « Sí tenía uno para La Ardilla (naranja), en el mismo río.» si hay avisos vigentes para otras estaciones
// del río de la estación; si no, "". HTML.
function sameRiverWarnings(s, data) {
  // Una estación con varios avisos (por ejemplo, naranja y amarillo) se nombra una vez, con el nivel mayor.
  const top = new Map();
  for (const w of data.hydro_warnings || []) {
    if (!w.level || w.status === "Próximo" || !riverOf(w) || plain(riverOf(w)) !== plain(s.river)) continue;
    const key = plain(stationLabel(w.station)), prev = top.get(key);
    if (!prev || (LEVEL_RANK[w.level] || 0) > (LEVEL_RANK[prev.level] || 0)) top.set(key, w);
  }
  const same = [...top.values()];
  if (!same.length) return "";
  return ` Sí tenía ${same.length === 1 ? "uno" : "avisos"} para ${listJoin(same.map((w) => `${esc(stationLabel(w.station))} (${esc(w.level)})`))}, en el mismo río.`;
}

// «Pasó el umbral rojo de SENAMHI. En la última consulta del observatorio (5 dic, 16:20), SENAMHI no tenía un
// aviso hidrológico vigente para esta estación. Ver avisos en senamhi.gob.pe». Con un aviso de nivel menor:
// «Pasó el umbral rojo de SENAMHI; el aviso vigente de SENAMHI para esta estación es naranja (N.° 1880, emitido
// el 9 dic a las 14:00).» Con la lista sin confirmar no se afirma lo que SENAMHI tiene ahora: se dice qué trajo
// cada consulta. HTML.
function noWarningHtml(s, data) {
  const link = ` <a href="${SENAMHI_HYDRO_URL}" rel="noopener">Ver avisos en senamhi.gob.pe</a>`;
  const since = heldSince(data, "hydro");
  const lower = lowerWarning(s, data);
  if (lower) {
    const what = `${esc(lower.level)} (N.° ${esc(lower.number)}${lower.issued_utc ? `, ${issuedText(lower)}` : ""})`;
    if (since) return `Pasó el umbral ${esc(s.status)} de SENAMHI; en la consulta del observatorio ${ofTime(since)}, el aviso vigente de SENAMHI para esta estación era ${what}. ${heldWhy(data, "hydro")}.${link}`;
    return `Pasó el umbral ${esc(s.status)} de SENAMHI; el aviso vigente de SENAMHI para esta estación es ${what}.${link}`;
  }
  if (since) return `Pasó el umbral ${esc(s.status)} de SENAMHI. ${heldWhy(data, "hydro", " del observatorio")}; en la ${ofTime(since)}, SENAMHI no tenía un aviso hidrológico vigente para esta estación.${sameRiverWarnings(s, data)}${link}`;
  return `Pasó el umbral ${esc(s.status)} de SENAMHI. En la última consulta del observatorio (${dayHour(warningsCheckedAt(data))}), SENAMHI no tenía un aviso hidrológico vigente para esta estación.${sameRiverWarnings(s, data)}${link}`;
}

// ---------- Confianza en el dato ----------
// Notas que da el pipeline sobre el dato de cada estación (flat_hours, pechp_ref, revised_72h). No cambian el
// estado ni el color, que son de SENAMHI. Un latest.json anterior no trae esos campos: no hay nota.

// Estación del Chira entre la presa de Poechos y el mar (segmento «Bajo Chira» de stations.yml): su caudal es el
// que descarga Poechos, que puede quedarse fijo horas.
const belowPoechos = (s) => s.river_id === "chira" && s.segment === "Bajo Chira";

// «El dato de SENAMHI casi no cambia desde el 9 dic a las 18:00 (17 h, entre 1 140,7 y 1 145,9 m³/s). Puede ser
// una falla del sensor o un caudal que de verdad se mantiene: compárelo con las estaciones vecinas. El PECHP
// midió 528,6 m³/s a las 07:00 del 10 dic.» Las horas cuentan la del último dato. Solo si la estación tiene
// umbrales y su estado es amarillo, naranja o rojo: con caudales bajos y quietos el dato se repite seguido
// (Hacienda Barrios, Salitral, Lagartera) y la nota perdería valor. Texto para HTML, o "".
function flatNote(s) {
  if (!s.flat_hours || !s.time_local || !Array.isArray(s.flat_range)) return "";
  if (!hasThresholds(s) || !(LEVEL_RANK[s.status] > 0)) return "";
  const dec = s.unit === "m" ? 2 : 1;
  const u = `${NBSP}${unitLabel(s.unit)}`;
  const start = new Date(s.time_local).getTime() - (s.flat_hours - 1) * HOUR_MS;
  const since = day(start) === day(Date.now()) ? `desde las ${hour(start)}` : `desde el ${day(start)} a las ${hour(start)}`;
  const [lo, hi] = s.flat_range.map((v) => num(v, dec));
  const why = belowPoechos(s) ? "Puede ser una falla del sensor o una descarga constante de Poechos."
    : `Puede ser una falla del sensor o ${s.unit === "m" ? "una altura del agua" : "un caudal"} que de verdad se mantiene: compárelo con las estaciones vecinas.`;
  let text = `El dato de SENAMHI casi no cambia ${since} (${s.flat_hours}${NBSP}h, ${lo === hi ? `siempre ${lo}` : `entre ${lo} y ${hi}`}${u}). ${why}`;
  const ref = s.pechp_ref;
  if (ref && typeof ref.value === "number" && ref.time_local) text += ` El PECHP midió ${num(ref.value, dec)}${u} a las ${hour(ref.time_local)} del ${day(ref.time_local)}.`;
  return text;
}

// D84. Estación que SENAMHI dejó de publicar (gone_since: no está en su lista de estaciones hidrológicas; pasó con
// Tambogrande el 23-dic-2026) y lectura de las 07:00 del informe diario del PECHP en la misma estación (pechp_ref,
// Tambogrande y La Ardilla). Solo con la estación sin dato al día; la del PECHP, si es posterior al último dato de
// SENAMHI. pechp_fallback en pipeline/bulletin/text.py.
function pechpFallback(s, data) {
  const ref = s.pechp_ref;
  if (isLive(s, data) || !ref || typeof ref.value !== "number" || !ref.time_local) return null;
  if (s.value !== null && s.time_local && new Date(ref.time_local) <= new Date(s.time_local)) return null;
  return ref;
}

function isGone(s, data) {
  return Boolean(s.gone_since) && !isLive(s, data);
}

// D92 (a pedido de Luis, 26-dic-2026): el texto de la estación retirada, el mismo en todo el sitio (portada, ficha, Mi
// zona, Gráficos por río, Fuentes, rio.html) y en el boletín (gone_text en pipeline/bulletin/text.py): «SENAMHI la retiró
// de su monitoreo de caudal el 23 dic», sin punto final; "" si no está retirada. El día es el de gone_since en hora de
// Perú (para Tambogrande, fijo en pipeline/config/stations.yml). Antes decía «dejó de publicarla» y, en Fuentes, «desde
// la actualización del 25 dic, 10:51», que era cuando se estrenó la detección. Sin data (la lista de estaciones sin
// dato al día), no se mira si tiene dato al día.
function goneText(s, data = null) {
  if (!s || !s.gone_since || (data && !isGone(s, data))) return "";
  return `SENAMHI la retiró de su monitoreo de caudal el ${day(s.gone_since)}`;
}

// Para el titular y el boletín: «SENAMHI la retiró de su monitoreo de caudal el 23 dic; el PECHP midió 264 m³/s el 24
// dic a las 07:00», o "". offline_parts en pipeline/bulletin/text.py.
function offlineParts(s, data) {
  const ref = pechpFallback(s, data);
  return [goneText(s, data), ref ? `el PECHP midió ${val(ref.value, s.unit)} ${atTime(ref.time_local)}` : ""]
    .filter(Boolean).join("; ");
}

// « (SENAMHI la retiró de su monitoreo de caudal el 23 dic; …)», o "". offline_aside en pipeline/bulletin/text.py.
function offlineAside(s, data) {
  const text = offlineParts(s, data);
  return text ? ` (${text})` : "";
}

// El dato del PECHP frente a los umbrales de SENAMHI: «está sobre el amarillo de SENAMHI (500 m³/s)» o «el amarillo de
// SENAMHI es 500 m³/s»; "" sin umbrales.
function pechpLevel(v, s) {
  const th = s.thresholds || {};
  const top = ["red", "orange", "yellow"].find((k) => typeof th[k] === "number" && v >= th[k]);
  if (top) return `está sobre el ${TH_NAME[top]} de SENAMHI (${val(th[top], s.unit)})`;
  return typeof th.yellow === "number" ? `el amarillo de SENAMHI es ${val(th.yellow, s.unit)}` : "";
}

// Nota de la tarjeta y la ficha: «SENAMHI la retiró de su monitoreo de caudal el 23 dic. El informe diario del PECHP
// (Proyecto Especial Chira-Piura) da 264 m³/s el 24 dic a las 07:00, con un máximo de 274 m³/s en 24 horas; el amarillo
// de SENAMHI es 500 m³/s.» Texto para HTML, o "". D92: sin «(comprobado a las …)», como en las demás páginas.
function offlineNote(s, data) {
  const out = [];
  const gone = goneText(s, data);
  if (gone) out.push(`${gone}.`);
  // El dato que casi no cambia (flatNote) ya dice la lectura del PECHP: no se repite.
  const ref = flatNote(s) ? null : pechpFallback(s, data);
  if (ref) {
    const max = typeof ref.max_24h === "number" ? `, con un máximo de ${val(ref.max_24h, s.unit)} en 24 horas` : "";
    const level = pechpLevel(ref.value, s);
    out.push(`El informe diario del PECHP (Proyecto Especial Chira-Piura) da ${val(ref.value, s.unit)} ${atTime(ref.time_local)}${max}${level ? `; ${level}` : ""}.`);
  }
  return out.join(" ");
}

// «9 dic, de 04:00 a 21:00», «9 dic, 04:00» o «del 8 dic a las 23:00 al 9 dic a las 21:00».
function spanText(fromIso, toIso) {
  if (dayHour(fromIso) === dayHour(toIso)) return dayHour(fromIso);
  if (day(fromIso) === day(toIso)) return `${day(fromIso)}, de ${hour(fromIso)} a ${hour(toIso)}`;
  return `del ${day(fromIso)} a las ${hour(fromIso)} al ${day(toIso)} a las ${hour(toIso)}`;
}

// «SENAMHI corrigió 18 datos de las últimas 72 h (hasta 25 % más). Las cifras de aquí son las corregidas. Con
// la corrección, 18 horas pasaron de normal a amarillo (9 dic, de 04:00 a 21:00).» Texto para HTML, o "".
function revisedNote(s) {
  const r = s.revised_72h;
  if (!r) return "";
  const pct = typeof r.max_pct === "number" ? ` (${r.count === 1 ? "un" : "hasta"} ${num(Math.abs(r.max_pct))}${NBSP}% ${r.max_pct > 0 ? "más" : "menos"})` : "";
  let text = r.count
    ? `SENAMHI corrigió ${r.count === 1 ? "1 dato" : `${r.count} datos`} de las últimas 72${NBSP}h${pct}. Las cifras de aquí son las corregidas.`
    : `SENAMHI corrigió datos de las últimas 72${NBSP}h. Las cifras de aquí son las corregidas.`;
  const changes = (r.status_changes || []).map((c) => `${c.hours === 1 ? "1 hora pasó" : `${c.hours} horas pasaron`} de ${esc(c.before)} a ${esc(c.after)} (${spanText(c.first_local, c.last_local)})`);
  if (changes.length) text += ` Con la corrección, ${listJoin(changes)}.`;
  return text;
}

// Las notas de la estación (la de D84, si SENAMHI la dejó de publicar o hay dato del PECHP), cada una en su recuadro, para la ficha de la estación y las demás páginas
// (data queda en la firma, como en las demás reglas de estación). HTML, o "" si no hay nada que decir.
function dataNotesHtml(s, data) {
  return [offlineNote(s, data), flatNote(s), revisedNote(s)].filter(Boolean)
    .map((t) => `<div class="note datanote">${icon("circle-alert", "s")}<p>${t}</p></div>`).join("");
}

// Valor diario de SENAMHI del año anterior (contexto diario, `daily`), para «Para comparar»: [rótulo, valor,
// detalle] o null. Es el del día en que se guardó el contexto (daily.date): «Mismo día del año anterior» solo si
// ese día es hoy; si no, «7 dic de 2025».
function previousYearRef(daily) {
  if (!daily || typeof daily.previous_year !== "number" || !daily.date) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  if (daily.date === today) return ["Mismo día del año anterior", daily.previous_year, "valor diario de SENAMHI"];
  return [`${dateLabel(daily.date)} de ${Number(daily.date.slice(0, 4)) - 1}`, daily.previous_year, "valor diario de SENAMHI del año anterior"];
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// «A», «A y B», «A, B y C».
function listJoin(items) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

// «Puente Ñácara (Chulucanas)», «Hacienda Barrios (río Bigote, Morropón)», «Tambogrande».
function where(s) {
  const place = String(s.place || "").replace(/^(Ciudad|Río|Frontera)\b/, (w) => w.toLowerCase());
  if (!place || place === s.name) return s.name;
  if (place.startsWith(s.name)) return place;
  return `${s.name} (${place.replace(/\s*\((.*)\)$/, ", $1")})`;
}

// Solo enlaces web seguros o teléfonos: los href vienen de archivos de configuración.
function safeUrl(url) {
  return /^(https:|tel:)/i.test(String(url || "")) ? esc(url) : "#";
}

// Fechas en texto de SENAMHI ("lunes, 30 de noviembre de 2026 a las 00:00 horas") → "30 nov".
function senamhiDate(text) {
  const m = String(text || "").toLowerCase().match(/(\d{1,2}) de ([a-záéíóú]+)/);
  return m ? `${Number(m[1])} ${m[2].slice(0, 3).replace("sep", "set")}` : esc(text);
}

function warningLevel(name) {
  return { extrema: "extremo", fuerte: "fuerte", moderada: "moderado" }[String(name).toLowerCase()] || esc(String(name).toLowerCase());
}

function isRain(title) {
  return /PRECIPITACI|LLUVIA|TORMENTA|CHUBASCO/i.test(title);
}

// ---------- ¿Mucha o poca lluvia? ----------

// Calificación de SENAMHI de la lluvia de un día en su estación (Nota Técnica 001-SENAMHI-DGM-2014): compara
// con los días con lluvia de esa misma estación. Lluvioso, sobre su percentil 90; muy lluvioso, sobre el 95;
// extremadamente lluvioso, sobre el 99. Por debajo del 90, SENAMHI no la califica. Mismos milímetros pueden
// ser poco en la sierra y mucho en la costa.
const RAIN_CLASSES = [
  { level: 0, cls: "rc0", label: "Sin calificación", of100: null },
  { level: 1, cls: "rc1", label: "Día lluvioso", of100: 10 },
  { level: 2, cls: "rc2", label: "Día muy lluvioso", of100: 5 },
  { level: 3, cls: "rc3", label: "Día extremadamente lluvioso", of100: 1 },
];
const RAIN_CLASS_SOURCE = "https://www.senamhi.gob.pe/load/file/01402SENA-6.pdf";

// Clase de una estación de la lluvia diaria ({ value_mm, extreme, extreme_level }); null si no llovió. Si el
// dato trae el texto sin el nivel, se lee del texto.
function rainClass(s) {
  if (!(s && s.value_mm > 0)) return null;
  let level = Number(s.extreme_level) || 0;
  if (!level && s.extreme) {
    const t = plain(s.extreme);
    level = t.includes("EXTREMADAMENTE") ? 3 : t.includes("MUY") ? 2 : t.includes("LLUVIOSO") ? 1 : 0;
  }
  return RAIN_CLASSES[Math.max(0, Math.min(3, level))];
}

// «solo 5 de cada 100 días con lluvia allí llegan a tanto» (texto plano); "" sin calificación.
function rainClassMeaning(c) {
  return c && c.of100 ? `solo ${c.of100} de cada 100 días con lluvia allí llega${c.of100 === 1 ? "" : "n"} a tanto` : "";
}

// Intensidad de la lluvia en una hora con la escala de AEMET (Manual de uso de términos meteorológicos, 2023,
// pp. 20-21): débil hasta 2 mm, moderada hasta 15, fuerte hasta 30, muy fuerte hasta 60 y torrencial más.
// SENAMHI no publica una escala por hora. "" si no llovió o no hay dato. D82: las tarjetas y el boletín dicen solo los mm
// («fuerte» chocaba con el nivel 3 de los avisos); la escala queda en el glosario (#intensidad).
const RAIN_INTENSITY = [[2, "débil"], [15, "moderada"], [30, "fuerte"], [60, "muy fuerte"], [Infinity, "torrencial"]];
const RAIN_INTENSITY_SOURCE = "https://www.aemet.es/documentos/es/eltiempo/prediccion/comun/Manualdeterminosmeteorologicos.pdf";

function rainIntensity(mm) {
  if (!(typeof mm === "number" && mm > 0)) return "";
  return RAIN_INTENSITY.find(([max]) => mm <= max)[1];
}

function sentenceCase(text) {
  const t = String(text || "");
  return t.charAt(0) + t.slice(1).toLowerCase();
}

// «ALTO DE POCLUS» → «Alto de Poclus». «de», «del» y «y» van en minúscula salvo al comienzo.
function titleCase(text) {
  return String(text || "").toLowerCase()
    .replace(/(^|[\s.])([a-záéíóúñ])/g, (m, pre, ch) => pre + ch.toUpperCase())
    .replace(/ (De|Del|Y)(?= )/g, (m, w) => " " + w.toLowerCase());
}

// Río de un aviso hidrológico, desde su título: «… DEL RÍO CHIRA - ESTACIÓN …» → «Chira».
function riverOf(w) {
  const m = String(w.title || "").match(/R[IÍ]O\s+([A-ZÁÉÍÓÚÑ]+)/i);
  return m ? titleCase(m[1]) : "";
}

function stationLabel(name) {
  return titleCase(name).replace(/^Pte\.? /, "Puente ");
}

const plain = (text) => String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

function seriesOf(station) {
  // Las horas de la serie vienen en hora de Lima sin zona: se agrega el desfase fijo de Lima (−05:00).
  return (station.series_72h || []).map(([t, v]) => [new Date(t + ":00-05:00").getTime(), v]);
}

// Eguiguren (SENAMHI) y Sánchez Cerro (PECHP) están en el mismo tramo urbano del río.
const isCity = (l) => l.to_code === CITY || /Sánchez Cerro|ciudad de Piura/i.test(l.to_name);

function window72() {
  const tMax = Date.now();
  return { tMin: tMax - 72 * HOUR_MS, tMax };
}

// ---------- Bajo Piura y llegada a la ciudad ----------

// Si en las últimas 36 h pasó una crecida por la estación (pico de 300 m³/s o más, un 20 % sobre el
// caudal de ahora), esa agua todavía puede estar en camino a la ciudad. Devuelve las horas desde el pico.
function passedPeak(s) {
  if (!s.peak_72h || s.peak_72h.value < 300 || s.peak_72h.value < 1.2 * (s.value || 0)) return null;
  const hours = (s.downstream || []).filter(isCity).map((l) => l.hours_max || 0);
  const since = (Date.now() - new Date(s.peak_72h.time_local).getTime()) / HOUR_MS;
  return since <= Math.min(36, hours.length ? Math.max(...hours) : 36) ? Math.round(since) : null;
}

// Lo que le importa al Bajo Piura, en una línea: qué viene de aguas arriba y, si el caudal sube, cuándo
// llegaría a la ciudad. Además de la tendencia, se mira si en las últimas 36 h pasó una crecida por
// Ñácara o Tambogrande que todavía puede estar en camino. Devuelve texto plano. D88: con short, la versión corta de la
// fila del Piura en la portada (qué pasa, la ventana de llegada y «(estimación)», sin la base ni el motivo del corte); el
// boletín, WhatsApp, la imagen y el titular siguen con la larga.
function bajoSummary(by, data, short = false) {
  const up = UPSTREAM.map((c) => by[c]).filter(Boolean);
  const ok = up.filter((s) => isLive(s, data));
  const names = (list) => list.map((s) => s.name).join(" y ");
  // Un último dato en color cuenta como si la estación siguiera sobre el umbral, con su hora.
  const high = up.filter((s) => toneOf(s, data) !== "none" && s.status !== "normal");
  const rising = ok.filter((s) => TREND_RISES.includes(s.trend.label));
  // Una estación cortada mientras subía también cuenta, con su último dato.
  const risingOld = up.filter((s) => !isLive(s, data) && !high.includes(s) && s.value !== null && !oldExpired(s) && TREND_RISES.includes(lastTrend(s)));
  const noData = up.filter((s) => !isLive(s, data) && !high.includes(s) && !risingOld.includes(s));
  // Revisión de D84: con el motivo y el dato del PECHP también si la estación sigue en color o subía (offlineParts).
  const since = (s) => {
    if (short) return ` (último dato ${atTime(s.time_local)})`;
    const off = offlineParts(s, data);
    return ` (último dato ${atTime(s.time_local)}; sin dato desde entonces${off ? `; ${off}` : ""})`;
  };
  const level = (s) => `${s.name} en ${STATUS[s.status].label.toLowerCase()}${isLive(s, data) ? "" : since(s)}`;
  // «el caudal sube en …» y, con la tendencia compuesta (D76), «el caudal subió y ahora baja en …».
  const verb = { subiendo: "sube", "subió y ahora baja": "subió y ahora baja", "bajó y ahora sube": "bajó y ahora sube" };
  const oldVerb = { subiendo: "subía", "subió y ahora baja": "subió y después bajaba", "bajó y ahora sube": "bajó y después subía" };
  const what = high.length ? listJoin(high.map(level))
    : [...TREND_RISES.map((l) => rising.filter((s) => s.trend.label === l)).filter((g) => g.length).map((g) => `el caudal ${verb[g[0].trend.label]} en ${names(g)}`),
      ...risingOld.map((s) => `el caudal ${oldVerb[lastTrend(s)]} en ${s.name}${since(s)}`)].join("; ");
  const movingUp = up.filter((s) => arrival(s, data).moving);
  const moving = movingUp.map((s) => arrival(s, data));
  if (moving.length) {
    const first = Math.min(...moving.map((a) => a.from));
    const last = Math.max(...moving.map((a) => a.to));
    // En la corta, la hora del último dato ya va en «what» (since): sin «con el último dato».
    if (short) return `${what}; llegaría a la ciudad ${windowShort(first, last)} (estimación).`;
    return `${what}. Esa agua llegaría a la ciudad ${windowText(first, last)} (estimación del observatorio${moving.some((a) => a.old) ? " con el último dato" : ""}${arrivalBasis(movingUp)}).`;
  }
  // Revisión de D82: una subida chica (bajo la mitad del amarillo, bigEnough) no da hora de llegada: se dice por qué.
  const small = !high.length && [...rising, ...risingOld].every((s) => !bigEnough(s));
  if (high.length || rising.length || risingOld.length) return `${what}${small ? ", lejos del amarillo de SENAMHI" : ""}.`;
  const onTheWay = ok.filter((s) => passedPeak(s) !== null);
  if (onTheWay.length && short) return `${onTheWay.map((s) => `por ${s.name} pasó una crecida hace ${passedPeak(s)} h (máximo de ${val(s.peak_72h.value, s.unit)})`).join("; ")}; esa agua puede estar en camino a la ciudad (estimación).`;
  // Con dos estaciones son dos oraciones: la segunda empieza con mayúscula.
  if (onTheWay.length) return onTheWay.map((s, i) => `${i ? "Por" : "por"} ${s.name} pasó una crecida hace ${passedPeak(s)} h (máximo de ${val(s.peak_72h.value, s.unit)}). Esa agua puede estar en camino a la ciudad (estimación del observatorio).`).join(" ");
  // D84: con el motivo, si SENAMHI la dejó de publicar, y el dato del PECHP (offlineAside).
  if (noData.length) return `sin dato reciente de ${noData.map((s) => `${s.name}${offlineAside(s, data)}`).join(" y ")}.`;
  return `aguas arriba (${names(up).replace(/Puente /g, "")}), caudal normal y sin subir.`;
}

// Aguas arriba sin nada que decir, el último caso de bajoSummary: Ñácara y Tambogrande con dato al día, sin
// color, sin subir y sin una crecida reciente que pueda estar en camino. Con esto y el cauce principal bajo los
// umbrales, el titular de la portada dice solo que los ríos están por debajo de los umbrales.
function upstreamQuiet(by, data) {
  const up = UPSTREAM.map((c) => by[c]).filter(Boolean);
  return up.length > 0 && up.every((s) => isLive(s, data) && !(toneOf(s, data) !== "none" && s.status !== "normal")
    && !TREND_RISES.includes(s.trend.label) && passedPeak(s) === null);
}

// Base de la hora de llegada, para el paréntesis «(estimación del observatorio: …)»: la frase corta de cada tramo
// hacia la ciudad (basis en transit.yml, que llega en latest.json). Con dos estaciones, una frase por estación.
// "" si el latest.json no la trae (los anteriores al 13-dic-2026).
function arrivalBasis(list) {
  const parts = list.map((s) => [s.name, ((s.downstream || []).find((l) => isCity(l) && l.basis) || {}).basis]).filter(([, b]) => b);
  if (parts.length === 1) return `: ${parts[0][1]}`;
  return parts.map(([name, b]) => `. Desde ${name}: ${b}`).join("");
}

// El río en la ciudad sin novedad: sin la estación, o sin color (normal o sin umbral) y sin subir.
function cityCalm(city, data) {
  return !city || (!(toneOf(city, data) !== "none" && city.status !== "normal") && !(isLive(city, data) && city.trend && TREND_RISES.includes(city.trend.label)));
}

// Veredicto de la página Bajo Piura, en HTML. Si lo de aguas arriba no trae nada (upstreamQuiet: Ñácara y Tambogrande
// al día, sin color, sin subir y sin una crecida reciente en camino) y el río en la ciudad tampoco está en color ni
// subiendo, «Por ahora no viene una crecida por el río.», sin nombres de estaciones. Si no, la frase de bajoSummary
// («Hacia el Bajo Piura: …», con su llegada y su base), la misma del titular de la portada. bajoSummary (la versión larga) no cambia: la
// usan el titular y la paridad con el boletín (D57). Con un aviso de lluvias que hoy marca algún distrito del Bajo Piura
// (bajoRainClause, D80; antes, cualquier aviso de nivel fuerte o más en el país), se agrega en negrita. rain (Mi zona,
// D62): la frase del aviso de lluvias del distrito del lugar («rige un aviso de lluvias de nivel extremo hasta el 17 dic»,
// HTML ya escapado, o "") en lugar de la de bajoRainClause. D88: bajoSummary tiene una versión corta (short) para la fila
// del Piura en la portada; aquí va la larga, la de siempre.
function bajoVerdict(data, rain) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  if (rain === undefined) rain = bajoRainClause(data);
  if (upstreamQuiet(by, data) && cityCalm(by[CITY], data)) {
    return `Por ahora no viene una crecida por el río.${rain ? ` <strong>Pero ${rain}:</strong> la lluvia puede inundar calles y drenes aunque el río siga normal.` : ""}`;
  }
  return `Hacia el Bajo Piura: ${esc(bajoSummary(by, data))}${rain ? ` <strong>Además, ${rain}.</strong>` : ""}`;
}

// «Estable · +8 m³/s en 6 h»: la palabra de la tendencia y el cambio con su signo y su unidad en 6 horas (o en 3, si
// falta el dato de hace 6), el mismo cambio con el que el pipeline eligió la palabra (D09). Solo la palabra si no
// hay cambio; "" sin tendencia.
function trendText(s) {
  const t = s.trend || {};
  if (!t.label) return "";
  const word = TREND_WORD[t.label] || capitalize(t.label);
  const has = (v) => v !== null && v !== undefined;
  const ref = has(t.delta_6h) ? [t.delta_6h, 6] : has(t.delta_3h) ? [t.delta_3h, 3] : null;
  return ref ? `${word} · ${signed(ref[0], s.unit)} en ${ref[1]}${NBSP}h${trendRecent(s)}` : word;
}

// Con la tendencia compuesta (D76), el cambio de 3 h que la explica: «, −15 m³/s en 3 h»; si no, "".
function trendRecent(s) {
  const t = s.trend || {};
  return /ahora/.test(t.label || "") && t.delta_3h !== null && t.delta_3h !== undefined ? `, ${signed(t.delta_3h, s.unit)} en 3${NBSP}h` : "";
}

// D88: la corta, para la fila del Piura en la portada: «el 26 dic, de 03:00 a 09:00» o «del 26 dic, 03:00, al 27 dic, 03:00».
function windowShort(fromIso, toIso) {
  if (day(fromIso) === day(toIso)) return `el ${day(fromIso)}, de ${hour(fromIso)} a ${hour(toIso)}`;
  return `del ${day(fromIso)}, ${hour(fromIso)}, al ${day(toIso)}, ${hour(toIso)}`;
}

function windowText(fromIso, toIso) {
  if (day(fromIso) === day(toIso)) return `el ${day(fromIso)}, entre las ${hour(fromIso)} y las ${hour(toIso)}`;
  return `entre el ${day(fromIso)} a las ${hour(fromIso)} y el ${day(toIso)} a las ${hour(toIso)}`;
}

// Llegada estimada a la ciudad: solo si la estación está sobre un umbral o subiendo. Con dato al día,
// es la hora que calcula el pipeline. Si la estación se cortó, se calcula aquí desde la hora de su último
// dato con los mismos tiempos de tránsito (transit.yml, que llegan en latest.json): «estimación con el
// último dato». Devuelve la ventana en milisegundos (from, to).
// D82: una subida chica no da hora de llegada (diagnóstico de usabilidad, punto 14): en normal, la estación tiene que
// estar desde la mitad de su umbral amarillo (ARRIVAL_FROM). Sin umbral, cuenta cualquier subida. arrival_from en
// pipeline/bulletin/text.py.
const ARRIVAL_FROM = 0.5;
function bigEnough(s) {
  const y = (s.thresholds || {}).yellow;
  return typeof y !== "number" || s.value >= ARRIVAL_FROM * y;
}

function arrival(s, data) {
  const live = isLive(s, data);
  if (s.value === null || !s.time_local) return { text: "Sin dato", moving: false };
  const links = (s.downstream || []).filter((l) => isCity(l) && typeof l.hours_min === "number" && typeof l.hours_max === "number");
  const trend = live ? s.trend.label : lastTrend(s);
  const moving = (hasThresholds(s) && LEVEL_RANK[s.status] > 0) || (TREND_RISES.includes(trend) && bigEnough(s));
  if (!moving || !links.length) return { text: live ? "Sin subida ahora" : "Sin dato reciente", moving: false };
  // Una estación cortada hace 24 horas o más, o cuya ventana ya terminó, no da hora de llegada (D49).
  if (!live && oldExpired(s)) return { text: "Sin dato reciente", moving: false, passed: travelWindow(s).to < Date.now(), old: true };
  const t0 = new Date(s.time_local).getTime();
  const from = Math.min(...links.map((l) => (live && l.eta_from_local ? new Date(l.eta_from_local).getTime() : t0 + l.hours_min * HOUR_MS)));
  const to = Math.max(...links.map((l) => (live && l.eta_to_local ? new Date(l.eta_to_local).getTime() : t0 + l.hours_max * HOUR_MS)));
  if (to < Date.now()) return { text: "La hora estimada ya pasó", moving: false, passed: true, old: !live };
  return { text: windowText(from, to), moving: true, from, to, old: !live };
}

// Porcentaje del umbral siguiente, redondeado (95 de 600 es 16 %, D72); por debajo del umbral, como mucho 99 %: 899 de
// 900 no es «100 %» de un umbral que todavía no pasó.
function pctOf(p) {
  return Math.min(99, Math.round(p));
}

// «Está al 60 % del umbral amarillo, 900 m³/s.» o «Está sobre el umbral rojo, 1 900 m³/s.»
function thresholdText(s) {
  if (s.status === "rojo" && s.thresholds.red !== null) return `sobre el umbral rojo, ${val(s.thresholds.red, s.unit)}`;
  if (s.next_threshold && s.pct_next !== null) return `${num(pctOf(s.pct_next))}${NBSP}% del umbral ${TH_NAME[s.next_threshold]}, ${val(s.thresholds[s.next_threshold], s.unit)}`;
  return "";
}

// ---------- Tarjetas de las estaciones: Bajo Piura (D58) y Mi zona (D62); estaban en app.js ----------

// Aviso hidrológico de SENAMHI de la estación, con enlace a Avisos («Aviso SENAMHI N.° 1891: naranja») y, si
// pasó un umbral sin un aviso que lo confirme, la nota de comun.js (overWithoutWarning, noWarningHtml). HTML o "".
function warningNote(s, data) {
  const w = warningFor(s, data);
  const parts = [];
  if (w) parts.push(`<a href="avisos.html">Aviso SENAMHI N.° ${esc(w.number)}: ${esc(w.level)}${w.status === "Próximo" ? " (próximo)" : ""}</a>`);
  if (overWithoutWarning(s, data)) parts.push(noWarningHtml(s, data));
  // Con la lista de avisos sin confirmar, el aviso se da con la consulta de la que viene (noWarningHtml ya lo dice).
  else if (w && heldSince(data, "hydro")) parts.push(esc(heldText(data, "hydro", true)));
  return parts.join(" ");
}

// Etiqueta del estado (ícono y palabra) para la píldora del mapa y las tarjetas de aguas arriba, solo en amarillo,
// naranja o rojo; con el último dato viejo, punteada, como stationPill. "" con estado normal o sin estado.
function alertBadge(s, data) {
  if (!(LEVEL_RANK[toneOf(s, data)] > 0)) return "";
  return chip(stateOf(s, data), ` bp-badge${isOldAlert(s, data) ? " chip-old" : ""}`);
}

// Tarjeta de una estación de aguas arriba (sobre el mapa en la computadora): nombre, «176 m³/s · normal · estable»
// con el ícono de la tendencia y el borde del color de su estado. En amarillo, naranja o rojo, todo el borde de ese
// color y la etiqueta del estado (alertBadge) en lugar de la palabra. withTime: la hora va en la tarjeta («dato de
// las 10:00») porque no es la misma para las dos. Sin dato al día: «sin dato reciente, último 253 m³/s a las 10:00»
// (D49: un último dato en color conserva el color y su etiqueta, con borde punteado).
function upstreamCard(s, data, withTime) {
  const tone = toneOf(s, data), old = isOldAlert(s, data), badge = alertBadge(s, data);
  let line;
  if (isLive(s, data)) {
    const trend = s.trend && s.trend.label ? `<span class="bp-sep"> · </span><span class="trend">${s.trend.label}${icon(TREND_ICON[s.trend.label], "s")}</span>` : "";
    line = `${val(s.value, s.unit)}${badge ? "" : ` · ${stateOf(s, data).label.toLowerCase()}`}${trend}`;
  } else if (s.value !== null && s.time_local) {
    // D80: si estaba normal, se dice.
    line = wasNormal(s) ? `sin dato reciente; ${atTime(s.time_local)} estaba normal, ${val(s.value, s.unit)}`
      : `sin dato reciente, último ${val(s.value, s.unit)} ${atTime(s.time_local)}`;
  } else {
    line = "sin dato en 72 horas";
  }
  // La hora va junto al nombre, como en el encabezado: una línea más por tarjeta tapaba pueblos del mapa.
  const time = withTime && isLive(s, data) ? `<span class="bp-sep"> · </span><span class="bp-chip-t">dato ${ofTime(s.time_local)}</span>` : "";
  return `<p class="bp-chip${badge ? " alert" : ""}${old ? " old" : ""}" data-tone="${tone}"><span><strong>${esc(s.name)}</strong>${time}</span>${badge}<span class="bp-chip-v">${line}</span></p>`;
}

// El río en una estación: caudal, estado, tendencia con su cambio, porcentaje del umbral siguiente y hora del dato y,
// debajo, note (HTML: qué es la estación para la página). Sin dato al día, sin porcentaje ni tendencia: «Sin dato
// reciente» con el último valor y su hora (D49). Es la tarjeta de la ciudad de Bajo Piura (cityCard, D58) y la del río
// de cada lugar en Mi zona (D62). name: el nombre que se usa si la estación no viene en el dato. withWarning: false si el
// aviso de SENAMHI de la estación va en otra parte (en Mi zona, en la tarjeta de avisos).
function stationCard(st, data, note, name = st ? st.name : "", withWarning = true) {
  const senamhi = `Consulte el <a href="${safeUrl((data.project || {}).senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>.`;
  const last = note ? `<p class="bp-small">${note}</p>` : "";
  if (!st || st.value === null) {
    const off = st ? offlineNote(st, data) : "";
    return `<p class="bp-small">Sin dato de ${esc(name)} en las últimas 72 horas. ${senamhi}</p>${off ? `<p class="bp-small">${off}</p>` : ""}${last}`;
  }
  // El aviso de SENAMHI de la estación y la nota del dato que casi no cambia, como en la portada.
  const notes = [offlineNote(st, data), flatNote(st), withWarning ? warningNote(st, data) : ""].filter(Boolean).map((n) => `<p class="bp-small">${n}</p>`).join("");
  if (!isLive(st, data)) {
    const ref = isOldAlert(st, data) ? thresholdText(st) : "";
    return `<p class="bp-big">${stationPill(st, data)}</p>
      <p class="bp-old">${lastData(st, data)} (${ago(st.time_local)}).${ref ? ` Estaba ${ref.startsWith("sobre") ? "" : "al "}${ref}.` : ""} ${senamhi}</p>${notes}${last}`;
  }
  const trend = trendText(st);
  const th = st.thresholds || {};
  let pct = null, ref = "";
  if (st.status === "rojo" && th.red !== null && th.red !== undefined) {
    pct = 100;
    ref = `sobre el umbral rojo (${val(th.red, st.unit)})`;
  } else if (st.next_threshold && typeof st.pct_next === "number") {
    pct = pctOf(st.pct_next);
    ref = `${num(pct)}${NBSP}% del umbral ${TH_NAME[st.next_threshold]} (${val(th[st.next_threshold], st.unit)})`;
  }
  const tone = toneOf(st, data);
  return `<p class="bp-big"><span class="num">${num(st.value, decimals(st.unit))}</span> <span class="unit">${unitLabel(st.unit)}</span> ${stationPill(st, data)}</p>
    ${trend ? `<p class="bp-trend">${icon(TREND_ICON[st.trend.label], "s")}${trend}</p>` : ""}
    ${pct !== null ? `<div class="bp-bar" data-tone="${tone}" aria-hidden="true"><span style="width: ${pct}%"></span></div>` : ""}
    <p class="bp-small">${ref ? `${ref} · ` : ""}<span class="nowrap">dato ${ofTime(st.time_local)}</span></p>${notes}${last}`;
}

// El río en la ciudad, en Bajo Piura: la última estación antes del Bajo Piura.
function cityCard(city, data) {
  return stationCard(city, data, "Es la última estación antes del Bajo Piura.", "Puente Eguiguren");
}

// Hora del dato de las estaciones de aguas arriba si es la misma para todas y todas están al día (va en el encabezado
// «Viene de aguas arriba · dato de las 08:00»); si no, null y cada tarjeta lleva la suya.
function upstreamTime(list, data) {
  const times = new Set(list.map((s) => (isLive(s, data) ? new Date(s.time_local).getTime() : NaN)));
  return list.length > 0 && list.every((s) => isLive(s, data)) && times.size === 1 ? list[0].time_local : null;
}

// Notas de las estaciones de aguas arriba (aviso de SENAMHI, dato que casi no cambia, último dato en color con el plazo
// vencido) y, si alguna trae agua hacia la ciudad, la aclaración de la hora de llegada. HTML, o "".
function upstreamNotesHtml(list, data) {
  const notes = list.map((s) => {
    // Un último dato en color cuyo plazo venció va en gris en su tarjeta; aquí, en qué color estaba (D49).
    const expired = isExpiredAlert(s, data) ? `${lastData(s, data)}.` : "";
    const text = [expired, offlineNote(s, data), flatNote(s), warningNote(s, data)].filter(Boolean).join(" ");
    return text ? `<p><strong>${esc(s.name)}:</strong> ${text}</p>` : "";
  }).join("");
  const moving = list.map((s) => arrival(s, data)).filter((a) => a.moving);
  const fromOld = moving.some((a) => a.old) ? " Para una estación sin dato reciente, se calcula desde la hora de su último dato." : "";
  const estimate = moving.length ? `<p class="muted"><span class="estimate">Estimación</span>La hora de llegada la calcula el observatorio con las crecidas de 2026.${fromOld} No es un pronóstico oficial. Si llueve en la ciudad, el río puede subir antes.</p>` : "";
  return notes + estimate;
}

// ---------- Grupos de estaciones ----------

// El cauce de cada río y, aparte, los afluentes del Piura en la sierra.
function riverGroups(data) {
  const byRiver = {};
  for (const s of data.stations) (byRiver[s.river_id] ||= []).push(s);
  const groups = [];
  for (const [rid, list] of Object.entries(byRiver)) {
    list.sort((a, b) => a.order - b.order);
    const context = !!(data.summary || []).find((r) => r.river_id === rid)?.context_only;
    if (rid === "piura") {
      groups.push({ id: "piura", rid, title: "Río Piura", list: list.filter((s) => s.key) });
      groups.push({ id: "afluentes", rid, title: "Afluentes del Piura en la sierra", list: list.filter((s) => !s.key) });
    } else {
      groups.push({ id: rid, rid, title: RIVER_NAME[rid] || list[0].river, list, context });
    }
  }
  return groups.filter((g) => g.list.length);
}

// Las 72 horas en la misma escala de tiempo para todas: una estación sin dato reciente termina antes. Con
// umbral amarillo, la escala parte de 0 y llega al mayor entre la serie y ese umbral, que va en línea
// punteada: así se ve la distancia real al umbral. Sin umbral amarillo, va del mínimo al máximo de la serie.
function sparkline(station, cls = "spark") {
  const { tMin, tMax } = window72();
  const pts = seriesOf(station).filter(([t, v]) => v !== null && t >= tMin);
  if (pts.length < 2) return "";
  const vs = pts.map(([, v]) => v);
  const yellow = (station.thresholds || {}).yellow;
  const withTh = yellow !== null && yellow !== undefined;
  let lo = withTh ? Math.min(0, ...vs) : Math.min(...vs), hi = withTh ? Math.max(yellow, ...vs) : Math.max(...vs);
  if (hi === lo) { hi += 1; lo -= 1; }
  const W = 120, H = 28;
  const y = (v) => (H - 3 - (v - lo) / (hi - lo) * (H - 6)).toFixed(1);
  const d = pts.map(([t, v], i) => `${i ? "L" : "M"}${((t - tMin) / (tMax - tMin) * W).toFixed(1)},${y(v)}`).join("");
  const th = withTh ? `<path class="th-line" d="M0,${y(yellow)}H${W}" vector-effect="non-scaling-stroke"/>` : "";
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${th}<path class="series c3" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}

// ---------- Titular de la portada (D52), también veredicto de Gráficos por río (D60) ----------

// Peor estación de un río según toneOf (cuenta un último dato en color mientras no venza su plazo, D49). A
// igual color, la que tiene dato al día y, entre ellas, la de más aguas abajo. null si ninguna pasa un umbral.
function worstStation(list, data) {
  const rank = (s) => LEVEL_RANK[toneOf(s, data)] || 0;
  const live = (s) => (isLive(s, data) ? 1 : 0);
  return list.filter((s) => rank(s) > 0).sort((a, b) => rank(b) - rank(a) || live(b) - live(a) || b.order - a.order)[0] || null;
}

// Titular del panel, armado solo con reglas que ya usa el sitio: una oración sobre lo que viene hacia el Bajo
// Piura (bajoSummary, con sus tiempos rotulados como estimación del observatorio), el estado de los ríos
// Piura y Chira en su cauce principal y la hora de la actualización. Un dato viejo se dice como viejo. Con todo
// normal (aguas arriba sin nada que decir y el cauce principal al día y bajo los umbrales), una sola oración.
// El boletín de WhatsApp lo arma con las mismas reglas (text.headline en pipeline/bulletin/text.py).
// Devuelve texto plano: { bajo, river, rain, time }; bajo y rain pueden ir vacíos. rain: la oración del aviso de lluvias
// que el boletín agrega al veredicto (D76); va en la portada, no en Gráficos por río.
// Estaciones de los ríos Piura y Chira (cauce y afluentes, con o sin umbral) sin dato al día. Es la misma lista para el
// total del veredicto y para la línea de Gráficos por río (D72): antes el aviso contaba solo las estaciones principales,
// el veredicto solo las que tienen umbral y la página todas, con Tumbes. Tumbes, solo de referencia, no cuenta. D76
// (auditoría C): también el resumen de estaciones de la portada (stationsText) y el boletín (text.headline).
function staleStations(data) {
  return piuraChiraStations(data).filter((s) => !isLive(s, data));
}

// Las estaciones de los ríos Piura y Chira, cauce y afluentes, con o sin umbral: de las que cuenta staleStations.
function piuraChiraStations(data) {
  return riverGroups(data).filter((g) => g.rid === "piura" || g.rid === "chira").flatMap((g) => g.list);
}

function headline(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  let bajo = `Hacia el Bajo Piura: ${bajoSummary(by, data)}`;
  const all = riverGroups(data).filter((g) => g.rid === "piura" || g.rid === "chira").flatMap((g) => g.list);
  const main = all.filter((s) => s.key);
  const rank = (s) => (s ? LEVEL_RANK[toneOf(s, data)] || 0 : 0);
  const since = (s) => (isLive(s, data) ? "" : ` ${atTime(s.time_local)}; sin dato desde entonces`);
  // Cauce principal. La ciudad va siempre que pase un umbral, aunque Ñácara o Tambogrande estén peor: esas
  // dos ya van, con su color, en la oración del Bajo Piura. En el Chira, su estación con el peor color.
  const clauses = [];
  const city = by[CITY];
  // D76 (auditoría A4): si Puente Eguiguren sube, con sus dos valores y horas (cityRise).
  const rise = cityRise(city, data);
  if (rank(city) > 0) clauses.push([rank(city), `Río Piura en la ciudad: ${city.status} en ${city.name}${since(city)}${rise ? ` y sube ${rise}` : ""}.`]);
  const chira = worstStation(main.filter((s) => s.river_id === "chira"), data);
  if (chira) clauses.push([rank(chira), `Río Chira: ${chira.status} en ${where(chira)}${since(chira)}.`]);
  const upstream = UPSTREAM.some((c) => rank(by[c]) > 0);
  // Un afluente en color se nombra aparte, y solo si el cauce principal no pasa ningún umbral.
  const trib = worstStation(all.filter((s) => !s.key), data);
  const tribText = trib ? ` Afluente del ${trib.river_id === "piura" ? "Piura" : "Chira"}: ${trib.status} en ${where(trib)}${since(trib)}.` : "";
  let river;
  if (clauses.length) river = clauses.sort((a, b) => b[0] - a[0]).map(([, t]) => t).join(" ");
  else if (upstream) river = "";
  else if (!all.some((s) => isLive(s, data))) river = staleRiversText(all, data) || "Ríos Piura y Chira: sin dato reciente de SENAMHI.";
  // D82: «el amarillo de SENAMHI» y no «umbral», que no es palabra de uso común (sigue en las tarjetas, con «Qué es»).
  else if (trib) river = `Ríos Piura y Chira: ninguna estación del cauce principal llega al amarillo de SENAMHI.${tribText}`;
  else if (all.filter(hasThresholds).every((s) => isLive(s, data))) {
    river = "Ríos Piura y Chira: ninguna estación llega al amarillo de SENAMHI.";
    if (upstreamQuiet(by, data)) [bajo, river] = ["", "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI."];
  } else {
    const n = staleStations(data).length;
    river = staleRiversText(all, data) || `Ríos Piura y Chira: las estaciones con umbral y dato al día están normales, por debajo del amarillo de SENAMHI; ${n === 1 ? "1 no tiene" : `${n} no tienen`} dato reciente.`;
  }
  if (rise && rank(city) === 0) river = [`Río Piura en la ciudad: sube en ${city.name}, ${rise}.`, river].filter(Boolean).join(" ");
  // D76 (auditoría A4): la oración del aviso de lluvias del boletín (verdict en pipeline/bulletin/text.py); desde D80, con
  // el nivel de los distritos de Piura y no el del aviso.
  const rain = piuraRainSentence(data);
  const gen = data.generated_at_utc;
  const lastIso = all.filter((s) => s.value !== null && s.time_local).map((s) => s.time_local)
    .sort((a, b) => new Date(a) - new Date(b)).pop();
  let time;
  // Con la actualización vieja, el recuadro de arriba ya dice que el sitio no se actualiza: aquí, solo la hora.
  if (isStale(gen, data)) time = `Última actualización ${atTime(gen)}, hora de Perú.`;
  else if (all.some((s) => isLive(s, data))) time = `Actualizado ${atTime(gen)}, hora de Perú.`;
  else if (lastIso) time = `Actualizado ${atTime(gen)}, hora de Perú, pero el último dato de SENAMHI es ${atTime(lastIso).replace(/^a las/, "de las").replace(/^el /, "del ")}.`;
  else time = `Actualizado ${atTime(gen)}, hora de Perú, pero SENAMHI no tiene datos de estos ríos en las últimas 72 horas.`;
  return { bajo, river, rain, time };
}

// D80: con estaciones sin dato al día y ninguna en color, lo que dijo el último dato, en pasado y con su hora: «Ríos Piura
// y Chira: normales en su último dato y sin subir. 10 de 12 estaciones no tienen dato después de las 07:00.» Antes:
// «ninguna estación con dato reciente sobre un umbral de SENAMHI; 10 sin dato reciente», que no decía si el río estaba
// bien. Solo si el último dato de cada estación con umbral era normal y hay dato de la ciudad y de Amotape; si no, ""
// (el titular dice lo de antes). «Y sin subir», solo si se conoce la tendencia de todas y ninguna subía (ni «subió y ahora
// baja»: esa agua sigue en camino); si una del cauce principal sin dato al día subía, su nombre («…, pero Puente
// Eguiguren subía»), salvo las de aguas arriba, que ya van en la oración del Bajo Piura. stale_rivers_text en
// pipeline/bulletin/text.py.
function staleRiversText(all, data) {
  const rated = all.filter((s) => hasThresholds(s) && s.value !== null);
  if (!rated.length || !rated.every((s) => s.status === "normal")) return "";
  if ([CITY, AMOTAPE].some((c) => !rated.some((s) => s.code === c))) return "";
  const stale = all.filter((s) => !isLive(s, data));
  const trend = (s) => (isLive(s, data) ? (s.trend || {}).label : lastTrend(s));
  const climbing = stale.filter((s) => s.key && s.value !== null && !UPSTREAM.includes(s.code) && TREND_UP_NOW.includes(trend(s))).map((s) => s.name);
  const calm = all.filter((s) => s.value !== null).every((s) => trend(s) && !TREND_RISES.includes(trend(s)));
  const how = climbing.length ? `, pero ${listJoin(climbing)} ${climbing.length === 1 ? "subía" : "subían"}` : calm ? " y sin subir" : "";
  const last = stale.filter((s) => s.value !== null && s.time_local).map((s) => s.time_local).sort((a, b) => new Date(a) - new Date(b)).pop();
  const who = stale.length === all.length ? "Ninguna estación tiene" : stale.length === 1 ? `${stale[0].name} no tiene`
    : `${stale.length} de ${all.length} estaciones no tienen`;
  const after = last ? `dato después ${atTime(last).replace(/^a las/, "de las").replace(/^el /, "del ")}` : "dato en 72 horas";
  return `Ríos Piura y Chira: normales en su último dato${how}. ${who} ${after}.`;
}

// La subida del río en la ciudad para el titular (D76, auditoría A4): con dato al día y la tendencia que sube ahora,
// «de 350 m³/s a las 08:00 a 420 m³/s a las 14:00»: el valor de hace 6 h (o de hace 3 h, si falta, o si bajó y ahora
// sube) y el último. "" si no sube. city_rise en pipeline/bulletin/text.py.
function cityRise(city, data) {
  if (!city || !isLive(city, data) || !city.trend || !TREND_UP_NOW.includes(city.trend.label)) return "";
  const t = city.trend;
  const [d, h] = t.label === "subiendo" && t.delta_6h !== null && t.delta_6h !== undefined ? [t.delta_6h, 6] : [t.delta_3h, 3];
  if (d === null || d === undefined) return "";
  const t0 = new Date(city.time_local).getTime();
  return `de ${val(city.value - d, city.unit)} ${atTime(new Date(t0 - h * HOUR_MS).toISOString())} a ${val(city.value, city.unit)} ${atTime(city.time_local)}`;
}

// ---------- Línea de actualización, «EN VIVO» y aviso de lluvias ----------

// «Actualizado hace 20 min · 5 dic, 12:20, hora de Perú · datos provisionales de SENAMHI». Es la única
// explicación de la hora en cada página: va en la línea bajo la barra superior, en todos los anchos (cada
// elemento con data-updated). Cada parte va en un bloque (.nw) y el separador queda pegado a la parte
// anterior, para que en el celular la línea se parta entre partes y no a mitad de una.
function renderHeader(data, fromCache) {
  const gen = data.generated_at_utc;
  // En el celular va la versión corta, en un renglón: «16:20, hora de Perú · actualizado hace 40 min».
  const today = day(gen) === day(new Date().toISOString());
  let html = `<span class="nw upd-long">Actualizado ${ago(gen)} · ${dayHour(gen)}, hora de Perú</span>`
    + `<span class="nw upd-short">${today ? hour(gen) : dayHour(gen)}, hora de Perú · actualizado ${ago(gen)}</span>`;
  // Cada parte lleva su separador adentro, para poder ocultarla sin dejar un «·» suelto.
  // Una parte más ancha que un celular de 360 px no va en un bloque (nw): se parte como el resto del texto.
  const more = (text, cls = "", nw = true) => { html += `<span class="${cls}">${NBSP}· <span${nw ? ' class="nw"' : ""}>${text}</span></span>`; };
  more("datos provisionales de SENAMHI", "upd-prov");
  // Con la copia guardada: mientras se descarga, que se buscan datos nuevos; que falló, solo si falló.
  if (fromCache) {
    if (state.searching) more("buscando datos nuevos…");
    else more("no se pudo actualizar: se muestran los últimos datos guardados en este teléfono", "", false);
  }
  // Una fuente caída no merece un recuadro: si eso deja un dato atrasado, lo avisa el recuadro de abajo.
  // Una fuente que respondió sin datos nuevos (las series de SENAMHI, run.py) queda marcada como falla con la
  // hora de su respuesta: se dice aparte, porque sí respondió.
  const failed = (data.sources || []).filter((s) => !s.ok);
  const stalled = failed.filter((s) => s.last_success_utc && s.last_success_utc === s.last_attempt_utc).length;
  const silent = failed.length - stalled;
  if (silent) more(`${silent === 1 ? "1 fuente no respondió" : `${silent} fuentes no respondieron`} (<a href="estado.html">ver</a>)`);
  if (stalled) more(`SENAMHI respondió sin datos nuevos de caudal (<a href="estado.html">ver</a>)`);
  document.querySelectorAll("[data-updated]").forEach((el) => { el.innerHTML = html; });
  renderLive(data, fromCache);

  renderStaleStations(data);
  if (!$("stale")) return;
  // Sin #stale-st (Fuentes y actualización), las estaciones van aquí, con el criterio de staleStations (D76, C3).
  const stale = staleStations(data);
  const senamhi = `<a href="${safeUrl((data.project || {}).senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>`;
  let msg = "";
  if (isStale(gen, data)) {
    msg = `${icon("circle-alert")}<span>${staleUpdateText(data, senamhi)}</span>`;
  } else if ($("stale").dataset.scope === "update" || $("stale-st")) {
    // Gráficos por río (D72): las estaciones sin dato reciente van en su propia línea, bajo el veredicto. Lluvia,
    // Quebradas (D76) y Avisos (D80): el caudal no es su tema; el recuadro sale solo con la actualización vieja. Las
    // páginas con #stale-st dicen las estaciones abajo, debajo del veredicto (renderStaleStations).
  } else if (stale.length) {
    msg = staleListHtml(stale, piuraChiraStations(data).length);
  }
  $("stale").hidden = !msg;
  // role="alert": solo se reescribe si el texto cambió, para que no se anuncie en cada refresco.
  if (state.staleMsg !== msg) {
    state.staleMsg = msg;
    $("stale").innerHTML = msg;
  }
}

// D80: el recuadro de la actualización vieja dice qué hacer mientras tanto. Antes: «Datos desactualizados: la última
// actualización fue hace 9 h. Consulte el Observatorio SENAMHI.» Pasa casi todas las noches (el laptop que sube los
// datos se suspende) y cuando SENAMHI se demora. Con el último dato del río en la ciudad, en pasado y con su hora. Sin
// «hace 9 h», que ya va en la línea de la hora: el recuadro es role="alert" y se anunciaría de nuevo en cada refresco.
function staleUpdateText(data, senamhi) {
  const gen = data.generated_at_utc;
  const city = data.stations.find((s) => s.code === CITY);
  let last = "";
  if (city && city.value !== null && city.time_local) {
    const how = hasThresholds(city) && STATUS[city.status] ? (city.status === "normal" ? "estaba normal" : `estaba en ${city.status}`) : `era de ${val(city.value, city.unit)}`;
    last = ` El último dato del río Piura en la ciudad, ${atTime(city.time_local).replace(/^a las/, "de las").replace(/^el /, "del ")}, ${how}.`;
  }
  return `Este sitio no se actualiza desde ${atTime(gen).replace(/^a las/, "las")}; pasa a veces, sobre todo de noche.${last} `
    + `Si llueve fuerte donde usted está, no espere a este sitio: siga lo que diga su municipalidad. Emergencias: 115. `
    + `Dato al día de los ríos: ${senamhi}.`;
}

// D80: las estaciones sin dato al día en una línea. Hasta tres, con la hora de su último dato: «Sin dato nuevo de Puente
// Ñácara (último: 06:00) y Tambogrande (último: 07:00).» Más de tres, cuántas y, plegadas, cuáles: antes eran diez
// nombres con «último dato hace 4 h 1 min» que llenaban la primera pantalla del celular. HTML con su ícono.
function staleListHtml(list, total) {
  // D84: «Tambogrande (SENAMHI la retiró de su monitoreo de caudal el 23 dic; ningún dato en 72 horas)» (goneText, D92).
  // La lista es de estaciones sin dato al día.
  const when = (s) => (s.gone_since ? `${goneText(s)}; ` : "") + (!s.time_local || s.value === null ? "ningún dato en 72 horas"
    : `último: ${day(s.time_local) === day(Date.now()) ? hour(s.time_local) : dayHour(s.time_local)}`);
  const names = listJoin(list.map((s) => `${esc(s.name)} (${when(s)})`));
  if (list.length <= 3) return `${icon("circle-alert")}<span>Sin dato nuevo de ${names}.</span>`;
  return `<details class="st-more"><summary>${icon("circle-alert")}<span>Estaciones sin dato nuevo: ${list.length} de ${total}. `
    + `<span class="st-link"><span class="st-show">Ver cuáles</span><span class="st-hide">Ocultar</span></span></span></summary><p>${names}.</p></details>`;
}

// D76 (auditoría C2 y C3): el aviso de estaciones sin dato va debajo del veredicto (#stale-st) y solo con las estaciones
// que importan en esa página: las de data-stations (códigos separados por espacios: Bajo Piura, las de aguas arriba y
// la ciudad; Mi zona, la del lugar y las de aguas arriba, mzStaleScope; la portada, desde D87, Eguiguren y Simón
// Rodríguez) o, sin esa lista, las de staleStations, las mismas que cuentan el titular, el resumen de estaciones y Gráficos por río. Arriba (#stale) queda
// solo la actualización vieja; con ella, este aviso no sale: ya lo dice el de arriba. D80: en una línea (staleListHtml).
function renderStaleStations(data) {
  const box = $("stale-st");
  if (!box) return;
  const codes = (box.dataset.stations || "").split(/\s+/).filter(Boolean);
  // Sin dato reciente es lo que no está al día (isLive), el criterio de staleStations.
  const list = codes.length ? data.stations.filter((s) => codes.includes(s.code) && !isLive(s, data)) : staleStations(data);
  const total = codes.length ? data.stations.filter((s) => codes.includes(s.code)).length : piuraChiraStations(data).length;
  const msg = isStale(data.generated_at_utc, data) || !list.length ? "" : staleListHtml(list, total);
  box.hidden = !msg;
  // El texto con la hora no cambia en cada refresco (antes, «hace 4 h 1 min»): el desplegable abierto se queda abierto.
  if (box.dataset.msg !== msg) {
    box.dataset.msg = msg;
    box.innerHTML = msg;
  }
}

// «EN VIVO» con pulso solo si la última actualización tiene menos de 3 horas (principio 1), viene de la
// red y alguna estación principal tiene dato al día. Si no, en gris: «DATO GUARDADO» si es la copia del
// teléfono; «SIN DATO RECIENTE» en los demás casos.
function renderLive(data, fromCache) {
  const tag = $("live-tag");
  if (!tag) return;
  const old = isStale(data.generated_at_utc, data) || !!fromCache || !data.stations.some((s) => s.key && isLive(s, data));
  tag.hidden = false;
  tag.removeAttribute("aria-hidden");
  tag.classList.toggle("is-old", old);
  tag.classList.remove("sk");
  tag.innerHTML = `<span class="pulse" aria-hidden="true"></span>${!old ? "EN VIVO" : fromCache ? "DATO GUARDADO" : "SIN DATO RECIENTE"}`;
  tag.title = `Última actualización: ${dayHour(data.generated_at_utc)}, hora de Perú`;
}

// El recuadro del aviso de lluvias de la página Bajo Piura (D80): el nivel de hoy en sus 11 distritos y en todo Piura, con
// el color del nivel más alto en el Bajo Piura (sin color si no marca ninguno). Antes salía solo con un aviso de nivel 3 o
// más en el país, con ese nivel. Los avisos próximos, al final, con su nivel en Piura. Devuelve HTML o "" si no hay
// ninguno de hoy ni próximo.
function rainNoticeHtml(data) {
  const all = piuraRain(data);
  const next = (data.weather_warnings || []).filter((w) => isRain(w.title) && warningPhase(w) === "proximo");
  if (!all && !next.length) return "";
  const bajo = piuraRain(data, Object.keys(BAJO_DISTRICTS));
  let text = "";
  if (all) {
    // Un aviso sin mapa por distrito: siempre se dice que falta (con otro aviso que ya marca el Bajo Piura, el nivel puede
    // ser mayor) y, aparte, los lugares en que la consulta por punto de SENAMHI lo da como vigente (points), si vienen.
    const known = bajo && bajo.counts.length;
    const points = warningPoints((data.weather_warnings || []).filter((w) => all.unknown.includes(w.number)));
    const doubt = known ? ": el nivel puede ser mayor" : /bajo piura/i.test(points) ? "" : ": aún no se sabe si incluye el Bajo Piura";
    const missing = all.unknown.length ? ` Falta el mapa por distrito del aviso ${warningNumbers(all.unknown)}${doubt}.` : "";
    const here = known ? `En el Bajo Piura: ${listJoin(bajoLevels(bajo, true))}.` : all.unknown.length ? "" : "No incluye los distritos del Bajo Piura.";
    const whole = all.total === PIURA_DISTRICTS && all.counts.length === 1 ? `${rainLevelText(all.counts[0][0])} en los ${PIURA_DISTRICTS} distritos`
      : `${listJoin(all.counts.map(([l, n]) => `${rainLevelText(l)} en ${n}`))} de los ${PIURA_DISTRICTS} distritos`;
    const rest = all.counts.length ? ` En todo Piura: ${whole}.` : "";
    text = `<strong>Aviso de lluvias de SENAMHI para hoy.</strong> ${`${here}${missing}`.trim()}${points ? ` La consulta por punto de SENAMHI lo da como vigente en ${esc(points)}.` : ""}`
      + `${rest}${all.until ? ` Rige hasta el ${dateLabel(all.until)}.` : ""}`;
  }
  if (next.length) {
    const items = next.map((w) => `aviso ${warningPiuraText(w, data)}, del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}`);
    text += `${text ? " " : ""}<strong>${next.length === 1 ? "Próximo" : "Próximos"}:</strong> ${listJoin(items)}.`;
  }
  const held = heldText(data, "weather");
  const tone = { 2: "amarillo", 3: "naranja", 4: "rojo" }[bajo && bajo.counts.length ? bajo.counts[0][0] : 0];
  return `<div class="notice${tone ? ` rain-${tone}` : ""}">${icon("cloud-rain")}<p>${text}${held ? ` ${held}` : ""} `
    + `El nivel cambia de un distrito a otro: <a href="lluvia.html">ver Lluvia</a>. <a href="avisos.html">Ver avisos</a></p></div>`;
}

// «jueves, 17 de diciembre de 2026 a las 23:59 horas» → «2026-12-17»; null si no se entiende.
function senamhiDay(text) {
  const m = String(text || "").toLowerCase().match(/(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/);
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
  const mo = m ? months.indexOf(m[2].replace("septiembre", "setiembre")) : -1;
  return mo < 0 ? null : `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

// «viernes, 18 de diciembre de 2026 a las 00:00 horas» (hora de Lima) → milisegundos; sin hora, la de clock. null si no
// se entiende.
function senamhiMs(text, clock) {
  const date = senamhiDay(text);
  const m = String(text || "").match(/a las (\d{1,2}):(\d{2})/);
  return date ? Date.parse(`${date}T${m ? `${m[1].padStart(2, "0")}:${m[2]}` : clock}:00-05:00`) : null;
}

// D76 (auditoría A3): en qué está un aviso del tiempo de SENAMHI contra el reloj, con su inicio y su fin, y no con el
// campo status, que es el de la hora de la consulta: "vigente", "proximo" o "vencido". El fin incluye su último minuto
// («23:59 horas»). Sin fechas legibles, el campo status («Próximo» → "proximo"; si no, "vigente"). La usan la portada,
// avisos.html y Mi zona (avisosLines, weatherCard, rainWarningsNow). D80: el titular y Bajo Piura ya no eligen un aviso
// (rainInForce): dicen el nivel de hoy por distrito (piuraRain).
function warningPhase(w) {
  const start = senamhiMs(w.start, "00:00");
  const end = senamhiMs(w.end, "23:59");
  const now = Date.now();
  if (end !== null && now >= end + 60e3) return "vencido";
  if (start !== null && now < start) return "proximo";
  if (start !== null || end !== null) return "vigente";
  return w.status === "Próximo" ? "proximo" : "vigente";
}

// Lluvia de la última hora en la parte alta de los ríos (rain_now, las estaciones automáticas de la sierra),
// con la misma regla de lluvia.html: solo cuentan los datos de las últimas 3 horas. Dice a qué hora y dónde;
// sin dato reciente, lo dice en vez de dar un número viejo. En la tarjeta «Lluvia en la sierra» de la portada (D82 la
// repetía en «Ahora en la sierra» de lluvia.html; D86 quitó esa sección).
// D83: la zona de una estación de rain_now: «sierra» o «ciudad»; sin el campo (latest.json anteriores a D83), de la sierra.
// D86: null en las demás estaciones automáticas de Piura, que no cuentan en la sierra ni en la ciudad.
const rainZone = (r) => (r.zone === undefined ? "sierra" : r.zone);

function rainText(data) {
  // D83: solo las de la sierra; las de la ciudad van en cityRainText.
  const rows = (data.rain_now || []).filter((r) => rainZone(r) === "sierra");
  const mm = (v) => `${num(v, 1)}${NBSP}mm`;
  const fresh = rows.filter((r) => r.last_hour_mm !== null && r.time_local && !isStale(r.time_local, data));
  if (!fresh.length) {
    const last = rows.filter((r) => r.last_hour_mm !== null && r.time_local).map((r) => r.time_local).sort().pop();
    return `Sin dato reciente de lluvia en las estaciones de la sierra${last ? `: el último es del ${dayHour(last)}` : ""}.`;
  }
  const top = fresh.reduce((a, r) => (r.last_hour_mm > a.last_hour_mm ? r : a));
  const wet = fresh.filter((r) => r.last_hour_mm > 0);
  if (top.last_hour_mm === 0) {
    const of = fresh.length === rows.length ? `las ${COUNT_WORD[rows.length] || rows.length} estaciones` : `${fresh.length} de las ${rows.length} estaciones`;
    const hours = listJoin([...new Set(fresh.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
    return `En la última hora no llovió en ${of} de la parte alta de los ríos Piura y Chira (datos de ${hours}).`;
  }
  const where = `${esc(top.name)}, cuenca del ${esc(top.basin)}, a las ${hour(top.time_local)}`;
  if (top.last_hour_mm < 1) return `En la última hora casi no llovió en la parte alta de los ríos: el máximo fue ${mm(top.last_hour_mm)} en ${where}.`;
  return `En la última hora llovió en ${wet.length === 1 ? "1 estación" : `${wet.length} estaciones`} de la parte alta de los ríos. La mayor lluvia fue de ${mm(top.last_hour_mm)} en ${where}.`;
}

// D83: la lluvia de la ciudad de Piura y el Bajo Piura, medida cada hora por las automáticas de SENAMHI (rain_now con
// zone «ciudad»: Piura y Miraflores, en Castilla, y San Miguel, en Catacaos). La noche del 22 al 23-dic, Piura midió
// 124,8 mm y el sitio solo decía la lluvia de la sierra. La última hora, con la regla de 3 horas de rainText, y lo
// acumulado en 24 horas (de lo que guarda el pipeline; si faltan horas, se dice). Texto plano; "" sin esas estaciones
// (latest.json anteriores).
function cityRainRows(data) {
  return (data.rain_now || []).filter((r) => r.zone === "ciudad");
}
const rainPlaceName = (r) => `${r.name}${r.place && r.place !== r.name ? ` (${r.place})` : ""}`;
function cityRainText(data) {
  const rows = cityRainRows(data);
  if (!rows.length) return "";
  const mm = (v) => `${num(v, 1)}${NBSP}mm`;
  const known = rows.filter((r) => typeof r.last_hour_mm === "number" && r.time_local);
  const fresh = known.filter((r) => !isStale(r.time_local, data));
  let now;
  if (!fresh.length) {
    const last = known.map((r) => r.time_local).sort().pop();
    now = `Sin dato reciente de lluvia en las estaciones de la ciudad${last ? `: el último es del ${dayHour(last)}` : ""}.`;
  } else {
    const hours = listJoin([...new Set(fresh.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
    const wet = fresh.filter((r) => r.last_hour_mm > 0).sort((a, b) => b.last_hour_mm - a.last_hour_mm);
    const of = fresh.length === rows.length ? `las ${COUNT_WORD[rows.length] || rows.length} estaciones` : `${fresh.length} de las ${rows.length} estaciones`;
    now = wet.length ? `En la última hora llovió en la ciudad: ${listJoin(wet.map((r) => `${mm(r.last_hour_mm)} en ${rainPlaceName(r)}`))}, a ${hours}.`
      : `En la última hora no llovió en ${of} de la ciudad y el Bajo Piura (datos de ${hours}).`;
  }
  const day = rows.filter((r) => typeof r.sum_24h_mm === "number" && r.sum_24h_mm >= 1).sort((a, b) => b.sum_24h_mm - a.sum_24h_mm);
  const missing = (r) => (r.hours_24h < 24 ? ` (faltan ${24 - r.hours_24h} ${24 - r.hours_24h === 1 ? "hora" : "horas"})` : "");
  const total = day.length ? ` En las últimas 24 horas: ${listJoin(day.map((r) => `${mm(r.sum_24h_mm)} en ${rainPlaceName(r)}${missing(r)}`))}.` : "";
  return now + total;
}

// Si en la ciudad llovió en las últimas 24 horas (1 mm o más) o en su última hora reciente: entonces la portada pone la
// fila «Lluvia en la ciudad» arriba, en el resumen.
function cityRained(data) {
  return cityRainRows(data).some((r) => (typeof r.sum_24h_mm === "number" && r.sum_24h_mm >= 1)
    || (typeof r.last_hour_mm === "number" && r.last_hour_mm > 0 && r.time_local && !isStale(r.time_local, data)));
}

// ---------- Quebradas (D59) ----------

// Aviso de activación de quebradas de SENAMHI (ravine_warnings): zonas de 1 a 2 km con nivel 2, 3 o 4, provincia y
// distrito. Colores de INDECI/COEN, boletín de aviso de quebradas N.° 074-2023, p. 1 (amarillo, naranja y rojo),
// siempre con el nivel escrito. Un nivel sin color (la capa nunca trae el 1, «blanco») va en gris.
const RAVINE_TONE = { 2: "amarillo", 3: "naranja", 4: "rojo" };
// El aviso rige 24 horas desde las 13:00 del día de su fecha (página del aviso de SENAMHI, aviso 349-2026; INDECI/COEN,
// boletín 074-2023). Hora de Lima.
const RAVINE_START = "13:00";

function ravineStatus(level) {
  const st = STATUS[RAVINE_TONE[level]] || NO_STATUS;
  return { label: `NIVEL ${level}`, cls: st.cls, icon: st.icon };
}

// Etiquetas del aviso de lluvias y de quebradas que no son un nivel: las de la lista y el semáforo de Mi zona y, desde
// D81, las del resumen de la portada. «Sin aviso por ahora», como en Lluvia: «sin aviso» se leía como «no lloverá» (D76,
// C6).
// D82: «FUERA DEL AVISO» (antes, «SIN ZONAS»: «zona» es una capa del mapa, no un lugar), conocido y tranquilo; lo que no se
// sabe, con borde punteado (s-u).
const RAIN_NONE = { label: "SIN AVISO POR AHORA", cls: "s-x", icon: "circle-check" };
const RAIN_UNKNOWN = { label: "NO SE SABE", cls: "s-u", icon: "circle-dashed" };
const RAVINE_NONE = { label: "FUERA DEL AVISO", cls: "s-x", icon: "circle-check" };
const RAVINE_FAILED = { label: "SIN CONSULTA", cls: "s-u", icon: "circle-dashed" };
// D89: SENAMHI respondió, pero el aviso no se pudo leer (ravine_warnings_unread): no es «sin aviso».
const RAVINE_UNREAD = NO_DATA;
const RAVINE_LAPSED = { label: "AVISO VENCIDO", cls: "s-u", icon: "history" };

// «2026-12-15», la fecha de hoy en Lima.
function todayLima() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

// [inicio, fin] del aviso, en milisegundos.
function ravineSpan(rw) {
  const start = Date.parse(`${rw.date}T${RAVINE_START}:00-05:00`);
  return [start, start + 24 * 3600e3];
}

// El aviso si tiene zonas y no venció; si no, null (un aviso vencido no se repite como actual).
function ravineCurrent(data) {
  const rw = data.ravine_warnings;
  return rw && rw.date && (rw.zones || []).length && Date.now() < ravineSpan(rw)[1] ? rw : null;
}

// «hoy a las 13:00» o «el 16 dic a las 13:00».
function ravineAt(ms) {
  const iso = new Date(ms).toISOString();
  return day(iso) === day(Date.now()) ? `hoy a las ${hour(iso)}` : `el ${day(iso)} a las ${hour(iso)}`;
}

// «hasta el 16 dic a las 13:00»; antes de que empiece, «desde hoy a las 13:00 hasta el 16 dic a las 13:00».
function ravineWhen(rw) {
  const [start, end] = ravineSpan(rw);
  return Date.now() < start ? `desde ${ravineAt(start)} hasta ${ravineAt(end)}` : `hasta ${ravineAt(end)}`;
}

// Distritos con zonas, del más grave al menos grave y, a igual nivel, del que tiene más zonas de ese nivel:
// [{ name, province, max, n, by: {2, 3, 4}, near }].
function ravineDistricts(zones) {
  const map = new Map();
  for (const z of zones || []) {
    const k = `${z.district}|${z.province}`;
    const d = map.get(k) || { name: z.district, province: z.province, max: 0, n: 0, by: {}, near: !!z.city_or_lower };
    d.max = Math.max(d.max, z.level);
    d.n += 1;
    d.by[z.level] = (d.by[z.level] || 0) + 1;
    map.set(k, d);
  }
  return [...map.values()].sort((a, b) => b.max - a.max || b.by[b.max] - a.by[a.max] || b.n - a.n || a.name.localeCompare(b.name, "es"));
}

// Figura de cada nivel, además del color: círculo (2), triángulo (3) y octágono (4), como los íconos de las
// etiquetas. Otro nivel, un rombo. En unidades del dibujo (quebradas.html) o de un ícono de 12 (portada).
function ravineShape(level, x, y, cls) {
  const r = { 2: 3.4, 3: 4.4, 4: 5 }[level] || 4;
  const n = (v) => v.toFixed(1);
  if (level === 2) return `<circle class="${cls}" cx="${n(x)}" cy="${n(y)}" r="${r}"/>`;
  if (level === 3) return `<path class="${cls}" d="M${n(x)} ${n(y - r)}l${n(r * 0.95)} ${n(r * 1.6)}h${n(-r * 1.9)}z"/>`;
  if (level === 4) {
    const a = r * 0.41;
    return `<path class="${cls}" d="M${n(x - a)} ${n(y - r)}h${n(2 * a)}l${n(r - a)} ${n(r - a)}v${n(2 * a)}l${n(a - r)} ${n(r - a)}h${n(-2 * a)}l${n(a - r)} ${n(a - r)}v${n(-2 * a)}z"/>`;
  }
  return `<path class="${cls}" d="M${n(x)} ${n(y - r)}l${n(r)} ${n(r)}l${n(-r)} ${n(r)}l${n(-r)} ${n(-r)}z"/>`;
}

// «7 zonas», «1 zona».
function zonesText(n) {
  return `${n} ${n === 1 ? "zona" : "zonas"}`;
}

// Una línea para la portada y la página de Lluvia: «SENAMHI marca 7 zonas hasta el 16 dic a las 13:00, todas de
// nivel 2.» Nombra la ciudad y el Bajo Piura solo si hay zonas allí: el aviso casi nunca las marca en terreno plano y
// «ninguna» se leería como que allí no hay peligro (D59). Texto plano, o "" si no hay aviso actual con zonas.
function ravineShort(data) {
  const rw = ravineCurrent(data);
  if (!rw) return "";
  const max = Math.max(...rw.zones.map((z) => z.level));
  const all = rw.zones.every((z) => z.level === max);
  const top = ravineDistricts(rw.zones).filter((d) => d.max === max).map((d) => d.name);
  const near = ravineDistricts(rw.zones.filter((z) => z.city_or_lower)).map((d) => `${d.name} (nivel ${d.max})`);
  const level = all ? (rw.zones.length === 1 ? `de nivel ${max}` : `todas de nivel ${max}`)
    : `las de nivel ${max} en ${top.length > 3 ? `${top.length} distritos` : listJoin(top)}`;
  return `SENAMHI marca ${zonesText(rw.zones.length)} ${ravineWhen(rw)}, ${level}.`
    + (near.length ? ` En la ciudad y el Bajo Piura: ${listJoin(near)}.` : "");
}

// Estado del aviso de quebradas para quebradas.html (D60), sin el ambiguo «todavía no hay dato». Con la fuente
// senamhi_wfs_quebradas de sources (ok y la hora de su último éxito) y el aviso guardado:
// - zones: hay un aviso vigente con zonas (rw). failed: la consulta de esta hora falló y se muestra el guardado;
//   since: hora del último éxito. El aviso que vuelve vacío y se conserva sin confirmar lo dice qbHeld (quebradas.js).
// - none: la fuente respondió sin zonas o el aviso que trajo ya venció (rige 24 horas desde las 13:00, ravineSpan); at:
//   hora de la consulta; expired: el aviso vencido, si tenía zonas.
// - lapsed (D76, auditoría A1-A2): el aviso guardado venció y la última consulta que respondió es anterior al
//   vencimiento, así que nadie sabe todavía qué marca el siguiente: rw, el vencido (con zonas o sin ellas); at: esa
//   consulta; failed: la consulta de después del vencimiento falló. Nunca se lee como «no marca zonas».
// - failed: la consulta falló (o nunca se hizo: latest.json anterior a D59) y no queda un aviso vigente; since: hora del
//   último éxito, o null.
function ravineState(data) {
  const src = (data.sources || []).find((s) => s.source === "senamhi_wfs_quebradas");
  const rw = data.ravine_warnings;
  const failed = !src || !src.ok;
  const since = (src && src.last_success_utc) || null;
  // D89: la última respuesta no se pudo leer (unread: por qué; tried: la hora de esa consulta). Sin un aviso vigente
  // guardado, es kind failed con unread, antes que «vencido»: hay un aviso nuevo que no se leyó.
  const unread = data.ravine_warnings_unread || null;
  const tried = unread ? (src && src.last_attempt_utc) || data.generated_at_utc : null;
  const current = ravineCurrent(data);
  if (current) return { kind: "zones", rw: current, failed, since, unread, tried };
  if (unread) return { kind: "failed", since, unread, tried };
  const at = since || (rw && rw.fetched_at_utc) || null;
  if (rw && rw.date && at && Date.now() >= ravineSpan(rw)[1] && Date.parse(at) < ravineSpan(rw)[1]) return { kind: "lapsed", rw, at, failed };
  if (failed) return { kind: "failed", since };
  const expired = rw && rw.date && (rw.zones || []).length ? rw : null;
  return { kind: "none", at: since || (rw && rw.fetched_at_utc) || data.generated_at_utc, expired };
}

// «desde las 14:20» o «desde el 14 dic a las 14:20».
function sinceTime(iso) {
  return `desde ${atTime(iso).replace(/^a las/, "las")}`;
}

// La línea del estado sin zonas o sin consulta (ravineState): «Sin aviso de activación de quebradas vigente ·
// consultado a las 16:20» o «No pudimos consultar el aviso de quebradas desde las 14:20»; D89, sin poder leerlo: «No
// pudimos leer el aviso de quebradas de SENAMHI de la consulta de las 06:20: no quiere decir que no haya aviso». Texto
// plano; "" con zonas.
function ravineStateText(st) {
  if (st.kind === "none") return `Sin aviso de activación de quebradas vigente · consultado ${atTime(st.at)}`;
  if (st.kind === "failed" && st.unread) return `No pudimos leer el aviso de quebradas de SENAMHI de la consulta ${ofTime(st.tried)}: no quiere decir que no haya aviso`;
  if (st.kind === "failed") return `No pudimos consultar el aviso de quebradas${st.since ? ` ${sinceTime(st.since)}` : ""}`;
  return "";
}

// La etiqueta sin aviso que mostrar (ravineState kind failed): SIN DATO si no se pudo leer (D89), SIN CONSULTA si no
// respondió.
function ravineFailedStatus(st) {
  return st.unread ? RAVINE_UNREAD : RAVINE_FAILED;
}

// Con un aviso vigente guardado y la última consulta caída o sin leer: «No pudimos consultar el aviso desde las 14:20» o
// «No pudimos leer el aviso de la consulta de las 06:20». Texto plano. what: « de quebradas» en quebradas.html.
function ravineHeldText(st, what = "") {
  return st.unread ? `No pudimos leer el aviso${what} de la consulta ${ofTime(st.tried)}` : `No pudimos consultar el aviso${what}${st.since ? ` ${sinceTime(st.since)}` : ""}`;
}

// D76 (auditoría A1-A2): el aviso vencido sin consulta posterior (ravineState, kind lapsed). Dice que venció, qué marcaba
// en el lugar (zones: las del aviso vencido allí; where: el distrito, o «Piura» en la portada) y que el siguiente no se
// consultó todavía: «El aviso de quebradas de SENAMHI del 19 dic venció hoy a las 13:00. Marcaba 22 zonas en
// Marcavelica, la más alta de nivel 4. Aún no se consultó el siguiente: la última consulta fue a las 12:20.» Texto plano.
function ravineLapsedText(st, zones, where) {
  const max = zones.length ? Math.max(...zones.map((z) => z.level)) : 0;
  const what = !zones.length ? `No marcaba zonas en ${where}.`
    : `Marcaba ${zonesText(zones.length)} en ${where}, ${zones.length === 1 ? "de" : "la más alta de"} nivel ${max}.`;
  const next = st.failed ? "No pudimos consultar el siguiente" : "Aún no se consultó el siguiente";
  return `El aviso de quebradas de SENAMHI del ${dateLabel(st.rw.date)} venció ${ravineAt(ravineSpan(st.rw)[1])}. ${what} `
    + `${next}: la última consulta que respondió fue ${atTime(st.at)}.`;
}

// La línea de quebradas de la portada (tarjeta y capa del mapa): la del aviso vigente (ravineShort) o, si venció sin
// consulta posterior, la de ravineLapsedText para todo Piura (no desaparece). "" en los demás casos.
function ravineFrontText(data) {
  const st = ravineState(data);
  return st.kind === "lapsed" ? ravineLapsedText(st, st.rw.zones || [], "Piura") : ravineShort(data);
}

// La misma línea en un recuadro, con enlace a quebradas.html (página de Lluvia). HTML, o "" sin aviso actual.
function ravineNoticeHtml(data) {
  const text = ravineShort(data);
  return text ? `<div class="notice">${icon("droplets")}<p><strong>Quebradas.</strong> ${esc(text)} <a href="quebradas.html">Ver quebradas</a></p></div>` : "";
}

// ---------- El recuadro de los mapas de distritos (D86 en lluvia.html; D90, compartido con quebradas.html) ----------

// Al pasar el cursor (solo con mouse) por un distrito del mapa (path[data-ubigeo] dentro de map): un recuadro con lo que
// devuelve describe(el) (HTML; "" no muestra nada) y el contorno del distrito encima de los vecinos (el path .map-hover
// del SVG, que copia su trazo). En el celular no sale: al tocar se elige el distrito (la línea de abajo y «Ver su
// ficha», en cada página). El texto del distrito queda en su aria-label, sin <title>.
function bindMapTip(map, describe) {
  const tip = document.createElement("div");
  Object.assign(tip, { className: "map-tip", hidden: true });
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  const show = (ev) => {
    const hov = map.querySelector(".map-hover");
    const el = ev.pointerType === "mouse" && ev.target && ev.target.closest ? ev.target.closest("path[data-ubigeo]") : null;
    const html = el && map.contains(el) ? describe(el) : "";
    if (!html) {
      tip.hidden = true;
      if (hov) hov.setAttribute("d", "M0 0");
      return;
    }
    if (hov && hov.getAttribute("d") !== el.getAttribute("d")) hov.setAttribute("d", el.getAttribute("d"));
    tip.innerHTML = html;
    tip.hidden = false;
    const vw = document.documentElement.clientWidth;
    tip.style.left = `${Math.max(scrollX + 8, Math.min(ev.pageX + 14, scrollX + vw - tip.offsetWidth - 8))}px`;
    tip.style.top = `${ev.pageY + 16}px`;
  };
  map.addEventListener("pointermove", show);
  map.addEventListener("pointerleave", () => show({}));
  return tip;
}

// ---------- Quebradas hasta el centro poblado (D75): data/quebradas.json ----------

const RAVINE_PLACES_URL = "data/quebradas.json";

// El archivo de D75 si es del aviso vigente y pasó la comprobación de fechas y totales (trae centros poblados); si no,
// null: se habla solo de zonas.
function ravinePlacesDoc(doc, data) {
  const rw = ravineCurrent(data);
  return doc && rw && doc.date === rw.date && doc.check && doc.check.ok && Array.isArray(doc.places) ? doc : null;
}

// Los centros poblados que señala SENAMHI en un distrito: del nivel más alto al más bajo y, a igual nivel, del más
// poblado al menos poblado.
function ravinePlacesIn(doc, ubigeo) {
  return (doc.places || []).filter((c) => c.ubigeo === ubigeo)
    .sort((a, b) => b.level - a.level || (b.pop || 0) - (a.pop || 0) || a.name.localeCompare(b.name, "es"));
}

// «SENAMHI señala 14 centros poblados del distrito: Salala, Pazul, Cerezal y 11 más.» Nombra hasta tres. Sin ninguno,
// «SENAMHI no señala centros poblados del distrito.» Texto plano.
function ravinePlacesText(list) {
  const n = list.length;
  if (!n) return "SENAMHI no señala centros poblados del distrito.";
  const names = list.slice(0, 3).map((c) => c.name);
  return `SENAMHI señala ${n === 1 ? "1 centro poblado" : `${n} centros poblados`} del distrito: ${n > 3 ? `${names.join(", ")} y ${n - 3} más` : listJoin(names)}.`;
}

// Lugares de uno o más avisos del tiempo, sin repetir: «Bajo Piura (Catacaos), cuenca media y alta del Piura
// (Chulucanas) y Bajo Chira (Sullana)». Texto plano o "".
function warningPoints(list) {
  const points = [...new Set(list.flatMap((w) => w.points || []))];
  return listJoin(points.map((p) => String(p).replace(/^(Cuenca|Departamento)\b/, (m) => m.toLowerCase())));
}

// ---------- Distritos de Piura (geo/distritos.json, INEI): de Lluvia (D74); también los usa Quebradas (D75) ----------

// Las ocho provincias, en el orden del sitio.
const PROVINCES = ["Piura", "Sullana", "Paita", "Talara", "Sechura", "Morropón", "Ayabaca", "Huancabamba"];

// Distancia en km entre dos puntos [lat, lon].
function kmBetween(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Los anillos exteriores de un polígono o multipolígono de GeoJSON, en [lon, lat].
function outerRings(g) {
  if (!g) return [];
  return g.type === "Polygon" ? [g.coordinates[0]] : g.type === "MultiPolygon" ? g.coordinates.map((p) => p[0]) : [];
}

// ¿Está el punto [lat, lon] dentro del distrito? (Dos distritos se llaman Salitral: la estación decide por su punto.)
function inDistrict(pt, g) {
  const [y, x] = pt;
  return outerRings(g).some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

// Centro del distrito: el centroide de su anillo exterior más grande. [lat, lon].
function districtCenter(g) {
  let best = null;
  for (const ring of outerRings(g)) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
    }
    if (a && (!best || Math.abs(a) > best.a)) best = { a: Math.abs(a), c: [cy / (3 * a), cx / (3 * a)] };
  }
  return best ? best.c : null;
}

// Los 65 distritos de geo/distritos.json: ubigeo, nombre, provincia, centro y geometría, en orden de provincia y nombre.
function districtList(geo) {
  return (geo.features || []).map((f) => ({ ubigeo: f.properties.ubigeo, name: f.properties.name, province: f.properties.province, center: districtCenter(f.geometry), geometry: f.geometry }))
    .sort((a, b) => PROVINCES.indexOf(a.province) - PROVINCES.indexOf(b.province) || a.name.localeCompare(b.name, "es"));
}

// ---------- Avisos de lluvias por distrito (D61; Mi zona, D62 y D64) ----------

// Niveles de los avisos de lluvias de SENAMHI: 2 moderado (amarillo), 3 fuerte (naranja), 4 extremo (rojo).
const RAIN_LEVEL = { 2: "moderado", 3: "fuerte", 4: "extremo" };

// «nivel 4 (extremo)».
function rainLevelText(level) {
  return `nivel ${level}${RAIN_LEVEL[level] ? ` (${RAIN_LEVEL[level]})` : ""}`;
}

// « en la mayor parte del distrito» si el nivel no cubre todo el distrito (share, de rain_warning_areas); "" si lo cubre
// entero o si no hay fracción (un centro poblado: el nivel es el de su punto).
function rainShareText(r) {
  return typeof r.share === "number" && r.share < 1 ? ` en ${districtShareWords(r.share)}` : "";
}

// D76 (auditoría C5): cuánto del distrito cubre el nivel, en palabras y no en porcentaje («nivel 4 en el 51 % del
// distrito» se leía como probabilidad de lluvia). Es territorio: la parte del área del distrito que cubre el aviso.
// RAIN_SHARE_NOTE lo aclara donde se explica el nivel.
function districtShareWords(share) {
  if (share >= 0.9) return "casi todo el distrito";
  if (share >= 0.6) return "la mayor parte del distrito";
  if (share >= 0.45) return "la mitad del distrito";
  if (share >= 0.2) return "menos de la mitad del distrito";
  return "una parte pequeña del distrito";
}
const RAIN_SHARE_NOTE = "«La mitad del distrito» y las demás partes son territorio: cuánto de su área cubre el aviso, no la probabilidad de que llueva.";

// Avisos que reemplaza una actualización: «… (ACTUALIZACIÓN DEL AVISO 515)» → [515] (como updated_numbers en
// pipeline/transform/rain_districts.py).
function updatedNumbers(title) {
  const m = plain(title).match(/ACTUALIZACION DE(?:L| LOS) AVISOS?\b([^)]*)/);
  return m ? (m[1].match(/\d+/g) || []).map(Number) : [];
}

// Lo que sabe el observatorio de los avisos de lluvias por distrito, de hoy (Lima) en adelante. null si el latest.json
// es anterior a D61 (sin rain_warning_areas). Si no, { days, missing }: days, los días con algún aviso, en orden;
// missing, los avisos de lluvias de weather_warnings que no vencieron y no están en ningún día (ni calculados, ni
// pendientes, ni reemplazados por una actualización): de esos no se sabe qué distritos incluyen (la API no dio sus
// mapas).
function rainAreas(data) {
  if (!Array.isArray(data.rain_warning_areas)) return null;
  const today = todayLima();
  const days = data.rain_warning_areas.filter((d) => d && d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const known = new Set(days.flatMap((d) => [...(d.warnings || []).map((w) => w.number), ...(d.pending || [])]));
  const rain = (data.weather_warnings || []).filter((w) => isRain(w.title) && !(senamhiDay(w.end) && senamhiDay(w.end) < today));
  rain.forEach((w) => updatedNumbers(w.title).forEach((n) => known.add(n)));
  return { days, missing: rain.filter((w) => w.number !== null && w.number !== undefined && !known.has(w.number)) };
}

// Nivel de un lugar de «Mi zona» en un día de rain_warning_areas: un distrito, el de su ubigeo (level y share); un centro
// poblado, el de su punto (share null) y, en district, el de su distrito ({ level, share } o null): un punto justo
// fuera del polígono no debe ocultar que el aviso cubre parte de su distrito. level 0: sin nivel 2 o más. pending:
// avisos sin el mapa de ese día.
function placeRainDay(day, p) {
  const pending = day.pending || [];
  const d = (day.districts || {})[p.ubigeo];
  if (p.kind !== "distrito") return { date: day.date, level: (day.places || {})[p.id] || 0, share: null, pending, district: d || null };
  return { date: day.date, level: d ? d.level : 0, share: d ? d.share : null, pending };
}

// De Mi zona (D62); también los usa Lluvia (D74).
// «N.° 519» o «N.° 515 y 519».
const warningNumbers = (list) => `N.° ${listJoin(list.map(String))}`;

// «2026-12-15» → «2026-12-16»; con k, k días después.
function nextDay(iso, k = 1) {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
}

// El aviso de lluvias para el lugar, de rain_warning_areas (rainAreas, comun.js). null si el latest.json es anterior a
// D61. Si no: days (placeRainDay de hoy en adelante), today (el de hoy o null), missing (avisos sin mapa por distrito)
// y numbers (los avisos que cuentan en esos días).
function placeRain(p, data) {
  const areas = rainAreas(data);
  if (!areas) return null;
  const days = areas.days.map((d) => placeRainDay(d, p));
  const numbers = [...new Set(areas.days.flatMap((d) => (d.warnings || []).map((w) => w.number)))].sort((a, b) => a - b);
  return { days, today: days.find((d) => d.date === todayLima()) || null, missing: areas.missing, numbers };
}

// Números de los avisos de lluvias que cubren el día iso y de los que no se sabe qué distritos incluyen: los de su mapa
// pendiente y los que no están en el día calculado (sin mapa por distrito, o latest.json anterior a D61). Para hoy es
// rainTodayUnknown (comun.js); sirve también para los días que vienen (la franja de la ficha).
function rainDayUnknown(data, iso) {
  const areas = rainAreas(data);
  const day = areas ? areas.days.find((d) => d.date === iso) : null;
  const known = new Set(day ? (day.warnings || []).map((w) => w.number) : []);
  const unknown = new Set(day ? day.pending || [] : []);
  const rain = (data.weather_warnings || []).filter((w) => isRain(w.title)
    && !(senamhiDay(w.start) && senamhiDay(w.start) > iso) && !(senamhiDay(w.end) && senamhiDay(w.end) < iso));
  const replaced = new Set(rain.flatMap((w) => updatedNumbers(w.title)));
  for (const w of rain) if (w.number !== null && w.number !== undefined && !replaced.has(w.number) && !known.has(w.number)) unknown.add(w.number);
  return [...unknown].sort((a, b) => a - b);
}

// Avisos de lluvias de weather_warnings que cubren hoy (Lima: inicio ≤ hoy ≤ fin), sin los que reemplaza una
// actualización.
function rainWarningsToday(data) {
  const today = todayLima();
  const rain = (data.weather_warnings || []).filter((w) => isRain(w.title)
    && !(senamhiDay(w.start) && senamhiDay(w.start) > today) && !(senamhiDay(w.end) && senamhiDay(w.end) < today));
  const replaced = new Set(rain.flatMap((w) => updatedNumbers(w.title)));
  return rain.filter((w) => !replaced.has(w.number));
}

// Hasta cuándo rige algún aviso de lluvias de hoy: el fin más tardío entre todos los vigentes, no el del primero (D74).
// «2026-12-20», o null si hoy no rige ninguno.
function rainWarningsUntil(data) {
  const ends = rainWarningsToday(data).map((w) => senamhiDay(w.end)).filter(Boolean).sort();
  return ends.length ? ends[ends.length - 1] : null;
}

// Números de los avisos de lluvias de hoy de los que no se sabe qué distritos incluyen, en orden: los del mapa de hoy
// pendiente y los que cubren hoy sin estar en el día de hoy calculado (latest.json anterior a D61, aviso sin mapa por
// distrito o con el día de sus mapas corrido). [] si de hoy se sabe todo. Con alguno, el mapa de distritos y la ficha de
// Mi zona dicen «no se sabe», nunca «no incluye».
function rainTodayUnknown(data) {
  const areas = rainAreas(data);
  const today = areas ? areas.days.find((d) => d.date === todayLima()) : null;
  const known = new Set(today ? (today.warnings || []).map((w) => w.number) : []);
  const unknown = new Set(today ? today.pending || [] : []);
  for (const w of rainWarningsToday(data)) if (w.number !== null && w.number !== undefined && !known.has(w.number)) unknown.add(w.number);
  return [...unknown].sort((a, b) => a - b);
}

// ---------- El aviso de lluvias en Piura (D80) ----------
// El nivel de un aviso de lluvias de SENAMHI (level, level_code) es el más alto en todo el país: el aviso 529 del 22-dic
// era «fuerte» (3) y en Piura marcaba nivel 2 en 50 distritos. La portada, Avisos, Bajo Piura y el boletín decían
// «nivel fuerte» y Lluvia y Mi zona, «nivel 2». Ahora todos dicen el nivel de los distritos de Piura
// (rain_warning_areas, D61).

// Distritos del departamento de Piura (geo/distritos.json).
const PIURA_DISTRICTS = 65;
// Los 11 distritos río abajo de la ciudad: los cinco del Bajo Piura en la provincia de Piura y los seis de Sechura (la
// zona ciudad-bajo-piura de rain_zones.yml sin los tres de la ciudad), por ubigeo.
const BAJO_DISTRICTS = {
  "200105": "Catacaos", "200107": "Cura Mori", "200108": "El Tallán", "200109": "La Arena", "200110": "La Unión",
  "200801": "Sechura", "200802": "Bellavista de la Unión", "200803": "Bernal", "200804": "Cristo Nos Valga", "200805": "Vice",
  "200806": "Rinconada Llicuar",
};

// El aviso de lluvias de hoy por distrito, en Piura o, con ubigeos, en esos distritos: { counts: [[nivel, distritos]] de
// mayor a menor, total, byLevel: { nivel: [ubigeo] }, shares: { ubigeo: parte del distrito }, until («2026-12-23»: el fin
// más tardío de los avisos de hoy que marcan Piura o de los que no se sabe; no el de uno que no marca ningún distrito),
// unknown (avisos de hoy sin mapa por distrito, rainTodayUnknown) y unknownUntil (el fin más tardío de esos) }. null si
// hoy no hay distritos con nivel ni avisos sin mapa. piura_rain en pipeline/bulletin/text.py.
function piuraRain(data, ubigeos) {
  const areas = rainAreas(data);
  const today = areas ? areas.days.find((d) => d.date === todayLima()) : null;
  const byLevel = {}, shares = {};
  for (const [u, d] of Object.entries((today && today.districts) || {})) {
    if (d.level >= 2 && (!ubigeos || ubigeos.includes(u))) {
      (byLevel[d.level] = byLevel[d.level] || []).push(u);
      shares[u] = d.share;
    }
  }
  const counts = [4, 3, 2].filter((l) => byLevel[l]).map((l) => [l, byLevel[l].length]);
  const unknown = rainTodayUnknown(data);
  if (!counts.length && !unknown.length) return null;
  const last = (list) => list.map((w) => senamhiDay(w.end)).filter(Boolean).sort().pop() || null;
  const todays = rainWarningsToday(data).filter((w) => dayPiuraLevel(today, w.number) !== 0);
  return { counts, total: counts.reduce((a, [, n]) => a + n, 0), byLevel, shares, until: last(todays), unknown,
    unknownUntil: last(todays.filter((w) => unknown.includes(w.number))) };
}

// Nivel más alto que un aviso da a los distritos de Piura en un día de rain_warning_areas: su piura_level (el pipeline lo
// calcula con los mapas de ese aviso) o, sin él (corridas anteriores a D80), el del día si ese día el aviso va solo. 0: no
// marca ninguno. null: no se sabe (no está ese día, su mapa está pendiente o va junto con otro).
function dayPiuraLevel(day, number) {
  if (!day || (day.pending || []).includes(number)) return null;
  const entry = (day.warnings || []).find((x) => x.number === number);
  if (!entry) return null;
  if (typeof entry.piura_level === "number") return entry.piura_level;
  return day.warnings.length === 1 ? Math.max(0, ...Object.values(day.districts || {}).map((x) => x.level)) : null;
}

// La oración del aviso de lluvias del titular de la portada y del boletín (verdict en pipeline/bulletin/text.py): «Aviso
// de lluvias de SENAMHI para hoy: nivel 2 (moderado) en 50 de los 65 distritos de Piura; rige hasta el 23 dic. La lluvia
// puede inundar calles aunque el río esté normal.» "" si hoy no rige ninguno. Va con cualquier nivel: antes, solo con
// el aviso de nivel 3 o más en el país. Sin número de aviso: es la oración del boletín, para cualquiera.
function piuraRainSentence(data) {
  const r = piuraRain(data);
  if (!r) return "";
  const until = r.until ? `; rige hasta el ${dateLabel(r.until)}` : "";
  const tail = "La lluvia puede inundar calles aunque el río esté normal.";
  if (!r.counts.length) {
    return `Rige un aviso de lluvias de SENAMHI${r.unknownUntil ? ` hasta el ${dateLabel(r.unknownUntil)}` : ""}, pero aún falta su mapa por distrito. ${tail}`;
  }
  const where = `${r.total === PIURA_DISTRICTS ? `los ${r.total}` : `${r.total} de los ${PIURA_DISTRICTS}`} distritos de Piura`;
  const what = r.counts.length === 1 ? `: ${rainLevelText(r.counts[0][0])} en ${where}`
    : ` en ${where}: ${listJoin(r.counts.map(([l, n]) => `${rainLevelText(l)} en ${n}`))}`;
  // Sin «otro aviso»: el que falta puede ser el mismo que dio los distritos, con el día conservado de la corrida anterior.
  const missing = r.unknown.length ? " Falta un mapa por distrito: el nivel puede ser mayor." : "";
  return `Aviso de lluvias de SENAMHI para hoy${what}${until}.${missing} ${tail}`;
}

// El aviso de lluvias de hoy en el Bajo Piura, para el veredicto de su página: «rige un aviso de lluvias de nivel 2
// (moderado) en Catacaos y La Arena hasta el 23 dic». Con más de cuatro distritos en un nivel, cuántos. Con otro aviso
// sin mapa por distrito, que el nivel puede ser mayor; solo con avisos sin mapa, que falta. "" si hoy no marca ninguno de
// sus distritos.
function bajoRainClause(data) {
  const r = piuraRain(data, Object.keys(BAJO_DISTRICTS));
  if (!r) return "";
  if (!r.counts.length) return `rige un aviso de lluvias de SENAMHI${r.unknownUntil ? ` hasta el ${dateLabel(r.unknownUntil)}` : ""} que aún no trae su mapa por distrito`;
  const doubt = r.unknown.length ? " (puede ser mayor: falta un mapa por distrito)" : "";
  return `rige un aviso de lluvias ${bajoLevels(r).map((t) => `de ${t}`).join(" y ")}${doubt}${r.until ? ` hasta el ${dateLabel(r.until)}` : ""}`;
}

// «nivel 2 (moderado) en Catacaos y La Arena», uno por nivel; con más de cuatro distritos en un nivel, cuántos («en 6 de
// los 11 distritos del Bajo Piura» o, con short, después de «En el Bajo Piura:», «en 6 de sus 11 distritos»). Un distrito
// en que el nivel cubre menos de la mitad lo dice, como Lluvia y Mi zona: «Sechura (una parte pequeña)».
function bajoLevels(r, short = false) {
  const order = Object.keys(BAJO_DISTRICTS);
  const n = order.length;
  const part = (u) => (r.shares[u] < 0.2 ? " (una parte pequeña)" : r.shares[u] < 0.45 ? " (menos de la mitad)" : "");
  return r.counts.map(([l, k]) => {
    const names = [...r.byLevel[l]].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((u) => `${BAJO_DISTRICTS[u]}${part(u)}`);
    const many = k === n ? (short ? `sus ${n} distritos` : `los ${n} distritos del Bajo Piura`) : short ? `${k} de sus ${n} distritos` : `${k} de los ${n} distritos del Bajo Piura`;
    return `${rainLevelText(l)} en ${k > 4 ? many : listJoin(names)}`;
  });
}

// Nivel más alto que da un aviso de lluvias a algún distrito de Piura de hoy en adelante (dayPiuraLevel de cada día). 0:
// no marca ninguno, y solo si se conocen todos los días que le quedan (un día sin mapa puede marcar Piura). null: no se
// sabe. warning_piura_level en pipeline/bulletin/text.py.
function warningPiuraLevel(w, data) {
  const areas = rainAreas(data);
  if (!areas) return null;
  const known = [];
  for (const d of areas.days) {
    if (!(d.warnings || []).some((x) => x.number === w.number) && !(d.pending || []).includes(w.number)) continue;
    const level = dayPiuraLevel(d, w.number);
    if (level !== null) known.push(level);
  }
  if (!known.length) return null;
  const max = Math.max(...known);
  if (max > 0) return max;
  const from = [todayLima(), senamhiDay(w.start) || ""].sort().pop();
  const to = senamhiDay(w.end);
  let span = 0;
  for (let d = from; to && d <= to; d = nextDay(d)) span += 1;
  return to && known.length >= span ? 0 : null;
}

// Lo que va después de «aviso» en la línea de lluvia de Avisos y de la portada: «de nivel 2 (moderado) en Piura», «que no
// marca distritos de Piura» o, sin mapa, «de nivel fuerte en el país (aún sin mapa por distrito)».
function warningPiuraText(w, data) {
  const p = warningPiuraLevel(w, data);
  if (p === null) return `de ${w.level_code ? rainLevelText(w.level_code) : `nivel ${warningLevel(w.level)}`} en el país (aún sin mapa por distrito)`;
  return p >= 2 ? `de ${rainLevelText(p)} en Piura` : "que no marca distritos de Piura";
}

// Avisos de lluvias de hoy que la consulta por punto de SENAMHI da como vigentes en el distrito (points, como «Bajo
// Piura (Catacaos)»; solo Catacaos, Chulucanas y Sullana tienen punto). Si el mapa por distrito no marca ese
// distrito, hay una contradicción y no se dice «no incluye» (el cruce con el mapa es del observatorio, D61).
function pointRainWarnings(data, district) {
  const d = plain(district);
  return rainWarningsToday(data).filter((w) => (w.points || []).some((pt) => {
    const m = String(pt).match(/\(([^)]+)\)/);
    return m && plain(m[1]) === d;
  }));
}

// ---------- Qué recomiendan ahora (D81) ----------

// Antes, el cierre de la portada, de Mi zona y del boletín era el mismo con el río en normal que en rojo. Ahora, lo que
// recomiendan SENAMHI e INDECI para lo que pasa, citado tal cual (actions de latest.json, de actions.yml): con una
// estación en naranja o rojo, al día o con el color de su último dato aún vigente (isOldAlert, D49: dicho en pasado),
// «Con el río crecido» (INDECI); con un aviso de lluvias de hoy de nivel 3 o 4, lo de SENAMHI para ese nivel y «Ante
// lluvias intensas» (INDECI). stations: las que cuentan; rain: [nivel más alto de hoy, dónde] o null. [{ why, ids }],
// primero el río; [] si nada. actions_for en pipeline/bulletin/text.py (paridad).
function actionsFor(data, stations, rain) {
  const out = [];
  const top = worstStation(stations.filter((s) => s && LEVEL_RANK[s.status] >= 2 && (isLive(s, data) || isOldAlert(s, data))), data);
  if (top) {
    const level = STATUS[top.status].label.toLowerCase();
    const why = isLive(top, data) ? `El río ${top.river} está en ${level} en ${top.name}.`
      : `El río ${top.river} estaba en ${level} en ${top.name} ${atTime(top.time_local)}; no hay dato después.`;
    out.push({ why, ids: ["rio-crecido"] });
  }
  if (rain && rain[0] >= 3) out.push({ why: `Aviso de lluvias de SENAMHI de ${rainLevelText(rain[0])} ${rain[1]}.`, ids: [`lluvias-${rain[0]}`, "lluvias"] });
  return out;
}

// Para la portada y el boletín: las estaciones principales de los ríos Piura y Chira (key en stations.yml) y el nivel más
// alto del aviso de lluvias de hoy en los distritos de Piura: «en 12 de los 65 distritos de Piura».
function actionsNow(data) {
  const r = piuraRain(data);
  const top = r && r.counts.length ? r.counts[0] : null;
  const where = top && `en ${top[1] === PIURA_DISTRICTS ? `los ${top[1]}` : `${top[1]} de los ${PIURA_DISTRICTS}`} distritos de Piura`;
  return actionsFor(data, data.stations.filter((s) => s.key && (s.river_id === "piura" || s.river_id === "chira")), top && [top[0], where]);
}

// El recuadro: por cada motivo, sus citas con la fuente y el enlace a su lugar en Qué hacer (que-hacer.html#id). Sin las
// recomendaciones con id (datos de antes de D81), "".
function actionsNowHtml(groups, data) {
  const by = Object.fromEntries((data.actions || []).filter((a) => a.id).map((a) => [a.id, a]));
  const items = groups.map((g) => {
    const quotes = g.ids.map((id) => by[id]).filter(Boolean).map((a) => `<blockquote>«${esc(a.quote)}»</blockquote>`
      + `<p class="t12 todo-src"><a href="${safeUrl(a.url)}" rel="noopener">${esc(a.source)}</a> · <a href="que-hacer.html#${esc(a.id)}">Ver en Qué hacer</a></p>`).join("");
    return quotes ? `<div class="todo-item"><p class="b">${esc(g.why)}</p>${quotes}</div>` : "";
  }).join("");
  if (!items) return "";
  // «En estos casos»: son textos generales de SENAMHI e INDECI, no un comunicado de hoy.
  return `<section class="todo" aria-labelledby="todo-h"><h2 class="todo-h" id="todo-h">Qué recomiendan SENAMHI e INDECI en estos casos</h2>${items}`
    + `<p class="t12 todo-foot">La alerta y la orden de evacuar las dan su municipalidad o el COER Piura, no este observatorio. `
    + `<a href="que-hacer.html#alerta">Qué hacer si anuncian una alerta o una alarma</a> · Emergencias: <a href="tel:115">115</a></p></section>`;
}

// ---------- Avisos hidrológicos en el orden de los ríos ----------

// Orden de los ríos en las listas de avisos: Piura, Chira, otros y, al final, el Tumbes, solo de referencia
// (como en Gráficos por río y en la portada).
const WARNING_RIVER_RANK = { piura: 0, chira: 1, tumbes: 3 };

// Estación del sitio de un aviso hidrológico, con la comparación de warningFor: el nombre sin tildes ni
// espacios y, si el título nombra un río, el de la estación o el de su cuenca. null si no hay.
function warningStation(w, data) {
  const squash = (text) => plain(stationLabel(text)).replace(/[^A-Z0-9]/g, "");
  const river = plain(riverOf(w));
  return (data.stations || []).find((s) => squash(s.name) === squash(w.station) && (!river || [s.river, s.basin].map(plain).includes(river))) || null;
}

// Avisos hidrológicos con nivel, cada uno con su río ({ w, river: { id, name, context, station } }): río
// Piura, Chira, otros ríos y el Tumbes al final; en cada río, de la sierra al mar (el orden de sus
// estaciones) y, en la misma estación, primero el de mayor nivel y el más reciente.
function sortedHydroWarnings(data) {
  const riverOfWarning = (w) => {
    const s = warningStation(w, data);
    const id = s ? s.river_id : plain(riverOf(w)).toLowerCase() || "otros";
    const name = s ? RIVER_NAME[s.river_id] || `Río ${s.river}` : riverOf(w) ? `Río ${riverOf(w)}` : "Otros ríos";
    const context = !!((data.summary || []).find((r) => r.river_id === id) || {}).context_only;
    return { id, name, context, station: s };
  };
  const rank = (r) => (r.context ? 4 : WARNING_RIVER_RANK[r.id] ?? 2);
  const order = (r) => (r.station ? r.station.order : 99);
  return (data.hydro_warnings || []).filter((w) => w.level).map((w) => ({ w, river: riverOfWarning(w) }))
    .sort((a, b) => rank(a.river) - rank(b.river) || order(a.river) - order(b.river)
      || (LEVEL_RANK[b.w.level] || 0) - (LEVEL_RANK[a.w.level] || 0) || String(b.w.issued_utc || "").localeCompare(String(a.w.issued_utc || "")));
}

// Avisos de SENAMHI en dos líneas: ríos (en el orden de sortedHydroWarnings, con el nivel y la estación) y
// lluvia (vigentes y próximos). HTML; la lluvia de nivel 3 o más va en negrita. La usan la portada y Avisos
// (estaba en principal.js).
function avisosLines(data) {
  const hydro = sortedHydroWarnings(data);
  const now = hydro.filter(({ w }) => w.status !== "Próximo");
  const next = hydro.length - now.length;
  // «naranja en Tambogrande y amarillo en Puente Eguiguren (río Piura); … (río Tumbes, de referencia)».
  const groups = [];
  for (const { w, river } of now) {
    let g = groups.find((x) => x.river.id === river.id);
    if (!g) groups.push(g = { river, items: [] });
    g.items.push(`${w.level} en ${river.station ? river.station.name : stationLabel(w.station)}`);
  }
  const detail = groups.map((g) => `${listJoin(g.items)} (${g.river.name.replace(/^R/, "r")}${g.river.context ? ", de referencia" : ""})`).join("; ");
  // Con la lista sin confirmar (la última consulta volvió vacía) no se dice «vigentes»: se dice qué trajo cada consulta.
  const held = heldText(data, "hydro", now.length === 1);
  let rivers = now.length
    ? `Ríos: ${now.length === 1 ? "1 aviso" : `${now.length} avisos`}${held ? "" : now.length === 1 ? " vigente" : " vigentes"}: ${esc(detail)}.${held ? ` ${held}` : ""}`
    : "Ríos: sin avisos vigentes en la última consulta.";
  if (next) rivers += ` ${next === 1 ? "Además, 1 aviso próximo" : `Además, ${next} avisos próximos`}.`;
  // D80: el nivel de cada aviso en Piura (warningPiuraLevel), no el más alto del país; los vigentes primero; en negrita
  // solo con nivel 3 o más en Piura. Sin los que reemplaza una actualización («… (ACTUALIZACIÓN DEL AVISO 515)»).
  const piura = (w) => warningPiuraLevel(w, data) || 0;
  const all = (data.weather_warnings || []).filter((w) => isRain(w.title) && warningPhase(w) !== "vencido");
  const replaced = new Set(all.flatMap((w) => updatedNumbers(w.title)));
  const rain = all.filter((w) => !replaced.has(w.number))
    .sort((a, b) => (warningPhase(a) === "proximo") - (warningPhase(b) === "proximo") || piura(b) - piura(a));
  const span = (w) => (warningPhase(w) === "proximo" ? `del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}` : `vigente hasta el ${senamhiDate(w.end)}`);
  const level = (w) => warningPiuraText(w, data);
  let lluvia = "Lluvia: sin avisos en la última consulta.";
  if (rain.length === 1) lluvia = `Lluvia: aviso ${level(rain[0])}, ${span(rain[0])}.`;
  else if (rain.length) {
    const same = rain.every((w) => level(w) === level(rain[0]));
    const parts = rain.map((w, i) => `${i ? "otro" : "uno"}${same ? "" : ` ${level(w)},`} ${span(w)}`);
    lluvia = `Lluvia: ${COUNT_WORD[rain.length] || rain.length} avisos${same ? ` ${level(rain[0])}` : ""}: ${parts.slice(0, -1).join("; ")} y ${parts[parts.length - 1]}.`;
  }
  if (rain.length && heldSince(data, "weather")) lluvia += ` ${heldText(data, "weather")}`;
  const strong = rain.some((w) => piura(w) >= 3);
  return [rivers, strong ? `<strong>${lluvia}</strong>` : lluvia];
}

// ---------- Botones «i» con el glosario (estaban en principal.js; D82: también fuera de la portada) ----------

// Explicaciones cortas de los botones «i», tomadas del glosario (la tendencia en 6 horas es la de D33).
const GLOSS = {
  "m3/s": ["m³/s", `Metros cúbicos por segundo, la unidad del caudal: cuánta agua pasa por el río en un segundo. Un metro cúbico son ${num(1000)} litros. Con ${num(1000)}${NBSP}m³/s, el río llenaría una piscina olímpica cada dos segundos y medio.`],
  // D82: «altura del agua» y no «nivel», que el sitio usa para los niveles 2, 3 y 4 de los avisos.
  m: ["la altura del agua en metros", "Altura del agua en la regla o el sensor de la estación, en metros. Cada estación tiene su propio cero: una altura no se compara con la de otra estación."],
  umbral: ["un umbral", "Valor de caudal o de altura del agua que SENAMHI fija para cada estación. Al pasarlo, el río pasa de un estado a otro: normal, amarillo, naranja o rojo. Cada estación tiene los suyos; el observatorio no fija umbrales propios."],
  tendencia: ["la tendencia", `Cómo cambió el caudal en las últimas 6 horas (en las últimas 3, si falta el dato de hace 6). «Subiendo» quiere decir que aumentó al menos un 5${NBSP}%, o 5${NBSP}m³/s si el río trae poca agua; «bajando», lo mismo hacia abajo; si no, «estable». Si en las últimas 3 horas va al revés, «subió y ahora baja» o «bajó y ahora sube». La calcula el observatorio: describe lo que ya pasó, no es un pronóstico.`],
  // Las estaciones que miden nivel usan 5 cm en vez de 5 m³/s (TREND_ABS en pipeline/transform/derive.py).
  "tendencia-m": ["la tendencia", `Cómo cambió la altura del agua en las últimas 6 horas (en las últimas 3, si falta el dato de hace 6). «Subiendo» quiere decir que subió al menos un 5${NBSP}%, o 5${NBSP}cm si la altura es baja; «bajando», lo mismo hacia abajo; si no, «estable». Si en las últimas 3 horas va al revés, «subió y ahora baja» o «bajó y ahora sube». La calcula el observatorio: describe lo que ya pasó, no es un pronóstico.`],
  // D82: para el semáforo de Mi zona.
  aviso: ["el nivel de un aviso", "SENAMHI da a cada aviso un nivel: 2 (moderado), 3 (fuerte) o 4 (extremo). El del aviso es el más alto en todo el país; en cada distrito puede ser menor o no haber aviso. El sitio usa el de los distritos de Piura, del mapa del aviso."],
  quebrada: ["la activación de quebradas", "Una quebrada es un cauce que pasa seco casi todo el año y lleva agua cuando llueve fuerte, a veces como huaico: lodo y piedras. SENAMHI marca las zonas donde prevé que pueden activarse, con nivel 2, 3 o 4."],
};

// Término del glosario de cada botón «i» (id de su <dt> en glosario.html).
const GLOSS_ID = { "m3/s": "m3s", m: "nivel", umbral: "umbral", tendencia: "tendencia", "tendencia-m": "tendencia",
  aviso: "nivel-de-aviso", quebrada: "quebrada" };

// Botón «i» con su explicación: un <details>, que funciona con el dedo, con el teclado y sin JavaScript. La
// explicación se abre debajo de la línea, a lo ancho de la tarjeta (style.css).
function info(key) {
  const [term, text] = GLOSS[key];
  return `<details class="info"><summary>${icon("info", "s")}<span class="sr-only">Qué es ${term}</span></summary><div class="info-pop">${text} <a href="glosario.html#${GLOSS_ID[key]}">Ver el glosario</a></div></details>`;
}

// Un botón «i» abierto a la vez: un toque fuera lo cierra; Escape también, sin cerrar la estación (root: donde están los
// botones; en la portada, el panel). Una vez por página.
function setupInfo(root = document.body) {
  document.addEventListener("click", (ev) => {
    document.querySelectorAll("details.info[open]").forEach((d) => { if (!d.contains(ev.target)) d.open = false; });
  });
  root.addEventListener("keydown", (ev) => {
    const open = ev.key === "Escape" && ev.target.closest && ev.target.closest("details.info[open]");
    if (!open) return;
    ev.preventDefault();
    open.open = false;
    open.querySelector("summary").focus();
  });
}

// ---------- Compartir el boletín ----------

// Botones de compartir de la página: [data-share="wa"], [data-share="copy"] y su mensaje [data-share="msg"].
// Sin conexión quedan apuntando al archivo de texto. Solo en la portada, que muestra el boletín (pre.bulletin): Mi zona
// comparte su propio texto (bindShare con el texto del lugar, D62).
async function setupShare() {
  if (!document.querySelector("pre.bulletin")) return;
  let text = "";
  try {
    const res = await fetch(BULLETIN_URL, { cache: "no-cache" });
    if (res.ok) text = await res.text();
  } catch (_) { /* sin conexión: los botones quedan apuntando al archivo */ }
  if (!text) return;
  state.bulletin = text;
  const pre = document.querySelector("pre.bulletin");
  if (pre) pre.textContent = text.trim();
  bindShare(document);
  setupImageShare();
  // «Ver la imagen» (D82): la de esta actualización, no una copia anterior del navegador; se baja solo al abrirla.
  document.querySelectorAll(".share-img img").forEach((img) => { img.src = `${BULLETIN_PNG}?v=${Date.now()}`; });
}

// D82: la imagen del boletín (data/boletin.png) como botón principal, con el menú de compartir del teléfono (Web Share con
// un archivo: en WhatsApp llega como imagen). Solo en una pantalla táctil que puede compartir un PNG; entonces el texto por
// WhatsApp pasa a segundo botón («Texto por WhatsApp») y «Descargar imagen» se oculta. La imagen se baja antes del toque
// (al acercarse el dedo o al llegar al bloque): el menú de compartir tiene que abrirse enseguida después del toque. Con
// el dato viejo, va con la misma nota que el texto (staleShareNote). Si compartir falla (no por cancelar), se descarga.
const BULLETIN_PNG = "data/boletin.png";
function canShareImage() {
  try {
    return !!(matchMedia("(pointer: coarse)").matches && navigator.canShare
      && navigator.canShare({ files: [new File([""], "b.png", { type: "image/png" })] }));
  } catch (_) { return false; }
}
function setupImageShare() {
  const btn = document.querySelector('[data-share="img"]');
  if (!btn || !canShareImage()) return;
  btn.hidden = false;
  document.querySelectorAll('.hl-share [data-share="wa"]').forEach((a) => {
    a.classList.remove("wa");
    a.classList.add("wa-text");
    const label = a.querySelector("span");
    if (label) label.textContent = "Texto por WhatsApp";
  });
  document.querySelectorAll('.hl-share [data-share="png"]').forEach((a) => { a.hidden = true; });
  const msg = btn.parentElement.parentElement.querySelector('[data-share="msg"]');
  let file = null, asked = null;
  const load = () => {
    if (!asked) {
      asked = fetch(BULLETIN_PNG, { cache: "no-cache" })
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => { file = blob ? new File([blob], "observatorio-rio-piura.png", { type: "image/png" }) : null; })
        .catch(() => { asked = null; });
    }
    return asked;
  };
  btn.addEventListener("pointerdown", load);
  btn.addEventListener("focus", load);
  if (window.IntersectionObserver) {
    const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { load(); seen.disconnect(); } });
    seen.observe(btn);
  }
  btn.onclick = async () => {
    if (!file) await load();
    if (!file) {
      if (msg) msg.textContent = "No se pudo bajar la imagen. Revise su conexión y vuelva a intentar, o use «Texto por WhatsApp».";
      return;
    }
    const note = staleShareNote(state.data);
    try {
      await navigator.share(note ? { files: [file], text: note } : { files: [file] });
      if (msg) msg.textContent = "";
    } catch (err) {
      if (err && err.name === "AbortError") return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = "observatorio-rio-piura.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (msg) msg.textContent = "No se pudo abrir el menú de compartir: la imagen se guardó en el teléfono. Adjúntela en WhatsApp.";
    }
  };
}

// D76 (auditoría A5): el boletín como se comparte. Pasados los 180 minutos del dato (isStale, el mismo plazo del
// recuadro de datos desactualizados), empieza con «Dato de hace X horas» y la hora del boletín: quien lo recibe por
// WhatsApp no ve la página. Las horas se cuentan al momento de compartir. Texto plano; sin boletín, "".
function bulletinShareText(text, data) {
  const note = staleShareNote(data);
  if (!text || !note) return text || "";
  return `${note}

${text}`;
}

// «Dato de hace 8 horas (boletín del 22 dic, 22:20, hora de Perú).», pasados los 180 minutos del dato; si no, "". La
// usan el texto y, desde D82, la imagen del boletín.
function staleShareNote(data) {
  const gen = data && data.generated_at_utc;
  if (!gen || !isStale(gen, data)) return "";
  const h = Math.floor((Date.now() - Date.parse(gen)) / HOUR_MS);
  return `Dato de hace ${h} ${h === 1 ? "hora" : "horas"} (boletín del ${dayHour(gen)}, hora de Perú).`;
}

// Los botones de compartir de root con un texto: el boletín (state.bulletin, con bulletinShareText) o, en Mi zona, el
// del lugar (D62; desde D79, una función que lo arma al momento). El enlace de WhatsApp y «Copiar texto» toman el texto
// al tocarlos.
function bindShare(root, text) {
  const bulletin = text === undefined;
  const get = () => (bulletin ? bulletinShareText(state.bulletin, state.data) : typeof text === "function" ? text() : text);
  if (!get()) return;
  root.querySelectorAll('[data-share="wa"]').forEach((a) => {
    a.href = "https://wa.me/?text=" + encodeURIComponent(get());
    a.onclick = () => { a.href = "https://wa.me/?text=" + encodeURIComponent(get()); };
  });
  root.querySelectorAll('[data-share="copy"]').forEach((btn) => {
    const msg = btn.parentElement.parentElement.querySelector('[data-share="msg"]');
    btn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(get());
        if (msg) msg.textContent = `${bulletin ? "Boletín copiado" : "Mensaje copiado"}. Péguelo en WhatsApp.`;
      } catch (_) {
        // El botón se llama «Enviar por WhatsApp» en la portada y «Compartir mi zona por WhatsApp» en Mi zona.
        if (msg) msg.textContent = "No se pudo copiar. Use el botón de WhatsApp.";
      }
    };
  });
}

// ---------- Mapas de Lluvia y Quebradas (D60) ----------

// Caja de un mapa y su encuadre (D60; Lluvia y Quebradas): el recuadro con información (info: [x, y, ancho, alto] en
// unidades del dibujo, sin margen) a lo ancho de la columna (width px), con pad px de margen a cada lado (16 px más
// medio ícono: el ícono más alejado queda a 16 px del borde) y como mucho maxH px de alto; si con ese ancho pasaría de
// maxH, el mapa se angosta (va centrado). Devuelve { w, h, view }: la caja en px y la vista, con la misma forma que la
// caja, en unidades.
function fitFrame(info, width, maxH, pad) {
  const [x, y, w, h] = info;
  let s = (width - 2 * pad) / w;
  if (maxH && h * s + 2 * pad > maxH) s = (maxH - 2 * pad) / h;
  if (!(s > 0)) return { w: width, h: maxH || width, view: info.slice() };
  const m = pad / s;
  return { w: w * s + 2 * pad, h: h * s + 2 * pad, view: [x - m, y - m, w + 2 * m, h + 2 * m].map((v) => Math.round(v * 10) / 10) };
}

// Nivel 4 con cuadriculado diagonal además del rojo (D78, auditoría D4): entre los rellenos de los niveles 3 y 4 el
// contraste es de 1,6 a 1,9, y sin color no se distinguen. Cuadriculado y no rayado: el rayado simple es «no se sabe» en
// el mapa de Mi zona. Patrón SVG con id, lado en unidades del dibujo y escala (para que se vea igual con cualquier
// encuadre); los colores salen de .h4-bg y .h4-ln en style.css.
function level4Pattern(id, size = 7, scale = 1) {
  const h = size / 2;
  return `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)${scale === 1 ? "" : ` scale(${scale})`}">`
    + `<rect class="h4-bg" width="${size}" height="${size}"/><path class="h4-ln" d="M${h} 0V${size}M0 ${h}H${size}"/></pattern>`;
}

// ---------- Dos columnas sin una columna muerta (D60) ----------

// En la computadora (desde min px), la columna más corta de un par acompaña el desplazamiento (clase «stick»: sticky
// arriba) mientras la otra sigue, si cabe entera en la pantalla. Así, al bajar por una lista larga, el mapa no queda
// atrás como una columna muerta, ni el riel junto a un mapa alto. Se vuelve a medir cuando cambia el alto de alguna
// (una pregunta que se abre, la lista que crece, los datos que llegan) o el tamaño de la ventana. Las dos columnas
// deben ir con align-items: start en su grilla, para que cada una tenga su alto natural.
function stickShorter(a, b, min = 900) {
  if (!a || !b) return () => {};
  const wide = matchMedia(`(min-width: ${min}px)`);
  let frame = 0;
  const update = () => {
    frame = 0;
    const ha = a.offsetHeight, hb = b.offsetHeight;
    const [short, long] = ha <= hb ? [a, b] : [b, a];
    long.classList.remove("stick");
    short.classList.toggle("stick", wide.matches && short.offsetHeight < innerHeight - 32 && long.offsetHeight > short.offsetHeight + 8);
  };
  const later = () => { if (!frame) frame = requestAnimationFrame(update); };
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(later);
    ro.observe(a);
    ro.observe(b);
  }
  window.addEventListener("resize", later);
  if (wide.addEventListener) wide.addEventListener("change", later);
  update();
  return later;
}

// ---------- Carga de los datos ----------

// Qué estaciones tienen dato al día. Cambia con el reloj aunque el JSON sea el mismo.
function liveKey(data) {
  return data.stations.map((s) => (isLive(s, data) ? 1 : 0)).join("");
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (_) { return null; }
}

// Un solo latest.json por carga. Si hay copia guardada en el teléfono, se muestra primero; si la descarga
// falla, se queda la copia, con su hora. hooks: render(data, fromCache), failed() si no hay nada que mostrar y,
// opcional, tick(data) cuando solo avanza el reloj (los mismos datos), para lo que depende de la hora.
function startData(hooks) {
  const draw = (data, fromCache) => {
    state.data = data;
    state.fromCache = fromCache;
    state.liveKey = liveKey(data);
    hooks.render(data, fromCache);
  };
  // Una copia guardada que no calza con este código (de otra versión del sitio, sin algún campo) no debe cortar
  // la carga: se descarta, se borra del teléfono y se sigue con la descarga. Devuelve si se pudo dibujar.
  const drawSaved = (data) => {
    try {
      draw(data, true);
      return true;
    } catch (err) {
      console.warn("Copia guardada descartada:", err);
      Object.assign(state, { data: null, fromCache: false, liveKey: "" });
      try { localStorage.removeItem(CACHE_KEY); } catch (_) { /* almacenamiento no disponible */ }
      return false;
    }
  };
  // Sin datos nuevos (sin conexión, error o solo la copia de sw.js): queda lo que hay en pantalla o, si no hay nada,
  // la copia más reciente entre la del teléfono y la de sw.js.
  const offline = (copy) => {
    state.searching = false;
    if (!state.data) {
      const saved = [readCache(), copy].filter(Boolean).sort((a, b) => String(b.generated_at_utc).localeCompare(String(a.generated_at_utc)));
      if (!saved.some(drawSaved)) hooks.failed();
    } else if (liveKey(state.data) !== state.liveKey) {
      // Sin conexión con la página abierta: se vuelve a mirar qué estaciones siguen al día, para que un
      // estado no parezca actual indefinidamente, y la línea de «Actualizado hace…» sigue avanzando.
      draw(state.data, true);
    } else {
      renderHeader(state.data, true);
      if (hooks.tick) hooks.tick(state.data);
    }
  };
  async function load() {
    if (!state.data) {
      const cached = readCache();
      // Mientras dura esta descarga, la línea de la hora dice «buscando datos nuevos…» (renderHeader).
      state.searching = !!cached;
      if (cached) drawSaved(cached);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    // La portada pide latest.json desde <head>, antes de que lleguen los scripts (window.obsLatest): la
    // primera carga usa esa misma respuesta, sin pedirla dos veces.
    const primed = window.obsLatest;
    window.obsLatest = null;
    try {
      const res = primed
        ? await Promise.race([primed, new Promise((resolve) => { ctrl.signal.addEventListener("abort", () => resolve(null)); })])
        : await fetch(DATA_URL, { cache: "no-cache", signal: ctrl.signal });
      if (!res) throw new Error("Sin respuesta de " + DATA_URL);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      // Sin red, sw.js responde con su última copia: cuenta como dato guardado, no como dato nuevo.
      if (res.headers && res.headers.get(SW_COPY_HEADER)) {
        offline(data);
        return;
      }
      // Con los mismos datos solo cambia la línea de actualización, salvo que una estación haya dejado
      // de tener dato al día: entonces se vuelve a dibujar todo sin su estado.
      const same = state.data && !state.fromCache && data.generated_at_utc === state.data.generated_at_utc && liveKey(data) === state.liveKey;
      if (same) {
        renderHeader(data, false);
        if (hooks.tick) hooks.tick(data);
      } else {
        draw(data, false);
        setupShare();
      }
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) { /* almacenamiento no disponible */ }
    } catch (err) {
      console.error(err);
      offline(null);
    } finally {
      state.searching = false;
      clearTimeout(timer);
    }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
  load();
}
