// Gráficos por río (site/js/app.js): umbral más alto que pasó una estación en las 72 horas («Pasó el rojo del
// 8 dic 16:00 al 10 dic 03:00»), resumen por río, grupos de la página y fila de Poechos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const HORA = 3600e3;
const NB = " ";

// comun.js y app.js con lo mínimo del navegador que app.js toca al cargarse.
function cargarApp(ahora) {
  const c = cargar({ ahora });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    innerWidth: 360,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(readFileSync(new URL("../../site/js/app.js", import.meta.url), "utf8"));
  return c;
}

// Puente Simón Rodríguez, del 7 dic 13:00 al 10 dic 12:00 (latest.json del 10-dic-2026, 12:20).
const SIMON = [1174.27, 1065.73, 956.59, 840.71, 736.29, 642.47, 564.12, 498.74, 453.79, 398.93, 369.45,
  341.74, 315.71, 305.05, 291.28, 291.28, 287.92, 287.92, 305.05, 326.67, 357.37, 425.65, 593.3, 856.54, 1037.56,
  1174.27, 1269.47, 1347.68, 1405.86, 1478.29, 1515.6, 1579.45, 1605.59, 1618.78, 1618.78, 1632.06, 1592.48,
  1566.52, 1553.66, 1490.64, 1441.71, 1394.06, 1405.86, 1429.68, 1540.89, 1713.58, 1962.3, 2121.5, 2325.94,
  2361.49, 2379.42, 2379.42, 2379.42, 2343.66, 2273.42, 2137.97, 2040.66, 1916.44, 1827.28, 1672.43, 1540.89,
  1417.73, 1302.53, 1205.35, 1153.91, 1114.03, 1046.88, 1000.92, 974.13, 991.93, 1028.3, 1133.83];
const INICIO = Date.parse("2026-12-07T13:00:00-05:00");
const AHORA = "2026-12-10T17:35:00Z";
const TH = { yellow: 600, orange: 1000, red: 1300 };

// Serie [[t, v]] cada hora desde t0.
const serie = (vals, t0 = INICIO, paso = HORA) => vals.map((v, i) => [t0 + i * paso, v]);
// La misma serie como la trae latest.json: hora de Lima sin zona.
const enLima = (pts) => pts.map(([t, v]) => [new Date(t - 5 * HORA).toISOString().slice(0, 16), v]);

test("Simón Rodríguez: pasó el rojo del 8 dic 16:00 al 10 dic 03:00, con máximo de 2 379 m³/s", () => {
  const c = cargarApp(AHORA);
  const r = c.with({ pts: serie(SIMON), th: TH }, "crossings(pts, th)");
  assert.equal(r.level, "rojo");
  assert.equal(r.runs.length, 1);
  assert.equal(r.runs[0].from, Date.parse("2026-12-08T16:00:00-05:00"));
  assert.equal(r.runs[0].to, Date.parse("2026-12-10T03:00:00-05:00"));
  assert.equal(r.max, 2379.42);
  assert.equal(r.maxAt, Date.parse("2026-12-09T15:00:00-05:00"));
  assert.equal(r.ongoing, false);
  assert.equal(c.with({ r }, 'crossingText(r, "m3/s")'), `Pasó el rojo del 8 dic 16:00 al 10 dic 03:00 (máx. 2${NB}379${NB}m³/s)`);
});

test("un dato igual al umbral lo pasa (regla del pipeline, D08)", () => {
  const c = cargarApp(AHORA);
  const r = c.with({ pts: serie([500, 600, 500]), th: TH }, "crossings(pts, th)");
  assert.equal(r.level, "amarillo");
  assert.equal(c.with({ r }, 'crossingText(r, "m3/s")'), `Pasó el amarillo el 7 dic 14:00 (máx. 600${NB}m³/s)`);
});

test("sin pasar ningún umbral, o sin umbrales, no hay nada que decir", () => {
  const c = cargarApp(AHORA);
  assert.equal(c.with({ pts: serie([100, null, 599]), th: TH }, "crossings(pts, th)"), null);
  assert.equal(c.with({ pts: serie([900, 950]), th: { yellow: null, orange: null, red: null } }, "crossings(pts, th)"), null);
});

test("dos tramos sobre el umbral se cuentan como dos veces, con el primer y el último dato sobre él", () => {
  const c = cargarApp(AHORA);
  const r = c.with({ pts: serie([500, 700, 650, 500, 400, 610, 620, 500]), th: TH }, "crossings(pts, th)");
  assert.equal(r.runs.length, 2);
  assert.equal(c.with({ r }, 'crossingText(r, "m3/s")'), `Pasó el amarillo dos veces entre el 7 dic 14:00 y el 7 dic 19:00 (máx. 700${NB}m³/s)`);
});

test("un hueco de más de 3 horas corta el tramo; uno de 3 horas, no (como la línea del gráfico)", () => {
  const c = cargarApp(AHORA);
  const pts = [[INICIO, 700], [INICIO + 3 * HORA, 710], [INICIO + 7 * HORA, 720]];
  const r = c.with({ pts, th: TH }, "crossings(pts, th)");
  assert.deepEqual(JSON.parse(JSON.stringify(r.runs.map((x) => [x.from, x.to]))), [[INICIO, INICIO + 3 * HORA], [INICIO + 7 * HORA, INICIO + 7 * HORA]]);
});

test("sobre el umbral hasta el último dato: «Sobre…» con dato al día, «Estaba sobre… hasta su último dato» sin él", () => {
  const c = cargarApp(AHORA);
  const r = c.with({ pts: serie([500, 1100, 1200]), th: TH }, "crossings(pts, th)");
  assert.equal(r.ongoing, true);
  assert.equal(c.with({ r }, 'crossingText(r, "m3/s", true)'), `Sobre el naranja desde el 7 dic 14:00 (máx. 1${NB}200${NB}m³/s)`);
  assert.equal(c.with({ r }, 'crossingText(r, "m3/s", false)'), `Estaba sobre el naranja desde el 7 dic 14:00 hasta su último dato, el 7 dic 15:00 (máx. 1${NB}200${NB}m³/s)`);
});

test("sobre el umbral desde el primer dato del gráfico: no se inventa desde cuándo", () => {
  const c = cargarApp(AHORA);
  const r = c.with({ pts: serie([1400, 1350, 900]), th: TH }, "crossings(pts, th)");
  assert.equal(c.with({ r }, 'crossingText(r, "m3/s")'), `Estuvo sobre el rojo desde antes del comienzo del gráfico hasta el 7 dic 14:00 (máx. 1${NB}400${NB}m³/s)`);
});

// Estación con dato al día (las 12:00 del 10 dic) y la serie de Simón Rodríguez.
function simon(extra = {}) {
  return {
    code: "47E0B1DE", name: "Puente Simón Rodríguez", place: "Amotape", river: "Chira", river_id: "chira", basin: "Chira",
    key: true, order: 6, unit: "m3/s", thresholds: TH, value: 1133.83, quality: "ok", status: "naranja",
    status_official: "naranja", time_local: "2026-12-10T12:00:00-05:00", trend: { label: "estable" },
    next_threshold: "red", pct_next: 87, series_72h: enLima(serie(SIMON)), downstream: [], ...extra,
  };
}
const datos = (stations, extra = {}) => ({
  generated_at_utc: "2026-12-10T17:20:00Z", stale_after_minutes: 180, stations, hydro_warnings: [], summary: [], ...extra,
});

test("la fila dice el rojo que pasó si hoy está en naranja; no repite el nivel en el que está", () => {
  const c = cargarApp(AHORA);
  const s = simon();
  assert.equal(c.with({ s, data: datos([s]) }, "pastCrossing(s, data).level"), "rojo");
  const roja = simon({ value: 1400, status: "rojo" });
  assert.equal(c.with({ s: roja, data: datos([roja]) }, "pastCrossing(s, data)"), null);
});

test("el resumen del Chira dice dónde está y el rojo que pasó, en una oración", () => {
  const c = cargarApp(AHORA);
  const s = simon();
  const text = c.with({ list: [s], data: datos([s]) }, "groupSummary(list, data).text");
  assert.equal(text, `en Puente Simón Rodríguez (Amotape), estable; pasó el rojo del 8 dic 16:00 al 10 dic 03:00 (máx. 2${NB}379${NB}m³/s).`);
});

test("resumen con una sola estación normal: tendencia y porcentaje juntos, y el nombre una sola vez", () => {
  const c = cargarApp(AHORA);
  const tigre = {
    code: "4724A3F6", name: "El Tigre", place: "Tumbes", river: "Tumbes", river_id: "tumbes", basin: "Tumbes", key: false,
    order: 1, unit: "m3/s", thresholds: TH, value: 594, quality: "ok", status: "normal", status_official: "amarillo",
    time_local: "2026-12-10T12:00:00-05:00", trend: { label: "subiendo" }, next_threshold: "yellow", pct_next: 99,
    series_72h: enLima(serie([500, 520, 594])), downstream: [],
  };
  const cabo = { ...tigre, code: "47E01126", name: "Cabo Inga", value: 476, quality: "stale", status_official: "normal", time_local: "2026-12-09T14:00:00-05:00", trend: { label: null }, series_72h: [] };
  const aviso = { number: "1903", level: "amarillo", station: "EL TIGRE", title: "AVISO HIDROLÓGICO DEL RÍO TUMBES", issued_utc: "2026-12-10T10:00:00Z" };
  const text = c.with({ list: [tigre, cabo], data: datos([tigre, cabo], { hydro_warnings: [aviso] }) }, "groupSummary(list, data).text");
  assert.ok(text.startsWith(`en El Tigre, subiendo (99${NB}% del umbral amarillo).`), text);
  assert.ok(text.includes("hay aviso amarillo vigente para esa estación"), text);
  assert.equal(text.split("El Tigre").length - 1, 2, text);
  assert.ok(!text.includes("Sube en"), text);
});

test("el Chira pliega aparte las estaciones fuera de su cauce principal", () => {
  const c = cargarApp(AHORA);
  const est = (code, key, order) => ({ code, name: code, river_id: "chira", river: "Chira", key, order });
  const data = { stations: [est("MAC", false, 1), est("CIR", true, 2), est("ALA", false, 3), est("ARD", true, 4), est("LAG", false, 5), est("SIM", true, 6)], summary: [] };
  const groups = JSON.parse(c.with({ data }, "JSON.stringify(pageGroups(data).map((g) => [g.id, g.list.map((s) => s.code).join(',')]))"));
  assert.deepEqual(groups, [["chira", "CIR,ARD,SIM"], ["afluentes-chira", "MAC,ALA,LAG"]]);
});

test("Poechos: la tira entre La Ardilla y Simón Rodríguez y, al final del Chira, las tres líneas", () => {
  const c = cargarApp(AHORA);
  const data = {
    reservoirs: [{ name: "POECHOS", pct: 19.14, date: "2026-12-10" }, { name: "SAN LORENZO", pct: 60.2, date: "2026-12-09" }],
    pechp: { date: "2026-12-10", url: "https://www.gob.pe/pechp.pdf", rows: [{ label: "Poechos: descarga total al Chira", unit: "m3/s", at_07h: 2000, max_24h: 2000 }] },
  };
  const strip = c.with({ data }, "poechosStrip(data)");
  assert.ok(strip.startsWith('<div class="strip strip-text">'), strip);
  assert.ok(strip.includes(`Descargaba 2${NB}000${NB}m³/s al río Chira el 10 dic a las 07:00, según el PECHP.`), strip);
  assert.ok(strip.includes(`Llenado: 19,1${NB}% (SENAMHI, 10 dic)`) && strip.includes('href="#poechos"'), strip);
  const sin = c.with({ data: { reservoirs: [], pechp: { rows: [] } } }, "poechosStrip(data)");
  assert.ok(sin.includes("Sin dato de su descarga"), sin);
  const lines = c.with({ data }, "poechosLines(data)");
  assert.equal((lines.match(/<p>/g) || []).length, 3);
  assert.ok(lines.includes(`Llenado de los reservorios: Poechos, 19,1${NB}% (10 dic); San Lorenzo, 60,2${NB}% (9 dic), según SENAMHI.`), lines);
  assert.ok(lines.includes(`Descarga de Poechos al río Chira: 2${NB}000${NB}m³/s el 10 dic a las 07:00`) && lines.includes('href="rio-chira.html#poechos"'), lines);
  assert.ok(lines.includes('id="poechos"'), lines);
});

test("el eje de cada tira: de 0 al umbral amarillo o al máximo, más un 10 %; en la temporada, al menos el rojo", () => {
  const c = cargarApp(AHORA);
  const top = (th, vals, mode) => c.with({ S: { thresholds: th }, P: vals.map((v, i) => [i, v]), M: mode }, "stripTop(S, P, M)");
  const th = { yellow: 900, orange: 1300, red: 1900 };
  // Eguiguren con 118: la franja amarilla se ve y la línea queda abajo.
  assert.equal(Math.round(top(th, [100, 118], "72")), 990);
  // Sobre el amarillo, el máximo manda.
  assert.equal(Math.round(top(th, [800, 1000], "72")), 1100);
  assert.equal(Math.round(top(th, [100, 400], "season")), 2090);
  assert.equal(Math.round(top({ yellow: null, orange: null, red: null }, [10, 20], "72")), 22);
});

test("los porcentajes del umbral se redondean, sin llegar a 100 % antes de pasarlo", () => {
  const c = cargarApp(AHORA);
  const pct = (p) => c.with({ P: p }, "pctOf(P)");
  assert.equal(pct(95 / 600 * 100), 16);
  assert.equal(pct(73.4), 73);
  assert.equal(pct(899 / 900 * 100), 99);
});

test("el total del veredicto y la línea de estaciones sin dato reciente salen de la misma lista", () => {
  const c = cargarApp(AHORA);
  const viejo = new Date(Date.parse(AHORA) - 5 * 3600e3).toISOString();
  const est = (code, rid, key, extra = {}) => ({ code, name: code, river_id: rid, river: rid, key, order: 1, value: 10, quality: "ok", status: "normal",
    thresholds: { yellow: 100, orange: 200, red: 300 }, time_local: AHORA, trend: {}, downstream: [], ...extra });
  const data = { generated_at_utc: AHORA, stale_after_minutes: 180, summary: [{ river_id: "tumbes", context_only: true }], stations: [
    est("NAC", "piura", true), est("SAL", "piura", false, { time_local: viejo }),
    est("ARD", "chira", true, { time_local: viejo }), est("MAC", "chira", false, { thresholds: { yellow: null, orange: null, red: null }, time_local: viejo }),
    est("CAB", "tumbes", false, { time_local: viejo }),
  ] };
  // La de Tumbes (solo de referencia) no cuenta; Macará, sin umbral, sí.
  const names = JSON.parse(c.with({ data }, "JSON.stringify(staleStations(data).map((s) => s.code))"));
  assert.deepEqual(names, ["SAL", "ARD", "MAC"]);
});

test("el río del enlace: #piura y #chira, los de antes y el de la estación", () => {
  const c = cargarApp(AHORA);
  const data = { stations: [{ code: "47E0B1DE", river_id: "chira" }, { code: "4724A3F6", river_id: "tumbes" }] };
  // El contexto de prueba no trae URLSearchParams (el navegador sí).
  const river = (hash, search = "") => c.with({ location: { hash, search }, data, URLSearchParams }, "riverOfHash(data)");
  assert.equal(river("#chira"), "chira");
  assert.equal(river("#poechos"), "chira");
  assert.equal(river("#g-afluentes"), "piura");
  assert.equal(river("#e-47E0B1DE"), "chira");
  assert.equal(river("", "?estacion=47E0B1DE"), "chira");
  assert.equal(river("#e-4724A3F6"), "piura");
  assert.equal(river(""), "piura");
});

test("el veredicto de Gráficos por río tiene como mucho dos oraciones", () => {
  const c = cargarApp(AHORA);
  // D80: si los ríos están tranquilos sale de los datos (riversQuiet), no de palabras del titular.
  const v = (h, quiet = true) => JSON.parse(c.with({ H: h, Q: quiet }, "JSON.stringify(riversVerdictText(H, Q))"));
  const bajo = "Hacia el Bajo Piura: el caudal sube en Tambogrande. Esa agua llegaría a la ciudad entre las 13:00 y las 00:00 (estimación del observatorio: en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro).";
  // Sin umbral pasado: lo dicen las pestañas; quedan las dos del Bajo Piura.
  assert.deepEqual(v({ bajo, river: "Ríos Piura y Chira: ninguna estación llega al amarillo de SENAMHI." }), bajo.split(/(?<=\.) (?=Esa)/));
  // Con un umbral: la primera del Bajo Piura y la del río.
  assert.deepEqual(v({ bajo, river: "Río Chira: rojo en Amotape." }, false), ["Hacia el Bajo Piura: el caudal sube en Tambogrande.", "Río Chira: rojo en Amotape."]);
  // Con el dato viejo de D80 («normales en su último dato»), las dos del Bajo Piura, con la hora de llegada.
  assert.deepEqual(v({ bajo, river: "Ríos Piura y Chira: normales en su último dato. Salitral no tiene dato después de las 06:00." }), bajo.split(/(?<=\.) (?=Esa)/));
  assert.deepEqual(v({ bajo: "", river: "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI." }), ["Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI."]);
});
