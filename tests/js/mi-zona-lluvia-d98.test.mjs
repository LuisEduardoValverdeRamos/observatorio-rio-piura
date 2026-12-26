// D98: la lluvia de cada hora de Mi zona sale de la misma fuente que Lluvia (rain_hourly_districts, D86). Paridad: para cada
// uno de los 65 distritos, Mi zona y Lluvia nombran las mismas estaciones (las del distrito; sin ninguna, la más cercana
// con dato reciente que da Lluvia es la primera de las hasta tres de Mi zona). Y la lluvia diaria «zona» (Canchaque), hasta
// tres estaciones. Con el data/latest.json del repositorio y una variante con la estación más cercana sin dato reciente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const DATA = JSON.parse(readFileSync(new URL("../../data/latest.json", import.meta.url), "utf8"));
const AHORA = Date.parse(DATA.generated_at_utc) + 10 * 60e3;
const sp = (t) => String(t).replace(/[\u00a0\u202f]/g, " ");

function lluvia() {
  return cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora: AHORA });
}
function miZona() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.with({ P: PLACES }, "MZ = { frame: null, places: P, zones: {}, facts: {}, write: '', ravines_doc: '' }");
  return c;
}

// La estación más cercana de cada distrito sin estación propia, sin dato reciente: las dos páginas pasan a la siguiente.
function sinLaPrimera() {
  const d = structuredClone(DATA);
  const by = Object.fromEntries(d.rain_now.map((r) => [r.code, r]));
  for (const m of Object.values(d.rain_hourly_districts)) {
    if (!(m.own || []).length && m.near && m.near[0] && by[m.near[0][0]]) by[m.near[0][0]].time_local = "2026-12-20T08:00:00-05:00";
  }
  return d;
}

test("paridad: para cada uno de los 65 distritos, Mi zona y Lluvia nombran las mismas estaciones de cada hora", () => {
  assert.ok(DATA.rain_hourly_districts && Object.keys(DATA.rain_hourly_districts).length === 65);
  const L = lluvia(), M = miZona();
  const districts = PLACES.filter((p) => p.kind === "distrito");
  assert.equal(districts.length, 65);
  for (const [name, data] of [["datos del sitio", DATA], ["sin la más cercana", sinLaPrimera()]]) {
    let own = 0, near = 0;
    for (const p of districts) {
      const l = JSON.parse(L.with({ U: p.ubigeo, D: data }, "JSON.stringify((() => { const h = hourlyOf({ ubigeo: U }, D); return { own: h.own.map((r) => r.code), near: h.near ? h.near.station.code : null }; })())"));
      const m = JSON.parse(M.with({ P: p, D: data }, "JSON.stringify((() => { const h = placeHourly(P, D); return { own: h.own.map((r) => r.code), near: h.near.map((x) => x.station.code) }; })())"));
      assert.deepEqual(m.own, l.own, `${p.id} (${name}): estaciones del distrito`);
      if (l.own.length) {
        own++;
        assert.deepEqual(m.near, [], p.id);
      } else {
        assert.equal(m.near[0] ?? null, l.near, `${p.id} (${name}): la más cercana`);
        assert.ok(m.near.length <= 3, p.id);
        if (l.near) near++;
      }
      // Lo que dice la ficha nombra esas estaciones.
      const text = sp(M.with({ P: p, D: data }, "lastHourText(P, D)"));
      const names = JSON.parse(M.with({ D: data, C: [...m.own, ...m.near] }, "JSON.stringify(C.map((c) => D.rain_now.find((r) => r.code === c).name))"));
      for (const n of names) assert.ok(text.includes(n), `${p.id} (${name}): «${n}» no está en «${text}»`);
    }
    // Las estaciones propias no dependen de la hora; las cercanas con dato reciente, sí (una hora sin datos de SENAMHI).
    assert.ok(own >= 15, `${name}: ${own} con estación propia, ${near} con cercana`);
  }
});

test("sin estación propia: hasta tres de las más cercanas con dato reciente y su distancia; un centro poblado usa la de su distrito", () => {
  const M = miZona();
  const paita = PLACES.find((p) => p.id === "paita");
  const text = sp(M.with({ P: paita, D: DATA }, "lastHourText(P, D)"));
  if (!/no tienen dato reciente\.$/.test(text)) {
    assert.match(text, /^Paita no tiene estación que mida la lluvia cada hora\. Las? más cercanas? con dato reciente, en la última hora: .+, a [\d,]+ km de la capital: [\d,]+ mm \(dato de las \d\d:\d\d\)/);
  }
  assert.ok((text.match(/ km de la capital/g) || []).length <= 3);
  // Un centro poblado: «de la capital del distrito».
  const cp = PLACES.find((p) => p.kind === "centro poblado" && !(DATA.rain_hourly_districts[p.ubigeo].own || []).length);
  if (cp) assert.match(sp(M.with({ P: cp, D: DATA }, "lastHourText(P, D)")), / km de la capital del distrito: /);
});

test("lluvia diaria «zona»: hasta tres estaciones, de la más cercana a la más lejana (Canchaque llevaba 17)", () => {
  const M = miZona();
  const canchaque = PLACES.find((p) => p.id === "canchaque");
  assert.ok(canchaque.rain_stations.filter((s) => s.network === "diaria" && s.scope === "zona").length > 3);
  const sts = JSON.parse(M.with({ P: canchaque }, "JSON.stringify(dailyStations(P))"));
  assert.ok(sts.length <= 3 && sts.length > 0, String(sts.length));
  assert.deepEqual(sts.map((s) => s.km), [...sts.map((s) => s.km)].sort((a, b) => a - b));
  // Un distrito con estaciones diarias propias no cambia.
  for (const p of PLACES.filter((x) => x.rain_stations.some((s) => s.network === "diaria" && s.scope !== "zona"))) {
    const all = JSON.parse(M.with({ P: p }, "JSON.stringify(dailyStations(P).filter((s) => s.scope !== 'zona').map((s) => s.code))"));
    assert.ok(all.length > 0, p.id);
  }
});
