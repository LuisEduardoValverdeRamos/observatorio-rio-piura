// D83: la lluvia de cada hora en la ciudad de Piura y el Bajo Piura (las automáticas de SENAMHI Piura y Miraflores, en
// Castilla, y San Miguel, en Catacaos). Con los datos de la noche del 22 al 23-dic: a las 22:00, 43,8 mm en Piura y
// 34,7 mm en San Miguel; en 24 horas, 124,8 mm y 86,5 mm.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada, navegador } from "./dom-juguete.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const AHORA = Date.parse("2026-12-22T22:30:00-05:00");
const at = "2026-12-22T22:00:00-05:00";
const ciudad = (code, name, place, mm, sum, hours = 24, time = at) => ({ code, name, basin: "Piura", zone: "ciudad", place,
  time_local: time, last_hour_mm: mm, sum_24h_mm: sum, hours_24h: hours, quality: "ok", series_24h: [] });
function datos({ lluvia = true, vieja = false } = {}) {
  const d = fixture();
  d.generated_at_utc = "2026-12-23T03:20:00Z";
  const t = vieja ? "2026-12-22T15:00:00-05:00" : at;
  // Las ocho de la sierra (stations.yml), al día y sin lluvia.
  const sierra = ["Chulucanas", "Morropón", "Canchaque", "Huarmaca", "Chalaco", "Santo Domingo", "Sapillica", "Hualcuy (Ayabaca)"];
  d.rain_now = sierra.map((name, i) => ({ code: `S${i}`, name, basin: i < 6 ? "Piura" : "Chira", time_local: at, last_hour_mm: 0,
    sum_24h_mm: 0, hours_24h: 24, quality: "ok", series_24h: [] }));
  d.rain_now.push(
    ciudad("105134", "Piura", "Castilla", lluvia ? 43.8 : 0, lluvia ? 124.8 : 0, 24, t),
    ciudad("105112", "Miraflores", "Castilla", 0, lluvia ? 22.8 : 0, 5, t),
    ciudad("105143", "San Miguel", "Catacaos", lluvia ? 34.7 : 0, lluvia ? 86.5 : 0, 24, t),
  );
  return d;
}

test("la ciudad: lo de la última hora y lo acumulado en 24 horas, con las horas que faltan", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(c.with({ data: datos() }, "cityRainText(data)").replace(/ /g, " "),
    "En la última hora llovió en la ciudad: 43,8 mm en Piura (Castilla) y 34,7 mm en San Miguel (Catacaos), a las 22:00. "
    + "En las últimas 24 horas: 124,8 mm en Piura (Castilla), 86,5 mm en San Miguel (Catacaos) y 22,8 mm en Miraflores (Castilla) (faltan 19 horas).");
  assert.equal(c.with({ data: datos({ lluvia: false }) }, "cityRainText(data)"),
    "En la última hora no llovió en las tres estaciones de la ciudad y el Bajo Piura (datos de las 22:00).");
  assert.match(c.with({ data: datos({ vieja: true }) }, "cityRainText(data)"), /^Sin dato reciente de lluvia en las estaciones de la ciudad: el último es del 22 dic, 15:00\./);
  // Sin esas estaciones (latest.json anteriores), nada.
  assert.equal(c.with({ data: fixture() }, "cityRainText(data)"), "");
  // La sierra no cuenta las de la ciudad: siguen siendo «las ocho estaciones».
  assert.match(c.with({ data: datos() }, "rainText(data)"), /^En la última hora no llovió en las ocho estaciones de la parte alta/);
  assert.equal(c.with({ data: datos() }, "cityRained(data)"), true);
  assert.equal(c.with({ data: datos({ lluvia: false }) }, "cityRained(data)"), false);
});

test("portada: la fila «Lluvia en la ciudad» arriba si llovió, y la tarjeta siempre", () => {
  const c = cargarPortada({ ahora: AHORA });
  const rows = (data) => c.with({ data }, "state.data = data; frontRowsHtml(data)");
  const titles = (html) => [...html.matchAll(/<p class="hl-shead"><span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(titles(rows(datos())), ["Los ríos", "Aviso de lluvias", "Lluvia en la ciudad", "Quebradas"]);
  assert.deepEqual(titles(rows(datos({ lluvia: false }))), ["Los ríos", "Aviso de lluvias", "Quebradas"]);
  assert.match(leer("js/principal.js"), /<a class="card" href="lluvia\.html#lv-ciudad">\$\{icon\("cloud-rain"\)\}<span><span class="quick-title">Lluvia en la ciudad<\/span>/);
});

test("Lluvia: «Ahora en la ciudad y el Bajo Piura», antes que la sierra, con el distrito de cada estación", () => {
  const html = leer("lluvia.html");
  assert.ok(html.indexOf('id="lv-ciudad"') < html.indexOf('id="lv-now"'));
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(leer("js/lluvia.js"));
  const city = c.with({ data: datos() }, 'nowHtml(data, "ciudad")');
  assert.match(city, /<b>Piura<\/b><small>Castilla<\/small>/);
  assert.match(city, /<b>San Miguel<\/b><small>Catacaos<\/small>/);
  assert.doesNotMatch(c.with({ data: datos() }, "nowHtml(data)"), /Castilla/);
});

test("Mi zona: la estación de la ciudad más cercana, con la última hora y las 24 horas", () => {
  const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(leer("js/mi-zona.js"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" };
  c.run("MZ = CFG");
  const text = (id) => c.with({ p: PLACES.find((x) => x.id === id), data: datos() }, "lastHourText(p, data)").replace(/ /g, " ");
  assert.equal(text("catacaos"), "Última hora: 34,7 mm en San Miguel (Catacaos), dato de las 22:00. En 24 horas, 86,5 mm.");
  assert.equal(text("castilla"), "Última hora: 43,8 mm en Piura (Castilla), dato de las 22:00. En 24 horas, 124,8 mm.");
  // Los lugares a 12 km o menos de una de ellas; Sechura, no.
  const hourly = (id) => (PLACES.find((x) => x.id === id).rain_stations || []).filter((s) => s.network === "horaria").map((s) => s.code);
  assert.deepEqual(hourly("piura"), ["105134"]);
  assert.deepEqual(hourly("pedregal-grande"), ["105143"]);
  assert.ok(!hourly("sechura").some((code) => ["105134", "105112", "105143"].includes(code)));
});
