"use strict";

// Declaraciones de impacto por zona (capa 2), estilo NWS: filas ordenadas de mayor a menor caudal,
// con los umbrales oficiales y el caudal de hoy intercalados. Todo viene de data/impactos.json y data/latest.json.
const NBSP = "\u00a0";
const TH = [["red", "UMBRAL ROJO", "s-rojo"], ["orange", "UMBRAL NARANJA", "s-naranja"], ["yellow", "UMBRAL AMARILLO", "s-amarillo"]];
const KIND = { record: "MÁXIMO REGISTRADO", impact: "QUÉ PASÓ", nodamage: "SIN DESBORDE", reference: "REFERENCIA" };
const CONF = { documented: "documentado", press: "versión de prensa", testimony: "testimonio o crónica", estimate: "estimación" };
const hourFmt = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
// «4 dic, 05:50», sin el punto de la abreviatura, como en el resto del sitio.
const when = (iso) => hourFmt.format(new Date(iso)).replace(".", "");

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (v) => (v === null || v === undefined ? "—" : Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NBSP));

function rowHtml(r) {
  if (r.type === "threshold") {
    return `<tr class="th-row"><td class="r num"><strong>${num(r.flow)}</strong></td><td><span class="pill ${r.cls}">${r.label}</span> <span class="small muted">SENAMHI</span></td></tr>`;
  }
  if (r.type === "now") {
    return `<tr class="now-row"><td class="r num"><strong>${num(r.flow)}</strong></td><td><strong>HOY</strong>: ${esc(r.text)}</td></tr>`;
  }
  const link = (u) => (/^https:/i.test(String(u || "")) ? esc(u) : "#");
  const sources = (r.sources || []).map((s) => (s.url ? `<a href="${link(s.url)}" rel="noopener">${esc(s.label)}</a>` : esc(s.label))).join("; ");
  return `<tr><td class="r num">${r.flow_approx ? "~" : ""}${num(r.flow)}</td><td>
      <div><span class="pill s-none">${KIND[r.kind] || "IMPACTO"}</span> <strong>${esc(r.year)}</strong> · ${esc(r.reference)}</div>
      <p>${esc(r.text)}</p>
      <div class="small muted">Fuente: ${sources}. Confianza: ${CONF[r.confidence] || esc(r.confidence)}.</div>
    </td></tr>`;
}

function render(impacts, latest) {
  const stations = Object.fromEntries((latest?.stations || []).map((s) => [s.code, s]));
  $("intro").textContent = latest
    ? `Actualizado el ${when(latest.generated_at_utc)} (hora de Perú). Cada tabla ordena de mayor a menor caudal lo que pasó en años anteriores, los umbrales de SENAMHI y el caudal de hoy.`
    : "No se pudo leer el caudal de hoy; se muestran solo los registros históricos.";
  $("areas").innerHTML = impacts.areas.map((area) => {
    const st = stations[area.station_code];
    const rows = area.rows.map((r) => ({ ...r, type: "impact" }));
    if (st) {
      for (const [k, label, cls] of TH) if (st.thresholds[k]) rows.push({ type: "threshold", flow: st.thresholds[k], label, cls });
      if (st.value !== null) rows.push({ type: "now", flow: st.value, text: `${st.name}, dato de las ${when(st.time_local).split(" ").pop()}` });
    }
    rows.sort((a, b) => b.flow - a.flow);
    return `<section class="zone" id="${esc(area.id)}">
      <h2>${esc(area.title.replace(/\s*\(.*\)$/, ""))}${/\(.*\)$/.test(area.title) ? `<span class="zone-places">${esc(area.title.match(/\((.*)\)$/)[1])}</span>` : ""}</h2>
      <p class="small">${esc(area.note)}</p>
      <div class="table-wrap"><table class="impacts"><thead><tr><th scope="col" class="r">m³/s</th><th scope="col">Qué pasó</th></tr></thead><tbody>${rows.map(rowHtml).join("")}</tbody></table></div>
      ${area.gaps ? `<p class="small muted">Sin dato verificado: ${esc(area.gaps)}</p>` : ""}
    </section>`;
  }).join("");
}

Promise.all([
  fetch("data/impactos.json", { cache: "no-cache" }).then((r) => r.json()),
  fetch("data/latest.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => null),
]).then(([impacts, latest]) => {
  render(impacts, latest);
  // Las zonas se dibujan después de cargar: el enlace a una zona (impactos.html#bajo-piura) baja hasta ella ahora.
  const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target) target.scrollIntoView();
})
  .catch(() => { $("intro").textContent = "No se pudieron cargar los registros históricos. Revise su conexión y vuelva a intentar."; });
