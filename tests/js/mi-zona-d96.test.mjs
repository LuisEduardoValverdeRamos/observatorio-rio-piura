// D96 (a pedido de Luis, 26-dic-2026): los textos y los filtros de Mi zona (mi-zona.js, mi-zona.html). El veredicto en
// tres oraciones como máximo y sin las cifras de las filas (caudal, porcentaje, umbral), en orden: el río, lo que viene de
// aguas arriba con la ventana de llegada y el aviso de lluvias (el nivel de hoy y, si cambia, cuándo); sin estación de río,
// de la lluvia y las quebradas, con la fila del río al final. La fila del río, un dato por línea con su etiqueta (Ahora,
// Aguas arriba, Llegada, Estación) y la base de la llegada plegada; la estación retirada por SENAMHI, dentro de «Aguas
// arriba» y fuera del recuadro de estaciones sin dato; la nota fija de quebradas, plegada; el aviso del Bajo Piura,
// debajo del veredicto; en el tablero, una oración arriba, las ocho provincias y todos los distritos del mapa. Con los
// lugares de pipeline/config/places.json (sirve con cualquier número de lugares) y el latest.json de prueba (28-nov-2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const place = (id) => PLACES.find((p) => p.id === id);
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
// Reloj: sábado 28-nov-2026, 16:40 en Lima (el latest.json de prueba es de las 16:36).
const AHORA = "2026-11-28T21:40:00Z";
const NACARA = "47E0415A", TAMBOGRANDE = "47E0522C", CITY = "210503";
const BASIS = "en 11 crecidas de 2026, el pico tardó de 14 a 37 horas y la subida puede empezar antes";

function pagina() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(read("../../site/js/mi-zona.js"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {} };
  c.run("MZ = CFG");
  return c;
}
const sin = (t) => String(t).replace(/[  ]/g, " ");
const plano = (html) => sin(html).replace(/<[^>]+>/g, "");
const st = (data, code) => data.stations.find((s) => s.code === code);

// Un día de rain_warning_areas con el aviso 486 del latest.json de prueba; levels: { id del lugar: nivel } (un distrito, en
// districts por su ubigeo; un centro poblado, en places por su id).
function dia(date, levels = {}) {
  const districts = {}, places = {};
  for (const [id, level] of Object.entries(levels)) {
    const p = place(id);
    if (p.kind === "distrito") districts[p.ubigeo] = { level, share: 1 };
    else places[id] = level;
  }
  return { date, warnings: [{ number: 486, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level: 4 }], districts, places, pending: [] };
}

// Como el 26 dic a las 09:26 (el ejemplo de Luis), con el reloj de la prueba: el río en la ciudad normal y subiendo;
// Puente Ñácara en amarillo y subiendo, con su ventana de llegada a la ciudad de hoy a las 18:00 a mañana a las 20:00;
// Tambogrande retirada por SENAMHI (D84), y el aviso de lluvias en La Legua, Catacaos y Paita de nivel 2 hoy y mañana, y
// de nivel 3 el lunes y el martes.
function datos({ rain = true } = {}) {
  const data = fixture();
  data.weather_warnings.find((w) => w.number === 486).points = [];
  Object.assign(st(data, CITY), { trend: { ...st(data, CITY).trend, label: "subiendo" }, peak_72h: null });
  Object.assign(st(data, NACARA), { status: "amarillo", value: 742, next_threshold: "orange", pct_next: 89, trend: { ...st(data, NACARA).trend, label: "subiendo" },
    downstream: [{ to_code: CITY, to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: 10, hours_max: 36,
      eta_from_local: "2026-11-28T18:00:00-05:00", eta_to_local: "2026-11-29T20:00:00-05:00", basis: BASIS }] });
  Object.assign(st(data, TAMBOGRANDE), { value: null, time_local: null, quality: "missing", status: null, peak_72h: null, gone_since: "2026-11-25T17:43:00Z",
    trend: { label: null }, downstream: [{ to_code: CITY, to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: 7, hours_max: 18, basis: "en 5 crecidas" }] });
  const lv = (n) => ({ "la-legua": n, catacaos: n, paita: n, tambogrande: 4 });
  data.rain_warning_areas = rain ? [dia("2026-11-28", lv(2)), dia("2026-11-29", lv(2)), dia("2026-11-30", lv(3)), dia("2026-12-01", lv(3))] : [];
  return data;
}

// Oraciones de un texto plano: cortes en «. » seguido de mayúscula, sin contar «N.° » ni «Pte. » ni «Int. » (Pte. Simón
// Rodríguez y Pte. Int. Macará en el latest.json de prueba).
const oraciones = (text) => text.replace(/N\.°/g, "N°").replace(/\b(Pte|Int)\. /g, "$1 ").split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ¿])/).filter(Boolean);
// Cifras que ya están en las filas: caudal, altura, porcentaje, umbral.
const CIFRAS = /m³\/s|\d\s?m\b|%|umbral/;

test("D96: el veredicto de La Legua con los datos del 26 dic, como el ejemplo de Luis", () => {
  const c = pagina();
  const v = c.with({ P: place("la-legua"), DATA: datos() }, "placeVerdict(P, DATA)");
  assert.equal(plano(v), "El río Piura está normal en la ciudad, pero sube. Aguas arriba, Puente Ñácara está en amarillo: esa agua llegaría "
    + "a la ciudad entre hoy a las 18:00 y mañana a las 20:00. Rige un aviso de lluvias de nivel 2; el lunes sube a nivel 3.");
  // Sin la base de la estimación (va plegada en la fila del río) ni Tambogrande (va en «Aguas arriba»).
  assert.ok(!v.includes(BASIS) && !v.includes("Tambogrande"), v);
});

test("D96: Tambogrande sin dato, Paita sin estación y Sullana en rojo", () => {
  const c = pagina();
  const data = datos();
  Object.assign(st(data, "47E0B1DE"), { status: "rojo", value: 1668, trend: { ...st(data, "47E0B1DE").trend, label: "subiendo" } });
  const v = (id) => plano(c.with({ P: place(id), DATA: data }, "placeVerdict(P, DATA)"));
  assert.equal(v("tambogrande"), "La estación Tambogrande no tiene dato en 72 horas: SENAMHI la retiró de su monitoreo de caudal el 25 nov. "
    + "Aguas arriba, Puente Ñácara está en amarillo y sube. Rige un aviso de lluvias de nivel 4 hasta el martes.");
  assert.equal(v("paita"), "Rige un aviso de lluvias de nivel 2; el lunes sube a nivel 3. No pudimos consultar el aviso de quebradas.");
  assert.equal(v("sullana"), "El río Chira está en rojo en Pte. Simón Rodríguez y sube. Aguas arriba, La Ardilla y El Ciruelo no suben.");
});

test("D96: en todos los lugares y en varios escenarios, tres oraciones como máximo y sin las cifras de las filas", () => {
  const c = pagina();
  const escenarios = {
    "datos de prueba": () => fixture(),
    "26 dic": () => datos(),
    "sin aviso de lluvias": () => datos({ rain: false }),
    // Un aviso que rige hoy sin mapa de hoy: hoy no se sabe.
    "sin mapa de hoy": () => { const d = datos(); d.rain_warning_areas = d.rain_warning_areas.slice(1); return d; },
    // La ciudad en rojo sin dato reciente, Ñácara cortada mientras subía.
    "dato viejo": () => {
      const d = datos();
      Object.assign(st(d, CITY), { status: "rojo", value: 1950, quality: "ok", time_local: "2026-11-28T09:00:00-05:00" });
      Object.assign(st(d, NACARA), { time_local: "2026-11-28T11:00:00-05:00" });
      return d;
    },
  };
  for (const [name, make] of Object.entries(escenarios)) {
    for (const p of PLACES) {
      const data = make();
      const v = plano(c.with({ P: p, DATA: data }, "placeVerdict(P, DATA)"));
      assert.ok(v.length > 0, `${p.id} (${name}): sin veredicto`);
      assert.ok(oraciones(v).length <= 3, `${p.id} (${name}): ${oraciones(v).length} oraciones: ${v}`);
      assert.ok(!CIFRAS.test(v), `${p.id} (${name}): cifras de las filas: ${v}`);
    }
  }
});

test("D96: el orden, el río, aguas arriba y la lluvia; sin estación de río, la lluvia y las quebradas", () => {
  const c = pagina();
  const data = datos();
  const v = (id) => oraciones(plano(c.with({ P: place(id), DATA: data }, "placeVerdict(P, DATA)")));
  const legua = v("la-legua");
  assert.ok(legua[0].startsWith("El río Piura") && legua[1].startsWith("Aguas arriba") && /aviso de lluvias/.test(legua[2]), legua.join(" | "));
  const paita = v("paita");
  assert.ok(/aviso de lluvias/.test(paita[0]) && /quebradas/.test(paita[1]) && paita.length === 2, paita.join(" | "));
  // Sin aviso de lluvias hoy ni en los días que vienen: en Paita lo dice; con estación, no hay oración de lluvia.
  const seco = datos({ rain: false });
  seco.weather_warnings = [];
  assert.equal(plano(c.with({ P: place("paita"), DATA: seco }, "placeVerdict(P, DATA)")),
    "Hoy no hay aviso de lluvias de SENAMHI para Paita. No pudimos consultar el aviso de quebradas.");
  assert.ok(!/lluvias/.test(plano(c.with({ P: place("chulucanas"), DATA: seco }, "placeVerdict(P, DATA)"))));
});

test("D96: el aviso de lluvias, el nivel de hoy y su primer cambio con «hoy», «mañana» o el día de la semana", () => {
  const c = pagina();
  const verdict = (levels) => {
    const data = datos();
    data.rain_warning_areas = levels.map((n, i) => dia(c.run(`nextDay("2026-11-28", ${i})`), { catacaos: n }));
    return oraciones(plano(c.with({ P: place("catacaos"), DATA: data }, "placeVerdict(P, DATA)"))).pop();
  };
  assert.equal(verdict([2]), "Hoy rige un aviso de lluvias de nivel 2.");
  assert.equal(verdict([3, 3]), "Rige un aviso de lluvias de nivel 3 hasta mañana.");
  assert.equal(verdict([3, 3, 3]), "Rige un aviso de lluvias de nivel 3 hasta el lunes.");
  assert.equal(verdict([2, 4]), "Rige un aviso de lluvias de nivel 2; mañana sube a nivel 4.");
  assert.equal(verdict([4, 3, 4]), "Rige un aviso de lluvias de nivel 4; mañana baja a nivel 3.");
  assert.equal(verdict([3, 2, 4]), "Rige un aviso de lluvias de nivel 3; mañana baja a nivel 2 y el lunes sube a nivel 4.");
  assert.equal(verdict([2, 0, 0, 3]), "Hoy rige un aviso de lluvias de nivel 2; el martes empieza otro de nivel 3.");
  assert.equal(verdict([0, 0, 0, 0, 0, 0, 0, 3]), "El 5 dic empieza un aviso de lluvias de nivel 3.");
  assert.equal(verdict([0, 3]), "Mañana empieza un aviso de lluvias de nivel 3.");
  // Hoy no se sabe (falta el mapa de hoy): la duda de la fila, en una oración.
  const data = datos();
  data.rain_warning_areas[0] = { ...dia("2026-11-28"), warnings: [], pending: [486] };
  assert.match(oraciones(plano(c.with({ P: place("catacaos"), DATA: data }, "placeVerdict(P, DATA)"))).pop(), /^Falta el mapa de hoy del aviso de lluvias N° 486/);
  // Un centro poblado fuera del aviso, con su distrito dentro.
  const cp = datos();
  cp.rain_warning_areas = [dia("2026-11-28", { catacaos: 3 }), dia("2026-11-29", { catacaos: 3, "pedregal-grande": 3 })];
  assert.equal(oraciones(plano(c.with({ P: place("pedregal-grande"), DATA: cp }, "placeVerdict(P, DATA)"))).pop(),
    "Hoy el aviso de lluvias de nivel 3 incluye el distrito de Catacaos, pero no el punto de Pedregal Grande; mañana, nivel 3 en Pedregal Grande.");
});

test("D96: los días y la ventana de llegada en palabras", () => {
  const c = pagina();
  assert.deepEqual(["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-04", "2026-12-05"].map((d) => c.run(`dayWord("${d}", true)`)),
    ["hoy", "mañana", "el lunes", "el viernes", "el 5 dic"]);
  assert.equal(c.run(`dayWord("2026-11-30")`), "el 30 nov");
  const ms = (iso) => Date.parse(iso);
  assert.equal(c.run(`windowWords(${ms("2026-11-28T18:00:00-05:00")}, ${ms("2026-11-28T23:00:00-05:00")})`), "hoy entre las 18:00 y las 23:00");
  assert.equal(c.run(`windowWords(${ms("2026-11-28T18:00:00-05:00")}, ${ms("2026-11-29T20:00:00-05:00")})`), "entre hoy a las 18:00 y mañana a las 20:00");
  assert.equal(c.run(`windowWords(${ms("2026-11-30T02:00:00-05:00")}, ${ms("2026-12-01T10:00:00-05:00")})`), "entre el 30 nov a las 02:00 y el 1 dic a las 10:00");
});

test("D96: la fila del río, un dato por línea con su etiqueta, la base de la llegada plegada y Tambogrande en «Aguas arriba»", () => {
  const c = pagina();
  const data = datos();
  const html = sin(c.with({ P: place("la-legua"), DATA: data }, "riverRowHtml(P, DATA, byCode(DATA))"));
  const labels = [...html.matchAll(/<span class="mz-lab">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["Ahora:", "Aguas arriba:", "Llegada:", "Estación:"]);
  assert.ok(html.startsWith('<ul class="mz-notes" role="list"><li><span class="mz-lab">Ahora:</span> 523 m³/s, subiendo, al 58 % del umbral amarillo (900 m³/s).</li>'), html);
  assert.ok(html.includes('<li><span class="mz-lab">Aguas arriba:</span> Puente Ñácara, amarillo, 742 m³/s, subiendo. Tambogrande, sin dato: SENAMHI la retiró de su monitoreo de caudal el 25 nov. El PECHP sí mide en Tambogrande.</li>'), html);
  assert.ok(html.includes('<li><span class="mz-lab">Llegada:</span> a la ciudad, entre hoy a las 18:00 y mañana a las 20:00 (estimación del observatorio).</li>'), html);
  assert.ok(html.includes("<li><span class=\"mz-lab\">Estación:</span> La Legua no tiene estación: Puente Eguiguren, en la ciudad, es la última antes del Bajo Piura.</li></ul>"), html);
  // La base, solo dentro de «Cómo se estima la llegada», como en la portada (D88).
  assert.ok(html.endsWith(`<details class="fold mz-fold mz-basis"><summary><span>Cómo se estima la llegada</span></summary><p>Desde Puente Ñácara: ${BASIS}.</p></details>`), html);
  // El texto de la estación retirada es el de comun.js (goneText, D92), no uno propio.
  assert.ok(html.includes(c.with({ S: st(data, TAMBOGRANDE), DATA: data }, "goneText(S, DATA)")));
  // Sin ventana de llegada, sin «Llegada:» ni la base.
  const calma = fixture();
  const quieta = sin(c.with({ P: place("chulucanas"), DATA: calma }, "riverRowHtml(P, DATA, byCode(DATA))"));
  assert.ok(!quieta.includes("Llegada:") && !quieta.includes("mz-basis"), quieta);
  // Tambogrande, el lugar: su estación retirada va en «Ahora:», con el motivo.
  assert.ok(sin(c.with({ P: place("tambogrande"), DATA: data }, "riverRowHtml(P, DATA, byCode(DATA))"))
    .startsWith('<ul class="mz-notes" role="list"><li><span class="mz-lab">Ahora:</span> sin dato en 72 horas. SENAMHI la retiró de su monitoreo de caudal el 25 nov. El PECHP sí mide en Tambogrande.</li>'));
});

test("D96: el recuadro de estaciones sin dato de la ficha no lleva las retiradas por SENAMHI", () => {
  const c = pagina();
  const box = { dataset: {} };
  c.global.document = { getElementById: (id) => (id === "stale-st" ? box : null) };
  c.with({ P: place("la-legua"), DATA: datos() }, "mzStaleScope(P, DATA)");
  assert.equal(box.dataset.stations, `${CITY} ${NACARA}`);
  c.with({ P: place("tambogrande"), DATA: datos() }, "mzStaleScope(P, DATA)");
  assert.equal(box.dataset.stations, NACARA);
  // Sin datos todavía, todas (como antes): el recuadro solo se dibuja con datos.
  c.with({ P: place("tambogrande") }, "mzStaleScope(P)");
  assert.equal(box.dataset.stations, `${TAMBOGRANDE} ${NACARA}`);
});

test("D96: sin estación de río, la fila del río va al final; la nota fija de quebradas, plegada", () => {
  const c = pagina();
  const titles = (id, data) => [...sin(c.with({ P: place(id), DATA: data }, "semaphoreHtml(P, DATA, byCode(DATA))")).matchAll(/<div class="mz-stitle">([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(titles("paita", datos()), ["Aviso de lluvias", "Quebradas", "El río"]);
  assert.deepEqual(titles("la-legua", datos()), ["El río Piura · Puente Eguiguren", "Aviso de lluvias", "Quebradas"]);
  // Quebradas sin zonas en la ciudad y el Bajo Piura: la primera oración a la vista y el resto plegado.
  const data = datos();
  data.sources = [...data.sources, { source: "senamhi_wfs_quebradas", ok: true, last_success_utc: "2026-11-28T21:20:00Z" }];
  data.ravine_warnings = null;
  const html = sin(c.with({ P: place("catacaos"), DATA: data }, "semaphoreHtml(P, DATA, byCode(DATA))"));
  const row = html.slice(html.indexOf('<div class="mz-stitle">Quebradas'));
  assert.ok(row.includes('<p class="mz-stext">No hay aviso de activación de quebradas vigente (consultado a las 16:20). <a href="quebradas.html#distrito=200105">Ver Catacaos en Quebradas</a></p>'), row);
  assert.ok(row.includes('<details class="fold mz-fold"><summary><span>Por qué el aviso casi nunca marca el Bajo Piura</span></summary><p>Es un aviso para huaicos:'), row);
  // ravineText, entero, como antes.
  assert.ok(sin(c.with({ P: place("catacaos"), DATA: data }, "ravineText(P, DATA)")).startsWith("No hay aviso de activación de quebradas vigente (consultado a las 16:20). Es un aviso para huaicos:"));
  // Fuera de la ciudad y el Bajo Piura, sin plegable; con la consulta caída (D89), tampoco.
  assert.ok(!sin(c.with({ P: place("chulucanas"), DATA: data }, "semaphoreHtml(P, DATA, byCode(DATA))")).includes("mz-fold"));
  assert.ok(!sin(c.with({ P: place("catacaos"), DATA: datos() }, "semaphoreHtml(P, DATA, byCode(DATA))")).includes("Por qué el aviso casi nunca"));
});

test("D96: el tablero, una oración arriba, las ocho provincias y todos los distritos del mapa", () => {
  const els = {};
  const el = (id) => (els[id] ||= { id, hidden: false, innerHTML: "", textContent: "", dataset: {}, addEventListener() {}, setAttribute() {}, querySelector: () => null });
  const c = cargar({ ahora: AHORA });
  const nav = navegador();
  // Como tests/js/mi-zona-d94.test.mjs: los elementos que se miran guardan lo que reciben; lo demás, de juguete.
  const real = nav.document;
  const mine = new Set(["mz-lead", "mz-timing", "mz-dmap"]);
  nav.document = new Proxy(real, { get: (t, k) => (k === "getElementById" ? (id) => (mine.has(id) ? el(id) : t.getElementById(id)) : t[k]) });
  Object.assign(c.global, nav);
  c.run(read("../../site/js/mi-zona.js"));
  c.global.CFG = { frame: { lon0: -81.5, lat0: -4, kx: 100, ky: 100 }, places: PLACES, zones: {}, facts: {} };
  c.run("MZ = CFG");
  c.run("drawFind(null)");
  assert.equal(els["mz-lead"].textContent, "Elija su distrito o centro poblado y vea cómo están ahí el río, la lluvia y las quebradas.");
  assert.equal(els["mz-timing"].hidden, true);
  c.run(`drawFind("no-existe")`);
  assert.ok(els["mz-lead"].textContent.startsWith("No encontramos «no-existe». Elija su distrito"));
  // Las ocho provincias (PROVINCES, comun.js), en orden alfabético, después de «Bajo Piura» y «Todas».
  assert.deepEqual(JSON.parse(c.run("JSON.stringify(provinces())")), ["Ayabaca", "Huancabamba", "Morropón", "Paita", "Piura", "Sechura", "Sullana", "Talara"]);
  // En el mapa, cada distrito es un enlace: a su ficha o, si todavía no está en places.json, a su distrito en Lluvia.
  const ring = [[-80.7, -5.2], [-80.6, -5.2], [-80.6, -5.1], [-80.7, -5.2]];
  const feat = (ubigeo, name) => ({ properties: { ubigeo, name, province: "Talara" }, geometry: { type: "Polygon", coordinates: [ring] } });
  c.with({ GEO: { features: [feat(place("paita").ubigeo, "Paita"), feat("200701", "Pariñas")] } }, "mz.geo = GEO");
  c.run("drawDistrictMap(null)");
  const svg = els["mz-dmap"].innerHTML;
  assert.ok(svg.includes('<a href="#lugar=paita" tabindex="-1"><path'), svg.slice(0, 300));
  assert.ok(svg.includes('<a href="lluvia.html#distrito=200701" tabindex="-1"><path') || PLACES.some((p) => p.ubigeo === "200701"), svg.slice(0, 600));
});

test("D96: mi-zona.html, la oración antes del buscador y el aviso del Bajo Piura debajo del veredicto", () => {
  const html = read("../../site/mi-zona.html");
  assert.ok(!html.includes('id="mz-find-msg"'));
  assert.ok(html.indexOf('id="mz-lead"') < html.indexOf('id="mz-form"'));
  const at = (id) => html.indexOf(`id="${id}"`);
  assert.ok(at("mz-verdict") < at("mz-timing") && at("mz-timing") < at("stale-st") && at("stale-st") < at("mz-sema"));
  assert.ok(at("mz-timing") < at("mz-body"));
  // Los estilos de la lista de la fila del río, como .hl-notes (D88).
  const css = read("../../site/css/style.css");
  assert.match(css, /\.mz-notes \{ list-style: none; margin: 4px 0 0; padding: 0; max-width: 60em; font-size: 14px; line-height: 20px;/);
  assert.match(css, /\.mz-notes \.mz-lab \{ font-weight: 600; color: var\(--ink\); \}/);
});
