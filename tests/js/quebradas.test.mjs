// Quebradas (D59, D60): el aviso de activación de quebradas de SENAMHI en la página (ravineState, comun.js; qbVerdict y
// el tooltip, quebradas.js), en la portada y en Lluvia (ravineShort, ravineNoticeHtml, comun.js), y las etiquetas,
// figuras y contornos de cada nivel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

// Reloj de las pruebas: 15-dic-2026, 16:00 en Lima.
const AHORA = "2026-12-15T21:00:00Z";
const z = (district, level = 2, province = "Talara", near = false) => ({ lat: -4.6, lon: -81.2, level, province, district, city_or_lower: near });
const aviso = (zones, date = "2026-12-15") => ({ date, zones, texts: [], source: "SENAMHI PHISIS (WFS)", fetched_at_utc: "2026-12-15T19:22:00Z" });
// Hoy, 15 dic: 7 zonas de nivel 2 (4 en La Brea, 2 en Pariñas, 1 en Marcavelica).
const HOY = aviso([...Array(4).fill(z("La Brea")), ...Array(2).fill(z("Pariñas")), z("Marcavelica", 2, "Sullana")]);
// 13 dic, en pocas zonas: nivel 4 en Marcavelica y La Brea, nivel 3 en cuatro distritos de Ayabaca.
const FUERTE = aviso([z("Marcavelica", 4, "Sullana"), z("Marcavelica", 4, "Sullana"), z("La Brea", 4), z("Suyo", 3, "Ayabaca"),
  z("Paimas", 3, "Ayabaca"), z("Frías", 3, "Ayabaca"), z("Ayabaca", 3, "Ayabaca"), z("Lancones", 2, "Sullana")]);

const comun = () => cargar({ ahora: AHORA });

function pagina() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/quebradas.js", import.meta.url), "utf8"));
  return c;
}

test("veredicto con las zonas de hoy, todas de nivel 2", () => {
  const v = pagina().with({ rw: HOY }, "qbVerdict(rw)");
  // Sin «ninguna en la ciudad ni el Bajo Piura»: el aviso casi nunca marca zonas en terreno plano y lo dice la nota fija.
  assert.equal(v, "SENAMHI marca 7 zonas de Piura donde pueden activarse quebradas hasta el 16 dic a las 13:00: en La Brea, "
    + "Pariñas y Marcavelica. Todas son de nivel 2.");
});

test("veredicto con nivel 4: cuántos distritos, dónde está lo más grave y la ciudad y el Bajo Piura", () => {
  const rw = aviso([...FUERTE.zones, z("Catacaos", 2, "Piura", true)]);
  assert.equal(pagina().with({ rw }, "qbVerdict(rw)"),
    "SENAMHI marca 9 zonas de Piura donde pueden activarse quebradas hasta el 16 dic a las 13:00, en 8 distritos. "
    + "Las de nivel 4, magnitud extrema, están en Marcavelica y La Brea. En la ciudad y el Bajo Piura: Catacaos (nivel 2).");
});

// Fuente del aviso en sources (run.SourceTracker): respondió (ok) o falló, con la hora de su último éxito.
const fuente = (ok, last = "2026-12-15T20:22:00Z") => [{ source: "senamhi_wfs_quebradas", ok, last_attempt_utc: "2026-12-15T21:00:00Z", last_success_utc: last }];
const estado = (c, data) => JSON.parse(c.with({ data }, "JSON.stringify(ravineState(data))"));
const linea = (c, data) => c.with({ data }, "ravineStateText(ravineState(data))");

test("estado (a): la fuente respondió sin zonas o el aviso venció: «sin aviso vigente», con la hora de la consulta", () => {
  const c = comun();
  // Respuesta sin zonas.
  const vacio = { ravine_warnings: aviso([], null), sources: fuente(true) };
  assert.equal(estado(c, vacio).kind, "none");
  assert.equal(linea(c, vacio), "Sin aviso de activación de quebradas vigente · consultado a las 15:22");
  // El aviso del 14 dic venció hoy a las 13:00: no se repite como vigente, y se sabe cuál venció.
  const vencido = { ravine_warnings: aviso(HOY.zones, "2026-12-14"), sources: fuente(true) };
  const st = estado(c, vencido);
  assert.equal(st.kind, "none");
  assert.equal(st.expired.date, "2026-12-14");
  assert.equal(linea(c, vencido), "Sin aviso de activación de quebradas vigente · consultado a las 15:22");
  // Nunca el ambiguo «todavía no hay dato» ni «ninguna en la ciudad».
  assert.doesNotMatch(linea(c, vacio) + linea(c, vencido), /Todavía|ninguna/);
});

test("estado (b): la consulta falló: «no pudimos consultar desde las…», con la hora de su último éxito", () => {
  const c = comun();
  const caido = { ravine_warnings: null, sources: fuente(false, "2026-12-15T17:20:00Z") };
  assert.equal(estado(c, caido).kind, "failed");
  assert.equal(linea(c, caido), "No pudimos consultar el aviso de quebradas desde las 12:20");
  // Desde ayer, con la fecha.
  assert.equal(linea(c, { sources: fuente(false, "2026-12-14T22:00:00Z") }), "No pudimos consultar el aviso de quebradas desde el 14 dic a las 17:00");
  // Con un aviso guardado que ya venció: no se sabe si hay uno nuevo, así que no se dice «sin aviso».
  assert.equal(estado(c, { ravine_warnings: aviso(HOY.zones, "2026-12-14"), sources: fuente(false) }).kind, "failed");
  // Sin la fuente en sources (latest.json anterior a D59) o sin un éxito: sin hora.
  assert.equal(linea(c, {}), "No pudimos consultar el aviso de quebradas");
  assert.equal(linea(c, { sources: fuente(false, null) }), "No pudimos consultar el aviso de quebradas");
});

test("estado con la fuente caída y un aviso guardado que sigue vigente: se muestra, con la advertencia", () => {
  const c = pagina();
  const data = { ravine_warnings: HOY, sources: fuente(false, "2026-12-15T19:22:00Z") };
  const st = estado(c, data);
  assert.equal(st.kind, "zones");
  assert.ok(st.failed && st.since === "2026-12-15T19:22:00Z");
  const when = c.with({ data }, "qbWhenHtml(ravineState(data), data)");
  assert.match(when, /^<strong>No pudimos consultar el aviso de quebradas desde las 14:22: se muestra el último aviso que trajimos, que sigue vigente\.<\/strong> Aviso de corto plazo: rige 24 horas, del 15 dic, 13:00 al 16 dic, 13:00\./);
  // Con la fuente al día, sin advertencia.
  const ok = { ravine_warnings: HOY, sources: fuente(true) };
  assert.equal(estado(c, ok).failed, false);
  assert.doesNotMatch(c.with({ data: ok }, "qbWhenHtml(ravineState(data), data)"), /No pudimos/);
  // Sin aviso vigente: cuál venció; sin consulta: dónde ver el aviso oficial.
  const vencido = { ravine_warnings: aviso(HOY.zones, "2026-12-14"), sources: fuente(true) };
  assert.equal(c.with({ data: vencido }, "qbWhenHtml(ravineState(data), data)"), "El aviso del 14 dic, con 7 zonas, venció hoy a las 13:00.");
  assert.match(c.with({ data: { sources: fuente(false) } }, "qbWhenHtml(ravineState(data), data)"), /aviso oficial de SENAMHI/);
});

test("el veredicto cambia solo: con zonas, la etiqueta del nivel mayor y el texto; sin zonas, la línea del estado", () => {
  const c = pagina();
  const dom = {};
  // $ (comun.js) busca en document.getElementById: un documento de juguete con los elementos que toca renderQbHead.
  c.global.document = { getElementById: (id) => (dom[id] ||= { id, dataset: {}, hidden: false, innerHTML: "", textContent: "" }) };
  const pintar = (data) => {
    c.with({ data }, "renderQbHead(data, ravineState(data))");
    return { v: dom["qb-verdict"].innerHTML, tone: dom["qb-head"].dataset.tone, state: dom["qb-head"].dataset.state };
  };
  const con = pintar({ ravine_warnings: FUERTE, sources: fuente(true) });
  assert.equal(con.state, "zones");
  assert.equal(con.tone, "rojo");
  assert.match(con.v, /^<span class="chip s-r.*NIVEL 4.*<\/span> SENAMHI marca 8 zonas/);
  const sin = pintar({ ravine_warnings: aviso([], null), sources: fuente(true) });
  assert.equal(sin.state, "none");
  assert.equal(sin.tone, "");
  assert.equal(sin.v, "Sin aviso de activación de quebradas vigente · consultado a las 15:22");
  assert.equal(pintar({ sources: fuente(false) }).state, "failed");
});

test("tooltip de una zona: nivel con su nombre, distrito, texto de SENAMHI y vigencia", () => {
  const c = pagina();
  const rw = { ...HOY, texts: [{ level: 2, description: "Ante el pronóstico de lluvias es probable…", recommendation: "Atentos." }] };
  const html = c.with({ rw }, "qbTipHtml(rw.zones[0], rw)");
  assert.match(html, /NIVEL 2/);
  assert.match(html, /<strong>La Brea<\/strong> <span class="muted">\(Talara\)<\/span>/);
  assert.match(html, /SENAMHI: «Ante el pronóstico de lluvias es probable…»/);
  assert.match(html, /Rige hasta el 16 dic a las 13:00\./);
});

test("contorno de una zona grande: un trazado cerrado con el color de su nivel; sin contorno, nada", () => {
  const c = pagina();
  c.run("qb.proj = { lon0: -81.24, lat0: -4.14, kx: 100, ky: 100 }");
  const zona = { ...z("Suyo", 3, "Ayabaca"), outline: [[-80.5, -4.5], [-80.4, -4.5], [-80.4, -4.6]] };
  assert.equal(c.with({ zona }, "qbOutline(zona)"), '<path class="qo l3" d="M74.0 36.0L84.0 36.0L84.0 46.0Z"/>');
  assert.equal(c.with({ zona }, "qbOutline(zona, ' on')"), '<path class="qo l3 on" d="M74.0 36.0L84.0 36.0L84.0 46.0Z"/>');
  assert.equal(c.with({ zona: z("Paimas") }, "qbOutline(zona)"), "");
  // Un punto dentro del triángulo cuenta como la zona; uno afuera, no.
  assert.ok(c.with({ zona }, "qbInside(zona, 82, 40)"));
  assert.ok(!c.with({ zona }, "qbInside(zona, 76, 44)"));
});

test("el encuadre de Quebradas es el de Lluvia y crece si un pueblo o una zona quedan afuera", () => {
  const c = pagina();
  const f = { lon0: -81.24, lat0: -4.14, kx: 100, ky: 100 };
  const cfg = { frame: [-81.0, -5.0, -80.0, -4.5], towns: [] };
  assert.equal(c.with({ f, cfg }, "JSON.stringify(qbInfo([], f, cfg).map((v) => Math.round(v)))"), "[24,36,100,50]");
  const lejos = [{ ...z("Máncora"), lon: -81.1, lat: -4.1, outline: [[-81.2, -4.05], [-81.1, -4.05], [-81.1, -4.1]] }];
  assert.equal(c.with({ f, cfg, lejos }, "JSON.stringify(qbInfo(lejos, f, cfg).map((v) => Math.round(v)))"), "[4,-9,120,95]");
});

test("un aviso que vuelve vacío se dice sin confirmar, con las dos horas", () => {
  const data = {
    ravine_warnings: HOY, ravine_warnings_unconfirmed: true, ravine_warnings_confirmed_utc: "2026-12-15T19:22:00Z",
    sources: [{ source: "senamhi_wfs_quebradas", ok: true, last_success_utc: "2026-12-15T20:22:00Z" }],
  };
  assert.equal(pagina().with({ data }, "qbHeld(data)"), "La consulta de las 15:22 no trajo zonas; se muestran las de la consulta de las 14:22 hasta confirmarlo.");
});

test("la línea corta de la portada y de Lluvia, mientras el aviso rige (24 horas desde las 13:00)", () => {
  const c = comun();
  assert.equal(c.with({ data: { ravine_warnings: HOY } }, "ravineShort(data)"), "SENAMHI marca 7 zonas hasta el 16 dic a las 13:00, todas de nivel 2.");
  assert.equal(c.with({ data: { ravine_warnings: FUERTE } }, "ravineShort(data)"),
    "SENAMHI marca 8 zonas hasta el 16 dic a las 13:00, las de nivel 4 en Marcavelica y La Brea.");
  assert.equal(c.with({ data: { ravine_warnings: aviso([z("Catacaos", 3, "Piura", true)]) } }, "ravineShort(data)"),
    "SENAMHI marca 1 zona hasta el 16 dic a las 13:00, de nivel 3. En la ciudad y el Bajo Piura: Catacaos (nivel 3).");
  assert.equal(c.with({ data: { ravine_warnings: aviso(HOY.zones, "2026-12-16") } }, "ravineShort(data)"),
    "SENAMHI marca 7 zonas desde el 16 dic a las 13:00 hasta el 17 dic a las 13:00, todas de nivel 2.");
  assert.equal(c.with({ data: { ravine_warnings: aviso(HOY.zones, "2026-12-14") } }, "ravineShort(data)"), "");
  // El aviso del 14 dic, a las 10:00 del 15 dic, todavía rige.
  assert.equal(cargar({ ahora: "2026-12-15T15:00:00Z" }).with({ data: { ravine_warnings: aviso(HOY.zones, "2026-12-14") } }, "ravineShort(data)"),
    "SENAMHI marca 7 zonas hasta hoy a las 13:00, todas de nivel 2.");
  assert.equal(c.with({ data: { ravine_warnings: aviso([], null) } }, "ravineShort(data)"), "");
  assert.equal(c.with({ data: {} }, "ravineNoticeHtml(data)"), "");
  assert.match(c.with({ data: { ravine_warnings: HOY } }, "ravineNoticeHtml(data)"), /<strong>Quebradas\.<\/strong> SENAMHI marca 7 zonas.*href="quebradas\.html"/);
});

test("distritos del más grave al menos grave y, a igual nivel, con más zonas de ese nivel", () => {
  const ds = JSON.parse(comun().with({ zones: FUERTE.zones }, "JSON.stringify(ravineDistricts(zones))"));
  assert.deepEqual(ds.map((d) => [d.name, d.max, d.n]), [["Marcavelica", 4, 2], ["La Brea", 4, 1], ["Ayabaca", 3, 1], ["Frías", 3, 1], ["Paimas", 3, 1], ["Suyo", 3, 1], ["Lancones", 2, 1]]);
});

test("cada nivel con su nombre escrito, su color y su figura", () => {
  const c = comun();
  assert.equal([2, 3, 4, 1].map((l) => c.with({ l }, "ravineStatus(l)").cls).join(), "s-a,s-o,s-r,s-x");
  assert.equal(c.run("ravineStatus(4).label"), "NIVEL 4");
  assert.match(c.run("ravineShape(2, 0, 0, 'qd l2')"), /^<circle class="qd l2"/);
  assert.match(c.run("ravineShape(3, 0, 0, 'qd l3')"), /^<path class="qd l3" d="M0\.0 -4\.4l/);
  const d = c.run("ravineShape(4, 0, 0, 'qd l4')").match(/ d="([^"]+)"/)[1];
  assert.equal(d.match(/[hvl]/g).length, 7); // octágono: 8 lados, el último lo cierra «z»
});
