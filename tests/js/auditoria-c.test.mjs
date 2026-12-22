// D76 (auditoría del 20-dic, sección C): la guía no se abre sola; el aviso de estaciones sin dato va debajo del veredicto
// y solo con las estaciones que importan en cada página; un solo criterio para contar estaciones sin dato (staleStations).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada, navegador } from "./dom-juguete.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;

test("C: la guía solo la abre el botón «?»: no hay apertura sola ni memoria de primera visita", () => {
  const ui = leer("js/ui.js");
  // D81: el botón «?» o «Guía de uso» del menú «Más» (entonces el foco vuelve a «Más»).
  assert.deepEqual([...ui.matchAll(/\bopen\(([^)]*)\)/g)].map((m) => m[1]), ["focusTo"], "la única llamada es la del botón");
  assert.doesNotMatch(ui, /observatorio-piura:guia|open\(null\)|getElementById\("app"\)/);
});

// La copia de pruebas (28-nov) 10 minutos después, con las estaciones de `viejas` sin dato desde hace 8 horas.
function datos(viejas = []) {
  const d = fixture();
  const ahora = Date.parse(d.generated_at_utc) + 10 * 60e3;
  for (const s of d.stations) if (viejas.includes(s.code)) s.time_local = new Date(ahora - 8 * 3600e3).toISOString();
  return { d, ahora };
}
// renderStaleStations con el recuadro de la página (data-stations, si lo trae).
function aviso(ahora, data, stations) {
  const c = cargar({ ahora });
  const box = { hidden: true, innerHTML: "", dataset: stations ? { stations } : {} };
  c.global.document = { getElementById: (id) => (id === "stale-st" ? box : null), querySelectorAll: () => [] };
  c.with({ data }, "renderStaleStations(data)");
  return box;
}

test("C: el aviso de estaciones sin dato lleva solo las que importan en la página", () => {
  // Sin dato: Tambogrande (aguas arriba) y Simón Rodríguez (Chira).
  const { d, ahora } = datos(["47E0522C", "47E0B1DE"]);
  // Portada: las principales.
  const portada = aviso(ahora, d, null);
  assert.match(portada.innerHTML, /Tambogrande.*Simón Rodríguez/);
  // Bajo Piura: Ñácara, Tambogrande y la ciudad; el Chira no. D80: con la hora del último dato, no «hace 8 h».
  const bajo = aviso(ahora, d, "47E0415A 47E0522C 210503");
  assert.match(bajo.innerHTML, /Sin dato nuevo de Tambogrande \(último: \d{2}:\d{2}\)\./);
  assert.doesNotMatch(bajo.innerHTML, /Simón Rodríguez/);
  // Un lugar sin estación («-»): nada.
  assert.equal(aviso(ahora, d, "-").hidden, true);
  // Sin estaciones viejas, no sale.
  const { d: bien } = datos();
  assert.equal(aviso(ahora, bien, "47E0415A 47E0522C 210503").hidden, true);
});

test("C: Mi zona: la estación del lugar y las de aguas arriba; en el tablero, ninguna (D80)", () => {
  const c = cargar();
  Object.assign(c.global, navegador());
  c.run(leer("js/mi-zona.js"));
  const box = { dataset: {} };
  c.global.document = { getElementById: (id) => (id === "stale-st" ? box : null) };
  const catacaos = PLACES.find((p) => p.id === "catacaos");
  c.with({ P: catacaos }, "mzStaleScope(P)");
  assert.equal(box.dataset.stations, [catacaos.river_station, ...catacaos.upstream].join(" "));
  c.run("mzStaleScope(null)");
  assert.equal(box.dataset.stations, "-");
});

test("C: el aviso de estaciones va debajo del veredicto en la portada, Bajo Piura y Mi zona; Avisos ya no lo lleva (D80)", () => {
  const debajo = { "index.html": 'id="contenido"', "bajo-piura.html": 'id="bajo-sum"', "mi-zona.html": 'id="mz-verdict"' };
  for (const [page, verdict] of Object.entries(debajo)) {
    const html = leer(page);
    assert.ok(html.includes('id="stale-st"'), page);
    assert.ok(html.indexOf(verdict) < html.indexOf('id="stale-st"'), `${page}: debajo del veredicto`);
  }
  assert.match(leer("bajo-piura.html"), /id="stale-st" role="status" data-stations="47E0415A 47E0522C 210503"/);
  // Avisos: arriba, solo la actualización vieja.
  assert.ok(!leer("avisos.html").includes('id="stale-st"'));
  assert.match(leer("avisos.html"), /id="stale" role="alert" data-scope="update"/);
});

test("C: arriba queda solo la actualización vieja; las estaciones van en el aviso de abajo", () => {
  const { d, ahora } = datos(["47E0415A"]);
  const c = cargar({ ahora });
  const top = { hidden: true, innerHTML: "", dataset: {} };
  const below = { hidden: true, innerHTML: "", dataset: {} };
  c.global.document = { getElementById: (id) => ({ stale: top, "stale-st": below })[id] || null, querySelectorAll: () => [] };
  c.with({ data: d }, "renderHeader(data, false)");
  assert.equal(top.hidden, true);
  assert.match(below.innerHTML, /Sin dato nuevo de Puente Ñácara/);
  // Con la actualización vieja, arriba que el sitio no se actualiza (D80) y abajo nada.
  c.global.__ahora = ahora + 5 * 3600e3;
  c.with({ data: d }, "renderHeader(data, false)");
  assert.match(top.innerHTML, /Este sitio no se actualiza desde/);
  assert.equal(below.hidden, true);
});

test("C: un solo criterio para contar estaciones sin dato: el resumen de la portada cuenta las de staleStations", () => {
  // Sin dato: Tambogrande (Piura), Hacienda Barrios o cualquier afluente sin umbral, y El Tigre (Tumbes, de referencia).
  const base = fixture();
  const afluente = base.stations.find((s) => s.river_id === "piura" && !s.key);
  const tumbes = base.stations.find((s) => s.river_id === "tumbes");
  const { d, ahora } = datos(["47E0522C", afluente.code, tumbes.code]);
  const p = cargarPortada({ ahora });
  const n = p.with({ data: d }, "staleStations(data).length");
  assert.ok(n >= 2);
  assert.match(p.with({ data: d }, "stationsText(data)"), new RegExp(`^12 estaciones de los ríos Piura y Chira; .*; ${n} sin dato reciente\\.$`));
  // El Tumbes no cuenta: con él al día, el mismo número.
  const { d: sinTumbes } = datos(["47E0522C", afluente.code]);
  assert.equal(p.with({ data: sinTumbes }, "staleStations(data).length"), n);
  // El aviso de la portada nombra las mismas estaciones que cuenta el resumen, ni una más.
  const notice = aviso(ahora, d, null).innerHTML;
  const names = JSON.parse(p.with({ data: d }, "JSON.stringify(staleStations(data).map((s) => s.name))"));
  for (const name of names) assert.ok(notice.includes(name), name);
  assert.ok(!notice.includes(tumbes.name), "sin el Tumbes");
  // El aviso de estaciones usa el mismo criterio (isLive): un dato reciente pero dudoso cuenta como sin dato.
  const dudosa = structuredClone(datos().d);
  dudosa.stations.find((x) => x.code === "47E0415A").quality = "suspect";
  assert.match(aviso(ahora, dudosa, "47E0415A").innerHTML, /Puente Ñácara/);
});

// ---------- C4 a C10 ----------

test("C4: dos avisos de lluvias de distinto nivel: el recuadro no lleva un nivel solo (D80: sin mapa por distrito, ninguno)", () => {
  const c = cargar({ ahora: "2026-12-20T18:10:00Z" });
  const aviso = (number, level, code, end) => ({ number, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level, level_code: code, status: "Vigente",
    start: "viernes, 18 de diciembre de 2026 a las 00:00 horas", end, points: ["Bajo Piura (Catacaos)"] });
  const html = c.with({ data: { weather_warnings: [aviso(522, "Extrema", 4, "domingo, 20 de diciembre de 2026 a las 23:59 horas"), aviso(529, "Fuerte", 3, "martes, 22 de diciembre de 2026 a las 23:59 horas")] } }, "rainNoticeHtml(data)");
  // Sin rain_warning_areas no se sabe el nivel de ningún distrito: se dice, con los lugares de la consulta por punto, y
  // el nivel del país no aparece.
  assert.match(html, /<strong>Aviso de lluvias de SENAMHI para hoy\.<\/strong> Falta el mapa por distrito del aviso N\.° 522 y 529\. La consulta por punto de SENAMHI lo da como vigente en Bajo Piura \(Catacaos\)\. Rige hasta el 22 dic\./);
  assert.doesNotMatch(html, /extremo|fuerte/);
  // Y que el nivel cambia por distrito, con el enlace a Lluvia.
  assert.match(html, /El nivel cambia de un distrito a otro: <a href="lluvia\.html">ver Lluvia<\/a>/);
});

test("C5: la parte del distrito en palabras, nunca en porcentaje, y la aclaración de que es territorio", () => {
  const c = cargar();
  const words = (share) => c.with({ share }, "districtShareWords(share)");
  assert.equal(words(0.51), "la mitad del distrito");
  assert.equal(words(0.95), "casi todo el distrito");
  assert.equal(words(0.79), "la mayor parte del distrito");
  assert.equal(words(0.32), "menos de la mitad del distrito");
  assert.equal(words(0.05), "una parte pequeña del distrito");
  assert.equal(c.with({ r: { share: 0.51 } }, "rainShareText(r)"), " en la mitad del distrito");
  assert.doesNotMatch(c.with({ r: { share: 0.51 } }, "rainShareText(r)"), /%/);
  assert.match(c.run("RAIN_SHARE_NOTE"), /territorio.*no la probabilidad de que llueva/);
  assert.ok(leer("js/lluvia.js").includes("${RAIN_SHARE_NOTE}"), "la leyenda de Lluvia lo aclara");
});

test("C6: Mi zona dice «sin aviso por ahora», como Lluvia", () => {
  const mz = leer("js/mi-zona.js");
  // D81: la etiqueta está en comun.js: también la usa el resumen de la portada.
  assert.match(leer("js/comun.js"), /const RAIN_NONE = \{ label: "SIN AVISO POR AHORA"/);
  assert.match(mz, /<i class="mz-sw"><\/i>Sin aviso por ahora<\/span>/);
  assert.doesNotMatch(mz, /what = "sin aviso";/);
});

test("C7: Lluvia mide la estación más cercana desde la capital del distrito, como Mi zona (Cura Mori: San Miguel a 8,5 km)", () => {
  const caps = JSON.parse(readFileSync(new URL("../../pipeline/config/capitales_piura.json", import.meta.url), "utf8")).capitals;
  const geo = JSON.parse(readFileSync(new URL("../../pipeline/config/rain_geo.json", import.meta.url), "utf8")).stations;
  const curaMori = PLACES.find((p) => p.id === "cura-mori");
  const sanMiguel = curaMori.rain_stations.find((s) => s.code === "105063");
  const c = cargar({ archivos: ["js/comun.js", "js/lluvia.js"] });
  // Como rain-capitals de build_site.write_rain_geo: la capital y las distancias de Mi zona a sus estaciones diarias.
  const known = Object.fromEntries(curaMori.rain_stations.filter((s) => s.network === "diaria").map((s) => [s.code, s.km]));
  const capitals = { [curaMori.ubigeo]: [caps[curaMori.ubigeo].name, caps[curaMori.ubigeo].lat, caps[curaMori.ubigeo].lon, known] };
  // El centro del distrito queda lejos de la capital (como en el mapa de INEI); la distancia sale de la capital.
  const d = { ubigeo: curaMori.ubigeo, center: [-5.38, -80.6] };
  const stations = [{ code: "105063", name: "SAN MIGUEL", pt: [geo["105063"].lat, geo["105063"].lon] }];
  const near = JSON.parse(c.with({ d, stations, capitals }, "JSON.stringify(nearestStation(d, stations, capitals))"));
  assert.equal(near.km, sanMiguel.km);
  assert.equal(sanMiguel.km, 8.5);
  // Una estación que Mi zona no tiene: la distancia desde la capital (San Miguel, 8,55 km por el cálculo).
  const otra = JSON.parse(c.with({ d, stations, capitals: { [curaMori.ubigeo]: capitals[curaMori.ubigeo].slice(0, 3) } }, "JSON.stringify(nearestStation(d, stations, capitals))"));
  assert.ok(Math.abs(otra.km - 8.55) < 0.01, otra.km);
  // Sin capital, desde el centro.
  const lejos = JSON.parse(c.with({ d, stations }, "JSON.stringify(nearestStation(d, stations, {}))"));
  assert.ok(lejos.km > 14, lejos.km);
});

test("C8: Mi zona dice cuánto le falta al umbral siguiente (Tambogrande, 401 m³/s: al 80 % del amarillo)", () => {
  const c = cargar({ ahora: "2026-12-20T15:30:00Z" });
  Object.assign(c.global, navegador());
  c.run(leer("js/mi-zona.js"));
  const s = { value: 401, unit: "m3/s", quality: "ok", time_local: "2026-12-20T10:00:00-05:00", status: "normal",
    thresholds: { yellow: 500, orange: 760, red: 1100 }, next_threshold: "yellow", pct_next: 80.2 };
  const data = { stale_after_minutes: 180 };
  assert.equal(c.with({ s, data }, "nextThresholdNote(s, data)").replace(/ /g, " "), ", al 80 % del umbral amarillo (500 m³/s)");
  // Sobre el rojo o sin dato al día, nada.
  assert.equal(c.with({ s: { ...s, status: "rojo", next_threshold: null, pct_next: null }, data }, "nextThresholdNote(s, data)"), "");
  assert.equal(c.with({ s: { ...s, time_local: "2026-12-20T04:00:00-05:00" }, data }, "nextThresholdNote(s, data)"), "");
});

test("C10: el buscador de Quebradas ofrece «no figura en el aviso» cuando hay centros poblados con ese nombre", () => {
  const c = cargar({ archivos: ["js/comun.js", "js/quebradas.js"] });
  const items = [
    { kind: "d", ubigeo: "200105", code: null, name: "Catacaos", note: "distrito" },
    { kind: "c", ubigeo: "200307", code: "0012", name: "Pedregal", note: "centro poblado de Montero · nivel 3" },
    { kind: "c", ubigeo: "200306", code: "0040", name: "Pedregal", note: "centro poblado de Lalaquiz · nivel 3" },
  ].map((i) => ({ ...i, key: c.with({ n: i.name }, "plain(n)") }));
  const opts = JSON.parse(c.with({ items }, 'JSON.stringify(qcOptions("pedregal", items))'));
  assert.deepEqual(opts.map((o) => o.kind), ["c", "c", "n"]);
  assert.equal(opts[2].name, "«pedregal» no figura en el aviso");
  // Solo distritos: sin esa opción.
  assert.deepEqual(JSON.parse(c.with({ items }, 'JSON.stringify(qcOptions("cata", items).map((o) => o.kind))')), ["d"]);
  assert.match(c.run("QC_NOT_LISTED"), /no lo señala en este aviso.*otros distritos.*Escriba su distrito/);
});
