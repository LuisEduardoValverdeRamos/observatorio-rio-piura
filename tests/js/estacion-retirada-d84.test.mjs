// D84: estación que SENAMHI dejó de publicar (Tambogrande salió de su lista de estaciones hidrológicas el 23-dic-2026)
// y la lectura del PECHP cuando la estación no tiene dato al día. Último caudal de SENAMHI: 269,22 m³/s a las 14:00 del
// 22-dic; informe del PECHP del 24-dic: 264 m³/s a las 07:00, máximo de 274 m³/s en 24 horas. D92: el texto, el mismo en
// todas partes (goneText): «SENAMHI la retiró de su monitoreo de caudal el 23 dic».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";

const N = "\u00a0";
const AHORA = Date.parse("2026-12-24T10:30:00-05:00");
const TG = "47E0522C";

function datos({ gone = true, pechp = true } = {}) {
  const d = fixture();
  d.generated_at_utc = "2026-12-24T15:20:00Z";
  d.sources = (d.sources || []).map((x) => ({ ...x, last_attempt_utc: d.generated_at_utc, last_success_utc: d.generated_at_utc }));
  for (const s of d.stations) {
    // Las demás, al día.
    s.time_local = "2026-12-24T10:00:00-05:00";
    s.series_72h = s.series_72h.map(([, v]) => ["2026-12-24T10:00", v]);
  }
  const s = d.stations.find((x) => x.code === TG);
  Object.assign(s, { value: 269.22, time_local: "2026-12-22T14:00:00-05:00", quality: "stale", status: "normal",
    thresholds: { yellow: 500, orange: 700, red: 1200 }, gone_since: gone ? "2026-12-23T17:43:00Z" : null,
    pechp_ref: pechp ? { value: 264, time_local: "2026-12-24T07:00:00-05:00", max_24h: 274, date: "2026-12-24" } : null });
  return d;
}
const tg = (d) => d.stations.find((x) => x.code === TG);

test("la nota: SENAMHI la retiró y el dato del PECHP frente al amarillo", () => {
  const c = cargar({ ahora: AHORA });
  const d = datos();
  assert.equal(c.with({ data: d, s: tg(d) }, "offlineNote(s, data)"),
    "SENAMHI la retiró de su monitoreo de caudal el 23 dic. "
    + `El informe diario del PECHP (Proyecto Especial Chira-Piura) da 264${N}m³/s a las 07:00, con un máximo de 274${N}m³/s en 24 horas; el amarillo de SENAMHI es 500${N}m³/s.`);
  // Sobre un umbral, cuál.
  const alto = datos();
  tg(alto).pechp_ref.value = 820;
  assert.match(c.with({ data: alto, s: tg(alto) }, "offlineNote(s, data)"), new RegExp(`da 820${N}m³/s a las 07:00, con un máximo de 274${N}m³/s en 24 horas; está sobre el naranja de SENAMHI \\(700${N}m³/s\\)\\.$`));
  // Solo una de las dos.
  const soloPechp = datos({ gone: false });
  assert.match(c.with({ data: soloPechp, s: tg(soloPechp) }, "offlineNote(s, data)"), /^El informe diario del PECHP/);
  const soloGone = datos({ pechp: false });
  assert.match(c.with({ data: soloGone, s: tg(soloGone) }, "offlineNote(s, data)"), /^SENAMHI la retiró de su monitoreo de caudal el 23 dic\.$/);
  // Con dato al día no hay nota, aunque traiga gone_since o pechp_ref.
  const vivo = datos();
  Object.assign(tg(vivo), { time_local: "2026-12-24T10:00:00-05:00", quality: "ok" });
  assert.equal(c.with({ data: vivo, s: tg(vivo) }, "offlineNote(s, data)"), "");
  // Un último dato de SENAMHI posterior a las 07:00 del PECHP: el del PECHP no va.
  const despues = datos({ gone: false });
  tg(despues).time_local = "2026-12-24T07:00:00-05:00";
  assert.equal(c.with({ data: despues, s: tg(despues) }, "offlineNote(s, data)"), "");
  // Un latest.json anterior a D84: nada.
  const viejo = datos({ gone: false, pechp: false });
  delete tg(viejo).gone_since;
  assert.equal(c.with({ data: viejo, s: tg(viejo) }, "offlineNote(s, data)"), "");
});

test("revisión: sin repetir el PECHP del dato trabado y con 72 horas sin dato", () => {
  const c = cargar({ ahora: AHORA });
  // Trabado en amarillo y después retirada: flatNote ya da la lectura del PECHP; offlineNote no la repite.
  const trabado = datos();
  Object.assign(tg(trabado), { value: 600, status: "amarillo", flat_hours: 10, flat_range: [599, 601], next_threshold: "orange", pct_next: 85.7 });
  const notes = c.with({ data: trabado, s: tg(trabado) }, "dataNotesHtml(s, data)");
  assert.equal((notes.match(/PECHP/g) || []).length, 1);
  assert.match(notes, /SENAMHI la retiró de su monitoreo de caudal el 23 dic\./);
  // Sin dato en 72 horas (value null): la tarjeta lleva la nota.
  const vacio = datos();
  Object.assign(tg(vacio), { value: null, time_local: null, quality: "missing" });
  assert.match(c.with({ data: vacio, s: tg(vacio) }, "stationCard(s, data, '')"), /Sin dato de Tambogrande en las últimas 72 horas.*<p class="bp-small">SENAMHI la retiró de su monitoreo de caudal el 23 dic\..*PECHP/);
});

test("el titular dice el motivo y el dato del PECHP", () => {
  const c = cargar({ ahora: AHORA });
  const { bajo } = c.with({ data: datos() }, "headline(data)");
  assert.equal(bajo, `Hacia el Bajo Piura: sin dato reciente de Tambogrande (SENAMHI la retiró de su monitoreo de caudal el 23 dic; el PECHP midió 264${N}m³/s a las 07:00).`);
});

test("la línea de estaciones sin dato, la ficha, la tarjeta y Fuentes", () => {
  const c = cargar({ ahora: AHORA });
  const d = datos();
  assert.match(c.with({ data: d, list: [tg(d)] }, "staleListHtml(list, 12)"), /Sin dato nuevo de Tambogrande \(SENAMHI la retiró de su monitoreo de caudal el 23 dic; último: 22 dic, 14:00\)\./);
  const notes = c.with({ data: d, s: tg(d) }, "dataNotesHtml(s, data)");
  assert.match(notes, /class="note datanote".*SENAMHI la retiró de su monitoreo de caudal el 23 dic\./);
  assert.match(c.with({ data: d, s: tg(d) }, "stationCard(s, data, '')"), /<p class="bp-small">SENAMHI la retiró de su monitoreo de caudal el 23 dic\..*PECHP/);
  assert.match(c.with({ data: d, list: [tg(d)] }, "upstreamNotesHtml(list, data)"), /<strong>Tambogrande:<\/strong> SENAMHI la retiró de su monitoreo de caudal el 23 dic\./);
  const e = cargar({ archivos: ["js/comun.js", "js/estado.js"], ahora: AHORA });
  assert.match(e.with({ data: d }, "stationRows(data)"), /<span class="cell-note">SENAMHI la retiró de su monitoreo de caudal el 23 dic<\/span>/);
});

test("Gráficos por río: la tira lleva la nota", () => {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    addEventListener: () => {},
    innerWidth: 360,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(readFileSync(new URL("../../site/js/app.js", import.meta.url), "utf8"));
  const d = datos();
  assert.match(c.with({ data: d, s: tg(d) }, "stripHtml(s, data)"), /<span class="cell-note">SENAMHI la retiró de su monitoreo de caudal el 23 dic\./);
});

test("D92: goneText, el texto reutilizable", () => {
  const c = cargar({ ahora: AHORA });
  const d = datos();
  assert.equal(c.with({ data: d, s: tg(d) }, "goneText(s, data)"), "SENAMHI la retiró de su monitoreo de caudal el 23 dic");
  // Sin data (la lista de estaciones sin dato al día), igual.
  assert.equal(c.with({ s: tg(d) }, "goneText(s)"), "SENAMHI la retiró de su monitoreo de caudal el 23 dic");
  // El día es el de Perú: las 03:00 UTC del 24 son las 22:00 del 23.
  const noche = datos();
  tg(noche).gone_since = "2026-12-24T03:00:00Z";
  assert.equal(c.with({ data: noche, s: tg(noche) }, "goneText(s, data)"), "SENAMHI la retiró de su monitoreo de caudal el 23 dic");
  // Con dato al día o sin gone_since, nada.
  const vivo = datos();
  Object.assign(tg(vivo), { time_local: "2026-12-24T10:00:00-05:00", quality: "ok" });
  assert.equal(c.with({ data: vivo, s: tg(vivo) }, "goneText(s, data)"), "");
  assert.equal(c.with({ data: datos({ gone: false }), s: tg(datos({ gone: false })) }, "goneText(s, data)"), "");
  // Ya no queda el texto de antes en el sitio.
  for (const f of ["comun.js", "estado.js", "app.js", "mi-zona.js", "principal.js", "rio.js"]) {
    const src = readFileSync(new URL(`../../site/js/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /"SENAMHI dejó de publicarla|`SENAMHI dejó de publicar|desde la actualización del \$\{dayHour\(s\.gone_since/, f);
  }
});

test("D92: la fila del Piura en la portada dice el motivo", async () => {
  const { cargarPortada } = await import("./dom-juguete.mjs");
  const c = cargarPortada({ ahora: AHORA });
  const d = datos({ pechp: false });
  Object.assign(tg(d), { value: null, time_local: null, quality: "missing", series_72h: [] });
  const nacara = d.stations.find((x) => x.code === "47E0415A");
  Object.assign(nacara, { peak_72h: null, status: "normal", quality: "ok", trend: { ...nacara.trend, label: "estable" } });
  for (const l of nacara.downstream || []) Object.assign(l, { eta_from_local: null, eta_to_local: null });
  const by = "Object.fromEntries(data.stations.map((x) => [x.code, x]))";
  const note = c.with({ data: d }, `state.data = data; upstreamNote(${by}, data)`).replace(/\u00a0/g, " ");
  assert.match(note, /; sin dato de Tambogrande \(SENAMHI la retiró de su monitoreo de caudal el 23 dic\)$/);
});
