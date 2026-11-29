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
const TH_NAME = { yellow: "amarillo", orange: "naranja", red: "rojo" };
const UNIT = { "m3/s": "m³/s", m: "m", mm: "mm", MMC: "MMC", mmc: "MMC", msnm: "m s. n. m." };
const TREND = { subiendo: "↑ subiendo", estable: "→ estable", bajando: "↓ bajando" };
const RIVER_TEXT = {
  piura: ["Río Piura", "De la cuenca alta a la ciudad, en el sentido del agua."],
  chira: ["Río Chira", "De la frontera con Ecuador al Bajo Chira, en el sentido del agua."],
  tumbes: ["Río Tumbes (contexto)", "Misma dirección zonal de SENAMHI."],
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
  return `${num(v, decimals(unit))}${NBSP}${UNIT[unit] || unit}`;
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

function status(s) {
  return STATUS[s] || NO_STATUS;
}

function pill(s) {
  const st = status(s);
  return `<span class="pill ${st.cls}">${st.label}</span>`;
}

function trendText(t, unit) {
  if (!t || !t.label) return "tendencia sin dato";
  const d = t.delta_3h !== null ? ` (${signed(t.delta_3h, unit)} en 3 h)` : "";
  return TREND[t.label] + d;
}

function seriesOf(station) {
  // Las horas de la serie vienen en hora de Lima sin zona: se agrega el desfase fijo de Lima (−05:00).
  return station.series_72h.map(([t, v]) => [new Date(t + ":00-05:00").getTime(), v]);
}

// ---------- Encabezado ----------

function renderHeader(data, fromCache) {
  const gen = data.generated_at_utc;
  let text = `Actualizado ${ago(gen)} (${dayHour(gen)}, hora de Perú). Datos provisionales de SENAMHI, sujetos a revisión.`;
  if (fromCache) text += " Sin conexión: se muestran los últimos datos guardados en este teléfono.";
  $("updated").textContent = text;

  const banner = $("stale");
  const stale = data.stations.filter((s) => s.key && isStale(s.time_local, data));
  const msgs = [];
  if (isStale(gen, data)) {
    msgs.push(`DATOS DESACTUALIZADOS: la última actualización del observatorio fue ${ago(gen)}. Consulte el Observatorio SENAMHI.`);
  } else if (stale.length) {
    msgs.push(`Dato desactualizado en: ${stale.map((s) => `${s.name} (${s.time_local ? ago(s.time_local) : "sin dato"})`).join(", ")}.`);
  }
  const failed = data.sources.filter((s) => !s.ok);
  if (failed.length) msgs.push(`En la última consulta fallaron ${failed.length} fuente(s); se muestra el último dato conocido.`);
  banner.hidden = !msgs.length;
  banner.textContent = msgs.join(" ");
}

function renderBands(data) {
  $("bands").innerHTML = data.summary
    .filter((r) => !r.context_only)
    .map((r) => {
      const st = status(r.status);
      const trend = r.trend ? TREND[r.trend].replace(/^. /, "tendencia ") : "tendencia sin dato";
      const stale = isStale(r.time_local, data) ? " · DATO DESACTUALIZADO" : "";
      let extra = "";
      if (r.worst_status && r.worst_status !== r.status && r.worst_station) {
        extra = `<div class="extra">En la cuenca: ${esc(r.worst_station)} en ${status(r.worst_status).label}.</div>`;
      }
      return `<div class="band ${st.cls}">
        <div class="what">${esc(r.label)} (${esc(r.station_name)})</div>
        <div class="main">${st.label} · <span class="num">${val(r.value, r.unit)}</span></div>
        <div class="meta">Dato de las ${hour(r.time_local)} · ${trend}${stale}</div>${extra}
      </div>`;
    })
    .join("");
}

// Frase en lenguaje llano por río (capa 1: número → estado). Solo usa datos y textos oficiales del JSON.
function headline(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const names = (list) => list.map((s) => s.name).join(" y ");
  const out = [];

  const city = by["210503"];
  if (city) {
    const up = ["47E0415A", "47E0522C"].map((c) => by[c]).filter(Boolean);
    const upAlert = up.filter((s) => s.status && s.status !== "normal");
    const upRising = up.filter((s) => s.trend.label === "subiendo");
    let text;
    if (city.status && city.status !== "normal") {
      text = `<strong>Río Piura en ${status(city.status).label} en la ciudad</strong> (${val(city.value, city.unit)}, ${city.trend.label || "sin tendencia"}). El Bajo Piura recibe esta agua después y no tiene medición propia.`;
    } else if (upAlert.length) {
      text = `<strong>Río Piura sin alerta en la ciudad, pero ${names(upAlert)} está en ${status(upAlert[0].status).label}.</strong> Esa agua tarda horas en llegar a la ciudad.`;
    } else if (upRising.length) {
      text = `<strong>Río Piura sin alerta en la ciudad.</strong> El caudal sube en ${names(upRising)}, aguas arriba.`;
    } else if (city.pct_next !== null) {
      text = `<strong>Río Piura sin alerta.</strong> En la ciudad lleva el ${num(city.pct_next)} % del caudal que activa la alerta amarilla y ${city.trend.label === "subiendo" ? "está subiendo" : "no viene subiendo desde Chulucanas ni Tambogrande"}.`;
    }
    if (text) out.push(text);
  }

  const amotape = by["47E0B1DE"];
  if (amotape && amotape.status) {
    let text = amotape.status === "normal"
      ? `<strong>Río Chira sin alerta en Amotape</strong> (${val(amotape.value, amotape.unit)}).`
      : `<strong>Río Chira en ${status(amotape.status).label} en Amotape</strong> (${val(amotape.value, amotape.unit)}, ${amotape.trend.label || "sin tendencia"}).`;
    const warn = data.hydro_warnings.find((w) => /SIM[OÓ]N RODR[IÍ]GUEZ/i.test(w.station));
    if (warn && warn.danger) text += ` Aviso SENAMHI N.° ${esc(warn.number)}: «${esc(warn.danger.split(". ")[0].replace(/\.$/, ""))}».`;
    out.push(text);
  }
  const rain = data.weather_warnings.filter((w) => /PRECIPITACI|LLUVIA/i.test(w.title) && (w.level_code || 0) >= 3);
  for (const w of rain) {
    const when = w.status === "Próximo" ? `desde el ${esc(w.start.split(" a las ")[0])}` : `vigente hasta el ${esc(w.end.split(" a las ")[0])}`;
    out.push(`<strong>Lluvias: aviso SENAMHI N.° ${esc(w.number)}, nivel ${esc(w.level.toLowerCase())}</strong>, ${when}.`);
  }
  $("headline").innerHTML = out.map((t) => `<p>${t}</p>`).join("");
}

// ---------- Tarjetas ----------

function sparkline(station) {
  const pts = seriesOf(station).filter(([, v]) => v !== null);
  if (pts.length < 2) return "";
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const vs = pts.map(([, v]) => v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi === lo) { hi += 1; lo -= 1; }
  const W = 300, H = 34;
  const d = pts.map(([t, v], i) => `${i ? "L" : "M"}${((t - t0) / (t1 - t0 || 1) * W).toFixed(1)},${(H - 3 - (v - lo) / (hi - lo) * (H - 6)).toFixed(1)}`).join("");
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="series" d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}

function meter(station) {
  if (station.value === null) return `<div class="meter-label muted">Sin dato para comparar con los umbrales.</div>`;
  if (station.status === "rojo" && station.thresholds.red) {
    return `<div class="meter"><span class="s-rojo" style="width:100%"></span></div>
      <div class="meter-label">Por encima del umbral rojo (${val(station.thresholds.red, station.unit)}).</div>`;
  }
  if (!station.next_threshold || station.pct_next === null) {
    return `<div class="meter-label muted">SENAMHI no publica umbrales para esta estación.</div>`;
  }
  const limit = station.thresholds[station.next_threshold];
  const pct = Math.min(100, station.pct_next);
  return `<div class="meter" role="img" aria-label="${num(station.pct_next)} % del umbral ${TH_NAME[station.next_threshold]}"><span style="width:${pct}%"></span></div>
    <div class="meter-label">${num(station.pct_next)} % del umbral ${TH_NAME[station.next_threshold]} (${val(limit, station.unit)}) · faltan ${val(limit - station.value, station.unit)}</div>`;
}

function levelOf(value, th) {
  if (value === null || value === undefined) return null;
  if (th.red !== null && value >= th.red) return "rojo";
  if (th.orange !== null && value >= th.orange) return "naranja";
  if (th.yellow !== null && value >= th.yellow) return "amarillo";
  return th.yellow === null && th.orange === null && th.red === null ? null : "normal";
}

function seasonLines(s) {
  return (s.season_peaks || []).map((p) => {
    const level = levelOf(p.value, s.thresholds);
    const tag = level && level !== "normal" ? `, ${status(level).label}` : "";
    return `<div class="when">Máx. ${esc(p.season)}: <span class="num">${val(p.value, s.unit)}</span> (${dayHour(p.time_local)}${tag}) · datos desde ${dayFmt.format(new Date(p.data_from)).replace(".", "")}</div>`;
  }).join("");
}

function card(s, data) {
  const stale = isStale(s.time_local, data);
  const when = s.time_local
    ? `Dato de las ${hour(s.time_local)} (${ago(s.time_local)})${stale ? " · DESACTUALIZADO" : ""}`
    : "Sin dato en las últimas 72 h";
  let mismatch = "";
  if (s.status_official && s.status && s.status_official !== s.status) {
    mismatch = `<div class="mismatch">El valor supera un umbral oficial, pero el mapa de SENAMHI marca esta estación en ${status(s.status_official).label}.</div>`;
  }
  return `<button class="card" type="button" data-code="${esc(s.code)}" aria-label="Ver hidrograma de ${esc(s.name)}">
    <div class="head"><div><div class="name">${esc(s.name)}</div><div class="place">${esc(s.place)} · ${esc(s.segment)}</div></div>${pill(s.status)}</div>
    <div class="row"><span class="value num${stale ? " old" : ""}">${val(s.value, s.unit)}</span><span class="trend">${trendText(s.trend, s.unit)}</span></div>
    ${meter(s)}
    ${sparkline(s)}
    <div class="when${stale ? " stale" : ""}">${when}</div>${mismatch}
    ${seasonLines(s)}
  </button>`;
}

function gapCard() {
  return `<div class="gap-card"><strong>Bajo Piura: sin estación de medición.</strong> Desde Puente Eguiguren hasta el mar hay unos 124 km de río sin ninguna estación (cálculo del observatorio sobre el eje oficial de la ANA). Catacaos, Cura Mori, El Tallán, La Arena, La Unión, Bernal, Vice y Sechura dependen del dato de la ciudad.</div>`;
}

function renderCards(data) {
  const groups = {};
  for (const s of data.stations) (groups[s.river_id] ||= []).push(s);
  let html = "";
  for (const [rid, list] of Object.entries(groups)) {
    list.sort((a, b) => a.order - b.order);
    const [title, sub] = RIVER_TEXT[rid] || [rid, ""];
    const cards = list.map((s) => card(s, data)).join("") + (rid === "piura" ? gapCard() : "");
    const block = `<h2 class="river-title">${esc(title)}</h2><p class="river-sub">${esc(sub)}</p><div class="cards">${cards}</div>`;
    const context = data.summary.find((r) => r.river_id === rid)?.context_only;
    html += context ? `<details><summary class="river-title">${esc(title)}</summary>${block}</details>` : block;
  }
  $("cards").innerHTML = html;
  $("cards").querySelectorAll(".card").forEach((el) =>
    el.addEventListener("click", () => {
      select(el.dataset.code);
      $("hydro").scrollIntoView({ behavior: "smooth", block: "start" });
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
  $("chart-title").textContent = `${station.name}: últimas 72 horas`;
  if (valid.length < 2) {
    box.innerHTML = `<p class="muted">Sin datos suficientes para graficar.</p>`;
    $("chart-note").textContent = "";
    $("chart-table").innerHTML = "";
    return;
  }
  const W = Math.max(300, box.clientWidth || 600), H = 240;
  const m = { l: 44, r: 62, t: 14, b: 26 };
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
    ths += `<g class="th th-${k}"><line x1="${m.l}" x2="${W - m.r}" y1="${y(th[k])}" y2="${y(th[k])}"/><text x="${W - m.r + 4}" y="${y(th[k]) + 4}">${TH_NAME[k]}</text></g>`;
  }

  let d = "", pen = false;
  for (const [t, v] of pts) {
    if (v === null || t < tMin) { pen = false; continue; }
    d += `${pen ? "L" : "M"}${x(t).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  }
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hidrograma de ${esc(station.name)} en las últimas 72 horas">
      <g class="grid axis">${grid}</g><g class="axis">${xAxis}</g>${ths}
      <path class="series" d="${d}"/>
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

  const notes = [];
  if (station.peak_72h) notes.push(`Máximo en 72 h: ${val(station.peak_72h.value, station.unit)} (${dayHour(station.peak_72h.time_local)}).`);
  if (hidden.length) notes.push(`Umbrales fuera del gráfico: ${hidden.join(", ")}.`);
  const daily = station.daily;
  if (daily && daily.previous_year !== null) {
    notes.push(`Mismo día del año hidrológico anterior: ${val(daily.previous_year, station.unit)} (valor diario de SENAMHI).`);
  }
  for (const h of station.historical_peaks || []) {
    notes.push(`${h.event}: ${val(h.value, station.unit)} en ${h.reference_station} (${h.source}).`);
  }
  if (station.thresholds_source === "api") notes.push("Umbrales oficiales de SENAMHI.");
  if (station.thresholds_source === "config") notes.push("Umbrales de respaldo del observatorio (SENAMHI no los devolvió en esta consulta).");
  notes.push(`Fuente: ${station.source}.`);
  $("chart-note").textContent = notes.join(" ");

  $("chart-table").innerHTML = `<table><thead><tr><th>Hora (Perú)</th><th class="r">${esc(UNIT[station.unit] || station.unit)}</th></tr></thead><tbody>${
    pts.slice().reverse().map(([t, v]) => `<tr><td>${dayHour(t)}</td><td class="r num">${v === null ? "s/d" : num(v, decimals(station.unit))}</td></tr>`).join("")
  }</tbody></table>`;
}

function select(code) {
  const data = state.data;
  const station = data.stations.find((s) => s.code === code) || data.stations[0];
  state.selected = station.code;
  $("chart-station").value = station.code;
  document.querySelectorAll(".card").forEach((el) => el.classList.toggle("selected", el.dataset.code === station.code));
  renderChart(station, data);
}

function renderChartSelect(data) {
  const sel = $("chart-station");
  sel.innerHTML = data.stations.map((s) => `<option value="${esc(s.code)}">${esc(s.name)} (${esc(RIVER_TEXT[s.river_id]?.[0] || s.river)})</option>`).join("");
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

function renderWarnings(data) {
  const hydro = data.hydro_warnings;
  $("hydro-warnings").innerHTML = `<h3>Avisos hidrológicos (Piura y Tumbes)</h3>` + (hydro.length
    ? hydro.map((w) => `<div class="warning l-${esc(w.level || "")}">
        <div>${pill(w.level)} <span class="small muted">Aviso N.° ${esc(w.number)} · emitido ${dayHour(w.issued_utc)}</span></div>
        <h3>${esc(w.title)}</h3>
        <p><strong>Peligro:</strong> ${esc(w.danger)}</p>
        <p><strong>Recomendación de SENAMHI:</strong> ${esc(w.recommendation)}</p>
      </div>`).join("")
    : `<p class="muted">SENAMHI no tiene avisos hidrológicos vigentes en la Dirección Zonal 1 (Piura y Tumbes).</p>`);

  const rainFirst = (w) => (/PRECIPITACI|LLUVIA|TORMENTA|CHUBASCO/i.test(w.title) ? 0 : 1);
  const weather = data.weather_warnings.slice().sort((a, b) => rainFirst(a) - rainFirst(b) || (b.level_code || 0) - (a.level_code || 0));
  $("weather-warnings").innerHTML = `<h3>Avisos meteorológicos</h3>` + (weather.length
    ? weather.map((w) => `<div class="warning l-${w.level_code >= 4 ? "rojo" : w.level_code === 3 ? "naranja" : "amarillo"}">
        <div class="small muted">${w.status === "Próximo" ? "<strong>PRÓXIMO</strong> · " : ""}Aviso N.° ${esc(w.number)} · nivel ${esc(w.level.toLowerCase())} · ${esc(w.start)} al ${esc(w.end)}</div>
        <h3>${esc(w.title)}</h3>
        <p class="small">Alcanza: ${esc(w.points.join("; "))}.</p>
        <details><summary>Texto del aviso</summary><p>${esc(w.description)}</p></details>
      </div>`).join("")
    : `<p class="muted">Sin avisos meteorológicos vigentes para Catacaos, Chulucanas o Sullana.</p>`);
}

// ---------- Bajo Piura ----------

const LINK_LABEL = {
  official: "tiempo de un aviso de SENAMHI",
  academic: "tiempo de un estudio",
  estimate: "tiempo observado por el observatorio",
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
  if (!links.length) return null;
  const first = links.map((l) => l.eta_from_local).sort()[0];
  const last = links.map((l) => l.eta_to_local).sort().pop();
  const basis = links.map((l) => {
    const span = l.hours_min === l.hours_max ? `${num(l.hours_min)} h` : `${num(l.hours_min)}-${num(l.hours_max)} h`;
    return `${span}, ${LINK_LABEL[l.status] || "tiempo de tránsito"} (${esc(l.source)})`;
  });
  return `<li>El agua que pasó por <strong>${esc(from.name)}</strong> a las ${hour(from.time_local)} (${val(from.value, from.unit)}, ${status(from.status).label}) llegaría a ${esc(toName)} <strong>${windowText(first, last)}</strong>. <span class="estimate">Estimación del observatorio, no pronóstico oficial</span><br><span class="small muted">Base: ${basis.join("; ")}.</span></li>`;
}

function renderBajo(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by["210503"];
  const items = [];
  if (city) {
    const next = city.next_threshold ? `, ${num(city.pct_next)} % del umbral ${TH_NAME[city.next_threshold]}` : "";
    items.push(`<li>El último punto medido antes del Bajo Piura es <strong>Puente Eguiguren</strong> (ciudad de Piura): ${val(city.value, city.unit)} a las ${hour(city.time_local)}, ${status(city.status).label}${next}. Tendencia: ${trendText(city.trend, city.unit)}.</li>`);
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
    items.push(`<li>Ciudad → Catacaos y resto del Bajo Piura: <strong>no hay tiempo de tránsito publicado</strong>. En 2017, con el cauce lleno, el Bajo Piura se inundó a la misma hora que la ciudad: según INDECI, el desborde empezó hacia las 06:00 en Piura, Catacaos y Cucungará (Cura Mori). <span class="small muted">(INDECI, Compendio Estadístico 2017, p. 28)</span></li>`);
  }
  items.push(`<li>No hay estación hidrométrica aguas abajo de la ciudad. El nivel del río en Catacaos, Cura Mori o El Tallán no se mide.</li>`);
  $("bajo-body").innerHTML = `<ul>${items.join("")}</ul><p class="small"><a href="impactos.html">Qué pasó en cada zona en 1983, 1998, 2017 y 2023, y con qué caudal</a> <span class="muted">(borrador en revisión, con fuente por cada afirmación)</span>.</p>`;
}

function renderReservoirs(data) {
  $("res-body").innerHTML = data.reservoirs.map((r) => `<div class="panel">
      <div class="small muted">Reservorio ${esc(r.name)} (${esc(r.basin)})</div>
      <strong class="num">${num(r.pct, 1)} %</strong> <span class="small">de llenado</span>
      <div class="small muted">Dato del ${esc(r.date)} · ${esc(r.source)}</div>
    </div>`).join("") || `<p class="muted">Sin datos de reservorios.</p>`;
}

function renderPechp(data) {
  const r = data.pechp;
  if (!r || !r.rows.length) { $("pechp").innerHTML = ""; return; }
  const cell = (v, unit) => (v === null ? "—" : `${num(v, unit === "m3/s" ? 0 : 2)}`);
  $("pechp").innerHTML = `<h3 style="margin-top:1rem">Informe diario del PECHP (${dateLabel(r.date)})</h3>
    <p class="small muted">Lecturas de las 07:00, promedio y máximo de las 24 h previas. El PECHP mide en Puente Sánchez Cerro, a unos 1 km de Puente Eguiguren: son otra estación y otra cifra. <a href="${esc(r.url)}" rel="noopener">Fuente</a>.</p>
    <div class="table-scroll" style="max-height:none"><table><thead><tr><th>Punto</th><th class="r">07:00</th><th class="r">Prom. 24 h</th><th class="r">Máx. 24 h</th></tr></thead><tbody>${
      r.rows.map((row) => `<tr><td>${esc(row.label)} <span class="small muted">(${esc(UNIT[row.unit] || row.unit)})</span></td><td class="r num">${cell(row.at_07h, row.unit)}</td><td class="r num">${cell(row.mean_24h, row.unit)}</td><td class="r num">${cell(row.max_24h, row.unit)}</td></tr>`).join("")
    }</tbody></table></div>`;
}

function renderRain(data) {
  const now = data.rain_now || [];
  const day = data.rain_day;
  let html = "";
  if (now.length) {
    html += `<h3>Cuenca alta: última hora</h3>
      <p class="small muted">Estaciones automáticas de SENAMHI. La lluvia en la cuenca alta llega al río horas después. El acumulado de 24 h suma solo las horas que el observatorio archivó.</p>
      <div class="table-scroll" style="max-height:none"><table><thead><tr><th>Estación</th><th class="r">Última hora</th><th class="r">24 h</th></tr></thead><tbody>${
        now.map((r) => `<tr><td>${esc(r.name)} <span class="small muted">(${esc(r.basin)}${r.time_local ? ", " + hour(r.time_local) : ""})</span></td><td class="r num">${r.last_hour_mm === null ? "s/d" : num(r.last_hour_mm, 1) + " mm"}</td><td class="r num">${r.sum_24h_mm === null ? "s/d" : num(r.sum_24h_mm, 1) + " mm"} <span class="small muted">${r.hours_24h < 24 ? "(" + r.hours_24h + " h)" : ""}</span></td></tr>`).join("")
      }</tbody></table></div>`;
  }
  if (day && day.stations.length) {
    html += `<h3 style="margin-top:1rem">Lluvia del ${dateLabel(day.date)} en el departamento de Piura</h3>
      <p class="small muted">Las 8 estaciones con más lluvia de ${day.reporting} que reportaron. Calificación de SENAMHI frente a lo normal de cada estación.</p>
      <div class="table-scroll" style="max-height:none"><table><thead><tr><th>Estación</th><th class="r">mm</th><th>Calificación</th></tr></thead><tbody>${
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
      <p class="small muted"><a href="${esc(a.url)}" rel="noopener">${esc(a.source)}</a></p>
    </details>`).join("");
}

function renderContacts(data) {
  const list = data.contacts || [];
  $("contacts").hidden = !list.length;
  $("phones").innerHTML = list.map((c) => `<li><a class="phone" href="tel:${esc(c.number)}">${esc(c.number)}</a> ${esc(c.label)} <a class="small muted" href="${esc(c.url)}" rel="noopener">fuente</a></li>`).join("");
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
  if (data.project.repo_url) $("repo-link").href = data.project.repo_url;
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
  headline(data);
  renderBands(data);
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
