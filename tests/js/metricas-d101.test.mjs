// D101: Mi zona cuenta cada ficha abierta en GoatCounter como «mi-zona/<id del lugar>», un evento. Solo el id: nunca
// coordenadas ni si se abrió con «Usar mi ubicación». Una vez por apertura; si count.js todavía no cargó, espera.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const SRC = readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8");

function miZona() {
  const c = cargar({});
  Object.assign(c.global, navegador());
  const calls = [];
  const timers = [];
  c.global.setTimeout = (f) => { timers.push(f); return timers.length; };
  c.run(SRC);
  c.with({ P: PLACES }, "MZ = { frame: null, places: P, zones: {}, facts: {}, write: '', ravines_doc: '' }");
  return { c, calls, timers, conGoat: () => { c.global.goatcounter = { count: (o) => calls.push(JSON.parse(JSON.stringify(o))) }; } };
}

test("la ficha cuenta como mi-zona/<id>, una vez por apertura", () => {
  const { c, calls, conGoat } = miZona();
  conGoat();
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))");
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))"); // mzDraw redibuja la misma ficha
  assert.deepEqual(calls, [{ path: "mi-zona/catacaos", title: "Catacaos", event: true }]);
  c.run("mz.counted = null"); // de vuelta al tablero (mzDraw sin lugar)
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))");
  c.run("countPlace(MZ.places.find((p) => p.id === 'sullana'))");
  assert.deepEqual(calls.map((x) => x.path), ["mi-zona/catacaos", "mi-zona/catacaos", "mi-zona/sullana"]);
});

test("abierta con «Usar mi ubicación», el conteo no lleva coordenadas ni la ubicación", () => {
  const { c, calls, conGoat } = miZona();
  conGoat();
  c.run(`mz.here = { ids: ["catacaos"], name: "Catacaos", lat: -5.2671, lon: -80.6789, accuracy: 30, cp: null }`);
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))");
  assert.equal(calls.length, 1);
  const sent = JSON.stringify(calls[0]);
  assert.doesNotMatch(sent, /-?\d+\.\d+|lat|lon|ubica|here|accuracy/i);
  // Para todos los lugares: la ruta es «mi-zona/» más un id de letras, números y guiones.
  for (const p of PLACES) assert.match(c.with({ p }, "placeCountPath(p)"), /^mi-zona\/[a-z0-9-]+$/);
});

test("si count.js no cargó todavía, espera; si no llega, no cuenta y no falla", () => {
  const { c, calls, timers, conGoat } = miZona();
  timers.length = 0; // los de la carga de la página
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))");
  assert.equal(calls.length, 0);
  assert.equal(timers.length, 1);
  conGoat();
  timers.shift()();
  assert.deepEqual(calls.map((x) => x.path), ["mi-zona/catacaos"]);
  // Sin GoatCounter (bloqueado): a lo más 20 reintentos y nada más.
  const otro = miZona();
  otro.timers.length = 0;
  otro.c.run("countPlace(MZ.places.find((p) => p.id === 'sullana'))");
  let n = 0;
  while (otro.timers.length && n < 100) { otro.timers.shift()(); n += 1; }
  assert.equal(n, 20);
});

test("A, el tablero y A otra vez antes de que cargue count.js: cuenta una vez, no dos", () => {
  const { c, calls, timers, conGoat } = miZona();
  timers.length = 0;
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))");
  c.run("mz.counted = null"); // mzDraw sin lugar
  c.run("countPlace(MZ.places.find((p) => p.id === 'catacaos'))");
  conGoat();
  while (timers.length) timers.shift()();
  assert.deepEqual(calls.map((x) => x.path), ["mi-zona/catacaos"]);
});

test("en el código: el conteo sale solo de countPlace, que mzDraw llama con el lugar", () => {
  assert.equal((SRC.match(/goatcounter/g) || []).length, 1);
  assert.match(SRC, /mz\.wasPlace = true;\n\s+countPlace\(p\);/);
  assert.match(SRC, /function placeCountPath\(p\) \{\n\s+return `mi-zona\/\$\{p\.id\}`;\n\}/);
});
