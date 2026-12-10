"use strict";

// Páginas con datos: Gráficos por río (rios.html), Bajo Piura, Avisos, Lluvia y Poechos. La portada usa principal.js.
// Las reglas del dato (al día, viejo, plazo de 24 h, avisos, llegada a la ciudad) y el formato están en
// comun.js, que se carga antes. Todo viene de data/latest.json; aquí no hay valores ni umbrales fijos.

// Estaciones del cauce de cada río con gráfico propio en Gráficos por río, de aguas arriba hacia el mar.
const REACH = {
  piura: ["47E0415A", "47E0522C", "210503"],
  chira: ["47E9177A", "47E09732", "47E0B1DE"],
};
const SMOOTH = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

Object.assign(state, { selected: null, mode: "72", season: null, jumped: false });

function trendCell(t, unit) {
  if (!t || !t.label) return "sin dato";
  const ref = t.delta_6h !== null ? `${signed(t.delta_6h, unit)} en 6 h` : t.delta_3h !== null ? `${signed(t.delta_3h, unit)} en 3 h` : "";
  return `<span class="trend">${icon(TREND_ICON[t.label], "s")}${t.label}</span>${ref ? `<span class="cell-note">${ref}</span>` : ""}`;
}

// ---------- Gráfico de líneas (SVG propio, sin librerías) ----------

function niceStep(range, parts) {
  const raw = range / parts;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10;
}

// Ancho de un texto de 12 px, para ubicar rótulos sin que se pisen. Mide con la letra del sitio.
let measureCtx = null;
function textWidth(text, bold) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 6.8;
  measureCtx.font = `${bold ? "600 " : ""}12px Inter, "Segoe UI", system-ui, sans-serif`;
  return measureCtx.measureText(text).width;
}

let chartCount = 0;

// Dibuja una o varias series con umbrales. Opciones:
//   series: [{name, cls, pts: [[t, v]], old (sin dato reciente)}], unit, th (umbrales), tMin, tMax,
//   mode: "hours" | "days", area, now, label (para lectores de pantalla), height,
//   title (nombre escrito arriba del gráfico), xLabels (rótulos de los días; por defecto, sí),
//   nowLabel (rótulo «ahora»; por defecto, sí), sync (objeto compartido por varios gráficos con el mismo
//   eje de tiempo: el cursor de uno se ve en todos).
// La escala va de 0 al mayor entre el máximo de la serie y el umbral siguiente, más un 12 %, como en el
// hidrograma de la portada (yTop en principal.js). Devuelve los umbrales que quedaron fuera de la escala.
function lineChart(box, o) {
  const W = Math.max(240, box.clientWidth || 600);
  const H = o.height || 300;
  const xLabels = o.xLabels !== false;
  const m = { l: 48, r: 14, t: 24, b: xLabels ? 30 : 10 };
  const maxGap = o.mode === "days" ? 1.5 * DAY_MS : 3 * HOUR_MS;
  const series = o.series.map((s) => ({ ...s, pts: s.pts.filter(([t, v]) => v !== null && t >= o.tMin && t <= o.tMax) }));
  const values = series.flatMap((s) => s.pts.map(([, v]) => v));
  if (values.length < 2) {
    box.innerHTML = `${o.title ? `<p class="chart-name">${esc(o.title)}</p>` : ""}<p class="muted small">Sin datos suficientes para el gráfico.</p>`;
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
  const plotH = H - m.t - m.b;
  const step = niceStep(hi, Math.max(2, Math.min(5, Math.round(plotH / 32))));
  const x = (t) => m.l + (t - o.tMin) / (o.tMax - o.tMin) * (W - m.l - m.r);
  const y = (v) => H - m.b - v / hi * plotH;
  const x0 = m.l, x1 = W - m.r, yBase = y(0);
  const id = ++chartCount;

  // Rótulos ya puestos (cajas): un rótulo nuevo no puede pisarlos.
  const boxes = [];
  const overlaps = (b) => boxes.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0);
  // Distancia vertical entre la curva y una caja, en la franja horizontal de la caja.
  const room = (b) => {
    const d = series.flatMap((s) => s.pts.filter(([t]) => x(t) >= b.x0 - 4 && x(t) <= b.x1 + 4).map(([, v]) => Math.max(0, b.y0 - y(v), y(v) - b.y1)));
    return d.length ? Math.min(...d) : 999;
  };

  // Nombre de la estación, escrito en el gráfico (múltiplos pequeños).
  let title = "";
  if (o.title) {
    title = `<text class="chart-title" x="${x0}" y="14">${esc(o.title)}</text>`;
    boxes.push({ x0, x1: x0 + textWidth(o.title, true), y0: 0, y1: 18 });
  }
  let nowLine = "";
  if (o.now) {
    const nx = x(o.now);
    const label = o.nowLabel !== false && !overlaps({ x0: nx - 4 - textWidth("ahora", true), x1: nx, y0: 0, y1: 18 });
    nowLine = `<g class="now"><line x1="${nx.toFixed(1)}" x2="${nx.toFixed(1)}" y1="${m.t - 6}" y2="${yBase}"/>${label ? `<text x="${(nx - 4).toFixed(1)}" y="${m.t - 9}" text-anchor="end">ahora</text>` : ""}</g>`;
  }

  // Sin dato reciente: la línea sigue continua hasta su último dato y, desde ahí hasta «ahora», va una franja
  // gris rayada con la hora del último dato (la línea cortada se confundía con la de un umbral).
  let noData = "", noDataText = "";
  const lone = series.length === 1 ? series[0] : null;
  const lastPt = lone && lone.pts[lone.pts.length - 1];
  if (o.now && lone && lone.old && lastPt && x(o.now) - x(lastPt[0]) > 2) {
    const xa = x(lastPt[0]), xb = Math.min(x1, x(o.now)), w = xb - xa;
    const lines = [`sin dato desde ${dayHour(lastPt[0])}`];
    if (textWidth(lines[0]) > w - 8) lines.splice(0, 1, "sin dato desde", dayHour(lastPt[0]));
    const tw = Math.max(...lines.map((l) => textWidth(l)));
    const tx = xb - 4;
    noData = `<defs><pattern id="nodata-${id}" class="nodata-hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6"/></pattern></defs>`
      + `<rect class="nodata" x="${xa.toFixed(1)}" y="${m.t}" width="${w.toFixed(1)}" height="${(yBase - m.t).toFixed(1)}"/>`
      + `<rect x="${xa.toFixed(1)}" y="${m.t}" width="${w.toFixed(1)}" height="${(yBase - m.t).toFixed(1)}" fill="url(#nodata-${id})"/>`;
    noDataText = `<text class="nodata-label" text-anchor="end">${lines.map((l, i) => `<tspan x="${tx.toFixed(1)}" y="${m.t + 14 + i * 14}">${esc(l)}</tspan>`).join("")}</text>`;
    boxes.push({ x0: tx - tw - 2, x1: xb, y0: m.t, y1: m.t + 4 + lines.length * 14 });
  }

  // Franjas y líneas de umbral. Rótulos como en la portada («Naranja · 1 290»), en el primer lugar libre:
  // arriba o abajo de la línea, a la izquierda o a la derecha, sin pisar otro rótulo y lejos de la curva.
  let zones = "", lines = "", thLabels = "";
  const hidden = [];
  const shownKeys = limits.filter((k) => th[k] <= hi);
  limits.forEach((k) => { if (th[k] > hi) hidden.push(`${TH_NAME[k]} desde ${val(th[k], o.unit)}`); });
  shownKeys.forEach((k, i) => {
    const top = shownKeys[i + 1] !== undefined ? th[shownKeys[i + 1]] : hi;
    zones += `<rect class="zone zone-${k}" x="${x0}" y="${y(top).toFixed(1)}" width="${x1 - x0}" height="${(y(th[k]) - y(top)).toFixed(1)}"/>`;
    lines += `<g class="th th-${k}"><line x1="${x0}" x2="${x1}" y1="${y(th[k]).toFixed(1)}" y2="${y(th[k]).toFixed(1)}"/></g>`;
  });
  // De arriba hacia abajo: el umbral más alto elige primero.
  shownKeys.slice().reverse().forEach((k) => {
    const text = `${capitalize(TH_NAME[k])} · ${num(th[k], decimals(o.unit))}`;
    const ly = y(th[k]);
    const tw = textWidth(text, true);
    const xs = { left: x0 + 5, right: x1 - 5 - tw, center: (x0 + x1 - tw) / 2 };
    const spots = [["left", -5], ["right", -5], ["left", 14], ["right", 14], ["center", -5], ["center", 14]].map(([at, dy]) => {
      const xa = xs[at];
      return { at, xa, dy, b: { x0: xa - 2, x1: xa + tw + 2, y0: ly + dy - 11, y1: ly + dy + 3 } };
    }).filter((sp) => sp.b.y0 >= m.t - 2 && sp.b.y1 <= yBase - 1);
    // Sin un lugar libre y lejos de la curva, el libre más lejos de ella; si ninguno está libre, el primero.
    const free = spots.filter((sp) => !overlaps(sp.b));
    const best = free.find((sp) => room(sp.b) >= 4) || free.sort((a, b) => room(b.b) - room(a.b))[0] || spots[0];
    if (!best) return;
    boxes.push(best.b);
    // Si la curva pasa de todos modos por el rótulo, el rótulo lleva fondo para leerse sobre ella.
    const bg = room(best.b) < 4 ? `<rect class="th-bg" x="${best.b.x0.toFixed(1)}" y="${best.b.y0.toFixed(1)}" width="${(best.b.x1 - best.b.x0).toFixed(1)}" height="15"/>` : "";
    // El texto se ancla por el lado que da al borde (o al centro): si la letra real mide algo distinto, no se sale.
    const anchor = { left: [x0 + 5, ""], right: [x1 - 5, ' text-anchor="end"'], center: [(x0 + x1) / 2, ' text-anchor="middle"'] }[best.at];
    thLabels += `<g class="th th-${k}">${bg}<text x="${anchor[0].toFixed(1)}" y="${(ly + best.dy).toFixed(1)}"${anchor[1]}>${text}</text></g>`;
  });

  // Ejes.
  let grid = "";
  for (let v = 0; v <= hi + 1e-9; v += step) {
    grid += `<line x1="${x0}" x2="${x1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${x0 - 7}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${num(v, step < 1 ? 1 : 0)}</text>`;
  }
  grid += `<text class="unit" x="0" y="${o.title ? 14 : 11}">${unitLabel(o.unit)}</text>`;
  let xAxis = `<line class="base" x1="${x0}" x2="${x1}" y1="${yBase}" y2="${yBase}"/>`;
  if (o.mode === "days") {
    let lastMonth = "";
    for (const [t] of series[0].pts) {
      const month = monthFmt.format(t).replace(".", "");
      if (month !== lastMonth && lastMonth) {
        xAxis += `<line class="tick" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${m.t}" y2="${yBase}"/>${xLabels ? `<text x="${(x(t) + 4).toFixed(1)}" y="${H - 9}">${month}</text>` : ""}`;
      }
      lastMonth = month;
    }
  } else {
    // Medianoche de Lima = 05:00 UTC. Los días van como «8 dic»: «mar 8» se confundía con «8 mar» (marzo).
    for (let t = Math.floor((o.tMin - 5 * HOUR_MS) / DAY_MS) * DAY_MS + 5 * HOUR_MS; t <= o.tMax; t += DAY_MS) {
      if (t < o.tMin) continue;
      const label = day(t);
      xAxis += `<line class="tick" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${m.t}" y2="${yBase}"/>`;
      if (xLabels && x1 - x(t) >= textWidth(label) + 6) xAxis += `<text x="${(x(t) + 4).toFixed(1)}" y="${H - 9}">${label}</text>`;
    }
  }

  // Series: tramos continuos; la línea y el área se cortan donde falta un dato.
  let paths = "", ends = "";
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
    // Un dato suelto (sin vecinos a menos de 3 horas, como en las estaciones que miden cada 4 horas) va como
    // un punto: una línea de un solo punto no se ve.
    paths += runs.filter((r) => r.length === 1).map((r) => `<circle class="dot-pt ${s.cls || ""}" cx="${r[0][0]}" cy="${r[0][1]}" r="2.5"/>`).join("");
    const last = s.pts[s.pts.length - 1];
    if (last) ends += `<circle class="end ${cls}" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4"/>`;
  });

  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.label || "Gráfico")}">
      ${zones}${noData}<g class="grid axis">${grid}</g><g class="axis">${xAxis}</g>${lines}${paths}${noDataText}${thLabels}${title}${nowLine}${ends}
      <line class="cross" y1="${m.t}" y2="${yBase}" visibility="hidden"/><rect class="hit" x="${x0}" y="0" width="${x1 - x0}" height="${H}" fill="transparent"/>
    </svg><div class="tip" hidden></div>`;

  // Cursor: muestra la hora y el valor de cada serie en el punto más cercano. Con sync, la línea del cursor
  // se ve también en los otros gráficos, a la misma hora.
  const svg = box.querySelector("svg"), hit = box.querySelector(".hit"), cross = box.querySelector(".cross"), tip = box.querySelector(".tip");
  const times = [...new Set(series.flatMap((s) => s.pts.map(([t]) => t)))].sort((a, b) => a - b);
  const maps = series.map((s) => new Map(s.pts));
  const showCross = (t) => {
    if (t === null || t < o.tMin || t > o.tMax) { cross.setAttribute("visibility", "hidden"); return; }
    cross.setAttribute("x1", x(t)); cross.setAttribute("x2", x(t)); cross.setAttribute("visibility", "visible");
  };
  const others = (t) => { if (o.sync) o.sync.charts.forEach((c) => { if (c.box !== box) c.show(t); }); };
  if (o.sync) o.sync.charts = o.sync.charts.filter((c) => c.box !== box && c.box.isConnected).concat({ box, show: showCross });
  const move = (ev) => {
    const rect = svg.getBoundingClientRect();
    const t = o.tMin + ((ev.clientX - rect.left) * (W / rect.width) - m.l) / (W - m.l - m.r) * (o.tMax - o.tMin);
    let best = times[0];
    for (const p of times) if (Math.abs(p - t) < Math.abs(best - t)) best = p;
    showCross(best);
    others(best);
    const cx = x(best);
    const when = o.mode === "days" ? day(best) : dayHour(best);
    const rows = series.map((s, i) => (maps[i].has(best) ? `${series.length > 1 ? `<span class="sw ${s.cls || ""}"></span>${esc(s.name)}: ` : ""}<strong>${val(maps[i].get(best), o.unit)}</strong>` : "")).filter(Boolean);
    tip.hidden = false;
    tip.innerHTML = `<span class="tip-time">${when}</span>${rows.map((r) => `<span class="tip-row">${r}</span>`).join("")}`;
    tip.style.left = `${Math.min(Math.max(cx * rect.width / W, 80), rect.width - 80)}px`;
  };
  const leave = () => { tip.hidden = true; showCross(null); others(null); };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", leave);
  return hidden;
}

// ---------- Bajo Piura ----------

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

// Una estación de aguas arriba en una oración: caudal, estado, tendencia y, si sube, cuándo llegaría.
function upstreamLine(s, data) {
  const head = `<strong>${esc(where(s))}:</strong>`;
  const arr = arrival(s, data);
  const note = warningNote(s, data);
  // El dato que casi no cambia va junto a la estación que da la hora de llegada (como en la portada).
  const flat = flatNote(s);
  const warn = (flat ? ` <span class="bajo-warn">${flat}</span>` : "") + (note ? `<span class="bajo-warn">${note}</span>` : "");
  if (!isLive(s, data)) {
    let html = `${head} sin dato reciente. ${lastData(s, data)}.`;
    const text = `Con ese dato, el agua que pasó por ${esc(s.name.replace("Puente ", ""))} ${s.time_local ? atTime(s.time_local) : ""} llegaría a la ciudad ${arr.text} (estimación del observatorio con el último dato).`;
    if (arr.moving) html += ` ${isOldAlert(s, data) ? `<strong>${text}</strong>` : text}`;
    else if (arr.passed && !isExpiredAlert(s, data)) html += " Con ese dato, la hora estimada de llegada a la ciudad ya pasó.";
    return { html: html + warn, moving: arr.moving, old: true };
  }
  const trend = s.trend.label ? ` y ${s.trend.label}` : "";
  let html = `${head} ${val(s.value, s.unit)} a las ${hour(s.time_local)}, ${stateOf(s, data).label.toLowerCase()}${trend}.`;
  const since = passedPeak(s);
  // En negrita solo si la estación está en amarillo o más: con el río normal, la hora no es una alerta.
  const eta = `El agua que pasa ahora por ${esc(s.name.replace("Puente ", ""))} llegaría a la ciudad ${arr.text} (estimación del observatorio).`;
  if (arr.moving) html += ` ${hasThresholds(s) && LEVEL_RANK[s.status] > 0 ? `<strong>${eta}</strong>` : eta}`;
  else if (arr.passed) html += " La hora estimada de llegada a la ciudad ya pasó.";
  else if (since !== null) html += ` Pasó una crecida hace ${since} h (máximo de ${val(s.peak_72h.value, s.unit)}): esa agua puede estar en camino a la ciudad (estimación del observatorio).`;
  return { html: html + warn, moving: arr.moving };
}

function renderBajo(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by[CITY];
  // Arriba, la respuesta en una oración, la misma idea que el titular de la portada.
  const sum = $("bajo-sum");
  if (sum) {
    sum.innerHTML = `<strong>Hacia el Bajo Piura:</strong> ${esc(bajoSummary(by, data))}`;
    sum.hidden = false;
  }
  // Primero, el río en la ciudad: es la última medición antes del Bajo Piura.
  let cityHtml = `<p>Sin dato de Puente Eguiguren en las últimas 72 horas. Consulte el <a href="${safeUrl((data.project || {}).senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>.</p>`;
  if (city && city.value !== null && isLive(city, data)) {
    const ref = hasThresholds(city) ? thresholdText(city) : "";
    cityHtml = `<p class="bajo-state">${stationPill(city, data)} <span class="strong num">${val(city.value, city.unit)}</span> a las ${hour(city.time_local)}${city.trend.label ? `, ${city.trend.label}` : ""}.</p>
      <p>Medido en Puente Eguiguren, la última estación antes del Bajo Piura.${ref ? ` Está ${ref.startsWith("sobre") ? "" : "al "}${ref}.` : ""}</p>`;
  } else if (city && city.value !== null) {
    const ref = isOldAlert(city, data) ? thresholdText(city) : "";
    cityHtml = `<p class="bajo-state">${stationPill(city, data)}</p>
      <p>Puente Eguiguren, la última estación antes del Bajo Piura, no tiene dato reciente. ${lastData(city, data)} (${ago(city.time_local)}).${ref ? ` Estaba ${ref.startsWith("sobre") ? "" : "al "}${ref}.` : ""} Consulte el <a href="${safeUrl((data.project || {}).senamhi_url || SENAMHI_URL)}" rel="noopener">Observatorio SENAMHI</a>.</p>`;
  }
  const cityWarn = city ? warningNote(city, data) : "";
  $("bajo-city").innerHTML = cityHtml + (cityWarn ? `<p class="bajo-warn">${cityWarn}</p>` : "");

  const lines = UPSTREAM.map((c) => by[c]).filter(Boolean).map((s) => upstreamLine(s, data));
  const fromOld = lines.some((l) => l.moving && l.old) ? " Para una estación sin dato reciente, se calcula desde la hora de su último dato." : "";
  $("bajo-up").innerHTML = `<ul class="plain-list">${lines.map((l) => `<li>${l.html}</li>`).join("")}</ul>
    ${lines.some((l) => l.moving) ? `<p class="small muted"><span class="estimate">Estimación</span> Hora calculada por el observatorio con las crecidas de 2026.${fromOld} No es un pronóstico oficial. Si llueve en la ciudad, el río puede subir antes.</p>` : ""}`;
  renderBajoMap(data);
}

// Punto de Puente Eguiguren sobre el mapa del Bajo Piura (site/_inc/mapa-bajo.svg), con su proyección, y la
// leyenda con solo su estado (como la leyenda de la portada, que lista los estados presentes).
function renderBajoMap(data) {
  const svg = document.querySelector(".bajo-map");
  const s = data.stations.find((x) => x.code === CITY);
  if (!svg || !s || !$("bajo-station")) return;
  const { lon0, lat0, kx, ky } = svg.dataset;
  const x = ((s.lon - lon0) * kx).toFixed(1), y = ((lat0 - s.lat) * ky).toFixed(1);
  const tone = toneOf(s, data), old = isOldAlert(s, data);
  $("bajo-station").innerHTML = `<g class="m-city"><circle class="ring" cx="${x}" cy="${y}" r="10.5"/><circle class="dot m-${tone}${old ? " old" : ""}" cx="${x}" cy="${y}" r="7"/></g>`;
  const key = $("bajo-key");
  if (!key) return;
  const st = stateOf(s, data);
  const label = old ? `${capitalize(s.status)} en el último dato (borde punteado): sin dato reciente`
    : tone !== "none" ? capitalize(tone) : capitalize(st.label.toLowerCase());
  key.innerHTML = `<span class="dot s-${tone === "none" ? "none" : tone}${old ? " old" : ""}"></span>${label}`;
  key.hidden = false;
}

// ---------- Avisos ----------

// Aviso del tiempo: número, nivel, vigencia, los lugares que consulta el observatorio en los que rige
// (points, si vienen en el dato) y el texto plegado.
function weatherCard(w) {
  const when = w.status === "Próximo" ? `<strong>Próximo</strong> · del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}` : `Vigente hasta el ${senamhiDate(w.end)}`;
  const points = warningPoints([w]);
  return `<div class="warning l-meteo">
      <p class="warning-meta">${icon("cloud-rain", "s")}N.° ${esc(w.number)} · nivel ${warningLevel(w.level)} · ${when}</p>
      <h4>${esc(sentenceCase(w.title))}</h4>
      ${points ? `<p class="small">Incluye ${esc(points)}.</p>` : ""}
      <details><summary>Leer el aviso</summary><p>${esc(w.description)}</p></details>
    </div>`;
}

// Si la última consulta a una fuente de avisos no respondió, la lista que se ve es la de la consulta anterior
// (el pipeline la conserva): se dice, con las horas. HTML o "".
function warningsSourceNote(data, source) {
  const src = (data.sources || []).find((x) => x.source === source);
  if (!src || src.ok) return "";
  const prev = src.last_success_utc ? `la de la consulta del ${dayHour(src.last_success_utc)}` : "la última guardada";
  return `<p class="banner banner-note">${icon("circle-alert")}La consulta del observatorio a SENAMHI del ${dayHour(src.last_attempt_utc)} no respondió. Esta lista es ${prev}.</p>`;
}

// Estaciones con dato al día sobre un umbral de SENAMHI sin un aviso hidrológico de SENAMHI que lo confirme
// (overWithoutWarning; el texto de cada una es el de noWarningHtml, con la hora de la consulta). Van primero en
// la página, de mayor a menor nivel. Devuelve HTML o "".
function unwarnedBlock(data) {
  const rank = (s) => (WARNING_RIVER_RANK[s.river_id] ?? 2);
  const list = data.stations.filter((s) => overWithoutWarning(s, data))
    .sort((a, b) => LEVEL_RANK[b.status] - LEVEL_RANK[a.status] || rank(a) - rank(b) || a.order - b.order);
  if (!list.length) return "";
  const context = (s) => !!((data.summary || []).find((r) => r.river_id === s.river_id) || {}).context_only;
  const item = (s) => `<li><p>${stationPill(s, data)} <strong>${esc(where(s))}</strong>, río ${esc(s.river)}${context(s) ? " (de referencia)" : ""}: ${val(s.value, s.unit)} a las ${hour(s.time_local)}.</p><p>${noWarningHtml(s, data)}</p></li>`;
  return `<section class="unwarned" aria-labelledby="unwarned-h">
      <h2 id="unwarned-h">Sobre un umbral de SENAMHI, sin un aviso de ese nivel</h2>
      <p>El estado sale de comparar el último dato de cada estación, de las últimas 3 horas, con los umbrales de SENAMHI.</p>
      <ul>${list.map(item).join("")}</ul>
    </section>`;
}

// Tarjeta de un aviso hidrológico. El río va en el título del grupo.
function hydroCard({ w, river }) {
  return `<div class="warning l-${esc(w.level || "")}">
      <p class="warning-meta">${levelPill(w.level)} N.° ${esc(w.number)} · emitido el ${dayHour(w.issued_utc)}${w.status === "Próximo" ? " · <strong>Próximo</strong>" : ""}</p>
      <h4>Estación ${esc(river.station ? river.station.name : stationLabel(w.station))}</h4>
      <p>${esc(w.danger)}</p>
      <p class="small muted">${esc(w.recommendation)}</p>
    </div>`;
}

function renderWarnings(data) {
  $("unwarned").innerHTML = unwarnedBlock(data);
  // En el celular la columna de lluvia va después de todos los avisos de ríos: la línea de lluvia lleva hasta ella.
  const toRain = (data.weather_warnings || []).some((w) => isRain(w.title)) ? ` <a href="#h-lluvia">Ver los avisos de lluvia</a>` : "";
  $("warn-sum").innerHTML = avisosLines(data).map((t, i) => `<p>${t}${i === 1 ? toRain : ""}</p>`).join("");

  // Ríos: los vigentes por río (Piura, Chira, otros y el Tumbes al final, de referencia) y, aparte, los próximos.
  const hydro = sortedHydroWarnings(data);
  const now = hydro.filter(({ w }) => w.status !== "Próximo");
  const next = hydro.filter(({ w }) => w.status === "Próximo");
  const groups = [];
  for (const item of now) {
    let g = groups.find((x) => x.river.id === item.river.id);
    if (!g) groups.push(g = { river: item.river, items: [] });
    g.items.push(item);
  }
  const group = (g) => `<section class="warn-group" aria-label="${esc(g.river.name)}">
      <h3>${esc(g.river.name)}</h3>
      ${g.river.context ? `<p class="chart-sub">Solo de referencia: el ${esc(g.river.name.replace(/^R/, "r"))} no pasa por Piura.</p>` : ""}
      ${g.items.map(hydroCard).join("")}
    </section>`;
  $("hydro-warnings").innerHTML = `<h2>Ríos</h2>${warningsSourceNote(data, "senamhi_wfs_avisos")}`
    + (now.length ? groups.map(group).join("") : `<p class="muted">Sin avisos vigentes de ríos para Piura y Tumbes en la última consulta.</p>`)
    + (next.length ? `<section class="warn-group"><h3>Próximos</h3><p class="chart-sub">Todavía no rigen.</p>${next.map(hydroCard).join("")}</section>` : "");

  // Lluvia: vigentes y, aparte, los próximos; los demás avisos del tiempo, plegados.
  const rain = (data.weather_warnings || []).filter((w) => isRain(w.title));
  const rainNow = rain.filter((w) => w.status !== "Próximo");
  const rainNext = rain.filter((w) => w.status === "Próximo");
  const other = (data.weather_warnings || []).filter((w) => !isRain(w.title));
  $("weather-warnings").innerHTML = `<h2 id="h-lluvia">Lluvia</h2>${warningsSourceNote(data, "senamhi_api_avisos_meteo")}`
    + (rainNow.length ? `<section class="warn-group" aria-label="Avisos de lluvia vigentes"><h3>Vigentes</h3>${rainNow.map(weatherCard).join("")}</section>`
      : `<p class="muted">Sin avisos de lluvia vigentes para Catacaos, Chulucanas o Sullana en la última consulta.</p>`)
    + (rainNext.length ? `<section class="warn-group"><h3>Próximos</h3><p class="chart-sub">Todavía no rigen.</p>${rainNext.map(weatherCard).join("")}</section>` : "")
    + (other.length ? `<details class="fold"><summary><span>Otros avisos del tiempo (${other.length})</span></summary>${other.map(weatherCard).join("")}</details>` : "");
}

// ---------- Gráficos por río ----------

// El umbral más alto de SENAMHI que la estación pasó en la serie (pts: [[t, v]], ya recortada a las 72 horas
// del gráfico), con la regla del pipeline (D08): un dato igual o mayor que el umbral lo pasa. Devuelve el
// nivel, cada tramo sobre ese umbral (primera y última hora sobre él), el máximo y si el último dato
// sigue sobre él; null si no pasó ninguno. Un hueco de más de 3 horas corta un tramo, como en el gráfico.
function crossings(pts, th) {
  const vals = pts.filter(([, v]) => v !== null && v !== undefined);
  const keys = TH_KEYS.filter((k) => th && th[k] !== null && th[k] !== undefined && vals.some(([, v]) => v >= th[k]));
  if (!keys.length) return null;
  const key = keys.reduce((a, k) => (th[k] > th[a] ? k : a));
  const runs = [];
  let run = null, prev = null;
  for (const [t, v] of vals) {
    if (v < th[key]) run = null;
    else if (run && t - prev <= 3 * HOUR_MS) { run.to = t; if (v > run.max) Object.assign(run, { max: v, maxAt: t }); }
    else runs.push(run = { from: t, to: t, max: v, maxAt: t });
    prev = t;
  }
  const top = runs.reduce((a, r) => (r.max > a.max ? r : a));
  const last = vals[vals.length - 1][0];
  return {
    key, level: TH_NAME[key], value: th[key], runs, max: top.max, maxAt: top.maxAt,
    first: vals[0][0], last, ongoing: runs[runs.length - 1].to === last,
  };
}

// «Pasó el rojo del 8 dic 16:00 al 10 dic 03:00 (máx. 2 379 m³/s)». live: la estación tiene dato al día (si
// no, un tramo que llega al último dato se cuenta hasta ese dato). Sin punto final. Texto plano.
function crossingText(c, unit, live = true) {
  const at = (t) => `${day(t)} ${hour(t)}`;
  const max = `máx. ${val(c.max, unit)}`;
  const span = (r) => (r.from === r.to ? `el ${at(r.from)}` : `del ${at(r.from)} al ${at(r.to)}`);
  const n = c.runs.length;
  if (n === 1) {
    const r = c.runs[0];
    // Sobre el umbral desde el primer dato del gráfico: no se sabe desde cuándo.
    const since = r.from === c.first ? "desde antes del comienzo del gráfico" : `desde el ${at(r.from)}`;
    if (c.ongoing && live) return `Sobre el ${c.level} ${since} (${max})`;
    if (c.ongoing) return `Estaba sobre el ${c.level} ${since} hasta su último dato, el ${at(r.to)} (${max})`;
    if (r.from === c.first) return `Estuvo sobre el ${c.level} ${since} hasta el ${at(r.to)} (${max})`;
    return `Pasó el ${c.level} ${span(r)} (${max})`;
  }
  return `Pasó el ${c.level} ${COUNT_WORD[n] || n} veces entre el ${at(c.runs[0].from)} y el ${at(c.runs[n - 1].to)} (${max})`;
}

// Lo más alto de las 72 horas del gráfico, si fue más que el estado que se muestra ahora («Pasó el rojo…»
// en una estación que hoy está en naranja). null si no.
function pastCrossing(s, data) {
  if (!hasThresholds(s)) return null;
  const { tMin, tMax } = window72();
  const c = crossings(seriesOf(s).filter(([t]) => t >= tMin && t <= tMax), s.thresholds);
  const now = toneOf(s, data) === "none" ? 0 : LEVEL_RANK[s.status] || 0;
  return c && LEVEL_RANK[c.level] > now ? c : null;
}

// Grupos de esta página: los de riverGroups y, aparte, las estaciones del Chira fuera de su cauce principal
// (Macará, Alamor y Lagartera), que van plegadas como los afluentes del Piura.
function pageGroups(data) {
  return riverGroups(data).flatMap((g) => (g.id !== "chira" ? [g] : [
    { ...g, list: g.list.filter((s) => s.key) },
    { id: "afluentes-chira", rid: "chira", title: "Afluentes del Chira", list: g.list.filter((s) => !s.key) },
  ])).filter((g) => g.list.length);
}

// Una línea por grupo: el peor estado, dónde y si sube; después, el umbral más alto que pasó una estación en
// las 72 horas si fue más que ese estado, lo que sube, lo que el mapa de SENAMHI muestra distinto y lo que no
// tiene dato reciente. Cada estación se nombra una vez donde se puede. Devuelve la etiqueta y el texto.
function groupSummary(list, data) {
  const live = list.filter((s) => isLive(s, data));
  // Cuentan para el peor estado las estaciones al día con umbral y las que se cortaron en color (D49).
  const rated = list.filter((s) => toneOf(s, data) !== "none");
  const old = list.filter((s) => !isLive(s, data) && !isOldAlert(s, data));
  const all = (n) => (n > 1 ? `sus ${COUNT_WORD[n] || n} estaciones` : list[0].name);
  const named = (s) => (isOldAlert(s, data) ? `${s.name} (último dato ${atTime(s.time_local)})` : s.name);
  const parts = [];
  let state = NO_STATUS, tone = "none", lead = null, stale = false, worstRank = 0;
  // «; pasó el rojo del 8 dic 16:00 al 10 dic 03:00 (máx. 2 379 m³/s)» después de la estación que encabeza.
  const passed = (s) => {
    const c = pastCrossing(s, data);
    return c && LEVEL_RANK[c.level] > worstRank ? crossingText(c, s.unit, isLive(s, data)) : "";
  };
  const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
  if (rated.length) {
    const worst = rated.reduce((w, s) => (LEVEL_RANK[s.status] > LEVEL_RANK[w] ? s.status : w), "normal");
    const top = rated.filter((s) => s.status === worst);
    state = STATUS[worst];
    tone = worst;
    stale = top.every((s) => isOldAlert(s, data));
    worstRank = LEVEL_RANK[worst];
    lead = top.length === 1 ? top[0] : null;
    const extra = lead && passed(lead) ? `; ${lower(passed(lead))}` : "";
    if (worst === "normal") {
      // Una sola estación normal con umbral: su tendencia y cuánto le falta, en la misma oración
      // («NORMAL en El Tigre, subiendo (99 % del umbral amarillo)»), sin volver a nombrarla después.
      const withTh = list.filter(hasThresholds).length;
      const pct = lead && lead.next_threshold && lead.pct_next !== null && lead.pct_next !== undefined
        ? ` (${num(Math.floor(lead.pct_next))}${NBSP}% del umbral ${TH_NAME[lead.next_threshold]})` : "";
      parts.push(lead ? `en ${lead.name}${lead.trend.label ? `, ${lead.trend.label}` : ""}${pct}${extra}.`
        : `en ${rated.length === list.length ? all(list.length)
          : rated.length === withTh && withTh > 1 ? `sus ${COUNT_WORD[withTh] || withTh} estaciones con umbral`
          : listJoin(top.map((s) => s.name))}.`);
    } else {
      if (lead && isOldAlert(lead, data)) parts.push(`en ${where(lead)} ${atTime(lead.time_local)}; sin dato desde entonces${extra}.`);
      else parts.push(`en ${lead ? where(lead) : listJoin(top.map(named))}${lead && lead.trend.label ? `, ${lead.trend.label}` : ""}${extra}.`);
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
  // Las demás estaciones que pasaron un umbral más alto que el del grupo: la del umbral mayor, con sus horas;
  // si son varias en ese umbral, solo sus nombres.
  const others = list.filter((s) => s !== lead && passed(s)).map((s) => [s, pastCrossing(s, data)]);
  const topLevel = Math.max(0, ...others.map(([, c]) => LEVEL_RANK[c.level]));
  const atTop = others.filter(([, c]) => LEVEL_RANK[c.level] === topLevel);
  if (atTop.length === 1) parts.push(`${atTop[0][0].name} ${lower(passed(atTop[0][0]))}.`);
  else if (atTop.length > 1) parts.push(`${listJoin(atTop.map(([s]) => s.name))} pasaron el ${atTop[0][1].level} en las últimas 72 horas.`);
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
      const who = k === 1 ? (differs.length === 1 ? "esa estación" : warned[0][0].name) : k === differs.length ? (k === 2 ? "las dos" : `las ${COUNT_WORD[k] || k}`) : listJoin(warned.map(([s]) => s.name));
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
  return `<p class="small note-diff">El color de esta página sale de comparar el último dato de cada estación con los umbrales de SENAMHI. Para ${listJoin(differs.map((s) => esc(s.name)))}, a la misma hora, el <a href="${safeUrl((data.project || {}).senamhi_url || SENAMHI_URL)}" rel="noopener">mapa del Observatorio SENAMHI</a> muestra otro color y no sabemos con qué regla. Si no coinciden, guíese por los avisos de SENAMHI (<a href="avisos.html">Ver avisos</a>).</p>`;
}

function reachOf(rid, data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  return (REACH[rid] || []).map((code) => by[code]).filter(Boolean);
}

// Texto del gráfico para lectores de pantalla, como el del hidrograma de la portada (drawHydro).
function chartLabel(s, pts, days) {
  const vs = pts.map(([, v]) => v).filter((v) => v !== null);
  if (!vs.length) return `${s.name}: sin datos para el gráfico.`;
  const last = pts.filter(([, v]) => v !== null).pop();
  const th = s.thresholds || {};
  const limits = TH_KEYS.filter((k) => th[k] !== null && th[k] !== undefined);
  return `${s.name}: ${days ? "máximo de cada día de la temporada" : "últimas 72 horas"}, entre ${val(Math.min(...vs), s.unit)} y ${val(Math.max(...vs), s.unit)}; último dato ${val(last[1], s.unit)} (${days ? day(last[0]) : dayHour(last[0])}).`
    + (limits.length ? ` Umbrales de SENAMHI: ${limits.map((k) => `${TH_NAME[k]} ${val(th[k], s.unit)}`).join(", ")}.` : "")
    + " Los datos están en la tabla de abajo.";
}

// Múltiplos pequeños: un gráfico por estación del cauce, de la sierra al mar, con el mismo eje de tiempo, la
// escala de cada estación y sus umbrales de SENAMHI en franjas. El nombre va escrito en cada gráfico (antes
// iban las tres en un gráfico y, en el celular, solo el color decía cuál era cuál). El cursor se ve en todos.
function renderFlow(data) {
  for (const rid of Object.keys(REACH)) {
    const wrap = $(`flow-${rid}`);
    if (!wrap) continue;
    const list = reachOf(rid, data);
    const win = window72();
    const sync = { charts: [] };
    const hidden = [];
    wrap.innerHTML = list.map((s) => `<div class="chart mini" data-code="${esc(s.code)}"></div>`).join("");
    list.forEach((s, i) => {
      const pts = seriesOf(s).filter(([t]) => t >= win.tMin && t <= win.tMax);
      const last = i === list.length - 1;
      const out = lineChart(wrap.children[i], {
        series: [{ name: s.name, cls: "c3", pts, old: !isLive(s, data) }], unit: s.unit, th: s.thresholds, ...win,
        now: Date.now(), area: true, height: last ? 150 : 128, title: s.name, xLabels: last, nowLabel: i === 0, sync,
        label: chartLabel(s, pts),
      });
      if (out.length) hidden.push(`${listJoin(out)} en ${s.name}`);
    });
    $(`flownote-${rid}`).textContent = hidden.length ? `Fuera de la escala: ${hidden.join("; ")}.` : "";

    const series = list.map((s) => ({ name: s.name.replace("Puente ", ""), pts: seriesOf(s).filter(([t]) => t >= win.tMin) }));
    const times = [...new Set(series.flatMap((x) => x.pts.map(([t]) => t)))].sort((a, b) => b - a);
    const maps = series.map((x) => new Map(x.pts));
    $(`flowtab-${rid}`).innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th>${series.map((x) => `<th scope="col" class="r">${esc(x.name)}</th>`).join("")}</tr></thead><tbody>${
      times.map((t) => `<tr><td>${dayHour(t)}</td>${maps.map((mp) => `<td class="r num">${num(mp.get(t))}</td>`).join("")}</tr>`).join("")
    }</tbody></table>`;
  }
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
  const past = pastCrossing(s, data);
  const official = (officialDiffers(s, data) ? `<span class="cell-note">Mapa de SENAMHI: ${STATUS[s.status_official].label.toLowerCase()}</span>` : "")
    + (warn ? `<span class="cell-note"><a href="avisos.html">Aviso SENAMHI N.° ${esc(warn.number)}: ${esc(warn.level)}</a>${heldSince(data, "hydro") ? " (sin confirmar: la última consulta no trajo avisos de ríos)" : ""}</span>` : "")
    + (flatNote(s) ? `<span class="cell-note">${flatNote(s)}</span>` : "");
  return `<tr data-code="${esc(s.code)}"${live ? "" : ' class="old"'}>
    <th scope="row" class="c-name"><button class="name-btn" type="button" data-code="${esc(s.code)}" aria-expanded="false" aria-controls="hydro">${esc(s.name)}</button><span class="cell-note">${esc(s.place)}</span></th>
    <td class="c-state">${stationPill(s, data)}<span class="cell-note${live ? "" : " strong"}">${stateNote(s, data)}</span>${past ? `<span class="cell-note past">${esc(crossingText(past, s.unit, live))}.</span>` : ""}${official}</td>
    <td class="c-value r num">${live ? `<span class="strong">${val(s.value, s.unit)}</span><span class="cell-note">a las ${hour(s.time_local)}</span>` : `<span class="muted">—</span>`}</td>
    <td class="c-trend">${live ? trendCell(s.trend, s.unit) : `<span class="muted">—</span>`}</td>
    <td class="c-spark">${sparkline(s)}</td>
  </tr>`;
}

// extra: filas que no son estaciones, antes de la estación de ese código ({ [código]: html }) o al final (end).
function stationTable(list, data, extra = {}) {
  return `<table class="stations">
    <thead><tr><th scope="col">Estación</th><th scope="col">Estado</th><th scope="col" class="r">Caudal o nivel</th><th scope="col">Tendencia</th><th scope="col">72 horas</th></tr></thead>
    <tbody>${list.map((s) => (extra[s.code] || "") + stationRow(s, data)).join("")}${extra.end || ""}</tbody>
  </table>`;
}

// Fila de Poechos entre La Ardilla y Simón Rodríguez, como la del Bajo Piura: lo que descargaba al Chira según
// el informe del PECHP y el enlace a su tarjeta.
function poechosRow(data) {
  const r = data.pechp && data.pechp.rows.length ? data.pechp : null;
  const out = r ? r.rows.find((x) => /descarga total/i.test(x.label) && x.at_07h !== null) : null;
  const res = (data.reservoirs || []).find((x) => plain(x.name) === "POECHOS");
  const note = res ? `Llenado: ${num(res.pct, 1)}${NBSP}% (SENAMHI, ${dateLabel(res.date)})` : "Reservorio en el río Chira";
  const text = out
    ? `Descargaba ${val(out.at_07h, out.unit)} al río Chira el ${dateLabel(r.date)} a las 07:00, según el PECHP.`
    : "Sin dato de su descarga en el último informe del PECHP.";
  return `<tr class="gap-row res-row"><th scope="row" class="c-name">Reservorio Poechos<span class="cell-note">${note}</span></th><td colspan="4">${text} <a href="#poechos">Ver Poechos y reservorios</a></td></tr>`;
}

function renderStations(data) {
  const groups = pageGroups(data);
  $("river-summary").innerHTML = groups.map((g) => {
    const sum = groupSummary(g.list, data);
    return `<li class="st-${sum.tone}${sum.state.old ? " st-old" : ""}"><a class="sum-name" href="#g-${g.id}">${esc(g.title)}</a>${g.context ? `<span class="sum-ref"> · solo de referencia</span>` : ""}
      <p>${chip(sum.state, sum.state.old ? " chip-old" : "")} ${sum.text}</p></li>`;
  }).join("");

  // Con cada dato nuevo se rehace la lista: el detalle abierto vuelve a su lugar de espera (setupDetail lo
  // devuelve a su fila, con el foco donde estaba) y los desplegables abiertos siguen abiertos.
  const hydro = $("hydro");
  state.detailFocus = hydro.contains(document.activeElement) ? document.activeElement : null;
  $("detail-home").appendChild(hydro);
  const opened = new Set([...$("cards").querySelectorAll("details[id]")].filter((d) => d.open).map((d) => d.id));

  const gap = `<tr class="gap-row"><th scope="row" class="c-name">Bajo Piura<span class="cell-note">Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura</span></th><td colspan="4">Sin estación de medición. <a href="bajo-piura.html">Ver el mapa del Bajo Piura</a></td></tr>`;
  // Los afluentes van plegados, salvo que alguno esté sobre un umbral o que se llegue a ellos por enlace.
  const fold = (g) => {
    const open = g.list.some((s) => toneOf(s, data) !== "none" && s.status !== "normal") || location.hash === `#g-${g.id}` || opened.has(`g-${g.id}`);
    return `<details class="fold" id="g-${g.id}"${open ? " open" : ""}><summary><span>${esc(g.title)} (${g.list.length})</span></summary>${stationTable(g.list, data)}${diffNote(g.list, data)}</details>`;
  };
  // Poechos va en la sección del Chira, después de sus estaciones (antes era la página poechos.html).
  // renderReservoirs llena la tarjeta.
  const reservoirs = `<section class="card res-card" id="poechos" aria-labelledby="h-poechos">
      <h3 id="h-poechos">Poechos y reservorios</h3>
      <p>Poechos está en el río Chira. Sus descargas van hacia Sullana y Amotape, no al Bajo Piura. <a href="rio.html#poechos">Ver&nbsp;por&nbsp;qué</a></p>
      <div id="res-body"></div>
      <div id="pechp"></div>
    </section>`;
  // Los afluentes de cada río van plegados en su sección.
  const folded = { piura: "afluentes", chira: "afluentes-chira" };
  let html = "";
  for (const g of groups) {
    if (Object.values(folded).includes(g.id)) continue;
    const reach = reachOf(g.rid, data);
    const tributaries = groups.find((x) => x.id === folded[g.id]);
    const extra = g.id === "piura" ? { end: gap } : g.id === "chira" ? { [AMOTAPE]: poechosRow(data) } : {};
    html += `<section class="river-sec" id="g-${g.id}" aria-labelledby="h-${g.id}">
      <h2 class="spaced" id="h-${g.id}">${esc(g.title)}</h2>
      ${g.context ? `<p class="chart-sub">Solo de referencia: el ${esc(g.title.replace(/^Río/, "río"))} no pasa por Piura.</p>` : ""}
      ${reach.length ? `<p class="chart-sub">Caudal de las últimas 72 horas, en m³/s, de la sierra al mar. Cada estación tiene su escala y sus umbrales de SENAMHI (las franjas de color).</p>
        <div class="minis" id="flow-${g.rid}"></div>
        <p class="legend-note" id="flownote-${g.rid}"></p>
        <details class="table" id="tabla-${g.rid}"><summary><span>Ver los datos de los gráficos en tabla</span></summary><div class="table-scroll" id="flowtab-${g.rid}"></div></details>
        <h3 class="group-title">Estaciones, de la sierra al mar</h3>` : ""}
      ${stationTable(g.list, data, extra)}${diffNote(g.list, data)}
      ${tributaries ? fold(tributaries) : ""}
      ${g.id === "chira" ? reservoirs : ""}
    </section>`;
  }
  $("cards").innerHTML = html;
  for (const id of opened) { const d = $(id); if (d && d.tagName === "DETAILS") d.open = true; }
  $("cards").querySelectorAll(".name-btn").forEach((el) =>
    el.addEventListener("click", () => {
      if (state.selected === el.dataset.code) closeDetail(true);
      else openDetail(el.dataset.code, { scroll: true });
    })
  );
  markLinked();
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
  const station = data.stations.find((s) => s.code === state.selected);
  if (!station) return;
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
      hidden = lineChart(box, { series: [{ name: station.name, cls: "c3", pts }], unit: station.unit, th: station.thresholds, tMin: pts[0][0], tMax: pts[pts.length - 1][0], mode: "days", area: true, label: chartLabel(station, pts, true) });
    }
    $("chart-table").innerHTML = item ? `<table><thead><tr><th scope="col">Día</th><th scope="col" class="r">Máximo (${unitLabel(station.unit)})</th></tr></thead><tbody>${
      item.daily_max.slice().reverse().map(([d, v]) => `<tr><td>${dateLabel(d)} ${d.slice(0, 4)}</td><td class="r num">${num(v, decimals(station.unit))}</td></tr>`).join("")
    }</tbody></table>` : "";
  } else {
    $("chart-title").textContent = `${station.name}: ${what} de las últimas 72 horas`;
    const win = window72();
    const pts = seriesOf(station);
    hidden = lineChart(box, { series: [{ name: station.name, cls: "c3", pts, old: !isLive(station, data) }], unit: station.unit, th: station.thresholds, ...win, now: Date.now(), area: true, label: chartLabel(station, pts.filter(([t]) => t >= win.tMin)) });
    $("chart-table").innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th><th scope="col" class="r">${unitLabel(station.unit)}</th></tr></thead><tbody>${
      pts.slice().reverse().map(([t, v]) => `<tr><td>${dayHour(t)}</td><td class="r num">${num(v, decimals(station.unit))}</td></tr>`).join("")
    }</tbody></table>`;
  }

  // Las mismas notas que bajo el hidrograma de la portada.
  const notes = [];
  if (!isLive(station, data)) notes.push(station.time_local ? `Sin dato reciente: el último es del ${dayHour(station.time_local)} (${ago(station.time_local)}).` : "Sin dato en las últimas 72 horas.");
  if (hidden.length) notes.push(`Fuera de la escala: ${listJoin(hidden)}.`);
  if (state.mode === "season") notes.push("Los cortes en la línea son días sin dato guardado.");
  if (station.thresholds_source === "config") notes.push("Umbrales de SENAMHI, según la copia que guarda el observatorio.");
  notes.push(`Umbrales y datos: ${station.source}.`);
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
  // Dato que casi no cambia y correcciones de SENAMHI, como en la ficha de la portada.
  $("chart-legend").innerHTML = dataNotesHtml(station, state.data) + `<h4>Umbrales de SENAMHI</h4>` + (rows.length
    ? `<table class="levels"><tbody>${rows.map(([key, name, v]) => `<tr${cls(key)}><td>${icon(STATUS[key].icon, `s lv-${key}`)}${name}${mark(key)}</td><td class="r num">desde ${val(v, station.unit)}</td></tr>`).join("")}
      <tr${cls("normal")}><td>${icon(STATUS.normal.icon, "s lv-normal")}Normal</td><td class="r num">menos de ${val(rows[rows.length - 1][2], station.unit)}</td></tr></tbody></table>`
    : `<p class="small muted">SENAMHI no publica umbrales para esta estación.</p>`);

  const refs = [];
  if (station.peak_72h) refs.push(["Máximo de las últimas 72 horas", station.peak_72h.value, dayHour(station.peak_72h.time_local)]);
  for (const sp of station.season_peaks || []) refs.push([`Máximo de la temporada ${sp.season}`, sp.value, dayHour(sp.time_local)]);
  const prevYear = previousYearRef(station.daily);
  if (prevYear) refs.push(prevYear);
  // Los máximos históricos medidos en otra estación del mismo tramo lo dicen; los de esta llevan su fecha.
  const same = (name) => stationLabel(name).toLowerCase() === station.name.toLowerCase();
  for (const h of station.historical_peaks || []) {
    refs.push([h.event, h.value, same(h.reference_station) ? `${dateLabel(h.date)} ${h.date.slice(0, 4)}` : `${h.reference_station} (otra estación)`]);
  }
  $("chart-refs").innerHTML = refs.length
    ? `<h4>Para comparar</h4><table class="refs"><tbody>${refs.map(([label, v, detail]) => `<tr><th scope="row">${esc(label)}<span class="cell-note">${esc(detail)}</span></th><td class="r num">${val(v, station.unit)}</td></tr>`).join("")}</tbody></table>`
    : "";

  const csv = $("chart-csv");
  csv.hidden = !station.time_local;
  if (station.time_local) {
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date(station.time_local)).slice(0, 7);
    csv.href = `data/history/${month}/${encodeURIComponent(station.code)}.csv`;
  }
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

const rowOf = (code) => [...document.querySelectorAll("#cards tr[data-code]")].find((r) => r.dataset.code === code) || null;

// El detalle se abre debajo de la fila tocada, en una fila de la misma tabla (antes estaba al final de la
// página y tocar un nombre bajaba 2 000 a 4 000 px sin camino de vuelta). El foco queda en el nombre, que
// dice si el detalle está abierto; «Cerrar», Escape o volver a tocar el nombre lo cierran.
function openDetail(code, { scroll } = {}) {
  const row = rowOf(code);
  if (!row) return false;
  const hydro = $("hydro");
  const prev = hydro.closest("tr.detail-row");
  if (prev) prev.remove();
  document.querySelectorAll("#cards tr.selected").forEach((r) => r.classList.remove("selected"));
  document.querySelectorAll("#cards .name-btn[aria-expanded='true']").forEach((b) => b.setAttribute("aria-expanded", "false"));
  state.selected = code;
  const fold = row.closest("details");
  if (fold) fold.open = true;
  const tr = document.createElement("tr");
  tr.className = "detail-row";
  tr.innerHTML = `<td colspan="5"></td>`;
  row.after(tr);
  tr.firstElementChild.appendChild(hydro);
  hydro.hidden = false;
  row.classList.add("selected");
  row.querySelector(".name-btn").setAttribute("aria-expanded", "true");
  renderDetail();
  // Si la fila quedó abajo en la pantalla, sube hasta arriba para que se vea el gráfico; si no, nada se mueve.
  if (scroll && row.getBoundingClientRect().top > innerHeight * 0.45) row.scrollIntoView({ behavior: SMOOTH, block: "start" });
  return true;
}

function closeDetail(focus) {
  const hydro = $("hydro");
  const code = state.selected;
  const tr = hydro.closest("tr.detail-row");
  state.selected = null;
  hydro.hidden = true;
  $("detail-home").appendChild(hydro);
  if (tr) tr.remove();
  const row = code ? rowOf(code) : null;
  if (!row) return;
  row.classList.remove("selected");
  const btn = row.querySelector(".name-btn");
  btn.setAttribute("aria-expanded", "false");
  if (focus) {
    btn.focus({ preventScroll: true });
    if (row.getBoundingClientRect().top < 0) row.scrollIntoView({ behavior: SMOOTH, block: "start" });
  }
}

// rios.html?estacion=CÓDIGO#g-chira (el enlace de la ficha de la portada): se llega al río y la fila de la
// estación va resaltada.
function linkedStation() {
  try { return new URLSearchParams(location.search).get("estacion"); } catch (_) { return null; }
}

function markLinked() {
  const row = linkedStation() ? rowOf(linkedStation()) : null;
  if (!row) return;
  row.classList.add("linked");
  const fold = row.closest("details");
  if (fold) fold.open = true;
}

function setupDetail() {
  if (!state.detailReady) {
    state.detailReady = true;
    $("tab-72").onclick = () => setMode("72");
    $("tab-season").onclick = () => setMode("season");
    $("detail-close").onclick = () => closeDetail(true);
    $("hydro").addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); closeDetail(true); } });
  }
  // Después de rehacer la lista con datos nuevos, el detalle abierto vuelve debajo de su fila.
  if (state.selected && !openDetail(state.selected, { scroll: false })) state.selected = null;
  if (state.detailFocus && $("hydro").contains(state.detailFocus)) state.detailFocus.focus({ preventScroll: true });
  state.detailFocus = null;
  // Enlaces viejos rios.html#e-CÓDIGO: se abre el detalle de esa estación y se baja hasta su fila.
  if (!state.jumped && hashStation() && openDetail(hashStation(), { scroll: false })) {
    state.jumped = true;
    jumpTo(() => rowOf(hashStation()));
  }
}

function hashStation() {
  const m = location.hash.match(/^#e-(.+)$/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (_) { return null; }
}

// Un enlace a una parte que se arma con los datos (rios.html#poechos, rios.html#g-chira) no encuentra su
// destino al abrir la página: se baja hasta él con el primer dibujo, y solo entonces. Un ancla mal escrita
// se ignora.
function jumpToHash() {
  if (state.jumped) return;
  state.jumped = true;
  if (location.hash.length < 2) return;
  jumpTo(() => { try { return document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (_) { return null; } });
}

// Baja hasta el elemento que da find(). El primer dibujo puede salir de la copia guardada en el teléfono,
// antes de que termine de cargar la página: con los datos de la red, con la letra del sitio y al terminar la
// carga se vuelve a bajar hasta él, salvo que la persona ya se haya movido (rejump).
function jumpTo(find) {
  const el = find();
  if (!el) return;
  if (el.tagName === "DETAILS") el.open = true;
  el.scrollIntoView({ block: "start" });
  state.jumpFind = find;
  state.jumpY = scrollY;
  if (document.fonts) document.fonts.ready.then(rejump);
  if (document.readyState !== "complete") addEventListener("load", rejump, { once: true });
}

function rejump() {
  const el = state.jumpFind && scrollY === state.jumpY ? state.jumpFind() : null;
  if (!el) return;
  el.scrollIntoView({ block: "start" });
  state.jumpY = scrollY;
}

// ---------- Lluvia, reservorios y PECHP ----------

function barRows(items) {
  const max = Math.max(...items.map((i) => i.value), 1e-9);
  return items.map((i) => `<tr><th scope="row">${esc(i.name)}${i.note ? `<span class="cell-note">${esc(i.note)}</span>` : ""}</th>
      <td class="bar-cell"><span class="bar${i.flag ? " flag" : ""}" style="width:${Math.max(1, Math.round(100 * i.value / (i.max || max)))}%"></span></td>
      <td class="r num strong">${i.text}</td></tr>`).join("");
}

// Lluvia de la última hora en la parte alta de los ríos: la oración del resumen y la tabla, con la intensidad
// de cada estación (escala de AEMET; SENAMHI no publica una por hora).
function rainNowFacts(data) {
  const rows = data.rain_now || [];
  const fresh = rows.filter((r) => r.last_hour_mm !== null && r.time_local && !isStale(r.time_local, data));
  const top = fresh.length ? fresh.reduce((a, r) => (r.last_hour_mm > a.last_hour_mm ? r : a)) : null;
  return { rows, fresh, top, wet: fresh.filter((r) => r.last_hour_mm > 0) };
}

// «Lluvia débil en la sierra: 1,3 mm en Hualcuy (cuenca del Chira), a las 13:00. Llovió en 2 de las 8
// estaciones.» HTML.
function rainNowSentence(data) {
  const { rows, fresh, top, wet } = rainNowFacts(data);
  const mm = (v) => `${num(v, 1)}${NBSP}mm`;
  if (!rows.length) return "Sin datos de lluvia por hora de las estaciones de la sierra.";
  if (!top) {
    const last = rows.filter((r) => r.last_hour_mm !== null && r.time_local).map((r) => r.time_local).sort().pop();
    return `Sin dato reciente de las estaciones de la sierra${last ? `: el último es del ${dayHour(last)}` : ""}.`;
  }
  const hours = listJoin([...new Set(fresh.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
  const of = fresh.length === rows.length ? `las ${COUNT_WORD[rows.length] || rows.length} estaciones` : `${fresh.length} de las ${rows.length} estaciones`;
  if (top.last_hour_mm === 0) return `No llovió en ${of} de la sierra (datos de ${hours}).`;
  const among = fresh.length === rows.length ? of : `las ${fresh.length} con dato reciente`;
  return `Lluvia ${rainIntensity(top.last_hour_mm)} en la sierra: la mayor, ${mm(top.last_hour_mm)} en ${esc(top.name)}, cuenca del ${esc(top.basin)}, a las ${hour(top.time_local)}. Llovió en ${wet.length} de ${among}.`;
}

function renderRainNow(data) {
  const { rows } = rainNowFacts(data);
  if (!rows.length) { $("rain-now").innerHTML = ""; return; }
  const mm = (v) => `${num(v, 1)}${NBSP}mm`;
  // La columna de 24 horas solo aparece si alguna estación tiene datos suficientes.
  const sum = (r) => (r.sum_24h_mm === null || r.hours_24h < 20 ? null : r.sum_24h_mm);
  const with24 = rows.some((r) => sum(r) !== null);
  const when = (r) => (!r.time_local ? "sin dato" : isStale(r.time_local, data) ? `sin dato reciente, último: ${dayHour(r.time_local)}` : `a las ${hour(r.time_local)}`);
  const cell = (r) => {
    if (r.last_hour_mm === null || !r.time_local || isStale(r.time_local, data)) return `<span class="muted">sin dato</span>`;
    const word = rainIntensity(r.last_hour_mm);
    return `<span class="strong">${mm(r.last_hour_mm)}</span>${word ? `<span class="cell-note">${word}</span>` : ""}`;
  };
  // Primero las que llovieron, de mayor a menor; después las demás, en el orden de la lista.
  const sorted = rows.slice().sort((a, b) => (b.last_hour_mm || 0) - (a.last_hour_mm || 0));
  // La oración va en el resumen de arriba; aquí, la tabla.
  $("rain-now").innerHTML = `<h2 class="spaced">Última hora en la sierra</h2>
    <div class="table-wrap"><table class="rain-now"><thead><tr><th scope="col">Estación</th><th scope="col" class="r">Última hora</th>${with24 ? `<th scope="col" class="r">24 horas</th>` : ""}</tr></thead><tbody>${
      sorted.map((r) => `<tr><th scope="row">${esc(r.name)}<span class="cell-note">Cuenca del ${esc(r.basin)} · ${when(r)}</span></th><td class="r num">${cell(r)}</td>${with24 ? `<td class="r num">${sum(r) === null ? `<span class="muted">—</span>` : mm(sum(r))}</td>` : ""}</tr>`).join("")
    }</tbody></table></div>
    <p class="small muted">Intensidad con la escala de <a href="${RAIN_INTENSITY_SOURCE}" rel="noopener">AEMET</a>, porque SENAMHI no publica una por hora: débil, hasta 2${NBSP}mm en una hora; moderada, hasta 15; fuerte, hasta 30; muy fuerte, hasta 60; torrencial, más de 60.${with24 ? " La columna de 24 horas queda vacía si faltan horas." : ""} Son datos provisionales de estaciones automáticas.</p>
    <p class="small muted">La lluvia de la sierra llega al río horas después (<a href="rio.html">cómo funciona el río</a>).</p>`;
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

// SENAMHI publica estaciones sin nombre como «NN» (códigos SPM00001 y SPM00002): no se muestran como «Nn».
const unnamed = (text) => /^(NN|N\.N\.?|S\/N|)$/.test(plain(text));

// Nombre, distrito y, si hace falta, cómo distinguir una estación de la lluvia diaria. Dos estaciones con el
// mismo nombre (Chulucanas 105070 y 472F6540) se distinguen por su código; la que está en la lluvia de cada
// hora (rain_now: estaciones automáticas del catálogo de SENAMHI) se rotula además «automática».
// Devuelve { name, district, id }.
function rainLabel(s, nice, repeated, automatic) {
  const name = unnamed(s.name) ? "Sin nombre" : nice(s.name);
  const district = unnamed(s.district) ? "" : nice(s.district);
  const id = unnamed(s.name) ? `SENAMHI no publica su nombre · código ${s.code}`
    : repeated.has(name) ? `${automatic.has(String(s.code)) ? "automática · " : ""}código ${s.code}` : "";
  return { name, district, id };
}

// «SENAMHI publicó la lluvia del 9 dic de 13 estaciones. Consulta del observatorio: 10 dic, 07:34.» Con un
// latest.json anterior a la hora de consulta (fetched_at_utc), solo el número. HTML.
function rainDaySource(day, unique) {
  const n = day.reporting || day.stations.length;
  const twice = n - unique.length;
  let text = `SENAMHI publicó la lluvia del ${dateLabel(day.date)} de ${n === 1 ? "1 estación" : `${n} estaciones`}${twice > 0 ? ` (${twice === 1 ? "una viene" : `${twice} vienen`} dos veces con las mismas coordenadas; aquí va una vez)` : ""}.`;
  if (day.fetched_at_utc) text += ` Consulta del observatorio: ${dayHour(day.fetched_at_utc)}. Hasta las 12:00 el observatorio la vuelve a consultar en cada actualización y se queda con la lista con más estaciones.`;
  return `<p class="small muted">${text}</p>`;
}

// Lluvia diaria sin estaciones repetidas: SENAMHI publica algunas dos veces con las mismas coordenadas
// (MORROPON y MORROPON-2): queda una sola, la de mayor lluvia (la lista viene ordenada de mayor a menor).
// null si no hay datos.
function rainDayList(data) {
  const day = data.rain_day;
  if (!day || !(day.stations || []).length) return null;
  const seen = new Set();
  const unique = day.stations.filter((s) => {
    const key = String(s.code).split("_").slice(0, 2).join("_");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { day, unique };
}

// «un día extremadamente lluvioso para esa estación, según SENAMHI (solo 1 de cada 100 días con lluvia allí
// llega a tanto)» o «sin calificación de SENAMHI».
function rainClassWords(c) {
  return c.level ? `un ${c.label.toLowerCase()} para esa estación, según SENAMHI (${rainClassMeaning(c)})` : "sin calificación de SENAMHI";
}

// Resumen de arriba: el día completo y la última hora, cada uno con su periodo, como lo dicen los servicios
// de lluvia (EA, BoM, AEMET). HTML.
function rainSummaryHtml(data, list) {
  const parts = [];
  if (!list) parts.push(["Lluvia del último día", "Sin datos de lluvia diaria de SENAMHI en la última consulta."]);
  else {
    const { day, unique } = list;
    const when = dateLabel(day.date);
    const cfg = rainZones();
    const nice = nameFixer(cfg.names);
    const place = (s) => `${esc(nice(s.name))}${s.district && plain(s.district) !== plain(s.name) ? ` (${esc(nice(s.district))})` : ""}`;
    let text;
    if (!(unique[0].value_mm > 0)) text = `No llovió en ninguna de las ${unique.length} estaciones de SENAMHI en Piura.`;
    else {
      const top = unique[0];
      text = `La mayor lluvia fue de ${num(top.value_mm, 1)}${NBSP}mm en ${place(top)}: ${rainClassWords(rainClass(top))}.`;
      const rated = unique.filter((s) => (rainClass(s) || {}).level > 0).length;
      if (rated > 1) text += ` ${rated} de ${unique.length} estaciones tuvieron un día lluvioso o más.`;
      // La ciudad y el Bajo Piura van siempre: la lluvia sobre ellos inunda aunque el río esté normal.
      const city = cfg.zones.find((z) => z.id === "ciudad-bajo-piura");
      if (city) {
        const here = unique.filter((s) => zoneOf(s, cfg) === city);
        const wet = here.filter((s) => s.value_mm > 0);
        if (!here.length) text += ` De la ciudad y el Bajo Piura, SENAMHI no publicó dato.`;
        else if (!wet.length) text += ` En la ciudad y el Bajo Piura no llovió.`;
        else if (wet[0] !== top) text += ` En la ciudad y el Bajo Piura, la mayor fue de ${num(wet[0].value_mm, 1)}${NBSP}mm en ${place(wet[0])} (${rainClass(wet[0]).level ? rainClass(wet[0]).label.toLowerCase() : "sin calificación"}).`;
      }
    }
    parts.push([`Día completo, ${when}`, text]);
  }
  parts.push(["Última hora", rainNowSentence(data)]);
  return `<div class="rain-summary">${parts.map(([head, text]) => `<p><strong>${head}.</strong> ${text}</p>`).join("")}</div>`;
}

// Leyenda de la calificación de SENAMHI, de la más alta a la más baja. HTML.
function rainKeyHtml() {
  const items = RAIN_CLASSES.slice().reverse().map((c) => `<li><span class="rain-swatch ${c.cls}" aria-hidden="true"></span><span><strong>${c.label}:</strong> ${
    c.level ? `${rainClassMeaning(c)}.` : "menos que eso; puede ser poca lluvia o la común allí."}</span></li>`).join("");
  return `<ul class="rain-key" aria-label="Calificación de SENAMHI">${items}</ul>`;
}

function renderRain(data) {
  const list = rainDayList(data);
  if ($("rain-summary")) $("rain-summary").innerHTML = rainSummaryHtml(data, list);
  renderRainNow(data);
  if (!list) {
    $("rain-body").innerHTML = `<h2 class="spaced">Lluvia del último día</h2><p class="muted">Sin datos de lluvia diaria en la última consulta.</p>`;
    return;
  }
  const { day, unique } = list;
  if (!(unique[0].value_mm > 0)) {
    $("rain-body").innerHTML = `<h2 class="spaced">Lluvia del ${dateLabel(day.date)}</h2>
      <p>No llovió en ninguna de las ${unique.length} estaciones de SENAMHI en Piura.</p>${rainDaySource(day, unique)}`;
    return;
  }
  const cfg = rainZones();
  const other = { id: "otras", title: cfg.other.title || "Otras estaciones", meaning: cfg.other.meaning || "" };
  const groups = [...cfg.zones, other].map((z) => ({ z, items: [] }));
  for (const s of unique) groups.find((g) => g.z === (zoneOf(s, cfg) || other)).items.push(s);
  const nice = nameFixer(cfg.names);
  const repeated = new Set(unique.filter((s) => !unnamed(s.name)).map((s) => nice(s.name)).filter((n, i, all) => all.indexOf(n) !== i));
  const automatic = new Set((data.rain_now || []).map((r) => String(r.code)));
  const label = (s) => rainLabel(s, nice, repeated, automatic);
  // En las barras, el distrito solo si no es el nombre de la estación; en la lista completa, siempre.
  const notes = (s, all) => {
    const l = label(s);
    return [all || plain(l.district) !== plain(l.name) ? l.district : "", l.id].filter(Boolean).join(" · ");
  };
  const max = Math.max(...unique.map((s) => s.value_mm), 1e-9);
  // Cada estación: nombre y milímetros, una barra a todo el ancho del color de su calificación y, si tiene, la
  // calificación en palabras (la barra no dice nada sola).
  const row = (s) => {
    const c = rainClass(s);
    const note = notes(s, false);
    return `<li><p class="rl-head"><span class="rl-name">${esc(label(s).name)}${note ? `<span class="cell-note">${esc(note)}</span>` : ""}</span><span class="rl-val num">${num(s.value_mm, 1)}${NBSP}mm</span></p>
      <span class="rl-bar" aria-hidden="true"><span class="bar ${c.cls}" style="width:${Math.max(1, Math.round(100 * s.value_mm / max))}%"></span></span>
      ${c.level ? `<p class="rl-class">${c.label}</p>` : ""}</li>`;
  };
  const SHOWN = 5;
  const when = dateLabel(day.date);
  const zone = ({ z, items }) => {
    const wet = items.filter((s) => s.value_mm > 0);
    const rest = [[wet.length - Math.min(wet.length, SHOWN), "con menos lluvia"], [items.length - wet.length, "sin lluvia"]]
      .filter(([n]) => n > 0).map(([n, what], i) => `${n}${i ? "" : n === 1 ? " estación" : " estaciones"} ${what}`);
    // Una zona sin estaciones en la lista del día no desaparece: se dice que SENAMHI no dio dato para ella.
    const body = !items.length ? `<p class="small strong">Sin dato de SENAMHI para esta zona el ${when}.</p>`
      : wet.length
        ? `<ul class="rain-list">${wet.slice(0, SHOWN).map(row).join("")}</ul>${
          rest.length ? `<p class="small muted">Además, ${listJoin(rest)} (en la lista completa, abajo).</p>` : ""}`
        : `<p class="small strong">No llovió en ${items.length === 1 ? "su estación" : `sus ${COUNT_WORD[items.length] || items.length} estaciones`}.</p>`;
    return `<section class="rain-zone" aria-labelledby="z-${esc(z.id)}"><h3 id="z-${esc(z.id)}">${esc(z.title)}</h3>
      ${z.meaning ? `<p class="zone-meaning">${esc(z.meaning)}</p>` : ""}${body}</section>`;
  };
  // Las zonas de rain_zones.yml van siempre; «Otras estaciones», solo si tiene alguna.
  const shown = groups.filter((g) => g.z !== other || g.items.length);
  const classOf = (s) => { const c = rainClass(s); return c ? (c.level ? c.label : "—") : "No llovió"; };
  $("rain-body").innerHTML = `<h2 class="spaced">Lluvia del ${when}, por zona</h2>
    <p>Total del día en ${unique.length} estaciones de SENAMHI en Piura, agrupadas según a dónde va el agua y, en cada zona, de mayor a menor. 1${NBSP}mm es 1 litro de agua por metro cuadrado.</p>
    <h3 class="rain-key-title">¿Fue mucha lluvia?</h3>
    <p class="small">Depende del lugar. SENAMHI compara la lluvia del día con los días con lluvia de esa misma estación:</p>
    ${rainKeyHtml()}
    <p class="small muted">Por eso los milímetros no se comparan de una estación a otra: el 30 nov, 6,2${NBSP}mm en Bernal (Sechura) fueron un día extremadamente lluvioso; el 1 dic, 24${NBSP}mm en Santo Domingo fueron un día muy lluvioso. Fuente: <a href="${RAIN_CLASS_SOURCE}" rel="noopener">SENAMHI, Nota Técnica 001-SENAMHI-DGM-2014</a> (percentiles 90, 95 y 99).</p>
    <div class="rain-zones">${shown.map(zone).join("")}</div>
    ${repeated.size ? `<p class="small muted">Las estaciones con el mismo nombre son estaciones distintas de SENAMHI: se distinguen por su código. «Automática» es la que también da la lluvia de cada hora.</p>` : ""}
    <details class="table"><summary><span>Ver las ${unique.length} estaciones, de mayor a menor</span></summary>
      <div class="table-scroll"><table><thead><tr><th scope="col">Estación</th><th scope="col">Zona</th><th scope="col" class="r">Lluvia</th><th scope="col">Calificación de SENAMHI</th></tr></thead><tbody>${
        unique.map((s) => `<tr><th scope="row">${esc(label(s).name)}<span class="cell-note">${esc(notes(s, true))}</span></th><td>${esc((zoneOf(s, cfg) || other).title)}</td><td class="r num">${num(s.value_mm, 1)}${NBSP}mm</td><td>${esc(classOf(s))}</td></tr>`).join("")
      }</tbody></table></div>
    </details>
    ${rainDaySource(day, unique)}`;
}

function renderReservoirs(data) {
  const items = data.reservoirs.map((r) => ({ name: r.name, note: `Cuenca del ${r.basin} · ${dateLabel(r.date).replace(" ", NBSP)}`, value: r.pct, max: 100, text: `${num(r.pct, 1)}${NBSP}%` }));
  const r = data.pechp && data.pechp.rows.length ? data.pechp : null;
  // Si el último informe publicado es de días anteriores, se dice antes de los datos: los caudales
  // pueden ser mucho más altos o más bajos que los de SENAMHI de hoy.
  const days = r ? Math.round((Date.parse(data.generated_at_local.slice(0, 10)) - Date.parse(r.date)) / 86400000) : 0;
  const age = days >= 1
    ? `<p class="small"><strong>El informe es de hace ${days === 1 ? "1 día" : days + " días"}.</strong> Los caudales de SENAMHI de la tabla de arriba son más recientes.</p>`
    : "";

  $("res-body").innerHTML = items.length
    ? `<h4>Llenado de los reservorios</h4><table class="bars fill"><tbody>${barRows(items)}</tbody></table>
      <p class="small muted">Fuente: SENAMHI. Los dos reservorios están en la cuenca del Chira.</p>`
    : `<p class="muted">Sin datos de reservorios.</p>`;

  // Del informe del PECHP, solo lo que no da SENAMHI: lo que suelta Poechos, lo que guarda y el Chira
  // en la presa Sullana. Los caudales del Chira según SENAMHI están en la tabla de arriba.
  const row = (re) => (r ? r.rows.find((x) => re.test(x.label) && x.at_07h !== null) : null);
  const out = row(/descarga total/i), stored = row(/volumen almacenado/i), sullana = row(/presa Sullana/i);
  const facts = [
    // Si la descarga de las 07:00 fue la más alta de las 24 horas, se dice así y no se repite la cifra.
    out && `<strong>Poechos descargaba ${val(out.at_07h, out.unit)} al río Chira.</strong>${out.max_24h === null ? ""
      : out.max_24h === out.at_07h ? " Fue la descarga más alta de las 24 horas del informe."
      : ` En las 24 horas del informe, la descarga más alta fue de ${val(out.max_24h, out.unit)}.`}`,
    stored && `Poechos guardaba ${num(stored.at_07h, 1)} millones de m³ de agua.`,
    sullana && `El Chira pasaba por la presa Sullana con ${val(sullana.at_07h, sullana.unit)}${sullana.max_24h !== null ? ` (máximo de las 24 horas: ${val(sullana.max_24h, sullana.unit)})` : ""}.`,
  ].filter(Boolean);
  $("pechp").innerHTML = r && facts.length
    ? `<h4>Poechos y el río Chira, según el PECHP</h4>
      <p>Informe diario del ${dateLabel(r.date)}, con la lectura de las 07:00:</p>${age}
      <ul class="fact-list">${facts.map((f) => `<li>${f}</li>`).join("")}</ul>
      <p class="small muted">Proyecto Especial Chira-Piura (PECHP), del Gobierno Regional Piura. <a href="${safeUrl(r.url)}" rel="noopener">Ver el informe del PECHP</a>.</p>`
    : "";
}

// ---------- Carga ----------

// Cada página lleva solo algunas secciones: se dibuja lo que existe en ella.
function drawCharts() {
  if ($("cards")) renderFlow(state.data);
  if ($("chart")) renderDetail();
}

// Al rehacer Gráficos por río con datos nuevos (o la copia guardada y después los de la red), lo que se ve
// arriba en la pantalla queda en su lugar: el elemento reconocible más cerca del borde de arriba y su
// distancia a él. Sin esto, la página se corría cientos de píxeles al rehacer la lista.
function screenAnchor() {
  const key = (el) => (el.id ? `#${el.id}` : `${el.tagName === "TR" ? "tr" : "mini"}:${el.dataset.code}`);
  let best = null;
  for (const el of document.querySelectorAll("#cards [id], #cards tr[data-code], #cards .mini[data-code]")) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight || !r.height) continue;
    if (!best || Math.abs(r.top) < Math.abs(best.top)) best = { key: key(el), top: r.top };
  }
  return best;
}

function keepAnchor(a) {
  const [kind, code] = a.key.split(":");
  const el = a.key.startsWith("#") ? $(a.key.slice(1)) : kind === "tr" ? rowOf(code) : [...document.querySelectorAll("#cards .mini[data-code]")].find((x) => x.dataset.code === code);
  if (el) scrollBy(0, el.getBoundingClientRect().top - a.top);
}

function render(data, fromCache) {
  const atJump = !!state.jumpFind && scrollY === state.jumpY;
  const anchor = !atJump && $("cards") && $("cards").childElementCount ? screenAnchor() : null;
  // Las secciones se muestran antes de dibujar los gráficos, que necesitan su ancho real.
  for (const id of ["bajo", "bajo-more", "warnings", "rivers"]) if ($(id)) $(id).hidden = false;
  renderHeader(data, fromCache);
  if ($("rain-notice")) $("rain-notice").innerHTML = rainNoticeHtml(data);
  if ($("bajo-city")) renderBajo(data);
  if ($("hydro-warnings")) renderWarnings(data);
  if ($("cards")) { renderStations(data); renderFlow(data); }
  if ($("rain-body")) renderRain(data);
  if ($("res-body")) renderReservoirs(data);
  // Se baja a un ancla solo con todo dibujado, también la tarjeta de Poechos: si no, el destino se corría.
  if ($("cards")) setupDetail();
  if (anchor) keepAnchor(anchor);
  if (atJump) { state.jumpY = scrollY; rejump(); }
  jumpToHash();
}

// Sin datos ni copia guardada: la línea de la hora queda vacía y el recuadro de arriba lo dice.
function failed() {
  document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; });
  if (!$("stale")) return;
  $("stale").hidden = false;
  $("stale").innerHTML = `${icon("circle-alert")}<span>No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span>`;
}

let resizeTimer;
let lastWidth = innerWidth;
window.addEventListener("resize", () => {
  if (innerWidth === lastWidth) return;
  lastWidth = innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => state.data && drawCharts(), 200);
});
window.addEventListener("hashchange", () => {
  if (state.data && $("cards") && hashStation() && openDetail(hashStation(), { scroll: false })) {
    rowOf(hashStation()).scrollIntoView({ block: "start" });
  }
});
// Mientras llega el primer dato, la línea de la hora de la barra superior lo dice.
document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
startData({ render, failed });
