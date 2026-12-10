// Reglas compartidas de site/js/comun.js: dato al día y regla asimétrica del dato viejo (D49).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";

const HORA = 3600e3;

// Estación con umbrales y un dato a la hora dada.
function estacion(extra = {}) {
  return {
    code: "X", name: "Prueba", value: 950, quality: "ok", status: "amarillo", unit: "m3/s",
    thresholds: { yellow: 900, orange: 1290, red: 1900 }, time_local: "2026-12-10T10:00:00-05:00", downstream: [],
    ...extra,
  };
}

test("un dato de hace una hora está al día y conserva su color", () => {
  const c = cargar({ ahora: "2026-12-10T16:00:00Z" });
  const data = { generated_at_utc: "2026-12-10T16:00:00Z", stale_after_minutes: 180, stations: [] };
  assert.equal(c.with({ s: estacion(), data }, "isLive(s, data)"), true);
  assert.equal(c.with({ s: estacion(), data }, "toneOf(s, data)"), "amarillo");
});

test("un dato amarillo de hace 5 horas mantiene el color como dato viejo (D49)", () => {
  const c = cargar({ ahora: Date.parse("2026-12-10T10:00:00-05:00") + 5 * HORA });
  const data = { generated_at_utc: new Date(Date.parse("2026-12-10T10:00:00-05:00") + 5 * HORA).toISOString(), stale_after_minutes: 180, stations: [] };
  assert.equal(c.with({ s: estacion(), data }, "isLive(s, data)"), false);
  assert.equal(c.with({ s: estacion(), data }, "isOldAlert(s, data)"), true);
  assert.equal(c.with({ s: estacion(), data }, "toneOf(s, data)"), "amarillo");
});

test("pasadas 24 horas el dato viejo en color pasa a gris", () => {
  const c = cargar({ ahora: Date.parse("2026-12-10T10:00:00-05:00") + 25 * HORA });
  const data = { generated_at_utc: new Date(Date.parse("2026-12-10T10:00:00-05:00") + 25 * HORA).toISOString(), stale_after_minutes: 180, stations: [] };
  assert.equal(c.with({ s: estacion(), data }, "toneOf(s, data)"), "none");
  assert.equal(c.with({ s: estacion(), data }, "isExpiredAlert(s, data)"), true);
});

test("un dato normal viejo queda en gris, sin dato reciente", () => {
  const c = cargar({ ahora: Date.parse("2026-12-10T10:00:00-05:00") + 5 * HORA });
  const data = { generated_at_utc: new Date(Date.parse("2026-12-10T10:00:00-05:00") + 5 * HORA).toISOString(), stale_after_minutes: 180, stations: [] };
  const s = estacion({ value: 500, status: "normal" });
  assert.equal(c.with({ s, data }, "toneOf(s, data)"), "none");
  assert.equal(c.with({ s, data }, "stateOf(s, data).label"), "SIN DATO RECIENTE");
});

test("la copia de latest.json de las pruebas se lee sin errores", () => {
  const data = fixture();
  const c = cargar({ ahora: data.generated_at_utc });
  const tonos = c.with({ data }, "data.stations.map((s) => toneOf(s, data))");
  assert.equal(tonos.length, data.stations.length);
});

test("899 de 900 se lee 99 % del umbral, no 100 %", () => {
  const c = cargar({ ahora: "2026-12-10T16:00:00Z" });
  const s = estacion({ value: 898.4, status: "normal", next_threshold: "yellow", pct_next: 99.8 });
  assert.match(c.with({ s }, "thresholdText(s)"), /^99 % del umbral amarillo/);
});
