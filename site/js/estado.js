"use strict";

// «Fuentes y actualización» (estado.html): cuándo se actualizó el observatorio, cuándo quedó sin actualizar
// (data/runs.json, el registro de corridas), qué respondió cada fuente y qué estaciones tienen dato al día.
// Usa las reglas y el formato de comun.js (isLive, isStale, dayHour, ago, startData), que se carga antes.

const SOURCE_NAME = {
  senamhi_api_stations: "SENAMHI: lista de estaciones",
  senamhi_api_hydrogram: "SENAMHI: caudal por hora",
  senamhi_wfs_avisos: "SENAMHI: avisos de ríos",
  senamhi_wfs_reservorios: "SENAMHI: reservorios",
  senamhi_wfs_quebradas: "SENAMHI: activación de quebradas",
  // D75: lo que cae dentro de las zonas del aviso de quebradas, una fila por capa, y la comprobación de fechas y totales.
  senamhi_wfs_quebradas_ccpp: "SENAMHI: quebradas, centros poblados",
  senamhi_wfs_quebradas_iiee: "SENAMHI: quebradas, escuelas",
  senamhi_wfs_quebradas_eess: "SENAMHI: quebradas, establecimientos de salud",
  senamhi_wfs_quebradas_vial_nacional: "SENAMHI: quebradas, vía nacional",
  senamhi_wfs_quebradas_vial_departamental: "SENAMHI: quebradas, vía departamental",
  senamhi_wfs_quebradas_vial_vecinal: "SENAMHI: quebradas, vías vecinales",
  senamhi_quebradas_comprobacion: "Quebradas: fechas y totales de las capas",
  pechp_csv: "PECHP: informe diario",
  senamhi_api_lluvia: "SENAMHI: lluvia por hora",
  senamhi_api_lluvia_diaria: "SENAMHI: lluvia del día",
  senamhi_api_avisos_meteo: "SENAMHI: avisos de lluvia y del tiempo",
  senamhi_wfs_avisos_lluvia: "SENAMHI: avisos de lluvia por distrito",
};
// La lluvia del día se consulta una vez al día (run.py, ONCE_A_DAY); las demás, en cada corrida.
const ONCE_A_DAY = ["senamhi_api_lluvia_diaria"];
const RUNS_URL = "data/runs.json";
const GAP_HOURS = 2;
// Una corrida perdida deja unas 2 horas exactas entre dos actualizaciones: eso no es un hueco «de más de 2 horas».
const GAP_SLACK_MS = 5 * 60e3;
const GAP_DAYS = 7;
const MIN_MS = 60e3;

// «18 h», «2 h 40 min», «45 min», «3 días y 4 h». Los minutos se dan solo por debajo de 3 horas.
function span(ms) {
  const min = Math.max(0, Math.floor(ms / MIN_MS));
  if (min < 60) return `${min}${NBSP}min`;
  const h = Math.floor(min / 60);
  if (h < 3 && min % 60 >= 5) return `${h}${NBSP}h ${min % 60}${NBSP}min`;
  if (h < 48) return `${h}${NBSP}h`;
  const d = Math.floor(h / 24);
  return `${d}${NBSP}días${h % 24 ? ` y ${h % 24}${NBSP}h` : ""}`;
}

// «8 dic, 22:20»: el día y la hora sin coma, para listas de huecos («del 8 dic 22:20 al 9 dic 16:57»).
function dayAt(ms) {
  const iso = new Date(ms).toISOString();
  return `${day(iso)} ${hour(iso)}`;
}

// Una corrida actualizó los datos si la serie de caudales de SENAMHI respondió en ella. Si la corrida no dice
// qué respondió (corridas sembradas desde git sin status.json), se cuenta como actualización.
function updatedRun(r) {
  return !r.ok || Object.keys(r.ok).length === 0 || r.ok.senamhi_api_hydrogram !== false;
}

// Huecos de más de 2 horas entre actualizaciones en los últimos 7 días, del más reciente al más viejo.
// runs: data/runs.json; now: milisegundos. Cada hueco dice desde cuándo, hasta cuándo (null: sigue) y cuántas
// corridas hubo en el medio sin respuesta de SENAMHI (0: no hubo corridas, el equipo no la hizo).
function runGaps(runs, now, hours = GAP_HOURS, days = GAP_DAYS) {
  const sorted = (runs || []).map((r) => ({ ...r, ms: Date.parse(r.t) })).filter((r) => !Number.isNaN(r.ms)).sort((a, b) => a.ms - b.ms);
  const since = now - days * DAY_MS;
  const gaps = [];
  let last = null;
  let failedRuns = 0;
  for (const r of sorted) {
    if (!updatedRun(r)) { failedRuns += 1; continue; }
    if (last !== null && r.ms - last > hours * HOUR_MS + GAP_SLACK_MS && r.ms > since) gaps.push({ from: last, to: r.ms, failedRuns });
    last = r.ms;
    failedRuns = 0;
  }
  if (last !== null && now - last > hours * HOUR_MS + GAP_SLACK_MS) gaps.push({ from: last, to: null, failedRuns });
  return gaps.reverse();
}

// D91 (a pedido de Luis, 26-dic-2026): la noche es de 00:00 a 05:00, hora de Perú (UTC−5 todo el año: de 05:00 a
// 10:00 UTC). Una noche cuenta como «sin datos» si un hueco la cubre entera.
const PERU_OFFSET_MS = 5 * HOUR_MS;
const NIGHT_HOURS = 5;

// Noches sin datos en los últimos 7 días: las que caen enteras dentro de un hueco de runGaps. Un hueco de dos días
// cuenta sus dos noches; un hueco que sigue (to: null) llega hasta ahora. now: milisegundos.
function nightsWithoutData(gaps, now, days = GAP_DAYS) {
  const since = now - days * DAY_MS;
  // Primera medianoche de Perú desde `since`.
  let night = Math.ceil((since - PERU_OFFSET_MS) / DAY_MS) * DAY_MS + PERU_OFFSET_MS;
  let n = 0;
  for (; night + NIGHT_HOURS * HOUR_MS <= now; night += DAY_MS) {
    const end = night + NIGHT_HOURS * HOUR_MS;
    if (gaps.some((g) => g.from <= night && (g.to ?? now) >= end)) n += 1;
  }
  return n;
}

// «Sin actualizar del 8 dic 22:20 al 9 dic 16:57 (18 h): no hubo corridas.» En el mismo día: «el 6 dic, de 16:20 a 20:56».
function gapText(g, now) {
  const why = g.failedRuns ? `SENAMHI no respondió en ${g.failedRuns === 1 ? "la consulta" : `${g.failedRuns} consultas`} del medio` : "no hubo consultas";
  if (g.to === null) return `Sin actualizar desde el ${dayAt(g.from)} hasta ahora (${span(now - g.from)}): ${why}.`;
  const from = new Date(g.from).toISOString();
  const to = new Date(g.to).toISOString();
  const when = day(from) === day(to) ? `el ${day(from)}, de ${hour(from)} a ${hour(to)}` : `del ${dayAt(g.from)} al ${dayAt(g.to)}`;
  return `Sin actualizar ${when} (${span(g.to - g.from)}): ${why}.`;
}

// Errores de Python y de red en palabras: «No respondió en 10 s», «Respondió con error 404».
function plainError(text, data) {
  const msg = String(text || "");
  // Serie por estación: la lista de códigos que fallaron.
  if (/^[0-9A-F]{6,8}(, [0-9A-F]{6,8})*$/.test(msg.trim())) {
    const codes = msg.split(", ");
    const names = codes.map((c) => (data.stations.find((s) => s.code === c) || {}).name || c);
    return codes.length === data.stations.length
      ? `No respondió ninguna de las ${codes.length} estaciones`
      : `No respondieron ${codes.length} de ${data.stations.length} estaciones: ${listJoin(names.map(esc))}`;
  }
  // Varias consultas en una («catacaos: …; chulucanas: …»): si todas fallaron igual, una sola frase.
  const parts = msg.split(/;\s(?=[\wáéíóúñ ]+:\s)/i).map((p) => p.replace(/^[a-záéíóúñ ]+:\s(?!\/\/)/i, ""));
  const plain = [...new Set(parts.map(oneError))];
  return plain.length === 1 ? plain[0] : plain.join("; ");
}

function oneError(msg) {
  const timeout = msg.match(/(connect|read) timeout=(\d+)(?:\.\d+)?/);
  if (timeout) return timeout[1] === "connect" ? `No respondió en ${timeout[2]}${NBSP}s` : `Empezó a responder, pero no terminó en ${timeout[2]}${NBSP}s`;
  const http = msg.match(/HTTP (\d{3})/);
  if (http) return `Respondió con error ${http[1]}`;
  if (/NameResolution|getaddrinfo|Failed to resolve/i.test(msg)) return "El equipo no encontró el servidor (sin internet o falla de nombres)";
  if (/no responde en esta corrida/.test(msg)) return "No se consultó: el servidor ya había fallado en esta actualización";
  if (/timed out|Max retries|Connection/i.test(msg)) return "No respondió";
  if (/^error inesperado/.test(msg)) return "La respuesta no tenía la forma esperada";
  return "Falló la consulta";
}

// Detalle del pipeline en palabras: fechas ISO a «10 dic», «14/14» a «14 de 14», «DZ01» a Piura y Tumbes.
function plainDetail(text) {
  return String(text || "")
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (iso) => dateLabel(iso))
    .replace(/\b(\d+)\/(\d+) estaciones/, "$1 de $2 estaciones")
    .replace(/en la DZ01/, "para Piura y Tumbes (Dirección Zonal 01 de SENAMHI)");
}

// Hora con «hace…»: «10 dic, 12:20 (hace 15 min)».
function whenAgo(iso) {
  return iso ? `${dayHour(iso)} <span class="muted">(${ago(iso)})</span>` : "—";
}

const noNews = (s) => !s.ok && !!s.last_success_utc && s.last_success_utc === s.last_attempt_utc;

// Una fila por fuente. La lluvia del día, que se consulta una vez al día, sale con su última consulta; si un
// latest.json viejo no la trae, con la fecha de su último informe (rain_day).
function sourceRows(data) {
  const rows = data.sources.slice();
  if (!rows.some((s) => s.source === "senamhi_api_lluvia_diaria") && data.rain_day) {
    rows.push({ source: "senamhi_api_lluvia_diaria", ok: true, last_attempt_utc: null, last_success_utc: null, detail: `último informe: ${data.rain_day.date}` });
  }
  const gen = Date.parse(data.generated_at_utc);
  return rows.map((s) => {
    const daily = ONCE_A_DAY.includes(s.source);
    const notNow = !s.last_attempt_utc || gen - Date.parse(s.last_attempt_utc) > 30 * MIN_MS;
    let result;
    if (daily && notNow) result = `<span class="ok">${s.ok ? "Respondió" : "No respondió"}</span><span class="cell-note">Se consulta una vez al día</span>`;
    else if (s.ok) result = `<span class="ok">${icon("circle-check", "s")} Respondió</span>`;
    // Respondió, pero sin ninguna lectura nueva y con el último dato de hace más de 2 h (el pipeline la marca como falla).
    else if (noNews(s)) result = `<span class="fail">${icon("circle-alert", "s")} Respondió sin datos nuevos</span>`;
    else result = `<span class="fail">${icon("circle-alert", "s")} ${esc(plainError(s.error, data))}</span>`;
    const lastOk = s.ok || noNews(s) ? "" : `<span class="cell-note">Última respuesta correcta: ${s.last_success_utc ? whenAgo(s.last_success_utc) : "ninguna registrada"}</span>`;
    const detail = [s.detail ? esc(capitalize(plainDetail(s.detail))) : "", !s.ok && s.error ? `<details class="raw"><summary><span>Texto completo del error</span></summary><code>${esc(s.error)}</code></details>` : ""].filter(Boolean).join("");
    return `<tr><th scope="row">${esc(SOURCE_NAME[s.source] || s.source)}</th>
      <td><span class="m-label">Resultado: </span>${result}</td>
      <td><span class="m-label">Última consulta: </span>${s.last_attempt_utc ? whenAgo(s.last_attempt_utc) : "sin dato"}${lastOk}</td>
      <td>${detail || '<span class="muted">—</span>'}</td></tr>`;
  }).join("");
}

// Una fila por estación: último dato con «hace…», si está al día (regla de isLive) y de dónde salen sus umbrales.
function stationRows(data) {
  const TH = { api: "De SENAMHI, consultados en la última actualización", config: "De SENAMHI, copia guardada" };
  return data.stations.map((s) => {
    const live = isLive(s, data);
    const state = s.value === null ? "Sin dato en 72 horas" : live ? "Al día" : "Sin dato reciente";
    // D84: la estación ya no figura entre las estaciones hidrológicas de SENAMHI (gone_since: la primera actualización
    // en que faltó; Tambogrande faltó desde el 23-dic-2026, antes de que el pipeline lo anotara).
    const gone = isGone(s, data) ? `<span class="cell-note">SENAMHI dejó de publicarla: no figura entre sus estaciones hidrológicas desde la actualización del ${dayHour(s.gone_since)}</span>` : "";
    const cached = s.from_cache && s.value !== null ? '<span class="cell-note">Tomado del archivo del observatorio</span>' : "";
    return `<tr class="${live ? "" : "old"}"><th scope="row">${esc(s.name)}<span class="cell-note">${esc(RIVER_NAME[s.river_id] || s.river || "")}</span></th>
      <td><span class="m-label">Último dato: </span>${s.time_local ? whenAgo(s.time_local) : "—"}</td>
      <td class="${live ? "ok" : "fail"}"><span class="m-label">Dato: </span>${live ? icon("circle-check", "s") : icon("circle-dashed", "s")} ${state}${cached}${gone}</td>
      <td><span class="m-label">Umbrales: </span>${hasThresholds(s) ? TH[s.thresholds_source] || "De SENAMHI" : "SENAMHI no publica umbrales"}</td></tr>`;
  }).join("");
}

function renderRuns(runs, data) {
  const now = Date.now();
  if (!runs) {
    $("gaps").innerHTML = "<p>No se pudo leer el registro de actualizaciones.</p>";
    return;
  }
  if (!runs.length) {
    $("gaps").innerHTML = "<p>Todavía no hay registro de actualizaciones.</p>";
    return;
  }
  const gaps = runGaps(runs, now);
  const first = Math.min(...runs.map((r) => Date.parse(r.t)).filter((t) => !Number.isNaN(t)));
  const from = Math.max(first, now - GAP_DAYS * DAY_MS);
  const total = gaps.reduce((sum, g) => sum + ((g.to ?? now) - Math.max(g.from, from)), 0);
  const scope = first > now - GAP_DAYS * DAY_MS ? `Desde el ${dayAt(first)}, cuando empieza el registro,` : `En los últimos ${GAP_DAYS} días,`;
  if (!gaps.length) {
    $("gaps").innerHTML = `<p>${scope} no hubo tramos de más de ${GAP_HOURS} horas sin actualizar.</p>`;
    return;
  }
  // D91: arriba, el total y, si lo hay, el patrón de las noches (con una sola noche no se habla de patrón); la lista
  // de tramos queda plegada.
  const nights = nightsWithoutData(gaps, now);
  const lower = scope.charAt(0).toLowerCase() + scope.slice(1);
  const night = nights > 1 ? ` De noche el sitio casi no se actualiza: ${lower} ${nights} noches sin datos.`
    : nights === 1 ? " Una noche quedó sin datos, de 00:00 a 05:00." : "";
  $("gaps").innerHTML = `<p>${scope} el sitio estuvo sin actualizar ${span(total)} en total, en ${gaps.length === 1 ? "un tramo" : `${gaps.length} tramos`} de más de ${GAP_HOURS} horas.${night}</p>`
    + `<details class="fold gap-fold"><summary><span>${gaps.length === 1 ? "Ver el tramo" : `Ver los ${gaps.length} tramos`}</span></summary><ul class="gap-list">${gaps.map((g) => `<li>${gapText(g, now)}</li>`).join("")}</ul></details>`;
}

// El registro se pide de nuevo solo cuando hay datos nuevos; con el reloj, solo se vuelve a escribir.
const runsState = { for: "", runs: undefined };
async function loadRuns(data) {
  if (runsState.for === data.generated_at_utc) {
    if (runsState.runs !== undefined) renderRuns(runsState.runs, data);
    return;
  }
  runsState.for = data.generated_at_utc;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let runs = null;
  try {
    const res = await fetch(RUNS_URL, { cache: "no-cache", signal: ctrl.signal });
    // 404: el registro todavía no existe (sitio publicado antes de data/runs.json).
    runs = res.ok ? await res.json() : res.status === 404 ? [] : null;
    if (!Array.isArray(runs)) runs = null;
  } catch (_) {
    runs = null;
  } finally {
    clearTimeout(timer);
  }
  // Sin respuesta se vuelve a intentar en el siguiente refresco.
  if (runs === null) runsState.for = "";
  runsState.runs = runs;
  renderRuns(runs, data);
}

function renderStatus(data, fromCache) {
  renderHeader(data, fromCache);
  const gen = data.generated_at_utc;
  $("last-run").innerHTML = `Última actualización del observatorio: <strong>${dayHour(gen)}</strong> (${ago(gen)}).`;
  $("sources").innerHTML =
    '<thead><tr><th scope="col">Fuente</th><th scope="col">Resultado</th><th scope="col">Última consulta</th><th scope="col">Detalle</th></tr></thead><tbody>' +
    sourceRows(data) + "</tbody>";
  $("stations").innerHTML =
    '<thead><tr><th scope="col">Estación</th><th scope="col">Último dato</th><th scope="col">Dato</th><th scope="col">Umbrales</th></tr></thead><tbody>' +
    stationRows(data) + "</tbody>";
  loadRuns(data);
}

function failedStatus() {
  document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; });
  $("last-run").textContent = "No se pudieron cargar los datos. Revise su conexión y vuelva a intentar.";
  $("stale").hidden = false;
  $("stale").innerHTML = `${icon("circle-alert")}<span>No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span>`;
}

if (typeof document !== "undefined" && document.getElementById("sources")) {
  // «hace…» avanza con el reloj aunque los datos sean los mismos.
  startData({ render: renderStatus, failed: failedStatus, tick: (data) => renderStatus(data, state.fromCache) });
}
