"use strict";

// Página de Lluvia (lluvia.html): arriba, el veredicto (la última hora, el día anterior y el aviso de lluvias que rige)
// y los avisos; después, el mapa de lluvia con su ficha, su buscador y su lista; una línea por zona; y, plegados, cómo
// se lee el mapa y dónde se mide la lluvia (la red de estaciones), con la fuente al final (D60). Las reglas del dato y
// el formato están en comun.js, que se carga antes. Todo viene de data/latest.json y de tres JSON que build_site.py
// mete en la página: las zonas, sus recuadros y los pueblos rotulados (rain_zones.yml), la ubicación de las estaciones
// (rain_geo.json) y la red (rain-net: las de cada hora y las que dieron lluvia diaria en la temporada). Las funciones
// del resumen y de las zonas estaban en app.js (D54); la página ya no carga app.js.

// ---------- Resumen y zonas ----------

// Zonas de lluvia: vienen de pipeline/config/rain_zones.yml, insertado en la página al armar el sitio, con el
// encuadre de «Todo» (all), el recuadro de cada zona (bbox) y los pueblos rotulados (towns).
function rainZones() {
  try {
    const cfg = JSON.parse($("rain-zones").textContent);
    return { zones: cfg.zones || [], other: cfg.other || {}, names: cfg.names || {}, towns: cfg.towns || [], all: cfg.all || {} };
  } catch (_) {
    return { zones: [], other: {}, names: {}, towns: [], all: {} };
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
// mismo nombre (Chulucanas 105070 y 472F6540) se distinguen por un número en el nombre («Chulucanas · estación 1»,
// D66; nth, de rainTwins) y por su código, debajo; la que está en la lluvia de cada hora (rain_now: estaciones
// automáticas del catálogo de SENAMHI) se rotula además «automática». Devuelve { name, district, id }.
function rainLabel(s, nice, repeated, automatic, nth = new Map()) {
  const name = unnamed(s.name) ? "Sin nombre" : nice(s.name);
  const district = unnamed(s.district) ? "" : nice(s.district);
  const twin = !unnamed(s.name) && repeated.has(name);
  const id = unnamed(s.name) ? `SENAMHI no publica su nombre · código ${s.code}`
    : twin ? `${automatic.has(String(s.code)) ? "automática · " : ""}código ${s.code}` : "";
  return { name: twin && nth.has(String(s.code)) ? `${name} · estación ${nth.get(String(s.code))}` : name, district, id };
}

// Nombres que se repiten en la lista del día (sin las «NN»).
function rainRepeated(unique, nice) {
  return new Set(unique.filter((s) => !unnamed(s.name)).map((s) => nice(s.name)).filter((n, i, all) => all.indexOf(n) !== i));
}

// Número de cada homónima (código → 1, 2…), de oeste a este por su lugar (rain_geo.json o la ubicación del código): el
// mismo aunque SENAMHI les cambie el código (el 16-dic pasó de 105070 a «P-5.1084_-80.1696_…»). Sin lugar, por código.
function rainTwins(unique, nice, repeated, geo = {}) {
  const nth = new Map();
  const at = (s) => placeOf(s.code, geo);
  for (const name of repeated) {
    unique.filter((s) => !unnamed(s.name) && nice(s.name) === name)
      .sort((a, b) => { const pa = at(a), pb = at(b); return pa && pb ? pa.lon - pb.lon || pb.lat - pa.lat : String(a.code).localeCompare(String(b.code)); })
      .forEach((x, i) => nth.set(String(x.code), i + 1));
  }
  return nth;
}

// Estaciones de la lista del día que son automáticas (las de la lluvia de cada hora, rain_now): por su código o, como
// SENAMHI les cambió el código, por su lugar: la más cercana a cada automática, a menos de RM_SITE grados.
function rainAutomatic(data, unique, geo = {}) {
  const auto = new Set((data.rain_now || []).map((r) => String(r.code)));
  for (const r of data.rain_now || []) {
    const a = placeOf(r.code, geo);
    if (!a) continue;
    let best = null;
    for (const s of unique) {
      const p = placeOf(s.code, geo);
      const d = p ? Math.hypot(p.lat - a.lat, p.lon - a.lon) : Infinity;
      if (d < RM_SITE && (!best || d < best.d)) best = { d, code: String(s.code) };
    }
    if (best) auto.add(best.code);
  }
  return auto;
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

// ---------- Veredicto ----------

// «Ahora: …», con la regla de 3 horas de rainText (comun.js): solo cuentan las estaciones de cada hora con dato de las
// últimas 3 horas; la intensidad, con la escala de AEMET. Texto plano.
function rainNowVerdict(data) {
  const rows = data.rain_now || [];
  const fresh = rows.filter((r) => typeof r.last_hour_mm === "number" && r.time_local && !isStale(r.time_local, data));
  if (!rows.length) return "Ahora: SENAMHI no publicó la lluvia de cada hora en la última consulta.";
  if (!fresh.length) {
    const last = rows.filter((r) => typeof r.last_hour_mm === "number" && r.time_local).map((r) => r.time_local).sort().pop();
    return `Ahora: sin dato reciente de las estaciones de cada hora${last ? `; el último es del ${dayHour(last)}` : ""}.`;
  }
  const top = fresh.reduce((a, r) => (r.last_hour_mm > a.last_hour_mm ? r : a));
  const wet = fresh.filter((r) => r.last_hour_mm > 0).length;
  if (top.last_hour_mm === 0) {
    const of = fresh.length === rows.length ? `las ${COUNT_WORD[rows.length] || rows.length} estaciones` : `${fresh.length} de las ${rows.length} estaciones`;
    const hours = listJoin([...new Set(fresh.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
    return `Ahora: no llovió en la última hora en ${of} de la parte alta y media de los ríos (datos de ${hours}).`;
  }
  const among = `las ${fresh.length} estaciones con dato${fresh.length < rows.length ? " reciente" : ""}`;
  return `Ahora: lluvia ${rainIntensity(top.last_hour_mm)}, ${num(top.last_hour_mm, 1)}${NBSP}mm en la última hora en ${top.name}, a las ${hour(top.time_local)}; llovió en ${wet} de ${among}.`;
}

// «Ayer: …»: la mayor lluvia del día de la lista de SENAMHI, con su calificación, y lo de la ciudad y el Bajo Piura,
// que se dice siempre (D54): la lluvia sobre ellos inunda aunque el río esté normal. El día, con su nombre relativo
// («Ayer», «Hoy» o «El 12 dic»). list: rainDayList(data). Texto plano.
function rainDayVerdict(list, cfg = rainZones()) {
  if (!list) return "Total del día: SENAMHI no publicó la lista de lluvia del día en la última consulta.";
  const { day, unique } = list;
  const rel = relDay(day.date);
  const label = /^(hoy|ayer)/.test(rel) ? capitalize(rel.split(",")[0]) : `El ${rel}`;
  const nice = nameFixer(cfg.names);
  // Con el número de las homónimas, como en la lista y el mapa (D66).
  const nth = rainTwins(unique, nice, rainRepeated(unique, nice), rainGeo());
  const named = (s) => (nth.has(String(s.code)) ? `${nice(s.name)} · estación ${nth.get(String(s.code))}` : nice(s.name));
  const place = (s) => `${named(s)}${s.district && plain(s.district) !== plain(s.name) && !unnamed(s.district) ? ` (${nice(s.district)})` : ""}`;
  const top = unique[0];
  if (!(top.value_mm > 0)) return `${label}: no llovió en ninguna de las ${unique.length} estaciones de SENAMHI en Piura.`;
  const c = rainClass(top);
  let text = `${label}: máximo ${num(top.value_mm, 1)}${NBSP}mm en ${place(top)}, ${c.level ? `un ${c.label.toLowerCase()} para esa estación según SENAMHI` : "sin calificación de SENAMHI"}`;
  const city = cfg.zones.find((z) => z.id === "ciudad-bajo-piura");
  if (city) {
    const here = unique.filter((s) => zoneOf(s, cfg) === city);
    const wet = here.filter((s) => s.value_mm > 0);
    if (!here.length) text += "; de la ciudad y el Bajo Piura, SENAMHI no publicó dato";
    else if (!wet.length) text += "; en la ciudad y el Bajo Piura no llovió";
    else if (wet[0] !== top) text += `; en la ciudad y el Bajo Piura, hasta ${num(wet[0].value_mm, 1)}${NBSP}mm en ${place(wet[0])}`;
  }
  return `${text}.`;
}

// Veredicto de arriba (D60), con el patrón de Bajo Piura: «Ahora: {la última hora}. Ayer: {máximo} en {estación}.
// {aviso vigente}». El aviso es el de rainInForce (comun.js): de lluvias, de nivel fuerte o más, que rige ahora y
// abarca el Piura; sin él, no se dice nada (el recuadro de avisos, debajo, dice los demás). HTML.
function rainVerdict(data, list, cfg = rainZones()) {
  // En tres líneas (D66): «Ahora:» y «Ayer:» con la palabra en negrita, y el aviso entero en negrita.
  const line = (t) => {
    const i = t.indexOf(":");
    return `<span class="rv-line"><b>${esc(t.slice(0, i + 1))}</b>${esc(t.slice(i + 1))}</span>`;
  };
  const w = rainInForce(data);
  const rain = w ? ` <strong class="rv-line">Rige un aviso de lluvias de SENAMHI de nivel ${esc(warningLevel(w.level))} hasta el ${esc(senamhiDate(w.end))}.</strong>` : "";
  return `${line(rainNowVerdict(data))} ${line(rainDayVerdict(list, cfg))}${rain}`;
}

// ---------- Mapa de lluvia ----------
//
// Primero la red, como KNMI: dónde hay estaciones (cuadrado, las que dan la lluvia de cada hora; círculo, las que dan
// el total del día), en un mapa chico y fijo. Después el mapa de la lluvia, como los servicios de lluvia medida
// (AEMET, SEPA, BoM): un ícono por estación con los milímetros al lado, dos pestañas de periodo (el día y la hora no se
// mezclan en un mapa), un encuadre fijo de todo el departamento con pueblos rotulados y botones para acercarse a una
// zona. El mapa no se arrastra: en el celular, un dedo mueve la página (NN/g). No hay clústeres numerados (NN/g): en
// «Todo» van solo los 5 números mayores y, dentro de una zona, todos los que no se pisan (Datawrapper, AEMET). No se
// rellena ni se interpola entre estaciones (SMHI y KNMI lo desaconsejan aun con cientos): entre dos estaciones no se
// sabe cuánto llovió. El mapa, la ficha y la lista muestran lo mismo y se seleccionan juntos.

const RM_SMOOTH = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
const RM_MODE_KEY = "observatorio-piura:lluvia-periodo";
// Filas de la lista antes de «Ver las N estaciones».
const RM_ROWS = 10;
// Intensidad de una hora (AEMET) → paso de la misma escala de la calificación del día.
const RM_INTENSITY_CLS = { "débil": "rc0", moderada: "rc1", fuerte: "rc2", "muy fuerte": "rc3", torrencial: "rc3" };
// Las estaciones automáticas de la lluvia por hora (rain_stations en stations.yml) están en la parte alta de cada río:
// si SENAMHI no publicó su distrito en la lista del día, van a la zona alta de su cuenca.
const RM_BASIN_ZONE = { PIURA: "piura-alto", CHIRA: "chira-alto" };
// En px: lado del ícono en «Todo» con el mapa angosto (menos de RM_WIDE px) y dentro de una zona o con el mapa ancho.
const RM_ICON = { all: 24, zone: 28 };
const RM_WIDE = 500;
// En px: las estaciones a menos de RM_NEAR (casi el mismo lugar: Chulucanas 105070 y 472F6540 están a 2 m) se abren
// en un círculo, a RM_GAP una de otra, para que se vea y se pueda tocar cada una.
const RM_NEAR = 8;
const RM_GAP = 18;
// Números en «Todo»: los de las RM_TOP estaciones con más lluvia (y el de la elegida).
const RM_TOP = 5;
// Una zona se acerca, como mucho, RM_MAX_ZOOM veces más que «Todo».
const RM_MAX_ZOOM = 3;
// Duración del acercamiento, en ms (sin animación con prefers-reduced-motion).
const RM_ANIM = 350;
// En px: distancia del nombre de un pueblo a su punto, fuera del ícono de una estación en el pueblo.
const RM_TOWN_DX = 15;
// En grados (unos 300 m): estaciones a menos de esto son el mismo lugar en el mapa de la red.
const RM_SITE = 0.003;
// En px (D60): margen interno del mapa. Entre el borde y el ícono de la estación más alejada quedan RM_EDGE px, y ningún
// número ni nombre de pueblo se acerca más que eso al borde.
const RM_EDGE = 16;
// El mapa no pasa del 85 % del alto de la ventana (sin desplazamiento propio): si no cabe, se angosta y va centrado.
const RM_MAX_VH = 0.85;

Object.assign(state, { rainMode: null, rainSel: null, rainAll: false, rainView: null, rainZone: "all", rainQ: "", rainHash: false });

// ---------- Íconos ----------
//
// Lluvia medida, no pronóstico: siempre con gotas si llovió (una nube sin gotas o un sol se leen como pronóstico). La
// forma dice la categoría y el número dice la cantidad (Bertin); el color, la escala azul --rc0 a --rc3, solo refuerza
// (WCAG 1.4.1) y cada ícono lleva su palabra en la leyenda (OMM TD-1080 §5.10). Color y pictograma juntos toleran bien
// que los íconos se tapen en parte (Korpi y otros, 2013). Un borde del color del mapa los separa entre sí.
// Por paso: gotas (centro x), relleno, borde y grosor del borde.
const RI_CLOUD = "M7.25 16.2H20.25A4.5 4.5 0 1 0 18.62 7.51A5.5 5.5 0 0 0 7.77 8.23A4 4 0 1 0 7.25 16.2Z";
const RI_LOOKS = {
  // Llovió, sin calificación / débil: nube de silueta, relleno claro y 1 gota.
  rc0: { drops: [14], fill: "var(--n-bg)", drop: "var(--rc2)", edge: "var(--rc2)", w: 1.6 },
  // Lluvioso / moderada: nube rellena, 2 gotas.
  rc1: { drops: [10.5, 17.5], fill: "var(--rc1)", drop: "var(--rc1)", edge: "var(--ink)", w: 1.1 },
  // Muy lluvioso / fuerte: nube rellena, 3 gotas.
  rc2: { drops: [8, 14, 20], fill: "var(--rc2)", drop: "var(--rc2)", edge: "var(--ink)", w: 1.1 },
  // Extremadamente lluvioso / muy fuerte o torrencial: el paso más intenso de la escala, 3 gotas y borde grueso.
  rc3: { drops: [8, 14, 20], fill: "var(--rc3)", drop: "var(--rc3)", edge: "var(--ink)", w: 2.4 },
};
const riDrop = (x) => `M${x} 18.8c1.3 1.7 2.1 3 2.1 4a2.1 2.1 0 0 1-4.2 0c0-1 .8-2.3 2.1-4Z`;

// Los íconos como <symbol> (se arman aquí: la página no los descarga). HTML.
function rainIconSymbols() {
  const clouds = Object.entries(RI_LOOKS).map(([look, l]) => {
    const drops = l.drops.map(riDrop).join("");
    return `<symbol id="ri-${look}" viewBox="0 0 28 28"><g style="fill:var(--map-land);stroke:var(--map-land);stroke-width:${l.w + 3};stroke-linejoin:round"><path d="${RI_CLOUD}"/><path d="${drops}"/></g>`
      + `<path d="${RI_CLOUD}" style="fill:${l.fill};stroke:${l.edge};stroke-width:${l.w};stroke-linejoin:round"/>`
      + `<path class="ri-drops" d="${drops}" style="fill:${l.drop};stroke:${l.edge};stroke-width:${look === "rc0" ? 0 : 1}"/></symbol>`;
  }).join("");
  // No llovió: círculo chico hueco con «0», sin nube. Sin dato reciente: círculo punteado con una raya.
  const ring = (dash) => `<circle cx="14" cy="14" r="7.5" style="fill:var(--map-land);stroke:var(--s-none-edge);stroke-width:1.5${dash ? ";stroke-dasharray:2.6 2" : ""}"/>`;
  const zero = `<symbol id="ri-zero" viewBox="0 0 28 28">${ring(false)}<text x="14" y="17.6" text-anchor="middle" style="font:700 10px var(--font);fill:var(--ink-2)">0</text></symbol>`;
  const none = `<symbol id="ri-none" viewBox="0 0 28 28">${ring(true)}<path d="M10.5 14h7" style="stroke:var(--s-none-edge);stroke-width:2;stroke-linecap:round"/></symbol>`;
  return `<svg class="sprite" aria-hidden="true" focusable="false">${clouds}${zero}${none}</svg>`;
}

// Ícono de una estación por su paso (look de rainViews: «rc0» a «rc3», «zero» o «none»). HTML.
function rainIcon(look, cls = "") {
  return `<svg class="ri${cls ? ` ${cls}` : ""}" aria-hidden="true" focusable="false"><use href="#ri-${look}"/></svg>`;
}

// ---------- Ubicación y encuadre ----------

// Ubicación de las estaciones, {código: [latitud, longitud, altitud]}: rain_geo.json, insertado al armar el sitio.
function rainGeo() {
  try {
    return JSON.parse($("rain-geo").textContent) || {};
  } catch (_) {
    return {};
  }
}

// La red de estaciones (rain-net, insertado al armar el sitio): {hourly: [códigos], daily: [códigos]}.
function rainNet() {
  try {
    const net = JSON.parse($("rain-net").textContent) || {};
    return { hourly: net.hourly || [], daily: net.daily || [] };
  } catch (_) {
    return { hourly: [], daily: [] };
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

const round1 = (v) => Math.round(v * 10) / 10;

// Recuadro [oeste, sur, este, norte] en grados → [x, y, ancho, alto] en unidades del dibujo.
function bboxToMap(b, f) {
  const [x0, y0] = toMap(b[3], b[0], f), [x1, y1] = toMap(b[1], b[2], f);
  return [x0, y0, x1 - x0, y1 - y0];
}

// El recuadro más chico con forma ancho / alto = ratio que contiene a b, con su mismo centro.
function withRatio(b, ratio) {
  let [x, y, w, h] = b;
  if (w / h < ratio) { const w2 = h * ratio; x -= (w2 - w) / 2; w = w2; }
  else { const h2 = w / ratio; y -= (h2 - h) / 2; h = h2; }
  return [x, y, w, h];
}

// Encuadre de «Todo»: fijo, el de rain_zones.yml (todo el departamento: las estaciones de la temporada y los pueblos
// rotulados, con margen), no el de las estaciones que publicaron ese día (Apple: incluir el contexto; OMM: el mismo
// mapa cada día). Sin él, el dibujo entero (bounds). Devuelve [x, y, ancho, alto] en unidades del dibujo.
function allView(cfg, f, bounds) {
  const b = cfg.all && cfg.all.bbox;
  return (Array.isArray(b) && b.length === 4 ? bboxToMap(b, f) : bounds.slice()).map(round1);
}

// Vista de una zona: su recuadro (bbox de rain_zones.yml) con la forma del mapa, la de «Todo», y como mucho
// RM_MAX_ZOOM veces más cerca que «Todo» (una zona chica no llena la pantalla con dos estaciones).
function zoneView(bbox, all, f, maxZoom = RM_MAX_ZOOM) {
  const ratio = all[2] / all[3];
  let [x, y, w, h] = withRatio(bboxToMap(bbox, f), ratio);
  const minW = all[2] / maxZoom;
  if (w < minW) { x -= (minW - w) / 2; y -= (minW / ratio - h) / 2; w = minW; h = minW / ratio; }
  return [x, y, w, h].map(round1);
}

// ¿El lugar p cae dentro de la vista? En unidades del dibujo.
const inView = (p, view, f) => { const [x, y] = toMap(p.lat, p.lon, f); return x >= view[0] && y >= view[1] && x <= view[0] + view[2] && y <= view[1] + view[3]; };

// Puntos que caen casi en el mismo lugar (a menos de near px) se abren en un círculo pequeño alrededor de su centro, a
// gap px uno de otro, para que se vea y se pueda tocar cada uno. dots: [{x, y}] en px. Devuelve las posiciones nuevas,
// en el mismo orden.
function spreadDots(dots, gap, near = gap) {
  const groups = [];
  dots.forEach((d, i) => {
    const g = groups.find((members) => members.some((j) => Math.hypot(dots[j].x - d.x, dots[j].y - d.y) < near));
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

// Milímetros junto a cada ícono: primero el de más lluvia; cada uno a la derecha, a la izquierda, arriba o abajo de su
// ícono (a r px de su centro) o, si no, en diagonal, donde no pise otro valor ni otro ícono (ni lo que va en blocked),
// no se salga del mapa y quede más cerca de su ícono que de cualquier otro (centers: los centros de todos), para que no
// parezca de otra estación. Los choques se miden con la caja de las cifras, sin el aire de la línea (inkBox). Si no
// cabe en ningún lado no se muestra (el dato está en la ficha y en la lista), salvo un valor que debe ir (must: los 5
// mayores en «Todo» y el de la estación elegida): ese va donde no pise otro valor ni lo que va en hard (los nombres de
// los pueblos), aunque tape en parte otro ícono. items: [{x, y, w, h, must}] en px, en orden; blocked y hard: cajas
// [x0, y0, x1, y1]; size: [ancho, alto] del mapa; r: distancia del valor al centro de su ícono (un item puede traer
// la suya: la estación elegida, fuera de su anillo); edge: px que deja libres junto a cada borde. Devuelve, por item, su
// caja o null.
function placeValues(items, blocked, size, centers = [], r = RM_ICON.zone / 2 + 2, hard = [], edge = 2) {
  const taken = [];
  return items.map(({ x, y, w, h, must, r: own }) => {
    const r1 = own || r, d = r1 * 0.85;
    const spots = [[x + r1, y - h / 2], [x - r1 - w, y - h / 2], [x - w / 2, y - r1 - h], [x - w / 2, y + r1],
      [x + d, y - d - h], [x + d, y + d], [x - d - w, y - d - h], [x - d - w, y + d]]
      .map(([bx, by]) => [bx, by, bx + w, by + h])
      .filter((b) => b[0] >= edge && b[1] >= edge && b[2] <= size[0] - edge && b[3] <= size[1] - edge);
    const clear = (b, list) => !list.some((o) => boxHit(inkBox(b), o));
    const mine = (b) => {
      const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, own = Math.hypot(cx - x, cy - y);
      return !centers.some(([ox, oy]) => Math.hypot(cx - ox, cy - oy) < own - 0.5);
    };
    const b = spots.find((s) => clear(s, taken) && clear(s, hard) && clear(s, blocked) && mine(s))
      || (must ? spots.find((s) => clear(s, taken) && clear(s, hard)) || null : null);
    if (b) taken.push(inkBox(b));
    return b;
  });
}

// Estaciones con número en «Todo»: las n de más lluvia (con lugar y más de 0 mm) y la elegida. Devuelve sus códigos.
function topValues(entries, n = RM_TOP, sel = null) {
  const wet = entries.filter((e) => e.place && e.value > 0).sort((a, b) => b.value - a.value);
  const out = new Set(wet.slice(0, n).map((e) => e.code));
  if (sel && wet.some((e) => e.code === sel)) out.add(sel);
  return out;
}

// ---------- La red: ¿dónde se mide la lluvia? ----------

// Estaciones de la red, cada lugar una vez: las de la lluvia de cada hora (cuadrados) y las que dieron el total del día
// en la temporada o en la lista de hoy, si tienen ubicación (círculos). Una del día en el mismo lugar que una de cada hora
// no se repite: Chulucanas 105070 y 472F6540 están a 2 m, y SENAMHI publica algunas con dos códigos. net: rainNet();
// list: rainDayList(data) o null. Devuelve {hourly: [lugar], daily: [lugar], today: estaciones de la lista o null}.
function rainNetwork(net, geo, list) {
  const same = (a, b) => Math.abs(a.lat - b.lat) < RM_SITE && Math.abs(a.lon - b.lon) < RM_SITE;
  const hourly = [];
  for (const p of net.hourly.map((c) => placeOf(c, geo)).filter(Boolean)) if (!hourly.some((h) => same(h, p))) hourly.push(p);
  const daily = [];
  for (const code of [...net.daily, ...(list ? list.unique.map((s) => String(s.code)) : [])]) {
    const p = placeOf(code, geo);
    if (p && !hourly.some((h) => same(h, p)) && !daily.some((d) => same(d, p))) daily.push(p);
  }
  return { hourly, daily, today: list ? list.unique.length : null };
}

// «SENAMHI mide la lluvia en estaciones. Ocho, en la parte alta y media de los ríos, dan la lluvia de cada hora (■).
// Otras 38 dan solo el total del día (●). No todas lo publican cada día: el total del 9 dic llegó de 12. Entre una
// estación y otra no se sabe cuánto llovió.» HTML.
function rainNetHtml(n, list) {
  const sq = `<span class="rn-sq" aria-hidden="true"></span>`, ci = `<span class="rn-ci" aria-hidden="true"></span>`;
  const count = (k) => capitalize(COUNT_WORD[k] || String(k));
  const parts = ["SENAMHI mide la lluvia en estaciones."];
  if (n.hourly.length) parts.push(`${n.hourly.length === 1 ? "Una" : count(n.hourly.length)}, en la parte alta y media de los ríos, ${n.hourly.length === 1 ? "da" : "dan"} la lluvia de cada hora (${sq}).`);
  if (n.daily.length) parts.push(`${n.hourly.length ? `Otra${n.daily.length === 1 ? "" : "s"} ${COUNT_WORD[n.daily.length] || n.daily.length} ${n.daily.length === 1 ? "da" : "dan"} solo` : `${count(n.daily.length)} dan`} el total del día (${ci}).`);
  if (list) parts.push(`No todas lo publican cada día: el total del ${dateLabel(list.day.date)} llegó de ${stationCount(n.today)}.`);
  parts.push("Entre una estación y otra no se sabe cuánto llovió.");
  return `<p>${parts.join(" ")}</p>`;
}

// ---------- Vistas, textos, leyenda, ficha y lista ----------

// Las dos vistas del mapa, cada una con sus estaciones de mayor a menor. Cada estación: código, nombre, distrito, cómo
// distinguirla de otra del mismo nombre (id), zona, mm, si el dato está al día, cómo se dibuja (look: «rc0» a «rc3»,
// «zero» si no llovió, «none» sin dato reciente), su calificación (c) o intensidad (word), su lugar y el dato original.
// list: rainDayList(data); cfg: rainZones(); geo: rainGeo().
function rainViews(data, list, cfg, geo) {
  const nice = nameFixer(cfg.names);
  const other = { id: "otras", title: cfg.other.title || "Otras estaciones", meaning: cfg.other.meaning || "" };
  const unique = list ? list.unique : [];
  const repeated = rainRepeated(unique, nice);
  const automatic = rainAutomatic(data, unique, geo);
  const nth = rainTwins(unique, nice, repeated, geo);
  const dayRows = unique.map((s) => {
    const l = rainLabel(s, nice, repeated, automatic, nth);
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

// Texto de las dos pestañas de periodo y la línea que va debajo: periodo (name), fecha u hora de corte (when), los dos
// juntos (title), cuántas estaciones (sub) y la línea. ok: hay algo que mostrar.
function rainModes(data, list, views) {
  const byDay = { ok: !!list, name: "Total del día", when: "", title: "Total del día", sub: "sin datos", line: "" };
  if (list) {
    // En el botón, el día con su nombre relativo («ayer, 14 dic»); en la línea de abajo, la fecha (D60).
    const when = relDay(list.day.date);
    const n = views.day.length, away = views.day.filter((e) => !e.place).length;
    byDay.when = when;
    byDay.title = `Total del día · ${when}`;
    byDay.sub = stationCount(n);
    byDay.line = `Total del ${dateLabel(list.day.date)} según SENAMHI · ${stationCount(n)}${away ? ` (${away === 1 ? "1 sin ubicación está" : `${away} sin ubicación están`} solo en la lista)` : ""}`;
  }
  const rows = views.hour, fresh = rows.filter((e) => e.fresh);
  const byHour = { ok: rows.length > 0, name: "Última hora", when: "", title: "Última hora", sub: "sin datos", line: "" };
  const where = `${rows.length === 1 ? "estación automática" : "estaciones automáticas"} de la sierra`;
  if (fresh.length) {
    const hs = [...new Set(fresh.map((e) => hour(e.raw.time_local)))].sort();
    const last = hs[hs.length - 1];
    byHour.when = last;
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

// ---------- Buscador, mapa sin lluvia y enlace a una zona (D60) ----------

// ¿La estación coincide con lo que se busca? Por su nombre o el de su distrito, sin tildes ni mayúsculas: «chulu» encuentra
// Chulucanas; «catacaos», las estaciones de ese distrito. Lo vacío coincide con todas.
function rainMatches(e, q) {
  const k = plain(q);
  return !k || plain(e.name).includes(k) || plain(e.district).includes(k);
}

// Las estaciones del periodo que muestran el mapa y la lista: todas o las que coinciden con lo buscado.
function rainEntries(v = state.rainView, mode = state.rainMode, q = state.rainQ) {
  return v.views[mode].filter((e) => rainMatches(e, q));
}

// Lo que dice el buscador bajo el campo: cuántas coinciden o que ninguna. "" sin búsqueda.
function rainFindText(n, total, q) {
  if (!plain(q)) return "";
  if (!n) return `Ninguna de las ${total} estaciones de este periodo se llama así ni está en un distrito con ese nombre.`;
  return n === 1 ? `1 de las ${total} estaciones coincide.` : `${n} de las ${total} estaciones coinciden.`;
}

// Rótulo sobre el mapa cuando ninguna estación con dato tiene lluvia en el periodo: «Sin lluvia en la última hora en
// estas 8 estaciones» (solo cuentan las de dato reciente) o «Sin lluvia ayer, 14 dic, en estas 32 estaciones». "" si
// alguna tiene lluvia o no hay ninguna con dato.
function rainCalmText(mode, entries, list) {
  const known = entries.filter((e) => e.fresh && typeof e.value === "number");
  if (!known.length || known.some((e) => e.value > 0)) return "";
  const n = known.length === 1 ? "esta estación" : `estas ${known.length} estaciones`;
  if (mode === "hour") return `Sin lluvia en la última hora en ${n}`;
  const rel = list ? relDay(list.day.date) : "";
  return `Sin lluvia ${/^(hoy|ayer)/.test(rel) ? `${rel},` : rel ? `el ${rel},` : "en el día"} en ${n}`;
}

// lluvia.html#zona={id} abre el mapa en esa zona (los id de rain_zones.yml), para el enlace de «Mi zona». null si el
// enlace no lo pide.
function zoneFromHash(hash) {
  const m = /^#zona=([\w-]+)$/.exec(String(hash || ""));
  return m ? m[1] : null;
}

// Nombre accesible de un ícono: «Chulucanas, 28,9 mm, día extremadamente lluvioso».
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

// Leyenda fija bajo el mapa, una por periodo: cada ícono con su palabra, de menos a más. HTML.
function rainKeyHtml(mode) {
  const item = (look, text) => `<li>${rainIcon(look)}<span>${text}</span></li>`;
  const tail = "Es lluvia medida, no un pronóstico.";
  if (mode === "day") {
    return `<ul class="rm-key" aria-label="Leyenda del mapa">${item("zero", "No llovió")}${RAIN_CLASSES.map((c) => item(c.cls, c.level ? classShort(c) : "Llovió, sin calificación")).join("")}</ul>
      <p class="rm-key-note">Calificación de SENAMHI para cada estación. El número: milímetros de todo el día (en «Todo», los ${RM_TOP} mayores). ${tail}</p>`;
  }
  const steps = [["rc0", ["débil"]], ["rc1", ["moderada"]], ["rc2", ["fuerte"]], ["rc3", ["muy fuerte", "torrencial"]]];
  const text = (words) => `${capitalize(words.join(" o "))}: ${words.length > 1 ? intensityRange(words[0]).replace(/ y hasta .*/, `${NBSP}mm`) : intensityRange(words[0])}`;
  return `<ul class="rm-key" aria-label="Leyenda del mapa">${item("zero", "No llovió")}${steps.map(([look, words]) => item(look, text(words))).join("")}${item("none", "Sin dato reciente")}</ul>
    <p class="rm-key-note">Lluvia en una hora, con la escala de AEMET. El número: milímetros de la última hora. ${tail}</p>`;
}

// «¿Cómo se lee?»: el significado de cada paso, en días de cada 100. HTML.
function rainHowHtml() {
  const classes = RAIN_CLASSES.slice().reverse().map((c) => `<li>${rainIcon(c.cls)}<span><strong>${c.label}:</strong> ${
    c.level ? `${rainClassMeaning(c)}.` : "menos que eso; puede ser poca lluvia o la común allí."}</span></li>`).join("");
  return `<p>Cada ícono es una estación de SENAMHI. La nube con gotas dice que llovió: más gotas y un azul más intenso, más lluvia para esa estación. No es un pronóstico. Entre dos estaciones no se sabe cuánto llovió: el mapa no rellena ese espacio. 1${NBSP}mm es 1 litro de agua por metro cuadrado.</p>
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
  const big = (look, value, note) => `<p class="rm-big">${rainIcon(look)}<strong>${value}</strong> <span>${note}</span></p>`;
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

// Lista de la vista: la versión en tabla del mapa, de mayor a menor. Cada fila es un botón que selecciona su estación.
// Se ven las 10 primeras y, si hay más, «Ver las N estaciones». El distrito, si no es el nombre de la estación (la
// cuenca de las estaciones por hora la dice su zona); la calificación, solo si SENAMHI la dio (como en D54, la falta
// de calificación la explica la leyenda). HTML.
function rainListHtml(entries, mode, sel, all) {
  return (all ? entries : entries.slice(0, RM_ROWS)).map((e) => {
    const r = e.raw;
    // El distrito va si no es el nombre (sin el número de las homónimas: «Chulucanas · estación 1» está en Chulucanas).
    const district = e.district && plain(e.district) !== plain(e.name.replace(/ · estación \d+$/, "")) ? e.district : "";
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
    return `<li><button type="button" class="rm-row" data-code="${esc(e.code)}" aria-pressed="${e.code === sel}">${rainIcon(e.look)}<span class="rm-name">${esc(e.name)}<span class="cell-note">${esc(note)}</span></span><span class="rm-val num">${value}</span>${word ? `<span class="rm-word">${esc(word)}</span>` : ""}</button></li>`;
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

// ---------- Mapas: dibujo, zonas y selección ----------

// frame: proyección del mapa base; bounds: su dibujo; info: el recuadro con información de «Todo» (rain_zones.yml); all:
// el encuadre de «Todo», con su margen (fitFrame); view: la vista actual; towns: los pueblos de siempre (rain_zones.yml);
// extra: otros rótulos de la portada (mapa-datos) que van solo dentro de una zona.
const rmap = { ready: false, frame: null, bounds: [0, 0, 400, 395], info: null, all: null, view: null, towns: [], extra: [], anim: 0, card: "" };
// Margen de la caja, en px: RM_EDGE más medio ícono.
const RM_PAD = RM_EDGE + RM_ICON.zone / 2;

// Rótulo de un pueblo: desplazamiento en px desde su punto según su anchor (start, a la derecha; end, a la izquierda;
// above, arriba) y la parte del ancho que va antes del punto (k).
function townLabel(t) {
  const a = t.anchor || "start";
  return a === "end" ? { dx: -RM_TOWN_DX, dy: 4, k: 1 } : a === "above" ? { dx: 0, dy: -RM_TOWN_DX + 2, k: 0.5 } : { dx: RM_TOWN_DX, dy: 4, k: 0 };
}

function setupRainMap(cfg) {
  if (rmap.ready) return;
  rmap.ready = true;
  rmap.frame = mapFrame($("basemap"));
  let info = {};
  try { info = JSON.parse($("mapa-datos").textContent); } catch (_) { /* sin rótulos de la portada */ }
  if (info.bounds) rmap.bounds = info.bounds;
  rmap.info = allView(cfg, rmap.frame, rmap.bounds);
  // Hasta medir la columna, el encuadre de un mapa de 700 px (lo usa el mapa chico de la red).
  rmap.all = fitFrame(rmap.info, 700, 0, RM_PAD).view;
  rmap.towns = (cfg.towns || []).map((t) => ({ ...t, cls: "lb-town", fixed: true, ...townLabel(t) }));
  // Dentro de una zona, más pueblos y los ríos de la portada (mapa-datos), donde quepan.
  const fixed = new Set(rmap.towns.map((t) => plain(t.name)));
  rmap.extra = (info.labels || []).filter((l) => (l[3] === "lb-town" && !fixed.has(plain(l[2]))) || l[3] === "lb-river")
    .map(([lat, lon, name, cls, dx, dy, anchor]) => ({ lat, lon, name, cls, dx, dy, k: anchor === "middle" ? 0.5 : anchor === "end" ? 1 : 0 }));
  document.body.insertAdjacentHTML("beforeend", rainIconSymbols());
  $("rm-map").style.aspectRatio = `${rmap.all[2]} / ${rmap.all[3]}`;
  $("rm-map").style.setProperty("--rm-pad", `${(100 * rmap.all[3] / rmap.all[2]).toFixed(2)}%`);
  setView(rmap.all);
  sizeRainMap();
  $("rm-zones").innerHTML = [{ id: "all", short: (cfg.all && cfg.all.title) || "Todo" }, ...cfg.zones.filter((z) => Array.isArray(z.bbox))]
    .map((z) => `<button type="button" data-zone="${esc(z.id)}" aria-pressed="${z.id === "all"}">${esc(z.short || z.title)}</button>`).join("");
  $("rm-zones").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-zone]");
    if (b) setRainZone(b.dataset.zone);
  });
  document.querySelectorAll("#rain-body [data-mode]").forEach((b) => b.addEventListener("click", () => setRainMode(b.dataset.mode, true)));
  // Tocar un ícono lo selecciona y, si la ficha quedó fuera de la pantalla, la acerca; tocar el mapa fuera de los
  // íconos quita la selección.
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
  // El buscador filtra el mapa y la lista; la estación elegida que deja de coincidir se suelta.
  const find = () => {
    if (state.rainQ === $("rm-q").value || !state.rainView) return;
    state.rainQ = $("rm-q").value;
    if (state.rainSel && !rainEntries().some((e) => e.code === state.rainSel)) state.rainSel = null;
    drawRainPoints();
    drawRainList();
    drawRainCard();
  };
  $("rm-q").addEventListener("input", find);
  $("rm-q").addEventListener("search", find);
  // Un enlace lluvia.html#zona={id} también funciona con la página abierta.
  window.addEventListener("hashchange", () => {
    const zone = zoneFromHash(location.hash);
    if (!zone || !state.rainView) return;
    setRainZone(zone);
    $("rain-body").scrollIntoView({ behavior: RM_SMOOTH, block: "start" });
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
  // La caja se vuelve a medir con el ancho de su columna y el alto de la ventana (el 85 % como máximo).
  let size = "";
  const relayout = () => {
    const key = `${$("rm-map").parentElement.clientWidth}x${innerHeight}`;
    if (key === size || !sizeRainMap()) return;
    size = key;
    if (!state.rainView) return;
    setView(state.rainZone === "all" ? rmap.all : zoneTarget(state.rainZone));
    layoutRainMap();
  };
  if (window.ResizeObserver) new ResizeObserver(relayout).observe($("rm-map").parentElement);
  window.addEventListener("resize", relayout);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => layoutRainMap());
  // En la computadora, la columna más corta (el mapa o la lista) acompaña el desplazamiento (comun.js).
  stickShorter(document.querySelector("#rain-body .rm-main"), document.querySelector("#rain-body .rm-side"));
  rainZoneShapes(cfg);
}

// Tamaño de la caja del mapa (fitFrame) con el ancho de su columna: false si todavía no tiene ancho (sección oculta).
function sizeRainMap() {
  const box = $("rm-map");
  const width = box.parentElement.clientWidth;
  if (!width) return false;
  const fit = fitFrame(rmap.info, width, Math.round(innerHeight * RM_MAX_VH), RM_PAD);
  box.style.width = fit.w < width - 1 ? `${Math.round(fit.w)}px` : "";
  box.style.height = `${Math.round(fit.h)}px`;
  rmap.all = fit.view;
  return true;
}

function setView(view) {
  rmap.view = view;
  $("basemap").setAttribute("viewBox", view.map((n) => round1(n)).join(" "));
}

// Vista de la zona id («all» o sin recuadro: «Todo»).
function zoneTarget(id) {
  const zone = state.rainView.cfg.zones.find((z) => z.id === id && Array.isArray(z.bbox));
  return zone ? zoneView(zone.bbox, rmap.all, rmap.frame) : rmap.all.slice();
}

// Lleva el mapa a una zona («all» = Todo), con un acercamiento suave salvo con prefers-reduced-motion.
function setRainZone(id, animate = true) {
  const zone = state.rainView.cfg.zones.find((z) => z.id === id && Array.isArray(z.bbox));
  state.rainZone = zone ? id : "all";
  document.querySelectorAll("#rm-zones [data-zone]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.zone === state.rainZone)));
  rainZoneHighlight();
  const to = zoneTarget(state.rainZone);
  const from = rmap.view;
  cancelAnimationFrame(rmap.anim);
  const over = $("rm-over");
  if (!animate || RM_SMOOTH === "auto" || !from) {
    over.classList.remove("moving");
    setView(to);
    layoutRainMap();
    return;
  }
  const t0 = performance.now();
  over.classList.add("moving");
  const step = (t) => {
    const k = Math.min(1, (t - t0) / RM_ANIM);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    setView(from.map((a, i) => a + (to[i] - a) * e));
    if (k < 1) {
      layoutRainMap(true);
      rmap.anim = requestAnimationFrame(step);
    } else {
      setView(to);
      over.classList.remove("moving");
      layoutRainMap();
    }
  };
  rmap.anim = requestAnimationFrame(step);
}

// Después de cerrar la ficha, el foco vuelve al ícono (o a la fila, si la estación no está en el mapa o en la vista).
function focusRain(code) {
  const sel = (root) => [...document.querySelectorAll(`${root} [data-code]`)].find((b) => b.dataset.code === code && !b.hidden);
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
  if (state.rainSel && !rainEntries(v, mode).some((e) => e.code === state.rainSel)) state.rainSel = null;
  document.querySelectorAll("#rain-body [data-mode]").forEach((b) => {
    const m = v.modes[b.dataset.mode];
    // En el celular angosto, la fecha u hora pasa a la segunda línea: «Total del día» / «ayer, 14 dic · 32 estaciones».
    const when = esc(m.when);
    b.innerHTML = `<span class="rm-seg-t">${esc(m.name)}${when ? `<span class="rm-wide"> · ${when}</span>` : ""}</span><span class="rm-seg-n">${when ? `<span class="rm-narrow">${when} · </span>` : ""}${esc(m.sub)}</span>`;
    b.disabled = !m.ok;
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  });
  $("rm-line").textContent = v.modes[mode].line;
  $("rm-key").innerHTML = rainKeyHtml(mode);
  drawRainPoints();
  drawRainList();
  drawRainCard();
}

// Íconos, milímetros y rótulos de pueblos de la vista. Los íconos van en el orden de la lista (el de más lluvia
// primero, para el teclado) y encima los de más lluvia.
function drawRainPoints() {
  const mode = state.rainMode;
  const shown = rainEntries().filter((e) => e.place);
  const label = (t, i, set) => `<span class="lb ${t.cls}${t.fixed ? " lb-fix" : ""}" data-t="${set}${i}" aria-hidden="true">${esc(t.name)}</span>${
    t.cls === "lb-town" ? `<span class="lb lb-dot" data-td="${set}${i}" aria-hidden="true"></span>` : ""}`;
  const towns = rmap.towns.map((t, i) => label(t, i, "f")).join("") + rmap.extra.map((t, i) => label(t, i, "x")).join("")
    + (rmap.zoneLabels || []).map((z, i) => `<span class="lb lb-zone" data-z="${i}" aria-hidden="true">${esc(z.name)}</span>`).join("");
  const values = shown.filter((e) => e.value > 0).map((e) => `<span class="rv" data-v="${esc(e.code)}" aria-hidden="true">${num(e.value, 1)}</span>`).join("");
  const points = shown.map((e, i) => {
    const name = esc(rainPointName(e, mode));
    return `<button type="button" class="rp${e.code === state.rainSel ? " sel" : ""}" data-code="${esc(e.code)}" aria-pressed="${e.code === state.rainSel}" aria-label="${name}" title="${name}" style="z-index:${shown.length - i + 1}">${rainIcon(e.look)}</button>`;
  }).join("");
  $("rm-over").innerHTML = towns + values + points;
  layoutRainMap();
}

// Ubica en px lo que va encima del mapa: con el ancho del mapa y la vista cambian la escala y los choques entre
// rótulos. quick: durante el acercamiento, solo los íconos (los números y los pueblos esperan al final).
function layoutRainMap(quick = false) {
  const v = state.rainView;
  const box = $("rm-map");
  const W = box.clientWidth, H = box.clientHeight;
  const view = rmap.view;
  if (!v || !view || !W || !H) return;
  // Como el dibujo (preserveAspectRatio «xMidYMid meet»): la escala que cabe y, si sobra, centrado.
  const s = Math.min(W / view[2], H / view[3]);
  const ox = (W - view[2] * s) / 2, oy = (H - view[3] * s) / 2;
  const px = (lat, lon) => {
    const [x, y] = toMap(lat, lon, rmap.frame);
    return [ox + (x - view[0]) * s, oy + (y - view[1]) * s];
  };
  const zoomed = state.rainZone !== "all";
  const searching = !!plain(state.rainQ);
  // En «Todo», el ícono chico si el mapa es angosto (celular).
  const size = zoomed || W >= RM_WIDE ? RM_ICON.zone : RM_ICON.all;
  box.style.setProperty("--ri", `${size}px`);
  const shown = rainEntries().filter((e) => e.place);
  const spots = spreadDots(shown.map((e) => { const [x, y] = px(e.place.lat, e.place.lon); return { x, y }; }), RM_GAP, RM_NEAR);
  const at = new Map(shown.map((e, i) => [e.code, spots[i]]));
  const visible = (p) => p.x > -size / 2 && p.y > -size / 2 && p.x < W + size / 2 && p.y < H + size / 2;
  const over = $("rm-over");
  const move = (el, x, y) => { el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
  over.querySelectorAll(".rp").forEach((b) => {
    const p = at.get(b.dataset.code);
    move(b, p.x, p.y);
    // Fuera de la vista no se ve ni se alcanza con el teclado.
    b.hidden = !visible(p);
  });
  if (quick) return;
  // Una zona sin estaciones en el periodo, o una búsqueda sin resultados, no quedan como un mapa vacío: se dice.
  const note = searching && !shown.length ? "Ninguna estación del mapa coincide con lo que busca."
    : zoomed && !shown.some((e) => visible(at.get(e.code))) ? emptyZoneText(state.rainMode, v.list) : "";
  if ($("rm-zone-note").textContent !== note) $("rm-zone-note").textContent = note;
  $("rm-zone-note").hidden = !note;
  // En «Todo» y sin búsqueda, si ninguna estación con dato tiene lluvia, un rótulo sobre el mar (D60).
  const calm = !zoomed && !searching ? rainCalmText(state.rainMode, v.views[state.rainMode], v.list) : "";
  if ($("rm-calm").textContent !== calm) $("rm-calm").textContent = calm;
  $("rm-calm").hidden = !calm;
  // Cada ícono ocupa su cuadrado.
  const r = size / 2;
  const icons = shown.map((e) => at.get(e.code)).filter(visible).map(({ x, y }) => [x - r, y - r, x + r, y + r]);
  // Nombres de los pueblos de siempre (con 4 px de aire): ningún número los tapa.
  const names = [];
  const place = (el, t) => {
    const [x, y] = px(t.lat, t.lon);
    const lx = x + t.dx, ly = y + t.dy, w = el.offsetWidth;
    return { x, y, b: [lx - t.k * w, ly - 12, lx + (1 - t.k) * w, ly + 4] };
  };
  const inside = (b) => b[0] >= RM_EDGE && b[1] >= RM_EDGE && b[2] <= W - RM_EDGE && b[3] <= H - RM_EDGE;
  const showLabel = (el, pos, ok) => {
    el.style.visibility = ok ? "" : "hidden";
    if (ok) move(el, pos.b[0], pos.b[1]);
    const dot = over.querySelector(`[data-td="${el.dataset.t}"]`);
    if (dot) { dot.style.visibility = ok ? "" : "hidden"; move(dot, pos.x, pos.y); }
  };
  // Los pueblos de siempre, primero. Nunca encima de un ícono con lluvia (D66): prueban su lado de siempre y, si choca,
  // ocho lugares alrededor de su punto, cerca y un poco más lejos (fuera del grupo de íconos); si ninguno está libre,
  // los mismos tapando solo un «0»; si tampoco, el nombre no va (en «Chulucanas», con tres estaciones juntas, tapaba los
  // íconos). Entre ellos se miden por la tinta de las letras (inkBox); los números
  // los esquivan con 4 px de aire: «46,3» pegado a «Piura» se leería como la lluvia de Piura.
  const inks = [];
  const tries = (t) => [t, ...[[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]].flatMap(([sx, sy]) => [RM_TOWN_DX, RM_TOWN_DX + 18].map((d) => ({
    ...t, dx: sx * d, dy: sy ? sy * (d + (sy > 0 ? 8 : -4)) + 4 : 4, k: sx > 0 ? 0 : sx < 0 ? 1 : 0.5 })))];
  // Los íconos con lluvia nunca se tapan; un «0» (no llovió), solo si el nombre no cabe en otro lado.
  const wetIcons = shown.filter((e) => e.value > 0).map((e) => at.get(e.code)).filter(visible).map(({ x, y }) => [x - r, y - r, x + r, y + r]);
  for (const el of over.querySelectorAll(".lb-fix")) {
    const t = rmap.towns[Number(el.dataset.t.slice(1))];
    let pos = null;
    for (const block of [icons, wetIcons]) {
      for (const c of tries(t)) {
        const p = place(el, c);
        if (inside(p.b) && !inks.some((o) => boxHit(inkBox(p.b), o)) && !block.some((o) => boxHit(inkBox(p.b), o))) { pos = p; break; }
      }
      if (pos) break;
    }
    showLabel(el, pos || place(el, t), !!pos);
    if (!pos) continue;
    inks.push(inkBox(pos.b));
    names.push([pos.b[0] - 4, pos.b[1] - 4, pos.b[2] + 4, pos.b[3] + 4]);
  }
  // Números: en «Todo», los RM_TOP mayores y el de la elegida (deben ir); dentro de una zona o con una búsqueda, todos
  // los que quepan.
  const top = topValues(shown, RM_TOP, state.rainSel);
  const values = [...over.querySelectorAll(".rv")];
  const want = values.map((el) => {
    const code = el.dataset.v, p = at.get(code);
    return { el, p, show: visible(p) && (zoomed || searching || top.has(code)), must: code === state.rainSel || (!zoomed && top.has(code)) };
  });
  const asked = want.filter((w) => w.show);
  const centers = spots.filter(visible).map((p) => [p.x, p.y]);
  const ring = r + 9; // la estación elegida lleva un anillo de r + 6 px y su borde
  const boxes = placeValues(asked.map(({ el, p, must }) => ({ x: p.x, y: p.y, w: el.offsetWidth, h: 16, must, r: el.dataset.v === state.rainSel ? ring : 0 })), icons, [W, H], centers, r + 2, names, RM_EDGE);
  const taken = [...icons, ...names];
  want.forEach((w) => { w.el.style.visibility = "hidden"; });
  asked.forEach((w, i) => {
    if (!boxes[i]) return;
    w.el.style.visibility = "";
    move(w.el, boxes[i][0], boxes[i][1]);
    taken.push(boxes[i]);
  });
  // En «Todo», el nombre de cada zona (D66) cerca de su centro, solo donde no tapa un ícono, un número ni otro rótulo.
  for (const el of over.querySelectorAll(".lb-zone")) {
    const z = rmap.zoneLabels[Number(el.dataset.z)];
    let ok = false;
    if (z && !zoomed && !searching) {
      const [x, y] = px(z.lat, z.lon), w = el.offsetWidth;
      for (const [dx, dy] of [[0, 0], [0, -24], [0, 24], [-40, 0], [40, 0], [0, -48], [0, 48]]) {
        const b = [x + dx - w / 2, y + dy - 8, x + dx + w / 2, y + dy + 8];
        if (!inside(b) || taken.some((o) => boxHit([b[0] - 4, b[1] - 4, b[2] + 4, b[3] + 4], o))) continue;
        move(el, b[0], b[1]);
        taken.push(b);
        ok = true;
        break;
      }
    }
    el.style.visibility = ok ? "" : "hidden";
  }
  // Dentro de una zona, los demás pueblos y los ríos, solo donde no tapan un ícono, un número ni otro rótulo.
  for (const el of over.querySelectorAll(".lb:not(.lb-fix):not(.lb-dot):not(.lb-zone)")) {
    const pos = place(el, rmap.extra[Number(el.dataset.t.slice(1))]);
    const ok = zoomed && inside(pos.b) && !taken.some((o) => boxHit([pos.b[0] - 4, pos.b[1] - 4, pos.b[2] + 4, pos.b[3] + 4], o));
    showLabel(el, pos, ok);
    if (ok) taken.push(pos.b);
  }
}

// «SENAMHI no publicó el total del 9 dic de ninguna estación de esta zona.» o, en la última hora, que en la zona no hay
// estaciones de la lluvia de cada hora (están en la parte alta y media de los ríos).
function emptyZoneText(mode, list) {
  return mode === "day" && list ? `SENAMHI no publicó el total del ${dateLabel(list.day.date)} de ninguna estación de esta zona.`
    : "En esta zona no hay estaciones de la lluvia de cada hora: están en la parte alta y media de los ríos.";
}

// Mapa chico y fijo de la red: el mapa base de la página (copiado, sin otra descarga) con «Todo» como encuadre, un
// cuadrado por estación de la lluvia de cada hora y un círculo por estación del total del día, y algunos pueblos.
function drawRainNet(n) {
  const box = $("rnet-map"), view = rmap.all;
  if (!box.querySelector("svg")) {
    const svg = $("basemap").cloneNode(true);
    svg.removeAttribute("id");
    svg.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    svg.setAttribute("viewBox", view.join(" "));
    box.prepend(svg);
  }
  box.style.aspectRatio = `${view[2]} / ${view[3]}`;
  box.style.setProperty("--rm-pad", `${(100 * view[3] / view[2]).toFixed(2)}%`);
  const at = (lat, lon) => {
    const [x, y] = toMap(lat, lon, rmap.frame);
    return `left:${(100 * (x - view[0]) / view[2]).toFixed(2)}%;top:${(100 * (y - view[1]) / view[3]).toFixed(2)}%`;
  };
  const towns = rmap.towns.filter((t) => RN_TOWNS[t.name])
    .map((t) => `<span class="rn-t rn-${RN_TOWNS[t.name]}" style="${at(t.lat, t.lon)}">${esc(t.name)}</span>`).join("");
  $("rnet-over").innerHTML = n.daily.map((p) => `<span class="rn-ci" style="${at(p.lat, p.lon)}"></span>`).join("")
    + n.hourly.map((p) => `<span class="rn-sq" style="${at(p.lat, p.lon)}"></span>`).join("") + towns;
  box.setAttribute("aria-label", `Mapa de Piura con ${n.hourly.length === 1 ? "la estación que da" : `las ${n.hourly.length} estaciones que dan`} la lluvia de cada hora y ${n.daily.length === 1 ? "la que da" : `las ${n.daily.length} que dan`} solo el total del día`);
}
// Pueblos del mapa de la red y dónde va su nombre: es chico, solo algunos, lejos de las estaciones de la sierra.
const RN_TOWNS = { Piura: "end", Sullana: "end", Ayabaca: "above" };

// Lista de la vista. Con una búsqueda van todas las que coinciden, sin «Ver las N estaciones».
function drawRainList() {
  const v = state.rainView, mode = state.rainMode, entries = rainEntries();
  const searching = !!plain(state.rainQ);
  $("rm-q-n").textContent = rainFindText(entries.length, v.views[mode].length, state.rainQ);
  $("rm-list-h").hidden = searching && !entries.length;
  $("rm-list-h").textContent = entries.length === 1 ? `La estación${searching ? " que coincide" : ""}`
    : `Las ${entries.length} estaciones${searching ? " que coinciden" : ""}, de mayor a menor`;
  $("rm-list").innerHTML = rainListHtml(entries, mode, state.rainSel, state.rainAll || searching);
  const more = $("rm-more");
  more.hidden = searching || entries.length <= RM_ROWS;
  more.setAttribute("aria-expanded", String(state.rainAll));
  more.textContent = state.rainAll ? `Ver solo las ${RM_ROWS} primeras` : `Ver las ${entries.length} estaciones`;
  $("rm-list-note").hidden = !(mode === "day" && v.views.repeated);
}

// La ficha de la estación elegida, bajo el buscador; sin estación elegida, no se ve. Se reescribe solo si cambia: es una
// región aria-live y no debe anunciarse en cada actualización.
function drawRainCard() {
  const v = state.rainView;
  const e = state.rainSel && v.views[state.rainMode].find((x) => x.code === state.rainSel);
  const html = e ? rainCardHtml(e, state.rainMode, v) : "";
  $("rm-card").hidden = !e;
  if (rmap.card !== html) {
    rmap.card = html;
    $("rm-card").innerHTML = html;
  }
}

// Selecciona una estación (o ninguna, con null): anillo en su ícono, su número, su ficha y su fila resaltada. Desde la
// lista, lleva la vista al mapa (o a la ficha, si la estación no está en el mapa) y, si el mapa está en «Todo» o la
// estación queda fuera de la vista, lo acerca a la zona de la estación.
function selectRain(code, { fromList = false } = {}) {
  const entries = rainEntries();
  const i = entries.findIndex((e) => e.code === code);
  state.rainSel = i < 0 ? null : code;
  document.querySelectorAll("#rm-over .rp").forEach((b) => {
    const on = b.dataset.code === state.rainSel;
    b.classList.toggle("sel", on);
    b.setAttribute("aria-pressed", String(on));
  });
  if (i >= RM_ROWS && !state.rainAll && !plain(state.rainQ)) {
    state.rainAll = true;
    drawRainList();
  } else {
    document.querySelectorAll("#rm-list [data-code]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.code === state.rainSel)));
  }
  drawRainCard();
  const e = i >= 0 ? entries[i] : null;
  const zone = e && e.place && Array.isArray(e.zone.bbox) ? e.zone.id : "all";
  const away = e && e.place && (state.rainZone === "all" ? zone !== "all" : !inView(e.place, zoneTarget(state.rainZone), rmap.frame));
  if (fromList && away) setRainZone(zone);
  else layoutRainMap();
  if (fromList && e) {
    const target = e.place ? $("rm-map") : $("rm-card");
    const r = target.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) target.scrollIntoView({ behavior: RM_SMOOTH, block: "start" });
  }
}

// La red no depende del dato del día: se ve aunque latest.json no traiga lluvia o no se haya podido cargar.
function renderRainNet(list, cfg = rainZones(), geo = rainGeo()) {
  setupRainMap(cfg);
  const net = rainNetwork(rainNet(), geo, list);
  $("rnet-text").innerHTML = rainNetHtml(net, list);
  $("rain-net-sec").hidden = !(net.hourly.length || net.daily.length);
  if (!$("rain-net-sec").hidden) drawRainNet(net);
}

function renderRain(data) {
  const list = rainDayList(data);
  const cfg = rainZones();
  const geo = rainGeo();
  $("rain-verdict").innerHTML = rainVerdict(data, list, cfg);
  $("rain-verdict").hidden = false;
  const views = rainViews(data, list, cfg, geo);
  const modes = rainModes(data, list, views);
  $("rain-zones-sec").hidden = !list;
  if (list) {
    $("rz-h").textContent = `Por zona, el ${dateLabel(list.day.date)}`;
    $("rz-list").innerHTML = rainZoneLinesHtml(views.day, cfg, views.other);
  }
  $("rain-source").innerHTML = `${list ? rainDaySource(list.day, list.unique) : ""}
    <p class="small muted">La lluvia por hora es de las estaciones automáticas de SENAMHI, con datos provisionales. La lluvia de la sierra llega al río horas después (<a href="rio.html">cómo funciona el río</a>).</p>`;
  renderRainNet(list, cfg, geo);
  drawRainWeek(data, cfg);
  $("rain-body").hidden = !(modes.day.ok || modes.hour.ok);
  $("rm-how").hidden = $("rain-body").hidden;
  if ($("rain-body").hidden) return;
  if (!$("rm-how-body").childElementCount) $("rm-how-body").innerHTML = rainHowHtml();
  state.rainView = { list, cfg, views, modes };
  // El periodo que eligió el usuario (guardado en el teléfono), si tiene datos; si no, el día; si no, la última hora.
  let mode = state.rainMode;
  if (!mode) {
    try { mode = localStorage.getItem(RM_MODE_KEY); } catch (_) { mode = null; }
  }
  if (!modes[mode] || !modes[mode].ok) mode = modes.day.ok ? "day" : "hour";
  setRainMode(mode, false);
  // Con la primera carga, la zona que pide el enlace (lluvia.html#zona={id}) y el mapa a la vista.
  if (!state.rainHash) {
    state.rainHash = true;
    const zone = zoneFromHash(location.hash);
    if (zone) {
      setRainZone(zone, false);
      $("rain-body").scrollIntoView({ block: "start" });
    }
  }
}

// ---------- Zonas en el mapa (D66) ----------
// Cada zona de rain_zones.yml con sus distritos de INEI (geo/distritos.json, el de Mi zona): en el dibujo, un relleno
// muy tenue y su contorno; en «Todo», su nombre en versalitas donde no tape nada (layoutRainMap). La zona es el
// contexto; la estación, el dato. Con un filtro, su zona se marca y las demás se atenúan.

const RZ_GEO_URL = "geo/distritos.json";

// Distritos de una zona, por nombre sin espacios («Tambo Grande» en rain_zones.yml es «Tambogrande» en INEI; el
// archivo no dice la provincia). El Salitral de la lista es el de Sullana. El de Morropón no está en la lista (sus
// estaciones entran a la parte alta del Piura por código) pero se sombrea con ella (ZONE_EXTRA).
const ZONE_EXTRA = { "piura-alto": [["SALITRAL", "MORROPON"]] };
function zoneFeatures(zone, features) {
  const key = (t) => plain(t).replace(/\s+/g, "");
  const names = new Set((zone.districts || []).map(key));
  const extra = ZONE_EXTRA[zone.id] || [];
  return features.filter((f) => {
    const n = plain(f.properties.name), prov = plain(f.properties.province);
    if (extra.some(([a, b]) => a === n && b === prov)) return true;
    return names.has(key(n)) && !(n === "SALITRAL" && prov !== "SULLANA");
  });
}

// Tramos del contorno de unos anillos [[lon, lat], …]: los que no comparten dos de ellos (los distritos de INEI
// comparten sus vértices: un tramo entre dos distritos de la misma zona sale dos veces).
function zoneOutline(rings) {
  const key = (a, b) => [a, b].map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).sort().join("|");
  const count = new Map();
  for (const r of rings) for (let i = 1; i < r.length; i++) count.set(key(r[i - 1], r[i]), (count.get(key(r[i - 1], r[i])) || 0) + 1);
  const edges = [];
  for (const r of rings) for (let i = 1; i < r.length; i++) if (count.get(key(r[i - 1], r[i])) === 1) edges.push([r[i - 1], r[i]]);
  return edges;
}

// Centro de unos anillos, pesado por su área: dónde se prueba primero el nombre de la zona. [lon, lat].
function ringsCenter(rings) {
  let a = 0, cx = 0, cy = 0;
  for (const r of rings) {
    let ra = 0, rx = 0, ry = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const k = r[j][0] * r[i][1] - r[i][0] * r[j][1];
      ra += k;
      rx += (r[j][0] + r[i][0]) * k;
      ry += (r[j][1] + r[i][1]) * k;
    }
    if (!ra) continue;
    a += Math.abs(ra);
    cx += (rx / (3 * ra)) * Math.abs(ra);
    cy += (ry / (3 * ra)) * Math.abs(ra);
  }
  return a ? [cx / a, cy / a] : rings[0][0];
}

async function rainZoneShapes(cfg) {
  let geo;
  try {
    const res = await fetch(RZ_GEO_URL);
    if (!res.ok) throw new Error("HTTP " + res.status);
    geo = await res.json();
  } catch (err) {
    console.error(err);
    return;
  }
  const xy = ([lon, lat]) => toMap(lat, lon, rmap.frame).map((v) => v.toFixed(2)).join(" ");
  rmap.zoneLabels = [];
  const groups = cfg.zones.map((z, i) => {
    const rings = zoneFeatures(z, geo.features || []).flatMap((f) => (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]).map((p) => p[0]));
    if (!rings.length) return "";
    const [lon, lat] = Array.isArray(z.label) && z.label.length === 2 ? z.label : ringsCenter(rings);
    rmap.zoneLabels.push({ name: z.short || z.title, lon, lat });
    return `<g class="rz-shape rz-${i}" data-zone="${esc(z.id)}"><path class="rz-fill" d="${rings.map((r) => `M${r.map(xy).join("L")}Z`).join("")}"/>`
      + `<path class="rz-edge" d="${zoneOutline(rings).map(([a, b]) => `M${xy(a)}L${xy(b)}`).join("")}"/></g>`;
  }).join("");
  const land = $("basemap").querySelector(".mb-land");
  if (land) land.insertAdjacentHTML("afterend", `<g class="rz-shapes">${groups}</g>`);
  rainZoneHighlight();
  if (state.rainView) drawRainPoints();
}

function rainZoneHighlight() {
  const id = state.rainZone || "all";
  document.querySelectorAll("#basemap .rz-shape").forEach((g) => {
    g.classList.toggle("on", g.dataset.zone === id);
    g.classList.toggle("dim", id !== "all" && g.dataset.zone !== id);
  });
}

// ---------- Últimos 7 días (D66) ----------
// Lluvia de cada día por zona: una fila por zona y una celda por día, de 07:00 a 07:00. El número y el color son la
// mayor lluvia entre las estaciones de la zona; la nube del mapa, la calificación más alta de SENAMHI entre ellas. De
// data/rain_days.json (el archivo del pipeline, con la calificación y el distrito de cada estación) y, encima, la lista
// del día de latest.json.

const RW_URL = "data/rain_days.json";
const RW_DAYS = 7;
const RW_ORDER = ["piura-alto", "chira-alto", "ciudad-bajo-piura", "bajo-chira"];
// Color por milímetros, con cortes redondos del observatorio (solo para el color, no una calificación): SENAMHI califica
// solo algunas estaciones (el 10-dic, Lancones tuvo 102,9 mm sin calificación), así que el color no puede salir de ella.
const RW_BINS = [[5, "m1"], [20, "m2"], [50, "m3"], [Infinity, "m4"]];
// Una semana «sin lluvia relevante»: ninguna estación pasó de 1 mm en un día.
const RW_DRY_MM = 1;
const RW_WEEKDAY = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const rwState = { load: null, html: "", focus: null };

const rwBin = (mm) => (mm > 0 ? RW_BINS.find(([max]) => mm < max)[1] : "m0");
const rwKey = (code) => String(code).split("_").slice(0, 2).join("_");

function rwShift(iso, k) {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
}

// La semana: los 7 días seguidos hasta el último con dato; por día, { clave: { mm, level } }; y, por clave, el nombre y
// el distrito de la estación. null sin ningún dato.
function rainWeekData(archive, data) {
  const byDate = {};
  const places = { ...((archive && archive.places) || {}) };
  for (const d of (archive && archive.days) || []) {
    const day = (byDate[d.date] = {});
    for (const [k, mm] of Object.entries(d.stations || {})) if (typeof mm === "number") day[k] = { mm, level: (d.levels || {})[k] || 0 };
  }
  const rd = data && data.rain_day;
  if (rd && rd.date && Array.isArray(rd.stations)) {
    const day = byDate[rd.date] || (byDate[rd.date] = {});
    for (const s of rd.stations) {
      if (typeof s.value_mm !== "number") continue;
      const k = rwKey(s.code), c = rainClass(s), old = day[k];
      day[k] = { mm: old ? Math.max(old.mm, s.value_mm) : s.value_mm, level: Math.max(old ? old.level : 0, c ? c.level : 0) };
      places[k] = { name: s.name, district: s.district };
    }
  }
  const last = Object.keys(byDate).sort().pop();
  if (!last) return null;
  return { dates: Array.from({ length: RW_DAYS }, (_, i) => rwShift(last, i - RW_DAYS + 1)), byDate, places };
}

// Por zona y día: { date, n (estaciones con dato), wet, mm (el máximo), top (su estación), topLevel, level (la
// calificación más alta), best (su estación) }; n 0 si SENAMHI no publicó dato de ninguna.
function rainWeekCells(week, cfg = rainZones()) {
  const nice = nameFixer(cfg.names);
  const label = (k) => { const n = (week.places[k] || {}).name; return !n || unnamed(n) ? "una estación sin nombre" : nice(n); };
  return RW_ORDER.map((id) => cfg.zones.find((z) => z.id === id)).filter(Boolean).map((zone) => ({ zone, cells: week.dates.map((date) => {
    const st = Object.entries(week.byDate[date] || {})
      .filter(([k]) => zoneOf({ code: k, district: (week.places[k] || {}).district || "" }, cfg) === zone)
      .map(([k, v]) => ({ k, ...v }));
    if (!st.length) return { date, n: 0 };
    const top = st.reduce((a, s) => (s.mm > a.mm ? s : a));
    const wet = st.filter((s) => s.mm > 0);
    const level = Math.max(0, ...wet.map((s) => s.level));
    const best = level ? wet.filter((s) => s.level === level).sort((a, b) => b.mm - a.mm)[0] : null;
    return { date, n: st.length, wet: wet.length, mm: top.mm, top: label(top.k), topLevel: top.mm > 0 ? top.level : 0, level, best: best ? label(best.k) : "" };
  }) }));
}

const rwWhen = (iso) => `${RW_WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${dateLabel(iso)}`;
const rwClassWord = (level) => RAIN_CLASSES[level].label.replace(/^Día /, "").toLowerCase();

// Lo que dice una celda con el mouse o el teclado. Texto plano.
function rainWeekTip(zone, c) {
  const z = `${zone.short || zone.title} · ${rwWhen(c.date)}`;
  if (!c.n) return `${z}: SENAMHI no publicó dato de sus estaciones.`;
  const of = c.n === 1 ? "su estación" : `sus ${c.n} estaciones`;
  if (!(c.mm > 0)) return `${z}: no llovió en ${of}.`;
  return `${z}: máximo ${num(c.mm, 1)} mm en ${c.top}; llovió en ${c.wet} de ${c.n === 1 ? "1 estación" : `${c.n} estaciones`}.`
    + (c.level ? ` Calificación más alta de SENAMHI: ${rwClassWord(c.level)} (${c.best}).` : " Ninguna con calificación de SENAMHI.");
}

// La sección: la línea de lo más fuerte de la semana, la tabla, las leyendas y la nota; con una semana seca, una línea y
// la tabla plegada. HTML.
function rainWeekHtml(rows) {
  const dates = rows[0].cells.map((c) => c.date);
  const day = (iso) => new Date(`${iso}T12:00:00Z`);
  const head = dates.map((d) => `<th scope="col"><span>${RW_WEEKDAY[day(d).getUTCDay()]}</span>${day(d).getUTCDate()}</th>`).join("");
  // Un solo lugar del Tab en la tabla (la primera celda); las flechas recorren las demás (rainWeekKeys).
  const body = rows.map(({ zone, cells }, i) => `<tr><th scope="row">${esc(zone.short || zone.title)}</th>${cells.map((c, j) => {
    const tip = esc(rainWeekTip(zone, c));
    const at = `tabindex="${i || j ? -1 : 0}" data-tip="${tip}"`;
    if (!c.n) return `<td class="c nd" ${at}><span aria-hidden="true">–</span><span class="sr-only">sin dato</span></td>`;
    const cloud = c.level ? `${rainIcon(`rc${c.level}`, "rw-ri")}<span class="sr-only">, ${rwClassWord(c.level)} en alguna estación</span>` : "";
    return `<td class="c ${rwBin(c.mm)}" ${at}><span>${c.mm > 0 ? num(c.mm, 1) : "0"}</span>${cloud}</td>`;
  }).join("")}</tr>`).join("");
  const table = `<div class="rw-wrap"><table class="rw-table"><caption class="sr-only">Lluvia de cada día por zona, de 07:00 a 07:00: la mayor lluvia entre sus estaciones, en milímetros, y la calificación más alta de SENAMHI entre ellas</caption>`
    + `<thead><tr><th scope="col"><span class="sr-only">Zona</span></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`
    + `<ul class="rw-key" aria-label="Leyenda: milímetros"><li><i class="m0"></i>0 mm</li><li><i class="m1"></i>Menos de 5</li><li><i class="m2"></i>5 a 20</li><li><i class="m3"></i>20 a 50</li><li><i class="m4"></i>50 o más</li><li><i class="nd"></i>Sin dato</li></ul>`
    + `<ul class="rw-key" aria-label="Leyenda: calificación de SENAMHI">${[1, 2, 3].map((l) => `<li>${rainIcon(`rc${l}`, "rw-ri-k")}${capitalize(rwClassWord(l))}</li>`).join("")}<li class="muted">en alguna estación de la zona, según SENAMHI</li></ul>`
    + `<p class="bp-small rw-note">Lluvia de cada día, de 07:00 a 07:00, por zona: el número y el color son la mayor lluvia entre sus estaciones (mm); la nube, la calificación más alta de SENAMHI entre ellas, que compara cada estación con su propia historia (no califica todas). La lluvia de la sierra llega al río horas después (<a href="rio.html">cómo funciona el río</a>).</p>`;
  // La ficha de cada celda va fuera de la caja que se desliza: dentro, la cortaba en las filas de abajo.
  const tt = `<div class="rw-tt" id="rw-tt" role="tooltip" hidden></div>`;
  const all = rows.flatMap(({ zone, cells }) => cells.filter((c) => c.n).map((c) => ({ ...c, zone })));
  if (!all.length) return `<p class="muted">SENAMHI no publicó la lluvia diaria de estos días.</p>`;
  // Lo que se afirma de la semana, solo con los días que tienen dato: con alguno sin dato, se dice cuántos.
  const known = new Set(all.map((c) => c.date)).size;
  const span = known === RW_DAYS ? "los últimos 7 días" : `los ${known === 1 ? "único día" : `${known} días`} con dato de los últimos 7`;
  const peak = all.filter((c) => c.mm > 0).sort((a, b) => b.mm - a.mm)[0];
  if (!peak || peak.mm < RW_DRY_MM) {
    return `<p class="rw-dry">Sin lluvia relevante en ${span} en las ${rows.length === 4 ? "cuatro" : rows.length} zonas: ninguna estación pasó de ${RW_DRY_MM} mm en un día.</p>`
      + `<details class="rw-more"><summary>Ver el detalle por día<svg class="i s" aria-hidden="true" focusable="false"><use href="#i-chevron-down"/></svg></summary>${table}</details>${tt}`;
  }
  const lead = `Lo más fuerte ${known === RW_DAYS ? "de la semana" : `en ${span}`}: ${num(peak.mm, 1)} mm el ${dateLabel(peak.date)} en ${peak.top} (${peak.zone.short || peak.zone.title}${peak.topLevel ? `, ${RAIN_CLASSES[peak.topLevel].label.toLowerCase()} para esa estación según SENAMHI` : ""}).`;
  return `<p class="rw-lead">${esc(lead)}</p>${table}${tt}`;
}

// La ficha de una celda, debajo de ella (o arriba, si no cabe en la ventana) y dentro de la sección; null la oculta.
function rainWeekTipShow(cell) {
  const tt = $("rw-tt");
  if (!tt) return;
  document.querySelectorAll("#rain-week td[aria-describedby]").forEach((td) => td.removeAttribute("aria-describedby"));
  if (!cell) { tt.hidden = true; return; }
  tt.textContent = cell.dataset.tip;
  tt.hidden = false;
  cell.setAttribute("aria-describedby", "rw-tt");
  const box = $("rw-body").getBoundingClientRect(), r = cell.getBoundingClientRect();
  const w = tt.offsetWidth, h = tt.offsetHeight;
  const left = r.left - box.left + r.width / 2 - w / 2;
  tt.style.left = `${Math.max(0, Math.min(box.width - w, left))}px`;
  tt.style.top = `${r.bottom + 6 + h > innerHeight ? r.top - box.top - 6 - h : r.bottom - box.top + 6}px`;
}

// Flechas, Inicio y Fin dentro de la tabla: un solo lugar del Tab (WAI-ARIA, grilla de datos).
function rainWeekKeys(e) {
  const cell = e.target.closest("td.c");
  if (!cell) return;
  const rows = [...document.querySelectorAll("#rain-week tbody tr")].map((tr) => [...tr.querySelectorAll("td.c")]);
  const i = rows.findIndex((r) => r.includes(cell)), j = rows[i].indexOf(cell);
  const to = { ArrowLeft: [i, j - 1], ArrowRight: [i, j + 1], ArrowUp: [i - 1, j], ArrowDown: [i + 1, j], Home: [i, 0], End: [i, rows[i].length - 1] }[e.key];
  if (!to) return;
  e.preventDefault();
  const next = (rows[to[0]] || [])[to[1]];
  if (!next) return;
  cell.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
}

async function drawRainWeek(data, cfg) {
  const sec = $("rain-week");
  if (!rwState.listening) {
    rwState.listening = true;
    sec.addEventListener("pointerover", (e) => rainWeekTipShow(e.target.closest("td.c")));
    sec.addEventListener("focusin", (e) => rainWeekTipShow(e.target.closest("td.c")));
    sec.addEventListener("pointerleave", () => rainWeekTipShow(null));
    sec.addEventListener("focusout", (e) => { if (!sec.contains(e.relatedTarget)) rainWeekTipShow(null); });
    sec.addEventListener("keydown", rainWeekKeys);
  }
  // Una carga que falla se vuelve a intentar con la actualización siguiente (startData vuelve a dibujar).
  if (!rwState.load) {
    rwState.load = fetch(RW_URL, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
      .catch((err) => { console.error(err); rwState.load = null; return null; });
  }
  const week = rainWeekData(await rwState.load, data);
  const rows = week ? rainWeekCells(week, cfg) : [];
  sec.hidden = !rows.length;
  if (!rows.length) return;
  const html = rainWeekHtml(rows);
  if (rwState.html === html) return;
  // Al redibujar, el foco vuelve a la celda en que estaba (por su posición).
  const cells = () => [...sec.querySelectorAll("td.c")];
  const had = cells().indexOf(document.activeElement);
  $("rw-body").innerHTML = rwState.html = html;
  if (had >= 0 && cells()[had]) {
    cells().forEach((td, k) => { td.tabIndex = k === had ? 0 : -1; });
    cells()[had].focus({ preventScroll: true });
  }
  // En el celular la tabla se desliza: se abre en el último día, el de «Ayer».
  const wrap = sec.querySelector(".rw-wrap");
  if (wrap) wrap.scrollLeft = wrap.scrollWidth;
}

// ---------- Carga ----------

function renderRainPage(data, fromCache) {
  renderHeader(data, fromCache);
  $("rain-notice").innerHTML = rainNoticeHtml(data) + ravineNoticeHtml(data);
  renderRain(data);
}

// Sin datos ni copia guardada: la línea de la hora queda vacía y el recuadro de arriba lo dice.
function rainFailed() {
  document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; });
  $("stale").hidden = false;
  $("stale").innerHTML = `${icon("circle-alert")}<span>No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span>`;
  renderRainNet(null);
}

// Mientras llega el primer dato, la línea de la hora de la barra superior lo dice.
document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
startData({ render: renderRainPage, failed: rainFailed });
