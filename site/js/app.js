"use strict";

// Páginas con datos: Gráficos por río (rios.html), Bajo Piura, Avisos, Lluvia y Poechos. La portada usa principal.js.
// Las reglas del dato (al día, viejo, plazo de 24 h, avisos, llegada a la ciudad) y el formato están en
// comun.js, que se carga antes. Todo viene de data/latest.json; aquí no hay valores ni umbrales fijos.

// Estaciones del cauce de cada río que van juntas en un gráfico, de aguas arriba hacia el mar, con su
// clase de color. El color va con la estación, no con su orden: si una falta, las otras no cambian.
const REACH = {
  piura: [["47E0415A", "c1"], ["47E0522C", "c2"], ["210503", "c3"]],
  chira: [["47E9177A", "c1"], ["47E09732", "c2"], ["47E0B1DE", "c3"]],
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

// Dibuja una o varias series con umbrales. Opciones:
//   series: [{name, cls, pts: [[t, v]], old (sin dato reciente)}], unit, th (umbrales), tMin, tMax,
//   mode: "hours" | "days", area, now, endLabels, label.
// Devuelve los umbrales que quedaron fuera de la escala.
function lineChart(box, o) {
  const W = Math.max(240, box.clientWidth || 600);
  const H = o.height || 300;
  const m = { l: 48, r: o.endLabels ? 124 : 14, t: 24, b: 30 };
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
  hi = Math.ceil(hi / step) * step;
  const x = (t) => m.l + (t - o.tMin) / (o.tMax - o.tMin) * (W - m.l - m.r);
  const y = (v) => H - m.b - v / hi * (H - m.t - m.b);
  const x0 = m.l, x1 = W - m.r, yBase = y(0);

  // Franjas y líneas de umbral.
  let zones = "", lines = "", thLabels = "";
  const hidden = [];
  limits.forEach((k, i) => {
    if (th[k] > hi) { hidden.push(`${TH_NAME[k]} ${val(th[k], o.unit)}`); return; }
    const top = limits[i + 1] !== undefined && th[limits[i + 1]] < hi ? th[limits[i + 1]] : hi;
    zones += `<rect class="zone zone-${k}" x="${x0}" y="${y(top).toFixed(1)}" width="${x1 - x0}" height="${(y(th[k]) - y(top)).toFixed(1)}"/>`;
    const text = `Umbral ${TH_NAME[k]} · ${val(th[k], o.unit)}`;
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
    const bg = room(best) < 12
      ? `<rect class="th-bg" x="${(atRight ? x1 - 8 - tw : x0 + 2).toFixed(1)}" y="${(ly + dy - 11).toFixed(1)}" width="${(tw + 6).toFixed(1)}" height="15"/>`
      : "";
    lines += `<g class="th th-${k}"><line x1="${x0}" x2="${x1}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}"/></g>`;
    thLabels += `<g class="th th-${k}">${bg}<text x="${atRight ? x1 - 5 : x0 + 5}" y="${(ly + dy).toFixed(1)}"${atRight ? ' text-anchor="end"' : ""}>${text}</text></g>`;
  });

  // Ejes.
  let grid = "";
  for (let v = 0; v <= hi + 1e-9; v += step) {
    grid += `<line x1="${x0}" x2="${x1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${x0 - 7}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${num(v, step < 1 ? 1 : 0)}</text>`;
  }
  grid += `<text class="unit" x="0" y="11">${unitLabel(o.unit)}</text>`;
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
      if (x1 - x(t) > 46) xAxis += `<text x="${(x(t) + 4).toFixed(1)}" y="${H - 9}">${label}</text>`;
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
      ends += `<circle class="end ${cls}" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4"/>`;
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
      <line class="cross" y1="${m.t}" y2="${yBase}" visibility="hidden"/><rect class="hit" x="${x0}" y="0" width="${x1 - x0}" height="${H}" fill="transparent"/>
    </svg><div class="tip" hidden></div>`;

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

// ---------- Bajo Piura ----------

// Aviso hidrológico de SENAMHI de la estación, con enlace a Avisos («Aviso SENAMHI N.° 1891: naranja») y, si
// pasó un umbral sin un aviso que lo confirme, la nota de comun.js (overWithoutWarning, noWarningHtml). HTML o "".
function warningNote(s, data) {
  const w = warningFor(s, data);
  const parts = [];
  if (w) parts.push(`<a href="avisos.html">Aviso SENAMHI N.° ${esc(w.number)}: ${esc(w.level)}${w.status === "Próximo" ? " (próximo)" : ""}</a>`);
  if (overWithoutWarning(s, data)) parts.push(noWarningHtml(s, data));
  return parts.join(" ");
}

// Una estación de aguas arriba en una oración: caudal, estado, tendencia y, si sube, cuándo llegaría.
function upstreamLine(s, data) {
  const head = `<strong>${esc(where(s))}:</strong>`;
  const arr = arrival(s, data);
  const note = warningNote(s, data);
  const warn = note ? `<span class="bajo-warn">${note}</span>` : "";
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
  const toRain = data.weather_warnings.some((w) => isRain(w.title)) ? ` <a href="#h-lluvia">Ver los avisos de lluvia</a>` : "";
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
  const rain = data.weather_warnings.filter((w) => isRain(w.title));
  const rainNow = rain.filter((w) => w.status !== "Próximo");
  const rainNext = rain.filter((w) => w.status === "Próximo");
  const other = data.weather_warnings.filter((w) => !isRain(w.title));
  $("weather-warnings").innerHTML = `<h2 id="h-lluvia">Lluvia</h2>${warningsSourceNote(data, "senamhi_api_avisos_meteo")}`
    + (rainNow.length ? `<section class="warn-group" aria-label="Avisos de lluvia vigentes"><h3>Vigentes</h3>${rainNow.map(weatherCard).join("")}</section>`
      : `<p class="muted">Sin avisos de lluvia vigentes para Catacaos, Chulucanas o Sullana en la última consulta.</p>`)
    + (rainNext.length ? `<section class="warn-group"><h3>Próximos</h3><p class="chart-sub">Todavía no rigen.</p>${rainNext.map(weatherCard).join("")}</section>` : "")
    + (other.length ? `<details class="fold"><summary><span>Otros avisos del tiempo (${other.length})</span></summary>${other.map(weatherCard).join("")}</details>` : "");
}

// ---------- Gráficos por río ----------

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
      <p>${chip(sum.state, sum.state.old ? " chip-old" : "")} ${sum.text}</p></li>`;
  }).join("");

  const gap = `<tr class="gap-row"><th scope="row" class="c-name">Bajo Piura<span class="cell-note">Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura</span></th><td colspan="4">Sin estación de medición. <a href="bajo-piura.html">Ver el mapa del Bajo Piura</a></td></tr>`;
  // Los afluentes van plegados, salvo que alguno esté sobre un umbral o que se llegue a ellos por enlace.
  const fold = (g) => {
    const open = g.list.some((s) => toneOf(s, data) !== "none" && s.status !== "normal") || location.hash === `#g-${g.id}`;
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
      ${g.id === "chira" ? reservoirs : ""}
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
    ? `<table class="levels"><tbody>${rows.map(([key, name, v]) => `<tr${cls(key)}><td>${icon(STATUS[key].icon, `s lv-${key}`)}${name}${mark(key)}</td><td class="r num">desde ${val(v, station.unit)}</td></tr>`).join("")}
      <tr${cls("normal")}><td>${icon(STATUS.normal.icon, "s lv-normal")}Normal</td><td class="r num">menos de ${val(rows[rows.length - 1][2], station.unit)}</td></tr></tbody></table>`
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

// Un enlace a una parte que se arma con los datos (rios.html#poechos, rios.html#g-chira) no encuentra su
// destino al abrir la página: se baja hasta él con el primer dibujo, y solo entonces. Un ancla mal escrita
// se ignora.
function jumpToHash() {
  if (state.jumped) return;
  state.jumped = true;
  if (location.hash.length < 2) return;
  let target = null;
  try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (_) { target = null; }
  if (!target) return;
  if (target.tagName === "DETAILS") target.open = true;
  target.scrollIntoView({ block: "start" });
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
    return [all || plain(l.district) !== plain(l.name) ? l.district : "", l.id, s.extreme ? s.extreme.toLowerCase() : ""].filter(Boolean).join(" · ");
  };
  const max = Math.max(...unique.map((s) => s.value_mm), 1e-9);
  const item = (s) => ({
    name: label(s).name, note: notes(s, false),
    value: s.value_mm, max, text: `${num(s.value_mm, 1)}${NBSP}mm`, flag: (s.extreme_level || 0) >= 3,
  });
  const SHOWN = 5;
  const when = dateLabel(day.date);
  const zone = ({ z, items }) => {
    const wet = items.filter((s) => s.value_mm > 0);
    const rest = [[wet.length - Math.min(wet.length, SHOWN), "con menos lluvia"], [items.length - wet.length, "sin lluvia"]]
      .filter(([n]) => n > 0).map(([n, what], i) => `${n}${i ? "" : n === 1 ? " estación" : " estaciones"} ${what}`);
    // Una zona sin estaciones en la lista del día no desaparece: se dice que SENAMHI no dio dato para ella.
    const body = !items.length ? `<p class="small strong">Sin dato de SENAMHI para esta zona el ${when}.</p>`
      : wet.length
        ? `<table class="bars"><tbody>${barRows(wet.slice(0, SHOWN).map(item))}</tbody></table>${
          rest.length ? `<p class="small muted">Además, ${listJoin(rest)} (en la lista completa, abajo).</p>` : ""}`
        : `<p class="small strong">No llovió en ${items.length === 1 ? "su estación" : `sus ${COUNT_WORD[items.length] || items.length} estaciones`}.</p>`;
    return `<section class="rain-zone" aria-labelledby="z-${esc(z.id)}"><h3 id="z-${esc(z.id)}">${esc(z.title)}</h3>
      ${z.meaning ? `<p class="zone-meaning">${esc(z.meaning)}</p>` : ""}${body}</section>`;
  };
  const top = unique[0];
  const extreme = unique.some((s) => (s.extreme_level || 0) >= 3);
  // Las zonas de rain_zones.yml van siempre; «Otras estaciones», solo si tiene alguna.
  const shown = groups.filter((g) => g.z !== other || g.items.length);
  $("rain-body").innerHTML = `<h2 class="spaced">Dónde llovió el ${when}</h2>
    <p>Lluvia de todo el día en ${unique.length} estaciones de SENAMHI en Piura, agrupadas según a dónde va el agua. 1${NBSP}mm de lluvia es 1 litro de agua en cada metro cuadrado: en ${esc(label(top).name)} cayeron ${num(top.value_mm, 1)} litros por metro cuadrado.</p>
    ${rainDaySource(day, unique)}
    <div class="rain-zones">${shown.map(zone).join("")}</div>
    ${extreme ? `<p class="small muted"><span class="bar flag key-bar" aria-hidden="true"></span>«Día extremadamente lluvioso» es la calificación de SENAMHI para un día con tanta lluvia como pocas veces se registra en esa estación (por encima de su percentil 99). Esas barras van en otro color.</p>` : ""}
    ${repeated.size ? `<p class="small muted">Las estaciones con el mismo nombre son estaciones distintas de SENAMHI: se distinguen por su código. «Automática» es la que también da la lluvia de cada hora (arriba).</p>` : ""}
    <details class="table"><summary><span>Ver las ${unique.length} estaciones</span></summary>
      <div class="table-scroll"><table><thead><tr><th scope="col">Estación</th><th scope="col">Zona</th><th scope="col" class="r">Lluvia</th></tr></thead><tbody>${
        unique.map((s) => `<tr><th scope="row">${esc(label(s).name)}<span class="cell-note">${esc(notes(s, true))}</span></th><td>${esc((zoneOf(s, cfg) || other).title)}</td><td class="r num">${num(s.value_mm, 1)}${NBSP}mm</td></tr>`).join("")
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
    out && `<strong>Poechos descargaba ${val(out.at_07h, out.unit)} al río Chira.</strong>${out.max_24h !== null ? ` En las 24 horas del informe, la descarga más alta fue de ${val(out.max_24h, out.unit)}.` : ""}`,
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

function render(data, fromCache) {
  // Las secciones se muestran antes de dibujar los gráficos, que necesitan su ancho real.
  for (const id of ["bajo", "bajo-more", "warnings", "rivers"]) if ($(id)) $(id).hidden = false;
  renderHeader(data, fromCache);
  if ($("rain-notice")) $("rain-notice").innerHTML = rainNoticeHtml(data);
  if ($("bajo-city")) renderBajo(data);
  if ($("hydro-warnings")) renderWarnings(data);
  if ($("cards")) { renderStations(data); renderFlow(data); setupDetail(data); }
  if ($("rain-body")) renderRain(data);
  if ($("res-body")) renderReservoirs(data);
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
  if (state.data && $("cards") && hashStation()) {
    select(hashStation());
    $("hydro").scrollIntoView({ block: "start" });
  }
});
// Mientras llega el primer dato, la línea de la hora de la barra superior lo dice.
document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
startData({ render, failed });
