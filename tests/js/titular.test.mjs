// Titular de la portada (13-dic): con todo normal, una sola oración, la misma que dará el boletín de WhatsApp;
// upstreamQuiet es el último caso de bajoSummary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";
import { cargarPortada } from "./dom-juguete.mjs";
import { ESCENARIOS, T } from "./escenarios-titular.mjs";

const H = 3600e3;
const AHORA = Date.parse("2026-12-13T11:20:00-05:00");
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
const datos = () => ({ generated_at_utc: new Date(AHORA).toISOString(), stale_after_minutes: 180, stations: [], hydro_warnings: [] });

function estacion(code, name, tramo, { value = 300, status = "normal", hace = 1, trend = "estable" } = {}) {
  const t = AHORA - hace * H;
  return {
    code, name, value, status, quality: "ok", unit: "m3/s", river: "Piura", basin: "Piura",
    thresholds: { yellow: 700, orange: 1000, red: 1500 }, time_local: lima(t), trend: { label: trend, delta_6h: 0 },
    series_72h: Array.from({ length: 72 }, (_, i) => [lima(t - (71 - i) * H).slice(0, 16), value]), peak_72h: null,
    downstream: [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: tramo[0], hours_max: tramo[1],
      eta_from_local: lima(t + tramo[0] * H), eta_to_local: lima(t + tramo[1] * H) }],
  };
}
const nacara = (o) => estacion("47E0415A", "Puente Ñácara", [10, 36], o);
const tambo = (o) => estacion("47E0522C", "Tambogrande", [7, 18], o);
const by = (...list) => Object.fromEntries(list.map((s) => [s.code, s]));

test("upstreamQuiet: es el último caso de bajoSummary (aguas arriba normal y sin subir)", () => {
  const c = cargar({ ahora: AHORA });
  const casos = [
    [nacara(), tambo()],
    [nacara({ trend: "bajando" }), tambo({ trend: "subiendo" })],
    [nacara({ value: 800, status: "amarillo" }), tambo()],
    [nacara({ hace: 5 }), tambo()],
    [nacara({ value: 800, status: "amarillo", hace: 5 }), tambo()],
    [{ ...nacara(), peak_72h: { value: 600, time_local: lima(AHORA - 20 * H) } }, tambo()],
  ];
  const vistos = new Set();
  for (const list of casos) {
    const [quiet, summary] = c.with({ b: by(...list), data: datos() }, "[upstreamQuiet(b, data), bajoSummary(b, data)]");
    assert.equal(quiet, summary.endsWith("caudal normal y sin subir."), summary);
    vistos.add(quiet);
  }
  assert.deepEqual([...vistos].sort(), [false, true]);
  for (const [nombre, armar, , horas] of ESCENARIOS) {
    const data = armar();
    const p = cargarPortada({ ahora: horas ? Date.parse(data.generated_at_utc) + horas * H : T });
    const [quiet, summary] = p.with({ data }, "(() => { const b = Object.fromEntries(data.stations.map((s) => [s.code, s])); return [upstreamQuiet(b, data), bajoSummary(b, data)]; })()");
    assert.equal(quiet, summary.endsWith("caudal normal y sin subir."), nombre);
  }
});

test("titular: con todo normal, una sola oración y sin espacio de más en el HTML", () => {
  const [nombre, armar] = ESCENARIOS.find(([n]) => n.startsWith("1. "));
  const data = armar();
  const c = cargarPortada({ ahora: T });
  assert.deepEqual({ ...c.with({ data }, "headline(data)") },
    { bajo: "", river: "Los ríos Piura y Chira están por debajo de los umbrales de SENAMHI.", time: "Actualizado a las 16:36, hora de Perú." }, nombre);
  c.with({ data }, "renderHeadline(data)");
  assert.equal(c.run("state.headline"),
    '<span class="hl-main">Los ríos Piura y Chira están por debajo de los umbrales de SENAMHI.</span> <span class="hl-time">Actualizado a las 16:36, hora de Perú.</span>');
});
