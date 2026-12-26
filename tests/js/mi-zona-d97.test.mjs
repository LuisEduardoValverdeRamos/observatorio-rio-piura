// D97: «Usar mi ubicación» en Mi zona (mi-zona.js): el distrito por punto en polígono, los distritos para elegir si el
// margen de precisión toca más de uno, fuera de Piura, el centro poblado cercano, la línea de la ficha y «Cerca de
// usted» con los centros poblados del aviso de quebradas. Con dos distritos cuadrados de prueba, lado a lado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const NB = " ";
const cuadro = (ubigeo, name, lon, lat, side = 0.1) => ({
  type: "Feature",
  properties: { ubigeo, name, province: "Piura" },
  geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + side, lat], [lon + side, lat + side], [lon, lat + side], [lon, lat]]] },
});
// Catacaos a la izquierda (lon -80.7 a -80.6) y Cura Mori a la derecha (-80.6 a -80.5), de -5.3 a -5.2.
const GEO = { type: "FeatureCollection", features: [cuadro("200105", "Catacaos", -80.7, -5.3), cuadro("200115", "Cura Mori", -80.6, -5.3)] };
const PLACES = [
  { id: "catacaos", kind: "distrito", name: "Catacaos", ubigeo: "200105", lat: -5.25, lon: -80.65 },
  { id: "cura-mori", kind: "distrito", name: "Cura Mori", ubigeo: "200115", lat: -5.25, lon: -80.55 },
  { id: "narihuala", kind: "centro poblado", name: "Narihualá", district: "Catacaos", ubigeo: "200105", lat: -5.26, lon: -80.66 },
];

function pagina() {
  const c = cargar({ ahora: "2026-11-28T21:40:00Z" });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.with({ P: PLACES, G: GEO }, "MZ = { frame: null, places: P, zones: {}, facts: {}, write: '', ravines_doc: '' }; mz.geo = G");
  return c;
}
const elegir = (c, lon, lat, acc) => JSON.parse(c.with({ G: GEO, P: PLACES, pt: [lon, lat], acc }, `JSON.stringify((() => { const r = locateChoice(G, P, pt, acc); return { kind: r.kind, place: r.place && r.place.id, cp: r.cp && r.cp.id, list: r.list && r.list.map((x) => x.place ? x.place.id : x.f.properties.ubigeo) }; })())`));

test("dentro de un distrito, lejos del borde: se abre ese distrito; con un centro poblado a menos de 2 km, se ofrece", () => {
  const c = pagina();
  assert.deepEqual(elegir(c, -80.68, -5.22, 200), { kind: "place", place: "catacaos", cp: null });
  // A unos 1,1 km de Narihualá.
  assert.deepEqual(elegir(c, -80.65, -5.255, 200), { kind: "place", place: "catacaos", cp: "narihuala" });
});

test("en el borde: si el margen toca más de un distrito, no se elige solo; se muestran para escoger", () => {
  const c = pagina();
  // A unos 220 m del límite entre los dos, con 500 m de margen.
  assert.deepEqual(elegir(c, -80.602, -5.25, 500).list, ["catacaos", "cura-mori"]);
  assert.equal(elegir(c, -80.602, -5.25, 500).kind, "pick");
  // Con 100 m de margen, alcanza para elegir.
  assert.deepEqual(elegir(c, -80.602, -5.25, 100), { kind: "place", place: "catacaos", cp: null });
  // Fuera del polígono pero a menos del margen (el borde de Piura): se pregunta, no se elige solo.
  assert.deepEqual(elegir(c, -80.702, -5.25, 500), { kind: "pick", list: ["catacaos"] });
});

test("un distrito con un hueco (Sullana alrededor de Bellavista): el punto del hueco es solo del distrito de adentro", () => {
  const c = pagina();
  const anillo = (x0, y0, d) => [[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]];
  const geo = { type: "FeatureCollection", features: [
    { type: "Feature", properties: { ubigeo: "200601", name: "Sullana" }, geometry: { type: "Polygon", coordinates: [anillo(-80.8, -4.95, 0.2), anillo(-80.72, -4.87, 0.04)] } },
    { type: "Feature", properties: { ubigeo: "200602", name: "Bellavista" }, geometry: { type: "Polygon", coordinates: [anillo(-80.72, -4.87, 0.04)] } },
  ] };
  const places = [{ id: "sullana", kind: "distrito", name: "Sullana", ubigeo: "200601" }, { id: "bellavista-sullana", kind: "distrito", name: "Bellavista", ubigeo: "200602" }];
  assert.equal(c.with({ G: geo, P: places }, "locateChoice(G, P, [-80.70, -4.85], 30).place.id"), "bellavista-sullana");
  assert.equal(c.with({ G: geo, P: places }, "locateChoice(G, P, [-80.77, -4.92], 30).place.id"), "sullana");
});

test("fuera de Piura, en la costa y con un margen enorme", () => {
  const c = pagina();
  assert.deepEqual(elegir(c, -77.04, -12.05, 50), { kind: "outside" });
  // A unos 400 m del borde (un muelle, una caleta): se ofrece el distrito, no «fuera de Piura».
  assert.deepEqual(elegir(c, -80.7037, -5.25, 20), { kind: "pick", list: ["catacaos"] });
  // Más distritos que MZ_PICK_MAX dentro del margen: muy imprecisa.
  const muchos = { type: "FeatureCollection", features: Array.from({ length: 8 }, (_, i) => cuadro(`2001${String(i).padStart(2, "0")}`, `D${i}`, -80.7 + i * 0.01, -5.3, 0.01)) };
  assert.equal(c.with({ G: muchos, P: [] }, "locateChoice(G, P, [-80.66, -5.295], 20000).kind"), "vague");
});

test("la línea de la ficha y «Cerca de usted»: tres centros poblados del aviso a menos de 5 km, con nivel y distancia", () => {
  const c = pagina();
  c.run(`mz.here = { ids: ["catacaos", "narihuala"], name: "Catacaos", lat: -5.25, lon: -80.65, accuracy: 30, cp: MZ.places[2] }`);
  const line = c.run("locatedHtml(mz.here)");
  assert.match(line, /Ubicación aproximada: Catacaos\. <a href="#" data-mz-relocate>Cambiar<\/a> <a href="#lugar=narihuala">¿Está en Narihualá\?<\/a>/);
  // ravinePlacesDoc comprueba que el archivo sea del aviso vigente: aquí, el archivo tal cual.
  c.run("ravinePlacesDoc = (doc) => doc");
  c.run(`mz.ravines = { places: [
    { name: "Lejos", ubigeo: "200115", level: 4, at: [-80.55, -5.25] },
    { name: "Simbilá", ubigeo: "200105", level: 3, at: [-80.651, -5.252] },
    { name: "Pedregal", ubigeo: "200105", level: 2, at: [-80.66, -5.26] },
    { name: "Monte Sullón", ubigeo: "200105", level: 2, at: [-80.63, -5.24] },
    { name: "Otro", ubigeo: "200105", level: 2, at: [-80.62, -5.23] },
  ] }`);
  const html = c.with({ D: fixture() }, "nearHtml(mz.here, D)").replaceAll(NB, " ");
  assert.match(html, /^<h2 class="mz-near-h" id="mz-near-h">Cerca de usted, en el aviso de quebradas de SENAMHI<\/h2><ul>/);
  const items = [...html.matchAll(/<li><b>([^<]+)<\/b>[^:]*: nivel (\d), a ([^<]+)<\/li>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(items.map((x) => x[0]), ["Simbilá", "Pedregal", "Monte Sullón"]);
  assert.equal(items[0][2], "250 m");
  assert.match(items[1][2], /^1,\d km$/);
  assert.match(html, /<p class="t12 muted">Es la lista de SENAMHI por centro poblado, no una evaluación de su casa\.<\/p>$/);
  // Con un margen de más de 1 km, se dice que las distancias son aproximadas.
  c.run("mz.here.accuracy = 3000");
  assert.match(c.with({ D: fixture() }, "nearHtml(mz.here, D)").replaceAll(NB, " "), /Su ubicación tiene un margen de unos 3 km: las distancias son aproximadas\.<\/p>$/);
  // Ninguno a menos de 5 km: el bloque no sale.
  c.run(`mz.ravines = { places: [{ name: "Lejos", ubigeo: "200115", level: 4, at: [-80.3, -5.25] }] }`);
  assert.equal(c.with({ D: fixture() }, "nearHtml(mz.here, D)"), "");
});

test("las opciones y lo que no se guarda: la posición no va a la dirección ni al almacenamiento", () => {
  const js = readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8");
  assert.match(js, /const MZ_LOCATE = \{ enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 \};/);
  // getCurrentPosition solo dentro de locateMe (al tocar el botón), nunca al cargar.
  assert.equal(js.split("getCurrentPosition").length - 1, 1);
  const body = js.slice(js.indexOf("function locateMe"), js.indexOf("// La geometría de los distritos"));
  assert.doesNotMatch(body, /localStorage|sessionStorage|fetch\([^M]|latitude[^;]*location\.hash/);
  // rememberZone guarda el lugar, sin coordenadas.
  assert.doesNotMatch(js.slice(js.indexOf("function rememberZone"), js.indexOf("function rememberZone") + 400), /lat|lon/);
  const html = readFileSync(new URL("../../site/mi-zona.html", import.meta.url), "utf8");
  assert.match(html, /<button type="button" class="btn" id="mz-locate">.*Usar mi ubicación<\/button>\s*<span class="t12 muted">Su ubicación no sale de su teléfono\.<\/span>/s);
});

// ---------- Arreglos antes de publicar (pedido de Luis, 26-dic-2026) ----------

const REAL = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
function real() {
  const c = cargar({ ahora: "2026-11-28T21:40:00Z" });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.with({ P: REAL }, "MZ = { frame: null, places: P, zones: {}, facts: {}, write: '', ravines_doc: '' }");
  return c;
}
// «Pte.» (Pte. Simón Rodríguez) no termina oración.
const sentences = (html) => html.replace(/<[^>]+>/g, "").replace(/Pte\.\s/g, "Pte ").split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ])/).filter(Boolean);

test("con zonas de quebradas en el distrito, la última oración del veredicto junta los dos avisos; tres oraciones como máximo", () => {
  const c = real();
  const sullana = "MZ.places.find((x) => x.id === 'sullana')";
  // Las zonas y el aviso de lluvias, fijados (sus cálculos tienen sus propias pruebas).
  c.run(`placeRavines = () => ({ st: { kind: "zones", rw: {} }, zones: [{ level: 4 }, { level: 3 }], max: 4, last: [] })`);
  c.run(`placeRainToday = () => ({ kind: "level", level: 4 })`);
  c.run(`placeRain = () => ({ today: { date: todayLima(), level: 4 }, days: [{ date: todayLima(), level: 4 }, { date: nextDay(todayLima()), level: 3 }] })`);
  const v = c.with({ D: fixture() }, `placeVerdict(${sullana}, D)`);
  const s = sentences(v);
  assert.ok(s.length <= 3, v);
  assert.equal(s.at(-1), "Rigen avisos de lluvias de nivel 4 y de quebradas de nivel 4; el de lluvias, mañana baja a nivel 3.");
  // Sin aviso de lluvias hoy ni después: solo el de quebradas.
  c.run(`placeRainToday = () => ({ kind: "none" })`);
  c.run(`placeRain = () => ({ today: { date: todayLima(), level: 0 }, days: [] })`);
  assert.equal(sentences(c.with({ D: fixture() }, `placeVerdict(${sullana}, D)`)).at(-1), "Rige un aviso de quebradas de nivel 4.");
  // Sin zonas en el distrito: el veredicto de siempre, sin quebradas.
  c.run(`placeRavines = () => ({ st: { kind: "zones", rw: {} }, zones: [], max: 0, last: [] })`);
  assert.doesNotMatch(c.with({ D: fixture() }, `placeVerdict(${sullana}, D)`), /quebradas/);
});

test("Lancones: Alamor no va en «Aguas arriba», sino en «También en el distrito»", () => {
  const c = real();
  const lan = REAL.find((x) => x.id === "lancones");
  assert.deepEqual(lan.upstream, ["47E9177A"]);
  assert.deepEqual(lan.also_in_district, ["47E0D438"]);
  const html = c.with({ D: fixture() }, "riverRowHtml(MZ.places.find((x) => x.id === 'lancones'), D, byCode(D))");
  assert.match(html, /<li><span class="mz-lab">También en el distrito:<\/span> río Alamor: Alamor, /);
  assert.doesNotMatch(html.match(/Aguas arriba:<\/span>[^<]*/)[0], /Alamor/);
});

test("los dos Salitral se distinguen: el buscador, la línea de la ubicación y el mensaje de WhatsApp llevan la provincia", () => {
  const c = real();
  const id = (x) => `MZ.places.find((p) => p.id === '${x}')`;
  assert.equal(c.run(`uniqueName(${id("salitral-morropon")})`), "Salitral (Morropón)");
  assert.equal(c.run(`uniqueName(${id("salitral-sullana")})`), "Salitral (Sullana)");
  assert.equal(c.run(`uniqueName(${id("catacaos")})`), "Catacaos");
  assert.equal(c.run(`searchMeta(${id("salitral-morropon")})`), "distrito · provincia de Morropón");
  assert.match(c.with({ D: fixture() }, `placeShareText(${id("salitral-sullana")}, D)`), /^\*🌊 Salitral \(Sullana\)\* · /);
  c.run(`openLocated = openLocated; mz.here = null`);
  c.with({}, `mz.here = { ids: ["salitral-morropon"], name: uniqueName(${id("salitral-morropon")}), lat: -5.34, lon: -79.84, accuracy: 30, cp: null }`);
  assert.match(c.run("locatedHtml(mz.here)"), /Ubicación aproximada: Salitral \(Morropón\)\./);
});
