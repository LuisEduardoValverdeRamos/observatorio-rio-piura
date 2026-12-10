"use strict";

// Declaraciones de impacto por zona (capa 2), estilo NWS. Las tablas (lo que pasó cada año y los umbrales de
// SENAMHI, de mayor a menor caudal) vienen escritas en el HTML desde el armado (build_site.py): se leen sin
// JavaScript. Aquí solo se agrega, en su lugar, la fila del caudal de hoy de la estación de cada tabla, con su
// etiqueta de estado (stationPill) y las reglas del dato al día de comun.js (isLive, isOldAlert), que se carga antes.

// Fila del caudal de hoy, o del último dato si no está al día (D49): «HOY» solo con dato de las últimas 3 horas.
function nowRowHtml(s, data) {
  const live = isLive(s, data);
  const label = live ? "HOY" : "ÚLTIMO DATO";
  const when = live ? `dato de las ${hour(s.time_local)}` : `${dayHour(s.time_local)}, ${ago(s.time_local)} (sin dato reciente)`;
  return `<tr class="now-row" data-flow="${Number(s.value)}"><td class="r num flow"><strong>${num(s.value, decimals(s.unit))}</strong><span class="m-unit">${NBSP}${unitLabel(s.unit)}</span></td>`
    + `<td><p class="imp-head"><strong>${label}</strong> ${stationPill(s, data)}</p><p class="small">${esc(s.name)}, ${when}.</p></td></tr>`;
}

// Pone la fila de hoy en cada tabla, ordenada por caudal entre las demás. Si ya estaba, la reemplaza.
function placeNowRows(data) {
  const stations = Object.fromEntries((data.stations || []).map((s) => [s.code, s]));
  document.querySelectorAll("table.impacts[data-station]").forEach((table) => {
    const body = table.tBodies[0];
    body.querySelectorAll("tr.now-row").forEach((tr) => tr.remove());
    const s = stations[table.dataset.station];
    if (!s || s.value === null || s.value === undefined) return;
    const next = [...body.rows].find((tr) => Number(tr.dataset.flow) < s.value);
    body.insertBefore(rowFrom(nowRowHtml(s, data)), next || null);
  });
}

function rowFrom(html) {
  const t = document.createElement("tbody");
  t.innerHTML = html;
  return t.firstElementChild;
}

if (typeof document !== "undefined" && document.querySelector("table.impacts")) {
  // La hora de la actualización va en la línea bajo la barra superior (renderHeader), como en las demás páginas.
  startData({
    render: (data, fromCache) => { renderHeader(data, fromCache); placeNowRows(data); },
    // Sin datos ni copia guardada quedan los registros históricos y los umbrales del armado.
    failed: () => { document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; }); },
    tick: placeNowRows,
  });
}
