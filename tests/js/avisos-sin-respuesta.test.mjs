// D77 (auditoría B4): si la consulta de avisos de ríos no responde, el pipeline conserva los de la última que respondió,
// sin plazo. Con 6 horas o más sin respuesta (a la hora de la corrida), esa lista se dice como una sin confirmar, con
// la hora de la consulta que respondió y la de la que falló. Antes de las 6 horas, como hasta ahora.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

// 9-dic-2026, 16:57 en Lima: la consulta de esa hora no respondió.
const AHORA = "2026-12-09T21:57:00Z";
const H = 3600e3;
const antes = (horas) => new Date(Date.parse(AHORA) - horas * H).toISOString();

function simon(extra = {}) {
  return {
    code: "47E0B1DE", name: "Puente Simón Rodríguez", place: "Amotape", river: "Chira", river_id: "chira", basin: "Chira",
    value: 2379, unit: "m3/s", quality: "ok", status: "rojo", time_local: "2026-12-09T16:00:00-05:00",
    thresholds: { yellow: 600, orange: 1000, red: 1300 }, downstream: [], series_72h: [], ...extra,
  };
}

function aviso(level, number = 1880, extra = {}) {
  return {
    number, station: "PTE. SIMÓN RODRÍGUEZ", level, issued_utc: "2026-12-09T14:00:00Z",
    title: "SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO CHIRA - ESTACIÓN PTE. SIMÓN RODRÍGUEZ", danger: "Probable desborde del río.", ...extra,
  };
}

// La consulta de avisos de ríos falló a la hora de la corrida; la última que respondió fue hace `horas`.
function datos(hydro, horas) {
  return {
    generated_at_utc: AHORA, stale_after_minutes: 180, stations: [], hydro_warnings: hydro, weather_warnings: [],
    sources: [
      { source: "senamhi_wfs_avisos", ok: false, last_attempt_utc: AHORA, last_success_utc: antes(horas) },
      { source: "senamhi_api_avisos_meteo", ok: false, last_attempt_utc: AHORA, last_success_utc: antes(horas) },
    ],
  };
}

test("menos de 6 horas sin respuesta: la lista se dice como hasta ahora", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("rojo")], 5.9);
  assert.equal(c.with({ data }, "heldSince(data, 'hydro')"), null);
  assert.equal(c.with({ data }, "heldText(data, 'hydro')"), "");
});

test("6 horas o más sin respuesta: se dice de qué consulta es la lista y que la última no respondió", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos([aviso("rojo")], 6);
  assert.equal(c.with({ data }, "heldSince(data, 'hydro')"), antes(6));
  assert.equal(c.with({ data }, "heldText(data, 'hydro', true)"),
    "SENAMHI no respondió a la consulta de avisos de ríos de las 16:57; se muestra el de la consulta de las 10:57 hasta confirmarlo.");
  // El aviso rojo sigue cubriendo el estado rojo: no hay nota de «sin aviso».
  assert.equal(c.with({ s: simon(), data }, "overWithoutWarning(s, data)"), false);
});

test("6 horas o más sin respuesta, con un aviso menor o sin aviso: la nota habla en pasado", () => {
  const c = cargar({ ahora: AHORA });
  let html = c.with({ s: simon(), data: datos([aviso("naranja")], 8) }, "noWarningHtml(s, data)");
  assert.match(html, /^Pasó el umbral rojo de SENAMHI; en la consulta del observatorio de las 08:57, el aviso vigente de SENAMHI para esta estación era naranja \(N\.° 1880, emitido el 9 dic a las 09:00\)\. SENAMHI no respondió a la consulta de avisos de ríos de las 16:57\./);
  html = c.with({ s: simon(), data: datos([], 30) }, "noWarningHtml(s, data)");
  assert.match(html, /^Pasó el umbral rojo de SENAMHI\. SENAMHI no respondió a la consulta del observatorio de avisos de ríos de las 16:57; en la del 8 dic a las 10:57, SENAMHI no tenía un aviso hidrológico vigente para esta estación\./);
});

test("los avisos del tiempo no cambian: su vigencia ya se mide con el reloj (D76)", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(c.with({ data: datos([], 30) }, "heldText(data, 'weather')"), "");
});
