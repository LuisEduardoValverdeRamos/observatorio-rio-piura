"use strict";

// Todo lo que muestra la página viene de data/latest.json; aquí no hay valores ni umbrales fijos.
const DATA_URL = "data/latest.json";
const BULLETIN_URL = "data/boletin.txt";
const SEASON_URL = "data/season.json";
const CACHE_KEY = "observatorio-piura:latest";
const REFRESH_MS = 10 * 60 * 1000;
const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;
const NBSP = " ";

const STATUS = {
  normal: { label: "NORMAL", cls: "s-normal" },
  amarillo: { label: "AMARILLO", cls: "s-amarillo" },
  naranja: { label: "NARANJA", cls: "s-naranja" },
  rojo: { label: "ROJO", cls: "s-rojo" },
};
const NO_STATUS = { label: "SIN UMBRAL", cls: "s-none" };
const NO_DATA = { label: "SIN DATO", cls: "s-none" };
const OLD_DATA = { label: "SIN DATO RECIENTE", cls: "s-none" };
const LEVEL_RANK = { normal: 0, amarillo: 1, naranja: 2, rojo: 3 };
const COUNT_WORD = { 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco", 6: "seis", 7: "siete", 8: "ocho", 9: "nueve", 10: "diez" };
const TH_KEYS = ["yellow", "orange", "red"];
const TH_NAME = { yellow: "amarillo", orange: "naranja", red: "rojo" };
const UNIT = { "m3/s": "m³/s", m: "m", mm: "mm", MMC: "millones de m³", mmc: "millones de m³", msnm: "m s. n. m." };
const TREND = { subiendo: "↑ subiendo", estable: "→ estable", bajando: "↓ bajando" };
const TREND_WORD = { subiendo: "↑ Subiendo", estable: "→ Estable", bajando: "↓ Bajando" };
const RIVER_NAME = { piura: "Río Piura", chira: "Río Chira", tumbes: "Río Tumbes" };
// Estaciones del cauce de cada río que van juntas en un gráfico, de aguas arriba hacia el mar, con su
// clase de color. El color va con la estación, no con su orden: si una falta, las otras no cambian.
const REACH = {
  piura: [["47E0415A", "c1"], ["47E0522C", "c2"], ["210503", "c3"]],
  chira: [["47E9177A", "c1"], ["47E09732", "c2"], ["47E0B1DE", "c3"]],
};
// Ñácara y Tambogrande: lo que viene hacia la ciudad y el Bajo Piura.
const UPSTREAM = ["47E0415A", "47E0522C"];
const CITY = "210503";
const AMOTAPE = "47E0B1DE";
const TZ = "America/Lima";
const SENAMHI_URL = "https://observatorio.senamhi.gob.pe/investigadores/agua/monitoreo-hidrologico";
const SMOOTH = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
const hourFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, weekday: "short", day: "numeric" });
const monthFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, month: "short" });

const state = { data: null, selected: null, mode: "72", season: null, situationHtml: "", mapCode: null, jumped: false };
const RED_NOTE = `Si el río pasa el umbral rojo, SENAMHI advierte «probable desborde del río». <a href="rio.html#capacidad">¿Cuánto aguanta el río?</a>`;

const $ = (id) => document.getElementById(id);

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

function ago(iso) {
  if (!iso) return "";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `hace ${h} h${min % 60 ? " " + (min % 60) + " min" : ""}`;
  return `hace ${Math.floor(h / 24)} días`;
}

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

// Plazo del dato viejo (D49, regla provisional del observatorio, pendiente de Luis): el color o la hora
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
  if (!isLive(s, data)) return OLD_DATA;
  if (!hasThresholds(s)) return NO_STATUS;
  return STATUS[s.status] || NO_STATUS;
}

// Color de la estación en mapas y recuadros: "none" si no hay estado actual ni un último dato en color.
function toneOf(s, data) {
  if (isOldAlert(s, data)) return s.status;
  return isLive(s, data) && hasThresholds(s) && STATUS[s.status] ? s.status : "none";
}

// Un último dato en color va con su etiqueta de borde punteado y, al lado, «Sin dato reciente».
function stationPill(s, data) {
  const st = stateOf(s, data);
  if (st.old) return `<span class="pill ${st.cls} pill-old">${st.label}</span> <span class="pill s-none">${OLD_DATA.label}</span>`;
  return `<span class="pill ${st.cls}">${st.label}</span>`;
}

// Estado en palabras, para lectores de pantalla: «rojo, sin dato reciente».
function stateWords(s, data) {
  const st = stateOf(s, data);
  return st.label.toLowerCase() + (st.old ? ", sin dato reciente" : "");
}

function levelPill(level) {
  const st = STATUS[level] || NO_STATUS;
  return `<span class="pill ${st.cls}">${st.label}</span>`;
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
// (o en 3 h) de al menos el 5 % del valor o 5 m³/s (0,05 m en nivel). Estimación del observatorio.
function lastTrend(s) {
  const pts = seriesOf(s).filter(([, v]) => v !== null);
  if (!pts.length) return null;
  const [t0, v0] = pts[pts.length - 1];
  const at = new Map(pts);
  const ref = at.has(t0 - 6 * HOUR_MS) ? at.get(t0 - 6 * HOUR_MS) : at.get(t0 - 3 * HOUR_MS);
  if (ref === undefined) return null;
  const floor = Math.max(0.05 * Math.abs(v0), s.unit === "m" ? 0.05 : 5);
  const d = v0 - ref;
  return d >= floor ? "subiendo" : d <= -floor ? "bajando" : "estable";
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

function trendCell(t, unit) {
  if (!t || !t.label) return "sin dato";
  const ref = t.delta_6h !== null ? `${signed(t.delta_6h, unit)} en 6 h` : t.delta_3h !== null ? `${signed(t.delta_3h, unit)} en 3 h` : "";
  return `${TREND[t.label]}${ref ? `<span class="cell-note">${ref}</span>` : ""}`;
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

function seriesOf(station) {
  // Las horas de la serie vienen en hora de Lima sin zona: se agrega el desfase fijo de Lima (−05:00).
  return station.series_72h.map(([t, v]) => [new Date(t + ":00-05:00").getTime(), v]);
}

// Eguiguren (SENAMHI) y Sánchez Cerro (PECHP) están en el mismo tramo urbano del río.
const isCity = (l) => l.to_code === CITY || /Sánchez Cerro|ciudad de Piura/i.test(l.to_name);

// ---------- Gráfico de líneas (SVG propio, sin librerías) ----------

function niceStep(range, parts) {
  const raw = range / parts;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10;
}

// Dibuja una o varias series con umbrales. Opciones:
//   series: [{name, cls, pts: [[t, v]], old (sin dato reciente)}], unit, th (umbrales), tMin, tMax,
//   mode: "hours" | "days", compact (miniatura sin ejes), area, now, endLabels, label.
// Devuelve los umbrales que quedaron fuera de la escala.
function lineChart(box, o) {
  const compact = !!o.compact;
  const W = Math.max(240, box.clientWidth || 600);
  const H = o.height || (compact ? 112 : 300);
  const m = compact ? { l: 1, r: 1, t: 16, b: 18 } : { l: 48, r: o.endLabels ? 124 : 14, t: 24, b: 30 };
  const maxGap = o.mode === "days" ? 1.5 * DAY_MS : 3 * HOUR_MS;
  const series = o.series.map((s) => ({ ...s, pts: s.pts.filter(([t, v]) => v !== null && t >= o.tMin && t <= o.tMax) }));
  const values = series.flatMap((s) => s.pts.map(([, v]) => v));
  if (values.length < 2) {
    box.innerHTML = `<p class="muted small">Sin datos suficientes para el gráfico.</p>`;
    return [];
  }
  const th = o.th || {};
  const limits = TH_KEYS.filter((k) => th[k] !== null && th[k] !== undefined);
  const vmax = Math.max(...values);
  let hi = vmax;
  const next = limits.map((k) => th[k]).find((v) => v > vmax);
  if (next !== undefined && (vmax <= 0 || next <= vmax * 3)) hi = next;
  if (!(hi > 0)) hi = 1;
  hi *= 1.12;
  const step = niceStep(hi, 5);
  if (!compact) hi = Math.ceil(hi / step) * step;
  const x = (t) => m.l + (t - o.tMin) / (o.tMax - o.tMin) * (W - m.l - m.r);
  const y = (v) => H - m.b - v / hi * (H - m.t - m.b);
  const x0 = m.l, x1 = W - m.r, yBase = y(0);

  // Franjas y líneas de umbral.
  let zones = "", lines = "", thLabels = "";
  const hidden = [];
  const inScale = limits.filter((k) => th[k] <= hi);
  const labelled = compact ? (inScale.find((k) => th[k] > vmax) || inScale[inScale.length - 1]) : null;
  limits.forEach((k, i) => {
    if (th[k] > hi) { hidden.push(`${TH_NAME[k]} ${val(th[k], o.unit)}`); return; }
    const top = limits[i + 1] !== undefined && th[limits[i + 1]] < hi ? th[limits[i + 1]] : hi;
    zones += `<rect class="zone zone-${k}" x="${x0}" y="${y(top).toFixed(1)}" width="${x1 - x0}" height="${(y(th[k]) - y(top)).toFixed(1)}"/>`;
    const text = compact ? (k === labelled ? `Umbral ${TH_NAME[k]} · ${val(th[k], o.unit)}` : "") : `Umbral ${TH_NAME[k]} · ${val(th[k], o.unit)}`;
    // Se prueban cuatro lugares (arriba o abajo de la línea, a la izquierda o a la derecha) y se elige
    // el primero que deja la curva a 12 px o más del texto; si ninguno, el que más se aleja.
    const ly = y(th[k]);
    const tw = text.length * 6.4;
    const spots = [[false, -5], [true, -5], [false, 14], [true, 14]].filter(([, dy]) => ly + dy > m.t - 4 && ly + dy < yBase - 2);
    const room = ([right, dy]) => {
      const xa = right ? x1 - 5 - tw : x0 + 5, xb = xa + tw, mid = ly + dy - 4;
      const d = series.flatMap((s) => s.pts.filter(([t]) => x(t) >= xa - 4 && x(t) <= xb + 4).map(([, v]) => Math.abs(y(v) - mid)));
      return d.length ? Math.min(...d) : 999;
    };
    const best = spots.find((sp) => room(sp) >= 12) || spots.slice().sort((a, b) => room(b) - room(a))[0] || [false, -5];
    const [atRight, dy] = best;
    // Si la curva pasa de todos modos por el rótulo, el rótulo lleva fondo para leerse sobre ella.
    const bg = text && room(best) < 12
      ? `<rect class="th-bg" x="${(atRight ? x1 - 8 - tw : x0 + 2).toFixed(1)}" y="${(ly + dy - 11).toFixed(1)}" width="${(tw + 6).toFixed(1)}" height="15"/>`
      : "";
    lines += `<g class="th th-${k}"><line x1="${x0}" x2="${x1}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}"/></g>`;
    if (text) thLabels += `<g class="th th-${k}">${bg}<text x="${atRight ? x1 - 5 : x0 + 5}" y="${(ly + dy).toFixed(1)}"${atRight ? ' text-anchor="end"' : ""}>${text}</text></g>`;
  });

  // Ejes.
  let grid = "";
  if (!compact) {
    for (let v = 0; v <= hi + 1e-9; v += step) {
      grid += `<line x1="${x0}" x2="${x1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${x0 - 7}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${num(v, step < 1 ? 1 : 0)}</text>`;
    }
    grid += `<text class="unit" x="0" y="11">${unitLabel(o.unit)}</text>`;
  }
  let xAxis = `<line class="base" x1="${x0}" x2="${x1}" y1="${yBase}" y2="${yBase}"/>`;
  if (o.mode === "days") {
    let lastMonth = "";
    for (const [t] of series[0].pts) {
      const month = monthFmt.format(t).replace(".", "");
      if (month !== lastMonth && lastMonth) {
        xAxis += `<line class="tick" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${m.t}" y2="${yBase}"/><text x="${(x(t) + 4).toFixed(1)}" y="${H - 9}">${month}</text>`;
      }
      lastMonth = month;
    }
  } else {
    // Medianoche de Lima = 05:00 UTC.
    for (let t = Math.floor((o.tMin - 5 * HOUR_MS) / DAY_MS) * DAY_MS + 5 * HOUR_MS; t <= o.tMax; t += DAY_MS) {
      if (t < o.tMin) continue;
      const label = weekdayFmt.format(t).replace(".", "").replace(",", "");
      xAxis += `<line class="tick" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${m.t}" y2="${yBase}"/>`;
      if (x1 - x(t) > 46) xAxis += `<text x="${(x(t) + 4).toFixed(1)}" y="${H - (compact ? 4 : 9)}">${label}</text>`;
    }
  }

  // Series: tramos continuos; la línea y el área se cortan donde falta un dato.
  let paths = "", ends = "";
  const labels = [];
  series.forEach((s, i) => {
    const runs = [];
    let run = null, prev = null;
    for (const [t, v] of s.pts) {
      if (!run || t - prev > maxGap) runs.push(run = []);
      run.push([x(t).toFixed(1), y(v).toFixed(1)]);
      prev = t;
    }
    const d = runs.map((r) => "M" + r.map((q) => q.join(",")).join("L")).join("");
    if (o.area && i === 0) {
      paths += `<path class="area ${s.cls || ""}" d="${runs.filter((r) => r.length > 1).map((r) => `M${r[0][0]},${yBase}L${r.map((q) => q.join(",")).join("L")}L${r[r.length - 1][0]},${yBase}Z`).join("")}"/>`;
    }
    const cls = `${s.cls || ""}${s.old ? " old" : ""}`;
    paths += `<path class="series ${cls}" d="${d}"/>`;
    const last = s.pts[s.pts.length - 1];
    if (last) {
      ends += `<circle class="end ${cls}" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="${compact ? 3 : 4}"/>`;
      labels.push({ y: y(last[1]), cls: s.cls || "", name: s.name, value: last[1], old: s.old });
    }
  });
  let endText = "";
  if (o.endLabels) {
    labels.sort((a, b) => a.y - b.y);
    labels.forEach((l, i) => { if (i && l.y - labels[i - 1].y < 34) l.y = labels[i - 1].y + 34; });
    const over = labels.length ? labels[labels.length - 1].y - (yBase - 16) : 0;
    if (over > 0) labels.forEach((l) => { l.y -= over; });
    endText = labels.map((l) => `<g class="endlabel"><rect class="swatch ${l.cls}" x="${x1 + 12}" y="${(l.y + 0.5).toFixed(1)}" width="10" height="3"/><text x="${x1 + 27}" y="${(l.y + 6).toFixed(1)}">${esc(l.name)}</text><text class="v${l.old ? " old" : ""}" x="${x1 + 27}" y="${(l.y + 21).toFixed(1)}">${l.old ? "sin dato reciente" : val(l.value, o.unit)}</text></g>`).join("");
  }
  const nowLine = o.now ? `<g class="now"><line x1="${x(o.now).toFixed(1)}" x2="${x(o.now).toFixed(1)}" y1="${m.t - 6}" y2="${yBase}"/><text x="${(x(o.now) - 4).toFixed(1)}" y="${m.t - 9}" text-anchor="end">ahora</text></g>` : "";

  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.label || "Gráfico")}">
      ${zones}<g class="grid axis">${grid}</g><g class="axis">${xAxis}</g>${lines}${paths}${thLabels}${nowLine}${ends}${endText}
      ${compact ? "" : `<line class="cross" y1="${m.t}" y2="${yBase}" visibility="hidden"/><rect class="hit" x="${x0}" y="0" width="${x1 - x0}" height="${H}" fill="transparent"/>`}
    </svg>${compact ? "" : `<div class="tip" hidden></div>`}`;
  if (compact) return hidden;

  // Cursor: muestra la hora y el valor de cada serie en el punto más cercano.
  const svg = box.querySelector("svg"), hit = box.querySelector(".hit"), cross = box.querySelector(".cross"), tip = box.querySelector(".tip");
  const times = [...new Set(series.flatMap((s) => s.pts.map(([t]) => t)))].sort((a, b) => a - b);
  const maps = series.map((s) => new Map(s.pts));
  const move = (ev) => {
    const rect = svg.getBoundingClientRect();
    const t = o.tMin + ((ev.clientX - rect.left) * (W / rect.width) - m.l) / (W - m.l - m.r) * (o.tMax - o.tMin);
    let best = times[0];
    for (const p of times) if (Math.abs(p - t) < Math.abs(best - t)) best = p;
    const cx = x(best);
    cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
    const when = o.mode === "days" ? day(best) : dayHour(best);
    const rows = series.map((s, i) => (maps[i].has(best) ? `${series.length > 1 ? `<span class="sw ${s.cls || ""}"></span>${esc(s.name)}: ` : ""}<strong>${val(maps[i].get(best), o.unit)}</strong>` : "")).filter(Boolean);
    tip.hidden = false;
    tip.innerHTML = `<span class="tip-time">${when}</span>${rows.map((r) => `<span class="tip-row">${r}</span>`).join("")}`;
    tip.style.left = `${Math.min(Math.max(cx * rect.width / W, 80), rect.width - 80)}px`;
  };
  const leave = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", leave);
  return hidden;
}

function window72() {
  const tMax = Date.now();
  return { tMin: tMax - 72 * HOUR_MS, tMax };
}

// ---------- Situación actual ----------

function renderHeader(data, fromCache) {
  if (!$("updated")) return;
  const gen = data.generated_at_utc;
  let html = `Actualizado ${ago(gen)} · ${dayHour(gen)}, hora de Perú · datos provisionales de SENAMHI`;
  if (fromCache) html += " · no se pudo actualizar: se muestran los últimos datos guardados en este teléfono";
  // Una fuente caída no merece un recuadro: si eso deja un dato atrasado, lo avisa el recuadro de abajo.
  const failed = data.sources.filter((s) => !s.ok).length;
  if (failed) html += ` · ${failed === 1 ? "1 fuente no respondió" : `${failed} fuentes no respondieron`} (<a href="estado.html">ver</a>)`;
  $("updated").innerHTML = html;

  if (!$("stale")) return;
  const stale = data.stations.filter((s) => s.key && isStale(s.time_local, data));
  const senamhi = `<a href="${safeUrl(data.project.senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>`;
  let msg = "";
  if (isStale(gen, data)) {
    msg = `Datos desactualizados: la última actualización fue ${ago(gen)}. Consulte el ${senamhi}.`;
  } else if (stale.length) {
    msg = `Sin dato reciente de ${listJoin(stale.map((s) => `${esc(s.name)} (${s.time_local ? `último dato ${ago(s.time_local)}` : "sin dato en 72 horas"})`))}.`;
  }
  $("stale").hidden = !msg;
  if ($("stale").innerHTML !== msg) $("stale").innerHTML = msg;
}

function renderRainNotice(data) {
  const rain = data.weather_warnings.filter((w) => isRain(w.title) && (w.level_code || 0) >= 3)
    .sort((a, b) => (b.level_code || 0) - (a.level_code || 0));
  if (!rain.length) { $("rain-notice").innerHTML = ""; return; }
  const span = (w) => (w.status === "Próximo" ? `del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}` : `vigente hasta el ${senamhiDate(w.end)}`);
  // «Vigente hasta el 5 dic.» / «Dos avisos: uno vigente hasta el 5 dic y otro del 6 al 8 dic.»
  const count = { 2: "Dos", 3: "Tres", 4: "Cuatro" }[rain.length] || rain.length;
  const parts = rain.map((w, i) => `${i ? "otro" : "uno"} ${span(w)}`);
  const text = rain.length === 1
    ? `${span(rain[0]).charAt(0).toUpperCase()}${span(rain[0]).slice(1)}.`
    : `${count} avisos: ${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}.`;
  $("rain-notice").innerHTML = `<p class="notice"><strong>Aviso de lluvias de SENAMHI, nivel ${warningLevel(rain[0].level)}.</strong> ${text} <a href="avisos.html">Ver avisos</a></p>`;
}

// Si en las últimas 36 h pasó una crecida por la estación (pico de 300 m³/s o más, un 20 % sobre el
// caudal de ahora), esa agua todavía puede estar en camino a la ciudad. Devuelve las horas desde el pico.
function passedPeak(s) {
  if (!s.peak_72h || s.peak_72h.value < 300 || s.peak_72h.value < 1.2 * (s.value || 0)) return null;
  const hours = s.downstream.filter(isCity).map((l) => l.hours_max || 0);
  const since = (Date.now() - new Date(s.peak_72h.time_local).getTime()) / HOUR_MS;
  return since <= Math.min(36, hours.length ? Math.max(...hours) : 36) ? Math.round(since) : null;
}

// Lo que le importa al Bajo Piura, en una línea: qué viene de aguas arriba y, si el caudal sube, cuándo
// llegaría a la ciudad. Además de la tendencia, se mira si en las últimas 36 h pasó una crecida por
// Ñácara o Tambogrande que todavía puede estar en camino. Devuelve texto plano.
function bajoSummary(by, data) {
  const up = UPSTREAM.map((c) => by[c]).filter(Boolean);
  const ok = up.filter((s) => isLive(s, data));
  const names = (list) => list.map((s) => s.name).join(" y ");
  // Un último dato en color cuenta como si la estación siguiera sobre el umbral, con su hora.
  const high = up.filter((s) => toneOf(s, data) !== "none" && s.status !== "normal");
  const rising = ok.filter((s) => s.trend.label === "subiendo");
  // Una estación cortada mientras subía también cuenta, con su último dato.
  const risingOld = up.filter((s) => !isLive(s, data) && !high.includes(s) && s.value !== null && !oldExpired(s) && lastTrend(s) === "subiendo");
  const noData = up.filter((s) => !isLive(s, data) && !high.includes(s) && !risingOld.includes(s));
  const since = (s) => ` (último dato ${atTime(s.time_local)}; sin dato desde entonces)`;
  const level = (s) => `${s.name} en ${STATUS[s.status].label.toLowerCase()}${isLive(s, data) ? "" : since(s)}`;
  const what = high.length ? listJoin(high.map(level))
    : [rising.length ? `el caudal sube en ${names(rising)}` : "", ...risingOld.map((s) => `el caudal subía en ${s.name}${since(s)}`)].filter(Boolean).join("; ");
  const moving = up.map((s) => arrival(s, data)).filter((a) => a.moving);
  if (moving.length) {
    const first = Math.min(...moving.map((a) => a.from));
    const last = Math.max(...moving.map((a) => a.to));
    return `${what}. Esa agua llegaría a la ciudad ${windowText(first, last)} (estimación${moving.some((a) => a.old) ? " con el último dato" : ""}).`;
  }
  if (high.length || rising.length || risingOld.length) return `${what}.`;
  const onTheWay = ok.filter((s) => passedPeak(s) !== null);
  if (onTheWay.length) return onTheWay.map((s) => `por ${s.name} pasó una crecida hace ${passedPeak(s)} h (máximo de ${val(s.peak_72h.value, s.unit)}). Esa agua puede estar en camino a la ciudad.`).join(" ");
  if (noData.length) return `sin dato reciente de ${names(noData)}.`;
  return `aguas arriba (${names(up).replace(/Puente /g, "")}), caudal normal y sin subir.`;
}

// Barra de umbrales: dónde está el caudal respecto de los niveles de SENAMHI. La escala llega un 30 %
// más allá del umbral rojo (o del caudal actual, si es mayor), para que el rojo también se vea.
// Sin dato al día, la marca solo va si el último dato estaba sobre un umbral, punteada.
function gauge(s, data) {
  const th = s.thresholds;
  if (!th || th.yellow === null || th.orange === null || th.red === null) return "";
  const live = isLive(s, data), old = isOldAlert(s, data);
  const marked = live || old;
  const max = Math.max(th.red * 1.3, (marked ? s.value || 0 : 0) * 1.08);
  const pct = (v) => Math.max(0, Math.min(100, 100 * v / max));
  const zones = [["normal", 0, th.yellow], ["amarillo", th.yellow, th.orange], ["naranja", th.orange, th.red], ["rojo", th.red, max]];
  const mark = marked ? `<span class="g-mark${old ? " old" : ""}" style="left:${pct(s.value).toFixed(1)}%"></span>` : "";
  const now = live ? ` Ahora: ${val(s.value, s.unit)}.` : old ? ` ${lastData(s, data)}; sin dato desde entonces.` : "";
  const text = `Umbrales de SENAMHI en ${s.name}: amarillo desde ${val(th.yellow, s.unit)}, naranja desde ${val(th.orange, s.unit)} y rojo desde ${val(th.red, s.unit)}.${now}`;
  return `<div class="gauge" role="img" aria-label="${esc(text)}">
    <div class="g-bar">${zones.map(([name, a, b]) => `<span class="g-zone s-${name}" style="left:${pct(a).toFixed(1)}%;width:${(pct(b) - pct(a)).toFixed(1)}%"></span>`).join("")}${mark}</div>
    <div class="g-scale" aria-hidden="true">${zones.slice(1).map(([name, a]) => `<span style="left:${pct(a).toFixed(1)}%">${name}<b class="num">${num(a, decimals(s.unit))}</b></span>`).join("")}</div>
  </div>`;
}

function riverPanel(id, river, place, s, lines, data) {
  const live = isLive(s, data);
  const when = !s.time_local ? "sin dato en 72 horas" : live ? `dato de las ${hour(s.time_local)}` : `<strong>último dato: ${dayHour(s.time_local)}, ${ago(s.time_local)}</strong>`;
  const trend = !live || !s.trend.label ? "Sin dato de tendencia" : `${TREND_WORD[s.trend.label]}${s.trend.delta_6h !== null ? ` · ${signed(s.trend.delta_6h, s.unit)} en 6 h` : ""}`;
  return `<article class="river-panel st-${toneOf(s, data)}${live ? "" : " st-old"}">
    <div class="panel-head"><h2>${river} <span>${place}</span></h2><span class="panel-pills">${stationPill(s, data)}</span></div>
    <div class="panel-value"><span class="big num${live ? "" : " old"}">${num(s.value, decimals(s.unit))}</span><span class="unit">${unitLabel(s.unit)}</span><span class="panel-trend">${trend}</span></div>
    <div class="chart mini" id="mini-${id}"></div>
    <p class="panel-note">${esc(s.name)} · últimas 72 horas · ${when} · <a href="rios.html#e-${encodeURIComponent(s.code)}">ampliar el gráfico</a></p>
    ${gauge(s, data)}
    ${lines.filter(Boolean).map((t) => `<p class="panel-line">${t}</p>`).join("")}
  </article>`;
}

function renderSituation(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by[CITY], amotape = by[AMOTAPE];
  let html = "";
  if (city) html += riverPanel("piura", "Río Piura", "en la ciudad de Piura", city, [`<strong>Bajo Piura:</strong> ${esc(bajoSummary(by, data))} <a href="bajo-piura.html">Ver Bajo Piura</a>`, RED_NOTE], data);
  if (amotape) {
    const warn = warningFor(amotape, data);
    html += riverPanel("chira", "Río Chira", "en Amotape", amotape, [
      warn && warn.danger ? `<strong>Aviso de SENAMHI N.° ${esc(warn.number)}:</strong> ${esc(warn.danger.split(". ")[0].replace(/\.$/, "").toLowerCase())}. <a href="avisos.html">Ver aviso</a>` : "",
      "El Chira no pasa por el Bajo Piura.",
    ], data);
  }
  if (state.situationHtml !== html) {
    state.situationHtml = html;
    $("situation").innerHTML = html;
  }
  const say = [city && `Río Piura en la ciudad: ${stateWords(city, data)}`,
    amotape && `Río Chira en Amotape: ${stateWords(amotape, data)}`].filter(Boolean).join(". ");
  if ($("sr-status") && state.said !== say) { state.said = say; $("sr-status").textContent = say + "."; }
  drawMinis(data);
}

// Gráfico de 72 horas de cada río, con sus umbrales: va encima de la barra.
function drawMinis(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  for (const [id, code] of [["piura", CITY], ["chira", AMOTAPE]]) {
    const s = by[code], box = $(`mini-${id}`);
    if (!s || !box) continue;
    lineChart(box, { series: [{ name: s.name, cls: "c3", pts: seriesOf(s), old: !isLive(s, data) }], unit: s.unit, th: s.thresholds, ...window72(), compact: true, area: true, label: `${s.name}: últimas 72 horas` });
  }
}

// ---------- Mapa ----------

// Las estaciones se dibujan sobre el mapa base (site/_inc/mapa.svg) con su misma proyección.
// Alamor queda a 2 px de La Ardilla: se corre un poco para que se pueda tocar.
const NUDGE = { "47E0D438": [-9, 5] };
function renderMap(data) {
  const svg = document.querySelector(".basin-map");
  const layer = $("map-stations");
  const { lon0, lat0, kx, ky } = svg.dataset;
  const [, , width, height] = svg.getAttribute("viewBox").split(" ").map(Number);
  const spots = data.stations
    .map((s) => ({ s, x: (s.lon - lon0) * kx + (NUDGE[s.code] || [0, 0])[0], y: (lat0 - s.lat) * ky + (NUDGE[s.code] || [0, 0])[1] }))
    .filter((p) => p.x > 4 && p.x < width - 4 && p.y > 4 && p.y < height - 4)
    .sort((a, b) => a.s.key - b.s.key); // las estaciones principales van encima
  const picked = state.mapCode || CITY;
  // Para el lector de pantalla, cada punto dice de cuándo es su dato.
  const when = (s) => (!s.time_local ? "sin dato en 72 horas" : isLive(s, data) ? `dato de las ${hour(s.time_local)}` : `último dato del ${dayHour(s.time_local)}`);
  layer.innerHTML = spots.map(({ s, x, y }) => `<g class="m-st${s.key ? " key" : ""}${s.code === picked ? " on" : ""}" data-code="${esc(s.code)}" tabindex="0" role="button" aria-label="${esc(s.name)}: ${val(s.value, s.unit)}, ${stateWords(s, data)}, ${when(s)}">
      <circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"/>
      <circle class="ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.key ? 9.5 : 7.5}"/>
      <circle class="dot m-${toneOf(s, data)}${isOldAlert(s, data) ? " old" : ""}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.key ? 6 : 4}"/>
    </g>`).join("");
  const show = (code) => {
    const s = data.stations.find((x) => x.code === code);
    if (!s) return;
    state.mapCode = code;
    layer.querySelectorAll(".m-st").forEach((el) => el.classList.toggle("on", el.dataset.code === code));
    const live = isLive(s, data);
    const trend = live && s.trend.label ? ` · ${TREND[s.trend.label]}` : "";
    const when = !s.time_local ? "sin dato en 72 horas" : live ? `dato de las ${hour(s.time_local)}` : `último dato: ${dayHour(s.time_local)}, ${ago(s.time_local)}`;
    const info = `<p class="map-st"><strong>${esc(s.name)}</strong> <span class="muted">${esc(RIVER_NAME[s.river_id] || s.river)} · ${esc(s.place)}</span></p>
      <p class="map-val">${stationPill(s, data)} <span class="strong num${live ? "" : " muted"}">${val(s.value, s.unit)}</span>${trend} <span class="muted small">· ${when}</span></p>
      <p class="small"><a href="rios.html#e-${encodeURIComponent(s.code)}">Ver el gráfico de esta estación</a> · Toque otro punto del mapa para cambiar.</p>`;
    // Se reescribe solo si cambió: la región se anuncia al lector de pantalla.
    if ($("map-info").innerHTML !== info) $("map-info").innerHTML = info;
  };
  layer.querySelectorAll(".m-st").forEach((el) => {
    el.addEventListener("click", () => show(el.dataset.code));
    el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); show(el.dataset.code); } });
  });
  show(picked);
}

// ---------- Accesos de la portada: una línea con lo último de cada tema ----------

function renderTiles(data) {
  const set = (id, text) => { if (text && $(id)) $(id).textContent = text; };

  // La línea del Bajo Piura va en el panel del río Piura; aquí no se repite.
  const hydro = data.hydro_warnings.filter((w) => w.level);
  const rain = data.weather_warnings.filter((w) => isRain(w.title) && w.status !== "Próximo");
  const soon = data.weather_warnings.filter((w) => isRain(w.title) && w.status === "Próximo");
  const order = ["rojo", "naranja", "amarillo"];
  const parts = [];
  if (hydro.length) parts.push(`${hydro.length === 1 ? "1 aviso de ríos" : `${hydro.length} avisos de ríos`} (${hydro.map((w) => `${riverOf(w) || stationLabel(w.station)}, ${w.level}`).join("; ")})`);
  if (rain.length) parts.push(`${rain.length} de lluvia`);
  const later = soon.length ? ` ${soon.length === 1 ? "1 aviso de lluvia próximo" : `${soon.length} avisos de lluvia próximos`}.` : "";
  set("t-avisos", parts.length ? `Vigentes: ${parts.join(" y ")}.${later}` : later.trim() || "Sin avisos de ríos ni de lluvia en la última consulta.");

  // Cuentan las estaciones al día y las que se cortaron en color (D49); las que no tienen dato
  // reciente se dicen aparte, y «ninguna sobre un umbral» solo vale si todas las que tienen umbral están al día.
  const n = data.stations.length;
  const colored = data.stations.filter((s) => toneOf(s, data) !== "none");
  const counts = listJoin(order.map((l) => [l, colored.filter((s) => s.status === l).length]).filter(([, k]) => k).map(([l, k]) => `${k} en ${l}`));
  const old = data.stations.filter((s) => !isLive(s, data)).length;
  const allRatedLive = data.stations.filter(hasThresholds).every((s) => isLive(s, data));
  let rios;
  if (old === n) rios = `Sin dato reciente de las ${n} estaciones.${counts ? ` En su último dato: ${counts}.` : ""}`;
  else if (counts) rios = `${n} estaciones; ${counts}${old ? `; ${old} sin dato reciente` : ""}.`;
  else if (allRatedLive) rios = `${n} estaciones, ninguna sobre un umbral${old ? `; ${old} sin dato reciente` : ""}.`;
  else rios = `${n} estaciones; ${old} sin dato reciente y ninguna de las demás sobre un umbral.`;
  set("t-rios", rios);

  const top = data.rain_day && data.rain_day.stations[0];
  if (top) set("t-lluvia", top.value_mm > 0
    ? `Mayor lluvia del ${dateLabel(data.rain_day.date)}: ${num(top.value_mm, 1)}${NBSP}mm en ${titleCase(top.name)}.`
    : `El ${dateLabel(data.rain_day.date)} no llovió en las estaciones de SENAMHI en Piura.`);

  const poechos = data.reservoirs.find((r) => /Poechos/i.test(r.name));
  const out = (data.pechp?.rows || []).find((r) => /descarga total/i.test(r.label));
  const bits = [];
  if (poechos) bits.push(`Poechos lleno al ${num(poechos.pct, 0)}${NBSP}%`);
  if (out && out.at_07h !== null) bits.push(`descargaba ${val(out.at_07h, out.unit)} al Chira (07:00 del ${dateLabel(data.pechp.date)})`);
  if (bits.length) set("t-poechos", bits.join("; ") + ".");
}

// ---------- Bajo Piura ----------

function windowText(fromIso, toIso) {
  if (day(fromIso) === day(toIso)) return `el ${day(fromIso)}, entre las ${hour(fromIso)} y las ${hour(toIso)}`;
  return `entre el ${day(fromIso)} a las ${hour(fromIso)} y el ${day(toIso)} a las ${hour(toIso)}`;
}

// Llegada estimada a la ciudad: solo si la estación está sobre un umbral o subiendo. Con dato al día,
// es la hora que calcula el pipeline. Si la estación se cortó, se calcula aquí desde la hora de su último
// dato con los mismos tiempos de tránsito (transit.yml, que llegan en latest.json): «estimación con el
// último dato». Devuelve la ventana en milisegundos (from, to).
function arrival(s, data) {
  const live = isLive(s, data);
  if (s.value === null || !s.time_local) return { text: "Sin dato", moving: false };
  const links = s.downstream.filter((l) => isCity(l) && typeof l.hours_min === "number" && typeof l.hours_max === "number");
  const trend = live ? s.trend.label : lastTrend(s);
  const moving = (hasThresholds(s) && LEVEL_RANK[s.status] > 0) || trend === "subiendo";
  if (!moving || !links.length) return { text: live ? "Sin subida ahora" : "Sin dato reciente", moving: false };
  // Una estación cortada hace 24 horas o más, o cuya ventana ya terminó, no da hora de llegada (D49).
  if (!live && oldExpired(s)) return { text: "Sin dato reciente", moving: false, passed: travelWindow(s).to < Date.now(), old: true };
  const t0 = new Date(s.time_local).getTime();
  const from = Math.min(...links.map((l) => (live && l.eta_from_local ? new Date(l.eta_from_local).getTime() : t0 + l.hours_min * HOUR_MS)));
  const to = Math.max(...links.map((l) => (live && l.eta_to_local ? new Date(l.eta_to_local).getTime() : t0 + l.hours_max * HOUR_MS)));
  if (to < Date.now()) return { text: "La hora estimada ya pasó", moving: false, passed: true, old: !live };
  return { text: windowText(from, to), moving: true, from, to, old: !live };
}

// «Está al 60 % del umbral amarillo, 900 m³/s.» o «Está sobre el umbral rojo, 1 900 m³/s.»
function thresholdText(s) {
  if (s.status === "rojo" && s.thresholds.red !== null) return `sobre el umbral rojo, ${val(s.thresholds.red, s.unit)}`;
  if (s.next_threshold && s.pct_next !== null) return `${num(s.pct_next)}${NBSP}% del umbral ${TH_NAME[s.next_threshold]}, ${val(s.thresholds[s.next_threshold], s.unit)}`;
  return "";
}

// Una estación de aguas arriba en una oración: caudal, estado, tendencia y, si sube, cuándo llegaría.
function upstreamLine(s, data) {
  const head = `<strong>${esc(where(s))}:</strong>`;
  const arr = arrival(s, data);
  if (!isLive(s, data)) {
    let html = `${head} sin dato reciente. ${lastData(s, data)}.`;
    const text = `Con ese dato, el agua que pasó por ${esc(s.name.replace("Puente ", ""))} ${s.time_local ? atTime(s.time_local) : ""} llegaría a la ciudad ${arr.text} (estimación con el último dato).`;
    if (arr.moving) html += ` ${isOldAlert(s, data) ? `<strong>${text}</strong>` : text}`;
    else if (arr.passed && !isExpiredAlert(s, data)) html += " Con ese dato, la hora estimada de llegada a la ciudad ya pasó.";
    return { html, moving: arr.moving, old: true };
  }
  const trend = s.trend.label ? ` y ${s.trend.label}` : "";
  let html = `${head} ${val(s.value, s.unit)} a las ${hour(s.time_local)}, ${stateOf(s, data).label.toLowerCase()}${trend}.`;
  const since = passedPeak(s);
  // En negrita solo si la estación está en amarillo o más: con el río normal, la hora no es una alerta.
  const eta = `El agua que pasa ahora por ${esc(s.name.replace("Puente ", ""))} llegaría a la ciudad ${arr.text} (estimación).`;
  if (arr.moving) html += ` ${hasThresholds(s) && LEVEL_RANK[s.status] > 0 ? `<strong>${eta}</strong>` : eta}`;
  else if (arr.passed) html += " La hora estimada de llegada a la ciudad ya pasó.";
  else if (since !== null) html += ` Pasó una crecida hace ${since} h (máximo de ${val(s.peak_72h.value, s.unit)}): esa agua puede estar en camino a la ciudad.`;
  return { html, moving: arr.moving };
}

function renderBajo(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by[CITY];
  // Primero, el río en la ciudad: es la última medición antes del Bajo Piura.
  let cityHtml = `<p>Sin dato de Puente Eguiguren en las últimas 72 horas. Consulte el <a href="${safeUrl(data.project.senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>.</p>`;
  if (city && city.value !== null && isLive(city, data)) {
    const ref = hasThresholds(city) ? thresholdText(city) : "";
    cityHtml = `<p class="bajo-state">${stationPill(city, data)} <span class="strong num">${val(city.value, city.unit)}</span> a las ${hour(city.time_local)}${city.trend.label ? `, ${city.trend.label}` : ""}.</p>
      <p>Medido en Puente Eguiguren, la última estación antes del Bajo Piura.${ref ? ` Está ${ref.startsWith("sobre") ? "" : "al "}${ref}.` : ""}</p>`;
  } else if (city && city.value !== null) {
    const ref = isOldAlert(city, data) ? thresholdText(city) : "";
    cityHtml = `<p class="bajo-state">${stationPill(city, data)}</p>
      <p>Puente Eguiguren, la última estación antes del Bajo Piura, no tiene dato reciente. ${lastData(city, data)} (${ago(city.time_local)}).${ref ? ` Estaba ${ref.startsWith("sobre") ? "" : "al "}${ref}.` : ""} Consulte el <a href="${safeUrl(data.project.senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>.</p>`;
  }
  $("bajo-city").innerHTML = cityHtml;

  const lines = UPSTREAM.map((c) => by[c]).filter(Boolean).map((s) => upstreamLine(s, data));
  const fromOld = lines.some((l) => l.moving && l.old) ? " Para una estación sin dato reciente, se calcula desde la hora de su último dato." : "";
  $("bajo-up").innerHTML = `<ul class="plain-list">${lines.map((l) => `<li>${l.html}</li>`).join("")}</ul>
    ${lines.some((l) => l.moving) ? `<p class="small muted"><span class="estimate">Estimación</span> Hora calculada por el observatorio con las crecidas de 2026.${fromOld} No es un pronóstico oficial. Si llueve en la ciudad, el río puede subir antes.</p>` : ""}`;
  renderBajoMap(data);
}

// Punto de Puente Eguiguren sobre el mapa del Bajo Piura (site/_inc/mapa-bajo.svg), con su proyección.
function renderBajoMap(data) {
  const svg = document.querySelector(".bajo-map");
  const s = data.stations.find((x) => x.code === CITY);
  if (!svg || !s || !$("bajo-station")) return;
  const { lon0, lat0, kx, ky } = svg.dataset;
  const x = ((s.lon - lon0) * kx).toFixed(1), y = ((lat0 - s.lat) * ky).toFixed(1);
  $("bajo-station").innerHTML = `<g class="m-city"><circle class="ring" cx="${x}" cy="${y}" r="10.5"/><circle class="dot m-${toneOf(s, data)}${isOldAlert(s, data) ? " old" : ""}" cx="${x}" cy="${y}" r="7"/></g>`;
}

// ---------- Avisos ----------

function weatherCard(w) {
  const when = w.status === "Próximo" ? `<strong>Próximo</strong> · del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}` : `Vigente hasta el ${senamhiDate(w.end)}`;
  return `<div class="warning l-meteo">
      <p class="warning-meta">N.° ${esc(w.number)} · nivel ${warningLevel(w.level)} · ${when}</p>
      <h3>${esc(sentenceCase(w.title))}</h3>
      <details><summary>Leer el aviso</summary><p>${esc(w.description)}</p></details>
    </div>`;
}

function renderWarnings(data) {
  const hydro = data.hydro_warnings;
  $("hydro-warnings").innerHTML = `<h2>Ríos</h2>` + (hydro.length
    ? hydro.map((w) => `<div class="warning l-${esc(w.level || "")}">
        <p class="warning-meta">${levelPill(w.level)} N.° ${esc(w.number)} · emitido el ${dayHour(w.issued_utc)}</p>
        <h3>${riverOf(w) ? `Río ${esc(riverOf(w))} · ` : ""}estación ${esc(stationLabel(w.station))}</h3>
        <p>${esc(w.danger)}</p>
        <p class="small muted">${esc(w.recommendation)}</p>
      </div>`).join("")
    : `<p class="muted">Sin avisos de ríos para Piura y Tumbes en la última consulta.</p>`);

  const rain = data.weather_warnings.filter((w) => isRain(w.title));
  const other = data.weather_warnings.filter((w) => !isRain(w.title));
  $("weather-warnings").innerHTML = `<h2>Lluvia</h2>`
    + (rain.length ? rain.map(weatherCard).join("") : `<p class="muted">Sin avisos de lluvia para Catacaos, Chulucanas o Sullana en la última consulta.</p>`)
    + (other.length ? `<details class="fold"><summary><span>Otros avisos del tiempo (${other.length})</span></summary>${other.map(weatherCard).join("")}</details>` : "");
}

// ---------- Ríos y estaciones ----------

// Grupos de la página: el cauce de cada río y, aparte, los afluentes del Piura en la sierra.
function riverGroups(data) {
  const byRiver = {};
  for (const s of data.stations) (byRiver[s.river_id] ||= []).push(s);
  const groups = [];
  for (const [rid, list] of Object.entries(byRiver)) {
    list.sort((a, b) => a.order - b.order);
    const context = !!data.summary.find((r) => r.river_id === rid)?.context_only;
    if (rid === "piura") {
      groups.push({ id: "piura", rid, title: "Río Piura", list: list.filter((s) => s.key) });
      groups.push({ id: "afluentes", rid, title: "Afluentes del Piura en la sierra", list: list.filter((s) => !s.key) });
    } else {
      groups.push({ id: rid, rid, title: RIVER_NAME[rid] || list[0].river, list, context });
    }
  }
  return groups.filter((g) => g.list.length);
}

// Una línea por grupo: el peor estado, dónde y si sube; después, lo que sube, lo que el mapa de
// SENAMHI muestra distinto y lo que no tiene dato reciente. Devuelve la etiqueta y el texto.
function groupSummary(list, data) {
  const live = list.filter((s) => isLive(s, data));
  // Cuentan para el peor estado las estaciones al día con umbral y las que se cortaron en color (D49).
  const rated = list.filter((s) => toneOf(s, data) !== "none");
  const old = list.filter((s) => !isLive(s, data) && !isOldAlert(s, data));
  const all = (n) => (n > 1 ? `sus ${COUNT_WORD[n] || n} estaciones` : list[0].name);
  const named = (s) => (isOldAlert(s, data) ? `${s.name} (último dato ${atTime(s.time_local)})` : s.name);
  const parts = [];
  let state = NO_STATUS, tone = "none", lead = null, stale = false;
  if (rated.length) {
    const worst = rated.reduce((w, s) => (LEVEL_RANK[s.status] > LEVEL_RANK[w] ? s.status : w), "normal");
    const top = rated.filter((s) => s.status === worst);
    state = STATUS[worst];
    tone = worst;
    stale = top.every((s) => isOldAlert(s, data));
    if (worst === "normal") {
      const withTh = list.filter(hasThresholds).length;
      parts.push(`en ${rated.length === list.length ? all(list.length)
        : rated.length === withTh && withTh > 1 ? `sus ${COUNT_WORD[withTh] || withTh} estaciones con umbral`
        : listJoin(top.map((s) => s.name))}.`);
    } else {
      lead = top.length === 1 ? top[0] : null;
      if (lead && isOldAlert(lead, data)) parts.push(`en ${where(lead)} ${atTime(lead.time_local)}; sin dato desde entonces.`);
      else parts.push(`en ${lead ? where(lead) : listJoin(top.map(named))}${lead && lead.trend.label ? `, ${lead.trend.label}` : ""}.`);
      for (const level of ["naranja", "amarillo"]) {
        const at = LEVEL_RANK[level] < LEVEL_RANK[worst] ? rated.filter((s) => s.status === level) : [];
        if (at.length) parts.push(`${capitalize(level)} en ${listJoin(at.map(named))}.`);
      }
    }
  } else if (live.length) {
    parts.push(`SENAMHI no publica umbrales para ${listJoin(live.map((s) => s.name))}.`);
  } else {
    state = OLD_DATA;
    parts.push(`en ${all(list.length)}.`);
  }
  const rising = live.filter((s) => s.trend.label === "subiendo" && s !== lead);
  if (rising.length) parts.push(`Sube en ${listJoin(rising.map(where))}.`);
  // Si el mapa de SENAMHI muestra otro color, se nombra ese color y el aviso vigente de cada estación.
  const differs = list.filter((s) => officialDiffers(s, data));
  if (differs.length) {
    let text = `El mapa de SENAMHI muestra ${listJoin(differs.map((s) => `${s.name} en ${STATUS[s.status_official].label.toLowerCase()}`))}`;
    const warned = differs.map((s) => [s, warningFor(s, data)]).filter(([, w]) => w);
    const levels = [...new Set(warned.map(([, w]) => w.level))];
    if (levels.length === 1) {
      const k = warned.length;
      const who = k === 1 ? warned[0][0].name : k === differs.length ? (k === 2 ? "las dos" : `las ${COUNT_WORD[k] || k}`) : listJoin(warned.map(([s]) => s.name));
      text += `; hay ${k > 1 ? `avisos ${levels[0]} vigentes` : `aviso ${levels[0]} vigente`} para ${who}`;
    } else if (levels.length > 1) {
      text += `; hay avisos vigentes: ${listJoin(warned.map(([s, w]) => `${w.level} para ${s.name}`))}`;
    }
    parts.push(`${text}.`);
  }
  // Un último dato en color ya vencido (D49) se cuenta solo en texto: «último dato: 3 dic, 07:00, en naranja».
  const when = (s) => (!s.time_local ? "sin dato en 72 horas" : `último dato: ${dayHour(s.time_local)}${isExpiredAlert(s, data) ? `, en ${s.status}` : ""}`);
  const latest = old.map((s) => s.time_local).filter(Boolean).sort().pop();
  if (old.length && (live.length || rated.length)) parts.push(`Sin dato reciente de ${listJoin(old.map((s) => `${s.name} (${when(s)})`))}.`);
  else if (latest) {
    parts.push(`El dato más reciente es del ${dayHour(latest)}.`);
    for (const s of old.filter((x) => isExpiredAlert(x, data))) parts.push(`El último dato de ${s.name} (${dayHour(s.time_local)}) estaba en ${s.status}.`);
  }
  return { state: stale ? { ...state, old: true } : state, tone, text: esc(parts.join(" ")) };
}

// Si el mapa de SENAMHI muestra otro estado que sus umbrales, se dice de dónde sale cada uno (D08, D49).
function diffNote(list, data) {
  const differs = list.filter((s) => officialDiffers(s, data));
  if (!differs.length) return "";
  return `<p class="small note-diff">El color de esta página sale de comparar el último dato de cada estación con los umbrales de SENAMHI. Para ${listJoin(differs.map((s) => esc(s.name)))}, a la misma hora, el <a href="${safeUrl(data.project.senamhi_url || SENAMHI_URL)}" rel="noopener">mapa del Observatorio SENAMHI</a> muestra otro color y no sabemos con qué regla. Si no coinciden, guíese por los avisos de SENAMHI (<a href="avisos.html">Ver avisos</a>).</p>`;
}

function reachOf(rid, data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  return (REACH[rid] || []).filter(([code]) => by[code]).map(([code, cls]) => ({ s: by[code], cls }));
}

// Un gráfico por río con las estaciones de su cauce. Una estación sin dato reciente va en línea
// cortada y su rótulo lo dice, para que su último valor no se lea como el de ahora.
function renderFlow(data) {
  for (const rid of Object.keys(REACH)) {
    const box = $(`flow-${rid}`);
    if (!box) continue;
    const series = reachOf(rid, data).map(({ s, cls }) => ({ name: s.name.replace("Puente ", ""), cls, pts: seriesOf(s), old: !isLive(s, data), s }));
    const ends = (box.clientWidth || 600) >= 560;
    $(`legend-${rid}`).innerHTML = series.map((x) => `<span class="legend-item"><span class="sw ${x.cls}${x.old ? " old" : ""}"></span>${esc(x.name)}${
      x.old ? ` <span class="muted">· sin dato desde el ${dayHour(x.s.time_local)}</span>` : ends ? "" : ` <strong class="num">${val(x.s.value, x.s.unit)}</strong>`}</span>`).join("");
    lineChart(box, { series, unit: "m3/s", ...window72(), now: Date.now(), endLabels: ends, height: 320, label: `Caudal de las últimas 72 horas en ${listJoin(series.map((x) => x.name))}` });

    const times = [...new Set(series.flatMap((x) => x.pts.map(([t]) => t)))].sort((a, b) => b - a);
    const maps = series.map((x) => new Map(x.pts));
    $(`flowtab-${rid}`).innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th>${series.map((x) => `<th scope="col" class="r">${esc(x.name)}</th>`).join("")}</tr></thead><tbody>${
      times.map((t) => `<tr><td>${dayHour(t)}</td>${maps.map((mp) => `<td class="r num">${num(mp.get(t))}</td>`).join("")}</tr>`).join("")
    }</tbody></table>`;
  }
}

// Las 72 horas en la misma escala de tiempo para todas: una estación sin dato reciente termina antes.
function sparkline(station) {
  const { tMin, tMax } = window72();
  const pts = seriesOf(station).filter(([t, v]) => v !== null && t >= tMin);
  if (pts.length < 2) return "";
  const vs = pts.map(([, v]) => v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi === lo) { hi += 1; lo -= 1; }
  const W = 120, H = 28;
  const d = pts.map(([t, v], i) => `${i ? "L" : "M"}${((t - tMin) / (tMax - tMin) * W).toFixed(1)},${(H - 3 - (v - lo) / (hi - lo) * (H - 6)).toFixed(1)}`).join("");
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="series c3" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}

// Debajo de la etiqueta de estado: cuánto falta para el umbral siguiente, o por qué no hay estado.
function stateNote(s, data) {
  if (s.value === null || !s.time_local) return "Sin dato en 72 horas";
  if (isExpiredAlert(s, data)) return lastData(s, data);
  if (!isLive(s, data)) return `${isOldAlert(s, data) ? "Sin dato reciente. " : ""}${lastData(s, data)} (${ago(s.time_local)})`;
  if (!hasThresholds(s)) return "SENAMHI no publica umbrales para esta estación";
  return capitalize(thresholdText(s));
}

function stationRow(s, data) {
  const live = isLive(s, data);
  const warn = warningFor(s, data);
  const official = (officialDiffers(s, data) ? `<span class="cell-note">Mapa de SENAMHI: ${STATUS[s.status_official].label.toLowerCase()}</span>` : "")
    + (warn ? `<span class="cell-note"><a href="avisos.html">Aviso SENAMHI N.° ${esc(warn.number)}: ${esc(warn.level)}</a></span>` : "");
  return `<tr data-code="${esc(s.code)}"${live ? "" : ' class="old"'}>
    <th scope="row" class="c-name"><button class="name-btn" type="button" data-code="${esc(s.code)}">${esc(s.name)}</button><span class="cell-note">${esc(s.place)}</span></th>
    <td class="c-state">${stationPill(s, data)}<span class="cell-note${live ? "" : " strong"}">${stateNote(s, data)}</span>${official}</td>
    <td class="c-value r num">${live ? `<span class="strong">${val(s.value, s.unit)}</span><span class="cell-note">a las ${hour(s.time_local)}</span>` : `<span class="muted">—</span>`}</td>
    <td class="c-trend">${live ? trendCell(s.trend, s.unit) : `<span class="muted">—</span>`}</td>
    <td class="c-spark">${sparkline(s)}</td>
  </tr>`;
}

function stationTable(list, data, gapRow) {
  return `<table class="stations">
    <thead><tr><th scope="col">Estación</th><th scope="col">Estado</th><th scope="col" class="r">Caudal o nivel</th><th scope="col">Tendencia</th><th scope="col">72 horas</th></tr></thead>
    <tbody>${list.map((s) => stationRow(s, data)).join("")}${gapRow || ""}</tbody>
  </table>`;
}

function renderStations(data) {
  const groups = riverGroups(data);
  $("river-summary").innerHTML = groups.map((g) => {
    const sum = groupSummary(g.list, data);
    return `<li class="st-${sum.tone}${sum.state.old ? " st-old" : ""}"><a class="sum-name" href="#g-${g.id}">${esc(g.title)}</a>${g.context ? `<span class="sum-ref"> · solo de referencia</span>` : ""}
      <p><span class="pill ${sum.state.cls}${sum.state.old ? " pill-old" : ""}">${sum.state.label}</span> ${sum.text}</p></li>`;
  }).join("");

  const gap = `<tr class="gap-row"><th scope="row" class="c-name">Bajo Piura<span class="cell-note">Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura</span></th><td colspan="4">Sin estación de medición. <a href="bajo-piura.html">Ver el mapa del Bajo Piura</a></td></tr>`;
  // Los afluentes van plegados, salvo que alguno esté sobre un umbral o que se llegue a ellos por enlace.
  const fold = (g) => {
    const open = g.list.some((s) => toneOf(s, data) !== "none" && s.status !== "normal") || location.hash === `#g-${g.id}`;
    return `<details class="fold" id="g-${g.id}"${open ? " open" : ""}><summary><span>${esc(g.title)} (${g.list.length})</span></summary>${stationTable(g.list, data)}${diffNote(g.list, data)}</details>`;
  };
  let html = "";
  for (const g of groups) {
    if (g.id === "afluentes") continue;
    const reach = reachOf(g.rid, data);
    const tributaries = g.id === "piura" ? groups.find((x) => x.id === "afluentes") : null;
    html += `<section class="river-sec" id="g-${g.id}" aria-labelledby="h-${g.id}">
      <h2 class="spaced" id="h-${g.id}">${esc(g.title)}</h2>
      ${g.context ? `<p class="chart-sub">Solo de referencia: el ${esc(g.title.replace(/^Río/, "río"))} no pasa por Piura.</p>` : ""}
      ${reach.length ? `<p class="chart-sub">Caudal de las últimas 72 horas en ${listJoin(reach.map(({ s }) => esc(where(s))))}, en metros cúbicos por segundo (m³/s).</p>
        <div class="legend" id="legend-${g.rid}"></div>
        <div class="chart" id="flow-${g.rid}"></div>
        <details class="table"><summary><span>Ver los datos del gráfico en tabla</span></summary><div class="table-scroll" id="flowtab-${g.rid}"></div></details>
        <h3 class="group-title">Estaciones, de la sierra al mar</h3>` : ""}
      ${stationTable(g.list, data, g.id === "piura" ? gap : "")}${diffNote(g.list, data)}
      ${tributaries ? fold(tributaries) : ""}
    </section>`;
  }
  $("cards").innerHTML = html;
  $("cards").querySelectorAll(".name-btn").forEach((el) =>
    el.addEventListener("click", () => {
      select(el.dataset.code);
      $("hydro").scrollIntoView({ behavior: SMOOTH, block: "start" });
      $("chart-title").focus({ preventScroll: true });
    })
  );
  // Un enlace del resumen a un grupo plegado lo abre antes de bajar hasta él.
  $("river-summary").querySelectorAll("a.sum-name").forEach((a) =>
    a.addEventListener("click", () => {
      const target = document.querySelector(a.hash);
      if (target && target.tagName === "DETAILS") target.open = true;
    })
  );
}

// ---------- Detalle de una estación ----------

function seasonOf(code) {
  return state.season ? state.season.stations.find((s) => s.code === code) : null;
}

function renderDetail() {
  const data = state.data;
  const station = data.stations.find((s) => s.code === state.selected) || data.stations[0];
  const what = station.variable === "level" ? "nivel" : "caudal";
  const box = $("chart");
  let hidden = [];
  $("tab-72").setAttribute("aria-pressed", String(state.mode === "72"));
  $("tab-season").setAttribute("aria-pressed", String(state.mode === "season"));

  if (state.mode === "season") {
    const item = seasonOf(station.code);
    $("chart-title").textContent = `${station.name}: máximo de cada día en la temporada`;
    if (!state.season) {
      box.innerHTML = state.seasonFailed
        ? `<p class="muted small">No se pudo cargar la temporada. Revise su conexión y toque «Temporada» otra vez.</p>`
        : `<p class="muted small">Cargando la temporada…</p>`;
    } else if (!item || item.daily_max.length < 2) {
      box.innerHTML = `<p class="muted small">Todavía no hay datos guardados de la temporada para esta estación.</p>`;
    } else {
      const pts = item.daily_max.map(([d, v]) => [new Date(d + "T12:00:00-05:00").getTime(), v]);
      hidden = lineChart(box, { series: [{ name: station.name, cls: "c3", pts }], unit: station.unit, th: station.thresholds, tMin: pts[0][0], tMax: pts[pts.length - 1][0], mode: "days", area: true, label: `${station.name}: máximo diario` });
    }
    $("chart-table").innerHTML = item ? `<table><thead><tr><th scope="col">Día</th><th scope="col" class="r">Máximo (${unitLabel(station.unit)})</th></tr></thead><tbody>${
      item.daily_max.slice().reverse().map(([d, v]) => `<tr><td>${dateLabel(d)} ${d.slice(0, 4)}</td><td class="r num">${num(v, decimals(station.unit))}</td></tr>`).join("")
    }</tbody></table>` : "";
  } else {
    $("chart-title").textContent = `${station.name}: ${what} de las últimas 72 horas`;
    const pts = seriesOf(station);
    hidden = lineChart(box, { series: [{ name: station.name, cls: "c3", pts }], unit: station.unit, th: station.thresholds, ...window72(), now: Date.now(), area: true, label: `${station.name}: ${what} de las últimas 72 horas` });
    $("chart-table").innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th><th scope="col" class="r">${unitLabel(station.unit)}</th></tr></thead><tbody>${
      pts.slice().reverse().map(([t, v]) => `<tr><td>${dayHour(t)}</td><td class="r num">${num(v, decimals(station.unit))}</td></tr>`).join("")
    }</tbody></table>`;
  }

  const notes = [];
  if (!isLive(station, data)) notes.push(station.time_local ? `Sin dato reciente: el último es del ${dayHour(station.time_local)} (${ago(station.time_local)}).` : "Sin dato en las últimas 72 horas.");
  if (hidden.length) notes.push(`Fuera de la escala: umbral ${hidden.join(", umbral ")}.`);
  if (state.mode === "season") notes.push("Los cortes en la línea son días sin dato guardado.");
  if (station.thresholds_source === "config") notes.push("Umbrales de SENAMHI, según la copia que guarda el observatorio.");
  notes.push(`Fuente: ${station.source}.`);
  $("chart-note").textContent = notes.join(" ");
  renderDetailSide(station);
}

// Junto al gráfico: umbrales de SENAMHI de la estación, referencias para comparar y descarga.
function renderDetailSide(station) {
  const th = station.thresholds;
  const rows = [["rojo", "Rojo", th.red], ["naranja", "Naranja", th.orange], ["amarillo", "Amarillo", th.yellow]].filter((r) => r[2] !== null && r[2] !== undefined);
  // Se marca el nivel de ahora; si la estación se cortó en color, ese nivel se rotula «último dato» (D49).
  const live = isLive(station, state.data) && hasThresholds(station);
  const now = live ? station.status : isOldAlert(station, state.data) ? station.status : null;
  const mark = (key) => (now !== key ? "" : live ? "" : `<span class="cell-note">último dato, ${atTime(station.time_local)}</span>`);
  const cls = (key) => (now !== key ? "" : live ? ' class="current"' : ' class="last"');
  $("chart-legend").innerHTML = `<h3>Umbrales de SENAMHI</h3>` + (rows.length
    ? `<table class="levels"><tbody>${rows.map(([key, name, v]) => `<tr${cls(key)}><td><span class="chip s-${key}" aria-hidden="true"></span>${name}${mark(key)}</td><td class="r num">desde ${val(v, station.unit)}</td></tr>`).join("")}
      <tr${cls("normal")}><td><span class="chip s-normal" aria-hidden="true"></span>Normal</td><td class="r num">menos de ${val(rows[rows.length - 1][2], station.unit)}</td></tr></tbody></table>`
    : `<p class="small muted">SENAMHI no publica umbrales para esta estación.</p>`);

  const refs = [];
  if (station.peak_72h) refs.push(["Máximo de las últimas 72 horas", station.peak_72h.value, dayHour(station.peak_72h.time_local)]);
  for (const sp of station.season_peaks || []) refs.push([`Máximo de la temporada ${sp.season}`, sp.value, dayHour(sp.time_local)]);
  if (station.daily && station.daily.previous_year !== null) refs.push(["Mismo día del año anterior", station.daily.previous_year, "valor diario de SENAMHI"]);
  // Los máximos históricos medidos en otra estación del mismo tramo lo dicen; los de esta llevan su fecha.
  const same = (name) => stationLabel(name).toLowerCase() === station.name.toLowerCase();
  for (const h of station.historical_peaks || []) {
    refs.push([h.event, h.value, same(h.reference_station) ? `${dateLabel(h.date)} ${h.date.slice(0, 4)}` : `${h.reference_station} (otra estación)`]);
  }
  $("chart-refs").innerHTML = refs.length
    ? `<h3>Para comparar</h3><table class="refs"><tbody>${refs.map(([label, v, detail]) => `<tr><th scope="row">${esc(label)}<span class="cell-note">${esc(detail)}</span></th><td class="r num">${val(v, station.unit)}</td></tr>`).join("")}</tbody></table>`
    : "";

  const csv = $("chart-csv");
  csv.hidden = !station.time_local;
  if (station.time_local) {
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date(station.time_local)).slice(0, 7);
    csv.href = `data/history/${month}/${encodeURIComponent(station.code)}.csv`;
  }
}

function select(code) {
  const data = state.data;
  const station = data.stations.find((s) => s.code === code) || data.stations.find((s) => s.code === CITY) || data.stations[0];
  state.selected = station.code;
  $("chart-station").value = station.code;
  document.querySelectorAll("tr[data-code]").forEach((el) => el.classList.toggle("selected", el.dataset.code === station.code));
  renderDetail();
}

async function setMode(mode) {
  state.mode = mode;
  if (mode === "season" && !state.season) {
    state.seasonFailed = false;
    renderDetail();
    try {
      const res = await fetch(SEASON_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.season = await res.json();
    } catch (_) {
      // No se guarda el fallo: al tocar «Temporada» otra vez se vuelve a intentar.
      state.season = null;
      state.seasonFailed = true;
    }
  }
  renderDetail();
}

function setupDetail(data) {
  const sel = $("chart-station");
  sel.innerHTML = data.stations.map((s) => `<option value="${esc(s.code)}">${esc(s.name)} · ${esc(RIVER_NAME[s.river_id] || s.river)}</option>`).join("");
  sel.onchange = () => select(sel.value);
  $("tab-72").onclick = () => setMode("72");
  $("tab-season").onclick = () => setMode("season");
  select(state.selected || hashStation() || CITY);
  if (hashStation() && !state.jumped) {
    state.jumped = true;
    $("hydro").scrollIntoView({ block: "start" });
  }
}

function hashStation() {
  const m = location.hash.match(/^#e-(.+)$/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (_) { return null; }
}

// ---------- Lluvia, reservorios y PECHP ----------

function barRows(items) {
  const max = Math.max(...items.map((i) => i.value), 1e-9);
  return items.map((i) => `<tr><th scope="row">${esc(i.name)}${i.note ? `<span class="cell-note">${esc(i.note)}</span>` : ""}</th>
      <td class="bar-cell"><span class="bar${i.flag ? " flag" : ""}" style="width:${Math.max(1, Math.round(100 * i.value / (i.max || max)))}%"></span></td>
      <td class="r num strong">${i.text}</td></tr>`).join("");
}

// Lluvia de la última hora en la parte alta de los ríos: una oración que la resume y la tabla plegada.
function renderRainNow(data) {
  const rows = data.rain_now || [];
  if (!rows.length) { $("rain-now").innerHTML = ""; return; }
  const mm = (v) => `${num(v, 1)}${NBSP}mm`;
  const fresh = rows.filter((r) => r.last_hour_mm !== null && !isStale(r.time_local, data));
  let lead = "No hay dato reciente de lluvia en las estaciones de la parte alta de los ríos.";
  if (fresh.length) {
    const top = fresh.reduce((a, r) => (r.last_hour_mm > a.last_hour_mm ? r : a));
    const wet = fresh.filter((r) => r.last_hour_mm > 0);
    const hours = listJoin([...new Set(fresh.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
    if (top.last_hour_mm === 0) lead = `En la última hora no llovió en ${fresh.length === rows.length ? `las ${COUNT_WORD[rows.length] || rows.length} estaciones` : `${fresh.length} de las ${rows.length} estaciones`} de la parte alta de los ríos (datos de ${hours}).`;
    else if (top.last_hour_mm < 1) lead = `En la última hora casi no llovió en la parte alta de los ríos: el máximo fue ${mm(top.last_hour_mm)} en ${esc(top.name)}, a las ${hour(top.time_local)}.`;
    else lead = `En la última hora llovió en ${wet.length === 1 ? "1 estación" : `${wet.length} estaciones`} de la parte alta de los ríos. La mayor lluvia fue de ${mm(top.last_hour_mm)} en ${esc(top.name)} (cuenca del ${esc(top.basin)}), a las ${hour(top.time_local)}.`;
  }
  // La columna de 24 horas solo aparece si alguna estación tiene datos suficientes.
  const sum = (r) => (r.sum_24h_mm === null || r.hours_24h < 20 ? null : r.sum_24h_mm);
  const with24 = rows.some((r) => sum(r) !== null);
  const when = (r) => (!r.time_local ? "sin dato" : isStale(r.time_local, data) ? `sin dato reciente, último: ${dayHour(r.time_local)}` : hour(r.time_local));
  $("rain-now").innerHTML = `<h2>Ahora, en la parte alta de los ríos</h2>
    <p class="lead">${lead}</p>
    <p class="small muted">La lluvia de la sierra llega al río horas después (<a href="rio.html">cómo funciona el río</a>).</p>
    <details class="table"><summary><span>Ver las ${rows.length} estaciones</span></summary>
      <div class="table-wrap"><table><thead><tr><th scope="col">Estación</th><th scope="col" class="r">Última hora</th>${with24 ? `<th scope="col" class="r">24 horas</th>` : ""}</tr></thead><tbody>${
        rows.map((r) => `<tr><th scope="row">${esc(r.name)}<span class="cell-note">Cuenca del ${esc(r.basin)} · ${when(r)}</span></th><td class="r num">${r.last_hour_mm === null ? "—" : mm(r.last_hour_mm)}</td>${with24 ? `<td class="r num">${sum(r) === null ? `<span class="muted">—</span>` : mm(sum(r))}</td>` : ""}</tr>`).join("")
      }</tbody></table></div>
      ${with24 ? `<p class="small muted">La columna de 24 horas queda vacía si faltan datos.</p>` : ""}
    </details>`;
}

// Zonas de lluvia: vienen de pipeline/config/rain_zones.yml, insertado en la página al armar el sitio.
function rainZones() {
  try {
    const cfg = JSON.parse($("rain-zones").textContent);
    return { zones: cfg.zones || [], other: cfg.other || {}, names: cfg.names || {} };
  } catch (_) {
    return { zones: [], other: {}, names: {} };
  }
}

// «MALACASI» → «Malacasí», con el mapa de nombres de rain_zones.yml; si no está, en tipo título.
function nameFixer(names) {
  const fixed = new Map(Object.entries(names).map(([k, v]) => [plain(k), v]));
  return (text) => fixed.get(plain(text)) || titleCase(text);
}

const plain = (text) => String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

// Primero las estaciones que van a «otras» sin importar su distrito; después por código de estación
// (completo o hasta antes de un «_») y, si no, por distrito. null = «Otras estaciones».
function zoneOf(st, cfg) {
  const code = String(st.code);
  const listed = (z) => (z.stations || []).some((c) => code === String(c) || code.startsWith(`${c}_`));
  if (listed(cfg.other)) return null;
  return cfg.zones.find(listed)
    || cfg.zones.find((z) => (z.districts || []).some((d) => plain(d) === plain(st.district)))
    || null;
}

function renderRain(data) {
  renderRainNow(data);
  const day = data.rain_day;
  if (!day || !day.stations.length) {
    $("rain-body").innerHTML = `<h2 class="spaced">Lluvia del último día</h2><p class="muted">Sin datos de lluvia diaria en la última consulta.</p>`;
    return;
  }
  // SENAMHI publica algunas estaciones dos veces con las mismas coordenadas (MORROPON y MORROPON-2):
  // se muestra una sola, la de mayor lluvia (la lista viene ordenada de mayor a menor).
  const seen = new Set();
  const unique = day.stations.filter((s) => {
    const key = String(s.code).split("_").slice(0, 2).join("_");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!(unique[0].value_mm > 0)) {
    $("rain-body").innerHTML = `<h2 class="spaced">Lluvia del ${dateLabel(day.date)}</h2>
      <p>No llovió en ninguna de las ${unique.length} estaciones de SENAMHI en Piura.</p>`;
    return;
  }
  const cfg = rainZones();
  const other = { id: "otras", title: cfg.other.title || "Otras estaciones", meaning: cfg.other.meaning || "" };
  const groups = [...cfg.zones, other].map((z) => ({ z, items: [] }));
  for (const s of unique) groups.find((g) => g.z === (zoneOf(s, cfg) || other)).items.push(s);
  const nice = nameFixer(cfg.names);
  // Dos estaciones distintas con el mismo nombre se distinguen por su código.
  const repeated = new Set(unique.map((s) => nice(s.name)).filter((n, i, all) => all.indexOf(n) !== i));
  const max = Math.max(...unique.map((s) => s.value_mm), 1e-9);
  const item = (s) => ({
    name: nice(s.name),
    note: [plain(s.district) !== plain(s.name) ? nice(s.district) : "", repeated.has(nice(s.name)) ? `estación ${s.code}` : "", s.extreme ? s.extreme.toLowerCase() : ""].filter(Boolean).join(" · "),
    value: s.value_mm, max, text: `${num(s.value_mm, 1)}${NBSP}mm`, flag: (s.extreme_level || 0) >= 3,
  });
  const SHOWN = 5;
  const zone = ({ z, items }) => {
    const wet = items.filter((s) => s.value_mm > 0);
    const rest = [[wet.length - Math.min(wet.length, SHOWN), "con menos lluvia"], [items.length - wet.length, "sin lluvia"]]
      .filter(([n]) => n > 0).map(([n, what], i) => `${n}${i ? "" : n === 1 ? " estación" : " estaciones"} ${what}`);
    const body = wet.length
      ? `<table class="bars"><tbody>${barRows(wet.slice(0, SHOWN).map(item))}</tbody></table>${
        rest.length ? `<p class="small muted">Además, ${listJoin(rest)} (en la lista completa, abajo).</p>` : ""}`
      : `<p class="small strong">No llovió en ${items.length === 1 ? "su estación" : `sus ${COUNT_WORD[items.length] || items.length} estaciones`}.</p>`;
    return `<section class="rain-zone" aria-labelledby="z-${esc(z.id)}"><h3 id="z-${esc(z.id)}">${esc(z.title)}</h3>
      ${z.meaning ? `<p class="zone-meaning">${esc(z.meaning)}</p>` : ""}${body}</section>`;
  };
  const top = unique[0];
  const extreme = unique.some((s) => (s.extreme_level || 0) >= 3);
  $("rain-body").innerHTML = `<h2 class="spaced">Dónde llovió el ${dateLabel(day.date)}</h2>
    <p>Lluvia de todo el día en ${unique.length} estaciones de SENAMHI en Piura, agrupadas según a dónde va el agua. 1${NBSP}mm de lluvia es 1 litro de agua en cada metro cuadrado: en ${esc(nice(top.name))} cayeron ${num(top.value_mm, 1)} litros por metro cuadrado.</p>
    <div class="rain-zones">${groups.filter((g) => g.items.length).map(zone).join("")}</div>
    ${extreme ? `<p class="small muted"><span class="bar flag key-bar" aria-hidden="true"></span>«Día extremadamente lluvioso» es la calificación de SENAMHI para un día con tanta lluvia como pocas veces se registra en esa estación (por encima de su percentil 99). Esas barras van en otro color.</p>` : ""}
    <details class="table"><summary><span>Ver las ${unique.length} estaciones</span></summary>
      <div class="table-scroll"><table><thead><tr><th scope="col">Estación</th><th scope="col">Zona</th><th scope="col" class="r">Lluvia</th></tr></thead><tbody>${
        unique.map((s) => `<tr><th scope="row">${esc(nice(s.name))}<span class="cell-note">${esc(nice(s.district))}${s.extreme ? ` · ${esc(s.extreme.toLowerCase())}` : ""}</span></th><td>${esc((zoneOf(s, cfg) || other).title)}</td><td class="r num">${num(s.value_mm, 1)}${NBSP}mm</td></tr>`).join("")
      }</tbody></table></div>
    </details>`;
}

function renderReservoirs(data) {
  const items = data.reservoirs.map((r) => ({ name: r.name, note: `Cuenca del ${r.basin} · ${dateLabel(r.date).replace(" ", NBSP)}`, value: r.pct, max: 100, text: `${num(r.pct, 1)}${NBSP}%` }));
  const r = data.pechp && data.pechp.rows.length ? data.pechp : null;
  // Si el último informe publicado es de días anteriores, se dice antes de los datos: los caudales
  // pueden ser mucho más altos o más bajos que los de SENAMHI de hoy.
  const days = r ? Math.round((Date.parse(data.generated_at_local.slice(0, 10)) - Date.parse(r.date)) / 86400000) : 0;
  const age = days >= 1
    ? `<p class="small"><strong>El informe es de hace ${days === 1 ? "1 día" : days + " días"}.</strong> Los caudales de SENAMHI en <a href="rios.html#g-chira">Ríos y estaciones</a> son más recientes.</p>`
    : "";

  $("res-body").innerHTML = items.length
    ? `<h2>Llenado de los reservorios</h2><table class="bars fill"><tbody>${barRows(items)}</tbody></table>
      <p class="small muted">Fuente: SENAMHI. Los dos reservorios están en la cuenca del Chira.</p>`
    : `<p class="muted">Sin datos de reservorios.</p>`;

  // Del informe del PECHP, solo lo que no da SENAMHI: lo que suelta Poechos, lo que guarda y el Chira
  // en la presa Sullana. Los caudales del río Piura están en Ríos y estaciones.
  const row = (re) => (r ? r.rows.find((x) => re.test(x.label) && x.at_07h !== null) : null);
  const out = row(/descarga total/i), stored = row(/volumen almacenado/i), sullana = row(/presa Sullana/i);
  const facts = [
    out && `<strong>Poechos descargaba ${val(out.at_07h, out.unit)} al río Chira.</strong>${out.max_24h !== null ? ` En las 24 horas del informe, la descarga más alta fue de ${val(out.max_24h, out.unit)}.` : ""}`,
    stored && `Poechos guardaba ${num(stored.at_07h, 1)} millones de m³ de agua.`,
    sullana && `El Chira pasaba por la presa Sullana con ${val(sullana.at_07h, sullana.unit)}${sullana.max_24h !== null ? ` (máximo de las 24 horas: ${val(sullana.max_24h, sullana.unit)})` : ""}.`,
  ].filter(Boolean);
  $("pechp").innerHTML = r && facts.length
    ? `<h2 class="spaced">Poechos y el río Chira, según el PECHP</h2>
      <p>Informe diario del ${dateLabel(r.date)}, con la lectura de las 07:00:</p>${age}
      <ul class="fact-list">${facts.map((f) => `<li>${f}</li>`).join("")}</ul>
      <p class="small muted">Proyecto Especial Chira-Piura (PECHP), del Gobierno Regional Piura. <a href="${safeUrl(r.url)}" rel="noopener">Ver el informe del PECHP</a>.</p>`
    : "";
}

// ---------- Compartir ----------

async function setupShare() {
  if (!$("copy")) return;
  const msg = $("copy-msg");
  let text = "";
  try {
    const res = await fetch(BULLETIN_URL, { cache: "no-cache" });
    if (res.ok) text = await res.text();
  } catch (_) { /* sin conexión: los botones quedan apuntando al archivo */ }
  if (!text) return;
  const pre = document.querySelector("pre.bulletin");
  if (pre) pre.textContent = text.trim();
  $("wa").href = "https://wa.me/?text=" + encodeURIComponent(text);
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      msg.textContent = "Boletín copiado. Péguelo en WhatsApp.";
    } catch (_) {
      msg.textContent = "No se pudo copiar. Use «Enviar por WhatsApp».";
    }
  };
}

// ---------- Carga ----------

// Cada página lleva solo algunas secciones: se dibuja lo que existe en ella.
function drawCharts(data) {
  if ($("situation")) drawMinis(data);
  if ($("cards")) renderFlow(data);
  if ($("chart")) renderDetail();
}

// Qué estaciones tienen dato al día. Cambia con el reloj aunque el JSON sea el mismo.
function liveKey(data) {
  return data.stations.map((s) => (isLive(s, data) ? 1 : 0)).join("");
}

function render(data, fromCache) {
  state.data = data;
  state.fromCache = fromCache;
  state.liveKey = liveKey(data);
  // Las secciones se muestran antes de dibujar los gráficos, que necesitan su ancho real.
  for (const id of ["bajo", "bajo-more", "warnings", "rivers", "reservoirs"]) if ($(id)) $(id).hidden = false;
  if ($("snapshot")) $("snapshot").open = false;
  renderHeader(data, fromCache);
  if ($("rain-notice")) renderRainNotice(data);
  if ($("situation")) renderSituation(data);
  if ($("map-stations")) renderMap(data);
  if ($("tiles")) renderTiles(data);
  if ($("bajo-city")) renderBajo(data);
  if ($("hydro-warnings")) renderWarnings(data);
  if ($("cards")) { renderStations(data); renderFlow(data); setupDetail(data); }
  if ($("rain-body")) renderRain(data);
  if ($("res-body")) renderReservoirs(data);
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (_) { return null; }
}

async function load() {
  if (!state.data) {
    const cached = readCache();
    if (cached) render(cached, true);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(DATA_URL, { cache: "no-cache", signal: ctrl.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    // Con los mismos datos solo cambia la línea de actualización, salvo que una estación haya dejado
    // de tener dato al día: entonces se vuelve a dibujar todo sin su estado.
    const same = state.data && !state.fromCache && data.generated_at_utc === state.data.generated_at_utc && liveKey(data) === state.liveKey;
    if (same) {
      renderHeader(data, false);
    } else {
      state.fromCache = false;
      render(data, false);
      setupShare();
    }
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) { /* almacenamiento no disponible */ }
  } catch (err) {
    console.error(err);
    const cached = state.data ? null : readCache();
    if (cached) {
      render(cached, true);
    } else if (!state.data) {
      if ($("updated")) $("updated").textContent = $("snapshot")
        ? "No se pudieron cargar los datos. Abajo está el último boletín en texto. Consulte también el Observatorio SENAMHI (enlace al pie de la página)."
        : "No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el Observatorio SENAMHI (enlace al pie de la página).";
    } else {
      // Sin conexión con la página abierta: se vuelve a mirar qué estaciones siguen al día, para que un
      // estado no parezca actual indefinidamente, y la línea de «Actualizado hace…» sigue avanzando.
      if (liveKey(state.data) !== state.liveKey) render(state.data, true);
      else renderHeader(state.data, true);
    }
  } finally {
    clearTimeout(timer);
  }
}

let resizeTimer;
let lastWidth = innerWidth;
window.addEventListener("resize", () => {
  if (innerWidth === lastWidth) return;
  lastWidth = innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => state.data && drawCharts(state.data), 200);
});
window.addEventListener("hashchange", () => {
  if (state.data && $("cards") && hashStation()) {
    select(hashStation());
    $("hydro").scrollIntoView({ block: "start" });
  }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
load();
