"use strict";

// Cómo funciona el río (D69). La página está escrita en el HTML y se lee sin JavaScript. Aquí solo se pinta cada
// estación de la espina con su estado de latest.json y las reglas del dato de comun.js, que se carga antes: el borde
// del nodo con el color del estado (toneOf; un último dato en color, con borde punteado, D49) y, bajo el nombre, el
// estado escrito con su caudal y su hora (D51: nunca solo el color). Sin datos, los nodos quedan neutros.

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
