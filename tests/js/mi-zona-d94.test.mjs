// D94 (a pedido de Luis, 26-dic-2026): la página Bajo Piura pasó a Mi zona. El filtro «Bajo Piura» (#grupo=bajo-piura),
// el primero de la fila, con los lugares de places.json de la zona bajo-piura de impactos (11 distritos y 6 centros
// poblados); un grupo y una provincia no van juntos; el aviso de que el río en la ciudad no adelanta al Bajo Piura, solo
// en la ficha de esos lugares. Lo que necesita un navegador (la dirección, la redirección de bajo-piura.html) está en
// tests/navegador/bajo-piura-94.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const PLACES = JSON.parse(read("../../pipeline/config/places.json")).places;
const AHORA = "2026-11-28T21:40:00Z";
const BAJO = PLACES.filter((p) => p.impacts_anchor === "impactos.html#bajo-piura");

// mi-zona.js con un DOM de juguete; la fila de filtros (#mz-provs), el aviso (#mz-timing) y history guardan lo que reciben.
function pagina(hash = "") {
  const c = cargar({ ahora: AHORA });
  const nav = navegador();
  const els = {
    "mz-provs": { innerHTML: "", addEventListener(type, fn) { this[type] = fn; } },
    "mz-timing": { hidden: true },
  };
  const real = nav.document;
  nav.document = new Proxy(real, { get: (t, k) => (k === "getElementById" ? (id) => els[id] || t.getElementById(id) : t[k]) });
  const urls = [];
  nav.history = { replaceState: (_, __, url) => urls.push(url) };
  nav.location = { hash, href: `http://127.0.0.1/mi-zona.html${hash}`, pathname: "/mi-zona.html", search: "" };
  Object.assign(c.global, nav);
  c.run(read("../../site/js/mi-zona.js"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" };
  c.run("MZ = CFG");
  return { c, els, urls };
}

const ids = (c, filtro, data = fixture()) => JSON.parse(c.with({ DATA: data, F: filtro }, "JSON.stringify(boardPlaces(DATA, F).map((p) => p.id))"));

test("el grupo Bajo Piura: los 17 lugares de la zona bajo-piura de impactos, 11 distritos y 6 centros poblados", () => {
  assert.equal(BAJO.length, 17);
  assert.equal(BAJO.filter((p) => p.kind === "distrito").length, 11);
  assert.equal(BAJO.filter((p) => p.kind !== "distrito").length, 6);
  const { c } = pagina();
  const grupo = ids(c, { group: "bajo-piura", prov: "", text: "" });
  assert.deepEqual([...grupo].sort(), BAJO.map((p) => p.id).sort());
  // Sin datos, el mismo grupo (por nombre).
  assert.deepEqual([...ids(c, { group: "bajo-piura", prov: "", text: "" }, null)].sort(), BAJO.map((p) => p.id).sort());
  // Sin grupo, como antes: todos.
  assert.equal(ids(c, { group: "", prov: "", text: "" }).length, PLACES.length);
  assert.equal(ids(c, { prov: "", text: "" }).length, PLACES.length);
  // Con lo escrito, dentro del grupo: «bell» no trae a Bellavista (Sullana).
  assert.deepEqual(ids(c, { group: "bajo-piura", prov: "", text: "bell" }), ["bellavista-de-la-union"]);
  assert.equal(c.with({ F: { group: "bajo-piura", prov: "", text: "bellavista" } }, "bestMatch(F).id"), "bellavista-de-la-union");
  assert.equal(c.with({ F: { group: "", prov: "", text: "bellavista" } }, "bestMatch(F).id"), "bellavista");
});

test("la dirección: #grupo=bajo-piura; un grupo que no existe no filtra", () => {
  assert.equal(pagina("#grupo=bajo-piura").c.run("groupOfHash()"), "bajo-piura");
  assert.equal(pagina("#grupo=otro").c.run("groupOfHash()"), "");
  assert.equal(pagina("#lugar=catacaos").c.run("groupOfHash()"), "");
  assert.equal(pagina("").c.run("groupOfHash()"), "");
  // Al abrir mi-zona.html#grupo=bajo-piura, el tablero sale con el grupo.
  const { c } = pagina("#grupo=bajo-piura");
  assert.equal(c.run("board.group"), "bajo-piura");
});

test("la fila de filtros: «Bajo Piura» primero, después «Todas» y las provincias; un grupo y una provincia no van juntos", () => {
  const { c, els, urls } = pagina();
  const html = els["mz-provs"].innerHTML;
  const botones = [...html.matchAll(/<button [^>]*data-(group|prov)="([^"]*)"[^>]*>([^<]+)<\/button>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(botones[0], ["group", "bajo-piura", "Bajo Piura"]);
  assert.deepEqual(botones[1], ["prov", "", "Todas"]);
  assert.ok(botones.slice(2).every(([k]) => k === "prov"));
  // Un toque en «Bajo Piura»: el grupo, sin provincia, y la dirección #grupo=bajo-piura sin hashchange.
  const toque = (dataset) => els["mz-provs"].click({ target: { closest: () => ({ dataset }) } });
  c.run('board.prov = "Sullana"');
  toque({ group: "bajo-piura" });
  assert.equal(c.run("board.group"), "bajo-piura");
  assert.equal(c.run("board.prov"), "");
  assert.equal(urls.at(-1), "/mi-zona.html#grupo=bajo-piura");
  // Una provincia (o «Todas») deja el grupo y la dirección sin él.
  toque({ prov: "Piura" });
  assert.equal(c.run("board.group"), "");
  assert.equal(c.run("board.prov"), "Piura");
  assert.equal(urls.at(-1), "/mi-zona.html");
});

test("el texto de la lista nombra el grupo", () => {
  const { c } = pagina("#grupo=bajo-piura");
  const count = { textContent: "" };
  c.global.document = new Proxy(c.global.document, { get: (t, k) => (k === "getElementById" ? (id) => (id === "mz-count" ? count : t.getElementById(id)) : t[k]) });
  c.run("board.count = null; drawBoard(null)");
  assert.equal(count.textContent, `17 de ${PLACES.length} lugares del Bajo Piura. Primero, los de aviso de lluvias más alto hoy.`);
});

test("el aviso del Bajo Piura, solo en la ficha de los lugares del grupo", () => {
  for (const p of PLACES) {
    const { c, els } = pagina(`#lugar=${p.id}`);
    c.run("mzDraw(false)");
    assert.equal(els["mz-timing"].hidden, p.impacts_anchor !== "impactos.html#bajo-piura", p.id);
  }
});

test("el aviso vuelve a plegarse al cambiar de lugar, no con cada dibujo del mismo lugar", () => {
  const { c, els } = pagina("#lugar=catacaos");
  const fold = { open: false };
  els["mz-timing"].querySelector = () => fold;
  c.run("mzDraw(false)");
  fold.open = true;
  c.run("mzDraw(false)");
  assert.equal(fold.open, true);
  c.global.location.hash = "#lugar=pedregal-grande";
  c.run("mzDraw(false)");
  assert.equal(fold.open, false);
  assert.equal(els["mz-timing"].hidden, false);
});

test("mi-zona.html: el aviso con el texto de la página Bajo Piura y sin el enlace a su mapa", () => {
  const html = read("../../site/mi-zona.html");
  assert.match(html, /<div class="notice mz-timing" id="mz-timing" hidden>/);
  assert.ok(html.indexOf('id="mz-timing"') < html.indexOf('class="mz-charts"'));
  assert.ok(!html.includes("bajo-piura.html") && !html.includes('id="mz-bajo"'));
  assert.match(html, /<p class="pc-label" id="mz-prov-l" style="margin: 0">Zona o provincia<\/p>/);
});
