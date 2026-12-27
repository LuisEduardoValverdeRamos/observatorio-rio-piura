// Página Quebradas hasta el centro poblado (quebradas.html, D75; antes D59, D60 y D65), con quebradas-mockup-v2 como
// especificación visual. El aviso de activación de quebradas de SENAMHI y lo que cae dentro de sus zonas: centros
// poblados (con habitantes y viviendas), escuelas, establecimientos de salud y vías, de las capas de SENAMHI
// (data/quebradas.json, pipeline/transform/ravine_places.py). El estado y la vigencia salen de latest.json
// (ravineState, comun.js). Si data/quebradas.json no es del aviso vigente o no pasó la comprobación de fechas y totales,
// la página lo dice y habla solo de zonas. El observatorio no calcula ni estima ningún nivel: todos son de SENAMHI.
// Textos de cada nivel, lugares de Mi zona, capitales de distrito y distritos de la ciudad y el Bajo Piura vienen en
// #qb-cfg (build_site.py).

const QB = (() => {
  try { return JSON.parse($("qb-cfg").textContent) || {}; } catch (_) { return {}; }
})();
const QC_GEO_URL = "geo/distritos.json";
const QC_ZONE_KEY = "observatorio-piura:mi-zona";
// Lugares más poblados antes de «Ver los N centros poblados»; filas de la tabla del distrito antes de «Ver todos».
const QC_TOP = 8;
const QC_ROWS = 20;
// Ancho del dibujo del mapa de un distrito y del de la región, en unidades del SVG.
const QC_DW = 260;
const QC_RW = 560;
const qc = { geo: null, geoFailed: false, doc: null, docDone: false, sel: null, open: -1, all: false, region: null, info: null };

// ---------- Datos ----------

const qcSeverity = (level) => ((QB.levels || []).find((t) => t.level === level) || {}).severity || "";
// «Nivel 4, extrema» (severidad de quebradas.yml, como la escribe SENAMHI).
const qcLevelName = (level) => `Nivel ${level}${qcSeverity(level) ? `, ${qcSeverity(level)}` : ""}`;
// D82: «Fuera del aviso», como la etiqueta de Mi zona (antes, «Sin zonas»).
const qcPill = (level, text) => `<span class="qc-pill l${level >= 2 ? level : 0}">${esc(text || (level >= 2 ? qcLevelName(level) : "Fuera del aviso"))}</span>`;
const cpText = (n) => `${num(n)} ${n === 1 ? "centro poblado" : "centros poblados"}`;
// Habitantes: de mil para arriba, redondeados a centenas con «unas»; si no, tal cual. «unas 155 500 personas», «87 personas».
const peopleText = (n) => (n >= 1000 ? `unas ${num(Math.round(n / 100) * 100)} personas` : `${num(n)} ${n === 1 ? "persona" : "personas"}`);
const popOf = (list) => list.reduce((a, c) => a + (c.pop || 0), 0);
// Nombre de una escuela: la capa da a veces solo su número («14132»).
const schoolName = (name) => (/^\d+$/.test(name) ? `N.° ${name}` : name);

// Las zonas del aviso vigente en latest.json, con la forma de las de data/quebradas.json: ubigeo (por distrito y
// provincia), punto y, si es grande, su contorno. Sin área: el archivo de latest.json no la trae.
function qcZonesFromLatest(rw, districts) {
  const key = Object.fromEntries(districts.map((d) => [`${plain(d.name)}|${plain(d.province)}`, d.ubigeo]));
  return rw.zones.map((z) => ({ level: z.level, ubigeo: key[`${plain(z.district)}|${plain(z.province)}`] || null, km2: null, at: [z.lon, z.lat], ...(z.outline ? { rings: [z.outline] } : {}) }));
}

// Zonas por distrito: { ubigeo: { max, n, by: {2, 3, 4}, zones } }.
function qcByDistrict(zones) {
  const by = {};
  for (const z of zones) {
    if (!z.ubigeo) continue;
    const d = by[z.ubigeo] || (by[z.ubigeo] = { max: 0, n: 0, by: {}, zones: [] });
    d.max = Math.max(d.max, z.level);
    d.n += 1;
    d.by[z.level] = (d.by[z.level] || 0) + 1;
    d.zones.push(z);
  }
  return by;
}

// Lo que necesita cada parte de la página: estado del aviso (st, rw), el archivo de D75 si es del aviso vigente (file)
// y si pasó la comprobación (doc, con centros poblados), las zonas y los distritos. Con el aviso vencido sin consulta
// posterior (D76), lastBy: las zonas que marcaba por distrito, solo para decirlo (no se dibujan como vigentes).
function qcContext(data, geo, file) {
  const districts = districtList(geo);
  const st = ravineState(data);
  const rw = st.kind === "zones" ? st.rw : null;
  const own = file && rw && file.date === rw.date ? file : null;
  const zones = rw ? (own ? own.zones : qcZonesFromLatest(rw, districts)) : [];
  const lastBy = st.kind === "lapsed" ? qcByDistrict(qcZonesFromLatest(st.rw, districts)) : {};
  return { data, st, rw, file: own, doc: ravinePlacesDoc(file, data), districts, zones, byDistrict: qcByDistrict(zones), lastBy };
}

// Por qué no hay centros poblados con un aviso vigente, en una oración; "" si los hay o si no hay aviso.
function qcWarnText(ctx, file, done) {
  if (!ctx.rw || ctx.doc) return "";
  if (!file) return done ? "No se pudieron cargar los centros poblados del aviso: se muestran solo las zonas." : "";
  if (file.date !== ctx.rw.date) return "Los centros poblados del aviso de hoy todavía no están: se muestran solo las zonas.";
  if (!file.check || !file.check.ok) return "Las capas de centros poblados de SENAMHI no coinciden con su aviso de zonas (fecha o totales por nivel): por ahora se muestran solo las zonas.";
  return "La capa de centros poblados de SENAMHI no respondió: se muestran solo las zonas.";
}

// ---------- Textos ----------

// Sin aviso vigente: lo que dice la frase de arriba y la ficha del distrito. Texto plano. «No hay uno nuevo» solo con
// una consulta posterior al vencimiento; sin ella, ravineLapsedText (D76).
function qcNoWarningText(st) {
  if (st.kind === "failed") return `${ravineStateText(st)}.`;
  if (st.kind === "lapsed") return ravineLapsedText(st, st.rw.zones || [], "Piura");
  if (st.expired) return `El aviso de activación de quebradas de SENAMHI venció ${ravineAt(ravineSpan(st.expired)[1])} y en la consulta ${ofTime(st.at)} no había uno nuevo.`;
  return "SENAMHI no tiene un aviso de activación de quebradas vigente para Piura.";
}

// La frase de arriba (D75; D90, en dos oraciones): cuántos centros poblados y hasta cuándo, y cuántos en zonas de nivel 4.
// Sin archivo de D75, la de zonas (ravineShort). Texto plano.
function qcLeadText(ctx) {
  if (!ctx.rw) return qcNoWarningText(ctx.st);
  if (!ctx.doc) return ravineShort(ctx.data);
  const cps = ctx.doc.places;
  if (!cps.length) return `SENAMHI marca ${zonesText(ctx.zones.length)} de Piura donde pueden activarse quebradas ${ravineWhen(ctx.rw)} y no señala centros poblados.`;
  const top = cps.filter((c) => c.level === 4);
  // D90: dos oraciones (cuántos y hasta cuándo; cuántos en nivel 4). Los habitantes, en la leyenda del mapa.
  return `SENAMHI señala ${cpText(cps.length)} de Piura donde pueden activarse quebradas ${ravineWhen(ctx.rw)}.`
    + (top.length ? ` En zonas de nivel 4 hay ${num(top.length)}.` : " Ninguno está en una zona de nivel 4.");
}

// La línea chica de debajo: la vigencia y la hora de la consulta; con la fuente caída, que se muestra el aviso guardado;
// sin consulta, dónde ver el aviso oficial. HTML.
function qcWhenHtml(st, data) {
  const iso = (ms) => new Date(ms).toISOString();
  if (st.kind === "zones") {
    const [from, to] = ravineSpan(st.rw);
    const failed = st.failed ? `<strong>${esc(ravineHeldText(st, " de quebradas"))}: se muestra el último aviso que trajimos, que sigue vigente.</strong> ` : "";
    const held = data.ravine_warnings_unconfirmed && data.ravine_warnings_confirmed_utc
      ? ` La consulta ${esc(ofTime(checkedAt(data, "senamhi_wfs_quebradas")))} no trajo zonas; se muestran las de la consulta ${esc(ofTime(data.ravine_warnings_confirmed_utc))} hasta confirmarlo.` : "";
    // D90: la vigencia y la hora de la consulta en una línea.
    return `${failed}Aviso de corto plazo, del ${dayHour(iso(from))} al ${dayHour(iso(to))} · consultado ${atTime(st.rw.fetched_at_utc)}.${held}`;
  }
  if (st.kind === "failed" || st.kind === "lapsed") return `Mientras tanto, vea el <a href="https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada" rel="noopener">aviso oficial de SENAMHI</a>.`;
  return st.at ? `Consultado ${atTime(st.at)}.` : "";
}

// El titular de la ficha (D75): centros poblados y habitantes dentro del aviso y si la capital figura. Texto plano.
function qcHeadText(d, ds, cps, cap, ctx) {
  if (ctx.st.kind === "lapsed") return ravineLapsedText(ctx.st, (ctx.lastBy[d.ubigeo] || { zones: [] }).zones, d.name);
  if (!ctx.rw) return qcNoWarningText(ctx.st);
  if (!ds) return `El aviso de SENAMHI no marca zonas en ${d.name}.`;
  if (!cps) return `SENAMHI marca ${zonesText(ds.n)} en ${d.name}.`;
  if (!cps.length) return `SENAMHI marca ${zonesText(ds.n)} en ${d.name} y no señala centros poblados.`;
  const capIn = cap ? cps.find((c) => c.code === cap[1]) : null;
  const pop = popOf(cps);
  return `En ${d.name} el aviso señala ${cpText(cps.length)}, donde ${pop === 1 ? "vive" : "viven"} ${peopleText(pop)}, según SENAMHI.`
    + (cap ? ` La capital, ${cap[0]}, ${capIn ? `figura, con nivel ${capIn.level}` : "no figura"}.` : "");
}

// Debajo del titular: las zonas por nivel, su tamaño si las del nivel más alto son chicas, y la vigencia. Texto plano.
function qcZonesText(ds, rw) {
  const levels = [4, 3, 2].filter((l) => ds.by[l]);
  let t = levels.length === 1
    ? `SENAMHI marca ${zonesText(ds.n)} en el distrito, ${ds.n === 1 ? "de" : "todas de"} nivel ${levels[0]}.`
    : `SENAMHI marca ${zonesText(ds.n)} en el distrito: ${listJoin(levels.map((l) => `${ds.by[l]} de nivel ${l}`))}.`;
  const top = ds.zones.filter((z) => z.level === ds.max);
  if (top.every((z) => typeof z.km2 === "number" && z.km2 < 1)) {
    t += top.length === 1 ? ` La de nivel ${ds.max} mide menos de 1${NBSP}km².` : ` Las de nivel ${ds.max} miden menos de 1${NBSP}km² cada una.`;
  }
  return `${t} Rige ${ravineWhen(rw)}.`;
}

// ---------- Ficha del distrito ----------

// Mapa del distrito (D75): su límite, las zonas (áreas con el color de su nivel; las de menos de 1 km², con la figura de
// su nivel), los centros poblados que señala SENAMHI (cuadros), el elegido resaltado, la capital (círculo blanco) y una
// escala en km. Encuadra el distrito y todo lo que dibuja (un punto puede caer fuera del límite simplificado). SVG.
function qcDistrictMap(d, ds, cps, cap, selCode) {
  const zones = ds ? ds.zones : [];
  const capAt = cap ? [cap[4], cap[3]] : null;
  const pts = [...outerRings(d.geometry).flat(), ...zones.flatMap((z) => (z.rings ? z.rings.flat() : [z.at])), ...(cps || []).filter((c) => c.at).map((c) => c.at), ...(capAt ? [capAt] : [])];
  const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const pad = 14;
  const s = (QC_DW - 2 * pad) / Math.max((x1 - x0) * k, (y1 - y0) * 0.45, 1e-6);
  const W = Math.round((x1 - x0) * k * s + 2 * pad), H = Math.round((y1 - y0) * s + 2 * pad);
  const xy = ([lon, lat]) => [pad + (lon - x0) * k * s, pad + (y1 - lat) * s];
  const f = (v) => v.toFixed(1);
  const ring = (r) => `M${r.map((p) => xy(p).map(f).join(" ")).join("L")}Z`;
  const out = [`<defs>${level4Pattern("qc-h4d", 5)}</defs>`, `<path class="qc-dl" d="${outerRings(d.geometry).map(ring).join("")}"/>`];
  for (const z of [...zones].sort((a, b) => a.level - b.level)) {
    if (z.rings) out.push(`<path class="qc-za l${z.level}" d="${z.rings.map(ring).join("")}"/>`);
  }
  for (const z of [...zones].sort((a, b) => a.level - b.level)) {
    if (!z.rings) out.push(ravineShape(z.level, ...xy(z.at), `qc-zp l${z.level}`));
  }
  const taken = [];
  const free = (x, y, w) => {
    const box = [x - 2, y - 12, x + w + 2, y + 3];
    if (box[0] < 0 || box[2] > W || box[1] < 0 || taken.some((b) => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) return false;
    taken.push(box);
    return true;
  };
  const label = (text, x, y, cls) => {
    const w = text.length * 6.3;
    const right = x + 7 + w <= W - 2;
    const lx = right ? x + 7 : x - 7 - w;
    return free(lx, y + 3, w) ? `<text class="${cls}" x="${f(lx)}" y="${f(y + 3)}">${esc(text)}</text>` : "";
  };
  const shown = (cps || []).filter((c) => c.at);
  for (const c of shown) {
    const [x, y] = xy(c.at);
    out.push(c.code === selCode ? `<rect class="qc-cp on" x="${f(x - 4.5)}" y="${f(y - 4.5)}" width="9" height="9"/>` : `<rect class="qc-cp" x="${f(x - 2.5)}" y="${f(y - 2.5)}" width="5" height="5"/>`);
  }
  if (capAt) {
    const [x, y] = xy(capAt);
    out.push(`<circle class="qc-cap" cx="${f(x)}" cy="${f(y)}" r="5"/>`);
    out.push(label(`${cap[0]} (capital)`, x, y, "qc-capl"));
  }
  const sel = shown.find((c) => c.code === selCode);
  const named = [...(sel ? [sel] : []), ...shown.filter((c) => c !== sel && c.pop > 0).sort((a, b) => b.pop - a.pop).slice(0, 4)];
  for (const c of named) out.push(label(c.name, ...xy(c.at), c === sel ? "qc-cpl on" : "qc-cpl"));
  // Escala: el largo «redondo» más grande que no pasa de un tercio del ancho.
  const perKm = s / 110.57;
  const km = [50, 20, 10, 5, 2, 1, 0.5].find((v) => v * perKm <= W / 3) || 0.5;
  const len = km * perKm;
  out.push(`<g class="qc-scale" transform="translate(${f(W - pad - len)},${pad})"><path d="M0 -3V3M0 0H${f(len)}M${f(len)} -3V3"/><text x="${f(len / 2)}" y="-6">${num(km, km < 1 ? 1 : 0)}${NBSP}km</text></g>`);
  return `<svg viewBox="0 -4 ${W} ${H + 4}" role="img" aria-label="Mapa del distrito de ${esc(d.name)} con las zonas del aviso de quebradas y los centros poblados que señala SENAMHI">${out.join("")}</svg>`;
}

// La tabla de centros poblados del distrito: de mayor a menor nivel y población; 20 y «Ver todos». En dos tablas, una al
// lado de la otra en la computadora. El elegido, resaltado (y la tabla entera si no está entre los 20).
function qcPlacesHtml(cps, selCode) {
  const all = qc.all || cps.findIndex((c) => c.code === selCode) >= QC_ROWS;
  const rows = all ? cps : cps.slice(0, QC_ROWS);
  const half = Math.ceil(rows.length / 2);
  const parts = rows.length > 10 ? [rows.slice(0, half), rows.slice(half)] : [rows];
  const cell = (v) => (v === null || v === undefined ? "–" : num(v));
  const table = (list) => `<table class="qc-cpt"><thead><tr><th scope="col">Centro poblado</th><th scope="col">Nivel</th><th scope="col" class="num">Habitantes</th><th scope="col" class="num">Viviendas</th></tr></thead><tbody>`
    + list.map((c) => `<tr${c.code === selCode ? ' class="me"' : ""}><th scope="row">${esc(c.name)}</th><td>${qcPill(c.level, `Nivel ${c.level}`)}</td><td class="num">${cell(c.pop)}</td><td class="num">${cell(c.homes)}</td></tr>`).join("")
    + `</tbody></table>`;
  return `<h3>Centros poblados que señala SENAMHI</h3><div class="qc-two">${parts.map(table).join("")}</div>`
    + (cps.length > QC_ROWS ? `<button type="button" class="btn qc-all" aria-expanded="${all}">${all ? `Ver solo los ${QC_ROWS} primeros` : `Ver todos (${cps.length})`}</button>` : "");
}

// «También dentro de las zonas» (D75): escuelas, establecimientos de salud y km de vía por tipo. Las escuelas y los
// establecimientos se tocan para ver la lista con nombres. Una capa que no respondió dice «sin dato». "" sin archivo
// comprobado.
function qcAlsoHtml(u, file) {
  if (!file || !file.check || !file.check.ok) return "";
  const pick = (list) => (Array.isArray(list) ? list.filter((x) => x.ubigeo === u) : null);
  const schools = pick(file.schools), health = pick(file.health), roads = pick(file.roads);
  const box = (big, small) => `<div><b>${big}</b><span>${small}</span></div>`;
  const listBox = (list, id, word) => (list === null ? box("–", `${word}: sin dato`)
    : list.length ? `<div><button type="button" class="qc-also-btn" aria-expanded="false" aria-controls="${id}"><b>${num(list.length)}</b><span>${word}</span></button></div>` : box("0", word));
  const cells = [listBox(schools, "qc-l-iiee", "escuelas"), listBox(health, "qc-l-eess", "establecimientos de salud")];
  if (roads === null) cells.push(box("–", "vías: sin dato"));
  else {
    const types = [["nacional", "de vía nacional"], ["departamental", "de vía departamental"], ["vecinal", "de vías vecinales"]]
      .map(([t, w]) => [roads.filter((r) => r.type === t).reduce((a, r) => a + r.m, 0) / 1000, w]).filter(([km]) => km > 0);
    cells.push(...(types.length ? types.map(([km, w]) => box(`${num(km, km < 10 ? 1 : 0)}${NBSP}km`, w)) : [box(`0${NBSP}km`, "de vías")]));
  }
  const li = (html, level) => `<li>${html} ${qcPill(level, `Nivel ${level}`)}</li>`;
  const lists = (schools && schools.length ? `<ul class="qc-also-list" id="qc-l-iiee" hidden>${schools.map((x) => li(`<b>${esc(schoolName(x.name))}</b>${x.place ? ` · ${esc(x.place)}` : ""}${typeof x.students === "number" ? ` · ${num(x.students)} ${x.students === 1 ? "alumno" : "alumnos"}` : ""}`, x.level)).join("")}</ul>` : "")
    + (health && health.length ? `<ul class="qc-also-list" id="qc-l-eess" hidden>${health.map((x) => li(`<b>${esc(x.name)}</b>${x.category ? ` · ${esc(x.category)}` : ""}`, x.level)).join("")}</ul>` : "");
  return `<h3>También dentro de las zonas</h3><div class="qc-also">${cells.join("")}</div>${lists}`;
}

// D90: bajo el nivel, la recomendación de SENAMHI para el nivel más alto del distrito, en una línea (action de
// quebradas.yml: la de SENAMHI, abreviada con sus palabras). "" si el nivel no la trae.
function qcRecHtml(level) {
  const t = (QB.levels || []).find((x) => x.level === level);
  return t && t.action ? `<p class="qc-rec">SENAMHI recomienda en el nivel ${level}: ${esc(t.action)}.</p>` : "";
}

function qcCardHtml(d, ctx, selCode) {
  const ds = ctx.byDistrict[d.ubigeo] || null;
  const cps = ctx.doc ? ravinePlacesIn(ctx.doc, d.ubigeo) : null;
  const cap = (QB.capitals || {})[d.ubigeo] || null;
  const place = (QB.places || {})[d.ubigeo];
  const key = `<p class="qc-dkey"><span class="qc-sw l4"></span>Nivel 4 <span class="qc-sw l3"></span>Nivel 3 <span class="qc-sw l2"></span>Nivel 2<br>`
    + `Manchas de color: zonas del aviso; las de menos de 1${NBSP}km², con la figura de su nivel. Cuadros oscuros: centros poblados que señala SENAMHI. Círculo blanco: capital del distrito.</p>`;
  const link = place ? `<a class="qc-go" href="mi-zona.html#lugar=${esc(place)}">Ver todo sobre ${esc(d.name)} en Mi zona: lluvia, río y qué hacer</a>`
    : `<a class="qc-go" href="mi-zona.html">Mi zona: lluvia, río y qué hacer en su lugar</a>`;
  return `<div class="qc-detail"><div><div class="qc-dmap">${qcDistrictMap(d, ds, cps, cap, selCode)}</div>${key}</div><div>`
    + `<p class="qc-a">${esc(qcHeadText(d, ds, cps, cap, ctx))}</p>`
    + (ds ? `<p class="qc-b">${esc(qcZonesText(ds, ctx.rw))}</p>` : "")
    + (ds ? qcRecHtml(ds.max) : "")
    + (cps && cps.length ? qcPlacesHtml(cps, selCode) : "")
    + (ds ? qcAlsoHtml(d.ubigeo, ctx.file) : "")
    + `${link}</div></div>`;
}

// ---------- Región ----------

// Unidades del dibujo de la región por píxel de la pantalla, según el ancho de su recuadro (8 px de relleno a cada lado);
// sin recuadro o sin ancho (pruebas, página oculta), el de un teléfono de 360 px.
const QC_RVIEW = QC_RW + 12;
function qcMapK() {
  const box = typeof document !== "undefined" ? $("qc-map") : null;
  const px = box ? box.clientWidth - 16 : 0;
  return QC_RVIEW / (px > 0 ? px : 312);
}

// D90: las marcas de las zonas, en píxeles de la pantalla: el triángulo del nivel 4 (radio del círculo que lo contiene) y
// los círculos del 3 (grande) y del 2 (chico).
const QC_MARK = { 4: 6.2, 3: 4.4, 2: 2.9 };

// La marca de una zona en su punto (at: [lon, lat]): triángulo para el nivel 4, círculo grande para el 3 y chico para el
// 2, con borde blanco (style.css). SVG.
function qcMark(z, xy, upx) {
  const [x, y] = xy(z.at).map(Number);
  const r = QC_MARK[z.level] * upx;
  if (z.level === 4) {
    const pts = [[x, y - r], [x + r * 0.866, y + r * 0.5], [x - r * 0.866, y + r * 0.5]].map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
    return `<polygon class="qc-m l4" points="${pts}"/>`;
  }
  return `<circle class="qc-m l${z.level}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}"/>`;
}

// Mapa de los 65 distritos; el elegido, con borde oscuro y encima. D90 (a pedido de Luis, 26-dic-2026): los distritos con
// zonas, en un tono suave de su nivel más alto (sin cuadriculado), y encima una marca por zona del aviso en su punto
// (qcMark; las de nivel 4, al final). Las marcas no reciben clics: el clic elige el distrito. Sin <title>: el texto
// del distrito va en aria-label y en el recuadro al pasar el cursor (bindMapTip). Rótulos: el elegido y las capitales
// de provincia, encima de las marcas, a 11 px en la pantalla (13 el elegido) con cualquier ancho (D78, auditoría D6: en
// el teléfono se veían a 6 px): upx son las unidades del dibujo por píxel (--k en style.css). Si dos rótulos se tapan,
// queda el primero: el elegido, Piura y las demás capitales de provincia, de norte a sur. SVG.
// D104: en el celular (QC_NARROW), solo los tonos a escala de región y las marcas del distrito elegido (onlyU; sin
// distrito, ninguna), como el mapa de Lluvia. Sin onlyU, todas las marcas (la computadora).
const QC_NARROW = "(max-width: 820px)";
const qcNarrow = () => typeof matchMedia === "function" && matchMedia(QC_NARROW).matches;
function qcRegionMap(ctx, selU, upx = qcMapK(), onlyU) {
  const ds = ctx.districts;
  const pts = ds.flatMap((d) => outerRings(d.geometry).flat());
  const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const s = QC_RW / ((x1 - x0) * k);
  const xy = ([lon, lat]) => [((lon - x0) * k * s).toFixed(1), ((y1 - lat) * s).toFixed(1)];
  const order = [...ds.filter((d) => d.ubigeo !== selU), ...ds.filter((d) => d.ubigeo === selU)];
  const paths = order.map((d) => {
    const z = ctx.byDistrict[d.ubigeo];
    const path = outerRings(d.geometry).map((r) => `M${r.map((p) => xy(p).join(" ")).join("L")}Z`).join("");
    return `<path class="qc-r q${z ? z.max : 0}${d.ubigeo === selU ? " on" : ""}" data-ubigeo="${esc(d.ubigeo)}" aria-label="${esc(d.name)}: ${esc(qcWhat(ctx, d.ubigeo))}" d="${path}"></path>`;
  }).join("");
  const shown = (z) => onlyU === undefined || (onlyU !== null && z.ubigeo === onlyU);
  const marks = [2, 3, 4].map((l) => (ctx.zones || []).filter((z) => z.level === l && shown(z) && Array.isArray(z.at) && z.at.every(Number.isFinite)).map((z) => qcMark(z, xy, upx)).join("")).join("");
  const caps = QB.capitals || {};
  const rank = (d) => (d.ubigeo === selU ? 0 : caps[d.ubigeo][2]);
  const named = ds.filter((d) => d.ubigeo === selU || (caps[d.ubigeo] && caps[d.ubigeo][2] <= 2))
    .sort((a, b) => rank(a) - rank(b) || b.center[0] - a.center[0]);
  const taken = [];
  const labels = named.map((d) => {
    const [x, y] = xy([d.center[1], d.center[0]]).map(Number);
    const size = (d.ubigeo === selU ? 13 : 11) * upx;
    const half = (d.name.length * 0.6 * size) / 2 + 2 * upx;
    const box = [x - half, y - 0.8 * size, x + half, y + 0.3 * size];
    if (taken.some((b) => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) return "";
    taken.push(box);
    const z = ctx.byDistrict[d.ubigeo];
    return `<text class="qc-rl t${z ? z.max : 0}${d.ubigeo === selU ? " on" : ""}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${esc(d.name)}</text>`;
  }).join("");
  return `<svg viewBox="-6 -6 ${QC_RVIEW} ${Math.round((y1 - y0) * s) + 12}" style="--k:${upx.toFixed(3)}" role="img" aria-label="Mapa de los distritos de Piura con las zonas del aviso de quebradas">`
    + `${paths}<path class="map-hover" d="M0 0" pointer-events="none"></path><g class="qc-marks" pointer-events="none" aria-hidden="true">${marks}</g>${labels}</svg>`;
}

// Lo que se dice de un distrito en el mapa (aria-label y la línea de abajo): «26 zonas, la más alta de nivel 4», «SENAMHI
// no marca zonas» o «sin aviso vigente». Texto plano.
function qcWhat(ctx, u) {
  const z = ctx.byDistrict[u];
  // Revisión de D89: sin poder leer o consultar el aviso, no «sin aviso».
  if (!ctx.rw) return ctx.st && ctx.st.kind === "failed" ? "sin datos del aviso" : "sin aviso vigente";
  return z ? `${zonesText(z.n)}, ${z.n === 1 ? "de" : "la más alta de"} nivel ${z.max}` : "SENAMHI no marca zonas";
}

// D90: el recuadro al pasar el cursor (bindMapTip): nombre, provincia, zonas y nivel más alto y, si los hay, los centros
// poblados que señala SENAMHI. HTML, o "" sin mapa dibujado.
function qcTipHtml(el) {
  const ctx = qc.region && qc.region[0];
  const d = ctx ? ctx.districts.find((x) => x.ubigeo === el.dataset.ubigeo) : null;
  if (!d) return "";
  const cps = ctx.doc ? ravinePlacesIn(ctx.doc, d.ubigeo).length : 0;
  return `<b>${esc(d.name)}</b><span>provincia de ${esc(d.province)}</span><span class="w">${esc(capitalize(qcWhat(ctx, d.ubigeo)))}</span>`
    + (cps ? `<span>${esc(cpText(cps))} ${cps === 1 ? "señalado" : "señalados"}</span>` : "");
}

// D90: en el celular, la línea de debajo del mapa con el distrito tocado y «Ver su ficha» (sube a la ficha); en la
// computadora, sin el enlace (la ficha se ve arriba sin bajar tanto). HTML, o "" sin distrito.
function qcInfoHtml(ctx, d) {
  if (!d) return "";
  const cps = ctx.rw && ctx.doc ? ravinePlacesIn(ctx.doc, d.ubigeo).length : 0;
  return `${esc(d.name)}: ${esc(qcWhat(ctx, d.ubigeo))}${cps ? `; ${esc(cpText(cps))} ${cps === 1 ? "señalado" : "señalados"}` : ""}. <a class="qc-up" href="#qc-find">Ver su ficha</a>`;
}

// La marca de cada nivel para la leyenda (qcMark en 18 px). SVG.
function qcMarkKey(level) {
  const z = { level, at: [9, 9] };
  return `<svg class="qc-mk" viewBox="0 0 18 18" aria-hidden="true">${qcMark(z, (p) => p.map((v) => v.toFixed(1)), 1)}</svg>`;
}

// Leyenda de la región (D75): cada nivel con su marca (D90), en centros poblados y personas; sin archivo comprobado, en
// zonas. Debajo, qué es cada marca y el tono del distrito. D104: en el celular (style.css), primero una línea por nivel
// con su tono y una sola cifra, los distritos (como la leyenda de Lluvia), y lo de antes en un desplegable; en la
// computadora, como antes.
function qcLevelsHtml(ctx) {
  if (!ctx.rw) return "";
  const n0 = ctx.districts.filter((d) => !ctx.byDistrict[d.ubigeo]).length;
  const items = [4, 3, 2].map((l) => {
    const nz = ctx.zones.filter((z) => z.level === l).length;
    const cps = ctx.doc ? ctx.doc.places.filter((c) => c.level === l) : null;
    if (cps ? !cps.length && !nz : !nz) return "";
    return `<li>${qcMarkKey(l)}${qcPill(l)} ${zonesText(nz)}${cps ? ` · ${cpText(cps.length)} · ${peopleText(popOf(cps))}` : ""}</li>`;
  }).join("");
  const note = `<li><small>Cada marca es una zona del aviso de SENAMHI. El tono del distrito es el de su zona más alta${n0 ? `; en blanco, ${n0 === 1 ? "el distrito" : `los ${n0} distritos`} donde no marca zonas` : ""}.</small></li>`;
  const short = [4, 3, 2].map((l) => {
    const nd = ctx.districts.filter((d) => (ctx.byDistrict[d.ubigeo] || {}).max === l).length;
    return nd ? `<li class="qc-lv-n"><i class="qc-sw q${l}" aria-hidden="true"></i>${qcPill(l)} ${nd} ${nd === 1 ? "distrito" : "distritos"}</li>` : "";
  }).join("");
  return short
    + `<li class="qc-lv-n qc-lv-more"><details><summary>Zonas, centros poblados y personas</summary><ul class="qc-levels">${items}${note}</ul></details></li>`
    + items.replace(/<li>/g, '<li class="qc-lv-w">') + note.replace("<li>", '<li class="qc-lv-w">');
}

function qcRankRow(c, names) {
  return `<li><div><button type="button" class="qc-pick" data-ubigeo="${esc(c.ubigeo)}" data-code="${esc(c.code)}">${esc(c.name)}</button><small>distrito de ${esc(names[c.ubigeo] || c.ubigeo)}</small></div>`
    + `${qcPill(c.level, `Nivel ${c.level}`)}<b class="qc-v">${c.pop === null || c.pop === undefined ? "–" : `${num(c.pop)}${NBSP}hab.`}</b></li>`;
}

// «Los lugares más poblados dentro del aviso»: los 8 primeros y, plegados, todos (se arman al abrir).
function qcTopHtml(ctx) {
  // Revisión de D89: sin aviso que mostrar porque no se pudo leer o consultar, no se dice «sin aviso».
  if (!ctx.rw) return `<p class="qc-sub">${ctx.st.kind === "failed" ? "Sin datos del aviso por ahora." : "Sin aviso vigente."}</p>`;
  if (!ctx.doc) return `<p class="qc-sub">Sin centros poblados por ahora: vea las zonas de cada provincia, abajo.</p>`;
  const cps = [...ctx.doc.places].sort((a, b) => (b.pop || 0) - (a.pop || 0) || b.level - a.level);
  if (!cps.length) return `<p class="qc-sub">SENAMHI no señala centros poblados en este aviso.</p>`;
  const names = Object.fromEntries(ctx.districts.map((d) => [d.ubigeo, d.name]));
  return `<ul class="qc-rank">${cps.slice(0, QC_TOP).map((c) => qcRankRow(c, names)).join("")}</ul>`
    + (cps.length > QC_TOP ? `<details class="qc-more" id="qc-more"><summary>Ver los ${num(cps.length)} centros poblados</summary><ul class="qc-rank" id="qc-more-list"></ul></details>` : "");
}

// Provincias con zonas, de la que tiene más zonas a la que tiene menos: conteo de distritos por nivel más alto y la
// tabla de sus distritos con zonas. Abierta, la del distrito elegido.
function qcProvincesHtml(ctx, selU) {
  if (!ctx.rw) return "";
  const rows = PROVINCES.map((prov) => {
    const list = ctx.districts.filter((d) => d.province === prov && ctx.byDistrict[d.ubigeo])
      .sort((a, b) => ctx.byDistrict[b.ubigeo].max - ctx.byDistrict[a.ubigeo].max || ctx.byDistrict[b.ubigeo].n - ctx.byDistrict[a.ubigeo].n || a.name.localeCompare(b.name, "es"));
    return { prov, list, n: list.reduce((a, d) => a + ctx.byDistrict[d.ubigeo].n, 0) };
  }).filter((p) => p.list.length).sort((a, b) => b.n - a.n);
  if (!rows.length) return `<p class="qc-sub">SENAMHI no marca zonas en ninguna provincia.</p>`;
  return rows.map(({ prov, list, n }) => {
    const pills = [4, 3, 2].map((l) => [l, list.filter((d) => ctx.byDistrict[d.ubigeo].max === l).length]).filter(([, k]) => k)
      .map(([l, k]) => qcPill(l, `${qcLevelName(l)}: ${k} ${k === 1 ? "distrito" : "distritos"}`)).join("");
    const trs = list.map((d) => {
      const z = ctx.byDistrict[d.ubigeo];
      const cps = ctx.doc ? ravinePlacesIn(ctx.doc, d.ubigeo).length : null;
      const small = [z.by[4] && z.max === 4 && z.n > z.by[4] ? `${z.by[4]} de nivel 4` : "", cps === null ? "" : cpText(cps)].filter(Boolean).join(" · ");
      return `<tr${d.ubigeo === selU ? ' class="me"' : ""}><th scope="row"><button type="button" class="qc-pick" data-ubigeo="${esc(d.ubigeo)}">${esc(d.name)}</button></th>`
        + `<td>${qcPill(z.max)}</td><td><b>${zonesText(z.n)}</b>${small ? ` <small>${small}</small>` : ""}</td></tr>`;
    }).join("");
    return `<details class="qc-prov"${list.some((d) => d.ubigeo === selU) ? " open" : ""}><summary><b>${esc(prov)}</b><span class="qc-cnt">${list.length} ${list.length === 1 ? "distrito" : "distritos"} · ${zonesText(n)}</span><span class="qc-pills">${pills}</span></summary>`
      + `<table><thead><tr><th scope="col">Distrito</th><th scope="col">Nivel más alto</th><th scope="col">Zonas marcadas</th></tr></thead><tbody>${trs}</tbody></table></details>`;
  }).join("");
}

// La nota de la ciudad y el Bajo Piura (D59, con D75): qué señala SENAMHI allí y para qué es este aviso. HTML o "".
function qcCityHtml(ctx) {
  if (!ctx.rw) return "";
  const near = new Set(QB.near || []);
  const names = Object.fromEntries(ctx.districts.map((d) => [d.ubigeo, d.name]));
  let first;
  if (ctx.doc) {
    const cps = ctx.doc.places.filter((c) => near.has(c.ubigeo)).sort((a, b) => b.level - a.level || (b.pop || 0) - (a.pop || 0));
    first = cps.length ? `En la ciudad de Piura y el Bajo Piura SENAMHI señala ${cpText(cps.length)}: ${listJoin(cps.slice(0, 3).map((c) => `${c.name} (${names[c.ubigeo]})`))}${cps.length > 3 ? " y otros" : ""}.`
      : "En la ciudad de Piura y el Bajo Piura SENAMHI no señala ningún centro poblado.";
  } else {
    const zs = ctx.zones.filter((z) => near.has(z.ubigeo));
    first = zs.length ? `En la ciudad de Piura y el Bajo Piura SENAMHI marca ${zonesText(zs.length)}.` : "En la ciudad de Piura y el Bajo Piura SENAMHI no marca zonas.";
  }
  // D82: sin descartar las quebradas: en lluvias anteriores se activaron varias en la ciudad y el Bajo Piura (Mi zona).
  // D90: lo de antes, en impactos.html (se quitó «¿Qué pasó antes en la ciudad y el Bajo Piura?» del pie).
  return `<b>${esc(first)}</b> Este aviso es para huaicos. En lluvias anteriores también se activaron quebradas ahí (<a href="impactos.html">qué pasó en cada zona</a>). Ahí inundan sobre todo la lluvia, las cuencas ciegas (zonas bajas donde se empoza el agua) y los drenes: para eso está el <a href="avisos.html">aviso de lluvias</a>.`;
}

// ---------- Buscador ----------

// Lo que se puede buscar: los 65 distritos y los centros poblados del aviso.
function qcItems(ctx) {
  const names = Object.fromEntries(ctx.districts.map((d) => [d.ubigeo, d.name]));
  return [
    ...ctx.districts.map((d) => ({ kind: "d", ubigeo: d.ubigeo, code: null, name: d.name, note: `distrito, provincia de ${d.province}`, key: plain(d.name) })),
    ...(ctx.doc ? ctx.doc.places : []).map((c) => ({ kind: "c", ubigeo: c.ubigeo, code: c.code, name: c.name, note: `centro poblado de ${names[c.ubigeo] || c.ubigeo} · nivel ${c.level}`, key: plain(c.name) })),
  ];
}

// Lo que coincide con lo escrito, sin tildes: primero lo que empieza así (los distritos antes); como mucho 8.
function qcMatches(query, items) {
  const q = plain(query);
  if (!q) return [];
  const starts = items.filter((i) => i.key.startsWith(q));
  const inside = items.filter((i) => !i.key.startsWith(q) && i.key.includes(q));
  const byKind = (list) => [...list.filter((i) => i.kind === "d"), ...list.filter((i) => i.kind === "c")];
  return [...byKind(starts), ...byKind(inside)].slice(0, 8);
}

// D76 (auditoría C10): con centros poblados en la lista, la última opción es ««pedregal» no figura en el aviso»: un
// homónimo de otro distrito no es el lugar de quien busca. Al elegirla, qcNotListed lo explica.
function qcOptions(query, items) {
  const found = qcMatches(query, items);
  return found.some((o) => o.kind === "c")
    ? [...found, { kind: "n", ubigeo: "", code: null, name: `«${query.trim()}» no figura en el aviso`, note: "su centro poblado no está en esta lista" }]
    : found;
}

const QC_NOT_LISTED = "Si su centro poblado no está en la lista, SENAMHI no lo señala en este aviso (los de la lista con el mismo nombre son de otros distritos). Escriba su distrito para ver qué zonas marca allí.";

function setupQcFind() {
  const input = $("qc-q"), list = $("qc-opts");
  const items = () => (qc.geo && state.data ? qcItems(qcContext(state.data, qc.geo, qc.doc)) : []);
  const notListed = () => { input.value = ""; $("qc-where").textContent = QC_NOT_LISTED; input.focus(); };
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); qc.open = -1; };
  const show = () => {
    const found = qcOptions(input.value, items());
    list.innerHTML = found.map((o, i) => `<li role="option" id="qc-o-${i}" data-ubigeo="${esc(o.ubigeo)}"${o.code ? ` data-code="${esc(o.code)}"` : ""}${o.kind === "n" ? ' data-none="1" class="qc-none"' : ""} aria-selected="${i === qc.open}">${esc(o.name)} <small>${esc(o.note)}</small></li>`).join("")
      || `<li class="qc-empty" role="presentation">No hay un distrito ni un centro poblado del aviso con ese nombre. Si su centro poblado no figura, SENAMHI no lo señala en este aviso: escriba su distrito.</li>`;
    list.hidden = !input.value.trim();
    input.setAttribute("aria-expanded", String(!list.hidden));
    if (found[qc.open]) input.setAttribute("aria-activedescendant", `qc-o-${qc.open}`);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => { qc.open = -1; show(); });
  input.addEventListener("keydown", (ev) => {
    const found = qcOptions(input.value, items());
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!found.length) return;
      qc.open = (qc.open + (ev.key === "ArrowDown" ? 1 : -1) + found.length) % found.length;
      show();
    } else if (ev.key === "Enter") {
      const pick = found[Math.max(0, qc.open)];
      if (pick) { ev.preventDefault(); close(); if (pick.kind === "n") notListed(); else qcSelect(pick.ubigeo, pick.code, true); }
    } else if (ev.key === "Escape") {
      close();
    }
  });
  list.addEventListener("mousedown", (ev) => {
    const li = ev.target.closest("li[data-ubigeo]");
    if (!li) return;
    ev.preventDefault();
    close();
    if (li.dataset.none) notListed();
    else qcSelect(li.dataset.ubigeo, li.dataset.code || null, true);
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
}

// ---------- Página ----------

// #distrito=UBIGEO, #ccpp=UBIGEO+CÓDIGO (los 10 dígitos de INEI) o, sin enlace, el distrito que guardó Mi zona.
function qcStart() {
  let m = /^#distrito=(\d{6})$/.exec(location.hash);
  if (m) return { ubigeo: m[1], code: null };
  m = /^#ccpp=(\d{6})(\d{4})$/.exec(location.hash);
  if (m) return { ubigeo: m[1], code: m[2] };
  try {
    const u = (JSON.parse(localStorage.getItem(QC_ZONE_KEY) || "null") || {}).distrito;
    return u ? { ubigeo: u, code: null } : null;
  } catch (_) { return null; }
}

function qcSelect(ubigeo, code, user) {
  qc.sel = { ubigeo, code: code || null };
  qc.all = false;
  if (user) history.replaceState(null, "", code ? `#ccpp=${ubigeo}${code}` : `#distrito=${ubigeo}`);
  drawQc();
}

function drawQc() {
  const data = state.data;
  if (!data) return;
  if (!qc.geo) {
    $("qc-lead").textContent = qc.geoFailed ? "No se pudo cargar la lista de distritos. Revise su conexión y vuelva a intentar." : "Cargando el aviso de quebradas…";
    return;
  }
  const ctx = qcContext(data, qc.geo, qc.doc);
  // Lo que la persona abrió sigue abierto tras redibujar (cada 10 minutos, startData): provincias y la lista completa.
  const openProv = new Set([...document.querySelectorAll(".qc-prov[open] > summary > b")].map((b) => b.textContent));
  const moreOpen = !!($("qc-more") && $("qc-more").open);
  // D89: sin aviso que mostrar porque no se pudo leer (o consultar), la etiqueta SIN DATO (SIN CONSULTA) delante.
  $("qc-lead").innerHTML = (ctx.st.kind === "failed" ? `${chip(ravineFailedStatus(ctx.st))} ` : "") + esc(qcLeadText(ctx));
  const when = qcWhenHtml(ctx.st, data);
  $("qc-when").innerHTML = when;
  $("qc-when").hidden = !when;
  const warn = qcWarnText(ctx, qc.doc, qc.docDone);
  $("qc-warn").innerHTML = warn ? `${esc(warn)}${/coinciden/.test(warn) ? ' <a href="estado.html">Fuentes y actualización</a>' : ""}` : "";
  $("qc-warn").hidden = !warn;
  const d = qc.sel ? ctx.districts.find((x) => x.ubigeo === qc.sel.ubigeo) || null : null;
  const cp = d && qc.sel.code && ctx.doc ? ctx.doc.places.find((c) => c.ubigeo === d.ubigeo && c.code === qc.sel.code) || null : null;
  if (d && !$("qc-q").matches(":focus")) $("qc-q").value = cp ? cp.name : d.name;
  $("qc-where").textContent = cp ? `Centro poblado del distrito de ${d.name}, provincia de ${d.province}`
    : d ? `Distrito, provincia de ${d.province}` : "Escriba su distrito o centro poblado para ver qué señala SENAMHI allí.";
  $("qc-card").innerHTML = d ? qcCardHtml(d, ctx, cp ? cp.code : null) : "";
  $("qc-card").hidden = !d;
  const city = qcCityHtml(ctx);
  $("qc-city").innerHTML = city;
  $("qc-city").hidden = !city;
  qc.region = [ctx, d ? d.ubigeo : null];
  $("qc-map").innerHTML = qcRegionMap(ctx, d ? d.ubigeo : null, qcMapK(), qcNarrow() ? (d ? d.ubigeo : null) : undefined);
  // Revisión de D90: solo si cambia (es aria-live: cada redibujo la volvería a leer).
  const info = qcInfoHtml(ctx, d);
  if (qc.info !== info) { qc.info = info; $("qc-info").innerHTML = info; }
  $("qc-levels").innerHTML = qcLevelsHtml(ctx);
  $("qc-top").innerHTML = qcTopHtml(ctx);
  $("qc-provs").innerHTML = qcProvincesHtml(ctx, d ? d.ubigeo : null);
  document.querySelectorAll(".qc-prov").forEach((el) => { if (openProv.has(el.querySelector("summary > b").textContent)) el.open = true; });
  if (moreOpen && $("qc-more")) $("qc-more").open = true;
  const f = ctx.file;
  $("qc-src").innerHTML = `Zonas, centros poblados, escuelas, establecimientos de salud y vías: capas del aviso de activación de quebradas de SENAMHI${f ? ` del ${dateLabel(f.date)}, consulta ${atTime(f.fetched_at_utc)}` : ""}. `
    + "El cruce con centros poblados es de SENAMHI; el observatorio lo ordena por distrito (<a href=\"acerca.html#quebradas\">cómo</a>). "
    + "Habitantes y viviendas: los que trae la capa de SENAMHI. Capitales de distrito: centros poblados de INEI. Límites distritales referenciales de INEI (2023).";
  $("qc-body").hidden = false;
}

if (typeof document !== "undefined" && $("qc-body")) {
  qc.sel = qcStart();
  fetch(QC_GEO_URL).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then((g) => { qc.geo = g; drawQc(); })
    .catch(() => { qc.geoFailed = true; drawQc(); });
  (window.obsRavines || fetch(RAVINE_PLACES_URL, { cache: "no-cache" }))
    .then((r) => (r && r.ok ? r.json() : null)).catch(() => null)
    .then((doc) => { qc.doc = doc; qc.docDone = true; drawQc(); });
  setupQcFind();
  bindMapTip($("qc-map"), qcTipHtml);
  document.addEventListener("click", (ev) => {
    // D90: «Ver su ficha» (celular) sube a la ficha; tocar el mapa elige el distrito sin bajar (la línea de abajo lo dice),
    // como en lluvia.html; un nombre de las listas elige y sube.
    const up = ev.target.closest("a.qc-up");
    if (up) {
      ev.preventDefault();
      $("qc-find").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const pick = ev.target.closest("#qc-map path[data-ubigeo], .qc-pick");
    if (pick) {
      const onMap = pick.matches("path");
      const before = $("qc-map").getBoundingClientRect().top;
      qcSelect(pick.dataset.ubigeo, pick.dataset.code || null, true);
      // Revisión de D90: en el celular, la ficha que aparece no saca el mapa de la pantalla (si el navegador no ancla el
      // desplazamiento, se compensa; desde D104 la ficha va debajo del mapa y casi nunca hace falta); en la computadora la
      // ficha queda lejos del mapa: se sube a ella.
      if (onMap && !matchMedia("(min-width: 900px)").matches) {
        const moved = $("qc-map").getBoundingClientRect().top - before;
        if (Math.abs(moved) > 2) scrollBy(0, moved);
        return;
      }
      $("qc-find").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (ev.target.closest(".qc-all")) { qc.all = !qc.all; drawQc(); return; }
    const btn = ev.target.closest(".qc-also-btn");
    if (btn) {
      const target = $(btn.getAttribute("aria-controls"));
      const open = btn.getAttribute("aria-expanded") !== "true";
      document.querySelectorAll(".qc-also-btn").forEach((b) => b.setAttribute("aria-expanded", "false"));
      document.querySelectorAll(".qc-also-list").forEach((l) => { l.hidden = true; });
      btn.setAttribute("aria-expanded", String(open));
      if (target) target.hidden = !open;
    }
  });
  // La lista completa de centros poblados, solo al abrirla.
  document.addEventListener("toggle", (ev) => {
    if (ev.target.id !== "qc-more" || !ev.target.open || !qc.geo || !state.data) return;
    const ctx = qcContext(state.data, qc.geo, qc.doc);
    if (!ctx.doc) return;
    const names = Object.fromEntries(ctx.districts.map((d) => [d.ubigeo, d.name]));
    $("qc-more-list").innerHTML = [...ctx.doc.places].sort((a, b) => (b.pop || 0) - (a.pop || 0) || b.level - a.level).slice(QC_TOP).map((c) => qcRankRow(c, names)).join("");
  }, true);
  addEventListener("hashchange", () => { const s = qcStart(); if (s) { qc.sel = s; drawQc(); } });
  // Con otro ancho, el mapa de la región se vuelve a dibujar: sus rótulos van a 11 px de la pantalla (D78).
  let regionW = 0;
  addEventListener("resize", () => {
    const w = $("qc-map").clientWidth;
    if (!qc.region || Math.abs(w - regionW) < 8) return;
    regionW = w;
    $("qc-map").innerHTML = qcRegionMap(...qc.region, qcMapK(), qcNarrow() ? qc.region[1] : undefined);
  });
  startData({
    render: (data, fromCache) => { renderHeader(data, fromCache); drawQc(); },
    failed: () => { $("qc-lead").textContent = "No se pudieron cargar los datos. Revise su conexión y vuelva a intentar."; },
    tick: drawQc,
  });
}
