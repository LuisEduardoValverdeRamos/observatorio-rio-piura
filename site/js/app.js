"use strict";

// Todo lo que muestra la página viene de data/latest.json; aquí no hay valores ni umbrales fijos.
const DATA_URL = "data/latest.json";
const BULLETIN_URL = "data/boletin.txt";
const CACHE_KEY = "observatorio-piura:latest";
const REFRESH_MS = 10 * 60 * 1000;
const NBSP = "\u00a0";

const STATUS = {
  normal: { label: "NORMAL", cls: "s-normal" },
  amarillo: { label: "AMARILLO", cls: "s-amarillo" },
  naranja: { label: "NARANJA", cls: "s-naranja" },
  rojo: { label: "ROJO", cls: "s-rojo" },
};
const NO_STATUS = { label: "SIN UMBRAL", cls: "s-none" };
const NO_DATA = { label: "SIN DATO", cls: "s-none" };
const TH_NAME = { yellow: "amarillo", orange: "naranja", red: "rojo" };
const UNIT = { "m3/s": "m³/s", m: "m", mm: "mm", MMC: "millones de m³", mmc: "millones de m³", msnm: "m s. n. m." };
const TREND = { subiendo: "↑ subiendo", estable: "→ estable", bajando: "↓ bajando" };
const RIVER_TEXT = {
  piura: ["Río Piura", "De la cuenca alta a la ciudad, en el sentido del agua."],
  chira: ["Río Chira", "De la frontera con Ecuador al Bajo Chira, en el sentido del agua."],
  tumbes: ["Río Tumbes", "Contexto: misma dirección zonal de SENAMHI. No pasa por Piura."],
};
const TZ = "America/Lima";
const hourFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, day: "numeric", month: "short" });

let state = { data: null, selected: null };

const $ = (id) => document.getElementById(id);

function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function num(v, dec = 0) {
  if (v === null || v === undefined || Number.isNaN(v)) return "s/d";
  const [int, frac] = Math.abs(v).toFixed(dec).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return (v < 0 ? "−" : "") + grouped + (frac ? "," + frac : "");
}

function decimals(unit) {
  return unit === "m" ? 2 : 0;
}

function val(v, unit) {
  return `${num(v, decimals(unit))}${NBSP}${UNIT[unit] || esc(unit)}`;
}

function signed(v, unit) {
  if (v === null || v === undefined) return "s/d";
  const shown = Number(Math.abs(v).toFixed(decimals(unit)));
  const sign = shown === 0 ? "±" : v > 0 ? "+" : "−";
  return sign + val(shown, unit);
}

function hour(iso) {
  return iso ? hourFmt.format(new Date(iso)) : "s/d";
}

function dayHour(iso) {
  if (!iso) return "s/d";
  const d = new Date(iso);
  return `${dayFmt.format(d).replace(".", "")} ${hourFmt.format(d)}`;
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

function trendText(t, unit) {
  if (!t || !t.label) return "sin dato de tendencia";
  const ref = t.delta_6h !== null ? ` (${signed(t.delta_6h, unit)} en 6 h)` : t.delta_3h !== null ? ` (${signed(t.delta_3h, unit)} en 3 h)` : "";
  return TREND[t.label] + ref;
}

// Solo enlaces web seguros o teléfonos: los href vienen de archivos de configuración.
function safeUrl(url) {
  return /^(https:|tel:)/i.test(String(url || "")) ? esc(url) : "#";
}

// Fechas en texto de SENAMHI ("lunes, 30 de noviembre de 2026 a las 00:00 horas") → "30 nov, 00:00".
function senamhiDate(text) {
  const m = String(text || "").toLowerCase().match(/(\d{1,2}) de ([a-záéíóú]+)(?: de \d{4})?(?: a las (\d{1,2}:\d{2}))?/);
  if (!m) return esc(text);
  const month = m[2].slice(0, 3).replace("sep", "set");
  return `${Number(m[1])} ${month}${m[3] ? ", " + m[3] : ""}`;
}

function warningLevel(name) {
  return { extrema: "extremo", fuerte: "fuerte", moderada: "moderado" }[String(name).toLowerCase()] || String(name).toLowerCase();
}

function isRain(title) {
  return /PRECIPITACI|LLUVIA|TORMENTA|CHUBASCO/i.test(title);
}

function seriesOf(station) {
  // Las horas de la serie vienen en hora de Lima sin zona: se agrega el desfase fijo de Lima (−05:00).
  return station.series_72h.map(([t, v]) => [new Date(t + ":00-05:00").getTime(), v]);
}

// ---------- Situación actual ----------

const TREND_WORD = { subiendo: "Subiendo", estable: "Estable", bajando: "Bajando" };

function renderHeader(data, fromCache) {
  const gen = data.generated_at_utc;
  let text = `Actualizado ${ago(gen)} (${dayHour(gen)}, hora de Perú).`;
  if (fromCache) text += " Sin conexión: se muestran los últimos datos guardados en este teléfono.";
  $("updated").textContent = text;

  const banner = $("stale");
  const stale = data.stations.filter((s) => s.key && isStale(s.time_local, data));
  const msgs = [];
  if (isStale(gen, data)) {
    msgs.push(`Datos desactualizados: la última actualización del observatorio fue ${ago(gen)}. Consulte el Observatorio SENAMHI.`);
  } else if (stale.length) {
    msgs.push(`Dato desactualizado en: ${stale.map((s) => `${s.name} (${s.time_local ? ago(s.time_local) : "sin dato"})`).join(", ")}.`);
  }
  const failed = data.sources.filter((s) => !s.ok);
  if (failed.length) msgs.push(`En la última consulta fallaron ${failed.length} fuente(s); se muestra el último dato conocido.`);
  banner.hidden = !msgs.length;
  banner.textContent = msgs.join(" ");
}

function stat(label, valueHtml) {
  return `<div class="stat"><dt>${label}</dt><dd>${valueHtml}</dd></div>`;
}

// Bloque por río al estilo de las fichas de estación de los servicios hidrológicos:
// valor, tendencia y estado en una fila, y debajo de dónde sale el dato y con qué umbral se compara.
function riverBlock(title, s, data, extra) {
  const th = s.thresholds;
  const stale = s.quality !== "ok";
  let ref = "";
  if (s.value !== null && s.status === "rojo" && th.red) {
    ref = `Está por encima del umbral rojo de SENAMHI (${val(th.red, s.unit)}).`;
  } else if (s.value !== null && s.next_threshold) {
    ref = `El umbral ${TH_NAME[s.next_threshold]} de SENAMHI empieza en ${val(th[s.next_threshold], s.unit)}.`;
  }
  const when = s.time_local
    ? `${esc(s.name)}, dato de las ${hour(s.time_local)}${stale ? ` (desactualizado: ${ago(s.time_local)})` : ""}.`
    : `${esc(s.name)}: sin dato en las últimas 72 horas.`;
  return `<section class="river">
    <h2>${title}</h2>
    <dl class="stats">
      ${stat("Estado", pill(s.status, s.value))}
      ${stat(s.variable === "level" ? "Nivel" : "Caudal", `<span class="num">${val(s.value, s.unit)}</span>`)}
      ${stat("Tendencia", stale ? "Sin dato" : TREND_WORD[s.trend.label] || "Sin dato")}
    </dl>
    <p class="stat-note">${when} ${ref}</p>
    ${extra.filter(Boolean).map((t) => `<p>${t}</p>`).join("")}
  </section>`;
}

function renderSituation(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  let html = "";

  const rain = data.weather_warnings.filter((w) => isRain(w.title) && (w.level_code || 0) >= 3);
  if (rain.length) {
    const parts = rain.map((w) => w.status === "Próximo"
      ? `N.° ${esc(w.number)} (nivel ${warningLevel(w.level)}, desde el ${senamhiDate(w.start)})`
      : `N.° ${esc(w.number)} (nivel ${warningLevel(w.level)}, vigente hasta el ${senamhiDate(w.end)})`);
    html += `<div class="notice">
      <h2>Lluvias</h2>
      <p>SENAMHI tiene ${rain.length === 1 ? "un aviso" : rain.length + " avisos"} de lluvia para la costa norte: ${parts.join(" y ")}. <a href="#warnings">Ver los avisos</a>.</p>
      <p>En 2023 la lluvia local, no el río, inundó unas 50 cuencas ciegas en Cura Mori y 35 en Catacaos (INDECI).</p>
    </div>`;
  }

  const city = by["210503"];
  if (city) {
    const extra = [upstreamText(by, data)];
    if (city.quality === "ok" && city.status && city.status !== "normal") {
      extra.push("El Bajo Piura no tiene medición propia. En 2017 se inundó a la misma hora que la ciudad.");
    }
    html += riverBlock("Río Piura en la ciudad de Piura", city, data, extra);
  }

  const amotape = by["47E0B1DE"];
  if (amotape) {
    const extra = [];
    const warn = data.hydro_warnings.find((w) => /SIM[OÓ]N RODR[IÍ]GUEZ/i.test(w.station));
    if (warn && warn.danger) {
      extra.push(`<span class="warning-text"><span class="warning-icon" aria-hidden="true">!</span><strong>Aviso hidrológico de SENAMHI N.° ${esc(warn.number)}: ${esc(warn.danger.split(". ")[0].replace(/\.$/, "").toLowerCase())}.</strong></span>`);
    }
    extra.push("El Chira pasa por Sullana y Amotape. No pasa por el Bajo Piura.");
    html += riverBlock("Río Chira en Amotape", amotape, data, extra);
  }
  // Solo se reemplaza si cambió, para que el lector de pantalla no lo repita en cada refresco.
  if ($("situation").innerHTML !== html) $("situation").innerHTML = html;
}

// Qué viene de aguas arriba. No basta la tendencia de las últimas horas: se mira si en las últimas
// 36 h pasó una crecida por Ñácara o Tambogrande que todavía puede estar en camino (auditoría de rigor).
function upstreamText(by, data) {
  const up = ["47E0415A", "47E0522C"].map((c) => by[c]).filter(Boolean);
  const noData = up.filter((s) => s.quality !== "ok");
  const alert = up.filter((s) => s.quality === "ok" && s.status && s.status !== "normal");
  const rising = up.filter((s) => s.quality === "ok" && s.trend.label === "subiendo");
  const now = Date.now();
  const hoursSince = (s) => (now - new Date(s.peak_72h.time_local).getTime()) / 3600e3;
  // Tiempo máximo observado hasta la ciudad (transit.yml); 36 h si no hay dato.
  const maxTransit = (s) => {
    const hours = s.downstream.filter(isCity).map((l) => l.hours_max || 0);
    return hours.length ? Math.max(...hours) : 36;
  };
  const crests = up.filter((s) => s.quality === "ok" && s.peak_72h && hoursSince(s) <= 36
    && s.peak_72h.value >= 1.2 * (s.value || 0) && s.peak_72h.value >= 300);
  const onTheWay = crests.filter((s) => hoursSince(s) <= maxTransit(s));
  const names = (list) => list.map((s) => esc(s.name)).join(" y ");
  const parts = [];
  if (alert.length) parts.push(`Aguas arriba, ${names(alert)} ${alert.length > 1 ? "están" : "está"} en ${status(alert[0].status).label.toLowerCase()}: esa agua llega a la ciudad en horas (ver <a href="#bajo">Bajo Piura</a>).`);
  else if (rising.length) parts.push(`Aguas arriba, el caudal sube en ${names(rising)}.`);
  if (!alert.length && onTheWay.length) {
    parts.push(onTheWay.map((s) => `Por ${esc(s.name)} pasó una crecida hace ${Math.round(hoursSince(s))} h (${val(s.peak_72h.value, s.unit)}); puede estar en camino.`).join(" "));
  } else if (!alert.length && !rising.length && crests.length) {
    parts.push(`La crecida que pasó por ${names(crests)} en las últimas 36 h ya debería haber llegado a la ciudad, según los tiempos observados.`);
  }
  if (!parts.length && !noData.length) parts.push("Aguas arriba, en las últimas 36 h no pasó ninguna crecida por Ñácara ni Tambogrande.");
  if (noData.length) parts.push(`Sin dato reciente de ${names(noData)}.`);
  return parts.join(" ");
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
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="series" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}

function levelOf(value, th) {
  if (value === null || value === undefined) return null;
  if (th.red !== null && value >= th.red) return "rojo";
  if (th.orange !== null && value >= th.orange) return "naranja";
  if (th.yellow !== null && value >= th.yellow) return "amarillo";
  return th.yellow === null && th.orange === null && th.red === null ? null : "normal";
}

function thresholdCell(s) {
  if (s.value === null) return "—";
  if (s.status === "rojo" && s.thresholds.red) return `Sobre el rojo (${val(s.thresholds.red, s.unit)})`;
  if (!s.next_threshold || s.pct_next === null) return `<span class="muted">Sin umbrales</span>`;
  return `${num(s.pct_next)} % del ${TH_NAME[s.next_threshold]} (${val(s.thresholds[s.next_threshold], s.unit)})`;
}

function stationRow(s, data) {
  const stale = isStale(s.time_local, data);
  const when = s.time_local ? `${hour(s.time_local)}${stale ? " · desactualizado" : ""}` : "Sin dato en 72 h";
  let official = "";
  if (s.status_official && s.status && s.status_official !== s.status) {
    official = `<span class="cell-note">En el mapa de SENAMHI: ${status(s.status_official).label.toLowerCase()}</span>`;
  }
  return `<tr data-code="${esc(s.code)}">
    <th scope="row" class="c-name"><button class="name-btn" type="button" data-code="${esc(s.code)}">${esc(s.name)}</button><span class="cell-note">${esc(s.place)}</span></th>
    <td class="c-value r num${stale ? " old" : ""}">${val(s.value, s.unit)}</td>
    <td class="c-trend">${trendText(s.trend, s.unit)}</td>
    <td class="c-state">${pill(s.status, s.value)}${official}</td>
    <td class="c-th">${thresholdCell(s)}</td>
    <td class="c-spark">${sparkline(s)}</td>
    <td class="c-when${stale ? " stale" : ""}">${when}</td>
  </tr>`;
}

function stationTable(list, data, gapRow) {
  return `<table class="stations">
    <thead><tr><th scope="col">Estación</th><th scope="col" class="r">Caudal o nivel</th><th scope="col">Tendencia</th><th scope="col">Estado</th><th scope="col">Respecto al umbral</th><th scope="col">72 horas</th><th scope="col">Hora del dato</th></tr></thead>
    <tbody>${list.map((s) => stationRow(s, data)).join("")}${gapRow || ""}</tbody>
  </table>`;
}

function renderCards(data) {
  const groups = {};
  for (const s of data.stations) (groups[s.river_id] ||= []).push(s);
  let html = "";
  for (const [rid, list] of Object.entries(groups)) {
    list.sort((a, b) => a.order - b.order);
    const [title, sub] = RIVER_TEXT[rid] || [rid, ""];
    const summary = data.summary.find((r) => r.river_id === rid);
    if (rid === "piura") {
      const gap = `<tr class="gap-row"><th scope="row" class="c-name">Bajo Piura<span class="cell-note">Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Bernal, Vice, Sechura</span></th>
        <td colspan="6">Sin estación de medición. Desde Puente Eguiguren hasta el mar hay unos 124 km de río sin ninguna estación (cálculo del observatorio sobre el eje oficial de la ANA).</td></tr>`;
      html += `<h3 class="river-title">${esc(title)}</h3><p class="river-sub">${esc(sub)}</p>
        ${stationTable(list.filter((s) => s.key), data, gap)}
        <details class="fold"><summary><span>Afluentes de la cuenca alta (${list.filter((s) => !s.key).length} estaciones)</span></summary>${stationTable(list.filter((s) => !s.key), data)}</details>`;
    } else {
      const open = !summary?.context_only && summary?.worst_status && summary.worst_status !== "normal";
      const state = summary && !summary.context_only ? `: ${status(summary.status, summary.value).label.toLowerCase()} en ${esc(summary.station_name)}` : "";
      html += `<details class="fold"${open ? " open" : ""}><summary><span>${esc(title)}${state}</span></summary>
        <p class="river-sub">${esc(sub)}</p>${stationTable(list, data)}</details>`;
    }
  }
  $("cards").innerHTML = html;
  $("cards").querySelectorAll(".name-btn").forEach((el) =>
    el.addEventListener("click", () => {
      select(el.dataset.code);
      $("hydro").scrollIntoView({ behavior: "smooth", block: "start" });
      $("chart-title").focus({ preventScroll: true });
    })
  );
}

// ---------- Hidrograma ----------

function niceStep(range) {
  const raw = range / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10;
}

function renderChart(station, data) {
  const box = $("chart");
  const pts = seriesOf(station);
  const valid = pts.filter(([, v]) => v !== null);
  $("chart-title").textContent = `${station.name}: ${station.variable === "level" ? "nivel" : "caudal"} de las últimas 72 horas`;
  renderChartSide(station);
  if (valid.length < 2) {
    box.innerHTML = `<p class="muted">Sin datos suficientes para graficar.</p>`;
    $("chart-note").textContent = "";
    $("chart-refs").innerHTML = "";
    $("chart-table").innerHTML = "";
    return;
  }
  const W = Math.max(300, box.clientWidth || 600), H = 240;
  const m = { l: 46, r: 10, t: 14, b: 26 };
  const now = Date.now();
  const tMax = Math.max(now, valid[valid.length - 1][0]);
  const tMin = tMax - 72 * 3600e3;
  const vs = valid.map(([, v]) => v);
  const th = station.thresholds;
  let hi = Math.max(...vs);
  let lo = Math.min(0, ...vs);
  const nextLimit = station.next_threshold ? th[station.next_threshold] : null;
  if (nextLimit) hi = Math.max(hi, nextLimit);
  if (station.status === "rojo" && th.red) hi = Math.max(hi, th.red);
  hi *= 1.08;
  const step = niceStep(hi - lo);
  hi = Math.ceil(hi / step) * step;
  const x = (t) => m.l + (t - tMin) / (tMax - tMin) * (W - m.l - m.r);
  const y = (v) => H - m.b - (v - lo) / (hi - lo) * (H - m.t - m.b);

  let grid = "";
  for (let v = lo; v <= hi + 1e-9; v += step) {
    grid += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${num(v, step < 1 ? 1 : 0)}</text>`;
  }
  let xAxis = "";
  const first = new Date(tMin);
  first.setUTCMinutes(0, 0, 0);
  for (let t = first.getTime(); t <= tMax; t += 3600e3) {
    const hLima = (new Date(t).getUTCHours() + 19) % 24;
    if (t < tMin || hLima % (W < 480 ? 24 : 12) !== 0) continue;
    const label = hLima === 0 ? dayFmt.format(new Date(t)).replace(".", "") : "12:00";
    xAxis += `<line x1="${x(t)}" x2="${x(t)}" y1="${m.t}" y2="${H - m.b}"/><text x="${x(t)}" y="${H - 8}" text-anchor="middle">${label}</text>`;
  }

  let ths = "";
  const hidden = [];
  for (const k of ["yellow", "orange", "red"]) {
    if (th[k] === null || th[k] === undefined) continue;
    if (th[k] > hi) { hidden.push(`${TH_NAME[k]} ${val(th[k], station.unit)}`); continue; }
    ths += `<g class="th th-${k}"><line x1="${m.l}" x2="${W - m.r}" y1="${y(th[k])}" y2="${y(th[k])}"/><text x="${m.l + 6}" y="${y(th[k]) - 5}">Umbral ${TH_NAME[k]} · ${val(th[k], station.unit)}</text></g>`;
  }

  // Tramos continuos: la línea y el área se cortan donde falta un dato.
  const runs = [];
  let run = null;
  for (const [t, v] of pts) {
    if (v === null || t < tMin) { run = null; continue; }
    if (!run) runs.push(run = []);
    run.push([x(t).toFixed(1), y(v).toFixed(1)]);
  }
  const d = runs.map((r) => "M" + r.map((q) => q.join(",")).join("L")).join("");
  const base = y(lo).toFixed(1);
  const area = runs.filter((r) => r.length > 1).map((r) => `M${r[0][0]},${base}L${r.map((q) => q.join(",")).join("L")}L${r[r.length - 1][0]},${base}Z`).join("");
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hidrograma de ${esc(station.name)} en las últimas 72 horas">
      <g class="grid axis">${grid}</g><g class="axis">${xAxis}</g>${ths}
      <path class="area" d="${area}"/><path class="series" d="${d}"/>
      <g class="axis"><line class="now" x1="${x(now)}" x2="${x(now)}" y1="${m.t}" y2="${H - m.b}"/><text x="${x(now) - 3}" y="${m.t + 10}" text-anchor="end">ahora</text></g>
      <line class="cross" id="cross" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>
      <circle class="dot" id="dot" r="4" visibility="hidden"/>
      <rect id="hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
    </svg><div class="tip" id="tip" hidden></div>`;

  const svg = box.querySelector("svg");
  const hit = $("hit"), cross = $("cross"), dot = $("dot"), tip = $("tip");
  const move = (ev) => {
    const rect = svg.getBoundingClientRect();
    const px = (ev.clientX - rect.left) * (W / rect.width);
    const t = tMin + (px - m.l) / (W - m.l - m.r) * (tMax - tMin);
    let best = valid[0];
    for (const p of valid) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
    const cx = x(best[0]), cy = y(best[1]);
    cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", cx); dot.setAttribute("cy", cy); dot.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.textContent = `${dayHour(best[0])} · ${val(best[1], station.unit)}`;
    const left = Math.min(Math.max(cx * rect.width / W, 70), rect.width - 70);
    tip.style.left = `${left}px`;
  };
  const leave = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerdown", move);
  hit.addEventListener("pointerleave", leave);

  // Referencias para comparar, en tabla (como las fichas de estación de NOAA y de la oficina suiza).
  const refs = [];
  if (station.peak_72h) refs.push(["Máximo de las últimas 72 horas", station.peak_72h.value, dayHour(station.peak_72h.time_local)]);
  for (const sp of station.season_peaks || []) refs.push([`Máximo archivado de la temporada ${sp.season}`, sp.value, dayHour(sp.time_local)]);
  const daily = station.daily;
  if (daily && daily.previous_year !== null) refs.push(["Mismo día del año hidrológico anterior", daily.previous_year, "valor diario de SENAMHI"]);
  for (const h of station.historical_peaks || []) refs.push([h.event, h.value, `${h.reference_station}. ${h.source}`]);
  $("chart-refs").innerHTML = refs.length
    ? `<h3>Para comparar</h3><div class="table-wrap"><table class="refs"><thead><tr><th scope="col">Referencia</th><th scope="col" class="r">${station.variable === "level" ? "Nivel" : "Caudal"}</th></tr></thead><tbody>${
      refs.map(([label, v, detail]) => `<tr><th scope="row">${esc(label)}<span class="cell-note">${esc(detail)}</span></th><td class="r num">${val(v, station.unit)}</td></tr>`).join("")
    }</tbody></table></div>`
    : "";
  const notes = [];
  if (hidden.length) notes.push(`Umbrales fuera del gráfico: ${hidden.join(", ")}.`);
  if ((station.historical_peaks || []).length) notes.push("Las cifras históricas se midieron en otras estaciones del mismo río: no se comparan una a una con las de hoy.");
  if (station.thresholds_source === "config") notes.push("Umbrales de SENAMHI guardados por el observatorio (la API no los devolvió en esta consulta).");
  notes.push(`Fuente: ${station.source}. Datos provisionales, sujetos a revisión.`);
  $("chart-note").textContent = notes.join(" ");

  $("chart-table").innerHTML = `<table><thead><tr><th>Hora (Perú)</th><th class="r">${esc(UNIT[station.unit] || station.unit)}</th></tr></thead><tbody>${
    pts.slice().reverse().map(([t, v]) => `<tr><td>${dayHour(t)}</td><td class="r num">${v === null ? "s/d" : num(v, decimals(station.unit))}</td></tr>`).join("")
  }</tbody></table>`;
}

// Junto al gráfico: los umbrales de SENAMHI de la estación y la descarga del archivo.
function renderChartSide(station) {
  const th = station.thresholds;
  const rows = [["rojo", "Rojo", th.red], ["naranja", "Naranja", th.orange], ["amarillo", "Amarillo", th.yellow]].filter((r) => r[2] !== null && r[2] !== undefined);
  const now = station.status;
  $("chart-legend").innerHTML = rows.length
    ? `<h3>Umbrales de SENAMHI</h3>
      <table class="levels"><tbody>${rows.map(([key, name, v]) => `<tr${now === key ? ' class="current"' : ""}><td><span class="chip s-${key}" aria-hidden="true"></span>${name}</td><td class="r num">desde ${val(v, station.unit)}</td></tr>`).join("")}
      <tr${now === "normal" ? ' class="current"' : ""}><td><span class="chip s-normal" aria-hidden="true"></span>Normal</td><td class="r num">menos de ${val(rows[rows.length - 1][2], station.unit)}</td></tr></tbody></table>
      ${now ? `<p class="small">Ahora: <strong>${status(now, station.value).label.toLowerCase()}</strong>.</p>` : ""}`
    : `<h3>Umbrales de SENAMHI</h3><p class="small muted">SENAMHI no publica umbrales para esta estación.</p>`;
  const csv = $("chart-csv");
  if (station.time_local) {
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date(station.time_local)).slice(0, 7);
    csv.href = `data/history/${month}/${encodeURIComponent(station.code)}.csv`;
    csv.hidden = false;
  } else {
    csv.hidden = true;
  }
}

function select(code) {
  const data = state.data;
  const station = data.stations.find((s) => s.code === code) || data.stations[0];
  state.selected = station.code;
  $("chart-station").value = station.code;
  document.querySelectorAll("tr[data-code]").forEach((el) => el.classList.toggle("selected", el.dataset.code === station.code));
  renderChart(station, data);
}

function renderChartSelect(data) {
  const sel = $("chart-station");
  sel.innerHTML = data.stations.map((s) => `<option value="${esc(s.code)}">${esc(s.name)} · ${esc(RIVER_TEXT[s.river_id]?.[0] || s.river)}</option>`).join("");
  sel.onchange = () => select(sel.value);
  const ref = data.summary.find((r) => r.river_id === "piura")?.station_code;
  select(state.selected || ref);
}

// ---------- Temporada (máximo diario, carga diferida) ----------

let season = null;

function drawDaily(box, station, points) {
  const W = Math.max(300, box.clientWidth || 600), H = 220;
  const m = { l: 44, r: 62, t: 12, b: 26 };
  if (points.length < 2) { box.innerHTML = `<p class="muted">Sin datos archivados.</p>`; return; }
  const t = points.map(([d]) => new Date(d + "T12:00:00-05:00").getTime());
  const v = points.map(([, x]) => x);
  const th = station ? station.thresholds : {};
  let hi = Math.max(...v, ...["yellow", "orange", "red"].map((k) => th[k] || 0).filter((x) => x && x < Math.max(...v) * 1.6)) * 1.08;
  const step = niceStep(hi);
  hi = Math.ceil(hi / step) * step;
  const x = (u) => m.l + (u - t[0]) / (t[t.length - 1] - t[0]) * (W - m.l - m.r);
  const y = (u) => H - m.b - u / hi * (H - m.t - m.b);
  let grid = "";
  for (let g = 0; g <= hi + 1e-9; g += step) grid += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(g)}" y2="${y(g)}"/><text x="${m.l - 6}" y="${y(g) + 4}" text-anchor="end">${num(g)}</text>`;
  let months = "";
  for (let i = 0; i < points.length; i++) {
    if (points[i][0].endsWith("-01")) {
      const label = new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: TZ }).format(t[i]).replace(".", "");
      months += `<line x1="${x(t[i])}" x2="${x(t[i])}" y1="${m.t}" y2="${H - m.b}"/><text x="${x(t[i])}" y="${H - 8}" text-anchor="middle">${label}</text>`;
    }
  }
  let ths = "";
  for (const k of ["yellow", "orange", "red"]) {
    if (th[k] && th[k] <= hi) ths += `<g class="th th-${k}"><line x1="${m.l}" x2="${W - m.r}" y1="${y(th[k])}" y2="${y(th[k])}"/><text x="${W - m.r + 4}" y="${y(th[k]) + 4}">${TH_NAME[k]}</text></g>`;
  }
  let d = "", prev = null;
  points.forEach(([day], i) => {
    const gap = prev !== null && t[i] - t[prev] > 1.5 * 86400e3;
    d += `${prev === null || gap ? "M" : "L"}${x(t[i]).toFixed(1)},${y(v[i]).toFixed(1)}`;
    prev = i;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Máximo diario de ${esc(station ? station.name : "")}"><g class="grid axis">${grid}</g><g class="axis">${months}</g>${ths}<path class="series" d="${d}"/></svg>`;
}

function dateLabel(isoDay) {
  const [y, mo, d] = isoDay.split("-").map(Number);
  return `${d} ${["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"][mo - 1]} ${y}`;
}

function renderSeason() {
  const sel = $("season-station");
  const code = sel.value;
  const item = season.stations.find((s) => s.code === code) || season.stations[0];
  const station = state.data.stations.find((s) => s.code === item.code);
  const pts = item.daily_max;
  const top = pts.reduce((a, b) => (b[1] > a[1] ? b : a), pts[0] || ["", null]);
  $("season-note").textContent = pts.length
    ? `Máximo horario de cada día archivado desde el ${dateLabel(pts[0][0])}. Mayor valor: ${val(top[1], item.unit)} el ${dateLabel(top[0])}. Los huecos son periodos sin dato archivado.`
    : "Sin datos archivados.";
  drawDaily($("season-chart"), station, pts);
}

function setupSeason() {
  const box = $("season");
  box.hidden = false;
  box.ontoggle = async () => {
    if (!box.open) return;
    if (!season) {
      try {
        const res = await fetch("data/season.json", { cache: "no-cache" });
        season = await res.json();
      } catch (_) {
        $("season-note").textContent = "No se pudo cargar la temporada.";
        return;
      }
      const sel = $("season-station");
      sel.innerHTML = season.stations.map((s) => `<option value="${esc(s.code)}">${esc(s.name)}</option>`).join("");
      sel.value = "210503";
      sel.onchange = renderSeason;
    }
    renderSeason();
  };
}

// ---------- Avisos ----------

function weatherCard(w) {
  const when = w.status === "Próximo"
    ? `<strong>PRÓXIMO</strong> · del ${senamhiDate(w.start)} al ${senamhiDate(w.end)}`
    : `vigente hasta el ${senamhiDate(w.end)}`;
  return `<div class="warning l-meteo">
      <div class="small muted">Aviso N.° ${esc(w.number)} · nivel ${warningLevel(w.level)} · ${when}</div>
      <h3>${esc(w.title.charAt(0) + w.title.slice(1).toLowerCase())}</h3>
      <details><summary>Texto del aviso</summary><p>${esc(w.description)}</p></details>
    </div>`;
}

function renderWarnings(data) {
  const hydro = data.hydro_warnings;
  $("hydro-warnings").innerHTML = `<h3>Avisos hidrológicos (Piura y Tumbes)</h3>` + (hydro.length
    ? hydro.map((w) => `<div class="warning l-${esc(w.level || "")}">
        <div>${pill(w.level)} <span class="small muted">Aviso N.° ${esc(w.number)} · emitido ${dayHour(w.issued_utc)}</span></div>
        <h3>Estación ${esc(w.station.toLowerCase().replace(/(^|[\s.])([a-záéíóúñ])/g, (m, pre, ch) => pre + ch.toUpperCase()))}</h3>
        <p class="small muted">${esc(w.title)}</p>
        <p><strong>Peligro:</strong> ${esc(w.danger)}</p>
        <p><strong>Recomendación de SENAMHI:</strong> ${esc(w.recommendation)}</p>
      </div>`).join("")
    : `<p class="muted">En la última consulta no apareció ningún aviso hidrológico de SENAMHI para Piura y Tumbes. Confírmelo en el Observatorio SENAMHI.</p>`);

  const rain = data.weather_warnings.filter((w) => isRain(w.title));
  const other = data.weather_warnings.filter((w) => !isRain(w.title));
  $("weather-warnings").innerHTML = `<h3>Avisos de lluvia</h3>`
    + (rain.length ? rain.map(weatherCard).join("") : `<p class="muted">Sin avisos de lluvia para Catacaos, Chulucanas o Sullana.</p>`)
    + (other.length ? `<details class="fold"><summary>Otros avisos meteorológicos (${other.length}: temperatura y otros)</summary>${other.map(weatherCard).join("")}</details>` : "")
    + `<p class="small muted">El nivel de cada aviso es el más alto para todo el país; el texto dice qué zonas alcanza.</p>`;
}

// ---------- Bajo Piura ----------

const LINK_LABEL = {
  official: "tiempo de un aviso de SENAMHI",
  academic: "tiempo de un estudio",
  estimate: "tiempo observado por el observatorio en las crecidas de 2026",
};
// Eguiguren (SENAMHI) y Sánchez Cerro (PECHP) están en el mismo tramo urbano del río.
const isCity = (l) => l.to_code === "210503" || /Sánchez Cerro|ciudad de Piura/i.test(l.to_name);

function windowText(fromIso, toIso) {
  const day = (iso) => dayFmt.format(new Date(iso)).replace(".", "");
  if (fromIso === toIso) return `el ${day(fromIso)} hacia las ${hour(fromIso)}`;
  if (day(fromIso) === day(toIso)) return `el ${day(fromIso)}, entre las ${hour(fromIso)} y las ${hour(toIso)}`;
  return `entre el ${day(fromIso)} a las ${hour(fromIso)} y el ${day(toIso)} a las ${hour(toIso)}`;
}

function etaItems(from, match, toName) {
  const links = from.downstream.filter((l) => match(l) && l.eta_from_local && l.eta_to_local);
  if (!links.length || from.quality !== "ok") return null;
  const moving = (from.status && from.status !== "normal") || from.trend.label === "subiendo";
  if (!moving) {
    return `<li><strong>No viene una crecida desde ${esc(from.name)}:</strong> está en ${status(from.status, from.value).label} y ${esc(from.trend.label || "sin dato de tendencia")} (${val(from.value, from.unit)} a las ${hour(from.time_local)}).</li>`;
  }
  if (links.every((l) => new Date(l.eta_to_local).getTime() < Date.now())) return null;
  const first = links.map((l) => l.eta_from_local).sort()[0];
  const last = links.map((l) => l.eta_to_local).sort().pop();
  const basis = links.map((l) => {
    const span = l.hours_min === l.hours_max ? `${num(l.hours_min)} h` : `${num(l.hours_min)}-${num(l.hours_max)} h`;
    return `${span}, ${LINK_LABEL[l.status] || "tiempo de tránsito"}`;
  });
  return `<li>El agua que pasó por <strong>${esc(from.name)}</strong> a las ${hour(from.time_local)} (${val(from.value, from.unit)}, ${status(from.status).label}, ${esc(from.trend.label || "")}) llegaría a ${esc(toName)} <strong>${windowText(first, last)}</strong>, y puede llegar antes si llueve en la ciudad. <span class="estimate">Estimación del observatorio, no pronóstico oficial</span><br><span class="small muted">Base: ${basis.join("; ")}. Pocas crecidas medidas, todas moderadas.</span></li>`;
}

function renderBajo(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by["210503"];
  const items = [];
  if (city) {
    const next = city.next_threshold ? `, ${num(city.pct_next)} % del umbral ${TH_NAME[city.next_threshold]}` : "";
    items.push(`<li>El último punto medido antes del Bajo Piura es <strong>Puente Eguiguren</strong> (ciudad de Piura): ${val(city.value, city.unit)} a las ${hour(city.time_local)}, ${status(city.status, city.value).label}${next}, ${trendText(city.trend, city.unit)}.</li>`);
    const sc = (data.pechp?.rows || []).find((r) => /Sánchez Cerro/.test(r.label));
    if (sc && sc.at_07h !== null) {
      items.push(`<li>El Proyecto Especial Chira-Piura (PECHP) mide en Puente Sánchez Cerro, a cerca de 1 km: ${val(sc.at_07h, sc.unit)} a las 07:00 del ${dateLabel(data.pechp.date)} (máximo de 24 h: ${val(sc.max_24h, sc.unit)}). Es otra estación y da otra cifra; las cifras históricas de 1998, 2017 y 2023 son de Sánchez Cerro o de Los Ejidos.</li>`);
    }
  }
  for (const code of ["47E0415A", "47E0522C"]) {
    const item = by[code] && etaItems(by[code], isCity, "la ciudad");
    if (item) items.push(item);
  }
  const toBajo = city && city.downstream.filter((l) => l.hours_min !== null);
  if (toBajo && toBajo.length) {
    const places = [...new Set(toBajo.map((l) => l.to_name))];
    items.push(...places.map((name) => etaItems(city, (l) => l.to_name === name, name)).filter(Boolean));
  } else {
    items.push(`<li>De la ciudad a Catacaos y al resto del Bajo Piura <strong>no hay tiempo de tránsito publicado</strong>. En 2017, con el cauce lleno, el Bajo Piura se inundó a la misma hora que la ciudad: según INDECI, el desborde empezó hacia las 06:00 en Piura, Catacaos y Cucungará (Cura Mori). <span class="small muted">(INDECI, Compendio Estadístico 2017, p. 28)</span></li>`);
  }
  items.push(`<li>Ninguna estación mide el río en Catacaos, Cura Mori ni El Tallán.</li>`);
  $("bajo-body").innerHTML = `<ul class="rows">${items.join("")}</ul><p class="small"><a href="impactos.html">Qué pasó en cada zona en 1983, 1998, 2002, 2017 y 2023, y con qué caudal</a> <span class="muted">(borrador en revisión, con fuente por cada afirmación)</span>.</p>`;
}

function renderReservoirs(data) {
  $("res-body").innerHTML = data.reservoirs.length
    ? `<table><thead><tr><th scope="col">Reservorio</th><th scope="col" class="r">Llenado</th><th scope="col">Fecha del dato</th></tr></thead><tbody>${
      data.reservoirs.map((r) => `<tr><th scope="row">${esc(r.name)} <span class="cell-note">Cuenca del ${esc(r.basin)}</span></th><td class="r num">${num(r.pct, 1)} %</td><td>${dateLabel(r.date)}</td></tr>`).join("")
    }</tbody></table><p class="small muted">Fuente: SENAMHI.</p>`
    : `<p class="muted">Sin datos de reservorios.</p>`;
}

function renderPechp(data) {
  const r = data.pechp;
  if (!r || !r.rows.length) { $("pechp").innerHTML = ""; return; }
  const cell = (v, unit) => (v === null ? "—" : `${num(v, unit === "m3/s" ? 0 : 2)}`);
  $("pechp").innerHTML = `<h3>Informe diario del PECHP (${dateLabel(r.date)})</h3>
    <p class="small muted">Proyecto Especial Chira-Piura (PECHP). Lecturas de las 07:00, con el promedio y el máximo de las 24 h previas. Puente Sánchez Cerro está a cerca de 1 km de Puente Eguiguren: es otra estación y da otra cifra. <a href="${safeUrl(r.url)}" rel="noopener">Fuente</a>.</p>
    <div class="table-wrap"><table><thead><tr><th>Punto</th><th class="r">07:00</th><th class="r">Prom. 24 h</th><th class="r">Máx. 24 h</th></tr></thead><tbody>${
      r.rows.map((row) => `<tr><td>${esc(row.label)} <span class="small muted">(${esc(UNIT[row.unit] || row.unit)})</span></td><td class="r num">${cell(row.at_07h, row.unit)}</td><td class="r num">${cell(row.mean_24h, row.unit)}</td><td class="r num">${cell(row.max_24h, row.unit)}</td></tr>`).join("")
    }</tbody></table></div>`;
}

function renderRain(data) {
  const now = data.rain_now || [];
  const day = data.rain_day;
  let html = "";
  if (now.length) {
    html += `<h3>Cuenca media y alta: última hora</h3>
      <p class="small muted">Estaciones automáticas de SENAMHI. La lluvia de la cuenca media y alta llega al río horas después. El acumulado de 24 h se muestra solo cuando el observatorio tiene 20 h o más de datos.</p>
      <div class="table-wrap"><table><thead><tr><th>Estación</th><th class="r">Última hora</th><th class="r">24 h</th></tr></thead><tbody>${
        now.map((r) => `<tr><td>${esc(r.name)} <span class="small muted">(${esc(r.basin)}${r.time_local ? ", " + hour(r.time_local) : ""})</span></td><td class="r num">${r.last_hour_mm === null ? "s/d" : num(r.last_hour_mm, 1) + " mm"}</td><td class="r num">${r.sum_24h_mm === null || r.hours_24h < 20 ? `— <span class="small muted">(${r.hours_24h} h de datos)</span>` : num(r.sum_24h_mm, 1) + " mm"}</td></tr>`).join("")
      }</tbody></table></div>`;
  }
  if (day && day.stations.length) {
    html += `<h3>Lluvia del ${dateLabel(day.date)} en el departamento de Piura</h3>
      <p class="small muted">Las 8 estaciones con más lluvia, de ${day.reporting} que enviaron datos. La calificación es de SENAMHI, frente a lo normal en cada estación.</p>
      <div class="table-wrap"><table><thead><tr><th>Estación</th><th class="r">mm</th><th>Calificación</th></tr></thead><tbody>${
        day.stations.slice(0, 8).map((s) => `<tr><td>${esc(s.name)} <span class="small muted">(${esc(s.district)})</span></td><td class="r num">${num(s.value_mm, 1)}</td><td class="small">${esc(s.extreme || "")}</td></tr>`).join("")
      }</tbody></table></div>`;
  }
  $("rain").hidden = !html;
  $("rain-body").innerHTML = html;
}

function renderActions(data) {
  const list = data.actions || [];
  $("actions").hidden = !list.length;
  $("actions-body").innerHTML = list.map((a) => `<details class="action"><summary>${esc(a.title)}</summary>
      <blockquote>«${esc(a.quote)}»</blockquote>
      <p class="small muted"><a href="${safeUrl(a.url)}" rel="noopener">${esc(a.source)}</a></p>
    </details>`).join("");
}

function renderContacts(data) {
  const list = data.contacts || [];
  $("contacts").hidden = !list.length;
  $("phones").innerHTML = list.map((c) => `<li><a class="phone-row" href="tel:${esc(c.number)}"><span class="phone num">${esc(c.number)}</span><span>${esc(c.label)}</span></a></li>`).join("");
  $("phones-sources").innerHTML = "Fuentes: " + [...new Map(list.map((c) => [c.url, c])).values()].map((c) => `<a href="${safeUrl(c.url)}" rel="noopener">${esc(c.source)}</a>`).join(" · ");
}

function renderSources(data) {
  const names = {
    senamhi_api_stations: "SENAMHI, API del Observatorio (estado de estaciones)",
    senamhi_api_hydrogram: "SENAMHI, API del Observatorio (series horarias)",
    senamhi_wfs_avisos: "SENAMHI PHISIS (avisos hidrológicos)",
    senamhi_wfs_reservorios: "SENAMHI PHISIS (reservorios)",
    senamhi_api_avisos_meteo: "SENAMHI (avisos meteorológicos)",
    pechp_csv: "PECHP (informe hidrometeorológico diario)",
    senamhi_api_lluvia: "SENAMHI (lluvia horaria, cuenca alta)",
    senamhi_api_lluvia_diaria: "SENAMHI (lluvia diaria, Piura)",
  };
  $("sources").innerHTML = data.sources.map((s) => `<li class="${s.ok ? "ok" : "fail"}">${esc(names[s.source] || s.source)}: ${
    s.ok ? "consultada " + dayHour(s.last_attempt_utc) : "FALLÓ " + dayHour(s.last_attempt_utc) + (s.last_success_utc ? "; último éxito " + dayHour(s.last_success_utc) : "")
  }</li>`).join("");
  if (/^https:/.test(data.project.repo_url || "")) $("repo-link").href = data.project.repo_url;
}

// ---------- Compartir ----------

async function setupShare() {
  const msg = $("copy-msg");
  let text = "";
  try {
    const res = await fetch(BULLETIN_URL, { cache: "no-cache" });
    if (res.ok) text = await res.text();
  } catch (_) { /* sin conexión: los botones quedan apuntando al archivo */ }
  if (!text) return;
  $("wa").href = "https://wa.me/?text=" + encodeURIComponent(text);
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      msg.textContent = "Boletín copiado. Péguelo en WhatsApp.";
    } catch (_) {
      msg.textContent = "No se pudo copiar automáticamente. Use «Ver texto» y copie a mano.";
    }
  };
}

// ---------- Carga ----------

function render(data, fromCache) {
  state.data = data;
  // Las secciones se muestran antes de dibujar el gráfico, que necesita su ancho real.
  for (const id of ["stations", "hydro", "warnings", "bajo", "reservoirs"]) $(id).hidden = false;
  $("snapshot").hidden = true;
  renderHeader(data, fromCache);
  renderSituation(data);
  renderCards(data);
  renderChartSelect(data);
  renderWarnings(data);
  renderBajo(data);
  renderReservoirs(data);
  renderPechp(data);
  renderRain(data);
  renderSources(data);
  renderActions(data);
  renderContacts(data);
  setupSeason();
}

async function load() {
  try {
    const res = await fetch(DATA_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    render(data, false);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) { /* almacenamiento no disponible */ }
  } catch (err) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (_) { cached = null; }
    if (cached) {
      render(cached, true);
    } else if (!state.data) {
      $("updated").textContent = "No se pudieron cargar los datos. Abajo está el último resumen en texto; consulte también el Observatorio SENAMHI.";
    }
  }
}

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => state.data && select(state.selected), 200);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
load();
setupShare();
