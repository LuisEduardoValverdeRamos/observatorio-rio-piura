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
  for (const level of ["rojo"]) {
    const data = datos([aviso(level)]);
    assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), false);
    assert.equal(c.with({ s: simon(), data }, "lowerWarning(s, data)"), null);
  }
  const data = datos([aviso("rojo")]);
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
