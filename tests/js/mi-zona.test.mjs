// «Mi zona» (D62, mi-zona.js): el veredicto por tipo de lugar, el aviso de lluvias por distrito (con su fracción, un día
// pendiente o un latest.json anterior a D61), el texto para compartir, la relación con la estación del Chira, los
// nombres del mapa chico y los hechos de quebradas. Con los lugares reales de pipeline/config/places.json y el
// latest.json de prueba (28-nov-2026, 16:36 en Lima).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const place = (id) => PLACES.find((p) => p.id === id);
// Como mz-cfg de build_site.py (write_places), con los títulos de zona de rain_zones.yml que se usan aquí.
const CFG = {
  frame: null,
  places: PLACES,
  zones: { "ciudad-bajo-piura": "Ciudad de Piura y Bajo Piura", "bajo-chira": "Bajo Chira", "piura-alto": "Río Piura, antes de la ciudad" },
  facts: {},
  write: "https://example.org/autor",
  ravines_doc: "https://github.com/x/observatorio/blob/main/docs/quebradas.md",
};
// Reloj de las pruebas: 28-nov-2026, 16:40 en Lima, 4 minutos después del latest.json de prueba.
const AHORA = "2026-11-28T21:40:00Z";

function pagina() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.global.CFG = CFG;
  c.run("MZ = CFG");
  return c;
}

// Un día de rain_warning_areas (D61) con el aviso 486 del latest.json de prueba (precipitaciones).
const dia = (date, districts = {}, places = {}, pending = []) => ({
  date, warnings: [{ number: 486, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level: 4 }], districts, places, pending,
});
const nivel = (id, level, share = 1) => ({ [place(id).ubigeo]: { level, share } });
// Chulucanas en nivel 4 en el 79 % del distrito (la mayor parte, D76) hoy y mañana; Catacaos en 3 hoy y en 2 mañana; Narihualá, en su punto.
const AREAS = [
  dia("2026-11-28", { ...nivel("chulucanas", 4, 0.79), ...nivel("catacaos", 3) }, { narihuala: 3 }),
  dia("2026-11-29", { ...nivel("chulucanas", 4, 0.79), ...nivel("catacaos", 2) }, { narihuala: 2 }),
];
// null: un latest.json anterior a D61, sin rain_warning_areas. puntos: dónde da SENAMHI el aviso 486 en su consulta por
// punto (en el latest.json de prueba, en los tres). Por defecto, donde el mapa de hoy de AREAS lo marca: Catacaos y
// Chulucanas, no Sullana; si el punto y el mapa no coinciden, Mi zona no dice «no incluye».
const PUNTOS = ["Bajo Piura (Catacaos)", "Cuenca media y alta del Piura (Chulucanas)"];
function datos(areas = AREAS, puntos = PUNTOS) {
  const data = fixture();
  data.weather_warnings.find((w) => w.number === 486).points = puntos;
  return { ...data, ...(areas === null ? {} : { rain_warning_areas: areas }) };
}
// El sitio separa cifra y unidad con espacios duros (num, val); acá se comparan como espacios comunes.
const sin = (t) => (typeof t === "string" ? t.replace(/[\u00a0\u202f]/g, " ") : t);
const crudo = (c, expr, id, data) => c.with({ P: place(id), DATA: data }, expr);
const llamar = (c, expr, id, data) => sin(crudo(c, expr, id, data));
const clausula = (c, id, data) => JSON.parse(crudo(c, "JSON.stringify(placeRainClause(P, DATA))", id, data).replace(/[\u00a0\u202f]/g, " "));

// D96: el veredicto en tres oraciones como máximo, sin el caudal, el porcentaje ni el umbral: el río en su estación de
// referencia, lo que viene de aguas arriba y el aviso de lluvias (el nivel de hoy y, si cambia, cuándo). Las demás
// reglas están en tests/js/mi-zona-d96.test.mjs.
test("veredicto (D96): la ciudad y el Bajo Piura, el río en la ciudad, aguas arriba y el aviso de su distrito", () => {
  const c = pagina();
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "catacaos", datos()),
    "El río Piura está <strong>normal</strong> en la ciudad. Aguas arriba, por Tambogrande pasó una crecida hace 24 h y por Puente "
    + "Ñácara, hace 36 h: esa agua puede estar en camino a la ciudad. <strong>Rige un aviso de lluvias de nivel 3; mañana baja a nivel 2.</strong>");
  // El distrito de Piura no está en el aviso: el veredicto no dice nada de lluvias.
  assert.ok(!llamar(c, "placeVerdict(P, DATA)", "piura", datos()).includes("lluvias"));
});

test("veredicto (D96): los demás, el estado de su estación, aguas arriba y el aviso de su distrito, sin la fracción", () => {
  const c = pagina();
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "chulucanas", datos()),
    "El río Piura está <strong>normal</strong> en Puente Ñácara y baja. Aguas arriba, San Pedro, Hacienda Barrios y Salitral no suben. "
    + "<strong>Rige un aviso de lluvias de nivel 4 hasta mañana.</strong>");
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "sullana", datos()),
    "El río Chira está <strong>en rojo</strong> en Pte. Simón Rodríguez y baja. Aguas arriba, La Ardilla y El Ciruelo no suben.");
  // Paita no tiene estación de río de referencia (places.json): el veredicto sale de la lluvia y las quebradas.
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "paita", datos()), "Hoy no hay aviso de lluvias de SENAMHI para Paita. No pudimos consultar el aviso de quebradas.");
});

test("aviso de lluvias: hoy solo, hasta un día, o solo los días que vienen", () => {
  const c = pagina();
  assert.equal(clausula(c, "catacaos", datos()).sure, "hoy rige un aviso de lluvias de nivel 3 (fuerte)");
  assert.equal(clausula(c, "chulucanas", datos()).sure, "rige un aviso de lluvias de nivel 4 (extremo) en la mayor parte del distrito hasta el 29 nov");
  const futuro = [dia("2026-11-29", nivel("sullana", 3)), dia("2026-11-30", nivel("sullana", 3))];
  assert.equal(clausula(c, "sullana", datos(futuro)).sure, "SENAMHI tiene un aviso de lluvias de nivel 3 (fuerte) del 29 nov al 30 nov");
  assert.equal(clausula(c, "sullana", datos(futuro.slice(0, 1))).sure, "SENAMHI tiene un aviso de lluvias de nivel 3 (fuerte) para el 29 nov");
  // Un día que ya pasó no cuenta: el aviso queda como uno sin mapa por distrito para hoy.
  assert.equal(clausula(c, "sullana", datos([dia("2026-11-27", nivel("sullana", 4))])).sure, "");
});

test("aviso de lluvias: lo que no se sabe va aparte, nunca como «no hay aviso»", () => {
  const c = pagina();
  // latest.json anterior a D61 (sin rain_warning_areas) con un aviso de lluvias vigente.
  assert.deepEqual(clausula(c, "catacaos", datos(null)),
    { sure: "", doubt: "Rige un aviso de lluvias de SENAMHI; estos datos todavía no dicen si incluye Catacaos." });
  // En la etiqueta y en el semáforo, «no se sabe».
  assert.equal(c.with({ P: place("catacaos"), DATA: datos(null) }, "placeRainToday(P, DATA).kind"), "unknown");
  assert.equal(llamar(c, "rainRowText(P, DATA)", "catacaos", datos(null)), "Rige un aviso de lluvias de SENAMHI; estos datos todavía no dicen si incluye Catacaos.");
  // El mapa de hoy no se pudo bajar: pendiente.
  const pendiente = [dia("2026-11-28", {}, {}, [486])];
  assert.equal(clausula(c, "catacaos", datos(pendiente)).doubt,
    "Falta el mapa de hoy del aviso de lluvias N.° 486: todavía no se sabe si incluye Catacaos.");
  // Un aviso vigente sin mapa por distrito (no está en ningún día).
  assert.equal(clausula(c, "catacaos", datos([])).doubt,
    "El aviso de lluvias N.° 486 de SENAMHI rige hoy, pero no trae mapa por distrito para hoy: no se sabe si incluye Catacaos.");
});

test("nivel de un día en palabras: la fracción del distrito o el punto del centro poblado", () => {
  const c = pagina();
  const texto = (id, d) => sin(c.with({ P: place(id), D: d }, "rainDayText(P, D)"));
  assert.equal(texto("chulucanas", { level: 4, share: 0.79, pending: [] }), "nivel 4 (extremo) en la mayor parte del distrito");
  assert.equal(texto("catacaos", { level: 3, share: 1, pending: [] }), "nivel 3 (fuerte)");
  assert.equal(texto("narihuala", { level: 2, share: null, pending: [] }), "nivel 2 (moderado) en Narihualá");
  assert.equal(texto("catacaos", { level: 0, share: null, pending: [486] }), "falta el mapa del aviso N.° 486");
  assert.equal(texto("catacaos", { level: 0, share: null, pending: [] }), "el aviso no incluye Catacaos");
});

test("franja del aviso: hoy, mañana y pasado con el nivel escrito y cómo se calcula", () => {
  const c = pagina();
  const html = llamar(c, "warningStripHtml(P, DATA)", "chulucanas", datos());
  const dias = html.match(/<li class="mz-day[^"]*">.*?<\/li>/g);
  assert.equal(dias.length, 3);
  assert.ok(dias[0].startsWith('<li class="mz-day l4"><span class="mz-dname">Hoy<small>28 nov</small></span>'), dias[0]);
  assert.ok(dias[0].includes("Nivel 4 (extremo) en la mayor parte del distrito"));
  // D76 (C5): la parte del distrito es territorio, no probabilidad; la nota lo dice.
  assert.ok(html.includes("no la probabilidad de que llueva"));
  assert.ok(dias[1].includes("Mañana<small>29 nov</small>") && dias[1].includes("mz-day l4"));
  assert.ok(dias[2].includes("Lun<small>30 nov</small>"), dias[2]);
  assert.ok(html.includes("El del distrito es el más alto que cubre al menos el 1 % de su área (cálculo del observatorio con el mapa de SENAMHI, aviso N.° 486)."));
  assert.ok(llamar(c, "warningStripHtml(P, DATA)", "narihuala", datos()).includes("El de Narihualá es el de su punto"));
  // Sin el distrito en el aviso de hoy: «sin aviso por ahora» (D76, C6: no «no lloverá»), sin color, y el semáforo lo dice.
  const fuera = datos([dia("2026-11-28", nivel("catacaos", 3))]);
  assert.ok(llamar(c, "warningStripHtml(P, DATA)", "sullana", fuera).includes('<li class="mz-day"><span class="mz-dname">Hoy<small>28 nov</small></span><span class="mz-dlvl">Sin aviso por ahora</span></li>'));
  assert.match(llamar(c, "rainChip(placeRainToday(P, DATA))", "sullana", fuera), /SIN AVISO POR AHORA/);
  assert.equal(llamar(c, "rainRowText(P, DATA)", "sullana", fuera), "Hoy no hay aviso de lluvias de SENAMHI para Sullana.");
});

test("texto para compartir (D79): el río en su estación, aguas arriba, el aviso y el enlace, cada dato una vez", () => {
  const c = pagina();
  const t = crudo(c, "placeShareText(P, DATA)", "chulucanas", datos());
  assert.deepEqual(t.split("\n"), [
    "*🌊 Chulucanas* · 28 nov, 16:36",
    "*Río Piura en Chulucanas (Puente Ñácara, en el distrito): normal, 200 m³/s, bajando.*",
    "• Aguas arriba: San Pedro 7 m³/s (normal); Hacienda Barrios 10 m³/s (normal); Salitral 1,30 m (normal). Sin subir.",
    "• Aviso de lluvias de SENAMHI, hoy y 29 nov: nivel 4 (extremo) en la mayor parte del distrito.",
    // Revisión de D89: la copia de prueba no trae la consulta de quebradas; el mensaje lo dice (no calla).
    "• Quebradas: no pudimos consultar el aviso de quebradas.",
    "",
    "☎️ 115 Defensa Civil · 116 Bomberos · 105 Policía · 106 SAMU",
    "Datos de SENAMHI, provisionales. No es una fuente de alerta oficial.",
    "http://127.0.0.1/mi-zona.html#lugar=chulucanas",
  ]);
  assert.ok(!/[\u00a0\u202f]/.test(t), "sin espacios duros: WhatsApp los muestra raros al copiar");
  // En un centro poblado, el nombre va una vez: el primer día.
  assert.ok(llamar(c, "placeShareText(P, DATA)", "narihuala", datos())
    .includes("• Aviso de lluvias de SENAMHI. Hoy: nivel 3 (fuerte) en Narihualá. 29 nov: nivel 2 (moderado).\n"));
  // Con la dirección pública del proyecto, el enlace va ahí.
  const pub = { ...datos(), project: { public_url: "https://ejemplo.github.io/observatorio" } };
  assert.ok(llamar(c, "placeShareText(P, DATA)", "sullana", pub).endsWith("\nhttps://ejemplo.github.io/observatorio/mi-zona.html#lugar=sullana"));
});

test("texto para compartir con la estación sin dato reciente: el color una sola vez y en minúscula, también «normal» (D80)", () => {
  const c = pagina();
  const data = datos();
  const st = data.stations.find((s) => s.code === "47E0B1DE");
  Object.assign(st, { status: "amarillo", time_local: "2026-11-28T08:00:00-05:00", value: 689 });
  const linea = llamar(c, "placeShareText(P, DATA)", "sullana", data).split("\n")[1];
  assert.equal(linea, "*Río Chira en Amotape (Pte. Simón Rodríguez, aguas abajo de Sullana): sin dato reciente; el último, 689 m³/s (amarillo), es del 28 nov, 08:00.*");
  st.status = "normal";
  assert.ok(llamar(c, "placeShareText(P, DATA)", "sullana", data).includes("(Pte. Simón Rodríguez, aguas abajo de Sullana): sin dato reciente; el último, 689 m³/s (normal), es del 28 nov, 08:00.*"));
});

test("Bajo Chira: los lugares aguas arriba de Amotape son los que places.json marca así", () => {
  const c = pagina();
  const above = new Set(JSON.parse(c.run("JSON.stringify([...CHIRA_ABOVE])")));
  const marcados = PLACES.filter((p) => /el distrito está aguas arriba de la estación/i.test((p.sources || {}).river_station || "")).map((p) => p.id);
  assert.deepEqual([...above].sort(), marcados.sort());
  const ref = { code: "47E0B1DE", name: "Pte. Simón Rodríguez" };
  const rel = (id) => c.with({ P: place(id), R: ref }, "placeRelation(P, R)");
  assert.equal(rel("amotape"), "La estación está en Amotape.");
  assert.equal(rel("colan"), "Colán queda junto a Pte. Simón Rodríguez (Amotape) o aguas abajo.");
  assert.ok(rel("sullana").startsWith("Sullana queda aguas arriba de esta estación"));
});

test("nombres del mapa chico: no se pisan entre sí ni con los puntos si hay lugar", () => {
  const c = pagina();
  // Tres puntos juntos, como Chulucanas, Pte. Ñácara y San Pedro en la maqueta.
  const items = [
    { x: 0, y: 0, r: 1, w: 12, h: 3 },
    { x: 2, y: 0.5, r: 1, w: 10, h: 3 },
    { x: 1, y: 3, r: 1, w: 9, h: 3 },
  ];
  const boxes = c.with({ items }, "placeLabels(items)");
  const over = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  assert.equal(boxes.length, 3);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.equal(over(boxes[i], boxes[j]), 0, `${i} y ${j}`);
});

test("qué pasó aquí: las quebradas con su fuente y sin nombres de archivos del repositorio", () => {
  const c = pagina();
  const html = c.with({ P: place("castilla") }, "historyHtml(P)");
  assert.ok(html.includes("<strong>Terela.</strong>"));
  assert.ok(html.includes("(INGEMMET A6787, p. 115)"));
  assert.ok(html.includes(`(<a href="${CFG.ravines_doc}" rel="noopener">revisión de fuentes</a>)`));
  assert.ok(!html.includes("docs/quebradas.md §"), "el enlace no nombra el archivo ni sus secciones");
  // Sin registro: invita a escribir al autor.
  const nada = c.with({ P: place("paita") }, "historyHtml(P)");
  assert.ok(nada.startsWith("<p>Sin registro de Paita en el archivo del observatorio."), nada);
  assert.ok(nada.includes(`<a href="${CFG.write}" rel="noopener">Escriba al autor</a>`));
});

// ---------- Revisión independiente del 16-dic ----------

test("lluvia de ayer: las estaciones convencionales llegan con el nombre pegado al código, y vale la mayor de las repetidas", () => {
  const c = pagina();
  const data = datos();
  // Como en rain_day: «P-…_MIRAFLORES» (y una segunda «-2»), y en places.json «P-5.1753_-80.6165».
  data.rain_day = { date: "2026-11-27", stations: [
    { code: "P-5.1753_-80.6165_MIRAFLORES-2", name: "MIRAFLORES", value_mm: 3.1 },
    { code: "P-5.1753_-80.6165_MIRAFLORES", name: "MIRAFLORES", value_mm: 12.4 },
    { code: "105063", name: "SAN MIGUEL", value_mm: 1.0 },
  ] };
  const d = JSON.parse(c.with({ P: place("piura"), DATA: data }, "JSON.stringify(dailyFor(P, DATA))"));
  assert.equal(d.st.name, "Miraflores");
  assert.equal(d.row.value_mm, 12.4);
  const ayer = JSON.parse(sin(c.with({ P: place("piura"), DATA: data }, "JSON.stringify(yesterdayHtml(P, DATA))")));
  assert.equal(ayer.title, "Lluvia en su zona · ayer, 27 nov");
  assert.ok(ayer.html.includes("Miraflores<small>a 2,7 km</small>") && ayer.html.includes("12,4 mm"), ayer.html);
  // San Miguel: places.json la tiene con dos códigos (same_as); es una sola barra.
  assert.equal(ayer.html.split("San Miguel<small>").length - 1, 1);
  assert.ok(ayer.html.includes('San Miguel<small>a 8,4 km</small></span><span class="mz-btrack"><span class="mz-bfill rc0" style="width: 8.1%"></span></span><span class="mz-bval">1,0 mm'), ayer.html);
});

test("veredicto de la ciudad (D96): el río en la ciudad va siempre primero, en color o normal, sin el caudal ni el umbral", () => {
  const c = pagina();
  const data = datos();
  // Con el umbral siguiente que calcularía el pipeline para 1 000 m³/s (naranja desde 1 290).
  Object.assign(data.stations.find((s) => s.code === "210503"), { status: "amarillo", value: 1000, next_threshold: "orange", pct_next: 77.5 });
  const v = llamar(c, "placeVerdict(P, DATA)", "piura", data);
  assert.ok(v.startsWith("El río Piura está <strong>en amarillo</strong> en la ciudad. Aguas arriba,"), v);
  assert.ok(!/m³\/s|%|umbral/.test(v), v);
  assert.ok(llamar(c, "placeVerdict(P, DATA)", "piura", datos()).startsWith("El río Piura está <strong>normal</strong> en la ciudad. Aguas arriba,"));
});

test("veredicto: un nivel mayor en los días que vienen también se dice", () => {
  const c = pagina();
  const areas = [dia("2026-11-28", nivel("catacaos", 2)), dia("2026-11-29", nivel("catacaos", 4))];
  assert.equal(clausula(c, "catacaos", datos(areas)).sure, "hoy rige un aviso de lluvias de nivel 2 (moderado); el 29 nov, de nivel 4 (extremo)");
});

test("centro poblado fuera del aviso: dice que el aviso cubre parte de su distrito", () => {
  const c = pagina();
  // Pedregal Grande queda fuera del polígono; Catacaos, en nivel 4 en el 60 %.
  const areas = [dia("2026-11-28", nivel("catacaos", 4, 0.6), {})];
  const cl = clausula(c, "pedregal-grande", datos(areas));
  assert.equal(cl.sure, "");
  assert.equal(cl.doubt, "El aviso no incluye el punto de Pedregal Grande, pero sí la mayor parte del distrito de Catacaos, con nivel 4 (extremo).");
  assert.deepEqual(JSON.parse(c.with({ P: place("pedregal-grande"), DATA: datos(areas) }, "JSON.stringify(placeRainToday(P, DATA))")), { kind: "district", level: 4, share: 0.6 });
  assert.equal(llamar(c, "rainRowText(P, DATA)", "pedregal-grande", datos(areas)), cl.doubt);
  assert.ok(llamar(c, "warningStripHtml(P, DATA)", "pedregal-grande", datos(areas)).includes("Nivel 4 (extremo) en parte de su distrito, no en su punto"));
  assert.ok(llamar(c, "placeShareText(P, DATA)", "pedregal-grande", datos(areas))
    .includes("• Aviso de lluvias de SENAMHI, hoy: no incluye Pedregal Grande; sí la mayor parte del distrito de Catacaos, de nivel 4 (extremo).\n"));
});

test("si la consulta por punto da el aviso en el distrito y el mapa no, no dice «no incluye»", () => {
  const c = pagina();
  // El aviso 486 vigente en el punto de Sullana, pero el mapa de hoy (AREAS) no marca Sullana.
  const data = datos(AREAS, [...PUNTOS, "Bajo Chira (Sullana)"]);
  assert.deepEqual(clausula(c, "sullana", data), {
    sure: "", doubt: "SENAMHI da el aviso de lluvias N.° 486 como vigente en Sullana, pero su mapa por distrito no marca Sullana: vea Avisos.",
  });
  assert.equal(c.with({ P: place("sullana"), DATA: data }, "placeRainToday(P, DATA).kind"), "unknown");
  assert.equal(llamar(c, "rainRowText(P, DATA)", "sullana", data), "SENAMHI da el aviso de lluvias N.° 486 como vigente en Sullana, pero su mapa por distrito no marca Sullana: vea Avisos.");
});

test("un aviso que rige hoy sin mapa de hoy: «no se sabe», en el semáforo y una sola vez en WhatsApp", () => {
  const c = pagina();
  // Solo el mapa de mañana (el día de sus mapas pudo venir corrido).
  const areas = [dia("2026-11-29", nivel("catacaos", 2))];
  assert.equal(c.with({ P: place("catacaos"), DATA: datos(areas) }, "placeRainToday(P, DATA).kind"), "unknown");
  assert.equal(llamar(c, "rainRowText(P, DATA)", "catacaos", datos(areas)), "SENAMHI tiene un aviso de lluvias de nivel 2 (moderado) para el 29 nov. "
    + "El aviso de lluvias N.° 486 de SENAMHI rige hoy, pero no trae mapa por distrito para hoy: no se sabe si incluye Catacaos.");
  const franja = llamar(c, "warningStripHtml(P, DATA)", "catacaos", datos(areas));
  assert.ok(franja.includes("No se sabe: vea el resumen de arriba") && franja.includes('<li class="mz-day l2"><span class="mz-dname">Mañana'), franja);
  const t = llamar(c, "placeShareText(P, DATA)", "catacaos", datos(null));
  assert.equal(t.split("no se sabe").length - 1 + t.split("todavía no dicen").length - 1, 1, t);
  // Sin ningún aviso de lluvias que cubra hoy, sí: SENAMHI no tiene uno.
  const data = datos([]);
  data.weather_warnings = data.weather_warnings.filter((w) => w.number !== 486);
  assert.equal(llamar(c, "rainRowText(P, DATA)", "catacaos", data), "Hoy no hay aviso de lluvias de SENAMHI para Catacaos.");
});

test("si la estación de referencia no vino en los datos, no dice que no la tiene", () => {
  const c = pagina();
  const data = datos();
  data.stations = data.stations.filter((s) => s.code !== "47E0415A");
  assert.ok(llamar(c, "placeVerdict(P, DATA)", "chulucanas", data).startsWith("Esta actualización no trae el dato de la estación de río de referencia de Chulucanas."));
});

test("mapa de distritos del tablero: sin color no es «sin aviso» si falta un mapa", () => {
  const c = pagina();
  const capa = (data) => JSON.parse(sin(c.with({ DATA: data }, "JSON.stringify(districtLevels(DATA))")));
  // Mapa de hoy pendiente.
  const pend = capa(datos([dia("2026-11-28", {}, {}, [486])]));
  assert.deepEqual(pend.unknown, [486]);
  assert.equal(pend.text, "No se sabe todavía qué distritos incluye el aviso de lluvias N.° 486 de hoy: falta su mapa por distrito.");
  // latest.json anterior a D61.
  assert.equal(capa(datos(null)).text, "Estos datos todavía no traen el aviso de lluvias por distrito: no se sabe qué distritos incluye el aviso N.° 486.");
  // Con niveles: cuántos distritos de cada nivel.
  assert.equal(capa(datos()).text, "Hoy, aviso de lluvias de SENAMHI: nivel 4 (extremo) en 1 distrito y nivel 3 (fuerte) en 1 distrito (cálculo del observatorio).");
  const ficha = (dist) => JSON.parse(sin(c.with({ D: dist, DATA: datos() }, "JSON.stringify(districtToday(DATA, D, { properties: { ubigeo: '200101', name: 'PIURA' } }))")));
  assert.deepEqual(ficha({ levels: {}, unknown: [486], computed: true }), { kind: "unknown", level: 0, text: "No se sabe si el aviso N.° 486 lo incluye (falta su mapa por distrito)." });
  assert.deepEqual(ficha({ levels: {}, unknown: [], computed: true }), { kind: "none", level: 0, text: "El aviso de lluvias de SENAMHI no lo incluye." });
  assert.deepEqual(ficha({ levels: { 200101: { level: 4, share: 0.79 } }, unknown: [], computed: true }), { kind: "level", level: 4, text: "Nivel 4 (extremo) en la mayor parte del distrito." });
});

// ---------- Tablero y ficha (D64) ----------

const ids = (c, data, filtro) => JSON.parse(c.with({ DATA: data, F: filtro }, "JSON.stringify(boardPlaces(DATA, F).map((p) => p.id))"));

test("tablero: primero el aviso de lluvias más alto de hoy; filtro por provincia y por nombre", () => {
  const c = pagina();
  const todos = ids(c, datos(), { prov: "", text: "" });
  assert.equal(todos.length, PLACES.length);
  // Chulucanas en nivel 4; después, en nivel 3, Catacaos, Narihualá (en su punto) y los centros poblados de Catacaos
  // (en parte de su distrito); Sullana, sin aviso, después.
  assert.equal(todos[0], "chulucanas");
  assert.deepEqual(todos.slice(1, 3).sort(), ["catacaos", "narihuala"]);
  assert.ok(todos.indexOf("pedregal-grande") < todos.indexOf("sullana"));
  // Con el aviso sin mapa de hoy, todos «no se sabe»: quedan por el río, las quebradas y el nombre.
  assert.equal(ids(c, datos([]), { prov: "", text: "" }).length, PLACES.length);
  // Por provincia y por nombre (los centros poblados de un distrito que empieza así también).
  const sullana = ids(c, datos(), { prov: "Sullana", text: "" });
  assert.ok(sullana.length > 0 && sullana.every((id) => place(id).province === "Sullana"));
  const cata = ids(c, datos(), { prov: "", text: "cata" });
  assert.ok(cata.includes("catacaos") && cata.includes("narihuala") && !cata.includes("piura"), cata.join());
  assert.deepEqual(ids(c, datos(), { prov: "Paita", text: "cata" }), []);
  // Sin datos todavía: todos, por nombre.
  assert.equal(ids(c, null, { prov: "", text: "" }).length, PLACES.length);
});

test("tablero: cada fila con sus tres etiquetas", () => {
  const c = pagina();
  const fila = (id, data) => sin(c.with({ P: place(id), DATA: data }, "boardRowHtml(P, DATA, byCode(DATA))"));
  const cat = fila("catacaos", datos());
  assert.ok(cat.startsWith('<li><a class="mz-row" href="#lugar=catacaos"><span class="mz-rname"><b>Catacaos</b><small>distrito · provincia de Piura</small></span>'), cat);
  assert.ok(cat.includes('<small>Río</small><span class="chip s-n">') && cat.includes("NIVEL 3</span>"), cat);
  // La consulta de quebradas no está en el latest.json de prueba (anterior a D59).
  assert.ok(cat.includes("SIN CONSULTA"));
  assert.ok(fila("paita", datos()).includes("SIN ESTACIÓN"));
  assert.ok(fila("sullana", datos([])).includes("NO SE SABE"));
  // Sin datos todavía, solo el nombre.
  assert.ok(!fila("catacaos", null).includes("mz-cells"));
});

test("semáforo: el río con su relación con el lugar, el aviso de lluvias y las quebradas, cada uno con su etiqueta", () => {
  const c = pagina();
  const conInfo = sin(c.with({ P: place("chulucanas"), DATA: datos() }, "semaphoreHtml(P, DATA, byCode(DATA))"));
  // D82: cada título con su botón «i» del glosario (el caudal, el nivel de un aviso, las quebradas).
  assert.deepEqual([...conInfo.matchAll(/glosario\.html#([\w-]+)/g)].map((m) => m[1]), ["m3s", "nivel-de-aviso", "quebrada"]);
  const html = conInfo.replace(/<details class="info">.*?<\/details>/g, "");
  assert.equal(html.match(/<div class="mz-srow">/g).length, 3);
  // D80: cada fila lleva a lo mismo en la página que lo detalla (la estación, el distrito en Lluvia y en Quebradas). D96:
  // la del río, un dato por línea con su etiqueta, y el enlace debajo.
  assert.ok(html.includes('<div class="mz-stitle">El río Piura · Puente Ñácara</div><ul class="mz-notes" role="list">'
    + '<li><span class="mz-lab">Ahora:</span> 200 m³/s, bajando.</li>'
    + '<li><span class="mz-lab">Aguas arriba:</span> San Pedro, normal, 7 m³/s, estable. Hacienda Barrios, normal, 10 m³/s, estable. Salitral, normal, 1,30 m, estable.</li>'
    + '<li><span class="mz-lab">Estación:</span> La estación está en Chulucanas.</li></ul>'
    + '<p class="mz-stext mz-slink"><a href="rios.html?estacion=47E0415A#e-47E0415A">Ver la estación</a></p>'), html);
  assert.ok(html.includes('<div class="mz-stitle">Aviso de lluvias</div><p class="mz-stext">Rige un aviso de lluvias de nivel 4 (extremo) en la mayor parte del distrito hasta el 29 nov. <a href="lluvia.html#distrito=200401">Ver Chulucanas en Lluvia</a></p>'), html);
  assert.ok(html.includes('<a href="quebradas.html#distrito=200401">Ver Chulucanas en Quebradas</a>'), html);
  // Un centro poblado lleva a su distrito.
  const pg = c.with({ P: place("pedregal-grande"), DATA: datos() }, "semaphoreHtml(P, DATA, byCode(DATA))");
  assert.ok(pg.includes('<a href="lluvia.html#distrito=200105">Ver Catacaos en Lluvia</a>'), pg);
  assert.ok(html.includes("No pudimos consultar el aviso de quebradas"), html);
  // Paita: sin estación de referencia.
  assert.ok(sin(c.with({ P: place("paita"), DATA: datos() }, "semaphoreHtml(P, DATA, byCode(DATA))")).includes("El observatorio no tiene una estación de río de referencia para Paita."));
});

test("quebradas sin zonas: en la ciudad y el Bajo Piura, con la nota fija; nunca «ninguna»", () => {
  const c = pagina();
  const data = datos();
  data.sources = [...data.sources, { source: "senamhi_wfs_quebradas", ok: true, last_success_utc: "2026-11-28T21:20:00Z" }];
  data.ravine_warnings = null;
  const piura = llamar(c, "ravineText(P, DATA)", "piura", data);
  // Revisión de D82: sin aviso vigente, «no hay aviso» y «SIN AVISO POR AHORA», no «no marca zonas» ni «FUERA DEL AVISO».
  assert.ok(piura.startsWith("No hay aviso de activación de quebradas vigente (consultado a las 16:20). Es un aviso para huaicos:"), piura);
  assert.equal(llamar(c, "ravineText(P, DATA)", "chulucanas", data), "No hay aviso de activación de quebradas vigente (consultado a las 16:20).");
  assert.ok(sin(c.with({ P: place("chulucanas"), DATA: data }, "ravineChip(placeRavines(P, DATA))")).includes("SIN AVISO POR AHORA"));
});

test("quebradas con zonas (D75): la tarjeta y el mensaje dicen cuántos centros poblados señala SENAMHI, con hasta tres nombres", () => {
  const c = pagina();
  const data = datos();
  data.sources = [...data.sources, { source: "senamhi_wfs_quebradas", ok: true, last_success_utc: "2026-11-28T21:20:00Z" }];
  const zona = { lat: -5.1, lon: -80.16, level: 3, province: "Morropón", district: "Chulucanas", city_or_lower: false };
  data.ravine_warnings = { date: "2026-11-28", zones: [zona, zona], texts: [], source: "x", fetched_at_utc: "2026-11-28T21:20:00Z" };
  const cp = (code, name, level, pop) => ({ ubigeo: place("chulucanas").ubigeo, code, name, level, pop, homes: 1, at: [-80.16, -5.1] });
  const doc = { date: "2026-11-28", check: { ok: true }, zones: [], places: [cp("0002", "Yapatera", 3, 900), cp("0003", "Vicús", 4, 20), cp("0004", "Ñómala", 3, 300), cp("0005", "Sol Sol", 3, 5)] };
  // Sin el archivo de D75, solo las zonas.
  assert.equal(llamar(c, "ravineText(P, DATA)", "chulucanas", data), "SENAMHI marca 2 zonas en Chulucanas hasta el 29 nov a las 13:00.");
  c.with({ doc }, "mz.ravines = doc");
  assert.equal(llamar(c, "ravineText(P, DATA)", "chulucanas", data),
    "SENAMHI marca 2 zonas en Chulucanas hasta el 29 nov a las 13:00. SENAMHI señala 4 centros poblados del distrito: Vicús, Yapatera, Ñómala y 1 más.");
  assert.ok(llamar(c, "placeShareText(P, DATA)", "chulucanas", data).includes(
    "• Quebradas: SENAMHI marca 2 zonas en Chulucanas hasta el 29 nov a las 13:00. SENAMHI señala 4 centros poblados del distrito: Vicús, Yapatera, Ñómala y 1 más."));
  // Un archivo de otro aviso no se usa.
  c.with({ doc }, `mz.ravines = { ...doc, date: "2026-11-27" }`);
  assert.equal(llamar(c, "ravineText(P, DATA)", "chulucanas", data), "SENAMHI marca 2 zonas en Chulucanas hasta el 29 nov a las 13:00.");
});

test("gráfico del río: 72 horas con el umbral amarillo; sin dato reciente, en gris", () => {
  const c = pagina();
  const svg = (id, data, w = 640) => sin(c.with({ P: place(id), DATA: data, W: w }, "riverChartHtml(P, DATA, byCode(DATA), W)"));
  const html = svg("chulucanas", datos());
  assert.ok(html.startsWith('<svg class="mz-chart" viewBox="0 0 640 240" role="img" aria-label="Puente Ñácara: caudal de las últimas 72 horas; el último dato, 200 m³/s · 15:00">'), html.slice(0, 200));
  // D82: el rótulo, como en Gráficos por río (tests/js/mi-zona-grafico-d82.test.mjs).
  assert.ok(html.includes('class="mz-th th-y"') && html.includes(">Amarillo · 647</text>"));
  assert.ok(html.includes("Líneas: umbrales de SENAMHI."));
  // En el celular, más bajo; nunca más angosto que 300.
  // Revisión de D82: el mínimo bajó de 300 a 260, para que la letra no quede bajo 12 px en una pantalla de 360.
  assert.ok(svg("chulucanas", datos(), 200).startsWith('<svg class="mz-chart" viewBox="0 0 260 200"'));
  const viejo = datos();
  viejo.stations.find((s) => s.code === "47E0415A").quality = "stale";
  assert.ok(svg("chulucanas", viejo).startsWith('<svg class="mz-chart old"'));
  assert.equal(svg("paita", datos()), '<p class="muted">Este lugar no tiene una estación de río de referencia.</p>');
});

test("lluvia de 7 días: días seguidos, «–» sin dato, la primera estación con al menos 4 días", () => {
  const c = pagina();
  const semana = (id, archivo) => sin(c.with({ P: place(id), A: archivo }, "weekHtml(P, A)"));
  const dia7 = (date, stations) => ({ date, stations });
  // Miraflores (la más cercana de Piura) con 3 días; San Miguel con 5, uno bajo su otro código. Falta el 24 nov.
  const archivo = { days: [
    dia7("2026-11-21", { "105063": 0 }),
    dia7("2026-11-22", { "P-5.1753_-80.6165": 2, "105063": 4.5 }),
    dia7("2026-11-23", { "P-5.2462_-80.6844": 12.4 }),
    dia7("2026-11-25", { "P-5.1753_-80.6165": 1 }),
    dia7("2026-11-26", { "105063": 0.3, "P-5.1753_-80.6165": 7 }),
    dia7("2026-11-27", { "105063": 30 }),
  ] };
  const html = semana("piura", archivo);
  assert.equal(html.match(/<li class="mz-wcol">/g).length, 7);
  assert.ok(html.includes("en San Miguel (a 8,4 km)"), html);
  assert.ok(html.includes('<span class="mz-wv">12,4</span>') && html.includes('<span class="mz-wv">–</span>'));
  assert.ok(html.includes("<small>21</small>") && html.includes("<small>27</small>"));
  assert.ok(html.includes("24 nov, sin dato"));
  assert.equal(semana("piura", null), '<p class="muted">Cargando…</p>');
  assert.ok(semana("piura", false).includes("No se pudo cargar"));
  assert.ok(semana("piura", { days: archivo.days.slice(-2) }).includes("no tienen datos de suficientes días"));
});

// ---------- Revisión independiente de D64 ----------

// El aviso 490, extremo, que cubre del 28 al 30-nov sin mapa por distrito; el 486 con los mapas de AREAS.
const con490 = (areas = AREAS) => {
  const data = datos(areas);
  data.weather_warnings = [...data.weather_warnings, { ...data.weather_warnings.find((w) => w.number === 486), number: 490, status: "Próximo",
    start: "sábado, 28 de noviembre de 2026 a las 00:00 horas", end: "lunes, 30 de noviembre de 2026 a las 23:59 horas", points: [] }];
  return data;
};

test("un aviso sin mapa por distrito: la franja dice «no se sabe» o que el nivel puede ser mayor, nunca «sin aviso»", () => {
  const c = pagina();
  // Paita no está en los mapas del 486: hoy, mañana y pasado, el 490 lo puede incluir.
  const paita = llamar(c, "warningStripHtml(P, DATA)", "paita", con490());
  assert.ok(!paita.includes("Sin aviso"), paita);
  assert.ok(paita.includes("No se sabe: falta el mapa del aviso N.° 490"), paita);
  // Chulucanas tiene nivel 4 hoy y mañana por el 486: el 490 puede subirlo... o no, pero se dice.
  const chu = llamar(c, "warningStripHtml(P, DATA)", "chulucanas", con490());
  assert.ok(chu.includes("Nivel 4 (extremo) en la mayor parte del distrito; falta el mapa del aviso N.° 490: puede ser mayor"), chu);
  // El veredicto, el semáforo y WhatsApp lo dicen una vez.
  assert.equal(clausula(c, "chulucanas", con490()).doubt, "Falta el mapa por distrito del aviso de lluvias N.° 490: el nivel puede ser mayor.");
  assert.ok(llamar(c, "rainRowText(P, DATA)", "chulucanas", con490()).endsWith("Falta el mapa por distrito del aviso de lluvias N.° 490: el nivel puede ser mayor."));
  assert.ok(llamar(c, "placeShareText(P, DATA)", "chulucanas", con490()).includes("el nivel puede ser mayor"));
  // Un aviso sin mapa que empieza mañana: el semáforo y WhatsApp lo nombran.
  const data = con490();
  data.weather_warnings.find((w) => w.number === 490).start = "domingo, 29 de noviembre de 2026 a las 00:00 horas";
  assert.ok(llamar(c, "rainRowText(P, DATA)", "paita", data).includes("El aviso de lluvias N.° 490 no trae mapa por distrito: no se sabe si incluye Paita."));
  assert.ok(llamar(c, "placeShareText(P, DATA)", "paita", data).includes("• El aviso de lluvias N.° 490 no trae mapa por distrito: no se sabe si incluye Paita."));
});

test("mapa del tablero: un distrito sin color es «no se sabe» si falta un mapa o si la consulta por punto no coincide", () => {
  const c = pagina();
  const hoy = (data, name) => JSON.parse(sin(c.with({ DATA: data, F: { properties: { name, ubigeo: "x" } } },
    "JSON.stringify(districtToday(DATA, districtLevels(DATA), F))")));
  // El aviso 486 da el punto de Sullana y el mapa no lo marca.
  const punto = hoy(datos(AREAS, [...PUNTOS, "Bajo Chira (Sullana)"]), "SULLANA");
  assert.equal(punto.kind, "unknown");
  assert.equal(punto.text, "SENAMHI da el aviso N.° 486 como vigente en el distrito, pero su mapa por distrito no lo marca: no se sabe.");
  assert.equal(hoy(datos([]), "PAITA").kind, "unknown");
  assert.equal(hoy(datos(), "PAITA").kind, "none");
  // Con nivel y otro aviso de hoy sin mapa.
  const nivel4 = JSON.parse(sin(c.with({ DATA: con490(), F: { properties: { name: "CHULUCANAS", ubigeo: place("chulucanas").ubigeo } } },
    "JSON.stringify(districtToday(DATA, districtLevels(DATA), F))")));
  assert.equal(nivel4.text, "Nivel 4 (extremo) en la mayor parte del distrito. Falta el mapa por distrito del aviso de lluvias N.° 490: el nivel puede ser mayor.");
});

test("Enter abre el lugar más parecido a lo escrito, no el primero de la lista", () => {
  const c = pagina();
  const abre = (text, prov = "") => c.with({ F: { text, prov } }, "(bestMatch(F) || {}).id || null");
  assert.equal(abre("La Unión"), "la-union");
  assert.equal(abre("cura mori"), "cura-mori");
  assert.equal(abre("bellavista", "Sullana"), "bellavista");
  assert.equal(abre("bellavista", "Paita"), null);
  assert.equal(abre(""), null);
});

test("lluvia de 7 días: termina el mismo día que «Lluvia en su zona» aunque el archivo esté atrasado", () => {
  const c = pagina();
  const data = datos();
  data.rain_day = { date: "2026-11-27", stations: [{ code: "105063", name: "SAN MIGUEL", value_mm: 22 }] };
  const archivo = { days: ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25"].map((date) => ({ date, stations: { "105063": 1 } })) };
  const html = sin(c.with({ P: place("catacaos"), A: archivo, DATA: data }, "weekHtml(P, A, DATA)"));
  assert.ok(html.includes("<small>27</small>") && !html.includes("<small>20</small>"), html);
  assert.ok(html.includes("27 nov, 22,0 mm") && html.includes("26 nov, sin dato"), html);
});
