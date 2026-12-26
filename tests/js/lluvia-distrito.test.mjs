// Lluvia por distrito (D74, lluvia.js): el distrito de cada estación (dos Salitral), la lluvia de ayer por distrito y la
// estación más cercana, los tres días del aviso, la frase de arriba con la vigencia de todos los avisos de lluvias, la
// semana de barras, el buscador, la lista, las provincias y el mapa. Con distritos cuadrados de prueba y el reloj del
// 19-dic-2026, 12:00 en Lima.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const AHORA = "2026-12-19T17:00:00Z";
const plano = (v) => JSON.parse(JSON.stringify(v));

// Un cuadrado de 0,1° con la esquina suroeste en (lon, lat).
const cuadro = (ubigeo, name, province, lon, lat) => ({
  type: "Feature",
  properties: { ubigeo, name, province },
  geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + 0.1, lat], [lon + 0.1, lat + 0.1], [lon, lat + 0.1], [lon, lat]]] },
});
const GEO = {
  type: "FeatureCollection",
  features: [
    cuadro("200105", "Catacaos", "Piura", -80.7, -5.35),
    cuadro("200104", "Castilla", "Piura", -80.6, -5.25),
    cuadro("200608", "Salitral", "Sullana", -80.7, -4.9),
    cuadro("200406", "Salitral", "Morropón", -79.9, -5.4),
    cuadro("200401", "Chulucanas", "Morropón", -80.2, -5.15),
  ],
};
// rain_geo.json, como lo pone build_site en la página: { código: [lat, lon, alt] }.
const RAIN_GEO = { 105063: [-5.3, -80.65, 20], X2: [-5.1, -80.15, 90], X3: [-5.11, -80.16, 95] };
const aviso = (number, title, start, end) => ({ number, title, start: `${start} de diciembre de 2026 a las 00:00 horas`, end: `${end} de diciembre de 2026 a las 23:59 horas` });

function datos(cambios = {}) {
  return {
    weather_warnings: [
      aviso(522, "PRECIPITACIONES EN LA COSTA NORTE Y CENTRO; Y SIERRA", "viernes, 18", "domingo, 20"),
      aviso(525, "INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA", "sábado, 19", "martes, 22"),
    ],
    rain_warning_areas: [{
      date: "2026-12-19",
      warnings: [{ number: 522, level: 4 }],
      districts: { 200105: { level: 4, share: 0.32 }, 200104: { level: 3, share: 1 }, 200608: { level: 4, share: 1 } },
      places: {},
      pending: [],
    }],
    rain_day: {
      date: "2026-12-18",
      fetched_at_utc: "2026-12-19T16:20:07Z",
      stations: [
        { code: "105063", name: "SAN MIGUEL", district: "CATACAOS", value_mm: 26.4, extreme: "Día extremadamente lluvioso", extreme_level: 3 },
        // Sin coordenadas en rain_geo: van en el código. Cae en el Salitral de Morropón.
        { code: "P-5.3500_-79.8500_SALITRAL", name: "SALITRAL", district: "SALITRAL", value_mm: 3.1, extreme: null },
        { code: "X2", name: "CHULUCANAS", district: "CHULUCANAS", value_mm: 1, extreme: null },
        { code: "X3", name: "LA MATANZA DE CHULUCANAS", district: "CHULUCANAS", value_mm: 4, extreme: null },
        { code: "X4", name: "SIN DATO", district: "CASTILLA", value_mm: null, extreme: null },
      ],
    },
    ...cambios,
  };
}

function pagina(cambios) {
  const c = cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora: AHORA });
  c.with({ GEO, RAIN_GEO, DATA: datos(cambios) }, `
    var D = districtList(GEO);
    var ST = rainStations(DATA.rain_day, D, RAIN_GEO);
    var BY = rainByDistrict(ST);
    var d = (name, prov) => D.find((x) => x.name === name && (!prov || x.province === prov));
  `);
  return c;
}

test("coordenadas de una estación: de rain_geo o de su código", () => {
  const c = pagina();
  assert.deepEqual(plano(c.run(`stationLatLon("105063", RAIN_GEO)`)), [-5.3, -80.65]);
  assert.deepEqual(plano(c.run(`stationLatLon("P-4.6429_-80.5472_LANCONES", {})`)), [-4.6429, -80.5472]);
  assert.equal(c.run(`stationLatLon("47E0E1A2", {})`), null);
});

test("cada estación con su distrito: por el nombre y, si hay dos Salitral, por su punto", () => {
  const c = pagina();
  const st = plano(c.run("ST.map((s) => [s.name, s.ubigeo, s.place])"));
  assert.deepEqual(st, [
    ["SAN MIGUEL", "200105", "Catacaos"],
    ["SALITRAL", "200406", "Salitral"],
    ["CHULUCANAS", "200401", "Chulucanas"],
    ["LA MATANZA DE CHULUCANAS", "200401", "Chulucanas"],
  ], "la estación sin dato no cuenta");
  // Un nombre que no está en el mapa: decide el punto.
  assert.equal(c.run(`rainStations({ stations: [{ code: "105063", name: "X", district: "OTRO NOMBRE", value_mm: 1 }] }, D, RAIN_GEO)[0].ubigeo`), "200105");
});

test("un distrito con varias estaciones toma la de mayor lluvia", () => {
  const c = pagina();
  assert.equal(c.run(`BY["200401"].name`), "LA MATANZA DE CHULUCANAS");
  assert.equal(c.run(`BY["200401"].value_mm`), 4);
  assert.deepEqual(plano(c.run("Object.keys(BY).sort()")), ["200105", "200401", "200406"]);
});

test("sin estación: la más cercana con lluvia de ayer y su distancia en km", () => {
  const c = pagina();
  const n = plano(c.run(`(() => { const n = nearestStation(d("Castilla"), ST); return [n.station.name, Math.round(n.km)]; })()`));
  assert.equal(n[0], "SAN MIGUEL");
  // Del centro de Castilla (-5,2; -80,55) a San Miguel (-5,3; -80,65): unos 16 km.
  assert.ok(n[1] >= 15 && n[1] <= 17, String(n[1]));
  assert.ok(Math.abs(c.run("kmBetween([0, 0], [1, 0])") - 111.2) < 0.1);
});

test("los tres días: nivel y parte del distrito, falta el mapa o sin aviso; nunca «no lloverá»", () => {
  const c = pagina();
  const dias = (name, prov) => plano(c.run(`[0, 1, 2].map((k) => dayCell(d("${name}", "${prov}"), DATA, nextDay(todayLima(), k)).text)`));
  assert.deepEqual(dias("Catacaos", "Piura"), ["Nivel 4 (extremo) en menos de la mitad del distrito", "Aún no se sabe: falta el mapa del aviso N.° 522", "Sin aviso por ahora"]);
  assert.equal(dias("Castilla", "Piura")[0], "Nivel 3 (fuerte) en todo el distrito");
  // Sin nivel hoy en un día con mapa: sin aviso por ahora (el 525 es de temperatura, no cuenta).
  assert.equal(dias("Chulucanas", "Morropón")[0], "Sin aviso por ahora");
  assert.equal(c.run(`expectText(d("Catacaos"), DATA)`), "SENAMHI espera lluvia de nivel 4 (extremo) en parte del distrito, según su aviso N.° 522.");
  assert.equal(c.run(`expectText(d("Castilla"), DATA)`), "SENAMHI espera lluvia de nivel 3 (fuerte) en todo el distrito, según su aviso N.° 522.");
  assert.equal(c.run(`expectText(d("Chulucanas"), DATA)`), "Hoy no hay aviso de lluvias de SENAMHI para Chulucanas.");
  const todo = c.run(`D.flatMap((x) => [expectText(x, DATA), ...[0, 1, 2].map((k) => dayCell(x, DATA, nextDay(todayLima(), k)).text)]).join(" ")`);
  assert.doesNotMatch(todo, /no llover/i);
});

test("aviso de lluvias sin su mapa por distrito: «Aún no se sabe» hoy también", () => {
  const c = pagina({ rain_warning_areas: [] });
  assert.equal(c.run(`dayCell(d("Catacaos"), DATA, todayLima()).text`), "Aún no se sabe: falta el mapa del aviso N.° 522");
  assert.equal(c.run(`expectText(d("Catacaos"), DATA)`), "Aún no se sabe: falta el mapa del aviso N.° 522.");
  assert.match(c.run("leadText(DATA, D, BY)"), /^Hay aviso de lluvias de SENAMHI para hoy \(N.° 522\), pero aún falta su mapa por distrito\./);
});

test("la frase de arriba: distritos con aviso y el nivel mayor; la vigencia, en la leyenda; dónde llovió más, en «Ayer»", () => {
  const c = pagina();
  // D86: sin rain_now, solo la oración del aviso.
  assert.equal(c.run("leadText(DATA, D)"), "Hoy hay aviso de lluvias de SENAMHI en 3 de los 5 distritos de Piura; en 2, de nivel 4 (extremo).");
  assert.match(c.run("legendHtml(D, DATA.rain_warning_areas[0].districts, [522], DATA)"), /Aviso de SENAMHI N.° 522; rige hasta el 20 dic\. Es un pronóstico/);
  assert.equal(c.run("dayLeadText(DATA, D, BY)"), "Ayer, donde más llovió fue Catacaos: 26,4\u00a0mm.");
  // Dos avisos de lluvias vigentes: la vigencia es la del que termina más tarde, aunque no sea el primero.
  const dos = pagina({ weather_warnings: [...datos().weather_warnings, aviso(530, "LLUVIAS DE MODERADA A FUERTE INTENSIDAD", "sábado, 19", "miércoles, 23")] });
  assert.equal(dos.run("rainWarningsUntil(DATA)"), "2026-12-23");
  assert.match(dos.run("leadText(DATA, D)"), /; en 2, de nivel 4 \(extremo\)\. Falta el mapa por distrito del aviso N.° 530\.$/);
  // Sin avisos de lluvias: se dice.
  const sin = pagina({ weather_warnings: [aviso(525, "INCREMENTO DE TEMPERATURA DIURNA", "sábado, 19", "martes, 22")], rain_warning_areas: [] });
  assert.equal(sin.run("rainWarningsUntil(DATA)"), null);
  assert.equal(sin.run("leadText(DATA, D)"), "Hoy no hay aviso de lluvias de SENAMHI para Piura.");
});

test("lo medido: la calificación de SENAMHI y siete días de la estación", () => {
  const c = pagina();
  assert.equal(c.run(`measuredText(BY["200105"], DATA.rain_day)`), "Ayer, 26,4\u00a0mm: un día extremadamente lluvioso.");
  assert.equal(c.run(`measuredText({ name: "BERNAL", value_mm: 0 }, DATA.rain_day)`), "Ayer no llovió en Bernal (0 mm).");
  const dias = { days: [{ date: "2026-12-17", stations: { 105063: 2.5 } }, { date: "2026-12-12", stations: { 105063: 0 } }] };
  const sem = plano(c.with({ dias }, `weekOf("105063", DATA.rain_day, dias)`));
  assert.deepEqual(sem.map((x) => x.date), ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.deepEqual(sem.map((x) => x.mm), [0, null, null, null, null, 2.5, 26.4]);
  // La clave de rain_days.json: las dos primeras partes del código.
  assert.equal(c.run(`dayKey("P-5.3500_-79.8500_SALITRAL")`), "P-5.3500_-79.8500");
});

test("¿Llovió en X? sin estación: lo dice, con la más cercana y su distancia", () => {
  const c = pagina();
  const html = c.run(`measuredHtml(d("Castilla"), DATA, ST, BY)`);
  assert.match(html, /Castilla no tiene estación de lluvia\./);
  assert.match(html, /La más cercana es San Miguel, en Catacaos, a 15,7 km\.<\/p><p class="lv-day">Ayer, 26,4 mm/);
  assert.equal((html.match(/<li/g) || []).length, 7);
  const own = c.run(`measuredHtml(d("Catacaos"), DATA, ST, BY)`);
  assert.match(own, /estación San Miguel, dentro del distrito/);
  assert.doesNotMatch(own, /no tiene estación/);
});

test("el buscador: sin tildes, primero los que empiezan así", () => {
  const c = pagina();
  // Los dos Salitral, en el orden de las provincias.
  assert.deepEqual(plano(c.run(`districtMatches("sali", D).map((x) => x.province)`)), ["Sullana", "Morropón"]);
  assert.deepEqual(plano(c.run(`districtMatches("CASTI", D).map((x) => x.name)`)), ["Castilla"]);
  assert.deepEqual(plano(c.run(`districtMatches("acaos", D).map((x) => x.name)`)), ["Catacaos"]);
  assert.deepEqual(plano(c.run(`districtMatches("  ", D)`)), []);
});

test("la lista: las 8 primeras, el resto plegado y la nota con los distritos sin estación, calculada", () => {
  const c = pagina();
  const html = c.run(`(() => {
    const many = Array.from({ length: 11 }, (_, i) => ({ ubigeo: "9" + String(i).padStart(5, "0"), name: "D" + i }));
    const by = Object.fromEntries(many.slice(0, 9).map((x, i) => [x.ubigeo, { name: "EST " + i, value_mm: i + 1, extreme: null }]));
    return rainListHtml(many, by);
  })()`);
  const top = html.slice(0, html.indexOf("<details"));
  assert.equal((top.match(/<li /g) || []).length, 8);
  // D86: al tocar la fila se elige el distrito.
  assert.match(top, /^<ul class="lv-rain"><li class="lv-row" data-ubigeo="900008"><div><button type="button" class="lv-name" data-ubigeo="900008">D8<\/button>/, "de mayor a menor");
  assert.match(html, /<summary>Ver los 9 distritos con estación<\/summary>/);
  assert.match(html, /<b>2 de los 11 distritos no tienen estación de lluvia\.<\/b>/);
});

test("las provincias: conteo por nivel y abierta solo la del distrito elegido", () => {
  const c = pagina();
  c.run(`lv.ubigeo = "200105"`);
  const html = c.run(`provincesHtml(D, DATA.rain_warning_areas[0].districts, ST, BY)`);
  const provs = [...html.matchAll(/<details class="lv-prov"( open)?><summary><b>([^<]+)<\/b>/g)].map((m) => [m[2], Boolean(m[1])]);
  assert.deepEqual(provs, [["Piura", true], ["Sullana", false], ["Morropón", false]]);
  assert.match(html, /<b>Piura<\/b><span class="lv-cnt">2 distritos<\/span><span class="lv-pills"><span class="lv-pill l4">Nivel 4 \(extremo\): 1<\/span><span class="lv-pill l3">Nivel 3 \(fuerte\): 1<\/span>/);
  assert.match(html, /<tr class="me"><th scope="row"><button type="button" class="lv-pick" data-ubigeo="200105">Catacaos<\/button>/);
  assert.match(html, /Sin estación de lluvia; la más cercana, San Miguel, a 15,7 km/);
  // Ningún nivel solo con color: cada pastilla dice su nombre.
  assert.match(html, /<span class="lv-pill none">Sin aviso<\/span>/);
});

test("el mapa: un trazo por distrito con su nivel; el elegido, resaltado y al final", () => {
  const c = pagina();
  c.run(`lv.ubigeo = "200104"`);
  const svg = c.run(`mapHtml(D, DATA.rain_warning_areas[0].districts)`);
  const paths = [...svg.matchAll(/<path class="([^"]+)" data-ubigeo="(\d+)"/g)].map((m) => [m[2], m[1]]);
  assert.equal(paths.length, 5);
  assert.deepEqual(paths.at(-1), ["200104", "lv-d l3 on"]);
  assert.deepEqual(paths.find((p) => p[0] === "200401"), ["200401", "lv-d none"]);
  // D86: sin <title> (el recuadro del mapa lo reemplaza); el texto, en aria-label. Al final, el contorno bajo el cursor.
  assert.match(svg, /aria-label="Catacaos: Nivel 4 \(extremo\) en menos de la mitad del distrito"/);
  assert.doesNotMatch(svg, /<title>/);
  assert.match(svg, /<path class="lv-hover map-hover" d="M0 0" pointer-events="none"><\/path><\/svg>$/);
  const keys = c.run(`legendHtml(D, DATA.rain_warning_areas[0].districts, [522])`);
  assert.match(keys, /Nivel 4 \(extremo\)<\/span> 2 distritos/);
  assert.match(keys, /Nivel 3 \(fuerte\)<\/span> 1 distrito</);
  assert.match(keys, /Sin aviso<\/span> 2/);
  assert.match(keys, /Aviso de SENAMHI N.° 522\./);
});

test("el distrito de entrada: el del enlace o el que guardó Mi zona", () => {
  const c = pagina();
  const guardado = { getItem: () => JSON.stringify({ lugar: "catacaos", zona: "bajo-piura", distrito: "200105" }) };
  assert.equal(c.with({ location: { hash: "#distrito=200401" }, localStorage: guardado }, "startDistrict()"), "200401");
  assert.equal(c.with({ location: { hash: "" }, localStorage: guardado }, "startDistrict()"), "200105");
  assert.equal(c.with({ location: { hash: "" }, localStorage: { getItem: () => null } }, "startDistrict()"), null);
});
