// Mapa de lluvia con íconos (site/js/lluvia.js): un ícono por paso de la calificación o de la intensidad, «0» y «sin
// dato», los 5 números mayores en «Todo», el encuadre fijo de todo el departamento, los recuadros de las zonas y la red
// de «¿Dónde se mide la lluvia?».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const NB = " ";
const AHORA = "2026-12-10T21:20:00Z"; // 16:20 de Lima
const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");

// comun.js y lluvia.js con lo mínimo del navegador que lluvia.js toca al cargarse.
function cargarLluvia() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    innerHeight: 740,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(leer("../../site/js/lluvia.js"));
  return c;
}

// rain_geo.json como lo mete build_site.py en la página, y las estaciones de la temporada («daily»).
const GEO_DOC = JSON.parse(leer("../../pipeline/config/rain_geo.json"));
const GEO = Object.fromEntries(Object.entries(GEO_DOC.stations).map(([code, s]) => [code, [s.lat, s.lon, s.alt]]));
// Proyección y dibujo del mapa base (site/_inc/mapa-base.html).
const BASE = leer("../../site/_inc/mapa-base.html");
const FRAME = Object.fromEntries(["lon0", "lat0", "kx", "ky"].map((k) => [k, Number(BASE.match(new RegExp(`data-${k}="([^"]+)"`))[1])]));
const BOUNDS = JSON.parse(BASE.match(/id="mapa-datos">([^<]*)</)[1]).bounds;

// Lo que usan estas pruebas de rain_zones.yml: los recuadros (bbox) y los pueblos, leídos del texto.
const YML = leer("../../pipeline/config/rain_zones.yml");
const nums = (s) => s.split(",").map(Number);
const ZONAS = Object.fromEntries([...YML.matchAll(/^ {2}- id: (\S+)\n(?: {4}.*\n)*? {4}bbox: \[([^\]]+)\]/gm)].map((m) => [m[1], nums(m[2])]));
const CFG = {
  all: { title: "Todo", bbox: nums(YML.match(/^all:\n(?: {2}.*\n)*? {2}bbox: \[([^\]]+)\]/m)[1]) },
  towns: [...YML.matchAll(/^ {2}- \{name: ([^,]+), lat: ([-\d.]+), lon: ([-\d.]+), anchor: (\w+)\}/gm)].map((m) => ({ name: m[1], lat: Number(m[2]), lon: Number(m[3]), anchor: m[4] })),
  zones: Object.entries(ZONAS).map(([id, bbox]) => ({ id, title: id, meaning: "", bbox })),
  other: { title: "Otras estaciones", meaning: "", stations: [] },
  names: {},
};

test("los recuadros de rain_zones.yml se leen: Todo, cuatro zonas y ocho pueblos", () => {
  assert.equal(CFG.all.bbox.length, 4);
  assert.deepEqual(Object.keys(ZONAS), ["piura-alto", "ciudad-bajo-piura", "chira-alto", "bajo-chira"]);
  assert.deepEqual(CFG.towns.map((t) => t.name), ["Piura", "Sullana", "Paita", "Sechura", "Chulucanas", "Morropón", "Huancabamba", "Ayabaca"]);
});

test("un ícono por paso: 1, 2 y 3 gotas, el más intenso con borde grueso; la silueta clara solo sin calificación", () => {
  const c = cargarLluvia();
  const svg = c.run("rainIconSymbols()");
  const sym = (id) => svg.match(new RegExp(`<symbol id="ri-${id}"[^>]*>(.*?)</symbol>`))[1];
  const gotas = (id) => (sym(id).match(/<path class="ri-drops" d="([^"]+)"/)[1].match(/M/g) || []).length;
  assert.deepEqual(["rc0", "rc1", "rc2", "rc3"].map(gotas), [1, 2, 3, 3]);
  const borde = (id) => Number(sym(id).match(/<path d="[^"]+" style="fill:[^;]+;stroke:[^;]+;stroke-width:([\d.]+)/)[1]);
  assert.ok(borde("rc3") >= 2 * borde("rc2"), "el paso más intenso lleva borde grueso");
  // Relleno: la escala azul (solo refuerzo); sin calificación, relleno claro con borde azul.
  assert.match(sym("rc0"), /<path d="M7\.25[^"]+" style="fill:var\(--n-bg\);stroke:var\(--rc2\)/);
  for (const k of [1, 2, 3]) assert.match(sym(`rc${k}`), new RegExp(`style="fill:var\\(--rc${k}\\);stroke:var\\(--ink\\)`));
  // Siempre con gotas si llovió: ninguna nube sin gotas.
  for (const k of [0, 1, 2, 3]) assert.ok(gotas(`rc${k}`) >= 1);
  // El ícono en la página usa el símbolo del paso.
  assert.equal(c.run('rainIcon("rc2")'), '<svg class="ri" aria-hidden="true" focusable="false"><use href="#ri-rc2"/></svg>');
});

test("«0» y «sin dato»: círculo con 0 si no llovió, círculo punteado con raya sin dato reciente; ninguno lleva nube", () => {
  const c = cargarLluvia();
  const svg = c.run("rainIconSymbols()");
  const zero = svg.match(/<symbol id="ri-zero"[^>]*>(.*?)<\/symbol>/)[1];
  const none = svg.match(/<symbol id="ri-none"[^>]*>(.*?)<\/symbol>/)[1];
  assert.match(zero, /<circle [^>]*r="7\.5"/);
  assert.match(zero, />0<\/text>/);
  assert.doesNotMatch(zero, /stroke-dasharray/);
  assert.match(none, /stroke-dasharray/);
  assert.match(none, /<path d="M10\.5 14h7"/);
  assert.doesNotMatch(none, /<text/);
  for (const s of [zero, none]) assert.doesNotMatch(s, /M7\.25 16\.2/);
});

// Lluvia del día y de la última hora para probar el paso de cada estación.
function datos() {
  const day = (code, name, district, value_mm, level = 0) => ({ code, name, district, value_mm, extreme: level ? "x" : null, extreme_level: level || null });
  const now = (code, name, time_local, last_hour_mm) => ({ code, name, basin: "Piura", time_local, last_hour_mm, sum_24h_mm: null, hours_24h: 3, quality: "ok" });
  return {
    stale_after_minutes: 180,
    rain_day: {
      date: "2026-12-09", reporting: 8, source: "SENAMHI", fetched_at_utc: null,
      stations: [
        day("105070", "CHULUCANAS", "CHULUCANAS", 28.9, 3),
        day("105012", "BERNAL", "BERNAL", 20.1, 2),
        day("105063", "SAN MIGUEL", "CATACAOS", 12.0, 1),
        day("P-5.1947_-79.9711_MORROPON", "MORROPON", "MORROPON", 9.5),
        day("104058", "AYABACA", "AYABACA", 7.2),
        day("104019", "SAPILLICA", "SAPILLICA", 3.3),
        day("472761E6", "HUARMACA", "HUARMACA", 0),
        day("SPM00001", "NN", "NN", 40.0),
      ],
    },
    rain_now: [
      now("472F6540", "Chulucanas", "2026-12-10T16:00:00-05:00", 1.5),
      now("472761E6", "Huarmaca", "2026-12-10T16:00:00-05:00", 2.5),
      now("105145", "Santo Domingo", "2026-12-10T16:00:00-05:00", 16),
      now("472FB328", "Chalaco", "2026-12-10T16:00:00-05:00", 31),
      now("47E281B0", "Hualcuy (Ayabaca)", "2026-12-10T16:00:00-05:00", 61),
      now("472F86B2", "Canchaque", "2026-12-10T16:00:00-05:00", 0),
      now("472FF022", "Sapillica", "2026-12-10T07:00:00-05:00", 0.4),
    ],
  };
}

test("ícono por calificación (día) y por intensidad (hora), con su nombre accesible", () => {
  const c = cargarLluvia();
  const v = JSON.parse(c.with({ data: datos(), CFG, GEO }, `(() => {
    const v = rainViews(data, rainDayList(data), CFG, GEO);
    const plano = (mode) => v[mode].map((e) => [e.code, e.look, rainPointName(e, mode)]);
    return JSON.stringify({ day: plano("day"), hour: plano("hour") });
  })()`));
  // Día: calificación de SENAMHI → paso; 0 mm → «zero».
  assert.deepEqual(v.day.map(([code, look]) => [code, look]), [
    ["SPM00001", "rc0"], ["105070", "rc3"], ["105012", "rc2"], ["105063", "rc1"], ["P-5.1947_-79.9711_MORROPON", "rc0"],
    ["104058", "rc0"], ["104019", "rc0"], ["472761E6", "zero"],
  ]);
  assert.equal(v.day[1][2], `Chulucanas, 28,9${NB}mm, día extremadamente lluvioso`);
  assert.equal(v.day[7][2], "Huarmaca, no llovió");
  // Hora: débil, moderada, fuerte, muy fuerte y torrencial (AEMET); 0 mm → «zero»; dato viejo → «none».
  assert.deepEqual(v.hour.map(([code, look]) => [code, look]), [
    ["47E281B0", "rc3"], ["472FB328", "rc3"], ["105145", "rc2"], ["472761E6", "rc1"], ["472F6540", "rc0"], ["472F86B2", "zero"], ["472FF022", "none"],
  ]);
  assert.equal(v.hour[0][2], `Hualcuy (Ayabaca), 61,0${NB}mm en la hora hasta las 16:00, lluvia torrencial`);
  assert.equal(v.hour[6][2], "Sapillica, sin dato reciente");
  // La lista dice «—» sin dato reciente y usa el ícono de cada paso.
  const lista = c.with({ data: datos(), CFG, GEO }, "(() => { const v = rainViews(data, rainDayList(data), CFG, GEO); return rainListHtml(v.hour, 'hour', null, true); })()");
  assert.match(lista, /data-code="472FF022"[^>]*><svg class="ri"[^>]*><use href="#ri-none"\/><\/svg>.*<span class="rm-val num">—<\/span>/);
  assert.match(lista, /data-code="472F86B2"[^>]*><svg class="ri"[^>]*><use href="#ri-zero"\/>/);
});

test("en «Todo», solo los 5 números mayores con lugar, y el de la estación elegida", () => {
  const c = cargarLluvia();
  const e = (code, value, place = true) => ({ code, value, place: place ? { lat: -5, lon: -80 } : null });
  const entries = [e("a", 40, false), e("b", 30), e("c", 20), e("d", 15), e("e", 9), e("f", 7), e("g", 3), e("h", 0)];
  const top = (sel) => [...c.with({ entries, sel }, "topValues(entries, 5, sel)")].sort();
  // La de 40 mm no tiene lugar (va solo en la lista): entran las cinco siguientes.
  assert.deepEqual(top(null), ["b", "c", "d", "e", "f"]);
  // La elegida se suma; si no llovió allí, no tiene número.
  assert.deepEqual(top("g"), ["b", "c", "d", "e", "f", "g"]);
  assert.deepEqual(top("h"), ["b", "c", "d", "e", "f"]);
  // Con menos de cinco con lluvia, las que hay.
  assert.deepEqual([...c.with({ entries: entries.slice(5) }, "topValues(entries)")].sort(), ["f", "g"]);
});

test("un número que debe ir tapa en parte otro ícono antes que quedar fuera, pero nunca el nombre de un pueblo", () => {
  const c = cargarLluvia();
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const ink = (b) => [b[0] + 1, b[1] + 3, b[2] - 1, b[3] - 3];
  // Íconos en los ocho lugares alrededor del de (100, 100).
  const icons = [[100, 100], [130, 100], [70, 100], [100, 70], [100, 130], [125, 75], [125, 125], [75, 75], [75, 125]].map(([x, y]) => [x - 12, y - 12, x + 12, y + 12]);
  const item = { x: 100, y: 100, w: 26, h: 16 };
  assert.equal(c.with({ item, icons }, "placeValues([item], icons, [320, 200], [], 14)")[0], null);
  const forced = c.with({ item, icons }, "placeValues([{ ...item, must: true }], icons, [320, 200], [], 14)")[0];
  assert.ok(forced, "el número que debe ir se muestra");
  // Con el nombre de un pueblo a la derecha, va a otro lado.
  const town = [[114, 88, 160, 112]];
  const moved = c.with({ item, icons, town }, "placeValues([{ ...item, must: true }], icons, [320, 200], [], 14, town)")[0];
  assert.ok(moved && !hit(ink(moved), town[0]));
});

test("encuadre fijo de todo el departamento: no depende de las estaciones que publicaron ese día", () => {
  const c = cargarLluvia();
  const all = c.with({ CFG, FRAME, BOUNDS }, "allView(CFG, FRAME, BOUNDS)");
  const [x, y, w, h] = all;
  const dentro = (lat, lon, aire = 0) => {
    const [px, py] = c.with({ lat, lon, FRAME }, "toMap(lat, lon, FRAME)");
    return px >= x + aire && py >= y + aire && px <= x + w - aire && py <= y + h - aire;
  };
  // Todas las estaciones de la temporada con lugar y los ocho pueblos, adentro (D60: el recuadro no tiene margen; lo pone
  // el mapa en px, fitFrame) y alguna en cada borde: no sobra nada.
  const codes = GEO_DOC.daily.codes;
  assert.ok(codes.length >= 50);
  const pts = [];
  for (const code of codes) {
    const p = c.with({ code, GEO }, "placeOf(code, GEO)");
    if (p) { assert.ok(dentro(p.lat, p.lon, -0.2), `${code} fuera del encuadre`); pts.push(c.with({ p, FRAME }, "toMap(p.lat, p.lon, FRAME)")); }
  }
  for (const t of CFG.towns) { assert.ok(dentro(t.lat, t.lon, -0.2), t.name); pts.push(c.with({ t, FRAME }, "toMap(t.lat, t.lon, FRAME)")); }
  const near = (a, b) => Math.abs(a - b) < 0.6;
  assert.ok(pts.some(([px]) => near(px, x)) && pts.some(([px]) => near(px, x + w)) && pts.some(([, py]) => near(py, y)) && pts.some(([, py]) => near(py, y + h)));
  // Es el recuadro de rain_zones.yml, el mismo cualquiera sea el dato del día.
  assert.deepEqual([...all], [...c.with({ b: CFG.all.bbox, FRAME }, "bboxToMap(b, FRAME).map(round1)")]);
  // Sin recuadro en la configuración, el dibujo entero.
  assert.deepEqual([...c.with({ FRAME, BOUNDS }, "allView({}, FRAME, BOUNDS)")], BOUNDS);
});

test("caja del mapa: 16 px de margen más medio ícono, a lo ancho de la columna y como mucho el 85 % del alto", () => {
  const c = cargarLluvia();
  const info = c.with({ CFG, FRAME, BOUNDS }, "allView(CFG, FRAME, BOUNDS)");
  assert.equal(c.run("RM_PAD"), 30);
  // A lo ancho de una columna de 760 px: la caja tiene ese ancho y el recuadro queda a 30 px de cada borde.
  const fit = c.with({ info }, "fitFrame(info, 760, 765, RM_PAD)");
  const s = fit.w / fit.view[2];
  assert.ok(Math.abs(fit.w - 760) < 0.5 && fit.h < 765);
  assert.ok(Math.abs((info[0] - fit.view[0]) * s - 30) < 0.5 && Math.abs((fit.view[1] + fit.view[3] - info[1] - info[3]) * s - 30) < 0.5);
  assert.ok(Math.abs(fit.w / fit.h - fit.view[2] / fit.view[3]) < 0.01, "la vista tiene la forma de la caja");
  // En una ventana baja, el alto manda: 85 % de 600 px y el mapa más angosto que la columna.
  const low = c.with({ info }, "fitFrame(info, 760, 510, RM_PAD)");
  assert.ok(Math.abs(low.h - 510) < 0.5 && low.w < 760);
  // En el celular, a lo ancho.
  const phone = c.with({ info }, "fitFrame(info, 328, 629, RM_PAD)");
  assert.ok(Math.abs(phone.w - 328) < 0.5 && phone.h < 629);
});

test("recuadros de zona: la forma del mapa, la zona entera adentro y entre 1,5 y 3 veces más cerca que «Todo»", () => {
  const c = cargarLluvia();
  // «Todo» como lo dibuja el mapa en una columna de 760 px (fitFrame).
  const all = c.with({ CFG, FRAME, BOUNDS }, "fitFrame(allView(CFG, FRAME, BOUNDS), 760, 0, RM_PAD).view");
  const zoom = {};
  for (const [id, bbox] of Object.entries(ZONAS)) {
    const v = c.with({ bbox, all, FRAME }, "zoneView(bbox, all, FRAME)");
    const b = c.with({ bbox, FRAME }, "bboxToMap(bbox, FRAME)");
    assert.ok(Math.abs(v[2] / v[3] - all[2] / all[3]) < 0.01, `${id}: otra forma`);
    assert.ok(v[0] <= b[0] + 0.1 && v[1] <= b[1] + 0.1 && v[0] + v[2] >= b[0] + b[2] - 0.1 && v[1] + v[3] >= b[1] + b[3] - 0.1, `${id}: la zona no cabe`);
    zoom[id] = all[2] / v[2];
    // D60: «Todo» ya no lleva un 8 % de margen de cada lado; las zonas grandes se acercan un poco menos que antes (1,7).
    assert.ok(zoom[id] <= 3.01 && zoom[id] >= 1.5, `${id}: ${zoom[id]}`);
  }
  // La ciudad y el Bajo Piura y el Bajo Chira son chicos: se acercan lo máximo, 3 veces.
  assert.ok(Math.abs(zoom["ciudad-bajo-piura"] - 3) < 0.01 && Math.abs(zoom["bajo-chira"] - 3) < 0.01);
  // Una zona chica (dos estaciones juntas) no llena el mapa: tope de 3 veces, centrado en la zona.
  const tiny = c.with({ all, FRAME }, "zoneView([-80.63, -5.2, -80.62, -5.19], all, FRAME)");
  assert.ok(Math.abs(all[2] / tiny[2] - 3) < 0.01);
  const [cx, cy] = c.with({ FRAME }, "toMap(-5.195, -80.625, FRAME)");
  assert.ok(Math.abs(tiny[0] + tiny[2] / 2 - cx) < 0.2 && Math.abs(tiny[1] + tiny[3] / 2 - cy) < 0.2);
});

test("la red: cuadrados para la lluvia de cada hora, círculos para el total del día, cada lugar una vez", () => {
  const c = cargarLluvia();
  const NET = { hourly: ["472F6540", "472F7636", "472F86B2", "472761E6", "472FB328", "105145", "472FF022", "47E281B0"], daily: GEO_DOC.daily.codes };
  const red = (list) => c.with({ NET, GEO, list }, "rainNetwork(NET, GEO, list)");
  const n = red(null);
  assert.equal(n.hourly.length, 8);
  assert.equal(n.today, null);
  const same = (a, b) => Math.abs(a.lat - b.lat) < 0.003 && Math.abs(a.lon - b.lon) < 0.003;
  // Ningún círculo en el lugar de un cuadrado ni dos círculos en el mismo lugar (P-5.1947_-79.9711 y 105106 son Morropón).
  for (const d of n.daily) assert.ok(!n.hourly.some((h) => same(h, d)));
  for (let i = 0; i < n.daily.length; i++) for (let j = i + 1; j < n.daily.length; j++) assert.ok(!same(n.daily[i], n.daily[j]));
  // Una estación del catálogo que nunca dio lluvia diaria no se dibuja (PIURA 105134).
  const piura = { lat: GEO["105134"][0], lon: GEO["105134"][1] };
  assert.ok(!n.daily.some((d) => same(d, piura)));
  // Una estación nueva de la lista del día, con su ubicación en el código, se dibuja; una sin ubicación, no.
  const list = { day: { date: "2026-12-09" }, unique: [{ code: "P-5.9000_-80.9000_NUEVA" }, { code: "SPM00009" }, { code: "105070" }] };
  const m = red(list);
  assert.equal(m.daily.length, n.daily.length + 1);
  assert.ok(m.daily.some((d) => d.lat === -5.9 && d.lon === -80.9));
  assert.equal(m.today, 3);
});

test("texto de la red: cuántas dan la lluvia de cada hora, cuántas el total del día y cuántas lo publicaron", () => {
  const c = cargarLluvia();
  const n = { hourly: Array(8).fill({}), daily: Array(35).fill({}), today: 12 };
  const html = c.with({ n }, "rainNetHtml(n, { day: { date: '2026-12-09' } })");
  const text = html.replace(/<span class="rn-sq" aria-hidden="true"><\/span>/, "■").replace(/<span class="rn-ci" aria-hidden="true"><\/span>/, "●").replace(/<\/?p>/g, "");
  assert.equal(text, "SENAMHI mide la lluvia en estaciones. Ocho, en la parte alta y media de los ríos, dan la lluvia de cada hora (■). Otras 35 dan solo el total del día (●). No todas lo publican cada día: el total del 9 dic llegó de 12 estaciones. Entre una estación y otra no se sabe cuánto llovió.");
  // Sin lista del día (latest.json sin lluvia o sin datos), sin la última frase sobre el día.
  assert.doesNotMatch(c.with({ n }, "rainNetHtml(n, null)"), /llegó/);
});

test("pestañas: periodo y fecha u hora por separado, para pasar la fecha a la segunda línea en el celular", () => {
  const c = cargarLluvia();
  const m = c.with({ data: datos(), CFG, GEO }, "(() => { const l = rainDayList(data); return rainModes(data, l, rainViews(data, l, CFG, GEO)); })()");
  // D60: el día con su nombre relativo («ayer», a las 16:20 del 10 dic).
  assert.deepEqual([m.day.name, m.day.when, m.day.title], ["Total del día", "ayer, 9 dic", "Total del día · ayer, 9 dic"]);
  assert.deepEqual([m.hour.name, m.hour.when, m.hour.title], ["Última hora", "16:00", "Última hora · 16:00"]);
});

test("una zona sin estaciones en el periodo lo dice, en vez de quedar como un mapa vacío", () => {
  const c = cargarLluvia();
  assert.equal(c.run("emptyZoneText('day', { day: { date: '2026-12-09' } })"), "SENAMHI no publicó el total del 9 dic de ninguna estación de esta zona.");
  assert.match(c.run("emptyZoneText('hour', null)"), /^En esta zona no hay estaciones de la lluvia de cada hora/);
});

test("el número de la estación elegida va fuera de su anillo", () => {
  const c = cargarLluvia();
  const [b] = c.run("placeValues([{ x: 100, y: 100, w: 26, h: 16, r: 23 }], [], [320, 200], [], 16)");
  assert.equal(b[0], 123);
  const [n] = c.run("placeValues([{ x: 100, y: 100, w: 26, h: 16 }], [], [320, 200], [], 16)");
  assert.equal(n[0], 116);
});
