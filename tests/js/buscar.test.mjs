// Buscador de «Mi zona» (D62, ui.js): searchFold, searchPlaces y searchMeta con el índice real, armado como
// place_index de build_site.py a partir de pipeline/config/places.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { almacen, navegador } from "./dom-juguete.mjs";

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
// Lo mismo que place_index (build_site.py): id, nombre, tipo, distrito, provincia y, si los hay, los alias.
const INDEX = PLACES.map((p) => ({ id: p.id, name: p.name, kind: p.kind, district: p.district, province: p.province, ...(p.aliases.length ? { aliases: p.aliases } : {}) }));

function ui() {
  const c = cargar();
  // Con la guía ya vista: si no, ui.js la abre sola y el DOM de juguete no tiene sus pantallas.
  Object.assign(c.global, navegador({ localStorage: almacen({ "observatorio-piura:guia": "1" }) }));
  c.run(readFileSync(new URL("../../site/js/ui.js", import.meta.url), "utf8"));
  c.global.INDEX = INDEX;
  return c;
}
const buscar = (c, q, max) => JSON.parse(c.with({ q, max }, "JSON.stringify(searchPlaces(INDEX, q, max))"));
const ids = (c, q) => buscar(c, q).map((x) => x.place.id);

test("searchFold: sin tildes, la ñ como n, minúsculas y un solo espacio", () => {
  const c = ui();
  assert.equal(c.run("searchFold('  Narihualá ')"), "narihuala");
  assert.equal(c.run("searchFold('Puente Ñácara')"), "puente nacara");
  assert.equal(c.run("searchFold('La Unión—Piura')"), "la union piura");
  assert.equal(c.run("searchFold(null)"), "");
});

test("con o sin tildes y en mayúsculas da lo mismo", () => {
  const c = ui();
  for (const q of ["narihuala", "Narihualá", "NARIHUALA", "narihuála"]) assert.deepEqual(ids(c, q), ["narihuala"], q);
  assert.equal(ids(c, "la union")[0], "la-union");
  assert.equal(ids(c, "La Unión")[0], "la-union");
});

test("primero lo que empieza así, el distrito antes que sus centros poblados", () => {
  const c = ui();
  const r = ids(c, "cata");
  assert.equal(r[0], "catacaos");
  // Los centros poblados de Catacaos (La Legua, Narihualá, Pedregal Chico, Pedregal Grande, Simbilá) vienen después.
  const cps = PLACES.filter((p) => p.kind !== "distrito" && p.district === "Catacaos").map((p) => p.id).sort();
  assert.deepEqual(r.slice(1).sort(), cps);
});

test("un alias encuentra el lugar y dice cuál coincidió", () => {
  const c = ui();
  const [sojo] = buscar(c, "sojo");
  assert.equal(sojo.place.id, "miguel-checa");
  assert.equal(sojo.alias, "Sojo");
  const [tg] = buscar(c, "tambo grande");
  assert.equal(tg.place.id, "tambogrande");
  // El nombre coincide antes que el alias: «Tambogrande» empieza con «tambo» sin el alias.
  assert.equal(buscar(c, "tambo")[0].alias, null);
});

test("los dos Bellavista se distinguen por la provincia", () => {
  const c = ui();
  const r = buscar(c, "bellavista");
  assert.deepEqual(r.map((x) => x.place.id).sort(), ["bellavista", "bellavista-de-la-union"]);
  const metas = r.map((x) => c.with({ p: x.place }, "searchMeta(p)")).sort();
  assert.deepEqual(metas, ["distrito · provincia de Sechura", "distrito · provincia de Sullana"]);
  const cp = PLACES.find((p) => p.kind !== "distrito");
  assert.equal(c.with({ p: cp }, "searchMeta(p)"), `centro poblado · distrito de ${cp.district}`);
});

test("una palabra del medio también sirve; nada escrito o nada parecido, ninguno", () => {
  const c = ui();
  assert.ok(ids(c, "union").includes("la-union"));
  assert.deepEqual(buscar(c, ""), []);
  assert.deepEqual(buscar(c, "  "), []);
  assert.deepEqual(buscar(c, "lima"), []);
});

test("como mucho 8 resultados, o los que se pidan", () => {
  const c = ui();
  assert.ok(buscar(c, "a").length <= 8);
  assert.equal(buscar(c, "a", 3).length, 3);
});
