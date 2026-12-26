// D81 (paquete 2 del diagnóstico de usabilidad del 22-dic): lo que recomiendan SENAMHI e INDECI según lo que pasa
// (actionsFor, actionsNow, actionsNowHtml y placeActions), el resumen de tres filas de la portada (frontRowsHtml), las
// estaciones plegadas y sin el Tumbes, y Mi zona que recuerda el lugar. Con el latest.json de prueba (28-nov-2026,
// 16:36 en Lima: Simón Rodríguez en rojo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada, navegador } from "./dom-juguete.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const BASE = fixture();
const AHORA = Date.parse(BASE.generated_at_utc) + 10 * 60e3;
const H = 3600e3;
// Las de pipeline/config/actions.yml que usa el recuadro (tests/test_paquete2_d81.py comprueba que estén ahí).
const ACTIONS = [
  { id: "alerta", title: "Si su municipalidad o el COER Piura anuncian una alerta de inundación", quote: "Pon en práctica tu Plan Familiar de Emergencia.", source: "INDECI, campaña", url: "https://www.gob.pe/indeci" },
  { id: "lluvias", title: "Ante lluvias intensas", quote: "Se recomienda a la población proteger y reforzar el techo de sus viviendas.", source: "INDECI, Nota de Prensa N.° 400-2026 (28 nov 2026)", url: "https://www.gob.pe/1482292" },
  { id: "lluvias-3", level: 3, title: "Con un aviso de lluvias de nivel 3 (fuerte, naranja)", quote: "Mantente informado y sigue las recomendaciones de las autoridades.", source: "SENAMHI en gob.pe", url: "https://www.gob.pe/9323" },
  { id: "lluvias-4", level: 4, title: "Con un aviso de lluvias de nivel 4 (extremo, rojo)", quote: "Ten mucha precaución. Mantente informado y sigue las recomendaciones de las autoridades.", source: "SENAMHI en gob.pe", url: "https://www.gob.pe/9323" },
  { id: "rio-crecido", title: "Con el río crecido", quote: "Nunca se debe intentar cruzar ríos, quebradas o zonas donde el agua haya incrementado su caudal, ya sea caminando o en vehículo.", source: "INDECI, Nota de Prensa N.° 219-2026 (28 set 2026)", url: "https://www.gob.pe/1449826" },
];
// Un día del aviso de lluvias por distrito (D61) con el aviso 486 del latest.json de prueba.
const dia = (levels) => ({ date: "2026-11-28", warnings: [{ number: 486, title: "PRECIPITACIONES", level: 4 }], places: {}, pending: [],
  districts: Object.fromEntries(Object.entries(levels).map(([u, level]) => [u, { level, share: 1 }])) });
function datos({ chira = "rojo", lluvia = null } = {}) {
  const d = structuredClone(BASE);
  d.actions = ACTIONS;
  d.stations.find((s) => s.code === "47E0B1DE").status = chira;
  d.rain_warning_areas = lluvia ? [dia(lluvia)] : [];
  return d;
}
const llano = (g) => JSON.parse(JSON.stringify(g));

test("Qué recomiendan ahora: con el río en naranja o rojo al día y con un aviso de lluvias de nivel 3 o 4 en Piura", () => {
  const c = cargar({ ahora: AHORA });
  assert.deepEqual(llano(c.with({ data: datos() }, "actionsNow(data)")),
    [{ why: "El río Chira está en rojo en Pte. Simón Rodríguez.", ids: ["rio-crecido"] }]);
  // Amarillo no: solo naranja o rojo.
  assert.deepEqual(llano(c.with({ data: datos({ chira: "amarillo" }) }, "actionsNow(data)")), []);
  // Nivel 3 en un distrito y 2 en otro: lo del nivel 3, con cuántos distritos.
  assert.deepEqual(llano(c.with({ data: datos({ chira: "normal", lluvia: { 200101: 3, 200104: 2 } }) }, "actionsNow(data)")),
    [{ why: "Aviso de lluvias de SENAMHI de nivel 3 (fuerte) en 1 de los 65 distritos de Piura.", ids: ["lluvias-3", "lluvias"] }]);
  // Solo nivel 2: nada.
  assert.deepEqual(llano(c.with({ data: datos({ chira: "normal", lluvia: { 200101: 2 } }) }, "actionsNow(data)")), []);
  // Primero el río.
  const ambos = llano(c.with({ data: datos({ lluvia: { 200101: 4 } }) }, "actionsNow(data)"));
  assert.deepEqual(ambos.map((g) => g.ids[0]), ["rio-crecido", "lluvias-4"]);
  // Revisión: con el dato viejo, el color de su último dato cuenta mientras sigue vigente (D49), dicho en pasado; vencido,
  // no.
  const tarde = cargar({ ahora: AHORA + 5 * H });
  assert.deepEqual(llano(tarde.with({ data: datos() }, "actionsNow(data)")),
    [{ why: "El río Chira estaba en rojo en Pte. Simón Rodríguez a las 16:00; no hay dato después.", ids: ["rio-crecido"] }]);
  const vencido = cargar({ ahora: AHORA + 30 * H });
  assert.deepEqual(llano(vencido.with({ data: datos() }, "actionsNow(data)")), []);
});

test("Qué recomiendan ahora: las citas con su fuente y su lugar en Qué hacer; sin las recomendaciones con id, nada", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos({ lluvia: { 200101: 3 } });
  const html = c.with({ data }, "actionsNowHtml(actionsNow(data), data)");
  assert.match(html, /<h2 class="todo-h" id="todo-h">Qué recomiendan SENAMHI e INDECI en estos casos<\/h2>/);
  assert.ok(html.indexOf("«Nunca se debe intentar cruzar ríos") < html.indexOf("«Mantente informado"));
  for (const id of ["rio-crecido", "lluvias-3", "lluvias", "alerta"]) assert.ok(html.includes(`href="que-hacer.html#${id}"`), id);
  assert.match(html, /no este observatorio/);
  assert.match(html, /<a href="tel:115">115<\/a>/);
  // Un latest.json de antes de D81 (sin id): el recuadro no sale.
  const viejo = { ...data, actions: ACTIONS.map(({ id, level, ...a }) => a) };
  assert.equal(c.with({ data: viejo }, "actionsNowHtml(actionsNow(data), data)"), "");
});

test("D87: portada en cuatro filas (Río Piura, Río Chira, Lluvias y Quebradas); el río de más color, primero", () => {
  const c = cargarPortada({ ahora: AHORA });
  const titles = (html) => [...html.matchAll(/<p class="hl-shead"><span>([^<]+)/g)].map((m) => m[1].trim());
  const html = c.with({ data: datos({ lluvia: { 200101: 2 } }) }, "state.data = data; frontRowsHtml(data)");
  // El Chira en rojo va primero y lleva la línea de INDECI; el Piura, normal, no.
  assert.deepEqual(titles(html), ["Río Chira", "Río Piura", "Lluvias", "Quebradas"]);
  const [chira, piura] = html.split('<div class="hl-srow').slice(1, 3);
  assert.match(chira, /<span class="chip s-r">.*ROJO<\/span>/);
  assert.match(chira, /No cruce el río ni las quebradas crecidas, a pie ni en vehículo \(INDECI\)\. <a href="que-hacer\.html#rio-crecido">Qué hacer<\/a>/);
  assert.doesNotMatch(piura, /INDECI/);
  // D88: la nota, un dato por línea con su etiqueta.
  assert.match(chira, /<li><span class="hl-lab">Bajo Piura:<\/span> el Chira no pasa por ahí<\/li>/);
  assert.match(html, /<li><span class="hl-lab">Hoy:<\/span> aviso en 1 de los 65 distritos de Piura, nivel 2 \(moderado\)/);
  // Con el mismo color, el Piura primero.
  assert.deepEqual(titles(c.with({ data: datos({ chira: "normal" }) }, "state.data = data; frontRowsHtml(data)")), ["Río Piura", "Río Chira", "Lluvias", "Quebradas"]);
  // Sin aviso de lluvias hoy.
  const sin = c.with({ data: datos({ chira: "normal" }) }, "state.data = data; data.weather_warnings = []; frontRowsHtml(data)");
  assert.match(sin, /SIN AVISO POR AHORA<\/span><\/span><\/p><ul class="hl-notes" role="list"><li><span class="hl-lab">Hoy:<\/span> sin aviso de lluvias de SENAMHI para Piura en la última consulta<\/li><\/ul>/);
  // Con Ñácara en rojo, la fila del Piura lo dice con la oración de llegada (bajoSummary, corta desde D88), en lugar de la
  // lista de estaciones.
  const nacara = datos({ chira: "normal" });
  nacara.stations.find((s) => s.code === "47E0415A").status = "rojo";
  const up = c.with({ data: nacara }, "state.data = data; frontRowsHtml(data)");
  assert.match(up, /<span class="hl-lab">Aguas arriba:<\/span> Puente Ñácara en rojo/);
  assert.doesNotMatch(up, /Puente Ñácara, [\d  ]+ m³\/s/);
  // El HTML de la portada: las filas entre el título y el acceso a Mi zona; un solo bloque para compartir; sin el recuadro.
  const index = leer("index.html");
  const order = ['id="contenido"', 'id="stale-st"', 'id="hl-sema"', 'class="hl-mz"', 'class="share hl-share"', 'id="summary"'];
  assert.deepEqual(order.map((k) => index.indexOf(k)), order.map((k) => index.indexOf(k)).sort((a, b) => a - b));
  assert.ok(!index.includes('id="todo-now"'));
  assert.equal(index.match(/data-share="wa"/g).length, 1);
  assert.ok(!index.includes('class="fold howto"'), "«Cómo leer el mapa» es un enlace");
  assert.match(index, /<p class="howto-link"><a href="rio.html">Cómo leer el mapa/);
});
test("D87: las demás estaciones, un plegable por río, sin la estación de la fila; abiertos solo si alguna está en color", () => {
  const html = (data) => {
    const summary = { innerHTML: "", querySelectorAll: () => [], querySelector: () => null };
    const doc = navegador().document;
    const c = cargarPortada({ ahora: AHORA, extra: { document: new Proxy(doc, { get: (t, k) => (k === "getElementById" ? (id) => (id === "summary" ? summary : t.getElementById(id)) : t[k]) }) } });
    c.with({ data }, "state.data = data; renderSummary(data)");
    return summary.innerHTML;
  };
  // El Chira en rojo es la estación de su fila: no abre el plegable del Chira.
  const rojo = html(datos());
  assert.match(rojo, /<details class="fold st-fold" data-fold="piura"><summary><span>\d+ estaciones más del río Piura y sus afluentes<\/span>/);
  assert.match(rojo, /<details class="fold st-fold" data-fold="chira"><summary><span>\d+ estaciones más del río Chira<\/span>/);
  assert.ok(!rojo.includes('data-code="210503"') && !rojo.includes('data-code="47E0B1DE"'), "sin la estación de cada fila");
  assert.ok(!rojo.includes("Río Tumbes") && !rojo.includes("El Tigre"), "el Tumbes queda en Gráficos por río");
  assert.match(rojo, /<a href="rios\.html">Gráficos por río<\/a><a href="avisos\.html">Avisos de SENAMHI vigentes<\/a><a href="rio\.html#capacidad">¿Cuánto aguanta el río\?<\/a>/);
  // Ñácara en rojo abre el del Piura.
  const nacara = datos({ chira: "normal" });
  nacara.stations.find((s) => s.code === "47E0415A").status = "rojo";
  assert.match(html(nacara), /<details class="fold st-fold" data-fold="piura" open>/);
});
test("Mi zona: lo que recomiendan para el lugar (su estación, las de aguas arriba y el aviso de lluvias del distrito)", () => {
  const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(leer("js/mi-zona.js"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" };
  c.run("MZ = CFG");
  const place = (id) => PLACES.find((p) => p.id === id);
  const groups = (id, data) => llano(c.with({ p: place(id), data }, "placeActions(p, data, byCode(data))"));
  // Catacaos (estación de referencia: la ciudad, normal) con nivel 3 en su distrito.
  const catacaos = place("catacaos").ubigeo;
  assert.deepEqual(groups("catacaos", datos({ lluvia: { [catacaos]: 3 } })),
    [{ why: "Aviso de lluvias de SENAMHI de nivel 3 (fuerte) en Catacaos.", ids: ["lluvias-3", "lluvias"] }]);
  // Amotape: su estación en rojo.
  assert.deepEqual(groups("amotape", datos()).map((g) => g.why), ["El río Chira está en rojo en Pte. Simón Rodríguez."]);
  // En la ficha, el semáforo y el recuadro van antes de los botones; en la lista, D96: la oración antes del buscador (en
  // D81, el texto iba después del buscador; ahora es una sola oración, debajo del título).
  const page = leer("mi-zona.html");
  assert.ok(page.indexOf('id="mz-sema"') < page.indexOf('id="mz-todo"') && page.indexOf('id="mz-todo"') < page.indexOf('id="mz-actions"'));
  assert.ok(page.indexOf('id="mz-lead"') < page.indexOf('id="mz-form"') && !page.includes('id="mz-find-msg"'));
  // El lugar se guarda con su nombre (D81; desde D85, sin uso en los enlaces).
  assert.match(leer("js/mi-zona.js"), /JSON\.stringify\(\{ lugar: p\.id, nombre: p\.name,/);
});

test("D85: los enlaces a Mi zona llevan siempre a la página general (antes, D81, al último lugar abierto)", () => {
  const ui = leer("js/ui.js");
  assert.doesNotMatch(ui, /mi-zona\.html#lugar=/);
  assert.doesNotMatch(ui, /hl-mz-title/);
  // Ninguna página reescribe esos enlaces y la portada dice «su distrito», sin nombre.
  for (const f of ["js/principal.js", "js/app.js", "js/comun.js", "js/mi-zona.js"]) assert.doesNotMatch(leer(f), /a\[href="mi-zona\.html"\]/);
  assert.match(leer("index.html"), /<a class="hl-mz" href="mi-zona\.html">.*<span class="hl-mz-title">¿Cómo está su distrito\?<\/span>/);
  // En el celular, «Mi zona» con su palabra y la guía en el menú «Más».
  const header = leer("_inc/header.html");
  assert.match(header, /<button class="nav-guide" type="button" data-guide-open aria-haspopup="dialog" aria-controls="guide">Guía de uso<\/button>/);
  const css = leer("css/style.css");
  assert.match(css, /@media \(max-width: 599px\) \{\n  \.guide-btn \{ display: none; \}\n  \.mz-go, \.menu > summary \{[^}]*flex-direction: column;/);
});

test("la hoja de la portada sube entera con el primer gesto sobre el contenido", () => {
  const js = leer("js/principal.js");
  assert.match(js, /if \(dy < -12 && this\.pos !== "full"\) this\.set\("full"\);/);
  // Ese gesto queda para la hoja: el contenido no se mueve (passive: false y preventDefault).
  assert.match(js, /if \(touch\.lock\) \{\n\s+if \(ev\.cancelable\) ev\.preventDefault\(\);/);
  assert.match(js, /if \(DESK\.matches \|\| ev\.deltaY <= 0 \|\| this\.pos === "full"\) return;\n\s+ev\.preventDefault\(\);/);
});
