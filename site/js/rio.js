"use strict";

// Cómo funciona el río (D69). La página está escrita en el HTML y se lee sin JavaScript. Aquí solo se pinta cada
// estación de la espina con su estado de latest.json y las reglas del dato de comun.js, que se carga antes: el borde
// del nodo con el color del estado (toneOf; un último dato en color, con borde punteado, D49) y, bajo el nombre, el
// estado escrito con su caudal y su hora (D51: nunca solo el color). Sin datos, los nodos quedan neutros.
// D93: lo mismo sirve para rio-chira.html, que además lleva los datos de Poechos, San Lorenzo y la presa Sullana.

// «Puente Ñácara: normal · 172 m³/s · dato de las 14:00», para el title y el aria-label del nodo. Texto plano.
function riverNodeLabel(s, data) {
  if (isLive(s, data)) return `${s.name}: ${stateWords(s, data)} · ${val(s.value, s.unit)} · dato ${ofTime(s.time_local)}`;
  if (s.value !== null && s.time_local) return `${s.name}: ${stateWords(s, data)} · último dato ${val(s.value, s.unit)} ${atTime(s.time_local)}`;
  return `${s.name}: sin dato en 72 horas`;
}

// La línea bajo el nombre: la etiqueta del estado (ícono y palabra) y el caudal con su hora. HTML.
function riverNowHtml(s, data) {
  if (isLive(s, data)) return `${stationPill(s, data)} ${val(s.value, s.unit)} · dato ${ofTime(s.time_local)}`;
  if (s.value !== null && s.time_local) return `${stationPill(s, data)} último ${val(s.value, s.unit)} ${atTime(s.time_local)}`;
  return `${chip(NO_DATA)} en las últimas 72 horas`;
}

// D93: llenado de un reservorio según SENAMHI: «Llenado de Poechos: 12,2 % el 24 dic (SENAMHI).», o "".
function reservoirText(data, name) {
  const r = (data.reservoirs || []).find((x) => String(x.name).toLowerCase() === name.toLowerCase());
  if (!r || typeof r.pct !== "number" || !r.date) return "";
  return `Llenado de ${esc(r.name)}: ${num(r.pct, 1)}${NBSP}% el ${dateLabel(r.date)} (SENAMHI).`;
}

// D93: una fila del informe diario del PECHP, a las 07:00: «Descarga de Poechos al Chira: 1 000 m³/s el 24 dic a las
// 07:00 (PECHP).», con enlace al informe, o "". Los rótulos de las filas son los de pechp en latest.json.
function pechpText(data, pattern, label) {
  const p = data.pechp;
  const row = p && p.date ? (p.rows || []).find((x) => pattern.test(x.label) && typeof x.at_07h === "number") : null;
  if (!row) return "";
  return `${label}: ${val(row.at_07h, row.unit)} el ${dateLabel(p.date)} a las 07:00 (<a href="${safeUrl(p.url)}" rel="noopener">PECHP</a>).`;
}

// D93: lo que va en cada línea de datos de rio-chira.html (data-dato). HTML, o "" si no hay dato.
const RIVER_DATA = {
  poechos: (data) => [reservoirText(data, "Poechos"), pechpText(data, /descarga total/i, "Descarga de Poechos al Chira")].filter(Boolean).join(" "),
  "san-lorenzo": (data) => reservoirText(data, "San Lorenzo"),
  sullana: (data) => pechpText(data, /presa Sullana/i, "Río Chira en la presa Sullana"),
};

function paintRiver(data) {
  const by = Object.fromEntries((data.stations || []).map((s) => [s.code, s]));
  document.querySelectorAll(".rio-station[data-station]").forEach((stage) => {
    const s = by[stage.dataset.station];
    const node = stage.querySelector(".rio-node"), now = stage.querySelector(".rio-now");
    if (!s) return;
    node.dataset.tone = toneOf(s, data);
    node.toggleAttribute("data-old", isOldAlert(s, data));
    node.title = riverNodeLabel(s, data);
    node.setAttribute("aria-label", node.title);
    now.innerHTML = riverNowHtml(s, data);
    now.hidden = false;
    // D93: si SENAMHI dejó de publicar la estación (D84) o hay dato del PECHP, el texto de comun.js (offlineNote), el
    // mismo de la ficha y de Mi zona.
    const note = stage.querySelector(".rio-note");
    if (note) {
      const text = offlineNote(s, data);
      note.innerHTML = text;
      note.hidden = !text;
    }
  });
  document.querySelectorAll(".rio-dato[data-dato]").forEach((el) => {
    const html = RIVER_DATA[el.dataset.dato] ? RIVER_DATA[el.dataset.dato](data) : "";
    el.innerHTML = html;
    el.hidden = !html;
  });
}

if (typeof document !== "undefined" && document.querySelector(".rio-station")) {
  // La hora de la actualización va en la línea bajo la barra superior (renderHeader), como en las demás páginas.
  startData({
    render: (data, fromCache) => { renderHeader(data, fromCache); paintRiver(data); },
    // Sin datos ni copia guardada, los nodos quedan neutros y el texto de la página sigue igual.
    failed: () => { document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; }); },
    tick: paintRiver,
  });
}
