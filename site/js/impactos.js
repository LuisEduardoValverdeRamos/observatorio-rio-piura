"use strict";

// Qué pasó en cada zona (D70). Las cuatro zonas vienen escritas en el HTML desde el armado (build_site.py, con
// data/impactos.json): sin JavaScript se leen una debajo de la otra. Aquí se vuelven pestañas, una zona a la vez
// elegida por el hash, y se agrega lo de hoy de la estación de cada zona con las reglas del dato de comun.js, que se
// carga antes: el recuadro «Hoy», la marca en la franja y la fila en la escala.

// El id de antes de Tambogrande: enlaces viejos y lugares de Mi zona.
const ZONE_ALIAS = { "medio-piura": "tambogrande" };
// La zona del último lugar que se abrió en Mi zona (mi-zona.js la guarda).
const MY_ZONE_KEY = "observatorio-piura:mi-zona";
const DEFAULT_ZONE = "bajo-piura";

// Zona y fila del hash: «#ciudad», el id viejo «#medio-piura» o el ancla de una fila, «#bajo-piura-3468-2017». null
// si el hash no es de esta página.
function zoneFromHash(hash, ids) {
  const h = decodeURIComponent(String(hash || "").replace(/^#/, ""));
  const zone = (id) => (ids.includes(ZONE_ALIAS[id] || id) ? ZONE_ALIAS[id] || id : null);
  if (zone(h)) return { zone: zone(h), row: null };
  const m = h.match(/^(.+)-(\d+)-(\d{4})$/);
  if (m && zone(m[1])) return { zone: zone(m[1]), row: `${zone(m[1])}-${m[2]}-${m[3]}` };
  return null;
}

// La zona que guardó Mi zona, si es una de esta página; si no, null.
function savedZone(ids) {
  try {
    const z = (JSON.parse(localStorage.getItem(MY_ZONE_KEY) || "null") || {}).zona;
    return z && ids.includes(ZONE_ALIAS[z] || z) ? ZONE_ALIAS[z] || z : null;
  } catch (_) { return null; }
}

// Muestra una zona y marca su pestaña. row: el ancla de una fila, que se abre y se trae a la vista.
function showZone(id, row) {
  document.querySelectorAll(".imp-zone").forEach((z) => z.classList.toggle("on", z.id === id));
  document.querySelectorAll(".imp-tabs a").forEach((a) => {
    const on = a.dataset.zone === id;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  });
  const el = row && document.getElementById(row);
  if (el) {
    el.open = true;
    el.scrollIntoView({ block: "start" });
  }
}

function initTabs() {
  const ids = [...document.querySelectorAll(".imp-zone")].map((z) => z.id);
  document.querySelector("main.imp").classList.add("imp-js");
  const first = zoneFromHash(location.hash, ids) || { zone: savedZone(ids) || DEFAULT_ZONE, row: null };
  showZone(first.zone, first.row);
  // La pestaña cambia el hash sin saltar ni sumar un paso al botón de volver.
  document.querySelectorAll(".imp-tabs a").forEach((a) => a.addEventListener("click", (ev) => {
    ev.preventDefault();
    history.replaceState(null, "", `#${a.dataset.zone}`);
    showZone(a.dataset.zone, null);
  }));
  addEventListener("hashchange", () => {
    const h = zoneFromHash(location.hash, ids);
    if (h) showZone(h.zone, h.row);
  });
}

// El recuadro «Hoy»: el caudal grande, la etiqueta del estado (ícono y palabra), la estación con la hora y cuánto falta
// para el umbral. Con un dato de más de 3 horas, o sin dato, se dice y no se pinta ningún estado. HTML.
function todayHtml(s, data) {
  if (!s || s.value === null || !s.time_local) return `<p class="imp-today-txt">Sin dato de ${esc(s ? s.name : "la estación")} en las últimas 72 horas.</p>`;
  if (!isLive(s, data)) {
    const was = hasThresholds(s) && LEVEL_RANK[s.status] > 0 ? `; entonces estaba en ${s.status}` : "";
    return `<p class="imp-today-txt"><strong>Sin dato reciente de ${esc(s.name)}.</strong> El último, ${val(s.value, s.unit)}, es ${atTime(s.time_local).replace(/^a las/, "de las").replace(/^el /, "del ")}${was}.</p>`;
  }
  const ref = hasThresholds(s) ? thresholdText(s) : "";
  return `<span class="imp-v">${num(s.value, decimals(s.unit))} <small>${unitLabel(s.unit)} hoy</small></span>${stationPill(s, data)}`
    + `<span class="imp-today-txt">${esc(s.name)}, dato ${ofTime(s.time_local)}${ref ? ` · ${ref}` : ""}</span>`;
}

// La fila de hoy en la escala, entre las demás según su caudal: sin estado si el dato tiene más de 3 horas. HTML.
function todayRowHtml(s, data) {
  const live = isLive(s, data);
  return `<div class="imp-row imp-hoy" data-flow="${Number(s.value)}"><span class="q">${num(s.value, decimals(s.unit))}<span class="sr-only">${NBSP}${unitLabel(s.unit)}</span></span>`
    + `<span class="y">${live ? "Hoy" : "Último dato"}</span><span class="imp-tag-st">${live ? stationPill(s, data) : ""}</span>`
    + `<span class="s">${esc(s.name)}, ${live ? `dato ${ofTime(s.time_local)}` : `${dayHour(s.time_local)}, ${ago(s.time_local)}`}.</span></div>`;
}

// La marca de hoy en una franja: un triángulo sobre la banda y «Hoy · 118» en el renglón de abajo. Más allá del final
// del eje, queda en el borde. Solo con dato al día.
function todayMarkSvg(svg, s) {
  const x0 = Number(svg.dataset.x0), x1 = Number(svg.dataset.x1), top = Number(svg.dataset.max);
  const band = Number(svg.dataset.band), y = Number(svg.dataset.hoyY);
  const x = Math.round((x0 + (Math.min(s.value, top) / top) * (x1 - x0)) * 10) / 10;
  const mobile = svg.classList.contains("imp-scale-m");
  const label = `Hoy${mobile ? " " : " · "}${num(s.value, decimals(s.unit))}${s.value > top ? " (fuera de la escala)" : ""}`;
  const anchor = x < (x0 + x1) / 2 ? "start" : "end";
  const tx = anchor === "start" ? Math.max(x - 6, x0) : Math.min(x + 6, x1);
  return `<g class="sc-hoy"><path d="M${x} ${band - 3} l-6 -10 h12 z"/><text x="${tx}" y="${y}" text-anchor="${anchor}">${esc(label)}</text></g>`;
}

function placeToday(data) {
  const by = Object.fromEntries((data.stations || []).map((s) => [s.code, s]));
  document.querySelectorAll(".imp-zone[data-station]").forEach((zone) => {
    const s = by[zone.dataset.station];
    const box = zone.querySelector(".imp-today");
    box.innerHTML = todayHtml(s, data);
    box.hidden = false;
    const live = !!s && isLive(s, data);
    zone.querySelectorAll("svg.imp-scale").forEach((svg) => {
      svg.querySelectorAll(".sc-hoy").forEach((g) => g.remove());
      if (!svg.dataset.aria) svg.dataset.aria = svg.getAttribute("aria-label");
      svg.setAttribute("aria-label", svg.dataset.aria + (live ? ` Hoy: ${num(s.value, decimals(s.unit))}.` : ""));
      if (live) svg.insertAdjacentHTML("beforeend", todayMarkSvg(svg, s));
    });
    const ladder = zone.querySelector(".imp-ladder");
    ladder.querySelectorAll(".imp-hoy").forEach((r) => r.remove());
    if (!s || s.value === null || s.value === undefined || !s.time_local) return;
    const next = [...ladder.children].find((el) => Number(el.dataset.flow) < s.value);
    const t = document.createElement("div");
    t.innerHTML = todayRowHtml(s, data);
    ladder.insertBefore(t.firstElementChild, next || null);
  });
}

if (typeof document !== "undefined" && document.querySelector(".imp-zone")) {
  initTabs();
  // La hora de la actualización va en la línea bajo la barra superior (renderHeader), como en las demás páginas.
  startData({
    render: (data, fromCache) => { renderHeader(data, fromCache); placeToday(data); },
    // Sin datos ni copia guardada quedan los hechos y los umbrales del armado, sin lo de hoy.
    failed: () => { document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; }); },
    tick: placeToday,
  });
}
