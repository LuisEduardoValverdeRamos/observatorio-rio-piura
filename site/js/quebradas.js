// Página Quebradas (quebradas.html, D59, D60 y D65): el aviso de activación de quebradas de SENAMHI (ravine_warnings de
// latest.json). Primero, el veredicto del aviso. Después, un mapa liviano en SVG, sin teselas: los límites de los
// distritos de INEI, la forma de cada zona del aviso (del archivo del día, data/avisos/quebradas/{fecha}.json) con el
// color y la figura de su nivel, encuadrado en las zonas que rigen; al lado, la lista por distrito, el aviso de lluvias
// y las notas. Un toque en una zona o en un distrito abre su ficha, con «Ver mi zona» si el distrito tiene vista. A
// pedido, el mismo mapa en MapLibre con OpenStreetMap debajo (mapa-interactivo.js). Un aviso vencido no se muestra como
// vigente: sus zonas van atenuadas y el veredicto dice cuándo venció. El observatorio no calcula ni estima nada: todo
// nivel es el del aviso de SENAMHI. Usa comun.js (startData, ravineState, rainNoticeHtml, rainText, ravineDistricts,
// fitFrame…). Encuadre, pueblos, textos de cada nivel y lugares de Mi zona vienen en #qb-cfg (build_site.py).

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
// Encuadre de las zonas (D65): un margen de 15 % alrededor de su recuadro y al menos 0,35° de lado (unos 39 km), para
// que una zona chica no se vea como si fuera la región.
const QB_ZONE_PAD = 0.15;
const QB_ZONE_MIN = 0.35;
// Los nombres de todos los distritos, con el encuadre de menos de 1,1° de ancho (zoom medio); los de los distritos con
// zonas, siempre. En el mapa interactivo, desde el zoom 9.
const QB_NAMES_SPAN = 1.1;
const QB_NAMES_ZOOM = 9;
// Tamaño de las figuras en px de pantalla, a cualquier encuadre (ravineShape las dibuja con un radio de 3,4 a 5).
const QB_FIGURE_PX = 1.8;
const QB_GEO_URL = "geo/distritos.json";
const QB_ML = "js/mapa-interactivo.js";
// picked: distrito elegido («Distrito|Provincia»); tip: lo fijado con un toque o un clic ({ zone } o { dist, at });
// region: el usuario pidió ver toda la región; shapes: forma de cada zona por fecha del aviso; ml: el mapa interactivo.
const qb = {
  open: false, picked: "", proj: null, info: null, view: null, tip: null, zones: [], old: false, rw: null, region: false,
  geo: null, shapes: {}, asked: {}, ml: null, mlLoading: false,
};

// Proyección del mapa base (site/_inc/mapa-base.html).
function qbProj() {
  const d = $("basemap").dataset;
  return { lon0: Number(d.lon0), lat0: Number(d.lat0), kx: Number(d.kx), ky: Number(d.ky) };
}

function qbXY(lon, lat, f = qb.proj) {
  return [(lon - f.lon0) * f.kx, (f.lat0 - lat) * f.ky];
}

function qbLonLat(x, y, f = qb.proj) {
  return [f.lon0 + x / f.kx, f.lat0 - y / f.ky];
}

// ---------- Niveles ----------

// Nombre (severidad según INDECI) y acción de un nivel (quebradas.yml): { severity, action } o {}.
const qbLevel = (level) => (QB.levels || []).find((t) => t.level === level) || {};

// Etiqueta del nivel con su nombre: «NIVEL 4 · EXTREMA». Nunca el número solo (D65). De un aviso vencido, en gris y
// con «vencido»: un nivel que ya no rige no lleva el color de uno vigente.
function qbChip(level, old = false) {
  const sev = qbLevel(level).severity;
  const label = `Nivel ${level}${sev ? ` · ${capitalize(sev)}` : ""}`;
  return old ? chip({ label: `${label} · vencido`, cls: "s-x", icon: "circle-dashed" }) : chip({ ...ravineStatus(level), label });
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

// Id de «Mi zona» de un distrito (#qb-cfg places), o null.
const qbPlace = (district, province) => (QB.places || {})[`${plain(district)}|${plain(province)}`] || null;

// ---------- Veredicto ----------

// Las zonas que dibuja la página: las del aviso vigente o, si venció sin uno nuevo, las del vencido (old), atenuadas.
// Con la fuente caída sin aviso vigente, ninguna. { zones, old, rw }.
function qbZonesOf(st) {
  if (st.kind === "zones") return { zones: st.rw.zones, old: false, rw: st.rw };
  if (st.kind === "none" && st.expired) return { zones: st.expired.zones, old: true, rw: st.expired };
  return { zones: [], old: false, rw: null };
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

// Veredicto de un aviso que venció sin otro nuevo (D65): nunca un nivel vigente. Texto plano.
function qbExpiredVerdict(st) {
  return `El aviso venció ${ravineAt(ravineSpan(st.expired)[1])}; sin aviso nuevo de SENAMHI (consultado ${atTime(st.at)}).`;
}

// Consulta que no trajo zonas y se conservan las anteriores sin confirmar (run.hold_warnings). "" si no.
function qbHeld(data) {
  if (data.ravine_warnings && data.ravine_warnings_unconfirmed && data.ravine_warnings_confirmed_utc) {
    return `La consulta ${ofTime(checkedAt(data, "senamhi_wfs_quebradas"))} no trajo zonas; se muestran las de la consulta ${ofTime(data.ravine_warnings_confirmed_utc)} hasta confirmarlo.`;
  }
  return "";
}

// La línea chica bajo el veredicto: la vigencia y la hora de la consulta; con la fuente caída, que se muestra el aviso
// guardado; con un aviso vencido, qué muestra el mapa; sin consulta, dónde ver el aviso oficial. HTML.
function qbWhenHtml(st, data) {
  const iso = (ms) => new Date(ms).toISOString();
  if (st.kind === "zones") {
    const [from, to] = ravineSpan(st.rw);
    const failed = st.failed ? `<strong>${esc(ravineStateText({ kind: "failed", since: st.since }))}: se muestra el último aviso que trajimos, que sigue vigente.</strong> ` : "";
    const held = qbHeld(data);
    return `${failed}Aviso de corto plazo: rige 24 horas, del ${dayHour(iso(from))} al ${dayHour(iso(to))}. Consultado ${atTime(st.rw.fetched_at_utc)}.${held ? ` ${esc(held)}` : ""}`;
  }
  if (st.kind === "none") return st.expired ? `En el mapa, atenuadas, las ${zonesText(st.expired.zones.length)} del aviso del ${dateLabel(st.expired.date)}: ya no rigen.` : "";
  return `Mientras tanto, vea el <a href="https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada" rel="noopener">aviso oficial de SENAMHI</a>.`;
}

// Veredicto (D60 y D65): el estado (con zonas, la etiqueta del nivel mayor) y su línea chica. El borde del bloque toma
// el color del nivel mayor; con el aviso vencido, ninguno.
function renderQbHead(data, st) {
  const head = $("qb-head");
  const zones = st.kind === "zones" ? st.rw.zones : [];
  const max = zones.length ? Math.max(...zones.map((z) => z.level)) : 0;
  head.dataset.state = st.kind === "none" && st.expired ? "expired" : st.kind;
  head.dataset.tone = max ? RAVINE_TONE[max] || "" : "";
  $("qb-verdict").innerHTML = st.kind === "zones" ? `${qbChip(max)} ${esc(qbVerdict(st.rw))}`
    : st.kind === "none" && st.expired ? esc(qbExpiredVerdict(st)) : esc(ravineStateText(st));
  const when = qbWhenHtml(st, data);
  $("qb-when").innerHTML = when;
  $("qb-when").hidden = !when;
  $("rain-notice").innerHTML = rainNoticeHtml(data);
}

// ---------- Formas: distritos y zonas ----------

// Área y centro de un anillo [[lon, lat], …] (fórmula del polígono).
function qbRingStats(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j], [x1, y1] = ring[i];
    const k = x0 * y1 - x1 * y0;
    a += k;
    cx += (x0 + x1) * k;
    cy += (y0 + y1) * k;
  }
  return a ? { area: Math.abs(a / 2), at: [cx / (3 * a), cy / (3 * a)] } : { area: 0, at: ring[0] };
}

// Los distritos, una sola vez: anillos exteriores (lon, lat) y el punto del nombre (centro de su parte mayor).
async function qbLoadGeo() {
  try {
    const res = await fetch(QB_GEO_URL);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const geo = await res.json();
    qb.geo = (geo.features || []).map((f) => {
      const rings = (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]).map((p) => p[0]);
      const main = rings.map(qbRingStats).sort((a, b) => b.area - a.area)[0];
      return { name: f.properties.name, province: f.properties.province, rings, label: main.at, feature: f };
    });
  } catch (err) {
    console.error(err);
    qb.geo = [];
  }
  if (state.data) drawQb(state.data);
}

// La forma de cada zona del aviso de una fecha (el archivo del día, D65), una vez por fecha. Sin el archivo, quedan el
// contorno de las zonas grandes (outline) y la figura de cada una.
async function qbLoadShapes(date) {
  if (!date || qb.asked[date]) return;
  qb.asked[date] = true;
  try {
    const res = await fetch(`data/avisos/quebradas/${encodeURIComponent(date)}.json`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const doc = await res.json();
    qb.shapes[date] = new Map((doc.zones || []).filter((z) => Array.isArray(z.shape)).map((z) => [qbKey(z), z.shape]));
  } catch (err) {
    console.error(err);
    qb.shapes[date] = new Map();
  }
  if (state.data) drawQb(state.data);
}

const qbKey = (z) => `${z.lat}|${z.lon}|${z.level}`;

// Anillos (lon, lat) de una zona: su forma del archivo del día o su contorno. [] si no hay ninguno.
function qbRings(z) {
  const shape = qb.rw && qb.shapes[qb.rw.date] ? qb.shapes[qb.rw.date].get(qbKey(z)) : null;
  if (Array.isArray(shape) && shape.length) return shape;
  return Array.isArray(z.outline) && z.outline.length > 2 ? [z.outline] : [];
}

function qbPath(rings) {
  return rings.map((r) => `M${r.map(([lon, lat]) => qbXY(lon, lat).map((v) => v.toFixed(2)).join(" ")).join("L")}Z`).join("");
}

// ¿El punto (lon, lat) cae dentro de alguno de los anillos?
function qbInRings(rings, lon, lat) {
  return rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

// ---------- Encuadre ----------

// Recuadro [oeste, sur, este, norte] de las zonas, con margen y lado mínimo (D65). null sin zonas.
function qbZoneBox(zones) {
  if (!zones.length) return null;
  const pts = zones.flatMap((z) => [[z.lon, z.lat], ...qbRings(z).flat()]);
  let [w, s, e, n] = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const grow = (lo, hi) => {
    const span = Math.max(QB_ZONE_MIN, (hi - lo) * (1 + 2 * QB_ZONE_PAD));
    const mid = (lo + hi) / 2;
    return [mid - span / 2, mid + span / 2];
  };
  [w, e] = grow(w, e);
  [s, n] = grow(s, n);
  return [w, s, e, n];
}

// Recuadro de la región, en grados: el de «Todo» de Lluvia, con los pueblos de esta página y las zonas (Talara, al
// oeste, puede quedar afuera).
function qbRegionBox(zones, cfg = QB) {
  const [w, s, e, n] = Array.isArray(cfg.frame) && cfg.frame.length === 4 ? cfg.frame : QB_FRAME;
  const pts = [[w, n], [e, s], ...(cfg.towns || []).map((t) => [t.lon, t.lat]), ...zones.map((z) => [z.lon, z.lat])];
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

// El recuadro que se muestra: el de las zonas o, sin zonas o si el usuario lo pidió, el de la región.
function qbBox(zones) {
  return (!qb.region && qbZoneBox(zones)) || qbRegionBox(zones);
}

// Recuadro en grados → [x, y, ancho, alto] en unidades del dibujo.
function qbInfo(box, f = qb.proj) {
  const [x0, y0] = qbXY(box[0], box[3], f), [x1, y1] = qbXY(box[2], box[1], f);
  return [x0, y0, x1 - x0, y1 - y0];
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

// En px dentro del mapa: escala y desplazamiento del dibujo (preserveAspectRatio «xMidYMid meet»).
function qbScreen() {
  const box = $("qb-map");
  const [vx, vy, vw, vh] = qb.view || qb.info;
  const W = box.clientWidth, H = box.clientHeight;
  const s = Math.min(W / vw, H / vh);
  return { box, s, ox: (W - vw * s) / 2 - vx * s, oy: (H - vh * s) / 2 - vy * s };
}

// ---------- Mapa liviano ----------

// Nombres sobre el mapa: los pueblos y, sin taparse, los de los distritos (D65): siempre los que tienen zonas; los demás,
// solo de cerca (near). at(lon, lat) → [px, py] dentro del mapa, o null si cae afuera; W y H, el tamaño del mapa. HTML.
function qbLabels(at, near, zoneDistricts, W, H) {
  const boxes = [];
  const free = (b) => b[0] >= 2 && b[1] >= 2 && b[2] <= W - 2 && b[3] <= H - 2
    && !boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const out = [];
  for (const t of QB.towns || []) {
    const p = at(t.lon, t.lat);
    if (!p) continue;
    const w = t.name.length * 7 + 10;
    const b = t.anchor === "end" ? [p[0] - w, p[1] - 8, p[0], p[1] + 8] : t.anchor === "above" ? [p[0] - w / 2, p[1] - 18, p[0] + w / 2, p[1]] : [p[0], p[1] - 8, p[0] + w, p[1] + 8];
    boxes.push(b);
    out.push(`<span class="qb-town a-${esc(t.anchor || "start")}" style="left:${p[0].toFixed(1)}px;top:${p[1].toFixed(1)}px"><i></i>${esc(t.name)}</span>`);
  }
  const has = (d) => zoneDistricts.has(`${plain(d.name)}|${plain(d.province)}`);
  const ds = (qb.geo || []).filter((d) => near || has(d)).sort((a, b) => Number(has(b)) - Number(has(a)));
  for (const d of ds) {
    const p = at(d.label[0], d.label[1]);
    if (!p) continue;
    const on = has(d);
    const w = d.name.length * (on ? 6.6 : 6) + 4;
    const b = [p[0] - w / 2, p[1] - 7, p[0] + w / 2, p[1] + 7];
    if (!free(b)) continue;
    boxes.push(b);
    out.push(`<span class="qb-dn${on ? " on" : ""}" style="left:${p[0].toFixed(1)}px;top:${p[1].toFixed(1)}px">${esc(d.name)}</span>`);
  }
  return out.join("");
}

// Ubicación del encuadre en la región (D65): un recuadro chico con los distritos y el rectángulo de lo que se ve. Solo
// si el mapa no muestra toda la región. HTML.
function qbInsetHtml(zones) {
  if (qb.region || !qbZoneBox(zones) || !qb.geo || !qb.geo.length) return "";
  const [x, y, w, h] = qbInfo(qbRegionBox(zones));
  const [vx, vy, vw, vh] = qb.view || qb.info;
  const n = (v) => v.toFixed(1);
  return `<svg class="qb-inset" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}" aria-hidden="true" focusable="false">`
    + `<path class="qb-inset-land" d="${qb.geo.map((d) => qbPath(d.rings)).join("")}"/>`
    + `<rect class="qb-inset-view" x="${n(vx)}" y="${n(vy)}" width="${n(vw)}" height="${n(vh)}"/></svg>`;
}

// La leyenda (D65): cada nivel con su nombre y la acción que recomienda SENAMHI, y cuántas zonas tiene; con el aviso
// vencido, qué es lo atenuado. HTML.
function qbKeyHtml(zones, old) {
  return [2, 3, 4].map((l) => {
    const n = zones.filter((z) => z.level === l).length;
    const { severity, action } = qbLevel(l);
    return `<li${n ? "" : ' class="zero"'}><svg viewBox="-7 -7 14 14" aria-hidden="true" focusable="false"><rect class="qo l${l}" x="-6.5" y="-6.5" width="13" height="13" rx="2"/>${ravineShape(l, 0, 0, `qd l${l}`)}</svg>`
      + `<span><strong>Nivel ${l}${severity ? ` · ${esc(capitalize(severity))}` : ""}</strong>${action ? `: ${esc(action)}` : ""}${n ? ` <span class="muted">(${zonesText(n)})</span>` : ""}</span></li>`;
  }).join("") + (old ? `<li><svg viewBox="-7 -7 14 14" aria-hidden="true" focusable="false"><rect class="qo l3 old" x="-6.5" y="-6.5" width="13" height="13" rx="2"/></svg><span>Atenuado: aviso vencido, ya no rige</span></li>` : "");
}

// Zonas del mapa, la leyenda y los rótulos.
function renderQbMap(st) {
  const { zones, old, rw } = qbZonesOf(st);
  qb.rw = rw;
  qb.old = old;
  if (rw) qbLoadShapes(rw.date);
  qb.zones = zones.slice().sort((a, b) => a.level - b.level);
  qb.info = qbInfo(qbBox(qb.zones));
  qbSize();
  const { s } = qbScreen();
  const k = s > 0 ? QB_FIGURE_PX / s : 1;
  const on = (z) => (qb.picked === `${z.district}|${z.province}` ? " on" : "");
  const dim = old ? " old" : "";
  const [pd, pp] = qb.picked.split("|");
  const dist = (qb.geo || []).map((d) => `<path class="qb-d${qb.picked && plain(d.name) === plain(pd) && plain(d.province) === plain(pp) ? " on" : ""}" d="${qbPath(d.rings)}"/>`).join("");
  // Debajo, los distritos; encima, las formas de las zonas (de menor a mayor nivel) y, arriba de todo, la figura de cada
  // zona, del mismo tamaño en pantalla a cualquier encuadre: la figura dice el nivel, no solo el color.
  $("qb-dots").innerHTML = `<g class="qb-dists">${dist}</g>`
    + `<g class="qo-layer">${qb.zones.map((z) => { const r = qbRings(z); return r.length ? `<path class="qo l${z.level}${dim}${on(z)}" d="${qbPath(r)}"/>` : ""; }).join("")}</g>`
    + qb.zones.map((z) => { const [x, y] = qbXY(z.lon, z.lat); return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})">${ravineShape(z.level, 0, 0, `qd l${z.level}${dim}${on(z)}`)}</g>`; }).join("");
  qbDrawLabels();
  $("qb-inset").innerHTML = qbInsetHtml(qb.zones);
  const ds = ravineDistricts(qb.zones);
  $("qb-map").setAttribute("aria-label", zones.length
    ? `Mapa de Piura con ${zonesText(zones.length)} del aviso de quebradas de SENAMHI${old ? ", ya vencido," : ""} en ${ds.length === 1 ? "1 distrito" : `${ds.length} distritos`}. La lista por distrito está al lado.`
    : st.kind === "failed" ? "Mapa de Piura sin zonas: no se pudo consultar el aviso de quebradas de SENAMHI." : "Mapa de Piura sin zonas con aviso de quebradas de SENAMHI.");
  // Un rótulo sobre el mapa sin zonas o con el aviso vencido (D60 y D65); con la fuente caída, no se dice «sin zonas».
  const empty = st.kind === "failed" ? "No pudimos consultar el aviso: el mapa no muestra zonas"
    : old ? `Aviso vencido: zonas del aviso del ${dateLabel(rw.date)}, que venció ${ravineAt(ravineSpan(rw)[1])}`
    : zones.length ? "" : "Sin zonas con aviso en este momento";
  $("qb-empty").textContent = empty;
  $("qb-empty").hidden = !empty;
  $("qb-empty").classList.toggle("old", old);
  $("h-qb-map").textContent = old ? "Zonas del aviso vencido" : "Zonas con aviso";
  $("qb-key").innerHTML = qbKeyHtml(zones, old);
  $("qb-key").classList.toggle("off", !zones.length);
  $("qb-region").hidden = !zones.length;
  $("qb-region").textContent = qb.region ? "Acercar a las zonas" : "Ver toda la región";
  $("qb-credit-t").textContent = rw ? `, consultado ${atTime(rw.fetched_at_utc || st.at)}` : st.kind === "none" ? `, consultado ${atTime(st.at)}` : "";
  if (qb.ml) qbMlData();
}

// Los rótulos del mapa liviano (o, con el mapa interactivo, sobre él).
function qbDrawLabels() {
  const zoneDistricts = new Set(qb.zones.map((z) => `${plain(z.district)}|${plain(z.province)}`));
  const W = $("qb-map").clientWidth, H = $("qb-map").clientHeight;
  const inside = (p) => (p[0] >= 0 && p[1] >= 0 && p[0] <= W && p[1] <= H ? p : null);
  let at, near;
  if (qb.ml) {
    at = (lon, lat) => inside(qb.ml.project(lon, lat));
    near = qb.ml.zoom() >= QB_NAMES_ZOOM;
  } else {
    const { s, ox, oy } = qbScreen();
    at = (lon, lat) => { const [x, y] = qbXY(lon, lat); return inside([ox + x * s, oy + y * s]); };
    near = !!qb.view && qb.view[2] / qb.proj.kx < QB_NAMES_SPAN;
  }
  $("qb-over").innerHTML = qbLabels(at, near, zoneDistricts, W, H);
}

// ---------- Fichas sobre el mapa (D60 y D65) ----------

// [lon, lat, px, py] de un punto de la pantalla (clientX, clientY); px y py, dentro del mapa.
function qbAt(clientX, clientY) {
  const r = $("qb-map").getBoundingClientRect();
  const px = clientX - r.left, py = clientY - r.top;
  const { s, ox, oy } = qbScreen();
  return [...qbLonLat((px - ox) / s, (py - oy) / s), px, py];
}

// La zona en un punto: la de figura más cercana (hasta QB_HIT px; a igual distancia, la de nivel mayor) o, si no hay,
// la de mayor nivel cuya forma lo contiene. null si ninguna.
function qbZoneAt(lon, lat, px, py) {
  if (!qb.zones.length) return null;
  const sc = qbScreen();
  const screen = (z) => {
    if (qb.ml) return qb.ml.project(z.lon, z.lat);
    const [x, y] = qbXY(z.lon, z.lat);
    return [sc.ox + x * sc.s, sc.oy + y * sc.s];
  };
  let best = null;
  for (const z of qb.zones) {
    const [x, y] = screen(z);
    const dist = Math.hypot(x - px, y - py);
    if (dist < QB_HIT && (!best || dist < best.dist - 4 || (dist - best.dist < 4 && z.level > best.z.level))) best = { dist, z };
  }
  if (best) return best.z;
  return qb.zones.filter((z) => qbInRings(qbRings(z), lon, lat)).sort((a, b) => b.level - a.level)[0] || null;
}

function qbDistrictAt(lon, lat) {
  return (qb.geo || []).find((d) => qbInRings(d.rings, lon, lat)) || null;
}

// «Ver mi zona», si el distrito tiene vista. HTML o "".
function qbPlaceLink(district, province) {
  const id = qbPlace(district, province);
  return id ? `<a class="qb-mz" href="mi-zona.html#lugar=${encodeURIComponent(id)}">Ver mi zona: ${esc(district)}</a>` : "";
}

// Ficha de una zona: el nivel con su nombre, el distrito, el texto de SENAMHI y la vigencia (o cuándo venció). HTML.
function qbZoneTipHtml(z, rw, old) {
  const t = qbTexts(rw, z.level);
  return `<p class="qb-tt-h">${qbChip(z.level, old)} <strong>${esc(z.district)}</strong> <span class="muted">(${esc(z.province)})</span></p>`
    + (t ? `<p>SENAMHI: «${esc(t.description)}»</p>` : "")
    + `<p class="qb-tt-when">${old ? `Este aviso venció ${esc(ravineAt(ravineSpan(rw)[1]))}: ya no rige.` : `Rige ${esc(ravineWhen(rw))}.`}</p>`;
}

// Ficha de un distrito, tocado fuera de una zona: cuántas zonas tiene en el aviso. HTML.
function qbDistrictTipHtml(d) {
  const ds = ravineDistricts(qb.zones).find((x) => plain(x.name) === plain(d.name) && plain(x.province) === plain(d.province));
  const what = !qb.rw ? "No hay un aviso de quebradas vigente."
    : ds ? `${capitalize(zonesText(ds.n))} del aviso${qb.old ? " vencido" : ""} en el distrito.`
    : `El aviso${qb.old ? " vencido" : ""} no marca zonas en este distrito.`;
  return `<p class="qb-tt-h"><strong>${esc(d.name)}</strong> <span class="muted">(${esc(d.province)})</span></p><p>${what}</p>`;
}

// Muestra la ficha junto al punto [px, py] del mapa; fija (con un toque o un clic), con «Ver mi zona» y «Cerrar». Sin
// ficha o sin punto, la oculta.
function qbShowTip(tip, at, pinned) {
  const tt = $("qb-tt");
  if (!tip || !at) { tt.hidden = true; tt.innerHTML = ""; return; }
  const place = tip.zone ? qbPlaceLink(tip.zone.district, tip.zone.province) : qbPlaceLink(tip.dist.name, tip.dist.province);
  const body = tip.zone ? qbZoneTipHtml(tip.zone, qb.rw, qb.old) : qbDistrictTipHtml(tip.dist);
  const html = body + (pinned ? `${place ? `<p>${place}</p>` : ""}<button type="button" class="btn qb-tt-x" data-close>Cerrar</button>` : "");
  if (tt.innerHTML !== html) tt.innerHTML = html;
  tt.hidden = false;
  tt.classList.toggle("pin", !!pinned);
  // A la derecha y abajo del punto; si no cabe, del otro lado. Nunca fuera del mapa.
  const box = $("qb-map");
  const [px, py] = at;
  const W = box.clientWidth, H = box.clientHeight, w = tt.offsetWidth, h = tt.offsetHeight;
  const left = px + 14 + w <= W - 8 ? px + 14 : Math.max(8, px - 14 - w);
  const top = py + 14 + h <= H - 8 ? py + 14 : Math.max(8, py - 14 - h);
  tt.style.left = `${Math.round(left)}px`;
  tt.style.top = `${Math.round(top)}px`;
}

// Dónde va la ficha fijada después de redibujar: junto a la figura de su zona o al punto tocado del distrito.
function qbTipAt(tip) {
  if (!tip) return null;
  const [lon, lat] = tip.zone ? [tip.zone.lon, tip.zone.lat] : tip.at;
  if (qb.ml) return qb.ml.project(lon, lat);
  const { s, ox, oy } = qbScreen();
  const [x, y] = qbXY(lon, lat);
  return [ox + x * s, oy + y * s];
}

// Un toque o un clic en el mapa: la zona (y su distrito queda elegido en la lista) o, si no hay, el distrito; fuera
// de los dos, cierra la ficha.
function qbClick(lon, lat, px, py) {
  const z = qbZoneAt(lon, lat, px, py);
  const d = z ? null : qbDistrictAt(lon, lat);
  qb.tip = z ? { zone: z } : d ? { dist: d, at: [lon, lat] } : null;
  qb.picked = z ? `${z.district}|${z.province}` : "";
  if (state.data) drawQb(state.data);
}

// ---------- Mapa interactivo (D65) ----------

function qbCss(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Colores del mapa interactivo, los mismos de la portada (mapColors de principal.js).
function qbColors() {
  const names = ["sea", "land", "lake", "lake-edge", "border", "trib", "river", "canal"];
  return {
    ...Object.fromEntries(names.map((n) => [n, qbCss(`--map-${n}`)])),
    l2: qbCss("--s-amarillo"), l3: qbCss("--s-naranja"), l4: qbCss("--s-rojo"),
    e2: qbCss("--th-yellow"), e3: qbCss("--th-orange"), e4: qbCss("--th-red"),
  };
}

// Las zonas como GeoJSON, con su nivel y si son de un aviso vencido.
function qbZonesGeo() {
  return {
    type: "FeatureCollection",
    features: qb.zones.map((z) => ({ z, r: qbRings(z) })).filter((x) => x.r.length).map(({ z, r }) => ({
      type: "Feature", properties: { level: z.level, old: qb.old }, geometry: { type: "MultiPolygon", coordinates: r.map((ring) => [[...ring, ring[0]]]) },
    })),
  };
}

function qbMlData() {
  qb.ml.setLines("qb-dist", qb.geo && qb.geo.length ? { type: "FeatureCollection", features: qb.geo.map((d) => d.feature) } : null, qbCss("--map-border"));
  qb.ml.setRavineOutlines(qbZonesGeo(), qbColors());
}

function qbLoadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.onload = resolve;
    el.onerror = () => reject(new Error("No se pudo cargar " + src));
    document.head.appendChild(el);
  });
}

function qbWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (_) {
    return false;
  }
}

// Al pedirlo: MapLibre con las teselas de OpenStreetMap, los distritos y las zonas, en el mismo encuadre. No se baja
// solo: en una conexión lenta queda el mapa liviano, que ya muestra todo (D65).
async function qbStartInteractive() {
  if (qb.ml || qb.mlLoading) return;
  const note = $("qb-ml-note");
  if (!qbWebGL()) { note.textContent = "Este navegador no puede mostrar el mapa interactivo: queda el mapa liviano."; return; }
  qb.mlLoading = true;
  $("qb-ml").disabled = true;
  note.textContent = "Cargando el mapa interactivo…";
  try {
    if (!window.ObsMapa) await qbLoadScript(QB_ML);
    const [w, s, e, n] = qbBox(qb.zones);
    const engine = await window.ObsMapa.create($("qb-ml-box"), {
      center: [(w + e) / 2, (s + n) / 2], zoom: 8, detail: true, colors: qbColors(), cooperative: matchMedia("(pointer: coarse)").matches,
    });
    qb.ml = engine;
    $("qb-map").classList.add("ml-on");
    engine.resize();
    engine.fitBounds([w, s, e, n], 16);
    qbMlData();
    engine.onMove(() => { qbDrawLabels(); if (qb.tip) qbShowTip(qb.tip, qbTipAt(qb.tip), true); });
    engine.onClick((lon, lat, x, y) => qbClick(lon, lat, x, y));
    note.textContent = "";
    $("qb-ml").hidden = true;
    qbDrawLabels();
  } catch (err) {
    console.error(err);
    note.textContent = "No se pudo cargar el mapa interactivo: queda el mapa liviano.";
    $("qb-ml").disabled = false;
  }
  qb.mlLoading = false;
}

// ---------- Lista y ficha ----------

function renderQbList() {
  const ds = ravineDistricts(qb.zones);
  $("qb-list-sec").hidden = !ds.length;
  $("qb-list-note").textContent = qb.old ? "Aviso vencido: estas zonas ya no rigen. Elija un distrito para ver qué decía."
    : "Elija un distrito para ver el texto de SENAMHI y la vigencia (también con el teclado).";
  $("qb-list").innerHTML = (qb.open ? ds : ds.slice(0, QB_FIRST)).map((d) => {
    const k = `${d.name}|${d.province}`;
    const by = qbByLevel(d);
    return `<li><button type="button" class="qb-row${qb.picked === k ? " on" : ""}" data-k="${esc(k)}" aria-pressed="${qb.picked === k}">`
      + `${qbChip(d.max, qb.old)}<span class="qb-row-t"><strong>${esc(d.name)}</strong> <span class="muted">(${esc(d.province)})</span>`
      + `<span class="qb-row-n">${zonesText(d.n)}${by ? `: ${by}` : ""}${d.near ? " · ciudad o Bajo Piura" : ""}</span></span></button></li>`;
  }).join("");
  $("qb-more").hidden = ds.length <= QB_FIRST;
  $("qb-more").textContent = qb.open ? "Ver menos" : `Ver los ${ds.length} distritos`;
  $("qb-more").setAttribute("aria-expanded", String(qb.open));
}

// Ficha del distrito elegido (con el mouse, el dedo o, desde la lista, el teclado): sus zonas, la vigencia, el texto
// de SENAMHI del nivel mayor y «Ver mi zona».
function renderQbTip() {
  const tip = $("qb-tip");
  const d = ravineDistricts(qb.zones).find((x) => `${x.name}|${x.province}` === qb.picked);
  tip.hidden = !d;
  if (!d) { tip.innerHTML = ""; return; }
  const t = qbTexts(qb.rw, d.max);
  const by = qbByLevel(d);
  const place = qbPlaceLink(d.name, d.province);
  tip.innerHTML = `<p class="qb-tip-h">${qbChip(d.max, qb.old)} <strong>${esc(d.name)}</strong> <span class="muted">(${esc(d.province)})</span></p>`
    + `<p>${zonesText(d.n)}${by ? `: ${by}` : ""}. ${qb.old ? `El aviso venció ${esc(ravineAt(ravineSpan(qb.rw)[1]))}: ya no rige.` : `Rige ${esc(ravineWhen(qb.rw))}.`}</p>`
    + (t ? `<p><strong>SENAMHI:</strong> «${esc(t.description)}»</p><p><strong>Recomendación:</strong> «${esc(t.recommendation)}»</p>` : "")
    + `${place ? `<p>${place}</p>` : ""}<button type="button" class="btn qb-tip-x" data-close>Cerrar</button>`;
}

function renderQbTexts(data) {
  const levels = [...new Set([...(QB.levels || []).map((t) => t.level), ...((data.ravine_warnings || {}).texts || []).map((t) => t.level)])].sort((a, b) => a - b);
  $("qb-texts").innerHTML = levels.map((l) => {
    const t = qbTexts(data.ravine_warnings, l);
    return `<div class="qb-text">${qbChip(l)}<p>«${esc(t.description)}»</p><p><strong>Recomendación:</strong> «${esc(t.recommendation)}»</p></div>`;
  }).join("") + `<p class="bp-small">Entre comillas, los textos del aviso de SENAMHI, tal como vienen en cada zona (el del nivel 3 dice «magnitud moderada», como el del 2). El nombre de cada nivel, según ${
    QB.severity_source && QB.severity_source.url ? `<a href="${safeUrl(QB.severity_source.url)}" rel="noopener">${esc(QB.severity_source.label)}</a>` : "INDECI"}.</p>`;
}

function drawQb(data) {
  const st = ravineState(data);
  const { zones } = qbZonesOf(st);
  if (!zones.some((z) => `${z.district}|${z.province}` === qb.picked)) qb.picked = "";
  renderQbHead(data, st);
  renderQbMap(st);
  renderQbList();
  renderQbTip();
  // La ficha fijada sigue en su zona si la zona sigue en el aviso (se compara por lugar y nivel: el dato es nuevo).
  if (qb.tip && qb.tip.zone) {
    const z = qb.zones.find((x) => qbKey(x) === qbKey(qb.tip.zone));
    qb.tip = z ? { zone: z } : null;
  }
  qbShowTip(qb.tip, qbTipAt(qb.tip), true);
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
  qb.info = qbInfo(qbRegionBox([]));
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
  $("qb-tt").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) { e.stopPropagation(); qb.picked = ""; qb.tip = null; redraw(); } });
  $("qb-region").addEventListener("click", () => {
    qb.region = !qb.region;
    qb.tip = null;
    redraw();
    if (qb.ml) qb.ml.fitBounds(qbBox(qb.zones), 16);
  });
  $("qb-ml").addEventListener("click", qbStartInteractive);
  // Con el mouse, la ficha de la zona sigue al puntero. Un toque o un clic la deja fija (con «Ver mi zona») y elige su
  // distrito en la lista; en un distrito sin zona ahí, su ficha; fuera, las cierra. Con el teclado, la lista por
  // distrito abre la misma ficha (las zonas no toman el foco una por una). Con el mapa interactivo, el clic lo da
  // MapLibre (no al arrastrar).
  const map = $("qb-map");
  map.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || qb.tip || qb.ml || e.target.closest(".qb-tt, .qb-ctl")) return;
    const [lon, lat, px, py] = qbAt(e.clientX, e.clientY);
    const z = qbZoneAt(lon, lat, px, py);
    map.classList.toggle("over-zone", !!z);
    qbShowTip(z ? { zone: z } : null, [px, py], false);
  });
  map.addEventListener("pointerleave", () => { if (!qb.tip) qbShowTip(null); });
  map.addEventListener("click", (e) => {
    if (qb.ml || e.target.closest(".qb-tt, .qb-ctl")) return;
    qbClick(...qbAt(e.clientX, e.clientY));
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
    if (qb.ml) qb.ml.resize();
  };
  if (window.ResizeObserver) new ResizeObserver(relayout).observe(map.parentElement);
  window.addEventListener("resize", relayout);
  // En la computadora, la columna más corta (el mapa o la lista con las notas) acompaña el desplazamiento.
  stickShorter(document.querySelector(".qb-mapcol"), document.querySelector(".qb-side"));
  qbLoadGeo();
}

setupQb();
startData({ render: renderQuebradas, failed: qbFailed });
