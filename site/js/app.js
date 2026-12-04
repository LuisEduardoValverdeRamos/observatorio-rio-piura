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
const TH_KEYS = ["yellow", "orange", "red"];
const TH_NAME = { yellow: "amarillo", orange: "naranja", red: "rojo" };
const UNIT = { "m3/s": "m³/s", m: "m", mm: "mm", MMC: "millones de m³", mmc: "millones de m³", msnm: "m s. n. m." };
const TREND = { subiendo: "↑ subiendo", estable: "→ estable", bajando: "↓ bajando" };
const TREND_WORD = { subiendo: "↑ Subiendo", estable: "→ Estable", bajando: "↓ Bajando" };
const RIVER_NAME = { piura: "Río Piura", chira: "Río Chira", tumbes: "Río Tumbes" };
// Estaciones del cauce del río Piura, de aguas arriba a la ciudad, con su clase de color en el gráfico.
const PIURA_REACH = [["47E0415A", "c1"], ["47E0522C", "c2"], ["210503", "c3"]];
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

function status(s, value) {
  if (value === null) return NO_DATA;
  return STATUS[s] || NO_STATUS;
}

function pill(s, value) {
  const st = status(s, value);
  return `<span class="pill ${st.cls}">${st.label}</span>`;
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
//   series: [{name, cls, pts: [[t, v]]}], unit, th (umbrales), tMin, tMax,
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
    paths += `<path class="series ${s.cls || ""}" d="${d}"/>`;
    const last = s.pts[s.pts.length - 1];
    if (last) {
      ends += `<circle class="end ${s.cls || ""}" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="${compact ? 3 : 4}"/>`;
      labels.push({ y: y(last[1]), cls: s.cls || "", name: s.name, value: last[1] });
    }
  });
  let endText = "";
  if (o.endLabels) {
    labels.sort((a, b) => a.y - b.y);
    labels.forEach((l, i) => { if (i && l.y - labels[i - 1].y < 34) l.y = labels[i - 1].y + 34; });
    const over = labels.length ? labels[labels.length - 1].y - (yBase - 16) : 0;
    if (over > 0) labels.forEach((l) => { l.y -= over; });
    endText = labels.map((l) => `<g class="endlabel"><rect class="swatch ${l.cls}" x="${x1 + 12}" y="${(l.y + 0.5).toFixed(1)}" width="10" height="3"/><text x="${x1 + 27}" y="${(l.y + 6).toFixed(1)}">${esc(l.name)}</text><text class="v" x="${x1 + 27}" y="${(l.y + 21).toFixed(1)}">${val(l.value, o.unit)}</text></g>`).join("");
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
    msg = `Dato desactualizado en ${stale.map((s) => `${esc(s.name)} (${s.time_local ? ago(s.time_local) : "sin dato"})`).join(", ")}.`;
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

// Lo que le importa al Bajo Piura, en una línea: qué viene de aguas arriba y, si el caudal sube, cuándo
// llegaría a la ciudad. Además de la tendencia, se mira si en las últimas 36 h pasó una crecida por
// Ñácara o Tambogrande que todavía puede estar en camino. Devuelve texto plano.
function bajoSummary(by) {
  const up = ["47E0415A", "47E0522C"].map((c) => by[c]).filter(Boolean);
  const ok = up.filter((s) => s.quality === "ok");
  const noData = up.filter((s) => s.quality !== "ok");
  const names = (list) => list.map((s) => s.name).join(" y ");
  const high = ok.filter((s) => s.status && s.status !== "normal");
  const rising = ok.filter((s) => s.trend.label === "subiendo");
  const what = high.length ? `${names(high)} en ${status(high[0].status).label.toLowerCase()}` : `el caudal sube en ${names(rising)}`;
  const moving = ok.filter((s) => arrival(s).moving);
  if (moving.length) {
    const links = moving.flatMap((s) => s.downstream.filter((l) => isCity(l) && l.eta_from_local && l.eta_to_local));
    const first = links.map((l) => l.eta_from_local).sort()[0];
    const last = links.map((l) => l.eta_to_local).sort().pop();
    return `${what}. Esa agua llegaría a la ciudad ${windowText(first, last)} (estimación).`;
  }
  if (high.length || rising.length) return `${what}.`;
  const now = Date.now();
  const hoursSince = (s) => (now - new Date(s.peak_72h.time_local).getTime()) / HOUR_MS;
  const maxTransit = (s) => {
    const hours = s.downstream.filter(isCity).map((l) => l.hours_max || 0);
    return hours.length ? Math.max(...hours) : 36;
  };
  const onTheWay = ok.filter((s) => s.peak_72h && s.peak_72h.value >= 300 && s.peak_72h.value >= 1.2 * (s.value || 0) && hoursSince(s) <= Math.min(36, maxTransit(s)));
  if (onTheWay.length) return onTheWay.map((s) => `por ${s.name} pasó una crecida hace ${Math.round(hoursSince(s))} h (máximo de ${val(s.peak_72h.value, s.unit)}). Esa agua puede estar en camino a la ciudad.`).join(" ");
  if (noData.length) return `sin dato reciente de ${names(noData)}.`;
  return `aguas arriba (${names(up).replace(/Puente /g, "")}), caudal normal y sin subir.`;
}

// Barra de umbrales: dónde está el caudal respecto de los niveles de SENAMHI. La escala llega un 30 %
// más allá del umbral rojo (o del caudal actual, si es mayor), para que el rojo también se vea.
function gauge(s) {
  const th = s.thresholds;
  if (!th || th.yellow === null || th.orange === null || th.red === null) return "";
  const max = Math.max(th.red * 1.3, (s.value || 0) * 1.08);
  const pct = (v) => Math.max(0, Math.min(100, 100 * v / max));
  const zones = [["normal", 0, th.yellow], ["amarillo", th.yellow, th.orange], ["naranja", th.orange, th.red], ["rojo", th.red, max]];
  const mark = s.value === null ? "" : `<span class="g-mark" style="left:${pct(s.value).toFixed(1)}%"></span>`;
  const text = `Umbrales de SENAMHI en ${s.name}: amarillo desde ${val(th.yellow, s.unit)}, naranja desde ${val(th.orange, s.unit)} y rojo desde ${val(th.red, s.unit)}.${s.value === null ? "" : ` Ahora: ${val(s.value, s.unit)}.`}`;
  return `<div class="gauge" role="img" aria-label="${esc(text)}">
    <div class="g-bar">${zones.map(([name, a, b]) => `<span class="g-zone s-${name}" style="left:${pct(a).toFixed(1)}%;width:${(pct(b) - pct(a)).toFixed(1)}%"></span>`).join("")}${mark}</div>
    <div class="g-scale" aria-hidden="true">${zones.slice(1).map(([name, a]) => `<span style="left:${pct(a).toFixed(1)}%">${name}<b class="num">${num(a, decimals(s.unit))}</b></span>`).join("")}</div>
  </div>`;
}

function riverPanel(id, river, place, s, lines) {
  const stale = s.quality !== "ok";
  const tone = s.value === null || stale ? "none" : s.status || "none";
  const st = status(s.status, s.value);
  const when = s.time_local ? `dato de las ${hour(s.time_local)}${stale ? `, ${ago(s.time_local)}` : ""}` : "sin dato en 72 horas";
  const trend = stale || !s.trend.label ? "Sin dato de tendencia" : `${TREND_WORD[s.trend.label]}${s.trend.delta_6h !== null ? ` · ${signed(s.trend.delta_6h, s.unit)} en 6 h` : ""}`;
  return `<article class="river-panel st-${tone}">
    <div class="panel-head"><h2>${river} <span>${place}</span></h2><span class="pill ${st.cls}">${st.label}</span></div>
    <div class="panel-value"><span class="big num">${num(s.value, decimals(s.unit))}</span><span class="unit">${unitLabel(s.unit)}</span><span class="panel-trend">${trend}</span></div>
    <div class="chart mini" id="mini-${id}"></div>
    <p class="panel-note">${esc(s.name)} · últimas 72 horas · ${when} · <a href="rios.html#e-${encodeURIComponent(s.code)}">ampliar el gráfico</a></p>
    ${gauge(s)}
    ${lines.filter(Boolean).map((t) => `<p class="panel-line">${t}</p>`).join("")}
  </article>`;
}

function renderSituation(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by[CITY], amotape = by[AMOTAPE];
  let html = "";
  if (city) html += riverPanel("piura", "Río Piura", "en la ciudad de Piura", city, [`<strong>Bajo Piura:</strong> ${esc(bajoSummary(by))} <a href="bajo-piura.html">Ver Bajo Piura</a>`, RED_NOTE]);
  if (amotape) {
    const warn = data.hydro_warnings.find((w) => /SIM[OÓ]N RODR[IÍ]GUEZ/i.test(w.station));
    html += riverPanel("chira", "Río Chira", "en Amotape", amotape, [
      warn && warn.danger ? `<strong>Aviso de SENAMHI N.° ${esc(warn.number)}:</strong> ${esc(warn.danger.split(". ")[0].replace(/\.$/, "").toLowerCase())}. <a href="avisos.html">Ver aviso</a>` : "",
      "El Chira no pasa por el Bajo Piura.",
    ]);
  }
  if (state.situationHtml !== html) {
    state.situationHtml = html;
    $("situation").innerHTML = html;
  }
  const say = [city && `Río Piura en la ciudad: ${status(city.status, city.value).label.toLowerCase()}`,
    amotape && `Río Chira en Amotape: ${status(amotape.status, amotape.value).label.toLowerCase()}`].filter(Boolean).join(". ");
  if ($("sr-status") && state.said !== say) { state.said = say; $("sr-status").textContent = say + "."; }
  drawMinis(data);
}

// Gráfico de 72 horas de cada río, con sus umbrales: va encima de la barra.
function drawMinis(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  for (const [id, code] of [["piura", CITY], ["chira", AMOTAPE]]) {
    const s = by[code], box = $(`mini-${id}`);
    if (!s || !box) continue;
    lineChart(box, { series: [{ name: s.name, cls: "c3", pts: seriesOf(s) }], unit: s.unit, th: s.thresholds, ...window72(), compact: true, area: true, label: `${s.name}: últimas 72 horas` });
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
  const tone = (s) => (s.value === null || s.quality !== "ok" ? "none" : s.status || "none");
  const picked = state.mapCode || CITY;
  layer.innerHTML = spots.map(({ s, x, y }) => `<g class="m-st${s.key ? " key" : ""}${s.code === picked ? " on" : ""}" data-code="${esc(s.code)}" tabindex="0" role="button" aria-label="${esc(s.name)}: ${val(s.value, s.unit)}, ${status(s.status, s.value).label.toLowerCase()}">
      <circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"/>
      <circle class="ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.key ? 9.5 : 7.5}"/>
      <circle class="dot m-${tone(s)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.key ? 6 : 4}"/>
    </g>`).join("");
  const show = (code) => {
    const s = data.stations.find((x) => x.code === code);
    if (!s) return;
    state.mapCode = code;
    layer.querySelectorAll(".m-st").forEach((el) => el.classList.toggle("on", el.dataset.code === code));
    const stale = s.quality !== "ok";
    const trend = !stale && s.trend.label ? ` · ${TREND[s.trend.label]}` : "";
    const when = s.time_local ? `dato de las ${hour(s.time_local)}${stale ? `, ${ago(s.time_local)}` : ""}` : "sin dato en 72 horas";
    const info = `<p class="map-st"><strong>${esc(s.name)}</strong> <span class="muted">${esc(RIVER_NAME[s.river_id] || s.river)} · ${esc(s.place)}</span></p>
      <p class="map-val">${pill(s.status, s.value)} <span class="strong num">${val(s.value, s.unit)}</span>${trend} <span class="muted small">· ${when}</span></p>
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

  const live = data.stations.filter((s) => s.quality === "ok" && s.status);
  const counts = order.map((l) => [l, live.filter((s) => s.status === l).length]).filter(([, n]) => n);
  set("t-rios", counts.length
    ? `${data.stations.length} estaciones; ${counts.map(([l, n]) => `${n} en ${l}`).join(", ")}.`
    : `${data.stations.length} estaciones, ninguna sobre un umbral.`);

  const top = data.rain_day && data.rain_day.stations[0];
  if (top) set("t-lluvia", `Mayor lluvia del ${dateLabel(data.rain_day.date)}: ${num(top.value_mm, 1)}${NBSP}mm en ${titleCase(top.name)}.`);

  const poechos = data.reservoirs.find((r) => /Poechos/i.test(r.name));
  const out = (data.pechp?.rows || []).find((r) => /descarga total/i.test(r.label));
  const bits = [];
  if (poechos) bits.push(`Poechos lleno al ${num(poechos.pct, 0)}${NBSP}%`);
  if (out && out.at_07h !== null) bits.push(`descargó ${val(out.at_07h, out.unit)} al Chira (07:00 del ${dateLabel(data.pechp.date)})`);
  if (bits.length) set("t-poechos", bits.join("; ") + ".");
}

// ---------- Bajo Piura ----------

function windowText(fromIso, toIso) {
  if (day(fromIso) === day(toIso)) return `el ${day(fromIso)}, entre las ${hour(fromIso)} y las ${hour(toIso)}`;
  return `entre el ${day(fromIso)} a las ${hour(fromIso)} y el ${day(toIso)} a las ${hour(toIso)}`;
}

// Llegada estimada a la ciudad: solo si la estación está sobre un umbral o subiendo y con dato al día.
function arrival(s) {
  if (s.quality !== "ok") return { text: "Sin dato reciente", moving: false };
  const links = s.downstream.filter((l) => isCity(l) && l.eta_from_local && l.eta_to_local);
  const moving = (s.status && s.status !== "normal") || s.trend.label === "subiendo";
  if (!moving || !links.length) return { text: "Sin subida ahora", moving: false };
  const first = links.map((l) => l.eta_from_local).sort()[0];
  const last = links.map((l) => l.eta_to_local).sort().pop();
  if (new Date(last).getTime() < Date.now()) return { text: "La hora estimada ya pasó", moving: false };
  return { text: windowText(first, last), moving: true };
}

function renderBajo(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by[CITY];
  const rows = PIURA_REACH.map(([code]) => by[code]).filter(Boolean).map((s) => ({ s, arr: s.code === CITY ? { text: "—", moving: false } : arrival(s) }));
  const anyMoving = rows.some((r) => r.arr.moving);
  // Primero, el estado en la ciudad: es la última medición antes del Bajo Piura.
  let lead = "Sin dato reciente del río en la ciudad. En el Bajo Piura no hay estación: la referencia es la ciudad (Puente Eguiguren).";
  if (city && city.quality === "ok" && city.value !== null) {
    const ref = city.status === "rojo" ? ", sobre el umbral rojo"
      : city.next_threshold && city.pct_next !== null ? `, ${num(city.pct_next)}${NBSP}% del umbral ${TH_NAME[city.next_threshold]}` : "";
    lead = `En la ciudad, el río Piura está en estado <strong>${status(city.status, city.value).label.toLowerCase()}</strong>: ${val(city.value, city.unit)}${ref}. En el Bajo Piura no hay estación: la referencia es la ciudad (Puente Eguiguren).`;
  }
  $("bajo-body").innerHTML = `<p class="lead">${lead}</p>
    <div class="table-wrap"><table class="reach">
      <thead><tr><th scope="col">Estación</th><th scope="col" class="r">Caudal</th><th scope="col">Llegaría a la ciudad</th></tr></thead>
      <tbody>${rows.map(({ s, arr }) => `<tr>
        <th scope="row">${esc(s.name)}<span class="cell-note">${esc(s.place)}</span></th>
        <td class="r num"><span class="strong">${val(s.value, s.unit)}</span><span class="cell-note">${s.quality === "ok" && s.trend.label ? TREND[s.trend.label] : "sin dato"}</span></td>
        <td>${pill(s.status, s.value)}<span class="cell-note${arr.moving ? " strong" : ""}">${arr.text === "—" ? "Es la ciudad" : arr.text}</span></td>
      </tr>`).join("")}</tbody>
    </table></div>
    ${anyMoving ? `<p class="small muted"><span class="estimate">Estimación</span> Hora de llegada estimada por el observatorio con las crecidas de 2026; no es un pronóstico oficial. Si llueve en la ciudad, el río puede subir antes.</p>` : ""}`;

  const facts = [
    ["124 km", "de río sin estación, desde Puente Eguiguren hasta el mar."],
    ["2017", "el Bajo Piura se inundó a la misma hora que la ciudad, hacia las 06:00 (INDECI)."],
  ];
  $("bajo-facts").innerHTML = `<dl>${facts.map(([k, v]) => `<div><dt class="num">${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <p class="more"><a href="que-hacer.html">Qué hacer y teléfonos</a><br><a href="impactos.html">Qué pasó en cada zona</a></p>`;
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
        <p class="warning-meta">${pill(w.level)} N.° ${esc(w.number)} · emitido el ${dayHour(w.issued_utc)}</p>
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

// ---------- Río Piura: tres estaciones en un gráfico ----------

function renderFlow(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const series = PIURA_REACH.filter(([code]) => by[code]).map(([code, cls]) => ({ name: by[code].name.replace("Puente ", ""), cls, pts: seriesOf(by[code]) }));
  const box = $("flow-chart");
  $("flow-legend").innerHTML = series.map((s) => `<span class="legend-item"><span class="sw ${s.cls}"></span>${esc(s.name)}</span>`).join("");
  lineChart(box, { series, unit: "m3/s", ...window72(), now: Date.now(), endLabels: (box.clientWidth || 600) >= 560, height: 320, label: "Caudal de las últimas 72 horas en Ñácara, Tambogrande y Eguiguren" });

  const times = [...new Set(series.flatMap((s) => s.pts.map(([t]) => t)))].sort((a, b) => b - a);
  const maps = series.map((s) => new Map(s.pts));
  $("flow-table").innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th>${series.map((s) => `<th scope="col" class="r">${esc(s.name)}</th>`).join("")}</tr></thead><tbody>${
    times.map((t) => `<tr><td>${dayHour(t)}</td>${maps.map((mp) => `<td class="r num">${num(mp.get(t))}</td>`).join("")}</tr>`).join("")
  }</tbody></table>`;
}

// ---------- Estaciones (tabla) ----------

function sparkline(station) {
  const pts = seriesOf(station).filter(([, v]) => v !== null);
  if (pts.length < 2) return "";
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const vs = pts.map(([, v]) => v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi === lo) { hi += 1; lo -= 1; }
  const W = 120, H = 28;
  const d = pts.map(([t, v], i) => `${i ? "L" : "M"}${((t - t0) / (t1 - t0 || 1) * W).toFixed(1)},${(H - 3 - (v - lo) / (hi - lo) * (H - 6)).toFixed(1)}`).join("");
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="series c3" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}

function thresholdCell(s) {
  if (s.value === null) return "—";
  if (s.status === "rojo" && s.thresholds.red) return `Sobre el umbral rojo<span class="cell-note">${val(s.thresholds.red, s.unit)}</span>`;
  if (!s.next_threshold || s.pct_next === null) return `<span class="muted">Sin umbrales</span>`;
  return `${num(s.pct_next)}${NBSP}%<span class="cell-note">del umbral ${TH_NAME[s.next_threshold]}, ${val(s.thresholds[s.next_threshold], s.unit)}</span>`;
}

function stationRow(s, data) {
  const stale = isStale(s.time_local, data);
  const when = s.time_local ? `${hour(s.time_local)}${stale ? `<span class="cell-note">${ago(s.time_local)}</span>` : ""}` : "Sin dato en 72 h";
  let official = "";
  if (s.status_official && s.status && s.status_official !== s.status) {
    official = `<span class="cell-note">SENAMHI lo muestra en ${status(s.status_official).label.toLowerCase()}</span>`;
  }
  return `<tr data-code="${esc(s.code)}">
    <th scope="row" class="c-name"><button class="name-btn" type="button" data-code="${esc(s.code)}">${esc(s.name)}</button><span class="cell-note">${esc(s.place)}</span></th>
    <td class="c-value r num${stale ? " old" : ""}">${val(s.value, s.unit)}</td>
    <td class="c-trend">${trendCell(s.trend, s.unit)}</td>
    <td class="c-state">${pill(s.status, s.value)}${official}</td>
    <td class="c-th">${thresholdCell(s)}</td>
    <td class="c-spark">${sparkline(s)}</td>
    <td class="c-when r${stale ? " stale" : ""}">${when}</td>
  </tr>`;
}

function stationTable(list, data, gapRow) {
  return `<table class="stations">
    <thead><tr><th scope="col">Estación</th><th scope="col" class="r">Caudal o nivel</th><th scope="col">Tendencia</th><th scope="col">Estado</th><th scope="col">Respecto al umbral</th><th scope="col">72 horas</th><th scope="col" class="r">Hora del dato</th></tr></thead>
    <tbody>${list.map((s) => stationRow(s, data)).join("")}${gapRow || ""}</tbody>
  </table>`;
}

function renderStations(data) {
  const groups = {};
  for (const s of data.stations) (groups[s.river_id] ||= []).push(s);
  let html = "";
  for (const [rid, list] of Object.entries(groups)) {
    list.sort((a, b) => a.order - b.order);
    const title = RIVER_NAME[rid] || rid;
    const summary = data.summary.find((r) => r.river_id === rid);
    if (rid === "piura") {
      const gap = `<tr class="gap-row"><th scope="row" class="c-name">Bajo Piura<span class="cell-note">Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Sechura</span></th><td colspan="6">Sin estación de medición.</td></tr>`;
      const tributaries = list.filter((s) => !s.key);
      html += `<h3 class="group-title">${title}</h3>${stationTable(list.filter((s) => s.key), data, gap)}
        <details class="fold"><summary><span>Afluentes en la sierra (${tributaries.length})</span></summary>${stationTable(tributaries, data)}</details>`;
    } else {
      const open = !summary?.context_only && summary?.worst_status && summary.worst_status !== "normal";
      const where = summary && !summary.context_only ? ` · ${status(summary.status, summary.value).label.toLowerCase()} en ${esc(summary.station_name)}` : " · solo de referencia";
      html += `<details class="fold"${open ? " open" : ""}><summary><span>${title}${where}</span></summary>${stationTable(list, data)}</details>`;
    }
  }
  $("cards").innerHTML = html;
  $("cards").querySelectorAll(".name-btn").forEach((el) =>
    el.addEventListener("click", () => {
      select(el.dataset.code);
      $("hydro").scrollIntoView({ behavior: SMOOTH, block: "start" });
      $("chart-title").focus({ preventScroll: true });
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
  const now = station.value === null ? null : station.status;
  $("chart-legend").innerHTML = `<h3>Umbrales de SENAMHI</h3>` + (rows.length
    ? `<table class="levels"><tbody>${rows.map(([key, name, v]) => `<tr${now === key ? ' class="current"' : ""}><td><span class="chip s-${key}" aria-hidden="true"></span>${name}</td><td class="r num">desde ${val(v, station.unit)}</td></tr>`).join("")}
      <tr${now === "normal" ? ' class="current"' : ""}><td><span class="chip s-normal" aria-hidden="true"></span>Normal</td><td class="r num">menos de ${val(rows[rows.length - 1][2], station.unit)}</td></tr></tbody></table>`
    : `<p class="small muted">SENAMHI no publica umbrales para esta estación.</p>`);

  const refs = [];
  if (station.peak_72h) refs.push(["Máximo de las últimas 72 horas", station.peak_72h.value, dayHour(station.peak_72h.time_local)]);
  for (const sp of station.season_peaks || []) refs.push([`Máximo de la temporada ${sp.season}`, sp.value, dayHour(sp.time_local)]);
  if (station.daily && station.daily.previous_year !== null) refs.push(["Mismo día del año anterior", station.daily.previous_year, "valor diario de SENAMHI"]);
  for (const h of station.historical_peaks || []) refs.push([h.event, h.value, `${h.reference_station} (otra estación)`]);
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

function renderRain(data) {
  const now = data.rain_now || [];
  const yesterday = data.rain_day;
  let html = "";
  if (yesterday && yesterday.stations.length) {
    // SENAMHI publica algunas estaciones dos veces con las mismas coordenadas (MORROPON y MORROPON-2):
    // se muestra una sola, la de mayor lluvia (la lista viene ordenada de mayor a menor).
    const seen = new Set();
    const unique = yesterday.stations.filter((s) => {
      const key = String(s.code).split("_").slice(0, 2).join("_");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const shown = unique.slice(0, 8);
    // Dos estaciones distintas con el mismo nombre se distinguen por su código.
    const repeated = new Set(shown.map((s) => titleCase(s.name)).filter((n, i, all) => all.indexOf(n) !== i));
    const items = shown.map((s) => ({
      name: titleCase(s.name),
      note: titleCase(s.district) + (repeated.has(titleCase(s.name)) ? ` · estación ${s.code}` : "") + (s.extreme ? ` · ${s.extreme.toLowerCase()}` : ""),
      value: s.value_mm, text: `${num(s.value_mm, 1)}${NBSP}mm`, flag: (s.extreme_level || 0) >= 3,
    }));
    html += `<div><h2>Dónde llovió más el ${dateLabel(yesterday.date)}</h2>
      <table class="bars"><tbody>${barRows(items)}</tbody></table>
      <p class="small muted">Las 8 primeras de ${unique.length} estaciones de SENAMHI en Piura. La barra de otro color marca un día extremadamente lluvioso para esa estación.</p></div>`;
  }
  if (now.length) {
    // La columna de 24 horas solo aparece si alguna estación tiene datos suficientes.
    const sum = (r) => (r.sum_24h_mm === null || r.hours_24h < 20 ? null : r.sum_24h_mm);
    const with24 = now.some((r) => sum(r) !== null);
    html += `<div><h2>Lluvia de la última hora en la parte alta de los ríos</h2>
      <div class="table-wrap"><table><thead><tr><th scope="col">Estación</th><th scope="col" class="r">Última hora</th>${with24 ? `<th scope="col" class="r">24 horas</th>` : ""}</tr></thead><tbody>${
        now.map((r) => `<tr><th scope="row">${esc(r.name)}<span class="cell-note">Cuenca del ${esc(r.basin)}${r.time_local ? " · " + hour(r.time_local) : ""}</span></th><td class="r num">${r.last_hour_mm === null ? "—" : num(r.last_hour_mm, 1) + NBSP + "mm"}</td>${with24 ? `<td class="r num">${sum(r) === null ? `<span class="muted">—</span>` : num(sum(r), 1) + NBSP + "mm"}</td>` : ""}</tr>`).join("")
      }</tbody></table></div>
      <p class="small muted">Esta lluvia llega al río horas después (<a href="rio.html">cómo funciona el río</a>).${with24 ? " La columna de 24 horas queda vacía si faltan datos." : ""}</p></div>`;
  }
  $("rain-body").innerHTML = html || `<p class="muted">Sin datos de lluvia en la última consulta.</p>`;
}

function renderReservoirs(data) {
  const items = data.reservoirs.map((r) => ({ name: r.name, note: `Cuenca del ${r.basin} · ${dateLabel(r.date)}`, value: r.pct, max: 100, text: `${num(r.pct, 1)}${NBSP}%` }));
  const r = data.pechp && data.pechp.rows.length ? data.pechp : null;
  const cell = (v, unit) => (v === null ? "—" : num(v, unit === "m3/s" ? 0 : 2));
  const label = (text) => text.replace("Poechos: cota", "Poechos: altura del agua (cota)");
  const table = (rows) => `<div class="table-wrap"><table><thead><tr><th scope="col">Punto</th><th scope="col" class="r">07:00</th><th scope="col" class="r">Máx. 24 h</th></tr></thead><tbody>${
    rows.map((row) => `<tr><th scope="row">${esc(label(row.label))}<span class="cell-note">${unitLabel(row.unit)}</span></th><td class="r num">${cell(row.at_07h, row.unit)}</td><td class="r num">${cell(row.max_24h, row.unit)}</td></tr>`).join("")
  }</tbody></table></div>`;
  const isChira = (row) => /Poechos|Chira|Ardilla|Sullana/i.test(row.label);
  const chira = r ? r.rows.filter(isChira) : [];
  const piura = r ? r.rows.filter((row) => !isChira(row)) : [];
  // Si el último informe publicado es de días anteriores, se dice antes de las tablas: sus caudales
  // pueden ser mucho más altos o más bajos que los de SENAMHI de hoy.
  const days = r ? Math.round((Date.parse(data.generated_at_local.slice(0, 10)) - Date.parse(r.date)) / 86400000) : 0;
  const age = days >= 1
    ? `<p class="small"><strong>El informe es de hace ${days === 1 ? "1 día" : days + " días"}.</strong> Los caudales de SENAMHI en <a href="rios.html">Ríos y estaciones</a> son más recientes.</p>`
    : "";

  $("res-body").innerHTML = items.length
    ? `<h2>Llenado de los reservorios</h2><table class="bars fill"><tbody>${barRows(items)}</tbody></table>
      <p class="small muted">Fuente: SENAMHI. Los dos reservorios están en la cuenca del Chira.</p>`
    : `<p class="muted">Sin datos de reservorios.</p>`;

  $("pechp").innerHTML = r
    ? `<h2 class="spaced">Informe diario del PECHP, ${dateLabel(r.date)}</h2>${age}
      <div class="cols">
        ${chira.length ? `<div><h3>Poechos y el río Chira</h3>${table(chira)}</div>` : ""}
        ${piura.length ? `<div><h3>Río Piura</h3>${table(piura)}</div>` : ""}
      </div>
      <p class="small muted">Proyecto Especial Chira-Piura (PECHP), del Gobierno Regional Piura. Puente Sánchez Cerro y Puente Eguiguren son estaciones distintas de la ciudad. <a href="${safeUrl(r.url)}" rel="noopener">Fuente</a></p>`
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
  if ($("flow-chart")) renderFlow(data);
  if ($("chart")) renderDetail();
}

function render(data, fromCache) {
  state.data = data;
  state.fromCache = fromCache;
  // Las secciones se muestran antes de dibujar los gráficos, que necesitan su ancho real.
  for (const id of ["bajo", "warnings", "rivers", "reservoirs"]) if ($(id)) $(id).hidden = false;
  if ($("snapshot")) $("snapshot").open = false;
  renderHeader(data, fromCache);
  if ($("rain-notice")) renderRainNotice(data);
  if ($("situation")) renderSituation(data);
  if ($("map-stations")) renderMap(data);
  if ($("tiles")) renderTiles(data);
  if ($("bajo-body")) renderBajo(data);
  if ($("hydro-warnings")) renderWarnings(data);
  if ($("flow-chart")) renderFlow(data);
  if ($("cards")) { renderStations(data); setupDetail(data); }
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
    const same = state.data && !state.fromCache && data.generated_at_utc === state.data.generated_at_utc;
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
    } else if (state.fromCache) {
      renderHeader(state.data, true);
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
