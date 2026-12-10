"use strict";

// Página de Lluvia (lluvia.html): el resumen en dos frases, el aviso de lluvias de SENAMHI, el mapa de lluvia con su
// ficha y su lista, una línea por zona y la fuente. Las reglas del dato y el formato están en comun.js, que se carga
// antes. Todo viene de data/latest.json y de dos JSON que build_site.py mete en la página: las zonas
// (rain_zones.yml) y la ubicación de las estaciones (rain_geo.json). Las funciones del resumen y de las zonas
// estaban en app.js (D54); la página ya no carga app.js.

// ---------- Resumen y zonas ----------

// Lluvia de la última hora en la parte alta de los ríos, para la oración del resumen, con la intensidad de cada
// estación (escala de AEMET; SENAMHI no publica una por hora).
function rainNowFacts(data) {
  const rows = data.rain_now || [];
  const fresh = rows.filter((r) => r.last_hour_mm !== null && r.time_local && !isStale(r.time_local, data));
  const top = fresh.length ? fresh.reduce((a, r) => (r.last_hour_mm > a.last_hour_mm ? r : a)) : null;
  return { rows, fresh, top, wet: fresh.filter((r) => r.last_hour_mm > 0) };
}

// «Lluvia débil en la sierra: 1,3 mm en Hualcuy (cuenca del Chira), a las 13:00. Llovió en 2 de las 8
// estaciones.» HTML.
function rainNowSentence(data) {
  const { rows, fresh, top, wet } = rainNowFacts(data);
  const mm = (v) => `${num(v, 1)}${NBSP}mm`;
  if (!rows.length) return "Sin datos de lluvia por hora de las estaciones de la sierra.";
  if (!top) {
    const last = rows.filter((r) => r.last_hour_mm !== null && r.time_local).map((r) => r.time_local).sort().pop();
    return `Sin dato reciente de las estaciones de la sierra${last ? `: el último es del ${dayHour(last)}` : ""}.`;
  }
  const hours = listJoin([...new Set(fresh.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
  const of = fresh.length === rows.length ? `las ${COUNT_WORD[rows.length] || rows.length} estaciones` : `${fresh.length} de las ${rows.length} estaciones`;
  if (top.last_hour_mm === 0) return `No llovió en ${of} de la sierra (datos de ${hours}).`;
  const among = fresh.length === rows.length ? of : `las ${fresh.length} con dato reciente`;
  return `Lluvia ${rainIntensity(top.last_hour_mm)} en la sierra: la mayor, ${mm(top.last_hour_mm)} en ${esc(top.name)}, cuenca del ${esc(top.basin)}, a las ${hour(top.time_local)}. Llovió en ${wet.length} de ${among}.`;
}

// Zonas de lluvia: vienen de pipeline/config/rain_zones.yml, insertado en la página al armar el sitio.
function rainZones() {
  try {
    const cfg = JSON.parse($("rain-zones").textContent);
    return { zones: cfg.zones || [], other: cfg.other || {}, names: cfg.names || {} };
  } catch (_) {
    return { zones: [], other: {}, names: {} };
  }
}

// «MALACASI» → «Malacasí», con el mapa de nombres de rain_zones.yml; si no está, en tipo título.
function nameFixer(names) {
  const fixed = new Map(Object.entries(names).map(([k, v]) => [plain(k), v]));
  return (text) => fixed.get(plain(text)) || titleCase(text);
}

// Primero las estaciones que van a «otras» sin importar su distrito; después por código de estación
// (completo o hasta antes de un «_») y, si no, por distrito. null = «Otras estaciones».
function zoneOf(st, cfg) {
  const code = String(st.code);
  const listed = (z) => (z.stations || []).some((c) => code === String(c) || code.startsWith(`${c}_`));
  if (listed(cfg.other)) return null;
  return cfg.zones.find(listed)
    || cfg.zones.find((z) => (z.districts || []).some((d) => plain(d) === plain(st.district)))
    || null;
}

// SENAMHI publica estaciones sin nombre como «NN» (códigos SPM00001 y SPM00002): no se muestran como «Nn».
const unnamed = (text) => /^(NN|N\.N\.?|S\/N|)$/.test(plain(text));

// Nombre, distrito y, si hace falta, cómo distinguir una estación de la lluvia diaria. Dos estaciones con el
// mismo nombre (Chulucanas 105070 y 472F6540) se distinguen por su código; la que está en la lluvia de cada
// hora (rain_now: estaciones automáticas del catálogo de SENAMHI) se rotula además «automática».
// Devuelve { name, district, id }.
function rainLabel(s, nice, repeated, automatic) {
  const name = unnamed(s.name) ? "Sin nombre" : nice(s.name);
  const district = unnamed(s.district) ? "" : nice(s.district);
  const id = unnamed(s.name) ? `SENAMHI no publica su nombre · código ${s.code}`
    : repeated.has(name) ? `${automatic.has(String(s.code)) ? "automática · " : ""}código ${s.code}` : "";
  return { name, district, id };
}

// «SENAMHI publicó la lluvia del 9 dic de 13 estaciones. Consulta del observatorio: 10 dic, 07:34.» Con un
// latest.json anterior a la hora de consulta (fetched_at_utc), solo el número. HTML.
function rainDaySource(day, unique) {
  const n = day.reporting || day.stations.length;
  const twice = n - unique.length;
  let text = `SENAMHI publicó la lluvia del ${dateLabel(day.date)} de ${n === 1 ? "1 estación" : `${n} estaciones`}${twice > 0 ? ` (${twice === 1 ? "una viene" : `${twice} vienen`} dos veces con las mismas coordenadas; aquí va una vez)` : ""}.`;
  if (day.fetched_at_utc) text += ` Consulta del observatorio: ${dayHour(day.fetched_at_utc)}. Hasta las 12:00 el observatorio la vuelve a consultar en cada actualización y se queda con la lista con más estaciones.`;
  return `<p class="small muted">${text}</p>`;
}

// Lluvia diaria sin estaciones repetidas: SENAMHI publica algunas dos veces con las mismas coordenadas
// (MORROPON y MORROPON-2): queda una sola, la de mayor lluvia (la lista viene ordenada de mayor a menor).
// null si no hay datos.
function rainDayList(data) {
  const day = data.rain_day;
  if (!day || !(day.stations || []).length) return null;
  const seen = new Set();
  const unique = day.stations.filter((s) => {
    const key = String(s.code).split("_").slice(0, 2).join("_");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { day, unique };
}

// «un día extremadamente lluvioso para esa estación, según SENAMHI (solo 1 de cada 100 días con lluvia allí
// llega a tanto)» o «sin calificación de SENAMHI».
function rainClassWords(c) {
  return c.level ? `un ${c.label.toLowerCase()} para esa estación, según SENAMHI (${rainClassMeaning(c)})` : "sin calificación de SENAMHI";
}

// Resumen de arriba: el día completo y la última hora, cada uno con su periodo, como lo dicen los servicios
// de lluvia (EA, BoM, AEMET). HTML.
function rainSummaryHtml(data, list) {
  const parts = [];
  if (!list) parts.push(["Lluvia del último día", "Sin datos de lluvia diaria de SENAMHI en la última consulta."]);
  else {
    const { day, unique } = list;
    const when = dateLabel(day.date);
    const cfg = rainZones();
    const nice = nameFixer(cfg.names);
    const place = (s) => `${esc(nice(s.name))}${s.district && plain(s.district) !== plain(s.name) ? ` (${esc(nice(s.district))})` : ""}`;
    let text;
    if (!(unique[0].value_mm > 0)) text = `No llovió en ninguna de las ${unique.length} estaciones de SENAMHI en Piura.`;
    else {
      const top = unique[0];
      text = `La mayor lluvia fue de ${num(top.value_mm, 1)}${NBSP}mm en ${place(top)}: ${rainClassWords(rainClass(top))}.`;
      const rated = unique.filter((s) => (rainClass(s) || {}).level > 0).length;
      if (rated > 1) text += ` ${rated} de ${unique.length} estaciones tuvieron un día lluvioso o más.`;
      // La ciudad y el Bajo Piura van siempre: la lluvia sobre ellos inunda aunque el río esté normal.
      const city = cfg.zones.find((z) => z.id === "ciudad-bajo-piura");
      if (city) {
        const here = unique.filter((s) => zoneOf(s, cfg) === city);
        const wet = here.filter((s) => s.value_mm > 0);
        if (!here.length) text += ` De la ciudad y el Bajo Piura, SENAMHI no publicó dato.`;
        else if (!wet.length) text += ` En la ciudad y el Bajo Piura no llovió.`;
        else if (wet[0] !== top) text += ` En la ciudad y el Bajo Piura, la mayor fue de ${num(wet[0].value_mm, 1)}${NBSP}mm en ${place(wet[0])} (${rainClass(wet[0]).level ? rainClass(wet[0]).label.toLowerCase() : "sin calificación"}).`;
      }
    }
    parts.push([`Día completo, ${when}`, text]);
  }
  parts.push(["Última hora", rainNowSentence(data)]);
  return `<div class="rain-summary">${parts.map(([head, text]) => `<p><strong>${head}.</strong> ${text}</p>`).join("")}</div>`;
}

// ---------- Mapa de lluvia ----------
//
// Como el «rainfall update» del BoM: un punto por estación, todos del mismo tamaño, del color de la calificación de
// SENAMHI (ayer) o de la intensidad de AEMET (última hora), con los milímetros al lado; dos botones de periodo; el
// mapa, la ficha y la lista muestran lo mismo y se seleccionan juntos. No se rellena ni se interpola entre estaciones
// (SMHI y KNMI lo desaconsejan aun con cientos de estaciones): entre dos puntos no se sabe cuánto llovió. Cada
// periodo lleva su leyenda; la escala del día y la de la hora no se mezclan.

const RM_SMOOTH = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
const RM_MODE_KEY = "observatorio-piura:lluvia-periodo";
// Filas de la lista antes de «Ver las N estaciones».
const RM_ROWS = 10;
// Intensidad de una hora (AEMET) → paso de la misma escala azul de la calificación del día.
const RM_INTENSITY_CLS = { "débil": "rc0", moderada: "rc1", fuerte: "rc2", "muy fuerte": "rc3", torrencial: "rc3" };
// Las estaciones automáticas de la lluvia por hora (rain_stations en stations.yml) están en la parte alta de cada río:
// si SENAMHI no publicó su distrito en la lista del día, van a la zona alta de su cuenca.
const RM_BASIN_ZONE = { PIURA: "piura-alto", CHIRA: "chira-alto" };
// En px: diámetro del punto y distancia entre puntos que caen en el mismo lugar.
const RM_DOT = 14;
const RM_GAP = 16;
// El rótulo de pueblo que va antes que los milímetros.
const RM_FIRST_TOWN = "Piura";
const limaDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

Object.assign(state, { rainMode: null, rainSel: null, rainAll: false, rainView: null });

// Ubicación de las estaciones, {código: [latitud, longitud, altitud]}: rain_geo.json, insertado al armar el sitio.
function rainGeo() {
  try {
    return JSON.parse($("rain-geo").textContent) || {};
  } catch (_) {
    return {};
  }
}

// Lugar de una estación de lluvia: por su código en rain_geo.json. Las de código «P-5.1947_-79.9711_MORROPON» traen
// la ubicación en el código; su altitud es la de la estación del catálogo en ese mismo lugar (a menos de 200 m), si
// hay una. null si no se sabe dónde está (las «NN» de SENAMHI, SPM00001 y SPM00002): va solo en la lista.
function placeOf(code, geo) {
  const own = geo[String(code)];
  if (own) return { lat: own[0], lon: own[1], alt: own[2] ?? null };
  const m = String(code).match(/^P(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  const near = Object.values(geo).find(([a, b]) => Math.abs(a - lat) < 0.002 && Math.abs(b - lon) < 0.002);
  return { lat, lon, alt: near ? near[2] ?? null : null };
}

// Proyección del mapa base (data-lon0, data-lat0, data-kx y data-ky de site/_inc/mapa-base.html), en sus unidades.
function mapFrame(svg) {
  const d = svg.dataset;
  return { lon0: Number(d.lon0), lat0: Number(d.lat0), kx: Number(d.kx), ky: Number(d.ky) };
}

function toMap(lat, lon, f) {
  return [(lon - f.lon0) * f.kx, (f.lat0 - lat) * f.ky];
}

// Recuadro del mapa, en unidades del dibujo: el de las estaciones con margen, de un tamaño mínimo (dos estaciones
// juntas no llenan la pantalla), de forma entre casi cuadrada y apaisada y, si cabe, dentro del dibujo. pts: [[x, y]];
// bounds: [x, y, ancho, alto] del dibujo. Devuelve [x, y, ancho, alto].
function fitView(pts, bounds, { pad = 0.1, min = 110, ratio = [0.9, 1.5] } = {}) {
  if (!pts.length) return bounds.slice();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const m = pad * Math.max(x1 - x0, y1 - y0, min);
  let w = Math.max(x1 - x0 + 2 * m, min), h = Math.max(y1 - y0 + 2 * m, min);
  if (w / h < ratio[0]) w = h * ratio[0];
  if (w / h > ratio[1]) h = w / ratio[1];
  const fit = (c, size, start, total) => (size >= total ? start + (total - size) / 2 : Math.min(Math.max(c - size / 2, start), start + total - size));
  return [fit((x0 + x1) / 2, w, bounds[0], bounds[2]), fit((y0 + y1) / 2, h, bounds[1], bounds[3]), w, h].map((v) => Math.round(v * 10) / 10);
}

// Puntos que caen casi en el mismo lugar (Chulucanas 105070 y 472F6540 están a 2 m; Puente Ñácara, al lado) se abren
// en un círculo pequeño alrededor de su centro, a gap px uno de otro, para que se vea y se pueda tocar cada uno.
// dots: [{x, y}] en px. Devuelve las posiciones nuevas, en el mismo orden.
function spreadDots(dots, gap) {
  const groups = [];
  dots.forEach((d, i) => {
    const g = groups.find((members) => members.some((j) => Math.hypot(dots[j].x - d.x, dots[j].y - d.y) < gap));
    if (g) g.push(i);
    else groups.push([i]);
  });
  const out = dots.map((d) => ({ x: d.x, y: d.y }));
  for (const g of groups.filter((members) => members.length > 1)) {
    const cx = g.reduce((a, i) => a + dots[i].x, 0) / g.length, cy = g.reduce((a, i) => a + dots[i].y, 0) / g.length;
    const r = gap / (2 * Math.sin(Math.PI / g.length));
    g.forEach((i, k) => {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / g.length;
      out[i] = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  }
  return out;
}

const boxHit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
// Caja de las cifras de un valor de 12 px en su línea de 16 px: sin 3 px arriba y abajo ni 1 px a los lados.
const inkBox = (b) => [b[0] + 1, b[1] + 3, b[2] - 1, b[3] - 3];

// Milímetros junto a cada punto: primero el de más lluvia; cada uno a la derecha, a la izquierda, arriba o abajo de su
// punto o, si no, en diagonal, donde no pise otro valor ni otro punto (ni lo que va en blocked), no se salga del mapa y
// quede más cerca de su punto que de cualquier otro (centers: los centros de todos los puntos), para que no parezca
// de otra estación. Los choques se miden con la caja de las cifras, sin el aire de la línea (inkBox). Si no cabe en
// ningún lado no se muestra: el dato está en la ficha y en la lista. items: [{x, y, w, h}] en px, en orden; blocked:
// cajas [x0, y0, x1, y1]; size: [ancho, alto] del mapa. Devuelve, por item, su caja o null.
function placeValues(items, blocked, size, centers = []) {
  const r = RM_DOT / 2 + 5, d = r * 0.85;
  const taken = [];
  return items.map(({ x, y, w, h }) => {
    for (const [bx, by] of [[x + r, y - h / 2], [x - r - w, y - h / 2], [x - w / 2, y - r - h], [x - w / 2, y + r],
      [x + d, y - d - h], [x + d, y + d], [x - d - w, y - d - h], [x - d - w, y + d]]) {
      const b = [bx, by, bx + w, by + h];
      if (b[0] < 2 || b[1] < 2 || b[2] > size[0] - 2 || b[3] > size[1] - 2) continue;
      const ink = inkBox(b);
      if (taken.some((o) => boxHit(ink, o)) || blocked.some((o) => boxHit(ink, o))) continue;
      const cx = bx + w / 2, cy = by + h / 2, own = Math.hypot(cx - x, cy - y);
      if (centers.some(([ox, oy]) => Math.hypot(cx - ox, cy - oy) < own - 0.5)) continue;
      taken.push(ink);
      return b;
    }
    return null;
  });
}

// Las dos vistas del mapa, cada una con sus estaciones de mayor a menor. Cada estación: código, nombre, distrito, cómo
// distinguirla de otra del mismo nombre (id), zona, mm, si el dato está al día, cómo se dibuja (look: «rc0» a «rc3»,
// «zero» si no llovió, «none» sin dato reciente), su calificación (c) o intensidad (word), su lugar y el dato original.
// list: rainDayList(data); cfg: rainZones(); geo: rainGeo().
function rainViews(data, list, cfg, geo) {
  const nice = nameFixer(cfg.names);
  const other = { id: "otras", title: cfg.other.title || "Otras estaciones", meaning: cfg.other.meaning || "" };
  const unique = list ? list.unique : [];
  const repeated = new Set(unique.filter((s) => !unnamed(s.name)).map((s) => nice(s.name)).filter((n, i, all) => all.indexOf(n) !== i));
  const automatic = new Set((data.rain_now || []).map((r) => String(r.code)));
  const dayRows = unique.map((s) => {
    const l = rainLabel(s, nice, repeated, automatic);
    const c = rainClass(s);
    return { code: String(s.code), name: l.name, district: l.district, id: l.id, zone: zoneOf(s, cfg) || other,
      value: s.value_mm, fresh: true, look: c ? c.cls : "zero", c, word: "", place: placeOf(s.code, geo), raw: s };
  }).sort((a, b) => b.value - a.value);
  const twin = new Map(unique.map((s) => [String(s.code), s]));
  const hourRows = (data.rain_now || []).map((r) => {
    const fresh = typeof r.last_hour_mm === "number" && !!r.time_local && !isStale(r.time_local, data);
    const s = twin.get(String(r.code));
    const word = fresh ? rainIntensity(r.last_hour_mm) : "";
    return { code: String(r.code), name: r.name, district: s && !unnamed(s.district) ? nice(s.district) : "", id: "",
      zone: (s && zoneOf(s, cfg)) || cfg.zones.find((z) => z.id === RM_BASIN_ZONE[plain(r.basin)]) || other,
      value: fresh ? r.last_hour_mm : null, fresh, look: !fresh ? "none" : word ? RM_INTENSITY_CLS[word] : "zero",
      c: null, word, place: placeOf(r.code, geo), raw: r };
  });
  // Primero las que tienen dato, de mayor a menor; las que no tienen dato reciente, al final.
  hourRows.sort((a, b) => (b.fresh - a.fresh) || ((b.value || 0) - (a.value || 0)));
  return { day: dayRows, hour: hourRows, other, repeated: repeated.size > 0 };
}

const stationCount = (n) => (n === 1 ? "1 estación" : `${n} estaciones`);

// Texto de los dos botones de periodo y la línea que va debajo: periodo, hora de corte y cuántas estaciones. «Ayer»
// si la lista del día es la de ayer en Lima; si no, «Día». ok: hay algo que mostrar.
function rainModes(data, list, views) {
  const byDay = { ok: !!list, title: "Ayer", sub: "sin datos", line: "" };
  if (list) {
    const when = dateLabel(list.day.date);
    const n = views.day.length, away = views.day.filter((e) => !e.place).length;
    byDay.title = `${limaDayFmt.format(new Date(Date.now() - DAY_MS)) === list.day.date ? "Ayer" : "Día"} · ${when}`;
    byDay.sub = stationCount(n);
    byDay.line = `Total del ${when} según SENAMHI · ${stationCount(n)}${away ? ` (${away === 1 ? "1 sin ubicación está" : `${away} sin ubicación están`} solo en la lista)` : ""}`;
  }
  const rows = views.hour, fresh = rows.filter((e) => e.fresh);
  const byHour = { ok: rows.length > 0, title: "Última hora", sub: "sin datos", line: "" };
  const where = `${rows.length === 1 ? "estación automática" : "estaciones automáticas"} de la sierra`;
  if (fresh.length) {
    const hs = [...new Set(fresh.map((e) => hour(e.raw.time_local)))].sort();
    const last = hs[hs.length - 1];
    byHour.title = `Última hora · ${last}`;
    byHour.sub = fresh.length === rows.length ? stationCount(rows.length) : `${fresh.length} de ${rows.length} estaciones`;
    byHour.line = `Lluvia de la última hora, hasta las ${hs.length === 1 ? last : `${hs.slice(0, -1).join(", las ")} o las ${last}, según la estación`} · ${
      fresh.length === rows.length ? `${rows.length} ${where}` : `${fresh.length} de las ${rows.length} ${where} (las demás, sin dato reciente)`}`;
  } else if (rows.length) {
    const last = rows.map((e) => e.raw.time_local).filter(Boolean).sort().pop();
    byHour.sub = "sin dato reciente";
    byHour.line = `Sin dato reciente de ${rows.length === 1 ? "la" : `las ${rows.length}`} ${where}${last ? `: el último es del ${dayHour(last)}` : ""}.`;
  }
  return { day: byDay, hour: byHour };
}

// Nombre accesible de un punto: «Chulucanas, 28,9 mm, día extremadamente lluvioso».
function rainPointName(e, mode) {
  const who = e.id ? `${e.name} (${e.id})` : e.name;
  if (mode === "day") return e.value > 0 ? `${who}, ${num(e.value, 1)}${NBSP}mm, ${e.c.level ? e.c.label.toLowerCase() : "sin calificación de SENAMHI"}` : `${who}, no llovió`;
  if (!e.fresh) return `${who}, sin dato reciente`;
  const at = hour(e.raw.time_local);
  return e.value > 0 ? `${who}, ${num(e.value, 1)}${NBSP}mm en la hora hasta las ${at}, lluvia ${e.word}` : `${who}, no llovió en la hora hasta las ${at}`;
}

// «más de 2 y hasta 15 mm» para «moderada», con los cortes de AEMET de comun.js.
function intensityRange(word) {
  const i = RAIN_INTENSITY.findIndex(([, w]) => w === word);
  if (i < 0) return "";
  const [max] = RAIN_INTENSITY[i];
  const min = i ? RAIN_INTENSITY[i - 1][0] : 0;
  return max === Infinity ? `más de ${num(min)}${NBSP}mm` : min ? `más de ${num(min)} y hasta ${num(max)}${NBSP}mm` : `hasta ${num(max)}${NBSP}mm`;
}

// «Extremadamente lluvioso» para «Día extremadamente lluvioso».
const classShort = (c) => c.label.replace(/^Día (\S)/, (m, ch) => ch.toUpperCase());

// Leyenda bajo el mapa, una por periodo, con pasos fijos y unidades. HTML.
function rainKeyHtml(mode) {
  const item = (look, text) => `<li><span class="rdot ${look}" aria-hidden="true"></span>${text}</li>`;
  if (mode === "day") {
    return `<ul class="rm-key" aria-label="Leyenda del mapa">${RAIN_CLASSES.slice().reverse().map((c) => item(c.cls, c.level ? classShort(c) : "Llovió, sin calificación")).join("")}${item("zero", "No llovió")}</ul>
      <p class="rm-key-note">Calificación de SENAMHI para cada estación. Junto al punto, los milímetros del día.</p>`;
  }
  const steps = [["rc0", ["débil"]], ["rc1", ["moderada"]], ["rc2", ["fuerte"]], ["rc3", ["muy fuerte", "torrencial"]]];
  const text = (words) => `${capitalize(words.join(" o "))}: ${words.length > 1 ? intensityRange(words[0]).replace(/ y hasta .*/, `${NBSP}mm`) : intensityRange(words[0])}`;
  return `<ul class="rm-key" aria-label="Leyenda del mapa">${steps.slice().reverse().map(([look, words]) => item(look, text(words))).join("")}${item("zero", "No llovió")}${item("none", "Sin dato reciente")}</ul>
    <p class="rm-key-note">Lluvia en una hora, con la escala de AEMET. Junto al punto, los milímetros de la última hora.</p>`;
}

// «¿Cómo se lee?»: lo que antes estaba en la leyenda larga. HTML.
function rainHowHtml() {
  const classes = RAIN_CLASSES.slice().reverse().map((c) => `<li><span class="rdot ${c.cls}" aria-hidden="true"></span><span><strong>${c.label}:</strong> ${
    c.level ? `${rainClassMeaning(c)}.` : "menos que eso; puede ser poca lluvia o la común allí."}</span></li>`).join("");
  return `<p>Cada punto es una estación de SENAMHI; todos son del mismo tamaño. Entre dos puntos no se sabe cuánto llovió: el mapa no rellena ese espacio. 1${NBSP}mm es 1 litro de agua por metro cuadrado.</p>
    <h3>Lluvia del día: ¿fue mucha?</h3>
    <p>Depende del lugar. SENAMHI compara la lluvia del día con los días con lluvia de esa misma estación:</p>
    <ul class="rm-how-list">${classes}</ul>
    <p>Por eso los milímetros no se comparan de una estación a otra: el 30 nov, 6,2${NBSP}mm en Bernal (Sechura) fueron un día extremadamente lluvioso; el 1 dic, 24${NBSP}mm en Santo Domingo fueron un día muy lluvioso. Fuente: <a href="${RAIN_CLASS_SOURCE}" rel="noopener">SENAMHI, Nota Técnica 001-SENAMHI-DGM-2014</a> (percentiles 90, 95 y 99).</p>
    <h3>Última hora: ¿llueve fuerte?</h3>
    <p>SENAMHI no publica una escala por hora; se usa la de <a href="${RAIN_INTENSITY_SOURCE}" rel="noopener">AEMET</a>: débil, hasta 2${NBSP}mm en una hora; moderada, hasta 15; fuerte, hasta 30; muy fuerte, hasta 60; torrencial, más de 60.</p>
    <p>Son datos preliminares de SENAMHI, sujetos a revisión y validación. Más en el <a href="glosario.html#dia-lluvioso">glosario</a>.</p>`;
}

// Lluvia de cada una de las últimas 24 horas (series_24h de latest.json) en barras; una hora sin dato es una franja
// gris. La escala llega por lo menos a 2 mm (el tope de la lluvia débil), para que 0,1 mm no parezca mucho. "" si
// latest.json no trae la serie (los anteriores al 10-dic-2026). HTML.
function rainBarsHtml(series) {
  if (!Array.isArray(series) || !series.length) return "";
  const at = (t) => String(t).slice(11, 16);
  const known = series.filter(([, v]) => typeof v === "number");
  const peak = known.reduce((a, p) => (p[1] > a[1] ? p : a), [null, 0]);
  const top = [2, 5, 10, 15, 20, 30, 50, 100, 200].find((s) => s >= peak[1]) || Math.ceil(peak[1] / 100) * 100;
  const missing = series.length - known.length;
  const label = `Lluvia de cada hora, de las ${at(series[0][0])} a las ${at(series[series.length - 1][0])}: ${
    peak[0] ? `la mayor, ${num(peak[1], 1)}${NBSP}mm a las ${at(peak[0])}` : known.length ? "no llovió en las horas con dato" : "sin dato"}${
    missing && known.length ? `; ${missing === 1 ? "1 hora" : `${missing} horas`} sin dato` : ""}.`;
  const bars = series.map(([t, v]) => (typeof v !== "number" ? `<span class="nd" title="${at(t)}: sin dato"></span>`
    : `<span class="${v > 0 ? "v" : ""}" style="height:${(100 * v / top).toFixed(1)}%" title="${at(t)}: ${num(v, 1)}${NBSP}mm"></span>`)).join("");
  return `<figure class="rm-chart">
      <figcaption>Cada hora, últimas 24 horas</figcaption>
      <div class="rm-bars" role="img" aria-label="${esc(label)}"><span class="rm-top" aria-hidden="true">${num(top)}${NBSP}mm</span>${bars}</div>
      <div class="rm-axis" aria-hidden="true"><span>${at(series[0][0])}</span><span>${at(series[series.length - 1][0])}</span></div>
      ${missing ? `<p class="rm-key-note"><span class="rm-nd" aria-hidden="true"></span>Horas sin dato en el archivo del observatorio.</p>` : ""}
    </figure>`;
}

// Ficha de la estación tocada: dónde está, cuánto llovió en el periodo, qué significa y qué implica en su zona. HTML.
function rainCardHtml(e, mode, view) {
  const r = e.raw;
  const where = [
    e.district ? `Distrito de ${esc(e.district)}` : mode === "hour" && r.basin ? `Cuenca del ${esc(r.basin)}` : "",
    e.place && e.place.alt !== null ? `${num(e.place.alt)}${NBSP}m${NBSP}s.${NBSP}n.${NBSP}m.` : "",
    mode === "hour" ? "estación automática" : "",
    esc(e.id),
  ].filter(Boolean).join(" · ");
  const big = (look, value, note) => `<p class="rm-big"><span class="rdot ${look}" aria-hidden="true"></span><strong>${value}</strong> <span>${note}</span></p>`;
  let body;
  if (mode === "day") {
    const when = dateLabel(view.list.day.date);
    body = !(e.value > 0) ? big("zero", "No llovió", `el ${when} (0${NBSP}mm)`)
      : big(e.look, `${num(e.value, 1)}${NBSP}mm`, `en todo el ${when}`)
        + (e.c.level ? `<p><strong>${e.c.label}</strong> para esa estación, según SENAMHI: ${rainClassMeaning(e.c)}.</p>`
          : `<p><strong>Sin calificación de SENAMHI.</strong> No llega a un día lluvioso para esa estación: puede ser poca lluvia o la común allí.</p>`);
    if (!e.place) body += `<p class="small muted">SENAMHI no publica su ubicación: está solo en la lista.</p>`;
  } else {
    const at = r.time_local ? hour(r.time_local) : "";
    if (!e.fresh) {
      body = big("none", "Sin dato reciente", typeof r.last_hour_mm === "number" && r.time_local ? `el último: ${dayHour(r.time_local)}, ${num(r.last_hour_mm, 1)}${NBSP}mm` : "");
    } else {
      body = e.value > 0
        ? big(e.look, `${num(e.value, 1)}${NBSP}mm`, `en la hora hasta las ${at}`) + `<p><strong>Lluvia ${e.word}</strong>: ${intensityRange(e.word)} en una hora, en la escala de AEMET.</p>`
        : big("zero", "No llovió", `en la hora hasta las ${at}`);
    }
    // El acumulado de 24 horas, solo con 20 horas o más en el archivo (como antes en la tabla).
    const hours = Math.min(24, r.hours_24h || 0);
    body += typeof r.sum_24h_mm === "number" && hours >= 20
      ? `<p>En las últimas 24 horas: <strong>${num(r.sum_24h_mm, 1)}${NBSP}mm</strong>${hours < 24 ? ` (con ${hours} de las 24 horas)` : ""}.</p>`
      : `<p class="small muted">Sin acumulado de 24 horas: el archivo del observatorio tiene ${hours === 1 ? "1 de esas horas" : `${hours} de esas 24 horas`}.</p>`;
    body += rainBarsHtml(r.series_24h);
  }
  return `<div class="rm-card-head"><h3>${esc(e.name)}</h3><button type="button" class="icon-btn" data-close aria-label="Cerrar la ficha">${icon("x")}</button></div>
    ${where ? `<p class="rm-where">${where}</p>` : ""}${body}
    <p class="rm-zone"><strong>${esc(e.zone.title)}.</strong> ${esc(e.zone.meaning)}</p>`;
}

// Lista de la vista: la versión en tabla del mapa, de mayor a menor. Cada fila es un botón que selecciona su punto.
// Se ven las 10 primeras y, si hay más, «Ver las N estaciones». El distrito, si no es el nombre de la estación (la
// cuenca de las estaciones por hora la dice su zona); la calificación, solo si SENAMHI la dio (como en D54, la falta
// de calificación la explica la leyenda). HTML.
function rainListHtml(entries, mode, sel, all) {
  return (all ? entries : entries.slice(0, RM_ROWS)).map((e) => {
    const r = e.raw;
    const district = e.district && plain(e.district) !== plain(e.name) ? e.district : "";
    const note = [district, e.zone.title, e.id, e.place ? "" : "no está en el mapa"].filter(Boolean).join(" · ");
    let value, word;
    if (mode === "day") {
      value = `${num(e.value, 1)}${NBSP}mm`;
      word = e.c && e.c.level ? e.c.label : "";
    } else if (e.fresh) {
      value = `${num(e.value, 1)}${NBSP}mm`;
      word = `${e.word ? capitalize(e.word) : "No llovió"} · a las ${hour(r.time_local)}`;
    } else {
      value = "—";
      word = `Sin dato reciente${r.time_local ? ` · último: ${dayHour(r.time_local)}` : ""}`;
    }
    return `<li><button type="button" class="rm-row" data-code="${esc(e.code)}" aria-pressed="${e.code === sel}"><span class="rdot ${e.look}" aria-hidden="true"></span><span class="rm-name">${esc(e.name)}<span class="cell-note">${esc(note)}</span></span><span class="rm-val num">${value}</span>${word ? `<span class="rm-word">${esc(word)}</span>` : ""}</button></li>`;
  }).join("");
}

// Una línea por zona, en el orden de rain_zones.yml, con la mayor lluvia del día; «Otras estaciones», solo si tiene
// alguna. El texto de cada zona va en la ficha. HTML.
function rainZoneLinesHtml(day, cfg, other) {
  return [...cfg.zones, other].map((z) => ({ z, items: day.filter((e) => e.zone === z) }))
    .filter(({ z, items }) => z !== other || items.length)
    .map(({ z, items }) => {
      const top = items.find((e) => e.value > 0);
      const n = items.length;
      const text = !n ? "sin dato de SENAMHI"
        : !top ? `no llovió en ${n === 1 ? "su estación" : `sus ${COUNT_WORD[n] || n} estaciones`}`
          : `hasta ${num(top.value, 1)}${NBSP}mm (${esc(top.name)}${top.c.level ? `, ${classShort(top.c).toLowerCase()}` : ""})`;
      return `<li><strong>${esc(z.title)}:</strong> ${text}.</li>`;
    }).join("");
}

// ---------- Mapa de lluvia: dibujo y selección ----------

const rmap = { ready: false, frame: null, bounds: [0, 0, 400, 395], towns: [] };

function setupRainMap() {
  if (rmap.ready) return;
  rmap.ready = true;
  rmap.frame = mapFrame($("basemap"));
  let info = {};
  try { info = JSON.parse($("mapa-datos").textContent); } catch (_) { /* sin rótulos de pueblos */ }
  if (info.bounds) rmap.bounds = info.bounds;
  // Pueblos y ríos de la portada (mapa-datos, armado por analysis/mapa/build_map.py), para ubicarse.
  rmap.towns = (info.labels || []).filter((l) => l[3] === "lb-town" || l[3] === "lb-river")
    .map(([lat, lon, text, cls, dx, dy, anchor]) => ({ lat, lon, text, cls, dx, dy, k: anchor === "middle" ? 0.5 : anchor === "end" ? 1 : 0 }));
  document.querySelectorAll("#rain-body [data-mode]").forEach((b) => b.addEventListener("click", () => setRainMode(b.dataset.mode, true)));
  // Tocar un punto lo selecciona y, si la ficha quedó fuera de la pantalla, la acerca; tocar el mapa fuera de los
  // puntos quita la selección.
  $("rm-over").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-code]");
    selectRain(b ? b.dataset.code : null);
    if (b && $("rm-card").getBoundingClientRect().top > innerHeight - 96) $("rm-card").scrollIntoView({ behavior: RM_SMOOTH, block: "nearest" });
  });
  $("rm-list").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-code]");
    if (b) selectRain(b.dataset.code, { fromList: true });
  });
  $("rm-more").addEventListener("click", () => {
    state.rainAll = !state.rainAll;
    drawRainList();
  });
  $("rm-card").addEventListener("click", (ev) => {
    if (!ev.target.closest("[data-close]")) return;
    const code = state.rainSel;
    selectRain(null);
    focusRain(code);
  });
  // Escape quita la selección (salvo con el menú «Más» abierto, que lo cierra ui.js).
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !state.rainSel || document.querySelector("#menu[open]")) return;
    const code = state.rainSel;
    const inCard = $("rm-card").contains(document.activeElement);
    selectRain(null);
    if (inCard) focusRain(code);
  });
  let width = 0;
  const relayout = () => {
    const w = $("rm-map").clientWidth;
    if (w && w !== width) { width = w; layoutRainMap(); }
  };
  if (window.ResizeObserver) new ResizeObserver(relayout).observe($("rm-map"));
  else window.addEventListener("resize", relayout);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => layoutRainMap());
}

// Después de cerrar la ficha, el foco vuelve al punto (o a la fila, si la estación no está en el mapa).
function focusRain(code) {
  const sel = (root) => [...document.querySelectorAll(`${root} [data-code]`)].find((b) => b.dataset.code === code);
  const target = sel("#rm-over") || sel("#rm-list");
  if (target) target.focus({ preventScroll: true });
}

function setRainMode(mode, chosen) {
  const v = state.rainView;
  if (!v || !v.modes[mode] || !v.modes[mode].ok) return;
  if (chosen) {
    try { localStorage.setItem(RM_MODE_KEY, mode); } catch (_) { /* sin almacenamiento: vale para esta visita */ }
    if (mode !== state.rainMode) state.rainAll = false;
  }
  state.rainMode = mode;
  if (state.rainSel && !v.views[mode].some((e) => e.code === state.rainSel)) state.rainSel = null;
  document.querySelectorAll("#rain-body [data-mode]").forEach((b) => {
    const m = v.modes[b.dataset.mode];
    b.innerHTML = `<span class="rm-seg-t">${esc(m.title)}</span><span class="rm-seg-n">${esc(m.sub)}</span>`;
    b.disabled = !m.ok;
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  });
  $("rm-line").textContent = v.modes[mode].line;
  $("rm-key").innerHTML = rainKeyHtml(mode);
  drawRainPoints();
  drawRainList();
  drawRainCard();
}

// Puntos, milímetros y rótulos de pueblos de la vista. Los puntos van en el orden de la lista (el de más lluvia
// primero, para el teclado) y encima los de más lluvia.
function drawRainPoints() {
  const v = state.rainView, mode = state.rainMode;
  const shown = v.views[mode].filter((e) => e.place);
  const towns = rmap.towns.map((t, i) => `<span class="lb ${t.cls}" data-t="${i}" aria-hidden="true">${esc(t.text)}</span>${
    t.cls === "lb-town" ? `<span class="lb lb-dot" data-td="${i}" aria-hidden="true"></span>` : ""}`).join("");
  const values = shown.filter((e) => e.value > 0).map((e) => `<span class="rv" data-v="${esc(e.code)}" aria-hidden="true">${num(e.value, 1)}</span>`).join("");
  const points = shown.map((e, i) => {
    const name = esc(rainPointName(e, mode));
    return `<button type="button" class="rp${e.code === state.rainSel ? " sel" : ""}" data-code="${esc(e.code)}" aria-pressed="${e.code === state.rainSel}" aria-label="${name}" title="${name}" style="z-index:${shown.length - i + 1}"><span class="rdot ${e.look}"></span></button>`;
  }).join("");
  $("rm-over").innerHTML = towns + values + points;
  layoutRainMap();
}

// Ubica en px lo que va encima del mapa: con el ancho del mapa cambian la escala y los choques entre rótulos.
function layoutRainMap() {
  const v = state.rainView;
  const box = $("rm-map");
  const W = box.clientWidth, H = box.clientHeight;
  if (!v || !v.box || !W || !H) return;
  // Como el dibujo (preserveAspectRatio «xMidYMid meet»): la escala que cabe y, si sobra, centrado.
  const s = Math.min(W / v.box[2], H / v.box[3]);
  const ox = (W - v.box[2] * s) / 2, oy = (H - v.box[3] * s) / 2;
  const px = (lat, lon) => {
    const [x, y] = toMap(lat, lon, rmap.frame);
    return [ox + (x - v.box[0]) * s, oy + (y - v.box[1]) * s];
  };
  const shown = v.views[state.rainMode].filter((e) => e.place);
  const spots = spreadDots(shown.map((e) => { const [x, y] = px(e.place.lat, e.place.lon); return { x, y }; }), RM_GAP);
  const at = new Map(shown.map((e, i) => [e.code, spots[i]]));
  // Cada punto ocupa su círculo y su anillo de 2 px.
  const r = RM_DOT / 2 + 2;
  const dots = spots.map(({ x, y }) => [x - r, y - r, x + r, y + r]);
  const over = $("rm-over");
  const move = (el, x, y) => { el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
  over.querySelectorAll(".rp").forEach((b) => { const p = at.get(b.dataset.code); move(b, p.x, p.y); });
  // Rótulo de cada pueblo, con su caja en pantalla si cabe en el mapa; Piura, la referencia de todos, va antes que los
  // milímetros (que lo esquivan); los demás, después, solo donde no tapan un punto, un valor ni otro pueblo.
  const taken = dots.slice();
  const towns = [...over.querySelectorAll("[data-t]")].map((el) => {
    const t = rmap.towns[Number(el.dataset.t)];
    const [x, y] = px(t.lat, t.lon);
    const lx = x + t.dx, ly = y + t.dy, w = el.offsetWidth;
    const b = [lx - t.k * w, ly - 12, lx + (1 - t.k) * w, ly + 4];
    // Punto del pueblo (los ríos no llevan).
    const spot = t.cls === "lb-town" ? [x - 3, y - 3, x + 3, y + 3] : null;
    return { el, x, y, b, spot, first: t.text === RM_FIRST_TOWN, inside: b[0] >= 2 && b[1] >= 2 && b[2] <= W - 2 && b[3] <= H - 2 };
  });
  const free = (box) => !!box && !taken.some((o) => boxHit(box, o));
  const showTown = (t, ok, dotOk) => {
    t.el.style.visibility = ok ? "" : "hidden";
    if (ok) { move(t.el, t.b[0], t.b[1]); taken.push(t.b); }
    const dot = over.querySelector(`[data-td="${t.el.dataset.t}"]`);
    if (dot) { dot.style.visibility = dotOk ? "" : "hidden"; move(dot, t.x, t.y); }
    if (dotOk) taken.push(t.spot);
  };
  // Piura se muestra aunque su punto quede bajo el de una estación de la ciudad; ese punto, solo si está libre. Los
  // valores se apartan 4 px más de su nombre: «46,3» pegado a «Piura» se leería como la lluvia de Piura.
  for (const t of towns.filter((x) => x.first)) {
    const ok = t.inside && free(t.b);
    showTown(t, ok, ok && free(t.spot));
    if (ok) taken.push([t.b[0] - 4, t.b[1] - 4, t.b[2] + 4, t.b[3] + 4]);
  }
  const values = [...over.querySelectorAll(".rv")];
  const centers = spots.map((p) => [p.x, p.y]);
  const boxes = placeValues(values.map((el) => { const p = at.get(el.dataset.v); return { x: p.x, y: p.y, w: el.offsetWidth, h: 16 }; }), taken, [W, H], centers);
  values.forEach((el, i) => {
    el.style.visibility = boxes[i] ? "" : "hidden";
    if (boxes[i]) move(el, boxes[i][0], boxes[i][1]);
  });
  taken.push(...boxes.filter(Boolean));
  // Los demás, con su punto libre y a 4 px o más de todo: un pueblo pegado a un valor parecería el nombre de esa estación.
  for (const t of towns.filter((x) => !x.first)) {
    const ok = t.inside && free([t.b[0] - 4, t.b[1] - 4, t.b[2] + 4, t.b[3] + 4]) && (!t.spot || free(t.spot));
    showTown(t, ok, ok && !!t.spot);
  }
}

function drawRainList() {
  const v = state.rainView, mode = state.rainMode, entries = v.views[mode];
  $("rm-list-h").textContent = `${entries.length === 1 ? "La estación" : `Las ${entries.length} estaciones`}, de mayor a menor`;
  $("rm-list").innerHTML = rainListHtml(entries, mode, state.rainSel, state.rainAll);
  const more = $("rm-more");
  more.hidden = entries.length <= RM_ROWS;
  more.setAttribute("aria-expanded", String(state.rainAll));
  more.textContent = state.rainAll ? `Ver solo las ${RM_ROWS} primeras` : `Ver las ${entries.length} estaciones`;
  $("rm-list-note").hidden = !(mode === "day" && v.views.repeated);
}

// La ficha se reescribe solo si cambia: es una región aria-live y no debe anunciarse en cada actualización.
function drawRainCard() {
  const v = state.rainView;
  const e = state.rainSel && v.views[state.rainMode].find((x) => x.code === state.rainSel);
  const html = e ? rainCardHtml(e, state.rainMode, v) : `<p class="rm-empty">Toque una estación del mapa o de la lista.</p>`;
  if (rmap.card !== html) {
    rmap.card = html;
    $("rm-card").innerHTML = html;
  }
}

// Selecciona una estación (o ninguna, con null): anillo en su punto, su ficha y su fila resaltada. Desde la lista,
// lleva la vista al mapa (o a la ficha, si la estación no está en el mapa) cuando no se ve.
function selectRain(code, { fromList = false } = {}) {
  const v = state.rainView;
  const entries = v.views[state.rainMode];
  const i = entries.findIndex((e) => e.code === code);
  state.rainSel = i < 0 ? null : code;
  document.querySelectorAll("#rm-over .rp").forEach((b) => {
    const on = b.dataset.code === state.rainSel;
    b.classList.toggle("sel", on);
    b.setAttribute("aria-pressed", String(on));
  });
  if (i >= RM_ROWS && !state.rainAll) {
    state.rainAll = true;
    drawRainList();
  } else {
    document.querySelectorAll("#rm-list [data-code]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.code === state.rainSel)));
  }
  drawRainCard();
  if (fromList && i >= 0) {
    const target = entries[i].place ? $("rm-map") : $("rm-card");
    const r = target.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) target.scrollIntoView({ behavior: RM_SMOOTH, block: "start" });
  }
}

function renderRain(data) {
  const list = rainDayList(data);
  $("rain-summary").innerHTML = rainSummaryHtml(data, list);
  $("rain-summary-sec").hidden = false;
  const cfg = rainZones();
  const views = rainViews(data, list, cfg, rainGeo());
  const modes = rainModes(data, list, views);
  $("rain-body").hidden = !(modes.day.ok || modes.hour.ok);
  $("rain-zones-sec").hidden = !list;
  if (list) {
    $("rz-h").textContent = `Por zona, el ${dateLabel(list.day.date)}`;
    $("rz-list").innerHTML = rainZoneLinesHtml(views.day, cfg, views.other);
  }
  $("rain-source").innerHTML = `${list ? rainDaySource(list.day, list.unique) : ""}
    <p class="small muted">La lluvia por hora es de las estaciones automáticas de SENAMHI, con datos provisionales. La lluvia de la sierra llega al río horas después (<a href="rio.html">cómo funciona el río</a>).</p>`;
  if ($("rain-body").hidden) return;
  setupRainMap();
  // Un solo recuadro para los dos periodos (el mapa no salta al cambiar), con todas las estaciones que tienen lugar.
  const pts = [...views.day, ...views.hour].filter((e) => e.place).map((e) => toMap(e.place.lat, e.place.lon, rmap.frame));
  const box = fitView(pts, rmap.bounds);
  $("basemap").setAttribute("viewBox", box.join(" "));
  $("rm-map").style.aspectRatio = `${box[2]} / ${box[3]}`;
  $("rm-map").style.setProperty("--rm-pad", `${(100 * box[3] / box[2]).toFixed(2)}%`);
  if (!$("rm-how-body").childElementCount) $("rm-how-body").innerHTML = rainHowHtml();
  state.rainView = { list, cfg, views, modes, box };
  // El periodo que eligió el usuario (guardado en el teléfono), si tiene datos; si no, ayer; si no, la última hora.
  let mode = state.rainMode;
  if (!mode) {
    try { mode = localStorage.getItem(RM_MODE_KEY); } catch (_) { mode = null; }
  }
  if (!modes[mode] || !modes[mode].ok) mode = modes.day.ok ? "day" : "hour";
  setRainMode(mode, false);
}

// ---------- Carga ----------

function renderRainPage(data, fromCache) {
  renderHeader(data, fromCache);
  $("rain-notice").innerHTML = rainNoticeHtml(data);
  renderRain(data);
}

// Sin datos ni copia guardada: la línea de la hora queda vacía y el recuadro de arriba lo dice.
function rainFailed() {
  document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; });
  $("stale").hidden = false;
  $("stale").innerHTML = `${icon("circle-alert")}<span>No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span>`;
}

// Mientras llega el primer dato, la línea de la hora de la barra superior lo dice.
document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
startData({ render: renderRainPage, failed: rainFailed });
