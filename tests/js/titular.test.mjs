// Titular de la portada y boletín de WhatsApp (13-dic): con todo normal, una sola oración; la llegada lleva la base
// de la estimación de transit.yml (arrivalBasis); upstreamQuiet es el último caso de bajoSummary. El veredicto del
// boletín se compara con este titular en tests/test_paridad_js.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";
import { cargarPortada } from "./dom-juguete.mjs";
import { BASE_LLEGADA, ESCENARIOS, T } from "./escenarios-titular.mjs";

const H = 3600e3;
const AHORA = Date.parse("2026-12-13T11:20:00-05:00");
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
const datos = () => ({ generated_at_utc: new Date(AHORA).toISOString(), stale_after_minutes: 180, stations: [], hydro_warnings: [] });

function estacion(code, name, tramo, { value = 300, status = "normal", hace = 1, trend = "estable", basis = BASE_LLEGADA[code] } = {}) {
  const t = AHORA - hace * H;
  return {
    code, name, value, status, quality: "ok", unit: "m3/s", river: "Piura", basin: "Piura",
    thresholds: { yellow: 700, orange: 1000, red: 1500 }, time_local: lima(t), trend: { label: trend, delta_6h: 0 },
    series_72h: Array.from({ length: 72 }, (_, i) => [lima(t - (71 - i) * H).slice(0, 16), value]), peak_72h: null,
    downstream: [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: tramo[0], hours_max: tramo[1],
      eta_from_local: lima(t + tramo[0] * H), eta_to_local: lima(t + tramo[1] * H), ...(basis ? { basis } : {}) }],
  };
}
const nacara = (o) => estacion("47E0415A", "Puente Ñácara", [10, 36], o);
const tambo = (o) => estacion("47E0522C", "Tambogrande", [7, 18], o);
const by = (...list) => Object.fromEntries(list.map((s) => [s.code, s]));

test("arrivalBasis: la base de cada tramo; con dos estaciones, una frase por estación; sin ella, nada", () => {
  const c = cargar({ ahora: AHORA });
  const basis = (...list) => c.with({ list }, "arrivalBasis(list)");
  assert.equal(basis(tambo()), `: ${BASE_LLEGADA["47E0522C"]}`);
  assert.equal(basis(nacara(), tambo()), `. Desde Puente Ñácara: ${BASE_LLEGADA["47E0415A"]}. Desde Tambogrande: ${BASE_LLEGADA["47E0522C"]}`);
  // Un latest.json anterior al 13-dic no trae la base.
  assert.equal(basis(tambo({ basis: null })), "");
});

test("bajoSummary: la llegada lleva la base de la estimación entre paréntesis", () => {
  const c = cargar({ ahora: AHORA });
  const bajo = (...list) => c.with({ b: by(...list), data: datos() }, "bajoSummary(b, data)");
  assert.equal(bajo(nacara(), tambo({ value: 800, status: "amarillo", trend: "subiendo" })),
    "Tambogrande en amarillo. Esa agua llegaría a la ciudad entre el 13 dic a las 17:20 y el 14 dic a las 04:20 "
    + `(estimación del observatorio: ${BASE_LLEGADA["47E0522C"]}).`);
  // D82: con una subida, desde la mitad del umbral amarillo (350 de 700).
  assert.equal(bajo(nacara({ trend: "subiendo", value: 400 }), tambo({ trend: "subiendo", value: 400 })),
    "el caudal sube en Puente Ñácara y Tambogrande. Esa agua llegaría a la ciudad entre el 13 dic a las 17:20 y el 14 dic a las 22:20 "
    + `(estimación del observatorio. Desde Puente Ñácara: ${BASE_LLEGADA["47E0415A"]}. Desde Tambogrande: ${BASE_LLEGADA["47E0522C"]}).`);
  assert.match(bajo(nacara(), tambo({ value: 800, status: "amarillo", basis: null })), /\(estimación del observatorio\)\.$/);
});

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
  // D76 (auditoría A4): con el aviso de lluvias 486 vigente, la oración que el boletín agrega al veredicto. D80: la copia
  // de pruebas no trae el aviso por distrito: no se dice un nivel.
  const lluvia = "Rige un aviso de lluvias de SENAMHI hasta el 29 nov, pero aún falta su mapa por distrito. La lluvia puede inundar calles aunque el río esté normal.";
  assert.deepEqual({ ...c.with({ data }, "headline(data)") },
    { bajo: "", river: "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI.", rain: lluvia, time: "Actualizado a las 16:36, hora de Perú." }, nombre);
  c.with({ data }, "renderHeadline(data)");
  // D87: en la portada, «Situación a las HH:MM» con el día; el aviso de lluvias va en su fila, sin la coletilla de las
  // calles (sin nivel conocido). D88: tras «Hoy:».
  assert.equal(c.run("state.headline"), `<span class="hl-main">Situación a las 16:36</span> <span class="hl-time">sáb 28 nov · hora de Perú</span>`);
  const front = c.with({ data }, "frontRowsHtml(data)");
  assert.ok(front.includes('<li><span class="hl-lab">Hoy:</span> rige un aviso de lluvias de SENAMHI hasta el 29 nov, pero aún falta su mapa por distrito</li>'));
  assert.ok(!front.includes("En la ciudad:"));
  // Sin aviso de lluvias vigente, una sola oración.
  data.weather_warnings = [];
  assert.equal(c.with({ data }, "headline(data).rain"), "");
});

test("portada: con agua en camino, la fila del río Piura dice la llegada y su base va aparte, en un plegable cerrado", () => {
  const [nombre, armar] = ESCENARIOS.find(([n]) => n.startsWith("2. "));
  const data = armar();
  const c = cargarPortada({ ahora: T });
  const html = c.with({ data }, "state.data = data; frontRowsHtml(data)");
  // D87: la oración de llegada (bajoSummary) reemplaza la lista de aguas arriba. D88: la corta, tras «Aguas arriba:»; la
  // base, solo dentro de «Cómo se estima la llegada», cerrado.
  const piura = html.split('<div class="hl-srow').find((r) => r.includes("Río Piura"));
  assert.match(piura, /<li><span class="hl-lab">Aguas arriba:<\/span> Puente Ñácara en amarillo; llegaría a la ciudad (el \d+ \S+, de \d\d:\d\d a 03:00|del \d+ \S+, \d\d:\d\d, al \d+ \S+, 03:00) \(estimación\)<\/li>/, nombre);
  const [fuera, dentro] = piura.split('<details class="fold hl-basis"><summary><span>Cómo se estima la llegada</span></summary>');
  assert.ok(dentro && dentro.startsWith(`<p>Desde Puente Ñácara: ${BASE_LLEGADA["47E0415A"]}.</p></details>`), nombre);
  assert.ok(!fuera.includes(BASE_LLEGADA["47E0415A"]), nombre);
  // Sin agua en camino, sin el plegable.
  const [, normal] = ESCENARIOS.find(([n]) => n.startsWith("1. "));
  assert.doesNotMatch(c.with({ data: normal() }, "state.data = data; frontRowsHtml(data)"), /hl-basis/);
});
