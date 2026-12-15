// Página Quebradas (quebradas.html, D59 y D60): el aviso de activación de quebradas de SENAMHI (ravine_warnings de
// latest.json) en un veredicto integrado (el estado del aviso, el aviso de lluvias que rige, la cita de INDECI y la nota
// fija), un mapa con la figura del nivel de cada zona y, en las zonas grandes, su contorno, y una lista por distrito;
// la lluvia de la última hora va como contexto. El observatorio no calcula ni estima nada: todo estado es el del aviso de
// SENAMHI. Usa comun.js (startData, ravineState, rainNoticeHtml, rainText, ravineDistricts, fitFrame…). Encuadre,
// pueblos y textos de cada nivel vienen en #qb-cfg (build_site.py, quebradas.yml).

const QB = (() => {
  try { return JSON.parse($("qb-cfg").textContent) || {}; } catch (_) { return {}; }
})();
// Distritos que se ven antes de «Ver los N distritos».
const QB_FIRST = 8;
// Distancia máxima, en px de pantalla, del puntero o del dedo a la figura de una zona.
const QB_HIT = 14;
// En px (D60): margen interno del mapa, 16 px más media figura (la mayor, el octágono, mide unos 10 px).
const QB_PAD = 16 + 6;
// El mapa no pasa del 85 % del alto de la ventana (sin desplazamiento propio).
const QB_MAX_VH = 0.85;
// Recuadro de «Todo» de la página de Lluvia, por si #qb-cfg no lo trae: [oeste, sur, este, norte].
const QB_FRAME = [-81.219, -5.84, -79.431, -4.261];
// picked: distrito elegido («Distrito|Provincia»); tip: zona del tooltip fijado con un toque o un clic.
const qb = { open: false, picked: "", proj: null, info: null, view: null, tip: null, zones: [] };

// Proyección del mapa base (site/_inc/mapa-base.html).
function qbProj() {
  const d = $("basemap").dataset;
  return { lon0: Number(d.lon0), lat0: Number(d.lat0), kx: Number(d.kx), ky: Number(d.ky) };
}

function qbXY(lon, lat, f = qb.proj) {
  return [(lon - f.lon0) * f.kx, (f.lat0 - lat) * f.ky];
}

// Recuadro con información del mapa (D60), en unidades del dibujo: el de «Todo» de Lluvia (estaciones y pueblos), los
// pueblos de esta página y las zonas que se dibujan, con sus contornos; sin margen (lo pone fitFrame, en px). Casi
// siempre es el de Lluvia: crece solo si una zona o un pueblo quedan afuera (Talara, al oeste).
function qbInfo(zones, f = qb.proj, cfg = QB) {
  const [w, s, e, n] = Array.isArray(cfg.frame) && cfg.frame.length === 4 ? cfg.frame : QB_FRAME;
  const pts = [[w, n], [e, s], ...(cfg.towns || []).map((t) => [t.lon, t.lat]),
    ...zones.flatMap((z) => [[z.lon, z.lat], ...(Array.isArray(z.outline) ? z.outline : [])])];
  const xy = pts.map(([lon, lat]) => qbXY(lon, lat, f));
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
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

// Veredicto con zonas (un aviso vigente, ravineState): de lo que dice el aviso de SENAMHI, nunca de la lluvia medida. No
// dice «ninguna» en la ciudad ni el Bajo Piura: el aviso casi nunca marca zonas en terreno plano y lo explica la nota
// fija (D59). Texto plano.
function qbVerdict(rw) {
  const zones = rw.zones;
  const ds = ravineDistricts(zones);
  const max = Math.max(...zones.map((z) => z.level));
  const top = ds.filter((d) => d.max === max).map((d) => d.name);
  const near = ds.filter((d) => d.near);
  let t = `SENAMHI marca ${zonesText(zones.length)} de Piura donde pueden activarse quebradas ${ravineWhen(rw)}`;
  t += ds.length > 3 ? `, en ${ds.length} distritos. ` : `: en ${listJoin(ds.map((d) => d.name))}. `;
  const all = zones.every((z) => z.level === max);
  const extreme = max === 4 ? ", magnitud extrema" : "";
  t += all ? `${zones.length === 1 ? "Es" : "Todas son"} de nivel ${max}${extreme}. `
    : `Las de nivel ${max}${extreme}${extreme ? "," : ""} están en ${top.length > 3 ? `${top.length} distritos` : listJoin(top)}. `;
  if (near.length) t += `En la ciudad y el Bajo Piura: ${listJoin(near.map((d) => `${d.name} (nivel ${d.max})`))}.`;
  return t.trim();
}

// Consulta que no trajo zonas y se conservan las anteriores sin confirmar (run.hold_warnings). "" si no.
function qbHeld(data) {
  if (data.ravine_warnings && data.ravine_warnings_unconfirmed && data.ravine_warnings_confirmed_utc) {
    return `La consulta ${ofTime(checkedAt(data, "senamhi_wfs_quebradas"))} no trajo zonas; se muestran las de la consulta ${ofTime(data.ravine_warnings_confirmed_utc)} hasta confirmarlo.`;
  }
  return "";
}

// La línea chica bajo el veredicto: la vigencia y la hora de la consulta; con la fuente caída, que se muestra el aviso
// guardado; con un aviso vencido, cuándo venció; sin consulta, dónde ver el aviso oficial. HTML.
function qbWhenHtml(st, data) {
  const iso = (ms) => new Date(ms).toISOString();
  if (st.kind === "zones") {
    const [from, to] = ravineSpan(st.rw);
    const failed = st.failed ? `<strong>${esc(ravineStateText({ kind: "failed", since: st.since }))}: se muestra el último aviso que trajimos, que sigue vigente.</strong> ` : "";
    const held = qbHeld(data);
    return `${failed}Aviso de corto plazo: rige 24 horas, del ${dayHour(iso(from))} al ${dayHour(iso(to))}. Consultado ${atTime(st.rw.fetched_at_utc)}.${held ? ` ${esc(held)}` : ""}`;
  }
  if (st.kind === "none") return st.expired ? `El aviso del ${dateLabel(st.expired.date)}, con ${zonesText(st.expired.zones.length)}, venció ${ravineAt(ravineSpan(st.expired)[1])}.` : "";
  return `Mientras tanto, vea el <a href="https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada" rel="noopener">aviso oficial de SENAMHI</a>.`;
}

// Veredicto integrado (D60): el estado (con zonas, la etiqueta del nivel mayor), su línea chica y el aviso de lluvias;
// la cita de INDECI y la nota fija van en el HTML. El borde del bloque toma el color del nivel mayor.
function renderQbHead(data, st) {
  const head = $("qb-head");
  const zones = st.kind === "zones" ? st.rw.zones : [];
  const max = zones.length ? Math.max(...zones.map((z) => z.level)) : 0;
  head.dataset.state = st.kind;
  head.dataset.tone = max ? RAVINE_TONE[max] || "" : "";
  $("qb-verdict").innerHTML = st.kind === "zones" ? `${chip(ravineStatus(max))} ${esc(qbVerdict(st.rw))}` : esc(ravineStateText(st));
  const when = qbWhenHtml(st, data);
  $("qb-when").innerHTML = when;
  $("qb-when").hidden = !when;
  $("rain-notice").innerHTML = rainNoticeHtml(data);
}

// ---------- Mapa ----------

// Contorno de una zona grande (outline de latest.json, D60) como trazado del dibujo, con el color de su nivel. "" si
// la zona no lo trae (las de 3 km o menos: basta su figura).
function qbOutline(z, cls = "") {
  if (!Array.isArray(z.outline) || z.outline.length < 3) return "";
  const d = z.outline.map(([lon, lat], i) => { const [x, y] = qbXY(lon, lat); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join("");
  return `<path class="qo l${z.level}${cls}" d="${d}Z"/>`;
}

// Tamaño de la caja del mapa y su encuadre (fitFrame, comun.js) con el ancho de su columna. false si todavía no tiene
// ancho.
function qbSize() {
  const box = $("qb-map");
  const width = box.parentElement.clientWidth;
  if (!width || !qb.info) return false;
  const fit = fitFrame(qb.info, width, Math.round(innerHeight * QB_MAX_VH), QB_PAD);
  box.style.width = fit.w < width - 1 ? `${Math.round(fit.w)}px` : "";
  box.style.height = `${Math.round(fit.h)}px`;
  box.style.aspectRatio = "auto";
  qb.view = fit.view;
  const vb = fit.view.join(" ");
  $("basemap").setAttribute("viewBox", vb);
  $("qb-dots").setAttribute("viewBox", vb);
  return true;
}

// Zonas del mapa y de la lista: las del aviso vigente; con la fuente caída sin aviso vigente o sin aviso, ninguna.
function renderQbMap(st) {
  const zones = st.kind === "zones" ? st.rw.zones.slice().sort((a, b) => a.level - b.level) : [];
  qb.zones = zones;
  qb.info = qbInfo(zones);
  qbSize();
  const [vx, vy, vw, vh] = qb.view || qb.info;
  const pos = (x, y) => [((x - vx) / vw) * 100, ((y - vy) / vh) * 100];
  const on = (z) => (qb.picked === `${z.district}|${z.province}` ? " on" : "");
  // Primero los contornos (de menor a mayor nivel) y encima las figuras: la figura dice el nivel, no solo el color.
  $("qb-dots").innerHTML = `<g class="qo-layer">${zones.map((z) => qbOutline(z, on(z))).join("")}</g>`
    + zones.map((z) => { const [x, y] = qbXY(z.lon, z.lat); return ravineShape(z.level, x, y, `qd l${z.level}${on(z)}`); }).join("");
  $("qb-over").innerHTML = (QB.towns || []).map((t) => {
    const [px, py] = pos(...qbXY(t.lon, t.lat));
    return `<span class="qb-town a-${esc(t.anchor || "start")}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%"><i></i>${esc(t.name)}</span>`;
  }).join("");
  const ds = ravineDistricts(zones);
  $("qb-map").setAttribute("aria-label", zones.length
    ? `Mapa de Piura con ${zonesText(zones.length)} del aviso de quebradas de SENAMHI, en ${ds.length === 1 ? "1 distrito" : `${ds.length} distritos`}. La lista por distrito está debajo.`
    : st.kind === "failed" ? "Mapa de Piura sin zonas: no se pudo consultar el aviso de quebradas de SENAMHI." : "Mapa de Piura sin zonas con aviso de quebradas de SENAMHI.");
  // Sin zonas, un rótulo sobre el mapa y la leyenda atenuada (D60); con la fuente caída, no se dice «sin zonas».
  const empty = st.kind === "failed" ? "No pudimos consultar el aviso: el mapa no muestra zonas" : zones.length ? "" : "Sin zonas con aviso en este momento";
  $("qb-empty").textContent = empty;
  $("qb-empty").hidden = !empty;
  $("qb-key").classList.toggle("off", !zones.length);
  $("qb-key").innerHTML = [2, 3, 4].map((l) => {
    const n = zones.filter((z) => z.level === l).length;
    return `<li${n ? "" : ' class="zero"'}><svg viewBox="-6 -6 12 12" aria-hidden="true" focusable="false">${ravineShape(l, 0, 0, `qd l${l}`)}</svg>Nivel ${l}${n ? ` · ${zonesText(n)}` : ""}</li>`;
  }).join("") + (zones.some((z) => z.outline) ? `<li><svg viewBox="0 0 14 10" aria-hidden="true" focusable="false"><path class="qo lk" d="M1 5L5 1L13 3L11 9L3 9Z"/></svg>Contorno de las zonas de más de 3 km</li>` : "");
  $("qb-credit-t").textContent = st.kind === "zones" ? `, consultado ${atTime(st.rw.fetched_at_utc)}` : st.kind === "none" ? `, consultado ${atTime(st.at)}` : "";
}

// ---------- Tooltip de cada zona (D60) ----------

// En px dentro del mapa: escala y desplazamiento del dibujo (preserveAspectRatio «xMidYMid meet»).
function qbScreen() {
  const box = $("qb-map");
  const [vx, vy, vw, vh] = qb.view || qb.info;
  const W = box.clientWidth, H = box.clientHeight;
  const s = Math.min(W / vw, H / vh);
  return { box, s, ox: (W - vw * s) / 2 - vx * s, oy: (H - vh * s) / 2 - vy * s };
}

// ¿El punto (x, y), en unidades del dibujo, cae dentro del contorno de la zona?
function qbInside(z, x, y) {
  if (!Array.isArray(z.outline) || z.outline.length < 3) return false;
  const pts = z.outline.map(([lon, lat]) => qbXY(lon, lat));
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// La zona en un punto de la pantalla: la de figura más cercana (hasta QB_HIT px; a igual distancia, la de nivel mayor)
// o, si no hay, la de mayor nivel cuyo contorno lo contiene. null si ninguna.
function qbZoneAt(clientX, clientY) {
  if (!qb.zones.length) return null;
  const { box, s, ox, oy } = qbScreen();
  const r = box.getBoundingClientRect();
  const px = clientX - r.left, py = clientY - r.top;
  let best = null;
  for (const z of qb.zones) {
    const [x, y] = qbXY(z.lon, z.lat);
    const dist = Math.hypot(ox + x * s - px, oy + y * s - py);
    if (dist < QB_HIT && (!best || dist < best.dist - 4 || (dist - best.dist < 4 && z.level > best.z.level))) best = { dist, z };
  }
  if (best) return best.z;
  const ux = (px - ox) / s, uy = (py - oy) / s;
  return qb.zones.filter((z) => qbInside(z, ux, uy)).sort((a, b) => b.level - a.level)[0] || null;
}

// Contenido del tooltip: el nivel, el distrito, el texto de SENAMHI y la vigencia. HTML.
function qbTipHtml(z, rw) {
  const t = qbTexts(rw, z.level);
  return `<p class="qb-tt-h">${chip(ravineStatus(z.level))} <strong>${esc(z.district)}</strong> <span class="muted">(${esc(z.province)})</span></p>`
    + (t ? `<p>SENAMHI: «${esc(t.description)}»</p>` : "")
    + `<p class="qb-tt-when">Rige ${esc(ravineWhen(rw))}.</p>`;
}

// Muestra el tooltip de la zona z junto a su figura (o al puntero: at, [clientX, clientY]), dentro del mapa; null lo
// oculta.
function qbShowTip(z, at) {
  const tt = $("qb-tt");
  const st = state.data ? ravineState(state.data) : null;
  if (!z || !st || st.kind !== "zones") { tt.hidden = true; tt.innerHTML = ""; return; }
  const { box, s, ox, oy } = qbScreen();
  const [x, y] = qbXY(z.lon, z.lat);
  const r = box.getBoundingClientRect();
  const [px, py] = at ? [at[0] - r.left, at[1] - r.top] : [ox + x * s, oy + y * s];
  const html = qbTipHtml(z, st.rw);
  if (tt.innerHTML !== html) tt.innerHTML = html;
  tt.hidden = false;
  // A la derecha y abajo del punto; si no cabe, del otro lado. Nunca fuera del mapa.
  const W = box.clientWidth, H = box.clientHeight, w = tt.offsetWidth, h = tt.offsetHeight;
  const left = px + 14 + w <= W - 8 ? px + 14 : Math.max(8, px - 14 - w);
  const top = py + 14 + h <= H - 8 ? py + 14 : Math.max(8, py - 14 - h);
  tt.style.left = `${Math.round(left)}px`;
  tt.style.top = `${Math.round(top)}px`;
}

// ---------- Lista y ficha ----------

function renderQbList() {
  const ds = ravineDistricts(qb.zones);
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

// Ficha del distrito elegido (con el mouse, el dedo o, desde la lista, el teclado): sus zonas, la vigencia y el texto
// de SENAMHI del nivel mayor.
function renderQbTip(st) {
  const tip = $("qb-tip");
  const d = ravineDistricts(qb.zones).find((x) => `${x.name}|${x.province}` === qb.picked);
  tip.hidden = !d;
  if (!d) { tip.innerHTML = ""; return; }
  const t = qbTexts(st.rw, d.max);
  const by = qbByLevel(d);
  tip.innerHTML = `<p class="qb-tip-h">${chip(ravineStatus(d.max))} <strong>${esc(d.name)}</strong> <span class="muted">(${esc(d.province)})</span></p>`
    + `<p>${zonesText(d.n)}${by ? `: ${by}` : ""}. Rige ${esc(ravineWhen(st.rw))}.</p>`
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
  const st = ravineState(data);
  if (st.kind !== "zones" || !st.rw.zones.some((z) => `${z.district}|${z.province}` === qb.picked)) qb.picked = "";
  renderQbHead(data, st);
  renderQbMap(st);
  renderQbList();
  renderQbTip(st);
  // El tooltip fijado sigue en su zona si la zona sigue en el aviso (se compara por lugar y nivel: el dato es nuevo).
  const same = (a, b) => a && b && a.lat === b.lat && a.lon === b.lon && a.level === b.level;
  qb.tip = qb.tip ? qb.zones.find((z) => same(z, qb.tip)) || null : null;
  qbShowTip(qb.tip);
}

function renderQuebradas(data, fromCache) {
  renderHeader(data, fromCache);
  $("qb-now").innerHTML = rainText(data);
  renderQbTexts(data);
  drawQb(data);
}

function qbFailed() {
  $("qb-verdict").innerHTML = `No se pudieron cargar los datos. Consulte el <a href="https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada" rel="noopener">aviso de activación de quebradas de SENAMHI</a>.`;
  $("qb-now").textContent = "Sin dato.";
}

function setupQb() {
  qb.proj = qbProj();
  qb.info = qbInfo([]);
  qbSize();
  const redraw = () => state.data && drawQb(state.data);
  $("qb-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    const k = b.dataset.k;
    qb.tip = null;
    qb.picked = qb.picked === k ? "" : k;
    redraw();
    // La lista se vuelve a dibujar: el foco vuelve a la fila elegida, para seguir con el teclado.
    const again = [...$("qb-list").querySelectorAll("[data-k]")].find((x) => x.dataset.k === k);
    if (again) again.focus({ preventScroll: true });
    if (qb.picked) $("qb-tip").scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  $("qb-more").addEventListener("click", () => { qb.open = !qb.open; renderQbList(); });
  $("qb-tip").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) { qb.picked = ""; qb.tip = null; redraw(); } });
  // Con el mouse, el tooltip sigue al puntero sobre las zonas. Un toque o un clic lo deja fijo en la zona y abre la
  // ficha de su distrito; fuera de las zonas, los cierra. Con el teclado, la lista por distrito abre la misma ficha (las
  // zonas no toman el foco una por una).
  const map = $("qb-map");
  map.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || qb.tip) return;
    const z = qbZoneAt(e.clientX, e.clientY);
    map.classList.toggle("over-zone", !!z);
    qbShowTip(z, z ? [e.clientX, e.clientY] : null);
  });
  map.addEventListener("pointerleave", () => { if (!qb.tip) qbShowTip(null); });
  map.addEventListener("click", (e) => {
    const z = qbZoneAt(e.clientX, e.clientY);
    qb.tip = z;
    qb.picked = z ? `${z.district}|${z.province}` : "";
    redraw();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || (!qb.tip && !qb.picked) || document.querySelector("#menu[open]")) return;
    qb.tip = null;
    qb.picked = "";
    redraw();
  });
  // La caja se vuelve a medir con el ancho de su columna y el alto de la ventana.
  let size = "";
  const relayout = () => {
    const key = `${map.parentElement.clientWidth}x${innerHeight}`;
    if (key === size) return;
    size = key;
    if (state.data) drawQb(state.data);
    else qbSize();
  };
  if (window.ResizeObserver) new ResizeObserver(relayout).observe(map.parentElement);
  window.addEventListener("resize", relayout);
  // En la computadora, la columna más corta (el riel o el mapa con la lista) acompaña el desplazamiento.
  stickShorter(document.querySelector(".qb-rail"), document.querySelector(".qb-mapcol"));
}

setupQb();
startData({ render: renderQuebradas, failed: qbFailed });
