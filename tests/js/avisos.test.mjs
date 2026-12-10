// Avisos de SENAMHI en site/js/comun.js: lista sin confirmar (la consulta volvió vacía), aviso de un nivel
// menor que el estado de la estación y notas sobre la confianza en el dato (dataNotesHtml).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";

// 9-dic-2026, 16:57 en Lima: la consulta de esa hora volvió vacía con el Chira en rojo.
const AHORA = "2026-12-09T21:57:00Z";
const ANTES = "2026-12-09T20:57:00Z";

function simon(extra = {}) {
  return {
    code: "47E0B1DE", name: "Puente Simón Rodríguez", place: "Amotape", river: "Chira", river_id: "chira", basin: "Chira",
    value: 2379, unit: "m3/s", quality: "ok", status: "rojo", time_local: "2026-12-09T16:00:00-05:00",
    thresholds: { yellow: 600, orange: 1000, red: 1300 }, downstream: [], series_72h: [], ...extra,
  };
}

function aviso(level, number = 1880, extra = {}) {
  return {
    number, station: "PTE. SIMÓN RODRÍGUEZ", level, issued_utc: "2026-12-09T19:00:00Z",
    title: "SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO CHIRA - ESTACIÓN PTE. SIMÓN RODRÍGUEZ", danger: "Probable desborde del río.", ...extra,
  };
}

function datos(hydro, extra = {}) {
  return {
    generated_at_utc: AHORA, stale_after_minutes: 180, stations: [],
    hydro_warnings: hydro, weather_warnings: [],
    sources: [{ source: "senamhi_wfs_avisos", ok: true, last_attempt_utc: AHORA, last_success_utc: AHORA }],
    ...extra,
  };
}

const SIN_CONFIRMAR = { hydro_warnings_unconfirmed: true, hydro_warnings_confirmed_utc: ANTES };

test("con la lista confirmada y sin aviso, se dice que SENAMHI no tenía aviso (D52)", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([]);
  assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), true);
  const html = c.with({ s: simon(), data }, "noWarningHtml(s, data)");
  assert.match(html, /^Pasó el umbral rojo de SENAMHI\. En la última consulta del observatorio \(9 dic, 16:57\), SENAMHI no tenía un aviso hidrológico vigente para esta estación\./);
});

test("con la lista sin confirmar y el aviso rojo del Chira, no se dice que falte el aviso", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("rojo")], SIN_CONFIRMAR);
  assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), false);
  assert.equal(c.with({ data }, "heldSince(data, 'hydro')"), ANTES);
  assert.equal(c.with({ data }, "heldText(data, 'hydro', true)"),
    "La consulta de las 16:57 no trajo avisos de ríos; se muestra el de la consulta de las 15:57 hasta confirmarlo.");
  assert.equal(c.with({ data }, "heldText(data, 'hydro')"),
    "La consulta de las 16:57 no trajo avisos de ríos; se muestran los de la consulta de las 15:57 hasta confirmarlo.");
});

test("con la lista sin confirmar y sin aviso para la estación, se dice qué trajo cada consulta", () => {
  const c = cargar({ ahora: AHORA });
  const otro = { ...aviso("naranja", 1879), station: "LA ARDILLA" };
  const data = datos([otro], SIN_CONFIRMAR);
  assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), true);
  const html = c.with({ s: simon(), data }, "noWarningHtml(s, data)");
  assert.doesNotMatch(html, /En la última consulta/);
  assert.match(html, /La consulta del observatorio de las 16:57 no trajo avisos de ríos; en la de las 15:57, SENAMHI no tenía un aviso hidrológico vigente para esta estación\./);
  assert.match(html, /Sí tenía uno para La Ardilla \(naranja\), en el mismo río\./);
});

test("un latest.json sin las marcas nuevas cuenta como lista confirmada", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("rojo")]);
  assert.equal(c.with({ data }, "heldSince(data, 'hydro')"), null);
  assert.equal(c.with({ data }, "heldText(data, 'hydro')"), "");
  assert.equal(c.with({ data }, "heldText(data, 'weather')"), "");
});

test("un aviso de nivel menor que el estado se nombra con su número y su hora", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("naranja")]);
  assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), true);
  assert.equal(c.with({ s: simon(), data }, "lowerWarning(s, data).number"), 1880);
  const html = c.with({ s: simon(), data }, "noWarningHtml(s, data)");
  assert.match(html, /^Pasó el umbral rojo de SENAMHI; el aviso vigente de SENAMHI para esta estación es naranja \(N\.° 1880, emitido el 9 dic a las 14:00\)\. <a /);
});

test("el caso del 8-dic: naranja con aviso amarillo", () => {
  const c = cargar({ ahora: "2026-12-08T18:20:00Z" });
  const s = simon({ value: 1150, status: "naranja", time_local: "2026-12-08T13:00:00-05:00" });
  const data = datos([aviso("amarillo", 1870, { issued_utc: "2026-12-08T14:00:00Z" })], { generated_at_utc: "2026-12-08T18:20:00Z" });
  assert.match(c.with({ s, data }, "noWarningHtml(s, data)"), /^Pasó el umbral naranja de SENAMHI; el aviso vigente de SENAMHI para esta estación es amarillo \(N\.° 1870, emitido el 8 dic a las 09:00\)\./);
});

test("un aviso del mismo nivel o mayor no lleva nota", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("rojo")]);
  assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), false);
  assert.equal(c.with({ s: simon(), data }, "lowerWarning(s, data)"), null);
  const naranja = simon({ value: 1100, status: "naranja" });
  assert.equal(c.with({ s: naranja, data }, "overWithoutWarning(s, data)"), false);
});

test("aviso de nivel menor con la lista sin confirmar: se dice de qué consulta es", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("naranja")], SIN_CONFIRMAR);
  const html = c.with({ s: simon(), data }, "noWarningHtml(s, data)");
  assert.match(html, /^Pasó el umbral rojo de SENAMHI; en la consulta del observatorio de las 15:57, el aviso vigente de SENAMHI para esta estación era naranja \(N\.° 1880, emitido el 9 dic a las 14:00\)\. La consulta de las 16:57 no trajo avisos de ríos\./);
});

test("una estación sin dato al día no lleva la nota", () => {
  const c = cargar({ ahora: AHORA });
  const s = simon({ time_local: "2026-12-09T11:00:00-05:00" });
  const data = datos([aviso("naranja")]);
  assert.equal(c.with({ s, data }, "overWithoutWarning(s, data)"), false);
  assert.equal(c.with({ s, data }, "lowerWarning(s, data)"), null);
});

test("la copia de latest.json de las pruebas sigue sin notas de avisos nuevas", () => {
  const data = fixture();
  const c = cargar({ ahora: data.generated_at_utc });
  assert.equal(c.with({ data }, "heldSince(data, 'hydro')"), null);
  assert.equal(c.with({ data }, "data.stations.filter((s) => lowerWarning(s, data)).length"), 0);
});

// ---------- Notas sobre el dato (dataNotesHtml) ----------

const plano = (html) => html.replace(/\u00a0/g, " ").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

function tambogrande(extra = {}) {
  return {
    code: "47E0522C", name: "Tambogrande", river: "Piura", basin: "Piura", unit: "m3/s", variable: "flow",
    value: 1140.722, quality: "ok", status: "naranja", time_local: "2026-12-10T10:00:00-05:00",
    thresholds: { yellow: 760, orange: 1100, red: 1600 }, downstream: [], series_72h: [],
    flat_hours: 17, flat_range: [1140.72, 1145.87],
    pechp_ref: { value: 528.6, time_local: "2026-12-10T07:00:00-05:00", max_24h: 781.2, date: "2026-12-10" },
    ...extra,
  };
}

test("sensor trabado: horas, rango y lectura del PECHP", () => {
  const c = cargar({ ahora: "2026-12-10T15:20:00Z" });
  const html = c.with({ s: tambogrande(), data: {} }, "dataNotesHtml(s, data)");
  assert.equal(plano(html), "|El dato de SENAMHI casi no cambia desde el 9 dic a las 18:00 (17 h, entre 1 140,7 y 1 145,9 m³/s). Puede ser una falla del sensor o un caudal que de verdad se mantiene: compárelo con las estaciones vecinas. El PECHP midió 528,6 m³/s a las 07:00 del 10 dic.|");
  assert.match(html, /^<div class="note datanote"><svg/);
  // Sin lectura del PECHP, sin la última oración; con el mismo valor todo el tramo, «siempre».
  const solo = c.with({ s: tambogrande({ pechp_ref: null, flat_range: [253.38, 253.38], flat_hours: 25, time_local: "2026-12-10T09:00:00-05:00" }), data: {} }, "flatNote(s)");
  assert.equal(solo.replace(/\u00a0/g, " "), "El dato de SENAMHI casi no cambia desde el 9 dic a las 09:00 (25 h, siempre 253,4 m³/s). Puede ser una falla del sensor o un caudal que de verdad se mantiene: compárelo con las estaciones vecinas.");
});

test("el dato que casi no cambia solo se dice con la estación en amarillo, naranja o rojo", () => {
  const c = cargar({ ahora: "2026-12-10T15:20:00Z" });
  // Caudal bajo y quieto (Hacienda Barrios, Salitral): es dato, pero no lleva nota.
  assert.equal(c.with({ s: tambogrande({ status: "normal", value: 14.2, flat_range: [14.2, 14.2] }) }, "flatNote(s)"), "");
  assert.equal(c.with({ s: tambogrande({ thresholds: { yellow: null, orange: null, red: null }, status: null }) }, "flatNote(s)"), "");
  assert.equal(c.with({ s: tambogrande({ status: "amarillo" }) }, "flatNote(s) !== ''"), true);
});

test("aguas abajo de Poechos, la otra explicación es la descarga de la presa", () => {
  const c = cargar({ ahora: "2026-12-10T15:20:00Z" });
  const s = {
    code: "47E0B1DE", name: "Puente Simón Rodríguez", river: "Chira", river_id: "chira", segment: "Bajo Chira", unit: "m3/s",
    value: 1618.8, status: "rojo", time_local: "2026-12-06T00:00:00-05:00", thresholds: { yellow: 600, orange: 1000, red: 1300 },
    flat_hours: 6, flat_range: [1612.1, 1618.8],
  };
  assert.equal(c.with({ s }, "flatNote(s)").replace(/\u00a0/g, " "),
    "El dato de SENAMHI casi no cambia desde el 5 dic a las 19:00 (6 h, entre 1 612,1 y 1 618,8 m³/s). Puede ser una falla del sensor o una descarga constante de Poechos.");
  // La Ardilla está antes de la presa: la explicación es la de siempre.
  const ardilla = { ...s, code: "47E09732", name: "La Ardilla", segment: "Entrada a Poechos" };
  assert.match(c.with({ s: ardilla }, "flatNote(s)"), /compárelo con las estaciones vecinas/);
});

test("correcciones de SENAMHI con cambio de estado", () => {
  const c = cargar({ ahora: "2026-12-10T17:20:00Z" });
  const s = {
    code: "210503", name: "Puente Eguiguren", unit: "m3/s", value: 898, time_local: "2026-12-10T12:00:00-05:00",
    revised_72h: { count: 43, max_pct: 27.7, status_changes: [{ before: "normal", after: "amarillo", hours: 18, first_local: "2026-12-09T04:00:00-05:00", last_local: "2026-12-09T21:00:00-05:00" }] },
  };
  assert.equal(plano(c.with({ s, data: {} }, "dataNotesHtml(s, data)")),
    "|SENAMHI corrigió 43 datos de las últimas 72 h (hasta 28 % más). Las cifras de aquí son las corregidas. Con la corrección, 18 horas pasaron de normal a amarillo (9 dic, de 04:00 a 21:00).|");
  const uno = { ...s, revised_72h: { count: 1, max_pct: -4.2, status_changes: [] } };
  assert.equal(c.with({ s: uno }, "revisedNote(s)").replace(/\u00a0/g, " "),
    "SENAMHI corrigió 1 dato de las últimas 72 h (un 4 % menos). Las cifras de aquí son las corregidas.");
});

test("las dos notas van en recuadros separados", () => {
  const c = cargar({ ahora: "2026-12-10T15:20:00Z" });
  const s = tambogrande({ revised_72h: { count: 2, max_pct: 3.1, status_changes: [] } });
  assert.equal((c.with({ s, data: {} }, "dataNotesHtml(s, data)").match(/class="note datanote"/g) || []).length, 2);
});

test("sin los campos nuevos (latest.json viejo) no hay notas", () => {
  const data = fixture();
  const c = cargar({ ahora: data.generated_at_utc });
  assert.equal(c.with({ data }, "data.stations.map((s) => dataNotesHtml(s, data)).join('')"), "");
});

// ---------- Valor del año anterior (contexto diario) ----------

test("«mismo día del año anterior» solo si el contexto diario es de hoy", () => {
  const c = cargar({ ahora: "2026-12-10T15:20:00Z" });
  // Los arreglos vienen de otro contexto (vm): se comparan como JSON.
  const ref = (d) => JSON.parse(c.with({ d }, "JSON.stringify(previousYearRef(d))"));
  assert.deepEqual(ref({ date: "2026-12-10", previous_year: 19.02 }), ["Mismo día del año anterior", 19.02, "valor diario de SENAMHI"]);
  assert.deepEqual(ref({ date: "2026-12-07", previous_year: 19.02 }), ["7 dic de 2025", 19.02, "valor diario de SENAMHI del año anterior"]);
  assert.equal(c.with({ d: { date: "2026-12-10", previous_year: null } }, "previousYearRef(d)"), null);
  assert.equal(c.with({ d: null }, "previousYearRef(d)"), null);
  // A las 23:30 de Lima ya es otro día en UTC: cuenta el día de Lima.
  const noche = cargar({ ahora: "2026-12-11T04:30:00Z" });
  assert.equal(noche.with({ d: { date: "2026-12-10", previous_year: 5 } }, "previousYearRef(d)[0]"), "Mismo día del año anterior");
});
