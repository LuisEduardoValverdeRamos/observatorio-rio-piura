// D86: la lluvia de cada hora de todas las estaciones automáticas de Piura en Lluvia: la segunda oración del mensaje, la
// línea «Ahora» de la ficha del distrito (estación propia, varias, sin dato reciente o la más cercana con sus km), la lista
// de la última hora y de 24 horas, y las 24 barras. Con distritos cuadrados de prueba y el reloj del 25-dic-2026, 16:45
// en Lima.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const AHORA = "2026-12-25T21:45:00Z";
const sp = (t) => String(t).replace(/[  ]/g, " ");
const cuadro = (ubigeo, name, province, lon, lat) => ({
  type: "Feature",
  properties: { ubigeo, name, province },
  geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + 0.1, lat], [lon + 0.1, lat + 0.1], [lon, lat + 0.1], [lon, lat]]] },
});
const GEO = { type: "FeatureCollection", features: [
  cuadro("200105", "Catacaos", "Piura", -80.7, -5.35),
  cuadro("200104", "Castilla", "Piura", -80.6, -5.25),
  cuadro("200608", "Salitral", "Sullana", -80.7, -4.9),
  cuadro("200406", "Salitral", "Morropón", -79.9, -5.4),
  cuadro("200401", "Chulucanas", "Morropón", -80.2, -5.15),
] };

// 24 horas que terminan a las 16:00: la última con last, una antes con 3 mm y una sin dato.
const serie = (last, end = 16) => Array.from({ length: 24 }, (_, i) => {
  const h = (end - 23 + i + 24) % 24;
  return [`2026-12-25T${String(h).padStart(2, "0")}:00`, i === 23 ? last : i === 20 ? 3 : i === 5 ? null : 0];
});
const est = (code, name, ubigeo, district, last, sum, hora = "16:00") => ({
  code, name, ubigeo, district, zone: null, time_local: `2026-12-25T${hora}:00-05:00`, last_hour_mm: last, sum_24h_mm: sum,
  hours_24h: 23, quality: "ok", series_24h: serie(last, Number(hora.slice(0, 2))),
});

function datos(cambios = {}) {
  return {
    generated_at_utc: "2026-12-25T21:40:00Z",
    stale_after_minutes: 180,
    stations: [],
    weather_warnings: [],
    rain_warning_areas: [{ date: "2026-12-25", warnings: [{ number: 533, level: 4 }], districts: { 200104: { level: 4, share: 1 }, 200105: { level: 4, share: 1 }, 200401: { level: 3, share: 1 } }, places: {}, pending: [] }],
    rain_now: [
      est("105134", "Piura", "200104", "Castilla", 0, 4.4),
      est("105112", "Miraflores", "200104", "Castilla", 2.5, 7.4),
      est("105143", "San Miguel", "200105", "Catacaos", 0, 2.5),
      est("47E0415A", "Puente Ñácara", "200401", "Chulucanas", 1.5, 65.3),
      est("472F6540", "Chulucanas", "200401", "Chulucanas", 0.1, 70.4),
      // Su último dato es de las 08:00: más de 3 horas.
      est("104109", "El Chira", "200608", "Salitral", 0, 17.3, "08:00"),
    ],
    rain_hourly_districts: {
      200104: { own: ["105112", "105134"], near: [["105143", 8.0]] },
      200105: { own: ["105143"], near: [["105134", 8.4]] },
      200401: { own: ["472F6540", "47E0415A"], near: [["105134", 50.0]] },
      200608: { own: ["104109"], near: [["105143", 30.0]] },
      200406: { own: [], near: [["104109", 20.0], ["47E0415A", 25.3]] },
    },
    rain_day: null,
    ...cambios,
  };
}

function pagina(cambios, ahora = AHORA) {
  const c = cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora });
  c.with({ GEO, DATA: datos(cambios) }, `
    var D = districtList(GEO);
    var d = (name, prov) => D.find((x) => x.name === name && (!prov || x.province === prov));
  `);
  return c;
}
const texto = (html) => sp(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

test("el mensaje: el aviso y, en otra oración, la lluvia de la última hora sin las estaciones sin dato reciente", () => {
  const c = pagina();
  assert.equal(sp(c.run("leadText(DATA, D)")),
    "Hoy hay aviso de lluvias de SENAMHI en 3 de los 5 distritos de Piura; en 2, de nivel 4 (extremo). "
    + "En la última hora llovió en 3 de las 5 estaciones que miden cada hora; lo más fuerte, 2,5 mm en Miraflores (dato de las 16:00).");
  const seco = pagina({ rain_now: datos().rain_now.map((r) => ({ ...r, last_hour_mm: 0 })) });
  assert.equal(seco.run("hourLeadText(DATA)"), "En la última hora no llovió en ninguna de las 5 estaciones que miden cada hora (dato de las 16:00).");
  // Seis horas después, ningún dato es reciente: se dice, con la hora del último.
  const tarde = pagina({}, "2026-12-26T03:45:00Z");
  assert.equal(tarde.run("hourLeadText(DATA)"), "Sin dato reciente de las estaciones que miden la lluvia cada hora: el último es del 25 dic, 16:00.");
  // Sin rain_now (latest.json anterior), solo el aviso.
  assert.equal(pagina({ rain_now: undefined }).run("hourLeadText(DATA)"), "");
});

test("«Ahora» con estación propia: la de más lluvia en la última hora y, si otra tuvo más en 24 horas, también esa", () => {
  const c = pagina();
  const cas = texto(c.run(`nowHtml(d("Castilla"), DATA)`));
  assert.equal(cas, "Ahora · dato de las 16:00 2,5 mm en la última hora Estación Miraflores, dentro del distrito. En 24 horas, 7,4 mm; cada barra es una hora.");
  const chu = texto(c.run(`nowHtml(d("Chulucanas"), DATA)`));
  assert.match(chu, /^Ahora · dato de las 16:00 1,5 mm en la última hora Estación Puente Ñácara, dentro del distrito\. En 24 horas, 65,3 mm; cada barra es una hora\./);
  assert.match(chu, /La mayor del distrito en 24 horas: Chulucanas, 70,4 mm\. También llovió en Chulucanas \(0,1 mm\)\.$/);
  // Sin lluvia: la de más lluvia en 24 horas.
  assert.equal(texto(c.run(`nowHtml(d("Catacaos"), DATA)`)), "Ahora · dato de las 16:00 No llovió en la última hora En 24 horas, 2,5 mm en la estación San Miguel, dentro del distrito; cada barra es una hora.");
  const seco = pagina({ rain_now: datos().rain_now.map((r) => ({ ...r, last_hour_mm: 0 })) });
  assert.match(texto(seco.run(`nowHtml(d("Chulucanas"), DATA)`)), /No llovió en la última hora en sus 2 estaciones En 24 horas, 70,4 mm en la estación Chulucanas, la mayor del distrito/);
});

test("«Ahora» con su estación sin dato reciente: lo dice (nunca «no llovió») y da la más cercana con dato", () => {
  const html = texto(pagina().run(`nowHtml(d("Salitral", "Sullana"), DATA)`));
  // Sin la hora ni las barras de la cercana (se leerían como del distrito).
  assert.equal(html, "Ahora · sin dato reciente Sin dato reciente Sin dato reciente en El Chira (último dato de las 08:00). "
    + "La más cercana con dato reciente es la estación San Miguel, en el distrito de Catacaos, a 30,0 km: no llovió en la última hora; en 24 horas, 2,5 mm.");
  assert.doesNotMatch(html, /No llovió/);
});

test("«Ahora» sin estación de cada hora: la más cercana con dato reciente, su distrito y los km desde la capital", () => {
  const c = pagina();
  c.run(`lv.capitals = { 200406: ["Salitral", -5.34, -79.83, {}] }`);
  // La más cercana (El Chira, a 20 km) no tiene dato reciente: va la siguiente.
  assert.equal(texto(c.run(`nowHtml(d("Salitral", "Morropón"), DATA)`)),
    "Ahora · dato de las 16:00 1,5 mm en la última hora · Puente Ñácara, a 25,3 km Salitral no tiene estación que mida cada hora. "
    + "La más cercana es la estación Puente Ñácara, en el distrito de Chulucanas, a 25,3 km de Salitral, la capital del distrito. En 24 horas, 65,3 mm; cada barra es una hora.");
  // Sin estación de ningún tipo: arriba, una sola vez, «no tiene estación de lluvia» y la más cercana; debajo, «Ahora».
  const m = texto(c.run(`measuredHtml(d("Salitral", "Morropón"), DATA, [], {})`));
  assert.equal(m, "Salitral no tiene estación de lluvia. La más cercana es la estación Puente Ñácara, en el distrito de Chulucanas, a 25,3 km de Salitral, la capital del distrito. "
    + "Ahora · dato de las 16:00 1,5 mm en la última hora En 24 horas, 65,3 mm; cada barra es una hora. Todavía no hay lluvia diaria de SENAMHI.");
  // Ninguna cercana con dato reciente.
  const tarde = pagina({}, "2026-12-26T03:45:00Z");
  assert.match(texto(tarde.run(`nowHtml(d("Salitral", "Morropón"), DATA)`)), /^Ahora · sin dato reciente Sin dato reciente Salitral no tiene estación que mida cada hora\. Las estaciones cercanas/);
  // latest.json anterior a D86: sin «Ahora».
  assert.equal(pagina({ rain_hourly_districts: undefined }).run(`nowHtml(d("Castilla"), DATA)`), "");
});

test("24 barras: una por hora, la última más oscura y las horas sin dato en gris", () => {
  const c = pagina();
  const html = c.run(`sparkHtml(DATA.rain_now[1])`);
  assert.equal((html.match(/<i/g) || []).length, 24);
  assert.match(html, /<i class="na" style="height:1px"><\/i>/);
  // La más alta (3 mm) mide 26 px; la última (2,5 mm), 22.
  assert.match(html, /<i style="height:26px"><\/i><i style="height:1px"><\/i><i style="height:1px"><\/i><i class="y" style="height:22px"><\/i><\/span>$/);
  assert.equal(c.run(`sparkHtml({ series_24h: [] })`), "");
});

test("la lista: una fila por distrito con la mayor de sus estaciones; dónde no llovió, dónde no hay dato y cuántos no tienen estación", () => {
  const c = pagina();
  const h1 = c.run(`hourListHtml(D, DATA, "h1")`);
  const filas = [...h1.matchAll(/<li class="lv-row" data-ubigeo="(\d+)">.*?<small>([^<]*)<\/small>.*?<b class="lv-v">([^<]*)<\/b>/g)].map((m) => [m[1], sp(m[2]), sp(m[3])]);
  assert.deepEqual(filas, [["200104", "estación Miraflores · la mayor de sus 2 estaciones", "2,5 mm"], ["200401", "estación Puente Ñácara · la mayor de sus 2 estaciones", "1,5 mm"]]);
  assert.match(sp(h1), /<p class="lv-dry">No llovió en la última hora en Catacaos\.<\/p>/);
  assert.match(sp(h1), /<p class="lv-dry">Sin dato reciente en Salitral \(estación El Chira, último dato de las 08:00\)\.<\/p>/);
  assert.match(h1, /<b>1 de los 5 distritos no tienen estación que mida cada hora\.<\/b>/);
  const h24 = c.run(`hourListHtml(D, DATA, "h24")`);
  assert.deepEqual([...h24.matchAll(/data-ubigeo="(\d+)"><div>/g)].map((m) => m[1]), ["200401", "200104", "200105"]);
  assert.match(sp(h24), /estación Chulucanas · la mayor de sus 2 estaciones.*70,4 mm/);
});

test("las pestañas: la última hora primero; el título y la línea de abajo cambian; sin datos de D86, solo «Ayer»", () => {
  const c = pagina();
  c.with({ GEO }, `var P = { districts: D, byDistrict: {}, stations: [] };`);
  assert.match(c.run(`listHtml(P, DATA)`), /^<div class="lv-seg" role="group" aria-label="Qué lluvia ver"><button type="button" data-lv-mode="h1" aria-pressed="true">Última hora<\/button>/);
  assert.equal(c.run(`listTitle(DATA)`), "Dónde llovió en la última hora");
  assert.equal(sp(c.run(`listSub(DATA)`)), "Medido por SENAMHI cada hora en 5 estaciones automáticas de Piura con dato reciente (1 sin dato reciente); dato de las 16:00.");
  c.run(`lv.mode = "h24"`);
  assert.equal(c.run(`listTitle(DATA)`), "Dónde llovió en las últimas 24 horas");
  c.run(`lv.mode = "day"`);
  assert.equal(c.run(`listTitle(DATA)`), "Dónde llovió");
  assert.equal(c.run(`listSub(DATA)`), "Medido por SENAMHI, de 07:00 a 07:00, en los distritos que tienen estación.");
  const viejo = pagina({ rain_hourly_districts: undefined });
  viejo.with({ GEO }, `var P = { districts: D, byDistrict: {}, stations: [] };`);
  assert.doesNotMatch(viejo.run(`listHtml(P, DATA)`), /lv-seg/);
});

test("revisión: «Ver su ficha» no cambia el distrito y las pestañas recuperan el foco", async () => {
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../../site/js/lluvia.js", import.meta.url), "utf8");
  // El hashchange solo mira #distrito=…: #lv-find no vuelve al distrito guardado por Mi zona.
  assert.match(js, /addEventListener\("hashchange", \(\) => \{\n    const m = \/\^#distrito=/);
  assert.match(js, /const up = ev\.target\.closest\("a\.lv-up"\);\n    if \(up\) \{\n      ev\.preventDefault\(\);/);
  assert.match(js, /if \(again\) again\.focus\(\);/);
});
