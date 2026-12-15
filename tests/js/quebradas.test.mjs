// Quebradas (D59): el aviso de activación de quebradas de SENAMHI en la página (qbVerdict, quebradas.js), en la
// portada y en Lluvia (ravineShort, ravineNoticeHtml, comun.js), y las etiquetas y figuras de cada nivel.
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
  const v = pagina().with({ data: { ravine_warnings: HOY } }, "qbVerdict(data)");
  // Sin «ninguna en la ciudad ni el Bajo Piura»: el aviso casi nunca marca zonas en terreno plano y lo dice la nota fija.
  assert.equal(v, "SENAMHI marca 7 zonas de Piura donde pueden activarse quebradas hasta el 16 dic a las 13:00: en La Brea, "
    + "Pariñas y Marcavelica. Todas son de nivel 2.");
});

test("veredicto con nivel 4: cuántos distritos, dónde está lo más grave y la ciudad y el Bajo Piura", () => {
  const data = { ravine_warnings: aviso([...FUERTE.zones, z("Catacaos", 2, "Piura", true)]) };
  assert.equal(pagina().with({ data }, "qbVerdict(data)"),
    "SENAMHI marca 9 zonas de Piura donde pueden activarse quebradas hasta el 16 dic a las 13:00, en 8 distritos. "
    + "Las de nivel 4, magnitud extrema, están en Marcavelica y La Brea. En la ciudad y el Bajo Piura: Catacaos (nivel 2).");
});

test("veredicto sin aviso, sin zonas y con un aviso vencido", () => {
  const c = pagina();
  assert.equal(c.with({ data: {} }, "qbVerdict(data)"), "Todavía no hay dato del aviso de quebradas de SENAMHI.");
  assert.equal(c.with({ data: { ravine_warnings: aviso([], null) } }, "qbVerdict(data)"), "SENAMHI no marca zonas de Piura donde puedan activarse quebradas.");
  const viejo = c.with({ data: { ravine_warnings: aviso(HOY.zones, "2026-12-14") } }, "qbVerdict(data)");
  assert.match(viejo, /^El último aviso de SENAMHI venció hoy a las 13:00: marcaba 7 zonas de Piura donde podían activarse quebradas/);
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
