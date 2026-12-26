"use strict";

// Páginas con datos: Gráficos por río (rios.html), Bajo Piura, Avisos y Poechos. La portada usa principal.js; Lluvia,
// lluvia.js.
// Las reglas del dato (al día, viejo, plazo de 24 h, avisos, llegada a la ciudad) y el formato están en
// comun.js, que se carga antes. Todo viene de data/latest.json; aquí no hay valores ni umbrales fijos.

const SMOOTH = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

Object.assign(state, { selected: null, modes: { piura: "72", chira: "72" }, river: null, season: null, jumped: false });

function trendCell(t, unit) {
  if (!t || !t.label) return "sin dato";
  const ref = t.delta_6h !== null ? `${signed(t.delta_6h, unit)} en 6 h${trendRecent({ trend: t, unit })}` : t.delta_3h !== null ? `${signed(t.delta_3h, unit)} en 3 h` : "";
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
// hidrograma de la portada (yTop en principal.js); con yTop, de 0 a yTop (las tiras de Gráficos por río, D72).
// Devuelve los umbrales que quedaron fuera de la escala.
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
  if (o.yTop > 0) {
    hi = o.yTop;
  } else {
    const next = limits.map((k) => th[k]).find((v) => v > vmax);
    if (next !== undefined && (vmax <= 0 || next <= vmax * 3)) hi = next;
    if (!(hi > 0)) hi = 1;
    hi *= 1.12;
  }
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
    // El comienzo de cada mes del eje (medianoche de Lima, 05:00 UTC), haya o no dato ese día: con meses sin dato, el
    // rótulo iba al primer día con dato y pisaba al siguiente («Oct» y «Nov» juntos). Uno que pisaría al anterior no va.
    const first = new Date(o.tMin);
    let lastEnd = -Infinity;
    for (let k = 1; ; k++) {
      const t = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + k, 1, 5);
      if (t > o.tMax) break;
      const month = monthFmt.format(t).replace(".", "");
      const xt = x(t);
      xAxis += `<line class="tick" x1="${xt.toFixed(1)}" x2="${xt.toFixed(1)}" y1="${m.t}" y2="${yBase}"/>`;
      if (xLabels && xt + 4 > lastEnd + 6 && x1 - xt >= textWidth(month) + 6) {
        xAxis += `<text x="${(xt + 4).toFixed(1)}" y="${H - 9}">${month}</text>`;
        lastEnd = xt + 4 + textWidth(month);
      }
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

// Lo que viene de aguas arriba: una tarjeta por estación (upstreamCard), con la hora en el encabezado si es la misma
// para las dos («Viene de aguas arriba · dato de las 08:00», como en la tarjeta de la ciudad). Las notas de cada estación
// y la aclaración de la hora de llegada van aparte (#bajo-notes, upstreamNotesHtml), fuera del mapa.
function renderUpstream(by, data) {
  const list = UPSTREAM.map((c) => by[c]).filter(Boolean);
  const shared = upstreamTime(list, data);
  $("h-up").innerHTML = `Viene de aguas arriba${shared ? `<span class="bp-sep"> · </span><span class="bp-up-t">dato ${ofTime(shared)}</span>` : ""}`;
  $("bajo-up").innerHTML = list.map((s) => upstreamCard(s, data, !shared)).join("");
  const box = $("bajo-notes");
  box.innerHTML = upstreamNotesHtml(list, data);
  box.hidden = !box.innerHTML;
}

function renderBajo(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  // Arriba, el veredicto: si viene una crecida por el río y si rige un aviso de lluvias (bajoVerdict, comun.js).
  const sum = $("bajo-sum");
  if (sum) {
    sum.innerHTML = bajoVerdict(data);
    sum.hidden = false;
  }
  // El río en la ciudad: es la última medición antes del Bajo Piura.
  $("bajo-city").innerHTML = cityCard(by[CITY], data);
  if ($("bajo-up")) renderUpstream(by, data);
  renderBajoMap(data);
  // D79: con #pueblo=, el mapa a la vista otra vez: los datos cambian el alto de lo que va antes y lo corrían hacia abajo.
  if (/^#pueblo=/.test(location.hash) && !state.townShown) {
    state.townShown = true;
    const fig = document.querySelector(".bp-map");
    if (fig) fig.scrollIntoView({ block: "start" });
  }
}

// La parte del dibujo que se ve sale de style.css (--vbx y --vbw de .bp-mapcol, que dan la proporción de la caja):
// recortada al oeste en la computadora y entera hasta 600 px, donde los nombres van más grandes.
function fitView(svg) {
  const cs = getComputedStyle(svg.closest(".bp-mapwrap") || svg);
  const x = parseFloat(cs.getPropertyValue("--vbx")), w = parseFloat(cs.getPropertyValue("--vbw"));
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (!vb || !(x >= 0) || !(w > 0) || (vb.x === x && vb.width === w)) return;
  vb.x = x;
  vb.width = w;
}

// Puente Eguiguren sobre el esquema (site/_inc/mapa-bajo.svg): el tramo de la ciudad y el punto con el color de su
// estado (toneOf: gris sin estado), el punto en su lugar según la proyección del dibujo y, a su izquierda (para no
// tapar «Puente Eguiguren»), la píldora con el caudal; en amarillo, naranja o rojo, con la etiqueta del estado
// debajo (alertBadge). Un último dato en color va con borde punteado (D49).
function renderBajoMap(data) {
  const svg = document.querySelector(".bajo-map");
  const st = $("bajo-station"), pill = $("bajo-val");
  if (!svg || !st) return;
  fitView(svg);
  const s = data.stations.find((x) => x.code === CITY);
  const tone = s ? toneOf(s, data) : "none";
  const old = !!s && isOldAlert(s, data);
  if ($("bajo-reach")) $("bajo-reach").setAttribute("data-tone", tone);
  st.setAttribute("data-tone", tone);
  st.classList.toggle("old", old);
  if (!s || typeof s.lat !== "number" || typeof s.lon !== "number") {
    if (pill) pill.hidden = true;
    return;
  }
  const { lon0, lat0, kx, ky } = svg.dataset;
  const x = (s.lon - lon0) * kx, y = (lat0 - s.lat) * ky;
  st.querySelectorAll("circle").forEach((c) => { c.setAttribute("cx", x.toFixed(1)); c.setAttribute("cy", y.toFixed(1)); });
  if (!pill) return;
  pill.hidden = s.value === null;
  if (s.value === null) return;
  // Sin dato al día, el último valor con borde punteado; su hora la dice la tarjeta de la ciudad (con la hora, la
  // píldora quedaba debajo de las tarjetas de aguas arriba).
  const badge = alertBadge(s, data);
  pill.innerHTML = `<span>${val(s.value, s.unit)}</span>${badge}`;
  pill.dataset.tone = tone;
  pill.classList.toggle("old", !isLive(s, data));
  pill.classList.toggle("alert", !!badge);
  const vb = svg.viewBox.baseVal;
  pill.style.right = `${((vb.x + vb.width - x + 12) / vb.width * 100).toFixed(2)}%`;
  pill.style.top = `${((y - vb.y) / vb.height * 100).toFixed(2)}%`;
}

// Fichas de los pueblos del esquema: qué pasó en 2017 y 2023, con su fuente. Los hechos vienen de
// pipeline/config/bajo_pueblos.yml (hechos de data/impactos.json), que build_site.py inserta en la página (#bajo-pueblos).
// Un pueblo sin hecho en el archivo pide que escriba quien sepa, con el enlace de «Escribir al autor» del pie
// (cfg.write, que build_site.py toma de site/_inc/footer.html).
function townHtml(name, cfg) {
  const town = (cfg.towns || []).find((t) => t.name === name);
  if (town && town.facts && town.facts.length) {
    return `<strong>${esc(name)}.</strong> ${town.facts.map((f) => `${esc(f.year)}: ${esc(f.text)} (<a href="${safeUrl(f.url)}" rel="noopener">${esc(f.source)}</a>).`).join(" ")}`;
  }
  const ask = cfg.write && cfg.ask ? ` <a href="${safeUrl(cfg.write)}" rel="noopener">${esc(cfg.ask)}</a>.` : "";
  return `<strong>${esc(name)}.</strong> ${esc(cfg.none)}${ask}`;
}

// Dónde va la ficha de un pueblo en la computadora, en px desde la esquina del mapa. Nunca hacia arriba: primero
// abajo a la izquierda (hacia el mar), luego a la izquierda y luego abajo, sin salirse del mapa, sin tapar el pueblo
// ni nada de avoid (las tarjetas de aguas arriba y la píldora de la ciudad). Si ninguna cabe así, se prueban en el
// mismo orden justo debajo de lo que tapaban. fig: {w, h}; town: {x, y} (centro del punto) y box: {l, t, r, b}
// (punto y nombre); tip: {w, h}; avoid: [{l, t, r, b}]. Devuelve {left, top, side}.
function tipSpot(fig, town, tip, avoid = []) {
  const PAD = 4, GAP = 6;
  const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const at = (l, t) => ({ l, t, r: l + tip.w, b: t + tip.h });
  const own = { l: town.box.l - 2, t: town.box.t - 2, r: town.box.r + 2, b: town.box.b + 2 };
  const ok = (c) => c.l >= PAD && c.t >= PAD && c.r <= fig.w - PAD && c.b <= fig.h - PAD && !hit(c, own) && !avoid.some((a) => hit(c, a));
  const clampX = (l) => Math.max(PAD, Math.min(l, fig.w - PAD - tip.w));
  const below = town.box.b + GAP;
  const options = [
    ["abajo-izquierda", clampX(town.x + 12 - tip.w), below],
    // A la izquierda del pueblo, desde un poco arriba del punto hacia abajo.
    ["izquierda", town.box.l - GAP - tip.w, Math.max(PAD, town.y - 16)],
    ["abajo", clampX(town.x - tip.w / 2), below],
  ];
  for (const [side, l, t] of options) if (ok(at(l, t))) return { left: l, top: t, side };
  for (const [side, l, t] of options) {
    let c = at(l, t);
    for (let i = 0; i < avoid.length; i++) {
      const over = avoid.filter((a) => hit(c, a));
      if (!over.length) break;
      c = at(l, Math.max(...over.map((a) => a.b)) + GAP);
    }
    if (ok(c)) return { left: c.l, top: c.t, side };
  }
  // No debería pasar (los pueblos están en la mitad de arriba del mapa): debajo, sin salirse del mapa.
  const [, l, t] = options[2];
  return { left: l, top: Math.max(PAD, Math.min(t, fig.h - PAD - tip.h)), side: "abajo" };
}

// Se abren al pasar el mouse, con un toque, al llegar con Tab o con Enter o Espacio, y se cierran con Escape (el
// foco vuelve al pueblo) o tocando fuera. En la computadora, junto al pueblo (tipSpot); en el celular y la tableta,
// debajo del mapa. Cumple WCAG 1.4.13: se puede pasar el mouse del pueblo a la ficha sin que se cierre, se cierra
// con Escape y no se va sola mientras el mouse o el foco estén en ella.
function setupTowns() {
  let cfg = null;
  try { cfg = JSON.parse($("bajo-pueblos").textContent); } catch (_) { return; }
  const svg = document.querySelector(".bajo-map"), fig = document.querySelector(".bp-map");
  const tip = $("bp-tip"), tipM = $("bp-tip-m");
  const towns = svg ? [...svg.querySelectorAll(".m-town-g[data-name]")] : [];
  if (!cfg || !fig || !tip || !tipM || !towns.length) return;
  // Con botones adentro, el dibujo deja de ser una sola imagen para los lectores de pantalla: es un grupo con su
  // nombre y su descripción, y los rótulos que no son botones van ocultos (build_map.py).
  svg.setAttribute("role", "group");
  const narrow = matchMedia("(max-width: 899px)");
  const box = () => (narrow.matches ? tipM : tip);
  // pinned: abierta con un clic, un toque o Enter; byKey: abierta al llegar con Tab. En los dos casos, el mouse que
  // pasa no la cierra.
  let current = null, pinned = false, byKey = false, leaving = 0, entering = 0;
  // quiet: el foco vuelve al pueblo con Escape y no debe abrir la ficha otra vez.
  let quiet = false;

  // Área de toque y foco de cada pueblo: el rectángulo del punto y su nombre, con aire. Se rehace cuando cambia la
  // letra (al cargar Inter, hasta 600 px y desde 1440 px, donde los nombres son más grandes).
  const hits = () => towns.forEach((g) => {
    let r = g.querySelector(".m-hit");
    if (!r) {
      r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      r.setAttribute("class", "m-hit");
      g.insertBefore(r, g.firstChild);
    }
    const [c, t] = [g.querySelector("circle").getBBox(), g.querySelector("text").getBBox()];
    const x0 = Math.min(c.x, t.x), y0 = Math.min(c.y, t.y);
    const x1 = Math.max(c.x + c.width, t.x + t.width), y1 = Math.max(c.y + c.height, t.y + t.height);
    r.setAttribute("x", (x0 - 3).toFixed(1));
    r.setAttribute("y", (y0 - 3).toFixed(1));
    r.setAttribute("width", (x1 - x0 + 6).toFixed(1));
    r.setAttribute("height", (y1 - y0 + 6).toFixed(1));
    r.setAttribute("rx", "3");
  });
  hits();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(hits);
  for (const q of ["(max-width: 600px)", "(min-width: 1440px)"]) {
    const m = matchMedia(q);
    if (m.addEventListener) m.addEventListener("change", hits);
  }

  function close() {
    clearTimeout(leaving);
    clearTimeout(entering);
    tip.hidden = true;
    tipM.hidden = true;
    if (current) {
      current.classList.remove("on");
      current.setAttribute("aria-expanded", "false");
    }
    current = null;
    pinned = false;
    byKey = false;
  }
  function place(g) {
    const f = fig.getBoundingClientRect();
    const rel = (r) => ({ l: r.left - f.left, t: r.top - f.top, r: r.right - f.left, b: r.bottom - f.top });
    const dot = g.querySelector(".m-town").getBoundingClientRect();
    const town = { x: dot.left + dot.width / 2 - f.left, y: dot.top + dot.height / 2 - f.top, box: rel(g.getBoundingClientRect()) };
    // Lo que la ficha no tapa: las tarjetas de aguas arriba y la píldora del caudal de la ciudad.
    const avoid = [$("bajo-more"), $("bajo-val")].filter((el) => el && !el.hidden && el.offsetWidth).map((el) => rel(el.getBoundingClientRect()));
    const spot = tipSpot({ w: f.width, h: f.height }, town, { w: tip.offsetWidth, h: tip.offsetHeight }, avoid);
    tip.style.left = `${Math.round(spot.left)}px`;
    tip.style.top = `${Math.round(spot.top)}px`;
  }
  function open(g, pin, key = false) {
    clearTimeout(leaving);
    clearTimeout(entering);
    if (current && current !== g) {
      current.classList.remove("on");
      current.setAttribute("aria-expanded", "false");
    }
    current = g;
    pinned = pin;
    byKey = key;
    g.classList.add("on");
    g.setAttribute("aria-expanded", "true");
    const b = box();
    (b === tip ? tipM : tip).hidden = true;
    g.setAttribute("aria-controls", b.id);
    b.innerHTML = townHtml(g.dataset.name, cfg);
    b.hidden = false;
    if (b === tip) place(g);
    else if (pin) {
      // En el celular la ficha va debajo del mapa: se acerca a la vista solo si quedó fuera.
      const r = b.getBoundingClientRect();
      if (r.bottom > innerHeight || r.top < 0) b.scrollIntoView({ block: "nearest", behavior: SMOOTH });
    }
  }
  // El mouse que sale del pueblo o de la ficha la cierra después de un momento, para poder pasar del pueblo a la
  // ficha y abrir su enlace; no si el foco está en la ficha.
  const leave = () => {
    clearTimeout(entering);
    if (pinned || byKey || tip.contains(document.activeElement)) return;
    clearTimeout(leaving);
    leaving = setTimeout(close, 400);
  };
  const keyFocus = (el) => { try { return el.matches(":focus-visible"); } catch (_) { return true; } };

  for (const g of towns) {
    g.setAttribute("tabindex", "0");
    g.setAttribute("role", "button");
    g.setAttribute("aria-label", `${g.dataset.name}: qué pasó en 2017 y 2023`);
    g.setAttribute("aria-expanded", "false");
    // El mouse abre la ficha al pasar; con otra abierta, después de un momento, porque puede ir de camino a ella.
    g.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse" || pinned) return;
      clearTimeout(entering);
      if (current === g) clearTimeout(leaving);
      else if (current && !byKey) entering = setTimeout(() => open(g, false), 150);
      else open(g, false);
    });
    g.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") leave(); });
    // El dedo y el clic la dejan abierta; otro clic la cierra.
    g.addEventListener("click", (e) => {
      e.stopPropagation();
      if (current === g && pinned) close();
      else open(g, true);
    });
    // Con el teclado: se abre al llegar con Tab; Enter o Espacio la cierran o la abren; Tab entra a sus enlaces.
    g.addEventListener("focus", () => { if (!quiet && current !== g && keyFocus(g)) open(g, false, true); });
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (current === g) close();
        else open(g, true, true);
      } else if (e.key === "Tab" && !e.shiftKey && current === g) {
        const link = box().querySelector("a");
        if (link) {
          e.preventDefault();
          link.focus();
        }
      }
    });
  }
  // Desde la ficha, Tab en su último enlace sigue con el pueblo siguiente y Mayúsculas+Tab en el primero vuelve al
  // pueblo (en la página, la ficha va después del dibujo).
  for (const b of [tip, tipM]) {
    b.addEventListener("keydown", (e) => {
      if (e.key !== "Tab" || !current) return;
      const links = [...b.querySelectorAll("a")], next = towns[towns.indexOf(current) + 1];
      if (e.shiftKey && e.target === links[0]) {
        e.preventDefault();
        current.focus();
      } else if (!e.shiftKey && e.target === links[links.length - 1] && next) {
        e.preventDefault();
        next.focus();
      }
    });
  }
  // El foco que pasa a otro pueblo o fuera de la ficha la cierra (con el teclado; un clic fuera, abajo).
  document.addEventListener("focusin", (e) => {
    if (current && e.target !== current && !tip.contains(e.target) && !tipM.contains(e.target)) close();
  });
  // Con el mouse sobre la ficha, no se cierra (para poder abrir su fuente o escribir al autor).
  tip.addEventListener("pointerenter", () => {
    clearTimeout(leaving);
    clearTimeout(entering);
  });
  tip.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") leave(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !current) return;
    const g = current;
    const inside = tip.contains(document.activeElement) || tipM.contains(document.activeElement);
    close();
    if (!inside) return;
    quiet = true;
    g.focus();
    quiet = false;
  });
  document.addEventListener("click", (e) => {
    if (current && !e.target.closest(".m-town-g") && !tip.contains(e.target) && !tipM.contains(e.target)) close();
  });
  if (narrow.addEventListener) narrow.addEventListener("change", close);
  $("bp-tap").hidden = false;
  // D79: bajo-piura.html#pueblo=Pedregal%20Grande abre la ficha de ese pueblo, resaltado (el enlace «Ver de cerca en el
  // mapa del Bajo Piura» de Mi zona), con el mapa a la vista.
  const fromHash = () => {
    const m = /^#pueblo=(.+)$/.exec(location.hash);
    if (!m) return;
    let name = "";
    try { name = decodeURIComponent(m[1]); } catch (_) { return; }
    const g = towns.find((t) => plain(t.dataset.name) === plain(name));
    if (!g) return;
    fig.scrollIntoView({ block: "start" });
    open(g, true);
  };
  fromHash();
  addEventListener("hashchange", fromHash);
}

// La animación del flujo del río se detiene cuando el esquema no está a la vista.
function setupFlow() {
  const fig = document.querySelector(".bp-map");
  if (!fig || !window.IntersectionObserver) return;
  new IntersectionObserver(([e]) => fig.classList.toggle("paused", !e.isIntersecting)).observe(fig);
}

function setupLowerPiura() {
  // La parte del dibujo que se ve (fitView): recortada en la computadora, entera hasta 600 px.
  const svg = document.querySelector(".bajo-map");
  if (svg) {
    fitView(svg);
    const phone = matchMedia("(max-width: 600px)");
    if (phone.addEventListener) phone.addEventListener("change", () => (state.data ? renderBajoMap(state.data) : fitView(svg)));
  }
  setupTowns();
  setupFlow();
  // En la computadora, la columna más corta (el riel o el mapa, según las preguntas abiertas) acompaña el
  // desplazamiento (stickShorter, comun.js; antes, solo el riel).
  stickShorter(document.querySelector(".bp-rail"), document.querySelector(".bp-mapcol"));
}

// ---------- Avisos ----------

// Aviso del tiempo: número, nivel, vigencia (warningPhase, contra el reloj), los lugares que consulta el observatorio
// en los que rige (points, si vienen en el dato) y el texto plegado. D80: en un aviso de lluvias, el nivel más alto que da
// a los distritos de Piura (warningPiuraLevel) y, si es otro, el del país, que es el del aviso. D81: un aviso de lluvias que
// rige o viene y puede marcar Piura lleva a lo que se recomienda ante lluvias en Qué hacer (con nivel 3 o 4 en Piura, a lo
// de ese nivel).
function weatherCard(w, data) {
  const phase = warningPhase(w);
  const when = phase === "proximo" ? `<strong>Próximo</strong> · del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}`
    : phase === "vencido" ? `<strong>Vencido</strong> · terminó el ${senamhiDate(w.end)}` : `Vigente hasta el ${senamhiDate(w.end)}`;
  const points = warningPoints([w]);
  // Un aviso vencido ya no está en los días del aviso por distrito, ni uno que reemplazó una actualización: van con el
  // nivel del aviso, dicho como del país.
  const by = (data.weather_warnings || []).find((x) => isRain(x.title) && updatedNumbers(x.title).includes(w.number));
  const rain = isRain(w.title) && phase !== "vencido" && !by;
  const p = rain ? warningPiuraLevel(w, data) : null;
  // D82: el nivel del país de un aviso de lluvias, con su número («nivel 3 (fuerte)»), como el de Piura.
  const inCountry = `${isRain(w.title) ? "en el país, " : ""}${w.level_code ? rainLevelText(w.level_code) : `nivel ${warningLevel(w.level)}`}`;
  const level = p === null ? inCountry : p >= 2 ? `en Piura, ${rainLevelText(p)}` : "sin distritos de Piura";
  const country = by ? `Lo reemplaza el aviso N.° ${esc(by.number)}.`
    : !rain ? ""
      : p === null ? "Aún falta su mapa por distrito: no se sabe qué nivel da a cada distrito de Piura."
        : p === 0 ? `Su mapa por distrito no marca ningún distrito de Piura. En el país llega a ${rainLevelText(w.level_code)}.`
          : w.level_code && w.level_code !== p ? `En el país llega a ${rainLevelText(w.level_code)}. En Piura, el nivel cambia de un distrito a otro: <a href="lluvia.html">ver Lluvia</a>.` : "";
  return `<div class="warning l-meteo">
      <p class="warning-meta">${icon("cloud-rain", "s")}N.° ${esc(w.number)} · ${level} · ${when}</p>
      <h4>${esc(sentenceCase(w.title))}</h4>
      ${country ? `<p class="small">${country}</p>` : ""}
      ${points ? `<p class="small">Incluye ${esc(points)}.</p>` : ""}
      ${rain && p !== 0 ? `<p class="small"><a href="que-hacer.html#${p >= 3 ? `lluvias-${p}` : "lluvias"}">${p >= 3 ? "Qué recomiendan SENAMHI e INDECI con este nivel" : "Qué recomienda INDECI ante lluvias intensas"}</a></p>` : ""}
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

// Tarjeta de un aviso hidrológico. El río va en el título del grupo. D81: con el enlace a «Con el río crecido» en Qué hacer.
function hydroCard({ w, river }) {
  return `<div class="warning l-${esc(w.level || "")}">
      <p class="warning-meta">${levelPill(w.level)} N.° ${esc(w.number)} · emitido el ${dayHour(w.issued_utc)}${w.status === "Próximo" ? " · <strong>Próximo</strong>" : ""}</p>
      <h4>Estación ${esc(river.station ? river.station.name : stationLabel(w.station))}</h4>
      <p>${esc(w.danger)}</p>
      <p class="small muted">${esc(w.recommendation)}</p>
      <p class="small"><a href="que-hacer.html#rio-crecido">Qué recomienda INDECI con el río crecido</a></p>
    </div>`;
}

function renderWarnings(data) {
  // La columna más corta (ríos o lluvia) acompaña el desplazamiento en la computadora (D60).
  if (!state.warnStick) state.warnStick = stickShorter($("hydro-warnings"), $("weather-warnings"));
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

  // Lluvia: vigentes y, aparte, los próximos y los que ya terminaron (warningPhase, contra el reloj: con el dato viejo,
  // un aviso que la consulta trajo como vigente puede haber vencido); los demás avisos del tiempo, plegados.
  const rain = (data.weather_warnings || []).filter((w) => isRain(w.title));
  const rainNow = rain.filter((w) => warningPhase(w) === "vigente");
  const rainNext = rain.filter((w) => warningPhase(w) === "proximo");
  const rainOld = rain.filter((w) => warningPhase(w) === "vencido");
  const other = (data.weather_warnings || []).filter((w) => !isRain(w.title));
  $("weather-warnings").innerHTML = `<h2 id="h-lluvia">Lluvia</h2>${warningsSourceNote(data, "senamhi_api_avisos_meteo")}`
    + (rainNow.length ? `<section class="warn-group" aria-label="Avisos de lluvia vigentes"><h3>Vigentes</h3>${rainNow.map((w) => weatherCard(w, data)).join("")}</section>`
      : `<p class="muted">Sin avisos de lluvia vigentes para Catacaos, Chulucanas o Sullana en la última consulta.</p>`)
    + (rainNext.length ? `<section class="warn-group"><h3>Próximos</h3><p class="chart-sub">Todavía no rigen.</p>${rainNext.map((w) => weatherCard(w, data)).join("")}</section>` : "")
    + (rainOld.length ? `<section class="warn-group"><h3>Vencidos</h3><p class="chart-sub">Ya terminaron: la última consulta del observatorio los trajo como vigentes o próximos.</p>${rainOld.map((w) => weatherCard(w, data)).join("")}</section>` : "")
    + (other.length ? `<details class="fold"><summary><span>Otros avisos del tiempo (${other.length})</span></summary>${other.map((w) => weatherCard(w, data)).join("")}</details>` : "");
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
        ? ` (${num(pctOf(lead.pct_next))}${NBSP}% del umbral ${TH_NAME[lead.next_threshold]})` : "";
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
  const rising = live.filter((s) => TREND_UP_NOW.includes(s.trend.label) && s !== lead);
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

// ---------- Gráficos por río (D72) ----------
// Dos pestañas, Río Piura y Río Chira (#piura y #chira); sin JavaScript se ven uno debajo del otro. Cada estación es una
// tira, de la sierra al mar: a la izquierda sus datos y a la derecha su gráfico. Las filas sin estación (Bajo Piura,
// Poechos) son tiras de texto. Las tiras de un río cambian juntas entre 72 horas y temporada. El nombre abre, debajo de
// su tira, el detalle: umbrales de SENAMHI, para comparar, datos y descarga. Uno a la vez.
const RIVER_TABS = [["piura", "Río Piura"], ["chira", "Río Chira"]];
// Los afluentes de cada río van plegados al final de su sección.
const RIVER_FOLD = { piura: "afluentes", chira: "afluentes-chira" };
const STRIP_H = 160;

// Texto del gráfico para lectores de pantalla, como el del hidrograma de la portada (drawHydro).
function chartLabel(s, pts, days) {
  const vs = pts.map(([, v]) => v).filter((v) => v !== null);
  if (!vs.length) return `${s.name}: sin datos para el gráfico.`;
  const last = pts.filter(([, v]) => v !== null).pop();
  const th = s.thresholds || {};
  const limits = TH_KEYS.filter((k) => th[k] !== null && th[k] !== undefined);
  return `${s.name}: ${days ? "máximo de cada día de la temporada" : "últimas 72 horas"}, entre ${val(Math.min(...vs), s.unit)} y ${val(Math.max(...vs), s.unit)}; último dato ${val(last[1], s.unit)} (${days ? day(last[0]) : dayHour(last[0])}).`
    + (limits.length ? ` Umbrales de SENAMHI: ${limits.map((k) => `${TH_NAME[k]} ${val(th[k], s.unit)}`).join(", ")}.` : "")
    + " Los datos, en tabla, están en el detalle de la estación.";
}

// Tope del eje de una tira: en 72 horas, el mayor entre el umbral amarillo y el máximo del periodo, más un 10 %: la
// franja amarilla siempre se ve y la altura de la línea dice qué tan cerca está del umbral. En la temporada, al menos el
// umbral rojo. Sin umbrales, el máximo más un 10 %.
function stripTop(s, pts, mode) {
  const th = s.thresholds || {};
  const ref = (mode === "season" ? ["red", "orange", "yellow"] : ["yellow"]).map((k) => th[k]).find((v) => typeof v === "number");
  const vmax = Math.max(0, ...pts.map(([, v]) => v).filter((v) => typeof v === "number"));
  return Math.max(ref ? ref * 1.1 : 0, vmax * 1.1) || 1;
}

// Debajo de la etiqueta de estado: cuánto falta para el umbral siguiente, o por qué no hay estado.
function stateNote(s, data) {
  if (s.value === null || !s.time_local) return "Sin dato en 72 horas";
  if (isExpiredAlert(s, data)) return lastData(s, data);
  if (!isLive(s, data)) return `${isOldAlert(s, data) ? "Sin dato reciente. " : ""}${lastData(s, data)} (${ago(s.time_local)})`;
  if (!hasThresholds(s)) return "SENAMHI no publica umbrales para esta estación";
  return capitalize(thresholdText(s));
}

// La tira de una estación: nombre (abre el detalle), lugar, estado con ícono y palabra, caudal con su hora, tendencia y
// lo que pasó en las 72 horas. El gráfico va a la derecha (drawStrips).
function stripHtml(s, data) {
  const live = isLive(s, data);
  const warn = warningFor(s, data);
  const past = pastCrossing(s, data);
  const official = (officialDiffers(s, data) ? `<span class="cell-note">Mapa de SENAMHI: ${STATUS[s.status_official].label.toLowerCase()}</span>` : "")
    + (warn ? `<span class="cell-note"><a href="avisos.html">Aviso SENAMHI N.° ${esc(warn.number)}: ${esc(warn.level)}</a>${heldSince(data, "hydro") ? ` (sin confirmar: ${esc(heldWhy(data, "hydro").replace(/^La /, "la "))})` : ""}</span>` : "")
    + (offlineNote(s, data) ? `<span class="cell-note">${offlineNote(s, data)}</span>` : "")
    + (flatNote(s) ? `<span class="cell-note">${flatNote(s)}</span>` : "");
  return `<div class="strip${live ? "" : " old"}" id="e-${esc(s.code)}" data-code="${esc(s.code)}">
    <div class="st-data">
      <h3 class="st-name"><button class="name-btn" type="button" data-code="${esc(s.code)}" aria-expanded="false" aria-controls="hydro">${esc(s.name)}${icon("chevron-down", "s")}</button></h3>
      <p class="st-place">${esc(s.place || "")}</p>
      <p class="st-state">${stationPill(s, data)}<span class="cell-note${live ? "" : " strong"}">${stateNote(s, data)}</span></p>
      ${live ? `<p class="st-value"><span class="num">${num(s.value, decimals(s.unit))}</span> ${unitLabel(s.unit)} <span class="st-time">a las ${hour(s.time_local)}</span></p><p class="st-trend">${trendCell(s.trend, s.unit)}</p>` : ""}
      ${past ? `<span class="cell-note past">${esc(crossingText(past, s.unit, live))}</span>` : ""}${official}
    </div>
    <div class="chart st-chart" data-code="${esc(s.code)}"></div>
  </div>`;
}

// Una fila sin estación (Bajo Piura, Poechos): una tira de texto en su lugar del río.
function textStrip(name, place, text) {
  return `<div class="strip strip-text"><div class="st-data"><h3 class="st-name">${esc(name)}</h3><p class="st-place">${place}</p></div><p class="st-text">${text}</p></div>`;
}

const BAJO_STRIP = textStrip("Bajo Piura", "Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura", "Sin estación de medición. <a href=\"bajo-piura.html\">Ver el mapa del Bajo Piura</a>");

// Poechos entre La Ardilla y Simón Rodríguez: lo que descargaba al Chira según el informe del PECHP.
function poechosStrip(data) {
  const r = data.pechp && data.pechp.rows.length ? data.pechp : null;
  const out = r ? r.rows.find((x) => /descarga total/i.test(x.label) && x.at_07h !== null) : null;
  const res = (data.reservoirs || []).find((x) => plain(x.name) === "POECHOS");
  const note = res ? `Llenado: ${num(res.pct, 1)}${NBSP}% (SENAMHI, ${dateLabel(res.date)})` : "Reservorio en el río Chira";
  const text = out
    ? `Descargaba ${val(out.at_07h, out.unit)} al río Chira el ${dateLabel(r.date)} a las 07:00, según el PECHP.`
    : "Sin dato de su descarga en el último informe del PECHP.";
  return textStrip("Reservorio Poechos", note, `${text} <a href="#poechos">Ver Poechos y reservorios</a>`);
}

// Poechos y San Lorenzo al final del río Chira, en tres líneas: su llenado según SENAMHI, lo que descargaba Poechos
// según el PECHP, con su fecha, y por qué no va al Bajo Piura.
function poechosLines(data) {
  const name = (n) => String(n).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const res = data.reservoirs || [];
  const r = data.pechp && data.pechp.rows.length ? data.pechp : null;
  const out = r ? r.rows.find((x) => /descarga total/i.test(x.label) && x.at_07h !== null) : null;
  const fill = res.length
    ? `Llenado de los reservorios: ${res.map((x) => `${esc(name(x.name))}, ${num(x.pct, 1)}${NBSP}% (${dateLabel(x.date)})`).join("; ")}, según SENAMHI.`
    : "Sin datos del llenado de los reservorios.";
  const flow = out
    ? `Descarga de Poechos al río Chira: ${val(out.at_07h, out.unit)} el ${dateLabel(r.date)} a las 07:00, según el <a href="${safeUrl(r.url)}" rel="noopener">informe del PECHP</a>.`
    : "Sin dato de la descarga de Poechos en el último informe del PECHP.";
  return `<div class="res-lines" id="poechos"><p>${fill}</p><p>${flow}</p>
    <p>Poechos está en el río Chira. Sus descargas van hacia Sullana y Amotape, no al Bajo Piura. <a href="rio-chira.html#poechos">Ver&nbsp;por&nbsp;qué</a></p></div>`;
}

// El estado de un río en su pestaña, en una línea: el peor estado (ícono y palabra) y dónde sube.
function riverTabState(list, data) {
  const sum = groupSummary(list, data);
  const rising = list.filter((s) => isLive(s, data) && s.trend && TREND_UP_NOW.includes(s.trend.label)).map((s) => s.name);
  return `${chip(sum.state, sum.state.old ? " chip-old" : "")}${rising.length ? `<span class="rt-rise">sube en ${esc(listJoin(rising))}</span>` : ""}`;
}

const modeOf = (rid) => state.modes[rid] || "72";

function subText(rid) {
  return modeOf(rid) === "season"
    ? "Máximo de cada día de la temporada, en m³/s, de la sierra al mar. Cada gráfico llega al menos al umbral rojo de SENAMHI; los cortes en la línea son días sin dato guardado."
    : "Caudal de las últimas 72 horas, en m³/s, de la sierra al mar. Cada gráfico va de 0 a un poco más que el umbral amarillo de SENAMHI, o que el máximo de las 72 horas si fue mayor: la franja amarilla siempre se ve.";
}

function renderStations(data) {
  const groups = pageGroups(data);
  const group = (id) => groups.find((g) => g.id === id);
  // Con cada dato nuevo se rehacen las tiras: el detalle abierto vuelve a su lugar de espera (setupDetail lo devuelve a
  // su tira, con el foco donde estaba) y los plegables abiertos siguen abiertos.
  const hydro = $("hydro");
  state.detailFocus = hydro.contains(document.activeElement) ? document.activeElement : null;
  $("detail-home").appendChild(hydro);
  const opened = new Set([...$("cards").querySelectorAll("details[id]")].filter((d) => d.open).map((d) => d.id));
  // Los afluentes van plegados, salvo que alguno esté sobre un umbral o que se llegue a ellos por enlace.
  const fold = (g) => {
    if (!g) return "";
    const open = g.list.some((s) => toneOf(s, data) !== "none" && s.status !== "normal") || location.hash === `#g-${g.id}` || opened.has(`g-${g.id}`);
    return `<details class="fold" id="g-${g.id}"${open ? " open" : ""}><summary><span>${esc(g.title)} (${g.list.length})</span></summary>
      <div class="strips">${g.list.map((s) => stripHtml(s, data)).join("")}</div>${diffNote(g.list, data)}</details>`;
  };
  $("rios-tabs").innerHTML = RIVER_TABS.filter(([rid]) => group(rid)).map(([rid, title]) =>
    `<a href="#${rid}" data-river="${rid}"><span class="rt-name">${title}</span><span class="rt-state">${riverTabState(group(rid).list, data)}</span></a>`).join("");
  let html = "";
  for (const [rid, title] of RIVER_TABS) {
    const g = group(rid);
    if (!g) continue;
    const strips = g.list.map((s) => (s.code === AMOTAPE ? poechosStrip(data) : "") + stripHtml(s, data)).join("") + (rid === "piura" ? BAJO_STRIP : "");
    html += `<section class="river-sec" id="g-${rid}" data-river="${rid}" aria-labelledby="h-${rid}">
      <div class="river-head"><h2 id="h-${rid}">${title}</h2>
        <div class="tabs" role="group" aria-label="Periodo">${["72", "season"].map((m) => `<button type="button" class="tab" data-river="${rid}" data-mode="${m}" aria-pressed="${modeOf(rid) === m}">${m === "72" ? "72 h" : "Temporada"}</button>`).join("")}</div>
      </div>
      <p class="chart-sub" id="sub-${rid}">${subText(rid)}</p>
      <div class="strips">${strips}</div>
      <p class="legend-note"></p>${diffNote(g.list, data)}
      ${fold(group(RIVER_FOLD[rid]))}
      ${rid === "chira" ? poechosLines(data) : ""}
    </section>`;
  }
  // Otros ríos (Tumbes), solo de referencia: plegados al final, en 72 horas.
  const others = groups.filter((g) => g.context);
  if (others.length) {
    const open = opened.has("g-otros") || others.some((g) => location.hash === `#g-${g.id}`);
    html += `<details class="fold others" id="g-otros"${open ? " open" : ""}><summary><span>Otros ríos, solo de referencia</span></summary>${others.map((g) => `
      <h2 class="others-h" id="g-${g.id}">${esc(g.title)}</h2>
      <p class="chart-sub">Solo de referencia: el ${esc(g.title.replace(/^Río/, "río"))} no pasa por Piura. Caudal de las últimas 72 horas.</p>
      <div class="strips">${g.list.map((s) => stripHtml(s, data)).join("")}</div>${diffNote(g.list, data)}`).join("")}
      <p class="legend-note"></p></details>`;
  }
  $("cards").innerHTML = html;
  for (const id of opened) { const d = $(id); if (d && d.tagName === "DETAILS") d.open = true; }
  $("cards").querySelectorAll(".name-btn").forEach((el) => el.addEventListener("click", () => {
    if (state.selected === el.dataset.code) closeDetail(true);
    else openDetail(el.dataset.code, { scroll: true });
  }));
  $("cards").querySelectorAll(".tab[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.river, b.dataset.mode)));
  // Un plegable recién abierto dibuja sus gráficos: cerrado no tiene ancho.
  $("cards").querySelectorAll("details.fold").forEach((d) => d.addEventListener("toggle", () => { if (d.open) drawStrips(); }));
  // La pestaña cambia el hash sin saltar ni sumar un paso al botón de volver.
  $("rios-tabs").querySelectorAll("a").forEach((a) => a.addEventListener("click", (ev) => {
    ev.preventDefault();
    history.replaceState(null, "", `#${a.dataset.river}`);
    showRiver(a.dataset.river);
  }));
  markLinked();
}

// El gráfico de una tira, en 72 horas o en la temporada. Devuelve los umbrales que quedaron fuera de la escala.
function drawStrip(box, s, data, mode, sync, win) {
  if (mode === "season") {
    if (!state.season) {
      box.innerHTML = `<p class="muted small">${state.seasonFailed ? "No se pudo cargar la temporada. Revise su conexión y toque «Temporada» otra vez." : "Cargando la temporada…"}</p>`;
      return [];
    }
    const item = seasonOf(s.code);
    if (!item || item.daily_max.length < 2) {
      box.innerHTML = `<p class="muted small">Todavía no hay datos guardados de la temporada para esta estación.</p>`;
      return [];
    }
    const pts = item.daily_max.map(([d, v]) => [new Date(d + "T12:00:00-05:00").getTime(), v]);
    return lineChart(box, { series: [{ name: s.name, cls: "c3", pts }], unit: s.unit, th: s.thresholds, ...win, mode: "days", area: true,
      height: STRIP_H, yTop: stripTop(s, pts, "season"), label: chartLabel(s, pts, true), sync });
  }
  const pts = seriesOf(s).filter(([t]) => t >= win.tMin && t <= win.tMax);
  return lineChart(box, { series: [{ name: s.name, cls: "c3", pts, old: !isLive(s, data) }], unit: s.unit, th: s.thresholds, ...win, now: Date.now(),
    area: true, height: STRIP_H, yTop: stripTop(s, pts, "72"), label: chartLabel(s, pts), sync });
}

// Las fechas de la temporada guardada de esas estaciones: todas las tiras de un río con el mismo eje de tiempo.
function seasonWindow(codes) {
  const days = codes.map(seasonOf).filter((x) => x && x.daily_max.length).flatMap((x) => [x.daily_max[0][0], x.daily_max[x.daily_max.length - 1][0]]).sort();
  if (!days.length) return null;
  const t = (d) => new Date(d + "T12:00:00-05:00").getTime();
  return { tMin: t(days[0]), tMax: t(days[days.length - 1]) };
}

// Dibuja las tiras que se ven (un río oculto o un plegable cerrado no tienen ancho): cada río con su periodo y el cursor
// compartido entre sus tiras.
function drawStrips() {
  const data = state.data;
  if (!data || !$("cards")) return;
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  for (const sec of document.querySelectorAll("#cards .river-sec, #cards details.others")) {
    const mode = sec.dataset.river ? modeOf(sec.dataset.river) : "72";
    // Un plegable cerrado conserva su caja en Chrome: se mira también que no esté dentro de uno.
    const boxes = [...sec.querySelectorAll(".st-chart")].filter((b) => b.offsetParent !== null && !b.closest("details:not([open])") && by[b.dataset.code]);
    if (!boxes.length) continue;
    const win = mode === "season" ? seasonWindow(boxes.map((b) => b.dataset.code)) : window72();
    const sync = { charts: [] };
    const hidden = [];
    for (const box of boxes) {
      const s = by[box.dataset.code];
      const out = drawStrip(box, s, data, mode, sync, win);
      if (out.length) hidden.push(`${listJoin(out)} en ${s.name}`);
    }
    const note = sec.querySelector(".legend-note");
    if (note) note.textContent = hidden.length ? `Fuera de la escala: ${hidden.join("; ")}.` : "";
  }
}

// El río del enlace: #piura o #chira; los de antes (#g-piura, #g-afluentes, #g-chira, #g-afluentes-chira, #poechos) y
// los de una estación (#e-CÓDIGO, ?estacion=CÓDIGO), el de su estación. Si no, el Piura.
function riverOfHash(data) {
  const byId = { piura: "piura", chira: "chira", "g-piura": "piura", "g-afluentes": "piura", "g-chira": "chira", "g-afluentes-chira": "chira", poechos: "chira" };
  const h = location.hash.slice(1);
  if (byId[h]) return byId[h];
  const code = hashStation() || linkedStation();
  const s = code ? data.stations.find((x) => x.code === code) : null;
  return s && (s.river_id === "piura" || s.river_id === "chira") ? s.river_id : "piura";
}

// Muestra un río y marca su pestaña; dibuja sus tiras.
function showRiver(rid) {
  if (!document.querySelector(`#cards .river-sec[data-river="${rid}"]`)) rid = "piura";
  state.river = rid;
  $("rivers").classList.add("rios-js");
  document.querySelectorAll("#cards .river-sec").forEach((sec) => sec.classList.toggle("on", sec.dataset.river === rid));
  document.querySelectorAll("#rios-tabs a").forEach((a) => {
    const on = a.dataset.river === rid;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  });
  drawStrips();
}

// ---------- Detalle de una estación ----------

function seasonOf(code) {
  return state.season ? state.season.stations.find((s) => s.code === code) : null;
}

// El panel de detalle, debajo de su tira: umbrales de SENAMHI, para comparar, los datos en tabla (de las 72 horas o de
// la temporada, según el periodo de su río) y la descarga. El gráfico ya está en la tira.
function renderPanel() {
  const data = state.data;
  const station = data.stations.find((s) => s.code === state.selected);
  if (!station) return;
  $("chart-title").textContent = station.name;
  if (modeOf(station.river_id) === "season") {
    const item = seasonOf(station.code);
    $("chart-table-sum").textContent = "Ver el máximo de cada día de la temporada en tabla";
    $("chart-table").innerHTML = item ? `<table><thead><tr><th scope="col">Día</th><th scope="col" class="r">Máximo (${unitLabel(station.unit)})</th></tr></thead><tbody>${
      item.daily_max.slice().reverse().map(([d, v]) => `<tr><td>${dateLabel(d)} ${d.slice(0, 4)}</td><td class="r num">${num(v, decimals(station.unit))}</td></tr>`).join("")
    }</tbody></table>` : `<p class="muted small">Todavía no hay datos guardados de la temporada para esta estación.</p>`;
  } else {
    $("chart-table-sum").textContent = "Ver los datos de las 72 horas en tabla";
    $("chart-table").innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th><th scope="col" class="r">${unitLabel(station.unit)}</th></tr></thead><tbody>${
      seriesOf(station).slice().reverse().map(([t, v]) => `<tr><td>${dayHour(t)}</td><td class="r num">${num(v, decimals(station.unit))}</td></tr>`).join("")
    }</tbody></table>`;
  }
  const notes = [];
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

// 72 horas o temporada para todas las tiras de un río. La temporada se pide la primera vez.
async function setMode(rid, mode) {
  state.modes[rid] = mode;
  document.querySelectorAll(`#cards .tab[data-river="${rid}"]`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  $(`sub-${rid}`).textContent = subText(rid);
  if (mode === "season" && !state.season) {
    state.seasonFailed = false;
    drawStrips();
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
  drawStrips();
  const open = state.selected && state.data.stations.find((s) => s.code === state.selected);
  if (open && open.river_id === rid) renderPanel();
}

const stripOf = (code) => [...document.querySelectorAll("#cards .strip[data-code]")].find((el) => el.dataset.code === code) || null;

// El detalle se abre debajo de la tira tocada; uno a la vez. El foco queda en el nombre, que dice si el detalle está
// abierto; «Cerrar», Escape o volver a tocar el nombre lo cierran.
function openDetail(code, { scroll } = {}) {
  const strip = stripOf(code);
  if (!strip) return false;
  const sec = strip.closest(".river-sec");
  if (sec && !sec.classList.contains("on")) showRiver(sec.dataset.river);
  const fold = strip.closest("details");
  if (fold && !fold.open) fold.open = true;
  document.querySelectorAll("#cards .strip.selected").forEach((el) => el.classList.remove("selected"));
  document.querySelectorAll("#cards .name-btn[aria-expanded='true']").forEach((b) => b.setAttribute("aria-expanded", "false"));
  state.selected = code;
  const hydro = $("hydro");
  strip.after(hydro);
  hydro.hidden = false;
  strip.classList.add("selected");
  strip.querySelector(".name-btn").setAttribute("aria-expanded", "true");
  renderPanel();
  // Si la tira quedó abajo en la pantalla, sube hasta arriba para que se vea el detalle; si no, nada se mueve.
  if (scroll && strip.getBoundingClientRect().top > innerHeight * 0.45) strip.scrollIntoView({ behavior: SMOOTH, block: "start" });
  return true;
}

function closeDetail(focus) {
  const hydro = $("hydro");
  const code = state.selected;
  state.selected = null;
  hydro.hidden = true;
  $("detail-home").appendChild(hydro);
  const strip = code ? stripOf(code) : null;
  if (!strip) return;
  strip.classList.remove("selected");
  const btn = strip.querySelector(".name-btn");
  btn.setAttribute("aria-expanded", "false");
  if (focus) {
    btn.focus({ preventScroll: true });
    if (strip.getBoundingClientRect().top < 0) strip.scrollIntoView({ behavior: SMOOTH, block: "start" });
  }
}

// rios.html?estacion=CÓDIGO#g-chira (el enlace de la ficha de la portada): se llega al río y la tira de la estación va
// resaltada.
// rios.html?estacion=CÓDIGO#g-chira (el enlace de la ficha de la portada): se llega al río y la fila de la
// estación va resaltada.
function linkedStation() {
  try { return new URLSearchParams(location.search).get("estacion"); } catch (_) { return null; }
}

function markLinked() {
  const strip = linkedStation() ? stripOf(linkedStation()) : null;
  if (!strip) return;
  strip.classList.add("linked");
  const fold = strip.closest("details");
  if (fold) fold.open = true;
}

function setupDetail() {
  if (!state.detailReady) {
    state.detailReady = true;
    $("detail-close").onclick = () => closeDetail(true);
    $("hydro").addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); closeDetail(true); } });
  }
  // Después de rehacer las tiras con datos nuevos, el detalle abierto vuelve debajo de su tira.
  if (state.selected && !openDetail(state.selected, { scroll: false })) state.selected = null;
  if (state.detailFocus && $("hydro").contains(state.detailFocus)) state.detailFocus.focus({ preventScroll: true });
  state.detailFocus = null;
  // Enlaces rios.html#e-CÓDIGO: se abre el detalle de esa estación y se baja hasta su tira.
  if (!state.jumped && hashStation() && openDetail(hashStation(), { scroll: false })) {
    state.jumped = true;
    jumpTo(() => stripOf(hashStation()));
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

// ---------- Carga ----------

// Cada página lleva solo algunas secciones: se dibuja lo que existe en ella.
function drawCharts() {
  if ($("cards")) drawStrips();
}

// Al rehacer Gráficos por río con datos nuevos (o la copia guardada y después los de la red), lo que se ve arriba en la
// pantalla queda en su lugar: el elemento reconocible más cerca del borde de arriba y su distancia a él. Sin esto, la
// página se corría cientos de píxeles al rehacer las tiras.
function screenAnchor() {
  let best = null;
  for (const el of document.querySelectorAll("#cards [id]")) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight || !r.height) continue;
    if (!best || Math.abs(r.top) < Math.abs(best.top)) best = { id: el.id, top: r.top };
  }
  return best;
}

function keepAnchor(a) {
  const el = $(a.id);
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
  if ($("rios-verdict")) renderRiversVerdict(data);
  if ($("cards")) {
    renderStations(data);
    showRiver(state.river || riverOfHash(data));
    setupDetail();
  }
  if (anchor) keepAnchor(anchor);
  if (atJump) { state.jumpY = scrollY; rejump(); }
  jumpToHash();
}

// Las oraciones de un texto, sin cortar dentro de un paréntesis.
function sentencesOf(text) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "." && depth === 0 && text[i + 1] === " ") { out.push(text.slice(start, i + 1)); start = i + 2; }
  }
  if (start < text.length) out.push(text.slice(start));
  return out.filter(Boolean);
}

// El veredicto en dos oraciones como mucho (D72). Si los ríos no pasan ningún umbral (quiet, riversQuiet), eso ya lo
// dicen las pestañas: van las oraciones del Bajo Piura. Si pasan uno, va eso y la primera del Bajo Piura.
function riversVerdictText(h, quiet) {
  const bajo = h.bajo ? sentencesOf(h.bajo) : [];
  if (!bajo.length) return h.river ? [h.river] : [];
  return quiet ? bajo.slice(0, 2) : [bajo[0], h.river];
}

// D80: los ríos no pasan ningún umbral si ni la ciudad ni el Chira están en color y alguna estación tiene dato al día: las
// condiciones en que el titular (headline) no nombra un río en color. Antes salía de buscar palabras en el texto del
// titular, y el texto del dato viejo de D80 no las tenía: se perdía la hora de llegada.
function riversQuiet(data) {
  const all = piuraChiraStations(data);
  const rank = (s) => (s ? LEVEL_RANK[toneOf(s, data)] || 0 : 0);
  const city = data.stations.find((s) => s.code === CITY);
  return rank(city) === 0 && !worstStation(all.filter((s) => s.key && s.river_id === "chira"), data) && all.some((s) => isLive(s, data));
}

// Veredicto de Gráficos por río (cabecera común, D60): el titular de la portada sin la hora, que ya va en la franja
// de arriba (headline, comun.js). La base de la llegada va sin negrita, como en la portada. Debajo, en una línea, las
// estaciones sin dato reciente: la misma lista que cuenta el veredicto (staleStations, D72).
function renderRiversVerdict(data) {
  const h = headline(data);
  const el = $("rios-verdict");
  el.innerHTML = riversVerdictText(h, riversQuiet(data)).map(esc).join(" ").replace(/\(estimación del observatorio[^)]*\)/g, '<span class="hl-note">$&</span>');
  el.hidden = false;
  const old = staleStations(data);
  $("rios-stale").textContent = old.length ? `${old.length === 1 ? "1 estación" : `${old.length} estaciones`} sin dato reciente: ${listJoin(old.map((s) => s.name))}.` : "";
  $("rios-stale").hidden = !old.length;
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
  if (!state.data || !$("cards")) return;
  showRiver(riverOfHash(state.data));
  if (hashStation() && openDetail(hashStation(), { scroll: false })) stripOf(hashStation()).scrollIntoView({ block: "start" });
});
// Mientras llega el primer dato, la línea de la hora de la barra superior lo dice.
document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
// Las fichas y el riel no deben cortar la carga de los datos si algo del navegador falta.
if ($("bajo-city")) {
  try { setupLowerPiura(); } catch (err) { console.error(err); }
}
startData({ render, failed });
