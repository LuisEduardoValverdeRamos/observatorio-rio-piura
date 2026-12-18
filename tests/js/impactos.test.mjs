// «Qué pasó en cada zona» (site/js/impactos.js, D70): la zona del hash o de Mi zona, y lo de hoy de la estación de
// cada zona (recuadro, fila y marca en la franja) con la regla del dato al día.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const ARCHIVOS = ["js/comun.js", "js/impactos.js"];
const HORA = 3600e3;
const T = "2026-12-10T10:00:00-05:00";
const ZONAS = ["bajo-piura", "ciudad", "tambogrande", "bajo-chira"];
const plano = (t) => String(t).replace(/\s/g, " ");

function estacion(extra = {}) {
  return {
    code: "210503", name: "Puente Eguiguren", value: 950, quality: "ok", status: "amarillo", unit: "m3/s",
    thresholds: { yellow: 900, orange: 1290, red: 1900 }, next_threshold: "orange", pct_next: 73.6, time_local: T, downstream: [], ...extra,
  };
}

function datos(ahora) {
  return { generated_at_utc: new Date(ahora).toISOString(), stale_after_minutes: 180, stations: [] };
}

test("el hash elige la zona: su id, el id viejo de Tambogrande o el ancla de una fila, que además se abre", () => {
  const c = cargar({ archivos: ARCHIVOS });
  const z = (h) => JSON.parse(JSON.stringify(c.with({ H: h, IDS: ZONAS }, "zoneFromHash(H, IDS)")));
  assert.deepEqual(z("#ciudad"), { zone: "ciudad", row: null });
  assert.deepEqual(z("#medio-piura"), { zone: "tambogrande", row: null });
  assert.deepEqual(z("#bajo-piura-3468-2017"), { zone: "bajo-piura", row: "bajo-piura-3468-2017" });
  assert.deepEqual(z("#medio-piura-1249-2023"), { zone: "tambogrande", row: "tambogrande-1249-2023" });
  assert.equal(z(""), null);
  assert.equal(z("#contenido"), null);
});

test("sin hash, la zona que guardó Mi zona; si no hay o no es de la página, ninguna", () => {
  const c = cargar({ archivos: ARCHIVOS });
  const store = (v) => ({ getItem: () => v });
  assert.equal(c.with({ localStorage: store('{"lugar":"catacaos","zona":"bajo-chira"}'), IDS: ZONAS }, "savedZone(IDS)"), "bajo-chira");
  assert.equal(c.with({ localStorage: store('{"lugar":"x","zona":"medio-piura"}'), IDS: ZONAS }, "savedZone(IDS)"), "tambogrande");
  assert.equal(c.with({ localStorage: store('{"lugar":"x","zona":null}'), IDS: ZONAS }, "savedZone(IDS)"), null);
  assert.equal(c.with({ localStorage: store(null), IDS: ZONAS }, "savedZone(IDS)"), null);
  assert.equal(c.with({ localStorage: { getItem: () => { throw new Error("bloqueado"); } }, IDS: ZONAS }, "savedZone(IDS)"), null);
});

test("con dato al día: el caudal, el estado con ícono y palabra, la hora y cuánto falta para el umbral", () => {
  const ahora = Date.parse(T) + HORA;
  const c = cargar({ archivos: ARCHIVOS, ahora });
  const html = plano(c.with({ s: estacion(), data: datos(ahora) }, "todayHtml(s, data)"));
  assert.match(html, /<span class="imp-v">950 <small>m³\/s hoy<\/small><\/span>/);
  assert.match(html, /class="chip s-a"><svg[^>]*><use href="#i-circle-alert"\/><\/svg>AMARILLO/);
  // 73,6 % se redondea (D72).
  assert.match(html, /Puente Eguiguren, dato de las 10:00 · 74 % del umbral naranja, 1 290 m³\/s/);
  const row = plano(c.with({ s: estacion(), data: datos(ahora) }, "todayRowHtml(s, data)"));
  assert.match(row, /^<div class="imp-row imp-hoy" data-flow="950"><span class="q">950/);
  assert.match(row, /<span class="y">Hoy<\/span><span class="imp-tag-st"><span class="chip s-a">/);
});

test("con un dato de más de 3 horas se dice y no se pinta ningún estado; tampoco va la marca de hoy", () => {
  const ahora = Date.parse(T) + 5 * HORA;
  const c = cargar({ archivos: ARCHIVOS, ahora });
  const s = estacion({ status: "rojo", value: 1950 });
  const html = plano(c.with({ s, data: datos(ahora) }, "todayHtml(s, data)"));
  assert.equal(html, '<p class="imp-today-txt"><strong>Sin dato reciente de Puente Eguiguren.</strong> El último, 1 950 m³/s, es de las 10:00; entonces estaba en rojo.</p>');
  assert.doesNotMatch(html, /chip/);
  const row = plano(c.with({ s, data: datos(ahora) }, "todayRowHtml(s, data)"));
  assert.match(row, /<span class="y">Último dato<\/span><span class="imp-tag-st"><\/span>/);
  assert.equal(plano(c.with({ s: estacion({ value: null, time_local: null }), data: datos(ahora) }, "todayHtml(s, data)")),
    '<p class="imp-today-txt">Sin dato de Puente Eguiguren en las últimas 72 horas.</p>');
});

test("la marca de hoy en la franja: en su caudal sobre el eje, y en el borde si pasa del final", () => {
  const ahora = Date.parse(T) + HORA;
  const c = cargar({ archivos: ARCHIVOS, ahora });
  const svg = (mobile) => ({ dataset: { x0: "10", x1: "810", max: "4700", band: "66", hoyY: "118" }, classList: { contains: (k) => mobile && k === "imp-scale-m" } });
  const mark = (s, mobile) => plano(c.with({ SVG: svg(mobile), s }, "todayMarkSvg(SVG, s)"));
  // 950 de 4 700 en 800 px: x = 10 + 161,7.
  assert.equal(mark(estacion(), false), '<g class="sc-hoy"><path d="M171.7 63 l-6 -10 h12 z"/><text x="165.7" y="118" text-anchor="start">Hoy · 950</text></g>');
  assert.match(mark(estacion(), true), />Hoy 950<\/text>/);
  assert.match(mark(estacion({ value: 5200 }), false), /<path d="M810 63[^>]*\/><text x="810" y="118" text-anchor="end">Hoy · 5 200 \(fuera de la escala\)<\/text>/);
});
