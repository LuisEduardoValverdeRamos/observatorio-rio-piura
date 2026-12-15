// Página Quebradas (quebradas.html, D59): el aviso de activación de quebradas de SENAMHI (ravine_warnings de
// latest.json) en un veredicto, un conteo por nivel, un mapa de zonas y una lista por distrito, con la lluvia de la
// última hora como contexto. El observatorio no calcula ni estima nada: todo estado es el del aviso de SENAMHI.
// Usa comun.js (startData, rainNoticeHtml, rainText, ravineDistricts…). Encuadre, pueblos y textos de cada nivel
// vienen en #qb-cfg (build_site.py, quebradas.yml).

const QB = (() => {
  try { return JSON.parse($("qb-cfg").textContent) || {}; } catch (_) { return {}; }
})();
// Distritos que se ven antes de «Ver los N distritos».
const QB_FIRST = 8;
// Distancia máxima, en px de pantalla, de un toque en el mapa a una zona.
const QB_HIT = 14;
const qb = { open: false, picked: "", frame: null };

// Encuadre del mapa en unidades del mapa base (proyección de site/_inc/mapa-base.html): [x, y, ancho, alto].
function qbFrame() {
  const d = $("basemap").dataset;
  const f = { lon0: Number(d.lon0), lat0: Number(d.lat0), kx: Number(d.kx), ky: Number(d.ky) };
  const [w, s, e, n] = QB.frame || [-81.362, -5.966, -79.288, -4.135];
  return { ...f, view: [(w - f.lon0) * f.kx, (f.lat0 - n) * f.ky, (e - w) * f.kx, (n - s) * f.ky] };
}

function qbXY(lon, lat) {
  const f = qb.frame;
  return [(lon - f.lon0) * f.kx, (f.lat0 - lat) * f.ky];
}

// Textos de SENAMHI de un nivel: los del aviso del día y, si no vienen, los de quebradas.yml; con el nombre del nivel
// según INDECI (severity, de quebradas.yml).
function qbTexts(rw, level) {
  const own = ((rw && rw.texts) || []).find((t) => t.level === level);
  const cfg = (QB.levels || []).find((t) => t.level === level);
  return own || cfg ? { ...(cfg || {}), ...(own || {}) } : null;
}

// «2 de nivel 4, 1 de nivel 3 y 4 de nivel 2», del más grave al menos grave. "" si hay un solo nivel.
function qbByLevel(d) {
  const levels = Object.keys(d.by).map(Number).sort((a, b) => b - a);
  return levels.length > 1 ? listJoin(levels.map((l) => `${d.by[l]} de nivel ${l}`)) : "";
}

// Veredicto: de lo que dice el aviso de SENAMHI, nunca de la lluvia medida. No dice «ninguna» en la ciudad ni el Bajo
// Piura: el aviso casi nunca marca zonas en terreno plano y lo explica la nota fija de quebradas.html (D59).
function qbVerdict(data) {
  const rw = data.ravine_warnings;
  if (!rw) return "Todavía no hay dato del aviso de quebradas de SENAMHI.";
  const zones = rw.zones || [];
  if (!zones.length) return "SENAMHI no marca zonas de Piura donde puedan activarse quebradas.";
  const ds = ravineDistricts(zones);
  const max = Math.max(...zones.map((z) => z.level));
  const top = ds.filter((d) => d.max === max).map((d) => d.name);
  const near = ds.filter((d) => d.near);
  const end = rw.date ? ravineSpan(rw)[1] : null;
  let t = end && Date.now() >= end
    ? `El último aviso de SENAMHI venció ${ravineAt(end)}: marcaba ${zonesText(zones.length)} de Piura donde podían activarse quebradas`
    : `SENAMHI marca ${zonesText(zones.length)} de Piura donde pueden activarse quebradas${rw.date ? ` ${ravineWhen(rw)}` : ""}`;
  t += ds.length > 3 ? `, en ${ds.length} distritos. ` : `: en ${listJoin(ds.map((d) => d.name))}. `;
  const all = zones.every((z) => z.level === max);
  const extreme = max === 4 ? ", magnitud extrema" : "";
  t += all ? `${zones.length === 1 ? "Es" : "Todas son"} de nivel ${max}${extreme}. `
    : `Las de nivel ${max}${extreme}${extreme ? "," : ""} están en ${top.length > 3 ? `${top.length} distritos` : listJoin(top)}. `;
  if (near.length) t += `En la ciudad y el Bajo Piura: ${listJoin(near.map((d) => `${d.name} (nivel ${d.max})`))}.`;
  return t.trim();
}

// Consulta que no trajo zonas y se conservan las anteriores sin confirmar (run.hold_warnings), o consulta caída.
function qbHeld(data) {
  const rw = data.ravine_warnings;
  const src = (data.sources || []).find((s) => s.source === "senamhi_wfs_quebradas");
  if (rw && data.ravine_warnings_unconfirmed && data.ravine_warnings_confirmed_utc) {
    return `La consulta ${ofTime(checkedAt(data, "senamhi_wfs_quebradas"))} no trajo zonas; se muestran las de la consulta ${ofTime(data.ravine_warnings_confirmed_utc)} hasta confirmarlo.`;
  }
  if (src && !src.ok && rw) return `La última consulta a SENAMHI no respondió; se muestra la consulta ${ofTime(rw.fetched_at_utc)}.`;
  return "";
}

function renderQbCard(data) {
  const rw = data.ravine_warnings;
  $("qb-card").hidden = !rw;
  if (!rw) return;
  const zones = rw.zones || [];
  const levels = [...new Set([4, 3, 2, ...zones.map((z) => z.level)])].sort((a, b) => b - a);
  $("qb-day").textContent = rw.date ? ` · ${dateLabel(rw.date)}` : "";
  const span = rw.date ? ravineSpan(rw) : null;
  $("qb-levels").innerHTML = levels.map((l) => {
    const n = zones.filter((z) => z.level === l).length;
    return `<li${n ? "" : ' class="zero"'}>${chip(ravineStatus(l))}<span><strong>${n}</strong> ${n === 1 ? "zona" : "zonas"}</span></li>`;
  }).join("");
  const held = qbHeld(data);
  const iso = (ms) => new Date(ms).toISOString();
  const rule = span ? `Aviso de corto plazo: rige 24 horas, del ${dayHour(iso(span[0]))} al ${dayHour(iso(span[1]))}. ` : "";
  $("qb-when").textContent = `${rule}Consultado ${atTime(rw.fetched_at_utc)}.${held ? ` ${held}` : ""}`;
  $("qb-credit-t").textContent = `, consultado ${atTime(rw.fetched_at_utc)}`;
}

function renderQbMap(data) {
  const rw = data.ravine_warnings;
  const zones = ((rw && rw.zones) || []).slice().sort((a, b) => a.level - b.level);
  const [vx, vy, vw, vh] = qb.frame.view;
  const pos = (x, y) => [((x - vx) / vw) * 100, ((y - vy) / vh) * 100];
  $("qb-dots").innerHTML = zones.map((z) => {
    const [x, y] = qbXY(z.lon, z.lat);
    const on = qb.picked === `${z.district}|${z.province}` ? " on" : "";
    return ravineShape(z.level, x, y, `qd l${z.level}${on}`);
  }).join("");
  $("qb-over").innerHTML = (QB.towns || []).map((t) => {
    const [px, py] = pos(...qbXY(t.lon, t.lat));
    return `<span class="qb-town a-${esc(t.anchor || "start")}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%"><i></i>${esc(t.name)}</span>`;
  }).join("");
  const ds = ravineDistricts(zones);
  $("qb-map").setAttribute("aria-label", zones.length
    ? `Mapa de Piura con ${zonesText(zones.length)} del aviso de quebradas de SENAMHI, en ${ds.length === 1 ? "1 distrito" : `${ds.length} distritos`}. La lista por distrito está debajo.`
    : "Mapa de Piura sin zonas del aviso de quebradas de SENAMHI.");
  const present = [...new Set([2, 3, 4, ...zones.map((z) => z.level)])].sort((a, b) => a - b);
  $("qb-key").innerHTML = present.map((l) => `<li><svg viewBox="-6 -6 12 12" aria-hidden="true" focusable="false">${ravineShape(l, 0, 0, `qd l${l}`)}</svg>Nivel ${l}</li>`).join("");
}

function renderQbList(data) {
  const rw = data.ravine_warnings;
  const ds = ravineDistricts((rw && rw.zones) || []);
  $("qb-list-sec").hidden = !ds.length;
  $("qb-list").innerHTML = (qb.open ? ds : ds.slice(0, QB_FIRST)).map((d) => {
    const k = `${d.name}|${d.province}`;
    const by = qbByLevel(d);
    return `<li><button type="button" class="qb-row${qb.picked === k ? " on" : ""}" data-k="${esc(k)}" aria-pressed="${qb.picked === k}">`
      + `${chip(ravineStatus(d.max))}<span class="qb-row-t"><strong>${esc(d.name)}</strong> <span class="muted">(${esc(d.province)})</span>`
      + `<span class="qb-row-n">${zonesText(d.n)}${by ? `: ${by}` : ""}${d.near ? " · ciudad o Bajo Piura" : ""}</span></span></button></li>`;
  }).join("");
  $("qb-more").hidden = ds.length <= QB_FIRST;
  $("qb-more").textContent = qb.open ? "Ver menos" : `Ver los ${ds.length} distritos`;
  $("qb-more").setAttribute("aria-expanded", String(qb.open));
}

function renderQbTip(data) {
  const tip = $("qb-tip");
  const rw = data.ravine_warnings;
  const d = ravineDistricts((rw && rw.zones) || []).find((x) => `${x.name}|${x.province}` === qb.picked);
  tip.hidden = !d;
  if (!d) { tip.innerHTML = ""; return; }
  const t = qbTexts(rw, d.max);
  const by = qbByLevel(d);
  tip.innerHTML = `<p class="qb-tip-h">${chip(ravineStatus(d.max))} <strong>${esc(d.name)}</strong> <span class="muted">(${esc(d.province)})</span></p>`
    + `<p>${zonesText(d.n)}${by ? `: ${by}` : ""}.</p>`
    + (t ? `<p><strong>SENAMHI:</strong> «${esc(t.description)}»</p><p><strong>Recomendación:</strong> «${esc(t.recommendation)}»</p>` : "")
    + `<button type="button" class="btn qb-tip-x" data-close>Cerrar</button>`;
}

function renderQbTexts(data) {
  const levels = [...new Set([...(QB.levels || []).map((t) => t.level), ...((data.ravine_warnings || {}).texts || []).map((t) => t.level)])].sort((a, b) => a - b);
  $("qb-texts").innerHTML = levels.map((l) => {
    const t = qbTexts(data.ravine_warnings, l);
    const sev = t.severity ? ` <strong>Severidad ${esc(t.severity)}.</strong>` : "";
    return `<div class="qb-text">${chip(ravineStatus(l))}${sev}<p>«${esc(t.description)}»</p><p><strong>Recomendación:</strong> «${esc(t.recommendation)}»</p></div>`;
  }).join("") + `<p class="bp-small">Entre comillas, los textos del aviso de SENAMHI, tal como vienen en cada zona. El nombre de cada nivel, según ${
    QB.severity_source && QB.severity_source.url ? `<a href="${safeUrl(QB.severity_source.url)}" rel="noopener">${esc(QB.severity_source.label)}</a>` : "INDECI"}.</p>`;
}

function drawQb(data) {
  $("qb-verdict").hidden = false;
  $("qb-verdict").textContent = qbVerdict(data);
  renderQbCard(data);
  renderQbMap(data);
  renderQbList(data);
  renderQbTip(data);
}

function renderQuebradas(data, fromCache) {
  renderHeader(data, fromCache);
  $("rain-notice").innerHTML = rainNoticeHtml(data);
  $("qb-now").innerHTML = rainText(data);
  renderQbTexts(data);
  drawQb(data);
}

function qbFailed() {
  $("qb-verdict").hidden = false;
  $("qb-verdict").innerHTML = `No se pudieron cargar los datos. Consulte el <a href="https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada" rel="noopener">aviso de activación de quebradas de SENAMHI</a>.`;
  $("qb-now").textContent = "Sin dato.";
}

function setupQb() {
  qb.frame = qbFrame();
  const [vx, vy, vw, vh] = qb.frame.view;
  const view = [vx, vy, vw, vh].map((v) => v.toFixed(1)).join(" ");
  $("basemap").setAttribute("viewBox", view);
  $("qb-dots").setAttribute("viewBox", view);
  $("qb-map").style.aspectRatio = `${vw.toFixed(1)} / ${vh.toFixed(1)}`;
  const redraw = () => state.data && drawQb(state.data);
  $("qb-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    qb.picked = qb.picked === b.dataset.k ? "" : b.dataset.k;
    redraw();
    if (qb.picked) $("qb-tip").scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  $("qb-more").addEventListener("click", () => { qb.open = !qb.open; state.data && renderQbList(state.data); });
  $("qb-tip").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) { qb.picked = ""; redraw(); } });
  // Un toque o clic en el mapa abre el distrito de la zona más cercana (hasta QB_HIT px). Las zonas no toman el
  // foco una por una: la lista por distrito es el acceso con teclado y lector de pantalla.
  $("qb-map").addEventListener("click", (e) => {
    const zones = ((state.data && state.data.ravine_warnings) || {}).zones || [];
    const box = $("qb-map").getBoundingClientRect();
    const sc = Math.min(box.width / vw, box.height / vh);
    let best = null;
    for (const z of zones) {
      const [x, y] = qbXY(z.lon, z.lat);
      const px = box.left + (box.width - vw * sc) / 2 + (x - vx) * sc;
      const py = box.top + (box.height - vh * sc) / 2 + (y - vy) * sc;
      const dist = Math.hypot(px - e.clientX, py - e.clientY);
      if (dist < QB_HIT && (!best || dist < best.dist - 4 || (dist - best.dist < 4 && z.level > best.z.level))) best = { dist, z };
    }
    qb.picked = best ? `${best.z.district}|${best.z.province}` : "";
    redraw();
  });
}

setupQb();
startData({ render: renderQuebradas, failed: qbFailed });
