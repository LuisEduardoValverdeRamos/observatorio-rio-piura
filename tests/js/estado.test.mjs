// «Fuentes y actualización» (site/js/estado.js): huecos del registro de corridas, errores en palabras y
// estado de cada estación con la regla de isLive.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";

const ARCHIVOS = ["js/comun.js", "js/estado.js"];
// Espacio duro entre la cifra y su unidad, como en el sitio.
const N = "\u00a0";

function corridas(horas, ok = true) {
  return horas.map((t) => ({ t, ok: { senamhi_api_hydrogram: ok } }));
}

test("un corte de 18 horas aparece como hueco con sus horas de Perú", () => {
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-12-09T23:00:00Z" });
  const runs = corridas(["2026-12-09T02:20:00Z", "2026-12-09T03:20:00Z", "2026-12-09T21:57:00Z", "2026-12-09T22:57:00Z"]);
  const gaps = c.with({ runs }, "runGaps(runs, Date.now())");
  assert.equal(gaps.length, 1);
  assert.equal(c.with({ g: gaps[0] }, "gapText(g, Date.now())"), `Sin actualizar del 8 dic 22:20 al 9 dic 16:57 (18${N}h): no hubo consultas.`);
});

test("las corridas en que SENAMHI no respondió no cuentan como actualización", () => {
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-12-09T12:30:00Z" });
  const runs = [
    ...corridas(["2026-12-09T05:20:00Z"]),
    ...corridas(["2026-12-09T06:20:00Z", "2026-12-09T07:20:00Z", "2026-12-09T08:20:00Z"], false),
    ...corridas(["2026-12-09T09:20:00Z", "2026-12-09T10:20:00Z", "2026-12-09T11:20:00Z", "2026-12-09T12:20:00Z"]),
  ];
  const [gap] = c.with({ runs }, "runGaps(runs, Date.now())");
  assert.equal(gap.failedRuns, 3);
  assert.match(c.with({ g: gap }, "gapText(g, Date.now())"), /\(4\u00a0h\): SENAMHI no respondió en 3 consultas del medio\.$/);
});

test("un corte que sigue se cuenta hasta ahora y los de hace más de 7 días no salen", () => {
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-12-10T12:00:00Z" });
  const runs = corridas(["2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z", "2026-12-10T05:00:00Z"]);
  const gaps = c.with({ runs }, "runGaps(runs, Date.now())");
  assert.equal(gaps.map((g) => g.to === null).join(), "true,false");
  assert.match(c.with({ g: gaps[0] }, "gapText(g, Date.now())"), /^Sin actualizar desde el 10 dic 00:00 hasta ahora \(7\u00a0h\)/);
  // Corridas sin detalle de fuentes (sembradas desde git) cuentan como actualización.
  assert.equal(c.with({ runs: [{ t: "2026-12-10T10:00:00Z" }, { t: "2026-12-10T11:00:00Z", ok: {} }] }, "runGaps(runs, Date.now()).length"), 0);
});

test("los errores de Python y de red se dicen en palabras", () => {
  const c = cargar({ archivos: ARCHIVOS });
  const data = fixture();
  const e = (msg) => c.with({ msg, data }, "plainError(msg, data)");
  assert.equal(e("https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows: HTTPSConnectionPool(host='idesep.senamhi.gob.pe', port=443): Max retries exceeded with url: /x (Caused by ConnectTimeoutError(<HTTPSConnection(host='idesep.senamhi.gob.pe', port=443) at 0x7d>, 'Connection to idesep.senamhi.gob.pe timed out. (connect timeout=10.0)'))"), `No respondió en 10${N}s`);
  assert.equal(e("https://servicios.senamhi.gob.pe/api/meteorology/observations: HTTP 404"), "Respondió con error 404");
  assert.equal(e("https://servicios.senamhi.gob.pe/api/hydrology/stations: HTTPSConnectionPool(host='servicios.senamhi.gob.pe', port=443): Read timed out. (read timeout=10.0)"), `Empezó a responder, pero no terminó en 10${N}s`);
  assert.equal(e("catacaos: servicios.senamhi.gob.pe no responde en esta corrida; no se reintenta; chulucanas: servicios.senamhi.gob.pe no responde en esta corrida; no se reintenta"), "No se consultó: el servidor ya había fallado en esta actualización");
  assert.match(e("x: Failed to resolve 'servicios.senamhi.gob.pe' ([Errno 11001] getaddrinfo failed)"), /no encontró el servidor/);
  const all = data.stations.map((s) => s.code).join(", ");
  assert.equal(e(all), `No respondió ninguna de las ${data.stations.length} estaciones`);
  assert.match(e(data.stations[0].code), new RegExp(`^No respondieron 1 de ${data.stations.length} estaciones: ${data.stations[0].name}$`));
  // Fechas ISO y nombres internos, en texto legible.
  assert.equal(c.run('plainDetail("último informe publicado: 2026-12-10")'), "último informe publicado: 10 dic");
  assert.equal(c.run('plainDetail("4 avisos vigentes en la DZ01")'), "4 avisos vigentes para Piura y Tumbes (Dirección Zonal 01 de SENAMHI)");
  assert.equal(c.run('plainDetail("14/14 estaciones; 13 lecturas nuevas, 0 revisadas")'), "14 de 14 estaciones; 13 lecturas nuevas, 0 revisadas");
});

test("con 18 horas sin actualizar, ninguna estación sale al día aunque el pipeline la marcó «ok»", () => {
  const data = fixture();
  const c = cargar({ archivos: ARCHIVOS, ahora: Date.parse(data.generated_at_utc) + 18 * 3600e3 });
  const html = c.with({ data }, "stationRows(data)");
  assert.ok(data.stations.some((s) => s.quality === "ok"));
  assert.doesNotMatch(html, /Al día/);
  assert.match(html, /Sin dato reciente/);
  assert.match(html, /hace 18 h/);
});

test("la lluvia del día sale con su última consulta aunque no se haya consultado en esta corrida", () => {
  const data = fixture();
  const c = cargar({ archivos: ARCHIVOS, ahora: data.generated_at_utc });
  const morning = new Date(Date.parse(data.generated_at_utc) - 10 * 3600e3).toISOString();
  data.sources = [...data.sources.filter((s) => s.source !== "senamhi_api_lluvia_diaria"),
    { source: "senamhi_api_lluvia_diaria", ok: true, last_attempt_utc: morning, last_success_utc: morning, detail: "40 estaciones el 2026-11-27" }];
  const html = c.with({ data }, "sourceRows(data)");
  assert.match(html, /SENAMHI: lluvia del día<\/th>[\s\S]*Se consulta una vez al día[\s\S]*hace 10 h[\s\S]*40 estaciones el 27 nov/);
  // Un latest.json viejo sin esa fuente la muestra con la fecha de su último informe.
  data.sources = data.sources.filter((s) => s.source !== "senamhi_api_lluvia_diaria");
  data.rain_day = { date: "2026-11-27", stations: [] };
  assert.match(c.with({ data }, "sourceRows(data)"), /lluvia del día[\s\S]*Último informe: 27 nov/);
});

// D91: el total arriba, las noches sin datos (de 00:00 a 05:00, hora de Perú) y la lista de tramos plegada.
test("D91: cuenta las noches que un hueco cubre enteras, de 00:00 a 05:00 hora de Perú", () => {
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-12-12T14:00:00Z" });
  const noches = (runs) => c.with({ runs }, "nightsWithoutData(runGaps(runs, Date.now()), Date.now())");
  // 21:20 a 06:50 de Perú (02:20 a 11:50 UTC): cubre la noche. 01:20 a 06:50: no la cubre entera.
  assert.equal(noches(corridas(["2026-12-11T02:20:00Z", "2026-12-11T11:50:00Z", "2026-12-12T06:20:00Z", "2026-12-12T11:50:00Z", "2026-12-12T13:50:00Z"])), 1);
  // Un hueco de dos días cuenta sus dos noches; uno que sigue llega hasta ahora (12 dic 09:00 de Perú: la noche del 12 cuenta).
  assert.equal(noches(corridas(["2026-12-09T22:00:00Z", "2026-12-11T13:00:00Z"])), 3);
  // Corridas cada hora: ninguna noche.
  const cada = Array.from({ length: 24 * 8 }, (_, i) => new Date(Date.parse("2026-12-04T14:20:00Z") + i * 3600e3).toISOString());
  assert.equal(noches(corridas(cada)), 0);
});

test("D91: la oración de las noches sale solo si hay noches sin datos; los tramos van en un <details>", () => {
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-12-12T14:00:00Z" });
  const el = { innerHTML: "" };
  c.global.document = { getElementById: () => el };
  const pintar = (runs) => { c.with({ runs }, "renderRuns(runs, {})"); return el.innerHTML; };
  // Todas las noches sin datos: corridas de 07:20 a 20:20 de Perú, del 4 al 12 dic.
  const dia = [];
  for (let d = 4; d <= 12; d++) for (let h = 12; h <= 25; h++) dia.push(new Date(Date.UTC(2026, 11, d, h, 20)).toISOString());
  const html = pintar(corridas(dia.filter((t) => Date.parse(t) <= Date.parse("2026-12-12T14:00:00Z"))));
  assert.match(html, /^<p>En los últimos 7 días, el sitio estuvo sin actualizar 3\u00a0d\u00edas y 5\u00a0h en total, en 7 tramos de más de 2 horas\. De noche el sitio casi no se actualiza: en los últimos 7 días, 7 noches sin datos\.<\/p>/);
  assert.match(html, /<details class="fold gap-fold"><summary><span>Ver los 7 tramos<\/span><\/summary><ul class="gap-list">(<li>Sin actualizar [^<]+<\/li>){7}<\/ul><\/details>$/);
  // Un hueco de tarde: sin oración de noches, y «Ver el tramo».
  const cada = Array.from({ length: 24 * 8 }, (_, i) => Date.parse("2026-12-04T14:20:00Z") + i * 3600e3)
    .filter((t) => t < Date.parse("2026-12-11T19:00:00Z") || t > Date.parse("2026-12-11T23:00:00Z")).map((t) => new Date(t).toISOString());
  const tarde = pintar(corridas(cada));
  assert.doesNotMatch(tarde, /noche/);
  assert.match(tarde, /en un tramo de más de 2 horas\.<\/p><details class="fold gap-fold"><summary><span>Ver el tramo<\/span>/);
  // Una sola noche: se dice, sin hablar de patrón.
  const una = cada.filter((t) => Date.parse(t) < Date.parse("2026-12-10T03:00:00Z") || Date.parse(t) > Date.parse("2026-12-10T11:00:00Z"));
  assert.match(pintar(corridas(una)), /\. Una noche quedó sin datos, de 00:00 a 05:00\.<\/p>/);
  assert.doesNotMatch(pintar(corridas(una)), /casi no se actualiza/);
});
