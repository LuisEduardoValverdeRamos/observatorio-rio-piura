// Fila del caudal de hoy en «Qué pasó en cada zona» (site/js/impactos.js): estado con ícono y regla del dato al día.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const ARCHIVOS = ["js/comun.js", "js/impactos.js"];
const HORA = 3600e3;
const T = "2026-12-10T10:00:00-05:00";

function estacion(extra = {}) {
  return {
    code: "210503", name: "Puente Eguiguren", value: 950, quality: "ok", status: "amarillo", unit: "m3/s",
    thresholds: { yellow: 900, orange: 1290, red: 1900 }, time_local: T, downstream: [], ...extra,
  };
}

function datos(ahora) {
  return { generated_at_utc: new Date(ahora).toISOString(), stale_after_minutes: 180, stations: [] };
}

test("con dato al día la fila dice HOY y lleva la etiqueta de estado con ícono", () => {
  const ahora = Date.parse(T) + HORA;
  const c = cargar({ archivos: ARCHIVOS, ahora });
  const html = c.with({ s: estacion(), data: datos(ahora) }, "nowRowHtml(s, data)");
  assert.match(html, /<strong>HOY<\/strong>/);
  assert.match(html, /class="chip s-a"><svg[^>]*><use href="#i-circle-alert"\/><\/svg>AMARILLO/);
  assert.match(html, /data-flow="950"/);
});

test("un rojo de hace 5 horas no se rotula HOY: último dato, con su color marcado como viejo", () => {
  const ahora = Date.parse(T) + 5 * HORA;
  const c = cargar({ archivos: ARCHIVOS, ahora });
  const html = c.with({ s: estacion({ value: 1950, status: "rojo" }), data: datos(ahora) }, "nowRowHtml(s, data)");
  assert.doesNotMatch(html, /HOY/);
  assert.match(html, /ÚLTIMO DATO/);
  assert.match(html, /chip s-r chip-old/);
  assert.match(html, /SIN DATO RECIENTE/);
});

test("un normal de hace 5 horas va en gris, sin dato reciente", () => {
  const ahora = Date.parse(T) + 5 * HORA;
  const c = cargar({ archivos: ARCHIVOS, ahora });
  const html = c.with({ s: estacion({ value: 500, status: "normal" }), data: datos(ahora) }, "nowRowHtml(s, data)");
  assert.match(html, /ÚLTIMO DATO/);
  assert.doesNotMatch(html, /NORMAL/);
  assert.match(html, /chip s-x/);
});
