// D98: la lluvia de cada hora de Mi zona sale de la misma fuente que Lluvia (rain_hourly_districts, D86). Paridad: para cada
// uno de los 65 distritos, Mi zona y Lluvia nombran las mismas estaciones (las del distrito; sin ninguna, la más cercana
// con dato reciente que da Lluvia es la primera de las hasta tres de Mi zona). Y la lluvia diaria «zona» (Canchaque), hasta
// tres estaciones, primero las que publicaron algo en los últimos días. Con el data/latest.json del repositorio y una variante con la estación más cercana sin dato reciente.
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

// Variantes fijas (no dependen de la hora de los datos del repositorio): todas las estaciones al día; las propias de cada
// distrito sin dato reciente (Lluvia da entonces la más cercana con dato, y Mi zona también); y la más cercana de los que
// no tienen estación propia, sin dato reciente (las dos páginas pasan a la siguiente).
const VIEJO = "2026-12-20T08:00:00-05:00";
function variante(fn) {
  const d = structuredClone(DATA);
  const fresh = new Date(Date.parse(d.generated_at_utc) - 15 * 60e3 - 5 * 3600e3).toISOString().slice(0, 19) + "-05:00";
  for (const r of d.rain_now) Object.assign(r, { time_local: fresh, last_hour_mm: typeof r.last_hour_mm === "number" ? r.last_hour_mm : 0 });
  const by = Object.fromEntries(d.rain_now.map((r) => [r.code, r]));
  fn(d, by);
  return d;
}
const alDia = () => variante(() => {});
// Solo las del distrito que se prueba (cada estación es propia de algún distrito: todas a la vez no dejarían ninguna cercana).
const propiasViejas = (u) => variante((d, by) => { for (const c of d.rain_hourly_districts[u].own || []) if (by[c]) by[c].time_local = VIEJO; });
const sinLaPrimera = () => variante((d, by) => {
  for (const m of Object.values(d.rain_hourly_districts)) if (!(m.own || []).length && m.near && m.near[0] && by[m.near[0][0]]) by[m.near[0][0]].time_local = VIEJO;
});

test("paridad: para cada uno de los 65 distritos, Mi zona y Lluvia nombran las mismas estaciones de cada hora", () => {
  assert.ok(DATA.rain_hourly_districts && Object.keys(DATA.rain_hourly_districts).length === 65);
  const L = lluvia(), M = miZona();
  const districts = PLACES.filter((p) => p.kind === "distrito");
  assert.equal(districts.length, 65);
  const sitio = DATA, todas = alDia(), sinPrimera = sinLaPrimera();
  for (const [name, dataOf, minNear] of [["datos del sitio", () => sitio, 0], ["todas al día", () => todas, 30],
    ["propias sin dato", (u) => propiasViejas(u), 15], ["sin la más cercana", () => sinPrimera, 30]]) {
    let compared = 0;
    for (const p of districts) {
      const data = dataOf(p.ubigeo);
      // Lo que muestra Lluvia (nowHtml): las del distrito y, si ninguna tiene dato reciente, la más cercana con dato.
      const l = JSON.parse(L.with({ U: p.ubigeo, D: data }, "JSON.stringify((() => { const h = hourlyOf({ ubigeo: U }, D); return { own: h.own.map((r) => r.code), live: h.live.length, near: h.near ? h.near.station.code : null }; })())"));
      const m = JSON.parse(M.with({ P: p, D: data }, "JSON.stringify((() => { const h = placeHourly(P, D); return { own: h.own.map((r) => r.code), near: h.near.map((x) => x.station.code) }; })())"));
      assert.deepEqual(m.own, l.own, `${p.id} (${name}): estaciones del distrito`);
      const shown = l.live ? null : l.near;
      assert.equal(m.near[0] ?? null, shown, `${p.id} (${name}): la más cercana con dato`);
      assert.ok(m.near.length <= (l.own.length ? 1 : 3), p.id);
      if (shown) compared++;
      // La ficha nombra esas estaciones, con su distrito si no se llama como él.
      const text = sp(M.with({ P: p, D: data }, "lastHourText(P, D)"));
      for (const c of [...m.own, ...m.near]) {
        const r = data.rain_now.find((x) => x.code === c);
        assert.ok(text.includes(r.name), `${p.id} (${name}): «${r.name}» no está en «${text}»`);
      }
    }
    assert.ok(compared >= minNear, `${name}: solo ${compared} distritos con la más cercana comparada`);
  }
});

test("una estación que no se llama como su lugar lleva el distrito (Canchaque está en San Miguel de El Faique)", () => {
  const M = miZona();
  assert.equal(M.run(`hourName({ name: "Canchaque", district: "San Miguel de El Faique", place: null })`), "Canchaque (San Miguel de El Faique)");
  assert.equal(M.run(`hourName({ name: "Piura", district: "Castilla", place: "Castilla" })`), "Piura (Castilla)");
  assert.equal(M.run(`hourName({ name: "Chulucanas", district: "Chulucanas", place: null })`), "Chulucanas");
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

test("lluvia diaria «zona»: hasta tres estaciones, de la más cercana a la más lejana (Canchaque llevaba 16)", () => {
  const M = miZona();
  const canchaque = PLACES.find((p) => p.id === "canchaque");
  assert.ok(canchaque.rain_stations.filter((s) => s.network === "diaria" && s.scope === "zona").length > 3);
  const sts = JSON.parse(M.with({ P: canchaque }, "JSON.stringify(dailyStations(P))"));
  assert.ok(sts.length <= 3 && sts.length > 0, String(sts.length));
  assert.deepEqual(sts.map((s) => s.km), [...sts.map((s) => s.km)].sort((a, b) => a - b));
  // Con el archivo de los últimos días, primero las que publicaron algo; sin él, por distancia.
  const archivo = { days: [{ date: "2026-12-20", stations: Object.fromEntries(canchaque.rain_stations.filter((s) => s.scope === "zona").slice(-2).map((s) => [s.code, 1.0])) }] };
  const conDatos = JSON.parse(M.with({ P: canchaque, A: archivo }, "JSON.stringify(dailyStations(P, A).map((s) => s.code))"));
  for (const c of Object.keys(archivo.days[0].stations)) assert.ok(conDatos.includes(c), `${c} con datos y fuera de las tres`);
  // Los lugares con estación diaria propia: todas las propias, en el orden de places.json.
  for (const p of PLACES) {
    const mine = [...new Set(p.rain_stations.filter((s) => s.network === "diaria" && s.scope !== "zona").map((s) => s.same_as || s.code))];
    const got = JSON.parse(M.with({ P: p }, "JSON.stringify(dailyStations(P, null).filter((s) => s.scope !== 'zona').map((s) => s.same_as || s.code))"));
    assert.deepEqual(got, mine, p.id);
  }
});
