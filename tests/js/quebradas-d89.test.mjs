// D89: el aviso de quebradas que SENAMHI publicó pero el observatorio no pudo leer (ravine_warnings_unread) no es «sin
// aviso»: etiqueta SIN DATO y la oración lo dice, en la portada, en Quebradas y en Mi zona. Con el reloj del
// 26-dic-2026, 07:20 en Lima.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada, navegador } from "./dom-juguete.mjs";

const AHORA = Date.parse("2026-12-26T12:20:00Z");
const sp = (t) => String(t).replace(/[  ]/g, " ");
const zona = (district, province, level) => ({ lat: -4.6, lon: -80.7, level, province, district, city_or_lower: false });

function datos({ unread = "708 zonas sin nivel reconocible", rw = null, ok = false } = {}) {
  const d = structuredClone(fixture());
  d.generated_at_utc = "2026-12-26T12:20:00Z";
  d.ravine_warnings = rw;
  d.ravine_warnings_unread = unread;
  d.sources = [...(d.sources || []).filter((s) => s.source !== "senamhi_wfs_quebradas"),
    { source: "senamhi_wfs_quebradas", ok, last_attempt_utc: "2026-12-26T12:20:00Z", last_success_utc: "2026-12-24T20:20:00Z" }];
  return d;
}
const VIGENTE = { date: "2026-12-25", zones: [zona("Ayabaca", "Ayabaca", 4)], texts: [], fetched_at_utc: "2026-12-25T20:20:00Z" };
const VENCIDO = { date: "2026-12-23", zones: [zona("Ayabaca", "Ayabaca", 3)], texts: [], fetched_at_utc: "2026-12-23T20:20:00Z" };

test("ravineState: sin poder leer el aviso, kind failed con unread, antes que «vencido»; la oración no dice «sin aviso»", () => {
  const c = cargar({ ahora: AHORA });
  for (const rw of [null, VENCIDO]) {
    const st = c.with({ data: datos({ rw }) }, "ravineState(data)");
    assert.equal(st.kind, "failed");
    assert.equal(st.unread, "708 zonas sin nivel reconocible");
    const text = sp(c.with({ data: datos({ rw }) }, "ravineStateText(ravineState(data))"));
    assert.equal(text, "No pudimos leer el aviso de quebradas de SENAMHI de la consulta de las 07:20: no quiere decir que no haya aviso");
    assert.equal(c.with({ data: datos({ rw }) }, "ravineFailedStatus(ravineState(data)).label"), "SIN DATO");
  }
  // Sin la marca, la fuente caída sigue siendo «SIN CONSULTA»; la respuesta leída sin zonas, «sin aviso».
  assert.equal(c.with({ data: datos({ unread: null }) }, "ravineFailedStatus(ravineState(data)).label"), "SIN CONSULTA");
  assert.equal(c.with({ data: datos({ unread: null, ok: true }) }, "ravineState(data).kind"), "none");
  // Con el aviso anterior vigente: se muestra, con la advertencia de que el último no se leyó.
  const held = c.with({ data: datos({ rw: VIGENTE }) }, "ravineState(data)");
  assert.equal(held.kind, "zones");
  assert.equal(sp(c.with({ data: datos({ rw: VIGENTE }) }, "ravineHeldText(ravineState(data))")), "No pudimos leer el aviso de la consulta de las 07:20");
});

test("portada: la fila de Quebradas con SIN DATO y la oración", () => {
  const c = cargarPortada({ ahora: AHORA });
  const html = sp(c.with({ data: datos() }, "state.data = data; frontRowsHtml(data)"));
  const row = html.split('<div class="hl-srow').find((r) => r.includes("Quebradas"));
  assert.match(row, /SIN DATO<\/span>/);
  assert.match(row, /No pudimos leer el aviso de quebradas de SENAMHI de la consulta de las 07:20: no quiere decir que no haya aviso\./);
  assert.doesNotMatch(row, /SIN AVISO|Sin aviso/);
});

test("Mi zona: la etiqueta SIN DATO y la oración del lugar", () => {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  const p = { id: "ayabaca", district: "Ayabaca", province: "Ayabaca", rain_zone: "sierra" };
  assert.match(c.with({ P: p, data: datos() }, "ravineChip(placeRavines(P, data))"), /SIN DATO/);
  assert.equal(sp(c.with({ P: p, data: datos() }, "ravineText(P, data)")), "No pudimos leer el aviso de quebradas de SENAMHI de la consulta de las 07:20: no quiere decir que no haya aviso.");
  // El mensaje para compartir lo dice (callarlo se leería como «sin aviso»).
  c.global.mz = { ravines: null };
  assert.match(sp(c.with({ P: { ...p, id: "ayabaca" }, data: datos() }, "placeShareText(P, data)")), /• Quebradas: no pudimos leer el aviso de quebradas de SENAMHI de la consulta de las 07:20: no quiere decir que no haya aviso\./);
  // Con el anterior vigente: sus zonas, con la advertencia.
  assert.match(sp(c.with({ P: p, data: datos({ rw: VIGENTE }) }, "ravineText(P, data)")), /No pudimos leer el aviso de la consulta de las 07:20: es el último que se tiene\.$/);
});

test("Quebradas: la frase de arriba con SIN DATO", () => {
  const c = cargar({ ahora: AHORA, archivos: ["js/comun.js", "js/quebradas.js"] });
  const ctx = "qcContext(data, { type: 'FeatureCollection', features: [] }, null)";
  assert.equal(sp(c.with({ data: datos() }, `qcLeadText(${ctx})`)), "No pudimos leer el aviso de quebradas de SENAMHI de la consulta de las 07:20: no quiere decir que no haya aviso.");
  assert.match(c.with({ data: datos() }, `qcWhenHtml(${ctx}.st, data)`), /aviso oficial de SENAMHI/);
  // Revisión de D89: ni la lista ni el mapa dicen «sin aviso».
  assert.equal(c.with({ data: datos() }, `qcTopHtml(${ctx})`), '<p class="qc-sub">Sin datos del aviso por ahora.</p>');
  assert.equal(c.with({ data: datos() }, `ravineFailedStatus(${ctx}.st).label`), "SIN DATO");
});
