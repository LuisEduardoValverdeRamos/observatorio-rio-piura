// Lluvia (D60): el veredicto de arriba («Ahora: … Ayer: … y el aviso que rige»), el día con su nombre relativo en los
// botones, el buscador que filtra el mapa y la lista, el rótulo «sin lluvia» sobre el mapa y el enlace lluvia.html#zona=.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const NB = " ";
const AHORA = "2026-12-10T21:20:00Z"; // 16:20 de Lima

function cargarLluvia(ahora = AHORA) {
  const c = cargar({ ahora });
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

const CFG = {
  zones: [
    { id: "piura-alto", title: "Río Piura, antes de la ciudad", meaning: "", districts: ["Chulucanas", "Morropón"] },
    { id: "ciudad-bajo-piura", title: "Ciudad de Piura y Bajo Piura", meaning: "", districts: ["Piura", "Castilla", "Catacaos"], stations: ["105063"] },
    { id: "chira-alto", title: "Parte alta del río Chira", meaning: "", districts: ["Ayabaca"] },
  ],
  other: { title: "Otras estaciones", meaning: "", stations: [] },
  names: { MORROPON: "Morropón" },
  towns: [],
  all: {},
};

const day = (code, name, district, value_mm, level = null) => ({ code, name, district, value_mm, extreme: level ? "x" : null, extreme_level: level });
const now = (code, name, time_local, last_hour_mm) => ({ code, name, basin: "Piura", time_local, last_hour_mm, sum_24h_mm: null, hours_24h: 0, quality: "ok" });
const LLUEVE = {
  stale_after_minutes: 180,
  rain_day: { date: "2026-12-09", reporting: 4, stations: [day("105070", "CHULUCANAS", "CHULUCANAS", 28.9, 3), day("105063", "MIRAFLORES", "CASTILLA", 6.2, 1), day("1", "MORROPON", "MORROPON", 3.0), day("2", "AYABACA", "AYABACA", 0)] },
  rain_now: [
    now("a", "Chulucanas", "2026-12-10T15:00:00-05:00", 1.1),
    now("b", "Huarmaca", "2026-12-10T16:00:00-05:00", 2.1),
    now("c", "Santo Domingo", "2026-12-10T16:00:00-05:00", 0),
    now("d", "Chalaco", "2026-12-10T07:00:00-05:00", 0.4),
  ],
};
const SECO = {
  stale_after_minutes: 180,
  rain_day: { date: "2026-12-09", reporting: 2, stations: [day("1", "MORROPON", "MORROPON", 0), day("2", "AYABACA", "AYABACA", 0)] },
  rain_now: [now("a", "Chulucanas", "2026-12-10T15:00:00-05:00", 0), now("b", "Huarmaca", "2026-12-10T16:00:00-05:00", 0)],
};
const AVISO = { title: "PRECIPITACIONES EN LA COSTA Y SIERRA NORTE", level: "Extrema", level_code: 4, status: "Vigente",
  start: "martes, 8 de diciembre de 2026 a las 00:00 horas", end: "jueves, 17 de diciembre de 2026 a las 23:59 horas", points: ["Bajo Piura (Catacaos)"] };

const html = (c, data) => c.with({ data, CFG }, "rainVerdict(data, rainDayList(data), CFG)");
// El texto, sin las etiquetas de las tres líneas (D66): el mismo de antes.
const veredicto = (c, data) => html(c, data).replace(/<[^>]+>/g, "");

test("veredicto con lluvia: la última hora con la regla de 3 horas, el día anterior con su calificación y la ciudad", () => {
  const v = veredicto(cargarLluvia(), LLUEVE);
  // Chalaco (07:00) no cuenta: tiene más de 3 horas.
  assert.equal(v, `Ahora: lluvia moderada, 2,1${NB}mm en la última hora en Huarmaca, a las 16:00; llovió en 2 de las 3 estaciones con dato reciente. `
    + `Ayer: máximo 28,9${NB}mm en Chulucanas, un día extremadamente lluvioso para esa estación según SENAMHI; en la ciudad y el Bajo Piura, hasta 6,2${NB}mm en Miraflores (Castilla).`);
  // En tres líneas (D66): «Ahora:» y «Ayer:» en negrita, cada una en su línea.
  const h = html(cargarLluvia(), LLUEVE);
  assert.equal((h.match(/<span class="rv-line">/g) || []).length, 2);
  assert.ok(h.startsWith('<span class="rv-line"><b>Ahora:</b> lluvia moderada') && h.includes('<span class="rv-line"><b>Ayer:</b> máximo'), h);
});

test("veredicto sin lluvia: lo dice con la hora de los datos y sin calificación", () => {
  const v = veredicto(cargarLluvia(), SECO);
  assert.equal(v, "Ahora: no llovió en la última hora en las dos estaciones de la parte alta y media de los ríos (datos de las 15:00 y las 16:00). "
    + "Ayer: no llovió en ninguna de las 2 estaciones de SENAMHI en Piura.");
});

test("veredicto con el aviso de lluvias que rige (nivel fuerte o más, para el Piura), en negrita", () => {
  const v = veredicto(cargarLluvia(), { ...SECO, weather_warnings: [AVISO] });
  assert.match(html(cargarLluvia(), { ...SECO, weather_warnings: [AVISO] }), /<strong class="rv-line">Rige un aviso de lluvias de SENAMHI de nivel extremo hasta el 17 dic\.<\/strong>$/);
  assert.match(v, /Rige un aviso de lluvias de SENAMHI de nivel extremo hasta el 17 dic\.$/);
  // Uno próximo, uno moderado o uno solo para el Bajo Chira no van en el veredicto.
  for (const w of [{ ...AVISO, status: "Próximo" }, { ...AVISO, level: "Moderada", level_code: 2 }, { ...AVISO, points: ["Bajo Chira (Sullana)"] }]) {
    assert.doesNotMatch(veredicto(cargarLluvia(), { ...SECO, weather_warnings: [w] }), /Rige/);
  }
});

test("veredicto sin datos: lo dice, sin números viejos", () => {
  const c = cargarLluvia();
  assert.equal(veredicto(c, { stale_after_minutes: 180 }), "Ahora: SENAMHI no publicó la lluvia de cada hora en la última consulta. "
    + "Total del día: SENAMHI no publicó la lista de lluvia del día en la última consulta.");
  const viejo = { ...SECO, rain_now: [now("a", "Chulucanas", "2026-12-10T07:00:00-05:00", 3)] };
  assert.match(veredicto(c, viejo), /^Ahora: sin dato reciente de las estaciones de cada hora; el último es del 10 dic, 07:00\./);
  // Una lista de hace dos días va con su fecha; la de hoy, «Hoy».
  assert.match(veredicto(c, { ...SECO, rain_day: { ...SECO.rain_day, date: "2026-12-08" } }), / El 8 dic: no llovió/);
  assert.match(veredicto(c, { ...SECO, rain_day: { ...SECO.rain_day, date: "2026-12-10" } }), / Hoy: no llovió/);
});

test("día relativo en hora de Lima: hoy, ayer o la fecha", () => {
  const c = cargar({ ahora: "2026-12-15T04:30:00Z" }); // 23:30 del 14 dic en Lima
  assert.equal(c.run("relDay('2026-12-14')"), "hoy, 14 dic");
  assert.equal(c.run("relDay('2026-12-13')"), "ayer, 13 dic");
  assert.equal(c.run("relDay('2026-12-12')"), "12 dic");
  assert.equal(c.run("relDay('2026-12-15')"), "15 dic");
});

test("buscador: por nombre o distrito, sin tildes ni mayúsculas; filtra las vistas y dice cuántas coinciden", () => {
  const c = cargarLluvia();
  const e = { name: "Morropón", district: "Morropón" };
  for (const q of ["morropon", "MORROP", " ropó", ""]) assert.ok(c.with({ e, q }, "rainMatches(e, q)"), q);
  assert.ok(!c.with({ e }, "rainMatches(e, 'chulu')"));
  assert.ok(c.with({}, "rainMatches({ name: 'Miraflores', district: 'Castilla' }, 'castilla')"));
  const v = { views: { day: [{ name: "Chulucanas", district: "Chulucanas" }, { name: "Chulucanas", district: "Chulucanas" }, { name: "Morropón", district: "Morropón" }] } };
  assert.equal(c.with({ v }, "rainEntries(v, 'day', 'chulu').length"), 2);
  assert.equal(c.with({ v }, "rainEntries(v, 'day', '').length"), 3);
  assert.equal(c.run("rainFindText(2, 32, 'chulu')"), "2 de las 32 estaciones coinciden.");
  assert.equal(c.run("rainFindText(1, 32, 'chulu')"), "1 de las 32 estaciones coincide.");
  assert.match(c.run("rainFindText(0, 32, 'xyz')"), /^Ninguna de las 32 estaciones/);
  assert.equal(c.run("rainFindText(32, 32, '  ')"), "");
});

test("rótulo sin lluvia: solo si todas las estaciones con dato están en 0", () => {
  const c = cargarLluvia();
  const e = (value, fresh = true) => ({ value, fresh });
  const list = { day: { date: "2026-12-09" } };
  assert.equal(c.with({ x: [e(0), e(0), e(null, false)] }, "rainCalmText('hour', x, null)"), "Sin lluvia en la última hora en estas 2 estaciones");
  assert.equal(c.with({ x: [e(0)] }, "rainCalmText('hour', x, null)"), "Sin lluvia en la última hora en esta estación");
  assert.equal(c.with({ x: [e(0), e(0.2)] }, "rainCalmText('hour', x, null)"), "");
  assert.equal(c.with({ x: [e(null, false)] }, "rainCalmText('hour', x, null)"), "");
  assert.equal(c.with({ x: [e(0), e(0), e(0)], list }, "rainCalmText('day', x, list)"), "Sin lluvia ayer, 9 dic, en estas 3 estaciones");
  assert.equal(c.with({ x: [e(0)], list: { day: { date: "2026-12-07" } } }, "rainCalmText('day', x, list)"), "Sin lluvia el 7 dic, en esta estación");
});

test("lluvia.html#zona={id} pide una zona; otros enlaces, ninguna", () => {
  const c = cargarLluvia();
  assert.equal(c.run("zoneFromHash('#zona=ciudad-bajo-piura')"), "ciudad-bajo-piura");
  assert.equal(c.run("zoneFromHash('#zona=chira-alto')"), "chira-alto");
  for (const h of ["", "#", "#estacion=105070", "#zona=", "#zona=<script>"]) assert.equal(c.with({ h }, "zoneFromHash(h)"), null, h);
});
