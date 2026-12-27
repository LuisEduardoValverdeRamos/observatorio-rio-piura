// Quebradas hasta el centro poblado (D75, quebradas.js): la frase de arriba en centros poblados y habitantes, el aviso
// cuando data/quebradas.json no es del día o no pasó la comprobación, la ficha del distrito (titular, zonas, tabla,
// «También dentro de las zonas» y su mapa), la región (mapa, leyenda, los más poblados y las provincias), la nota de la
// ciudad, el buscador y el enlace. Con distritos cuadrados de prueba y el reloj del 15-dic-2026, 16:00 en Lima.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const AHORA = "2026-12-15T21:00:00Z";
const NB = " ";
const plano = (v) => JSON.parse(JSON.stringify(v));

const cuadro = (ubigeo, name, province, lon, lat) => ({
  type: "Feature",
  properties: { ubigeo, name, province },
  geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + 0.1, lat], [lon + 0.1, lat + 0.1], [lon, lat + 0.1], [lon, lat]]] },
});
const GEO = {
  type: "FeatureCollection",
  features: [
    cuadro("200105", "Catacaos", "Piura", -80.7, -5.35),
    cuadro("200605", "Marcavelica", "Sullana", -80.8, -4.7),
    cuadro("200601", "Sullana", "Sullana", -80.7, -4.9),
    cuadro("200201", "Ayabaca", "Ayabaca", -79.8, -4.7),
    cuadro("200401", "Chulucanas", "Morropón", -80.2, -5.15),
  ],
};
// #qb-cfg (build_site.write_ravines): severidad de cada nivel, lugares de Mi zona, capitales y la ciudad y el Bajo Piura.
const CFG = {
  levels: [{ level: 2, severity: "moderada" }, { level: 3, severity: "fuerte" }, { level: 4, severity: "extrema" }],
  places: { 200605: "marcavelica" },
  capitals: { 200605: ["Marcavelica", "0001", 3, -4.62, -80.72], 200201: ["Ayabaca", "0001", 2, -4.64, -79.72], 200601: ["Sullana", "0001", 2, -4.85, -80.65] },
  near: ["200105"],
};
// latest.json: el aviso del 15 dic (rige hasta el 16 dic a las 13:00) con su fuente al día.
const zona = (district, province, level) => ({ lat: -4.6, lon: -80.7, level, province, district, city_or_lower: false });
const LATEST = {
  ravine_warnings: { date: "2026-12-15", zones: [zona("Marcavelica", "Sullana", 4), zona("Marcavelica", "Sullana", 4), zona("Marcavelica", "Sullana", 3), zona("Ayabaca", "Ayabaca", 3), zona("Sullana", "Sullana", 3)], texts: [], source: "x", fetched_at_utc: "2026-12-15T19:22:00Z" },
  sources: [{ source: "senamhi_wfs_quebradas", ok: true, last_attempt_utc: "2026-12-15T20:22:00Z", last_success_utc: "2026-12-15T20:22:00Z" }],
  generated_at_utc: "2026-12-15T20:22:00Z",
};
const cp = (ubigeo, code, name, level, pop, homes = 1, at = [-80.75, -4.65]) => ({ ubigeo, code, name, level, pop, homes, at });
// Ayabaca: la capital (0001, nivel 3, 1 200 habitantes) y 24 más, las 3 primeras de nivel 4.
const AYABACA = [cp("200201", "0001", "Ayabaca", 3, 1200, 300, [-79.72, -4.64]),
  ...Array.from({ length: 24 }, (_, i) => cp("200201", String(i + 2).padStart(4, "0"), `Caserío ${i + 2}`, i < 3 ? 4 : 3, 100 - i, 20, [-79.75, -4.65]))];
const DOC = {
  date: "2026-12-15",
  fetched_at_utc: "2026-12-15T20:22:00Z",
  check: { ok: true, levels: [], problems: [] },
  zones: [
    { level: 4, ubigeo: "200605", km2: 0.3, at: [-80.75, -4.62] },
    { level: 4, ubigeo: "200605", km2: 0.4, at: [-80.74, -4.63] },
    { level: 3, ubigeo: "200605", km2: 5.2, at: [-80.75, -4.65], rings: [[[-80.77, -4.66], [-80.73, -4.66], [-80.73, -4.64], [-80.77, -4.64]]] },
    { level: 3, ubigeo: "200201", km2: 12, at: [-79.75, -4.65], rings: [[[-79.78, -4.68], [-79.72, -4.68], [-79.72, -4.62]]] },
    { level: 3, ubigeo: "200601", km2: 0.2, at: [-80.65, -4.85] },
  ],
  places: [cp("200605", "0036", "Pajaro Bobo", 3, 13, 5), cp("200605", "0027", "Angelitos", 3, 10, 2), cp("200605", "0050", "Pazul", 2, 14, 10), ...AYABACA],
  schools: [{ name: "14132", place: "Pazul", students: 12, ubigeo: "200605", level: 3, at: [-80.75, -4.65] }, { name: "San José", place: null, students: 1, ubigeo: "200605", level: 2, at: [-80.75, -4.65] }],
  health: [],
  roads: [{ type: "departamental", ubigeo: "200605", level: 3, m: 35200 }, { type: "vecinal", ubigeo: "200605", level: 3, m: 4100 }, { type: "vecinal", ubigeo: "200605", level: 2, m: 3000 }],
};

function pagina() {
  const c = cargar({ archivos: ["js/comun.js", "js/quebradas.js"], ahora: AHORA });
  c.with({ CFG, GEO, LATEST, DOC }, "Object.assign(QB, CFG)");
  return c;
}
// La página con los datos: ctx (qcContext) y d(nombre) (el distrito de GEO).
const con = (c, latest = LATEST, doc = DOC) => c.with({ L: latest, F: doc }, `var ctx = qcContext(L, GEO, F); var d = (n) => ctx.districts.find((x) => x.name === n);`);

test("la frase de arriba: dos oraciones, cuántos centros poblados y hasta cuándo, y cuántos en nivel 4 (D90)", () => {
  const c = pagina();
  con(c);
  const total = 13 + 10 + 14 + 1200 + Array.from({ length: 24 }, (_, i) => 100 - i).reduce((a, b) => a + b, 0);
  assert.equal(total, 3361);
  assert.equal(c.run("qcLeadText(ctx)"),
    "SENAMHI señala 28 centros poblados de Piura donde pueden activarse quebradas hasta el 16 dic a las 13:00. En zonas de nivel 4 hay 3.");
  // Sin nivel 4.
  con(c, LATEST, { ...DOC, places: DOC.places.filter((x) => x.level < 4) });
  assert.match(c.run("qcLeadText(ctx)"), /Ninguno está en una zona de nivel 4\.$/);
  // Sin centros poblados en el aviso.
  con(c, LATEST, { ...DOC, places: [] });
  assert.equal(c.run("qcLeadText(ctx)"), "SENAMHI marca 5 zonas de Piura donde pueden activarse quebradas hasta el 16 dic a las 13:00 y no señala centros poblados.");
});

test("sin archivo del día o sin pasar la comprobación: solo zonas, y se dice por qué", () => {
  const c = pagina();
  con(c, LATEST, { ...DOC, check: { ok: false, levels: [], problems: ["ccpp nivel 3: 2 filas y SENAMHI dice 3"] }, places: null });
  assert.equal(c.run("ctx.doc"), null);
  assert.equal(c.run("qcLeadText(ctx)"), "SENAMHI marca 5 zonas hasta el 16 dic a las 13:00, las de nivel 4 en Marcavelica.");
  assert.match(c.run("qcWarnText(ctx, F, true)"), /^Las capas de centros poblados de SENAMHI no coinciden con su aviso de zonas/);
  // Las zonas siguen saliendo del archivo (con su área), aunque no pase la comprobación.
  assert.equal(c.run("ctx.zones.length"), 5);
  assert.equal(c.run(`qcHeadText(d("Marcavelica"), ctx.byDistrict["200605"], null, QB.capitals["200605"], ctx)`), "SENAMHI marca 3 zonas en Marcavelica.");
  // Un archivo de otro día: las zonas de latest.json, sin área.
  con(c, LATEST, { ...DOC, date: "2026-12-14" });
  assert.match(c.run("qcWarnText(ctx, F, true)"), /todavía no están/);
  assert.equal(c.run(`ctx.byDistrict["200605"].n`), 3);
  assert.equal(c.run(`ctx.zones[0].km2`), null);
  // Sin archivo: mientras carga, nada; si falló, se dice.
  con(c, LATEST, null);
  assert.equal(c.run("qcWarnText(ctx, null, false)"), "");
  assert.match(c.run("qcWarnText(ctx, null, true)"), /No se pudieron cargar/);
});

test("sin aviso vigente: lo dice, nunca un nivel", () => {
  const c = pagina();
  con(c, { ...LATEST, ravine_warnings: { ...LATEST.ravine_warnings, date: "2026-12-14" } });
  // D76: «no había uno nuevo», con la hora de la consulta posterior al vencimiento (15:22) que lo dice.
  const nuevo = "El aviso de activación de quebradas de SENAMHI venció hoy a las 13:00 y en la consulta de las 15:22 no había uno nuevo.";
  assert.equal(c.run("qcLeadText(ctx)"), nuevo);
  assert.equal(c.run(`qcHeadText(d("Marcavelica"), null, null, null, ctx)`), nuevo);
  assert.equal(c.run("qcLevelsHtml(ctx) + qcProvincesHtml(ctx, null) + qcCityHtml(ctx)"), "");
  con(c, { ...LATEST, ravine_warnings: { ...LATEST.ravine_warnings, zones: [], date: null } });
  assert.equal(c.run("qcLeadText(ctx)"), "SENAMHI no tiene un aviso de activación de quebradas vigente para Piura.");
});

test("la vigencia: con la fuente caída, el aviso guardado con la advertencia; uno que vuelve vacío, sin confirmar", () => {
  const c = pagina();
  const caida = { ...LATEST, sources: [{ source: "senamhi_wfs_quebradas", ok: false, last_success_utc: "2026-12-15T19:22:00Z" }] };
  assert.match(c.with({ data: caida }, "qcWhenHtml(ravineState(data), data)"),
    /^<strong>No pudimos consultar el aviso de quebradas desde las 14:22: se muestra el último aviso que trajimos, que sigue vigente\.<\/strong> Aviso de corto plazo, del 15 dic, 13:00 al 16 dic, 13:00 · consultado a las 14:22\./);
  assert.doesNotMatch(c.with({ data: LATEST }, "qcWhenHtml(ravineState(data), data)"), /No pudimos/);
  const vacio = { ...LATEST, ravine_warnings_unconfirmed: true, ravine_warnings_confirmed_utc: "2026-12-15T19:22:00Z" };
  assert.match(c.with({ data: vacio }, "qcWhenHtml(ravineState(data), data)"), /La consulta de las 15:22 no trajo zonas; se muestran las de la consulta de las 14:22 hasta confirmarlo\.$/);
  assert.match(c.with({ data: { sources: [] } }, "qcWhenHtml(ravineState(data), data)"), /aviso oficial de SENAMHI/);
});

test("el titular del distrito: centros poblados, habitantes y si la capital figura; sin centros poblados o sin zonas, tal cual", () => {
  const c = pagina();
  con(c);
  const head = (n, u) => c.run(`qcHeadText(d("${n}"), ctx.byDistrict["${u}"] || null, ctx.doc ? ravinePlacesIn(ctx.doc, "${u}") : null, QB.capitals["${u}"] || null, ctx)`);
  assert.equal(head("Marcavelica", "200605"), "En Marcavelica el aviso señala 3 centros poblados, donde viven 37 personas, según SENAMHI. La capital, Marcavelica, no figura.");
  assert.equal(head("Ayabaca", "200201"), `En Ayabaca el aviso señala 25 centros poblados, donde viven unas 3${NB}300 personas, según SENAMHI. La capital, Ayabaca, figura, con nivel 3.`);
  assert.equal(head("Sullana", "200601"), "SENAMHI marca 1 zona en Sullana y no señala centros poblados.");
  assert.equal(head("Chulucanas", "200401"), "El aviso de SENAMHI no marca zonas en Chulucanas.");
  // Debajo: las zonas por nivel, su tamaño y la vigencia.
  assert.equal(c.run(`qcZonesText(ctx.byDistrict["200605"], ctx.rw)`), `SENAMHI marca 3 zonas en el distrito: 2 de nivel 4 y 1 de nivel 3. Las de nivel 4 miden menos de 1${NB}km² cada una. Rige hasta el 16 dic a las 13:00.`);
  assert.equal(c.run(`qcZonesText(ctx.byDistrict["200201"], ctx.rw)`), "SENAMHI marca 1 zona en el distrito, de nivel 3. Rige hasta el 16 dic a las 13:00.");
});

test("la tabla: de mayor a menor nivel y población; 20 y «Ver todos»; el elegido, resaltado aunque esté más abajo", () => {
  const c = pagina();
  con(c);
  const nombres = (html) => [...html.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map((m) => m[1]);
  const html = c.run(`qcPlacesHtml(ravinePlacesIn(ctx.doc, "200201"), null)`);
  assert.equal(nombres(html).length, 20);
  assert.deepEqual(nombres(html).slice(0, 4), ["Caserío 2", "Caserío 3", "Caserío 4", "Ayabaca"]);
  assert.equal((html.match(/<table class="qc-cpt">/g) || []).length, 2, "en dos tablas");
  assert.match(html, /<button type="button" class="btn qc-all" aria-expanded="false">Ver todos \(25\)<\/button>/);
  const elegido = c.run(`qcPlacesHtml(ravinePlacesIn(ctx.doc, "200201"), "0025")`);
  assert.equal(nombres(elegido).length, 25);
  assert.match(elegido, /<tr class="me"><th scope="row">Caserío 25<\/th>/);
  assert.match(c.run(`qcPlacesHtml(ravinePlacesIn(ctx.doc, "200605"), null)`), /<td><span class="qc-pill l3">Nivel 3<\/span><\/td><td class="num">13<\/td><td class="num">5<\/td>/);
});

test("«También dentro de las zonas»: escuelas y salud con su lista, km de vía por tipo; una capa caída, sin dato", () => {
  const c = pagina();
  con(c);
  const html = c.run(`qcAlsoHtml("200605", ctx.file)`);
  assert.match(html, /<button type="button" class="qc-also-btn" aria-expanded="false" aria-controls="qc-l-iiee"><b>2<\/b><span>escuelas<\/span><\/button>/);
  assert.match(html, /<div><b>0<\/b><span>establecimientos de salud<\/span><\/div>/);
  assert.match(html, new RegExp(`<b>35${NB}km</b><span>de vía departamental</span>`));
  assert.match(html, new RegExp(`<b>7,1${NB}km</b><span>de vías vecinales</span>`));
  assert.doesNotMatch(html, /vía nacional/);
  assert.match(html, /<ul class="qc-also-list" id="qc-l-iiee" hidden><li><b>N.° 14132<\/b> · Pazul · 12 alumnos <span class="qc-pill l3">/);
  assert.match(html, /<li><b>San José<\/b> · 1 alumno </);
  con(c, LATEST, { ...DOC, health: null, roads: null });
  const caida = c.run(`qcAlsoHtml("200605", ctx.file)`);
  assert.match(caida, /<b>–<\/b><span>establecimientos de salud: sin dato<\/span>/);
  assert.match(caida, /<b>–<\/b><span>vías: sin dato<\/span>/);
});

test("el mapa del distrito: zonas como área o figura, centros poblados, el elegido, la capital y la escala", () => {
  const c = pagina();
  con(c);
  const svg = c.run(`qcDistrictMap(d("Marcavelica"), ctx.byDistrict["200605"], ravinePlacesIn(ctx.doc, "200605"), QB.capitals["200605"], "0050")`);
  assert.equal((svg.match(/<path class="qc-za l3"/g) || []).length, 1, "la zona de 5,2 km², como área");
  assert.equal((svg.match(/class="qc-zp l4"/g) || []).length, 2, "las de menos de 1 km², con la figura de su nivel");
  assert.equal((svg.match(/<rect class="qc-cp"/g) || []).length, 2);
  assert.equal((svg.match(/<rect class="qc-cp on"/g) || []).length, 1);
  assert.match(svg, /<circle class="qc-cap"/);
  assert.match(svg, /<text class="qc-cpl on"[^>]*>Pazul<\/text>/);
  assert.match(svg, new RegExp(`<g class="qc-scale"[^>]*>.*<text[^>]*>\\d+(,\\d)?${NB}km</text></g>`));
  assert.match(svg, /^<svg viewBox="0 -4 \d+ \d+" role="img" aria-label="Mapa del distrito de Marcavelica/);
});

test("la región: mapa por nivel más alto, leyenda en centros poblados y personas, los más poblados y las provincias", () => {
  const c = pagina();
  con(c);
  const svg = c.run(`qcRegionMap(ctx, "200605")`);
  const paths = [...svg.matchAll(/<path class="([^"]+)" data-ubigeo="(\d+)"/g)].map((m) => [m[2], m[1]]);
  assert.equal(paths.length, 5);
  assert.deepEqual(paths.at(-1), ["200605", "qc-r q4 on"]);
  assert.deepEqual(paths.find((p) => p[0] === "200401"), ["200401", "qc-r q0"]);
  // D90: sin <title>; el texto, en aria-label. Una marca por zona, las de nivel 4 al final, y sin clics.
  assert.doesNotMatch(svg, /<title>/);
  assert.match(svg, /aria-label="Chulucanas: SENAMHI no marca zonas"/);
  const marks = [...svg.matchAll(/<(polygon|circle) class="qc-m l(\d)"/g)].map((m) => [m[1], Number(m[2])]);
  assert.equal(marks.length, c.run("ctx.zones.length"));
  assert.deepEqual(marks.map((m) => m[1]), [...marks.map((m) => m[1])].sort());
  assert.ok(marks.every(([tag, l]) => (l === 4) === (tag === "polygon")));
  assert.match(svg, /<g class="qc-marks" pointer-events="none" aria-hidden="true">/);
  // Los rótulos, después de las marcas (encima).
  assert.ok(svg.indexOf('<g class="qc-marks"') < svg.indexOf('<text class="qc-rl'));
  const levels = c.run("qcLevelsHtml(ctx)");
  assert.match(levels, /<svg class="qc-mk"[^>]*><polygon class="qc-m l4"[^>]*\/><\/svg><span class="qc-pill l4">Nivel 4, extrema<\/span> 2 zonas · 3 centros poblados · 297 personas/);
  assert.match(levels, /<small>Cada marca es una zona del aviso de SENAMHI\. El tono del distrito es el de su zona más alta; en blanco, los 2 distritos donde no marca zonas\.<\/small>/);
  const top = c.run("qcTopHtml(ctx)");
  assert.equal((top.match(/<li>/g) || []).length, 8);
  assert.match(top, /^<ul class="qc-rank"><li><div><button type="button" class="qc-pick" data-ubigeo="200201" data-code="0001">Ayabaca<\/button><small>distrito de Ayabaca<\/small>/);
  assert.match(top, /<summary>Ver los 28 centros poblados<\/summary>/);
  const provs = c.run(`qcProvincesHtml(ctx, "200605")`);
  const order = [...provs.matchAll(/<details class="qc-prov"( open)?><summary><b>([^<]+)<\/b><span class="qc-cnt">([^<]+)<\/span>/g)].map((m) => [m[2], !!m[1], m[3]]);
  assert.deepEqual(order, [["Sullana", true, "2 distritos · 4 zonas"], ["Ayabaca", false, "1 distrito · 1 zona"]]);
  assert.match(provs, /<tr class="me"><th scope="row"><button type="button" class="qc-pick" data-ubigeo="200605">Marcavelica<\/button><\/th><td><span class="qc-pill l4">Nivel 4, extrema<\/span><\/td><td><b>3 zonas<\/b> <small>2 de nivel 4 · 3 centros poblados<\/small>/);
});

test("la nota de la ciudad y el Bajo Piura: qué señala SENAMHI allí, con nombres si hay", () => {
  const c = pagina();
  con(c);
  assert.match(c.run("qcCityHtml(ctx)"), /^<b>En la ciudad de Piura y el Bajo Piura SENAMHI no señala ningún centro poblado\.<\/b> Este aviso es para huaicos\./);
  con(c, LATEST, { ...DOC, places: [...DOC.places, cp("200105", "0040", "Narihualá", 2, 50)] });
  assert.match(c.run("qcCityHtml(ctx)"), /^<b>En la ciudad de Piura y el Bajo Piura SENAMHI señala 1 centro poblado: Narihualá \(Catacaos\)\.<\/b>/);
});

test("el buscador: distritos y centros poblados del aviso, sin tildes, primero los distritos", () => {
  const c = pagina();
  con(c);
  const buscar = (q) => plano(c.run(`qcMatches(${JSON.stringify(q)}, qcItems(ctx)).map((i) => [i.kind, i.name, i.note])`));
  assert.deepEqual(buscar("ayab"), [["d", "Ayabaca", "distrito, provincia de Ayabaca"], ["c", "Ayabaca", "centro poblado de Ayabaca · nivel 3"]]);
  assert.deepEqual(buscar("PÁJARO"), [["c", "Pajaro Bobo", "centro poblado de Marcavelica · nivel 3"]]);
  assert.equal(buscar("caserio").length, 8);
  assert.deepEqual(buscar(" "), []);
});

test("el lugar de entrada: #ccpp, #distrito o el distrito que guardó Mi zona", () => {
  const c = pagina();
  const guardado = { getItem: () => JSON.stringify({ lugar: "marcavelica", zona: "bajo-chira", distrito: "200605" }) };
  assert.deepEqual(plano(c.with({ location: { hash: "#ccpp=2006050036" }, localStorage: guardado }, "qcStart()")), { ubigeo: "200605", code: "0036" });
  assert.deepEqual(plano(c.with({ location: { hash: "#distrito=200201" }, localStorage: guardado }, "qcStart()")), { ubigeo: "200201", code: null });
  assert.deepEqual(plano(c.with({ location: { hash: "" }, localStorage: guardado }, "qcStart()")), { ubigeo: "200605", code: null });
  assert.equal(c.with({ location: { hash: "" }, localStorage: { getItem: () => null } }, "qcStart()"), null);
});

test("Mi zona y el mensaje (comun.js): cuántos centros poblados señala SENAMHI en el distrito, con hasta tres nombres", () => {
  const c = pagina();
  assert.equal(c.with({ L: LATEST }, "ravinePlacesDoc(DOC, L) === DOC"), true);
  assert.equal(c.with({ L: LATEST }, `ravinePlacesDoc({ ...DOC, date: "2026-12-14" }, L)`), null);
  assert.equal(c.with({ L: LATEST }, `ravinePlacesDoc({ ...DOC, check: { ok: false } }, L)`), null);
  assert.equal(c.run(`ravinePlacesText(ravinePlacesIn(DOC, "200605"))`), "SENAMHI señala 3 centros poblados del distrito: Pajaro Bobo, Angelitos y Pazul.");
  assert.equal(c.run(`ravinePlacesText(ravinePlacesIn(DOC, "200201"))`), "SENAMHI señala 25 centros poblados del distrito: Caserío 2, Caserío 3, Caserío 4 y 22 más.");
  assert.equal(c.run(`ravinePlacesText([])`), "SENAMHI no señala centros poblados del distrito.");
});

test("D90: el recuadro al pasar el cursor, la línea de abajo del mapa y la recomendación del nivel en la ficha", () => {
  const c = pagina();
  con(c);
  c.run("qc.region = [ctx, null]");
  const tip = c.run(`qcTipHtml({ dataset: { ubigeo: "200605" } })`);
  assert.match(tip, /^<b>Marcavelica<\/b><span>provincia de Sullana<\/span><span class="w">3 zonas, la más alta de nivel 4<\/span><span>3 centros poblados señalados<\/span>$/);
  // Un distrito sin zonas: sin la línea de centros poblados.
  assert.equal(c.run(`qcTipHtml({ dataset: { ubigeo: "200401" } })`), '<b>Chulucanas</b><span>provincia de Morropón</span><span class="w">SENAMHI no marca zonas</span>');
  // Sin mapa dibujado, nada.
  c.run("qc.region = null");
  assert.equal(c.run(`qcTipHtml({ dataset: { ubigeo: "200605" } })`), "");
  assert.equal(c.run(`qcInfoHtml(ctx, d("Marcavelica"))`), 'Marcavelica: 3 zonas, la más alta de nivel 4; 3 centros poblados señalados. <a class="qc-up" href="#qc-find">Ver su ficha</a>');
  assert.equal(c.run("qcInfoHtml(ctx, null)"), "");
  c.run(`QB.levels = [{ level: 4, action: "reprograme actividades en áreas expuestas a las quebradas y proteja su vivienda" }]`);
  assert.equal(c.run("qcRecHtml(4)"), '<p class="qc-rec">SENAMHI recomienda en el nivel 4: reprograme actividades en áreas expuestas a las quebradas y proteja su vivienda.</p>');
  assert.equal(c.run("qcRecHtml(3)"), "");
  // Con el archivo de D75 de otro día, las marcas salen de las zonas de latest.json.
  con(c, LATEST, { ...DOC, date: "2026-12-14" });
  const svg = c.run(`qcRegionMap(ctx, null)`);
  assert.equal((svg.match(/class="qc-m l\d"/g) || []).length, LATEST.ravine_warnings.zones.length);
});

test("D104: en el celular, solo tonos a escala de región y las marcas del distrito elegido; la leyenda corta, en distritos", () => {
  const c = pagina();
  con(c);
  const marks = (svg) => (svg.match(/class="qc-m l\d"/g) || []).length;
  // Sin cuarto argumento (la computadora), todas las marcas; con null (celular sin distrito), ninguna; con un distrito, las suyas.
  assert.equal(marks(c.run(`qcRegionMap(ctx, null)`)), c.run("ctx.zones.length"));
  assert.equal(marks(c.run(`qcRegionMap(ctx, null, 1, null)`)), 0);
  assert.equal(marks(c.run(`qcRegionMap(ctx, "200605", 1, "200605")`)), c.run(`ctx.zones.filter((z) => z.ubigeo === "200605").length`));
  // Los tonos no cambian: el mismo dibujo de distritos en los tres casos.
  const tones = (svg) => [...svg.matchAll(/<path class="(qc-r[^"]*)" data-ubigeo/g)].map((m) => m[1]).join();
  assert.equal(tones(c.run(`qcRegionMap(ctx, null, 1, null)`)), tones(c.run(`qcRegionMap(ctx, null)`)));
  const levels = c.run("qcLevelsHtml(ctx)");
  // Una línea por nivel con su tono y una cifra (los distritos cuyo nivel más alto es ese), antes del desplegable.
  const short = [...levels.matchAll(/<li class="qc-lv-n"><i class="qc-sw q(\d)" aria-hidden="true"><\/i><span class="qc-pill l\d">[^<]+<\/span> (\d+) (distritos?)<\/li>/g)].map((m) => [Number(m[1]), Number(m[2]), m[3]]);
  const byMax = (l) => c.run(`ctx.districts.filter((d) => (ctx.byDistrict[d.ubigeo] || {}).max === ${l}).length`);
  assert.deepEqual(short, [4, 3, 2].filter((l) => byMax(l)).map((l) => [l, byMax(l), byMax(l) === 1 ? "distrito" : "distritos"]));
  // Zonas, centros poblados y personas, en el desplegable, con los mismos textos de antes; y, para la computadora, como antes.
  const more = levels.match(/<details><summary>Zonas, centros poblados y personas<\/summary><ul class="qc-levels">([\s\S]*?)<\/ul><\/details>/);
  assert.ok(more);
  assert.match(more[1], /Nivel 4, extrema<\/span> 2 zonas · 3 centros poblados · 297 personas/);
  assert.match(more[1], /<small>Cada marca es una zona del aviso de SENAMHI\./);
  assert.match(levels, /<li class="qc-lv-w"><svg class="qc-mk"/);
});

test("D104: el orden del celular (mapa, ¿Dónde vive?, ciudad, más poblados) es solo de la hoja de estilo; la computadora no cambia", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../site/css/style.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../site/quebradas.html", import.meta.url), "utf8");
  // En el HTML, el orden de siempre (la computadora): ¿Dónde vive?, la ciudad y la región (mapa y más poblados).
  assert.ok(html.indexOf('id="qc-find"') < html.indexOf('id="qc-city"') && html.indexOf('id="qc-city"') < html.indexOf('class="qc-mapsec"')
    && html.indexOf('class="qc-mapsec"') < html.indexOf('class="qc-topsec"'));
  const narrow = css.slice(css.indexOf("@media (max-width: 820px)"));
  for (const rule of [".qc-region { display: contents; }", ".qc-mapsec { order: 0;", "#qc-find { order: 1; }", "#qc-city { order: 2; }", ".qc-topsec { order: 3;"]) {
    assert.ok(narrow.includes(rule), rule);
  }
});
