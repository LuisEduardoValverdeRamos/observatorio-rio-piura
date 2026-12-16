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
// Chulucanas en nivel 4 en el 79 % del distrito hoy y mañana; Catacaos en 3 hoy y en 2 mañana; Narihualá, en su punto.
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

test("veredicto: la ciudad y el Bajo Piura usan el de Bajo Piura, con el aviso de su distrito en negrita", () => {
  const c = pagina();
  const v = llamar(c, "placeVerdict(P, DATA)", "catacaos", datos());
  assert.ok(v.startsWith("Hacia el Bajo Piura: por Puente Ñácara pasó una crecida hace 36 h"), v);
  assert.ok(v.endsWith(" <strong>Además, hoy rige un aviso de lluvias de nivel fuerte.</strong>"), v);
  // El distrito de Piura no está en el aviso: el veredicto no dice nada de lluvias.
  assert.ok(!llamar(c, "placeVerdict(P, DATA)", "piura", datos()).includes("lluvias"));
});

test("veredicto: los demás, el estado de su estación y el aviso de su distrito, con la fracción", () => {
  const c = pagina();
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "chulucanas", datos()),
    "El río Piura en Puente Ñácara: <strong>normal</strong>, 200 m³/s, bajando. "
    + "<strong>Rige un aviso de lluvias de nivel extremo en el 79 % del distrito hasta el 29 nov.</strong>");
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "sullana", datos()),
    "El río Chira en Pte. Simón Rodríguez: <strong>rojo</strong>, 1 770 m³/s, bajando.");
  // Paita no tiene estación de río de referencia (places.json): lo dice, sin inventar una.
  assert.equal(llamar(c, "placeVerdict(P, DATA)", "paita", datos()), "El observatorio no tiene una estación de río de referencia para Paita.");
});

test("aviso de lluvias: hoy solo, hasta un día, o solo los días que vienen", () => {
  const c = pagina();
  assert.equal(clausula(c, "catacaos", datos()).sure, "hoy rige un aviso de lluvias de nivel fuerte");
  assert.equal(clausula(c, "chulucanas", datos()).sure, "rige un aviso de lluvias de nivel extremo en el 79 % del distrito hasta el 29 nov");
  const futuro = [dia("2026-11-29", nivel("sullana", 3)), dia("2026-11-30", nivel("sullana", 3))];
  assert.equal(clausula(c, "sullana", datos(futuro)).sure, "SENAMHI tiene un aviso de lluvias de nivel fuerte del 29 nov al 30 nov");
  assert.equal(clausula(c, "sullana", datos(futuro.slice(0, 1))).sure, "SENAMHI tiene un aviso de lluvias de nivel fuerte para el 29 nov");
  // Un día que ya pasó no cuenta: el aviso queda como uno sin mapa por distrito para hoy.
  assert.equal(clausula(c, "sullana", datos([dia("2026-11-27", nivel("sullana", 4))])).sure, "");
});

test("aviso de lluvias: lo que no se sabe va aparte, nunca como «no hay aviso»", () => {
  const c = pagina();
  // latest.json anterior a D61 (sin rain_warning_areas) con un aviso de lluvias vigente.
  assert.deepEqual(clausula(c, "catacaos", datos(null)),
    { sure: "", doubt: "Rige un aviso de lluvias de SENAMHI; estos datos todavía no dicen si incluye Catacaos." });
  assert.ok(llamar(c, "placeRainHtml(P, DATA)", "catacaos", datos(null))
    .includes("estos datos todavía no traen el aviso de lluvias por distrito: no se sabe si incluye Catacaos."));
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
  assert.equal(texto("chulucanas", { level: 4, share: 0.79, pending: [] }), "nivel 4 (extremo) en el 79 % del distrito");
  assert.equal(texto("catacaos", { level: 3, share: 1, pending: [] }), "nivel 3 (fuerte)");
  assert.equal(texto("narihuala", { level: 2, share: null, pending: [] }), "nivel 2 (moderado) en Narihualá");
  assert.equal(texto("catacaos", { level: 0, share: null, pending: [486] }), "falta el mapa del aviso N.° 486");
  assert.equal(texto("catacaos", { level: 0, share: null, pending: [] }), "el aviso no incluye Catacaos");
});

test("tarjeta de avisos: hoy, los días que vienen y cómo se calcula, con el color del nivel", () => {
  const c = pagina();
  const html = llamar(c, "placeRainHtml(P, DATA)", "chulucanas", datos());
  assert.ok(html.startsWith('<div class="notice rain-rojo">'), html);
  assert.ok(html.includes("<strong>Lluvias, hoy: nivel 4 (extremo) en el 79 % del distrito.</strong>"));
  assert.ok(html.includes("Después: 29 nov, nivel 4 (extremo) en el 79 % del distrito."));
  assert.ok(html.includes("El nivel del distrito es el más alto que cubre al menos el 1 % de su área: cálculo del observatorio con el mapa de SENAMHI (aviso N.° 486)."));
  const cp = llamar(c, "placeRainHtml(P, DATA)", "narihuala", datos());
  assert.ok(cp.includes("El nivel es el del punto de Narihualá"));
  // Sin el distrito en el aviso de hoy: lo dice, sin color de nivel.
  const fuera = llamar(c, "placeRainHtml(P, DATA)", "sullana", datos([dia("2026-11-28", nivel("catacaos", 3))]));
  assert.ok(fuera.startsWith("<p><strong>Lluvias, hoy:</strong> el aviso de SENAMHI no incluye Sullana.</p>"), fuera);
});

test("texto para compartir: veredicto, estación, aguas arriba, aviso y enlace a la vista del lugar", () => {
  const c = pagina();
  const t = crudo(c, "placeShareText(P, DATA)", "chulucanas", datos());
  assert.deepEqual(t.split("\n"), [
    "*🌊 Chulucanas* · 28 nov, 16:36",
    "*El río Piura en Puente Ñácara: normal, 200 m³/s, bajando. Rige un aviso de lluvias de nivel extremo en el 79 % del distrito hasta el 29 nov.*",
    "• Puente Ñácara: 200 m³/s — NORMAL, bajando. La estación está en Chulucanas.",
    "• Aguas arriba: San Pedro 7 m³/s (normal); Hacienda Barrios 10 m³/s (normal); Salitral 1,30 m (normal)",
    "• Aviso de lluvias de SENAMHI para Chulucanas: hoy, nivel 4 (extremo) en el 79 % del distrito; 29 nov, nivel 4 (extremo) en el 79 % del distrito",
    "",
    "☎️ 115 Defensa Civil · 116 Bomberos · 105 Policía · 106 SAMU",
    "Datos de SENAMHI, provisionales. No es una fuente de alerta oficial.",
    "http://127.0.0.1/mi-zona.html#lugar=chulucanas",
  ]);
  assert.ok(!/[\u00a0\u202f]/.test(t), "sin espacios duros: WhatsApp los muestra raros al copiar");
  // En un centro poblado, la línea del aviso no repite el nombre.
  assert.ok(llamar(c, "placeShareText(P, DATA)", "narihuala", datos())
    .includes("• Aviso de lluvias de SENAMHI para Narihualá: hoy, nivel 3 (fuerte); 29 nov, nivel 2 (moderado)\n"));
  // Con la dirección pública del proyecto, el enlace va ahí.
  const pub = { ...datos(), project: { public_url: "https://ejemplo.github.io/observatorio" } };
  assert.ok(llamar(c, "placeShareText(P, DATA)", "sullana", pub).endsWith("\nhttps://ejemplo.github.io/observatorio/mi-zona.html#lugar=sullana"));
});

test("texto para compartir con la estación sin dato reciente: el color una sola vez y en minúscula", () => {
  const c = pagina();
  const data = datos();
  const st = data.stations.find((s) => s.code === "47E0B1DE");
  Object.assign(st, { status: "amarillo", time_local: "2026-11-28T08:00:00-05:00", value: 689 });
  const linea = llamar(c, "placeShareText(P, DATA)", "sullana", data).split("\n")[2];
  assert.equal(linea, "• Pte. Simón Rodríguez: sin dato reciente; el último, 689 m³/s (amarillo), es del 28 nov, 08:00. "
    + "Sullana queda aguas arriba de esta estación: el agua pasa por Sullana antes de que la mida Pte. Simón Rodríguez, en Amotape.");
  st.status = "normal";
  assert.ok(llamar(c, "placeShareText(P, DATA)", "sullana", data).includes("• Pte. Simón Rodríguez: sin dato reciente; el último, 689 m³/s, es del 28 nov, 08:00."));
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
  assert.ok(llamar(c, "rainCardHtml(P, DATA)", "piura", data).includes("Ayer, 27 nov: 12,4 mm en Miraflores, a 2,7 km de Piura."));
});

test("veredicto de la ciudad: si el río en la ciudad está en color, va primero", () => {
  const c = pagina();
  const data = datos();
  Object.assign(data.stations.find((s) => s.code === "210503"), { status: "amarillo", value: 1000 });
  const v = llamar(c, "placeVerdict(P, DATA)", "piura", data);
  assert.ok(v.startsWith("El río Piura en Puente Eguiguren: <strong>amarillo</strong>, 1 000 m³/s, estable. Hacia el Bajo Piura:"), v);
  // Con el río normal, no se agrega.
  assert.ok(llamar(c, "placeVerdict(P, DATA)", "piura", datos()).startsWith("Hacia el Bajo Piura:"));
});

test("veredicto: un nivel mayor en los días que vienen también se dice", () => {
  const c = pagina();
  const areas = [dia("2026-11-28", nivel("catacaos", 2)), dia("2026-11-29", nivel("catacaos", 4))];
  assert.equal(clausula(c, "catacaos", datos(areas)).sure, "hoy rige un aviso de lluvias de nivel moderado; el 29 nov, de nivel extremo");
});

test("centro poblado fuera del aviso: dice que el aviso cubre parte de su distrito", () => {
  const c = pagina();
  // Pedregal Grande queda fuera del polígono; Catacaos, en nivel 4 en el 60 %.
  const areas = [dia("2026-11-28", nivel("catacaos", 4, 0.6), {})];
  const cl = clausula(c, "pedregal-grande", datos(areas));
  assert.equal(cl.sure, "");
  assert.equal(cl.doubt, "El aviso no incluye el punto de Pedregal Grande, pero sí el 60 % del distrito de Catacaos, con nivel 4 (extremo).");
  assert.ok(llamar(c, "placeRainHtml(P, DATA)", "pedregal-grande", datos(areas))
    .includes("<strong>Lluvias, hoy:</strong> el aviso no incluye el punto de Pedregal Grande, pero sí el 60 % del distrito de Catacaos, con nivel 4 (extremo)."));
  assert.ok(llamar(c, "placeShareText(P, DATA)", "pedregal-grande", datos(areas))
    .includes("• Aviso de lluvias de SENAMHI para Pedregal Grande: hoy, el aviso no incluye el punto de Pedregal Grande, pero sí el 60 % del distrito de Catacaos"));
});

test("si la consulta por punto da el aviso en el distrito y el mapa no, no dice «no incluye»", () => {
  const c = pagina();
  // El aviso 486 vigente en el punto de Sullana, pero el mapa de hoy (AREAS) no marca Sullana.
  const data = datos(AREAS, [...PUNTOS, "Bajo Chira (Sullana)"]);
  assert.deepEqual(clausula(c, "sullana", data), {
    sure: "", doubt: "SENAMHI da el aviso de lluvias N.° 486 como vigente en Sullana, pero su mapa por distrito no marca Sullana: vea Avisos.",
  });
  const card = llamar(c, "placeRainHtml(P, DATA)", "sullana", data);
  assert.ok(card.includes("SENAMHI da el aviso N.° 486 como vigente en Sullana, pero su mapa por distrito no marca Sullana: no se sabe con certeza."), card);
  assert.ok(!card.includes("hoy:</strong> el aviso de SENAMHI no incluye"));
});

test("un aviso que rige hoy sin mapa de hoy: «no se sabe», en la tarjeta y una sola vez en WhatsApp", () => {
  const c = pagina();
  // Solo el mapa de mañana (el día de sus mapas pudo venir corrido).
  const areas = [dia("2026-11-29", nivel("catacaos", 2))];
  const card = llamar(c, "placeRainHtml(P, DATA)", "catacaos", datos(areas));
  assert.ok(card.includes("<strong>Lluvias, hoy:</strong> rige el aviso N.° 486, pero sin mapa por distrito para hoy: no se sabe si incluye Catacaos."), card);
  assert.ok(!card.includes("SENAMHI no tiene un aviso"));
  const t = llamar(c, "placeShareText(P, DATA)", "catacaos", datos(null));
  assert.equal(t.split("no se sabe").length - 1 + t.split("todavía no dicen").length - 1, 1, t);
  // Sin ningún aviso de lluvias que cubra hoy, sí: SENAMHI no tiene uno.
  const data = datos([]);
  data.weather_warnings = data.weather_warnings.filter((w) => w.number !== 486);
  assert.ok(llamar(c, "placeRainHtml(P, DATA)", "catacaos", data).includes("SENAMHI no tiene un aviso de lluvias por distrito para hoy en Piura."));
});

test("si la estación de referencia no vino en los datos, no dice que no la tiene", () => {
  const c = pagina();
  const data = datos();
  data.stations = data.stations.filter((s) => s.code !== "47E0415A");
  assert.ok(llamar(c, "placeVerdict(P, DATA)", "chulucanas", data).startsWith("Esta actualización no trae el dato de la estación de río de referencia de Chulucanas."));
});

test("capa de distritos de la portada: sin color no es «sin aviso» si falta un mapa", async () => {
  const { cargarPortada } = await import("./dom-juguete.mjs");
  const c = cargarPortada({ ahora: AHORA });
  const capa = (data) => JSON.parse(sin(c.with({ DATA: data }, "JSON.stringify(districtLevels(DATA))")));
  // Mapa de hoy pendiente.
  const pend = capa(datos([dia("2026-11-28", {}, {}, [486])]));
  assert.deepEqual(pend.unknown, [486]);
  assert.equal(pend.text, "No se sabe todavía qué distritos incluye el aviso de lluvias N.° 486 de hoy: falta su mapa por distrito.");
  // latest.json anterior a D61.
  assert.equal(capa(datos(null)).text, "Estos datos todavía no traen el aviso de lluvias por distrito: no se sabe qué distritos incluye el aviso N.° 486.");
  // Con niveles: cuántos distritos de cada nivel.
  assert.equal(capa(datos()).text, "Hoy, aviso de lluvias de SENAMHI: nivel 4 (extremo) en 1 distrito y nivel 3 (fuerte) en 1 distrito (cálculo del observatorio).");
  const ficha = (state) => sin(c.with({ S: state }, "Object.assign(map.dist, S); districtTipLevel('200101')"));
  assert.equal(ficha({ levels: {}, unknown: [486], computed: true }), "Lluvia, hoy: no se sabe si el aviso N.° 486 incluye este distrito (falta su mapa por distrito).");
  assert.equal(ficha({ levels: {}, unknown: [], computed: true }), "Lluvia, hoy: el aviso de lluvias de SENAMHI no incluye este distrito.");
  assert.equal(ficha({ levels: { 200101: { level: 4, share: 0.79 } }, unknown: [], computed: true }), "Lluvia, hoy: nivel 4 (extremo) en el 79 % del distrito.");
});
