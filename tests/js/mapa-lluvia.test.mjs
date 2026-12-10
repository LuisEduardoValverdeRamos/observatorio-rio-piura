// Mapa de lluvia (site/js/lluvia.js): ubicación de cada estación, encuadre, puntos que caen juntos, milímetros sin
// pisarse, color por calificación (día) o por intensidad (hora), textos de los botones, la ficha, la lista y las zonas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";

const NB = " ";
const AHORA = "2026-12-10T21:20:00Z"; // 16:20 de Lima

// comun.js y lluvia.js con lo mínimo del navegador que lluvia.js toca al cargarse.
function cargarLluvia(ahora = AHORA) {
  const c = cargar({ ahora });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    innerHeight: 740,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(readFileSync(new URL("../../site/js/lluvia.js", import.meta.url), "utf8"));
  return c;
}

// rain_geo.json como lo mete build_site.py en la página: {código: [lat, lon, altitud]}.
const GEO = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL("../../pipeline/config/rain_geo.json", import.meta.url), "utf8")).stations)
  .map(([code, s]) => [code, [s.lat, s.lon, s.alt]]));
// Proyección del mapa base (data-* del SVG de site/_inc/mapa-base.html) y su recuadro (mapa-datos).
const BASE = readFileSync(new URL("../../site/_inc/mapa-base.html", import.meta.url), "utf8");
const FRAME = Object.fromEntries(["lon0", "lat0", "kx", "ky"].map((k) => [k, Number(BASE.match(new RegExp(`data-${k}="([^"]+)"`))[1])]));
const BOUNDS = JSON.parse(BASE.match(/id="mapa-datos">([^<]*)</)[1]).bounds;

// Caja de las cifras de un valor: sin el aire de la línea (3 px arriba y abajo, 1 px a los lados), como inkBox.
const ink = (b) => [b[0] + 1, b[1] + 3, b[2] - 1, b[3] - 3];

// Parte de rain_zones.yml: lo que usan estas pruebas.
const CFG = {
  zones: [
    { id: "piura-alto", title: "Río Piura, antes de la ciudad", meaning: "Esta lluvia baja al río Piura.", districts: ["Chulucanas", "Morropón", "Santo Domingo", "Huarmaca", "Chalaco", "Salitral"], stations: ["47E067B6", "P-5.3398_-79.8579"] },
    { id: "ciudad-bajo-piura", title: "Ciudad de Piura y Bajo Piura", meaning: "Cae directo en calles.", districts: ["Piura", "Castilla", "Catacaos"], stations: ["105063"] },
    { id: "chira-alto", title: "Parte alta del río Chira", meaning: "Va a la cuenca del Chira.", districts: ["Las Lomas", "Lancones", "Ayabaca", "Sapillica"] },
    { id: "bajo-chira", title: "Bajo Chira", meaning: "Cae en el valle del Chira.", districts: ["Sullana"] },
  ],
  other: { title: "Otras estaciones", meaning: "Puede ir a otros ríos.", stations: ["100105"] },
  names: { MORROPON: "Morropón", MALACASI: "Malacasí" },
};

// Lluvia del 9 dic (latest.json del 10-dic-2026) y la de la última hora, con una estación sin dato reciente.
function datos() {
  const day = (code, name, district, value_mm, level = null) => ({ code, name, district, value_mm, extreme: level ? "x" : null, extreme_level: level });
  const now = (code, name, basin, time_local, last_hour_mm, extra = {}) => ({ code, name, basin, time_local, last_hour_mm, sum_24h_mm: 3.4, hours_24h: 13, quality: "ok", ...extra });
  return {
    stale_after_minutes: 180,
    rain_day: {
      date: "2026-12-09", reporting: 7, source: "SENAMHI", fetched_at_utc: null,
      stations: [
        day("105070", "CHULUCANAS", "CHULUCANAS", 28.9, 3),
        day("472F6540", "CHULUCANAS", "CHULUCANAS", 26.6),
        day("P-5.1947_-79.9711_MORROPON", "MORROPON", "MORROPON", 24.8),
        day("47E0E1A2", "BOCATOMA CHIPILLICO", "LAS LOMAS", 6.4),
        day("P-5.3398_-79.8579_MALACASI", "MALACASI", "SALITRAL", 0.1),
        day("472761E6", "HUARMACA", "HUARMACA", 0.0),
        day("SPM00001", "NN", "NN", 0.0),
      ],
    },
    rain_now: [
      now("472F6540", "Chulucanas", "Piura", "2026-12-10T15:00:00-05:00", 1.1),
      now("472761E6", "Huarmaca", "Piura", "2026-12-10T16:00:00-05:00", 2.1),
      now("105145", "Santo Domingo", "Piura", "2026-12-10T16:00:00-05:00", 0.0),
      now("472FB328", "Chalaco", "Piura", "2026-12-10T07:00:00-05:00", 0.4),
      now("47E281B0", "Hualcuy (Ayabaca)", "Chira", "2026-12-10T15:00:00-05:00", 31.0, { sum_24h_mm: 48.2, hours_24h: 22 }),
    ],
  };
}

// Vistas armadas en el contexto, devueltas como JSON (sin el dato original).
function vistas(c, data = datos()) {
  return JSON.parse(c.with({ data, CFG, GEO }, `(() => {
    const v = rainViews(data, rainDayList(data), CFG, GEO);
    const plano = (e) => ({ code: e.code, name: e.name, district: e.district, id: e.id, zone: e.zone.id, value: e.value, fresh: e.fresh, look: e.look, word: e.word, place: e.place });
    return JSON.stringify({ day: v.day.map(plano), hour: v.hour.map(plano), repeated: v.repeated });
  })()`));
}

test("cada estación va en su lugar: por código, por las coordenadas de su código o, sin ellas, solo en la lista", () => {
  const c = cargarLluvia();
  const lugar = (code) => c.with({ code, GEO }, "placeOf(code, GEO)");
  assert.deepEqual({ ...lugar("105070") }, { lat: -5.10843, lon: -80.16956, alt: 89 });
  // La ubicación viene en el código; la altitud, de la estación del catálogo en el mismo lugar (MORROPON 105106).
  assert.deepEqual({ ...lugar("P-5.1947_-79.9711_MORROPON-2") }, { lat: -5.1947, lon: -79.9711, alt: 128 });
  assert.deepEqual({ ...lugar("P-5.0000_-80.0000_NUEVA") }, { lat: -5, lon: -80, alt: null });
  assert.equal(lugar("SPM00001"), null);
});

test("el encuadre contiene todas las estaciones, con margen, forma acotada y dentro del dibujo", () => {
  const c = cargarLluvia();
  const pts = JSON.parse(c.with({ GEO, FRAME }, `JSON.stringify(["105070", "104058", "105064", "47E0E1A2", "100131"].map((k) => toMap(GEO[k][0], GEO[k][1], FRAME)))`));
  const box = c.with({ pts, BOUNDS }, "fitView(pts, BOUNDS)");
  const [x, y, w, h] = box;
  for (const [px, py] of pts) {
    assert.ok(px > x + 5 && px < x + w - 5 && py > y + 5 && py < y + h - 5, `${px},${py} fuera de ${box}`);
  }
  assert.ok(w / h >= 0.9 - 1e-9 && w / h <= 1.5 + 1e-9);
  assert.ok(x >= BOUNDS[0] && y >= BOUNDS[1] && x + w <= BOUNDS[0] + BOUNDS[2] + 0.1 && y + h <= BOUNDS[1] + BOUNDS[3] + 0.1);
  // Dos estaciones juntas no llenan la pantalla: el recuadro tiene un tamaño mínimo.
  const [, , w2, h2] = c.with({ BOUNDS }, "fitView([[200, 200], [201, 200]], BOUNDS)");
  assert.ok(w2 >= 110 && h2 >= 110 / 1.5 - 0.1);
  // Sin estaciones, el dibujo entero.
  assert.deepEqual([...c.with({ BOUNDS }, "fitView([], BOUNDS)")], BOUNDS);
});

test("los puntos que caen en el mismo lugar se abren alrededor de su centro; los demás no se mueven", () => {
  const c = cargarLluvia();
  const out = c.run("spreadDots([{ x: 100, y: 100 }, { x: 100.5, y: 100 }, { x: 200, y: 50 }], 16)");
  assert.ok(Math.abs(Math.hypot(out[0].x - out[1].x, out[0].y - out[1].y) - 16) < 1e-6);
  assert.ok(Math.abs((out[0].x + out[1].x) / 2 - 100.25) < 1e-6 && Math.abs((out[0].y + out[1].y) / 2 - 100) < 1e-6);
  assert.deepEqual({ ...out[2] }, { x: 200, y: 50 });
  // Tres juntos: cada par a 16 px o más.
  const three = c.run("spreadDots([{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 51, y: 50 }], 16)");
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(Math.hypot(three[i].x - three[j].x, three[i].y - three[j].y) >= 16 - 1e-6);
});

test("los milímetros no se pisan entre sí ni con los puntos, ni se salen del mapa; el que no cabe se oculta", () => {
  const c = cargarLluvia();
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const pts = [[100, 100], [100, 116], [120, 100], [300, 50], [100, 132], [110, 108]];
  const items = pts.map(([x, y]) => ({ x, y, w: 26, h: 16 }));
  const dots = pts.map(([x, y]) => [x - 7, y - 7, x + 7, y + 7]);
  const boxes = c.with({ items, dots, pts }, "placeValues(items, dots, [320, 200], pts)");
  const shown = boxes.filter(Boolean);
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) assert.ok(!hit(ink(shown[i]), ink(shown[j])), "dos valores se pisan");
    for (const d of dots) assert.ok(!hit(ink(shown[i]), d), "un valor tapa un punto");
    assert.ok(shown[i][0] >= 2 && shown[i][1] >= 2 && shown[i][2] <= 318 && shown[i][3] <= 198, "un valor se sale");
  }
  // El de más lluvia (el primero) siempre tiene lugar: a la derecha tapaba el punto vecino, va a la izquierda.
  assert.ok(boxes[0] && boxes[0][2] <= 100 - 7);
  // Junto al borde derecho, el valor va a la izquierda.
  assert.ok(boxes[3][2] <= 300 - 7, "junto al borde derecho debía ir a la izquierda");
  // En un grupo apretado no caben todos: alguno se oculta (está en la ficha y en la lista).
  assert.ok(boxes.some((b) => b === null));
  // Solo, a la derecha.
  const solo = c.run("placeValues([{ x: 50, y: 50, w: 26, h: 16 }], [[43, 43, 57, 57]], [320, 200])");
  assert.ok(solo[0][0] > 57 && solo[0][1] === 42);
  // Con puntos a la derecha, a la izquierda, arriba y abajo, va en diagonal sin tapar ninguno (cajas de 9 px de radio:
  // el punto y su anillo, como en layoutRainMap; la de su propio punto también).
  const around = [[100, 100], [125, 100], [75, 100], [100, 75], [100, 125]].map(([x, y]) => [x - 9, y - 9, x + 9, y + 9]);
  const diag = c.with({ around }, "placeValues([{ x: 100, y: 100, w: 26, h: 16 }], around, [320, 200])")[0];
  assert.ok(diag, "debía caber en diagonal");
  for (const d of around) assert.ok(!hit(ink(diag), d));
  // Un valor no va donde queda más cerca de otro punto que del suyo: a la derecha de A está B (a 45 px), así que el
  // valor de A va a la izquierda.
  const near = c.run("placeValues([{ x: 100, y: 100, w: 26, h: 16 }], [], [320, 200], [[100, 100], [145, 100]])")[0];
  assert.ok(near[2] <= 100, "el valor de A no debía ir hacia B");
  const free = c.run("placeValues([{ x: 100, y: 100, w: 26, h: 16 }], [], [320, 200], [[100, 100]])")[0];
  assert.ok(free[0] > 100);
});

test("ayer: de mayor a menor, color por la calificación de SENAMHI y 0 mm como anillo gris", () => {
  const c = cargarLluvia();
  const v = vistas(c);
  assert.deepEqual(v.day.map((e) => e.code), ["105070", "472F6540", "P-5.1947_-79.9711_MORROPON", "47E0E1A2", "P-5.3398_-79.8579_MALACASI", "472761E6", "SPM00001"]);
  assert.deepEqual(v.day.map((e) => e.look), ["rc3", "rc0", "rc0", "rc0", "rc0", "zero", "zero"]);
  assert.deepEqual(v.day.map((e) => e.zone), ["piura-alto", "piura-alto", "piura-alto", "chira-alto", "piura-alto", "piura-alto", "otras"]);
  // Las dos Chulucanas se distinguen; la «NN» no tiene lugar y va solo en la lista.
  assert.equal(v.day[0].id, "código 105070");
  assert.equal(v.day[1].id, "automática · código 472F6540");
  assert.equal(v.day[6].name, "Sin nombre");
  assert.equal(v.day[6].place, null);
  assert.equal(v.day[2].name, "Morropón");
  assert.ok(v.repeated);
});

test("última hora: color por la intensidad de AEMET con los mismos azules, sin dato reciente al final", () => {
  const c = cargarLluvia();
  const v = vistas(c);
  assert.deepEqual(v.hour.map((e) => [e.code, e.look, e.word]), [
    ["47E281B0", "rc3", "muy fuerte"], ["472761E6", "rc1", "moderada"], ["472F6540", "rc0", "débil"], ["105145", "zero", ""], ["472FB328", "none", ""],
  ]);
  // Distrito de la lista del día si la estación está en ella; si no, la zona alta de su cuenca.
  assert.equal(v.hour.find((e) => e.code === "472F6540").district, "Chulucanas");
  assert.equal(v.hour.find((e) => e.code === "47E281B0").zone, "chira-alto");
  assert.equal(v.hour.find((e) => e.code === "105145").zone, "piura-alto");
  // Fuerte y torrencial.
  const data = datos();
  data.rain_now = [{ ...data.rain_now[0], last_hour_mm: 15.1 }, { ...data.rain_now[1], last_hour_mm: 60.5 }];
  assert.deepEqual(vistas(c, data).hour.map((e) => e.look), ["rc3", "rc2"]);
});

test("botones y línea de cada periodo: fecha u hora de corte y número de estaciones", () => {
  const c = cargarLluvia();
  const modes = (data) => c.with({ data, CFG, GEO }, "(() => { const l = rainDayList(data); return rainModes(data, l, rainViews(data, l, CFG, GEO)); })()");
  const m = modes(datos());
  assert.equal(m.day.title, "Ayer · 9 dic");
  assert.equal(m.day.sub, "7 estaciones");
  assert.equal(m.day.line, "Total del 9 dic según SENAMHI · 7 estaciones (1 sin ubicación está solo en la lista)");
  assert.equal(m.hour.title, "Última hora · 16:00");
  assert.equal(m.hour.sub, "4 de 5 estaciones");
  assert.equal(m.hour.line, "Lluvia de la última hora, hasta las 15:00 o las 16:00, según la estación · 4 de las 5 estaciones automáticas de la sierra (las demás, sin dato reciente)");
  // Una lista del día que no es la de ayer no se llama «Ayer».
  const old = datos();
  old.rain_day.date = "2026-12-07";
  assert.equal(modes(old).day.title, "Día · 7 dic");
  // Todas a la misma hora.
  const same = datos();
  same.rain_now = same.rain_now.slice(1, 3);
  assert.equal(modes(same).hour.line, "Lluvia de la última hora, hasta las 16:00 · 2 estaciones automáticas de la sierra");
  // Sin dato reciente en ninguna.
  const late = datos();
  late.rain_now = [late.rain_now[3]];
  assert.equal(modes(late).hour.sub, "sin dato reciente");
  assert.equal(modes(late).hour.line, "Sin dato reciente de la estación automática de la sierra: el último es del 10 dic, 07:00.");
});

test("un latest.json sin lluvia (anterior al 28-nov) no tiene nada que mostrar en el mapa", () => {
  const c = cargarLluvia("2026-11-28T21:40:00Z");
  const data = fixture();
  const m = c.with({ data, CFG, GEO }, "(() => { const l = rainDayList(data); return rainModes(data, l, rainViews(data, l, CFG, GEO)); })()");
  assert.equal(m.day.ok, false);
  assert.equal(m.hour.ok, false);
});

test("nombre accesible de cada punto", () => {
  const c = cargarLluvia();
  const names = (mode) => c.with({ data: datos(), CFG, GEO, mode }, "(() => { const v = rainViews(data, rainDayList(data), CFG, GEO); return v[mode].map((e) => rainPointName(e, mode)); })()");
  const day = names("day");
  assert.equal(day[0], `Chulucanas (código 105070), 28,9${NB}mm, día extremadamente lluvioso`);
  assert.equal(day[2], `Morropón, 24,8${NB}mm, sin calificación de SENAMHI`);
  assert.equal(day[5], "Huarmaca, no llovió");
  const hour = names("hour");
  assert.equal(hour[0], `Hualcuy (Ayabaca), 31,0${NB}mm en la hora hasta las 15:00, lluvia muy fuerte`);
  assert.equal(hour[3], "Santo Domingo, no llovió en la hora hasta las 16:00");
  assert.equal(hour[4], "Chalaco, sin dato reciente");
});

test("leyendas: pasos fijos con unidades, una por periodo, sin mezclar las escalas", () => {
  const c = cargarLluvia();
  const day = c.run('rainKeyHtml("day")');
  const hour = c.run('rainKeyHtml("hour")');
  assert.match(day, /rc3" aria-hidden="true"><\/span>Extremadamente lluvioso<\/li>.*rc2.*Muy lluvioso.*rc1.*Lluvioso.*rc0.*Llovió, sin calificación.*zero.*No llovió/s);
  assert.doesNotMatch(day, /AEMET|Débil|Sin dato reciente/);
  assert.match(hour, new RegExp(`Muy fuerte o torrencial: más de 30${NB}mm.*Fuerte: más de 15 y hasta 30${NB}mm.*Moderada: más de 2 y hasta 15${NB}mm.*Débil: hasta 2${NB}mm.*No llovió.*none.*Sin dato reciente`, "s"));
  assert.doesNotMatch(hour, /lluvioso/);
});

test("ficha de un día: dónde está, milímetros, calificación con su significado y qué implica su zona", () => {
  const c = cargarLluvia();
  const card = (mode, i) => c.with({ data: datos(), CFG, GEO, mode, i }, "(() => { const list = rainDayList(data); const v = rainViews(data, list, CFG, GEO); return rainCardHtml(v[mode][i], mode, { list }); })()");
  const top = card("day", 0);
  assert.match(top, /<h3>Chulucanas<\/h3>/);
  assert.match(top, new RegExp(`Distrito de Chulucanas · 89${NB}m${NB}s\\.${NB}n\\.${NB}m\\. · código 105070`));
  assert.match(top, new RegExp(`<strong>28,9${NB}mm</strong> <span>en todo el 9 dic</span>`));
  assert.match(top, /<strong>Día extremadamente lluvioso<\/strong> para esa estación, según SENAMHI: solo 1 de cada 100 días con lluvia allí llega a tanto\./);
  assert.match(top, /<strong>Río Piura, antes de la ciudad\.<\/strong> Esta lluvia baja al río Piura\./);
  assert.match(card("day", 2), /<strong>Sin calificación de SENAMHI\.<\/strong>/);
  assert.match(card("day", 5), /No llovió<\/strong> <span>el 9 dic/);
  assert.match(card("day", 6), /SENAMHI no publica su ubicación: está solo en la lista\./);
});

test("ficha de la última hora: intensidad, acumulado de 24 horas solo con horas suficientes y gráfico si viene la serie", () => {
  const c = cargarLluvia();
  const data = datos();
  const serie = Array.from({ length: 24 }, (_, i) => [`2026-12-${i < 9 ? "09" : "10"}T${String((16 + i) % 24).padStart(2, "0")}:00`, i < 9 || i > 20 ? 0.2 * (i % 3) : null]);
  data.rain_now[0].series_24h = serie;
  const card = (i) => c.with({ data, CFG, GEO, i }, "(() => { const list = rainDayList(data); const v = rainViews(data, list, CFG, GEO); return rainCardHtml(v.hour[i], 'hour', { list }); })()");
  const hualcuy = card(0);
  assert.match(hualcuy, new RegExp(`Cuenca del Chira · 1${NB}988${NB}m${NB}s\\.${NB}n\\.${NB}m\\. · estación automática`));
  assert.match(hualcuy, new RegExp(`<strong>Lluvia muy fuerte</strong>: más de 30 y hasta 60${NB}mm en una hora, en la escala de AEMET\\.`));
  assert.match(hualcuy, new RegExp(`En las últimas 24 horas: <strong>48,2${NB}mm</strong> \\(con 22 de las 24 horas\\)\\.`));
  // latest.json sin series_24h (anterior al 10-dic): sin gráfico.
  assert.doesNotMatch(hualcuy, /rm-bars/);
  const chulucanas = card(2);
  assert.match(chulucanas, /Sin acumulado de 24 horas: el archivo del observatorio tiene 13 de esas 24 horas\./);
  assert.equal((chulucanas.match(/<span class="nd"/g) || []).length, 12);
  assert.equal((chulucanas.match(/<span (class="v" |class="" )?style="height/g) || []).length, 12);
  assert.match(card(4), /Sin dato reciente<\/strong> <span>el último: 10 dic, 07:00, 0,4/);
});

test("gráfico de 24 horas: escala de al menos 2 mm, la mayor hora y las horas sin dato en palabras", () => {
  const c = cargarLluvia();
  const serie = [["2026-12-09T17:00", 0.1], ["2026-12-09T18:00", null], ["2026-12-09T19:00", 0.8], ["2026-12-10T16:00", 0]];
  const html = c.with({ serie }, "rainBarsHtml(serie)");
  assert.match(html, new RegExp(`aria-label="Lluvia de cada hora, de las 17:00 a las 16:00: la mayor, 0,8${NB}mm a las 19:00; 1 hora sin dato\\."`));
  assert.match(html, /<span class="v" style="height:40\.0%"/);
  assert.match(html, new RegExp(`<span class="rm-top" aria-hidden="true">2${NB}mm</span>`));
  assert.match(html, /Horas sin dato en el archivo del observatorio/);
  assert.match(c.with({ serie: [["2026-12-10T15:00", 7.2]] }, "rainBarsHtml(serie)"), new RegExp(`rm-top" aria-hidden="true">10${NB}mm<`));
  assert.equal(c.run("rainBarsHtml(undefined)"), "");
  assert.equal(c.run("rainBarsHtml([])"), "");
});

test("lista: una fila por estación con su distrito, zona, milímetros y calificación; diez filas y el resto a pedido", () => {
  const c = cargarLluvia();
  const html = c.with({ data: datos(), CFG, GEO }, "(() => { const v = rainViews(data, rainDayList(data), CFG, GEO); return rainListHtml(v.day, 'day', '105070', false); })()");
  assert.equal((html.match(/<button type="button" class="rm-row"/g) || []).length, 7);
  assert.match(html, /data-code="105070" aria-pressed="true">.*Chulucanas<span class="cell-note">Río Piura, antes de la ciudad · código 105070<\/span>/);
  assert.match(html, new RegExp(`28,9${NB}mm</span><span class="rm-word">Día extremadamente lluvioso</span>`));
  // Sin calificación no lleva etiqueta; el distrito va si no es el nombre.
  assert.match(html, new RegExp(`Bocatoma Chipillico<span class="cell-note">Las Lomas · Parte alta del río Chira</span></span><span class="rm-val num">6,4${NB}mm</span></button>`));
  assert.match(html, /Sin nombre<span class="cell-note">Otras estaciones · SENAMHI no publica su nombre · código SPM00001 · no está en el mapa/);
  const many = { ...datos() };
  many.rain_day = { ...many.rain_day, stations: Array.from({ length: 14 }, (_, i) => ({ code: `X${i}`, name: `E${i}`, district: "PIURA", value_mm: 14 - i })) };
  const rows = (all) => (c.with({ data: many, CFG, GEO, all }, "(() => { const v = rainViews(data, rainDayList(data), CFG, GEO); return rainListHtml(v.day, 'day', null, all); })()").match(/class="rm-row"/g) || []).length;
  assert.equal(rows(false), 10);
  assert.equal(rows(true), 14);
});

test("por zona: la mayor lluvia de cada zona en una línea, «sin dato» o «no llovió»", () => {
  const c = cargarLluvia();
  const html = c.with({ data: datos(), CFG, GEO }, "(() => { const v = rainViews(data, rainDayList(data), CFG, GEO); return rainZoneLinesHtml(v.day, CFG, v.other); })()");
  const lines = [...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1].replace(/<\/?strong>/g, ""));
  assert.deepEqual(lines, [
    `Río Piura, antes de la ciudad: hasta 28,9${NB}mm (Chulucanas, extremadamente lluvioso).`,
    "Ciudad de Piura y Bajo Piura: sin dato de SENAMHI.",
    `Parte alta del río Chira: hasta 6,4${NB}mm (Bocatoma Chipillico).`,
    "Bajo Chira: sin dato de SENAMHI.",
    "Otras estaciones: no llovió en su estación.",
  ]);
});
