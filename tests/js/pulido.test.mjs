// D77 (pulido tras la auditoría del 20-dic): el buscador de Lluvia no se borra al refrescar, Mi zona pide quebradas.json
// solo al abrir un lugar y dice cuántos lugares tiene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const AHORA = "2026-12-20T17:20:00Z";
const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;

test("Lluvia: el redibujo no borra lo que se escribe en el buscador; elegir un distrito sí lo pone", () => {
  const c = cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora: AHORA });
  const input = { value: "cata" };
  const otro = {};
  c.global.document = { activeElement: input, getElementById: (id) => (id === "lv-q" ? input : null) };
  const d = { name: "Catacaos" };
  // Redibujo de cada actualización (tick o datos nuevos) con la persona escribiendo: queda lo escrito.
  c.with({ d }, "syncQuery(d, false)");
  assert.equal(input.value, "cata");
  // Al elegir un distrito (Enter, la lista, el mapa), el buscador lo muestra aunque tenga el foco.
  c.with({ d }, "syncQuery(d, true)");
  assert.equal(input.value, "Catacaos");
  // Sin el foco en el buscador, el redibujo muestra el distrito elegido.
  input.value = "";
  c.global.document.activeElement = otro;
  c.with({ d }, "syncQuery(d, false)");
  assert.equal(input.value, "Catacaos");
  // Sin distrito elegido no toca nada.
  input.value = "pi";
  c.with({ d: null }, "syncQuery(d, true)");
  assert.equal(input.value, "pi");
});

function miZona(fetches) {
  const c = cargar({ ahora: AHORA });
  const fetch = (url) => { fetches.push(String(url)); return new Promise(() => {}); };
  Object.assign(c.global, navegador({ fetch }));
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" };
  c.run("MZ = CFG");
  return c;
}

test("Mi zona: la lista de lugares no pide quebradas.json; la ficha de un lugar sí, una vez (auditoría D7)", () => {
  const fetches = [];
  const c = miZona(fetches);
  assert.ok(!fetches.includes("data/quebradas.json"), fetches.join(", "));
  c.global.location.hash = "#lugar=catacaos";
  c.run("mzDraw(false)");
  c.run("mzDraw(false)");
  assert.equal(fetches.filter((u) => u === "data/quebradas.json").length, 1, fetches.join(", "));
});

// D96: el párrafo de arriba con cuántos lugares hay y adónde ir con los demás distritos (MZ_OTHERS) ya no está; cuántos
// lugares hay sale solo en la lista vacía, mientras places.json no tenga los 65 distritos.
test("Mi zona dice cuántos lugares tiene", () => {
  const c = miZona([]);
  const towns = PLACES.filter((p) => p.kind !== "distrito").length;
  assert.equal(PLACES.length, 71);
  assert.equal(c.run("coverageText()"), `${PLACES.length} lugares de Piura: ${PLACES.length - towns} distritos y ${towns} centros poblados`);
  assert.equal(c.run("typeof MZ_OTHERS"), "undefined");
});
