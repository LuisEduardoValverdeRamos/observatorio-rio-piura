// Lluvia, «Últimos 7 días» y zonas en el mapa (D66, site/js/lluvia.js): la semana por zona con data/rain_days.json y
// la lluvia del día de latest.json, el color por milímetros, la calificación de SENAMHI aparte, lo que dice cada celda,
// la semana seca y el contorno de cada zona.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const NB = " ";
const AHORA = "2026-12-17T15:20:00Z"; // 10:20 de Lima

function cargarLluvia() {
  const c = cargar({ ahora: AHORA });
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

// Parte de rain_zones.yml: zonas por distrito y por código de estación.
const CFG = {
  zones: [
    { id: "piura-alto", title: "Río Piura, antes de la ciudad", short: "Alto Piura", districts: ["Chulucanas", "Morropón"], stations: ["P-5.3398_-79.8579"] },
    { id: "ciudad-bajo-piura", title: "Ciudad de Piura y Bajo Piura", short: "Ciudad y Bajo Piura", districts: ["Piura", "Catacaos"], stations: ["105063"] },
    { id: "chira-alto", title: "Parte alta del río Chira", short: "Alto Chira", districts: ["Lancones"] },
    { id: "bajo-chira", title: "Bajo Chira", short: "Bajo Chira", districts: ["Sullana"] },
  ],
  other: { stations: ["100105"] },
  names: { MALACASI: "Malacasí" },
};

// El archivo del pipeline: el 10-dic, Lancones con 102,9 mm sin calificación; el 12, Chulucanas extremadamente lluvioso;
// el 13, sin lista; Malacasí entra en Alto Piura por su código; Porculla, en «otras».
const ARCHIVO = {
  days: [
    { date: "2026-12-10", stations: { "105070": 4.1, "P-4.5_-80.2": 102.9, "105063": 0, "100105": 50 } },
    { date: "2026-12-11", stations: { "105070": 0, "P-4.5_-80.2": 2.3, "105063": 0.4, "P-5.3398_-79.8579": 22.9 }, levels: { "P-5.3398_-79.8579": 1 } },
    { date: "2026-12-12", stations: { "105070": 33.1, "P-4.5_-80.2": 0, "105063": 0 }, levels: { "105070": 3 } },
    { date: "2026-12-14", stations: { "105070": 0, "105063": 0 } },
    { date: "2026-12-15", stations: { "105070": 1.7, "105063": 0 } },
  ],
  places: {
    "105070": { name: "CHULUCANAS", district: "CHULUCANAS" },
    "P-4.5_-80.2": { name: "LANCONES", district: "LANCONES" },
    "105063": { name: "SAN MIGUEL", district: "CATACAOS" },
    "P-5.3398_-79.8579": { name: "MALACASI", district: "SALITRAL" },
    "100105": { name: "PORCULLA", district: "HUARMACA" },
  },
};
// latest.json: la lluvia del 16-dic, con el nombre pegado al código y una repetida; nada del Bajo Chira.
const DATOS = { rain_day: { date: "2026-12-16", stations: [
  { code: "105070", name: "CHULUCANAS", district: "CHULUCANAS", value_mm: 45.8, extreme: "Día extremadamente lluvioso", extreme_level: 3 },
  { code: "P-4.5_-80.2_LANCONES", name: "LANCONES", district: "LANCONES", value_mm: 24.6, extreme: "Día muy lluvioso", extreme_level: 2 },
  { code: "P-4.5_-80.2_LANCONES-2", name: "LANCONES", district: "LANCONES", value_mm: 3, extreme: null, extreme_level: null },
  { code: "105063", name: "SAN MIGUEL", district: "CATACAOS", value_mm: 0.8, extreme: null, extreme_level: null },
] } };

const semana = (c, archivo = ARCHIVO, datos = DATOS) => JSON.parse(c.with({ A: archivo, D: datos, CFG }, "JSON.stringify(rainWeekCells(rainWeekData(A, D), CFG))"));

test("la semana: 7 días seguidos hasta el último, una fila por zona en el orden de la página", () => {
  const rows = semana(cargarLluvia());
  assert.deepEqual(rows.map((r) => r.zone.id), ["piura-alto", "chira-alto", "ciudad-bajo-piura", "bajo-chira"]);
  assert.deepEqual(rows[0].cells.map((c) => c.date), ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
  const [alto, chira, ciudad, bajo] = rows.map((r) => Object.fromEntries(r.cells.map((c) => [c.date.slice(8), c])));
  // El 16 viene de latest.json: el máximo de las repetidas y la calificación de cada una.
  assert.deepEqual([alto["16"].mm, alto["16"].level, alto["16"].top], [45.8, 3, "Chulucanas"]);
  assert.deepEqual([chira["16"].mm, chira["16"].level], [24.6, 2]);
  // Lancones, 102,9 mm sin calificación: el número manda el color; la calificación queda en 0.
  assert.deepEqual([chira["10"].mm, chira["10"].level], [102.9, 0]);
  // Malacasí entra en Alto Piura por su código, aunque su distrito (Salitral) no esté en la lista; Porculla no cuenta.
  assert.deepEqual([alto["11"].mm, alto["11"].level, alto["11"].best], [22.9, 1, "Malacasí"]);
  assert.equal(alto["10"].mm, 4.1);
  // Un día sin lista y una zona sin estaciones: sin dato.
  assert.equal(alto["13"].n, 0);
  assert.ok(Object.values(bajo).every((c) => c.n === 0));
  assert.deepEqual([ciudad["16"].mm, ciudad["16"].n, ciudad["16"].wet], [0.8, 1, 1]);
});

test("cada celda: el color por milímetros, la nube por la calificación y lo que dice con el mouse o el teclado", () => {
  const c = cargarLluvia();
  assert.deepEqual([0, 0.2, 4.9, 5, 19.9, 20, 49.9, 50, 102.9].map((mm) => c.with({ mm }, "rwBin(mm)")), ["m0", "m1", "m1", "m2", "m2", "m3", "m3", "m4", "m4"]);
  const rows = semana(c);
  const tip = (z, d) => c.with({ R: rows[z].zone, C: rows[z].cells[d] }, "rainWeekTip(R, C)").replace(/[  ]/g, " ");
  assert.equal(tip(0, 6), "Alto Piura · mié 16 dic: máximo 45,8 mm en Chulucanas; llovió en 1 de 1 estación. Calificación más alta de SENAMHI: extremadamente lluvioso (Chulucanas).");
  assert.equal(tip(1, 0), "Alto Chira · jue 10 dic: máximo 102,9 mm en Lancones; llovió en 1 de 1 estación. Ninguna con calificación de SENAMHI.");
  assert.equal(tip(2, 0), "Ciudad y Bajo Piura · jue 10 dic: no llovió en su estación.");
  assert.equal(tip(3, 0), "Bajo Chira · jue 10 dic: SENAMHI no publicó dato de sus estaciones.");
  const html = c.with({ rows }, "rainWeekHtml(rows)").replace(/[  ]/g, " ");
  // El 13 no tiene lista: se dice cuántos días tienen dato. Sin la línea de «lo más fuerte» (D67).
  assert.ok(html.startsWith('<p class="rw-dry rw-gap">Hay dato de 6 días de los últimos 7.</p><div class="rw-wrap">'), html.slice(0, 200));
  const lleno = { ...ARCHIVO, days: [...ARCHIVO.days, { date: "2026-12-13", stations: { "105063": 0 } }] };
  assert.ok(c.with({ rows: semana(c, lleno) }, "rainWeekHtml(rows)").startsWith('<div class="rw-wrap">'));
  // Un solo lugar del Tab en la tabla: la primera celda; las demás, con las flechas.
  assert.equal((html.match(/tabindex="0"/g) || []).length, 1);
  assert.equal((html.match(/tabindex="-1"/g) || []).length, 27);
  // La ficha va fuera de la caja que se desliza.
  assert.ok(html.indexOf('id="rw-tt"') > html.indexOf("</table></div>"));
  // El color manda (D67): el número se ve en las celdas de 20 mm o más y en la columna de ayer; en las demás, solo para
  // los lectores de pantalla (y en la ficha).
  assert.match(html, /<td class="c m4" tabindex="-1" data-tip="Alto Chira · jue 10 dic: máximo 102,9 mm[^"]*"><span>102,9<span class="sr-only"> mm<\/span><\/span><\/td>/);
  assert.match(html, /<td class="c m1" tabindex="0" data-tip="Alto Piura · jue 10 dic[^"]*"><span class="sr-only">4,1<span class="sr-only"> mm<\/span><\/span><\/td>/);
  assert.match(html, /<td class="c m3 rw-ayer" tabindex="-1" data-tip="Alto Piura · mié 16 dic[^"]*"><span>45,8<span class="sr-only"> mm<\/span><\/span><svg class="ri rw-ri"[^>]*><use href="#ri-rc3"\/><\/svg><span class="sr-only">, extremadamente lluvioso en alguna estación<\/span><\/td>/);
  assert.match(html, /<td class="c m1 rw-ayer" tabindex="-1" data-tip="Ciudad y Bajo Piura · mié 16 dic[^"]*"><span>0,8<span class="sr-only"> mm<\/span><\/span><\/td>/);
  assert.match(html, /<td class="c nd" tabindex="-1"[^>]*><span class="sr-only">sin dato<\/span><\/td>/);
  // La columna de ayer, destacada; los demás días, con su día de la semana.
  assert.match(html, /<th scope="col"><span>jue<\/span>10<\/th>/);
  assert.match(html, /<th scope="col" class="rw-ayer"><span>Ayer<\/span>16 dic<\/th><\/tr>/);
  // Una sola leyenda (los milímetros): la de la calificación de SENAMHI va solo en el mapa. La nota dice qué son las
  // zonas y lleva a cómo funciona el río.
  assert.equal((html.match(/<ul class="rw-key"/g) || []).length, 1);
  assert.ok(!html.includes("Leyenda: calificación"));
  assert.match(html, /<p class="bp-small rw-note">Cada día, de 07:00 a 07:00: el color es la mayor lluvia entre las estaciones de la zona \(las zonas, según a dónde va el agua\); la nube, la calificación más alta de SENAMHI\. La lluvia de la sierra llega al río horas después \(<a href="rio\.html">cómo funciona el río<\/a>\)\.<\/p>/);
  // Una tabla de verdad, con su título para los lectores de pantalla y los encabezados de fila y de columna.
  assert.match(html, /<table class="rw-table"><caption class="sr-only">/);
  assert.equal((html.match(/<th scope="row">/g) || []).length, 4);
  assert.equal((html.match(/<th scope="col"/g) || []).length, 8);
});

test("semana seca: una línea y la tabla plegada; sin ningún dato, lo dice", () => {
  const c = cargarLluvia();
  const seco = { days: ARCHIVO.days.map((d) => ({ ...d, stations: Object.fromEntries(Object.keys(d.stations).map((k) => [k, 0.3])), levels: {} })), places: ARCHIVO.places };
  const rows = semana(c, seco, { rain_day: null });
  const html = c.with({ rows }, "rainWeekHtml(rows)");
  assert.ok(html.startsWith('<p class="rw-dry">Sin lluvia relevante en los 5 días con dato de los últimos 7 en las cuatro zonas: ninguna estación pasó de 1 mm en un día.</p><details class="rw-more">'), html.slice(0, 200));
  // Con un solo día con dato, «el único día».
  const uno = { days: [{ date: "2026-12-16", stations: { "105070": 0.2 } }], places: ARCHIVO.places };
  assert.ok(c.with({ rows: semana(c, uno, { rain_day: null }) }, "rainWeekHtml(rows)").startsWith('<p class="rw-dry">Sin lluvia relevante en el único día con dato de los últimos 7 en las cuatro zonas'));
  // Con los 7 días, «los últimos 7 días».
  const dias = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"];
  const siete = { days: dias.map((date) => ({ date, stations: { "105070": 0.2 } })), places: ARCHIVO.places };
  const html7 = c.with({ rows: semana(c, siete, { rain_day: null }) }, "rainWeekHtml(rows)");
  assert.ok(html7.startsWith('<p class="rw-dry">Sin lluvia relevante en los últimos 7 días en las cuatro zonas'), html7.slice(0, 120));
  assert.equal(c.with({ A: { days: [] } }, "rainWeekData(A, { rain_day: null })"), null);
});

test("contorno de una zona: los tramos que no comparten dos de sus distritos", () => {
  const c = cargarLluvia();
  // Dos cuadrados lado a lado: el lado común no es contorno.
  const a = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], b = [[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]];
  const edges = c.with({ a, b }, "zoneOutline([a, b])");
  assert.equal(edges.length, 6);
  assert.ok(!edges.some(([p, q]) => p[0] === 1 && q[0] === 1));
  // El centro, pesado por el área: en el medio de los dos.
  assert.deepEqual(JSON.parse(c.with({ a, b }, "JSON.stringify(ringsCenter([a, b]).map((v) => Math.round(v * 100) / 100))")), [1, 0.5]);
  // El Salitral de las zonas es el de Sullana; el de Morropón no entra por nombre.
  const f = (name, province) => ({ properties: { name, province } });
  const zona = { districts: ["Salitral", "Sullana"] };
  assert.deepEqual(JSON.parse(c.with({ zona, F: [f("Salitral", "Morropón"), f("Salitral", "Sullana"), f("Sullana", "Sullana")] }, "JSON.stringify(zoneFeatures(zona, F).map((x) => x.properties.province))")), ["Sullana", "Sullana"]);
  // «Tambo Grande» en rain_zones.yml es «Tambogrande» en INEI; el Salitral de Morropón se sombrea con la parte alta del Piura.
  const alto = { id: "piura-alto", districts: ["Tambo Grande", "Chulucanas"] };
  assert.deepEqual(JSON.parse(c.with({ alto, F: [f("Tambogrande", "Piura"), f("Salitral", "Morropón"), f("Salitral", "Sullana")] }, "JSON.stringify(zoneFeatures(alto, F).map((x) => x.properties.name + '|' + x.properties.province))")), ["Tambogrande|Piura", "Salitral|Morropón"]);
});
