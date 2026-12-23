// Quebradas (D59, D60): el estado del aviso de activación de quebradas de SENAMHI (ravineState, comun.js), la línea de
// la portada y de Lluvia (ravineShort, ravineNoticeHtml) y las etiquetas y figuras de cada nivel. La página, en
// quebradas-ccpp.test.mjs (D75).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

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
  assert.equal([2, 3, 4, 1].map((l) => c.with({ l }, "ravineStatus(l)").cls).join(), "s-a,s-o,s-r,s-u");
  assert.equal(c.run("ravineStatus(4).label"), "NIVEL 4");
  assert.match(c.run("ravineShape(2, 0, 0, 'qd l2')"), /^<circle class="qd l2"/);
  assert.match(c.run("ravineShape(3, 0, 0, 'qd l3')"), /^<path class="qd l3" d="M0\.0 -4\.4l/);
  const d = c.run("ravineShape(4, 0, 0, 'qd l4')").match(/ d="([^"]+)"/)[1];
  assert.equal(d.match(/[hvl]/g).length, 7); // octágono: 8 lados, el último lo cierra «z»
});
