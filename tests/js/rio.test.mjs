// Nodos vivos de «Cómo funciona el río» (site/js/rio.js, D69): cada estación de la espina con su estado de latest.json,
// escrito y en el borde del nodo; sin dato, el nodo queda neutro. D93: una página por río (rio.html y rio-chira.html),
// con el selector entre las dos, la nota de estación retirada de comun.js (D84) y los datos de Poechos, San Lorenzo y
// la presa Sullana en el Chira.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";

const ARCHIVOS = ["js/comun.js", "js/rio.js"];
const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const plano = (t) => String(t).replace(/\s/g, " ");
const N = " ";

// Una página mínima: las etapas con estación, con su nodo, su línea de estado y su nota; y las líneas de datos del Chira.
function pagina(codes, datos = []) {
  const stages = codes.map((code) => {
    const node = { dataset: {}, attrs: {}, title: "", toggleAttribute(n, on) { if (on) this.attrs[n] = ""; else delete this.attrs[n]; }, setAttribute(n, v) { this.attrs[n] = v; } };
    const now = { innerHTML: "", hidden: true };
    const note = { innerHTML: "", hidden: true };
    return { dataset: { station: code }, node, now, note, querySelector: (sel) => ({ ".rio-node": node, ".rio-now": now, ".rio-note": note })[sel] || null };
  });
  const lines = datos.map((d) => ({ dataset: { dato: d }, innerHTML: "", hidden: true }));
  const all = { ".rio-station[data-station]": stages, ".rio-dato[data-dato]": lines };
  return { stages, lines, document: { querySelectorAll: (sel) => all[sel] || [] } };
}

test("con dato al día: el estado escrito, el caudal y la hora, en el nodo y en la línea bajo el nombre", () => {
  const data = fixture();
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-28T21:40:00Z" });
  const { stages, document } = pagina(["47E0415A", "47E0522C", "210503"]);
  c.with({ document, D: data }, "paintRiver(D)");
  assert.deepEqual(stages.map((s) => plano(s.node.attrs["aria-label"])), [
    "Puente Ñácara: normal · 200 m³/s · dato de las 15:00",
    "Tambogrande: normal · 351 m³/s · dato de las 15:00",
    "Puente Eguiguren: normal · 523 m³/s · dato de las 16:00",
  ]);
  assert.ok(stages.every((s) => s.node.title === s.node.attrs["aria-label"] && s.node.dataset.tone === "normal" && !("data-old" in s.node.attrs)));
  // Nunca solo el color (D51): la etiqueta con ícono y palabra.
  assert.equal(plano(stages[0].now.innerHTML), '<span class="chip s-n"><svg class="i" aria-hidden="true" focusable="false"><use href="#i-circle-check"/></svg>NORMAL</span> 200 m³/s · dato de las 15:00');
  assert.ok(stages.every((s) => s.now.hidden === false));
  // D93: sin nada que decir de la estación, la nota queda oculta.
  assert.ok(stages.every((s) => s.note.hidden === true && s.note.innerHTML === ""));
});

test("sin dato al día: neutro, salvo un último dato en color, que lo conserva con borde punteado (D49)", () => {
  const data = fixture();
  // Ocho horas después del último dato.
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-29T05:40:00Z" });
  const nacara = data.stations.find((s) => s.code === "47E0415A");
  const { stages, document } = pagina(["47E0415A"]);
  c.with({ document, D: data }, "paintRiver(D)");
  assert.equal(stages[0].node.dataset.tone, "none");
  // D80: si estaba normal, se dice, en pasado.
  assert.equal(plano(stages[0].node.title), "Puente Ñácara: estaba normal, sin dato reciente · último dato 200 m³/s el 28 nov a las 15:00");
  assert.match(stages[0].now.innerHTML, /ESTABA NORMAL · 28 NOV, 15:00<\/span> último/);

  const rojo = { ...nacara, status: "rojo", value: 1200 };
  const otra = pagina(["47E0415A"]);
  c.with({ document: otra.document, D: { ...data, stations: [rojo] } }, "paintRiver(D)");
  assert.equal(otra.stages[0].node.dataset.tone, "rojo");
  assert.ok("data-old" in otra.stages[0].node.attrs);
  assert.equal(plano(otra.stages[0].node.title), "Puente Ñácara: rojo, sin dato reciente · último dato 1 200 m³/s el 28 nov a las 15:00");

  assert.equal(plano(c.with({ S: { ...nacara, value: null, time_local: null }, D: data }, "riverNodeLabel(S, D)")), "Puente Ñácara: sin dato en 72 horas");
});

test("una estación que no viene en latest.json deja su nodo como estaba, neutro y sin línea de estado", () => {
  const data = fixture();
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-28T21:40:00Z" });
  const { stages, document } = pagina(["210503"]);
  c.with({ document, D: { ...data, stations: data.stations.filter((s) => s.code !== "210503") } }, "paintRiver(D)");
  assert.equal(stages[0].node.dataset.tone, undefined);
  assert.equal(stages[0].node.title, "");
  assert.equal(stages[0].now.hidden, true);
  assert.equal(stages[0].note.hidden, true);
});

test("D93: Tambogrande retirada por SENAMHI (D84) lleva el texto de comun.js (offlineNote), no otro", () => {
  const data = fixture();
  data.sources = (data.sources || []).map((x) => (x.source === "senamhi_api_stations" ? { ...x, last_success_utc: "2026-11-28T21:20:00Z" } : x));
  const tg = data.stations.find((s) => s.code === "47E0522C");
  Object.assign(tg, { value: null, time_local: null, gone_since: "2026-11-28T17:43:00Z", pechp_ref: null });
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-28T21:40:00Z" });
  const { stages, document } = pagina(["47E0522C"]);
  c.with({ document, D: data }, "paintRiver(D)");
  const esperado = c.with({ S: tg, D: data }, "offlineNote(S, D)");
  // D92: el texto de estación retirada es «SENAMHI la retiró de su monitoreo de caudal el …» (goneText).
  assert.ok(esperado.startsWith("SENAMHI la retiró de su monitoreo de caudal el 28 nov"), esperado);
  assert.equal(stages[0].note.innerHTML, esperado);
  assert.equal(stages[0].note.hidden, false);
  assert.match(stages[0].now.innerHTML, /SIN DATO<\/span> en las últimas 72 horas/);
  // rio.js no escribe un texto propio de estación retirada.
  assert.ok(!/dejó de publicar|la retiró de su monitoreo/.test(leer("js/rio.js").replace(/^\s*\/\/.*$/gm, "")));
});

test("D93: Poechos, San Lorenzo y la presa Sullana, con su fecha y su fuente; sin dato, la línea queda oculta", () => {
  const data = fixture();
  data.pechp = {
    date: "2026-12-24", url: "https://www.gob.pe/23713-consultar-informe-hidrometeorologico-diario-del-sistema-de-rios-chira-piura",
    rows: [
      { label: "Poechos: volumen almacenado", unit: "mmc", at_07h: 52.1 },
      { label: "Poechos: descarga total al Chira", unit: "m3/s", at_07h: 1000 },
      { label: "Río Chira en la presa Sullana", unit: "m3/s", at_07h: 1360 },
    ],
  };
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-28T21:40:00Z" });
  const { lines, document } = pagina([], ["poechos", "san-lorenzo", "sullana"]);
  c.with({ document, D: data }, "paintRiver(D)");
  const pechp = '(<a href="https://www.gob.pe/23713-consultar-informe-hidrometeorologico-diario-del-sistema-de-rios-chira-piura" rel="noopener">PECHP</a>).';
  assert.deepEqual(lines.map((l) => l.innerHTML), [
    `Llenado de Poechos: 30,8${N}% el 27 nov (SENAMHI). Descarga de Poechos al Chira: 1${N}000${N}m³/s el 24 dic a las 07:00 ${pechp}`,
    `Llenado de San Lorenzo: 68,8${N}% el 27 nov (SENAMHI).`,
    `Río Chira en la presa Sullana: 1${N}360${N}m³/s el 24 dic a las 07:00 ${pechp}`,
  ]);
  assert.ok(lines.every((l) => l.hidden === false));

  // Sin informe del PECHP ni reservorios.
  const vacia = pagina([], ["poechos", "san-lorenzo", "sullana"]);
  c.with({ document: vacia.document, D: { ...data, pechp: null, reservoirs: [] } }, "paintRiver(D)");
  assert.ok(vacia.lines.every((l) => l.hidden === true && l.innerHTML === ""));
});

// El selector, en el HTML de las dos páginas.
function selector(html) {
  const nav = html.match(/<nav class="rio-pick" aria-label="Elegir el río">(.*?)<\/nav>/s);
  assert.ok(nav, "falta el selector");
  return [...nav[1].matchAll(/<a href="([^"]+)"( aria-current="page")?>([^<]+)<\/a>/g)].map((m) => [m[1], Boolean(m[2]), m[3]]);
}

test("D93: el selector de las dos páginas: Río Piura y Río Chira, enlaces entre sí, con la página actual marcada", () => {
  const piura = leer("rio.html"), chira = leer("rio-chira.html");
  assert.deepEqual(selector(piura), [["rio.html", true, "Río Piura"], ["rio-chira.html", false, "Río Chira"]]);
  assert.deepEqual(selector(chira), [["rio.html", false, "Río Piura"], ["rio-chira.html", true, "Río Chira"]]);
  // Va al inicio, antes del título.
  for (const html of [piura, chira]) assert.ok(html.indexOf('class="rio-pick"') < html.indexOf("<h1>"));
  assert.match(piura, /<h1>Cómo funciona el río Piura<\/h1>/);
  assert.match(chira, /<h1>Cómo funciona el río Chira<\/h1>/);
  // En el menú, una sola entrada, a rio.html.
  const menu = leer("_inc/header.html");
  assert.equal((menu.match(/Cómo funciona el río/g) || []).length, 1);
  assert.ok(menu.includes('<a href="rio.html">Cómo funciona el río</a>') && !menu.includes("rio-chira.html"));
});

test("D93: rio.html deja a Poechos en dos líneas, lleva el Bajo Piura a Mi zona y conserva #capacidad y #tiempos", () => {
  const piura = leer("rio.html");
  const box = piura.match(/<div class="rio-card rio-card-short" id="poechos">(.*?)<\/div>/s)[1];
  assert.deepEqual([...box.matchAll(/<p>(.*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, "")), [
    "Poechos no está en este río: está en el Chira.",
    "Al Piura solo le llega el canal Daniel Escobar, de riego (70 m³/s de diseño). Ver río Chira",
  ]);
  assert.ok(box.includes('<a href="rio-chira.html#poechos">Ver río Chira</a>'));
  assert.ok(!piura.includes("Esquema de Poechos") && !piura.includes("2 945"));
  assert.ok(piura.includes('<a href="mi-zona.html#grupo=bajo-piura">') && !piura.includes('href="bajo-piura.html"'));
  assert.ok(piura.includes('id="capacidad"') && piura.includes('id="tiempos"'));
  // Las tres estaciones llevan el lugar de la nota (Tambogrande, retirada desde el 23-dic).
  assert.equal((piura.match(/<p class="rio-note" hidden><\/p>/g) || []).length, 3);
});

test("D93: rio-chira.html, en el orden del agua, con cada estación en vivo y el esquema de Poechos", () => {
  const chira = leer("rio-chira.html");
  const river = chira.slice(chira.indexOf('<div class="rio">'), chira.indexOf('<section class="rio-tail"'));
  assert.deepEqual([...river.matchAll(/<(?:section|div) class="rio-[\w -]+" id="([\w-]+)"/g)].map((m) => m[1]),
    ["lluvia", "frontera", "ciruelo", "alamor", "ardilla", "poechos", "lagartera", "sullana", "amotape", "capacidad", "desembocadura", "mar"]);
  assert.deepEqual([...river.matchAll(/data-station="(\w+)"/g)].map((m) => m[1]),
    ["47E0C74E", "47E9177A", "47E0D438", "47E09732", "47E0F2D4", "47E0B1DE"]);
  assert.deepEqual([...river.matchAll(/data-dato="([\w-]+)"/g)].map((m) => m[1]), ["poechos", "san-lorenzo", "sullana"]);
  // Cada estación, con su línea de estado y su nota.
  assert.equal((river.match(/<p class="rio-now" hidden><\/p>/g) || []).length, 6);
  assert.equal((river.match(/<p class="rio-note" hidden><\/p>/g) || []).length, 6);
  const poechos = river.slice(river.indexOf('id="poechos"'), river.indexOf('class="rio-leg"', river.indexOf('id="poechos"')));
  assert.match(poechos, /<details class="rio-more">.*?aria-label="Esquema del río Chira/s);
  assert.ok(poechos.includes("2 945 m³/s") && poechos.includes("abril de 2023"));
  // Los afluentes van al costado de la espina.
  for (const id of ["frontera", "alamor", "lagartera"]) assert.match(river, new RegExp(`class="rio-stage rio-station rio-trib" id="${id}"`));
  // Sin hora de llegada: lo dice, y no hay píldoras de horas.
  assert.ok(chira.includes("El observatorio no tiene estimación de cuánto tarda el agua en bajar por el Chira"));
  assert.ok(!/\d\s*h<\/strong>/.test(river));
  assert.ok(chira.indexOf('src="js/comun.js"') < chira.indexOf('src="js/rio.js"'));
});

test("D93: la fila del Chira de la portada, la ficha de sus estaciones y Gráficos por río llevan a rio-chira.html", () => {
  const principal = leer("js/principal.js"), app = leer("js/app.js");
  assert.match(principal, /riverRowHtml\(amotape, "Río Chira", "en Amotape", data, \[.*?\], `<a href="rio-chira\.html">Cómo funciona el río Chira<\/a>`\)/);
  assert.ok(principal.includes('href="${s.river_id === "chira" ? "rio-chira.html" : "rio.html"}"'));
  assert.ok(app.includes('<a href="rio-chira.html#poechos">') && !app.includes("rio.html#poechos"));
});
