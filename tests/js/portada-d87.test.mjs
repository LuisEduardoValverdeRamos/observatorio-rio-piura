// D87: el panel de la portada y la ficha de la estación, más cortos. «Situación a las HH:MM»; la nota de la fila de un
// río (el umbral, aguas arriba); la fila de las lluvias (desde «Hoy», la coletilla solo cuando hace falta y la lluvia
// medida solo si es fuerte); la escala en una línea por hecho; «Qué hacer» con los cuatro teléfonos. Con el latest.json
// de prueba (28-nov-2026, 16:36 en Lima: Simón Rodríguez en rojo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixture } from "./cargar.mjs";
import { cargarPortada } from "./dom-juguete.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const BASE = fixture();
const AHORA = Date.parse(BASE.generated_at_utc) + 10 * 60e3;
const sp = (t) => String(t).replace(/[  ]/g, " ");
const dia = (levels) => ({ date: "2026-11-28", warnings: [{ number: 486, title: "PRECIPITACIONES", level: 4 }], places: {}, pending: [],
  districts: Object.fromEntries(Object.entries(levels).map(([u, level]) => [u, { level, share: 1 }])) });
function datos({ lluvia = null, rain = [] } = {}) {
  const d = structuredClone(BASE);
  d.rain_warning_areas = lluvia ? [dia(lluvia)] : [];
  d.rain_now = rain;
  return d;
}
const est = (name, district, mm, hora = "16:00") => ({ code: name, name, district, zone: null, time_local: `2026-11-28T${hora}:00-05:00`,
  last_hour_mm: mm, sum_24h_mm: mm, hours_24h: 24, quality: "ok", series_24h: [] });

test("el título: «Situación a las HH:MM» y el día al costado", () => {
  const c = cargarPortada({ ahora: AHORA });
  c.with({ data: datos() }, "renderHeadline(data)");
  assert.equal(c.run("state.headline"), '<span class="hl-main">Situación a las 16:36</span> <span class="hl-time">sáb 28 nov · hora de Perú</span>');
  assert.equal(c.run('situationTime("2026-12-25T23:21:00Z").when'), "vie 25 dic · hora de Perú");
  // Pasada la medianoche de Lima, el día de Lima (no el UTC).
  assert.equal(c.run('situationTime("2026-12-26T04:30:00Z").when'), "vie 25 dic · hora de Perú");
});

// D88: las notas van tras su etiqueta («Umbral:», «Aguas arriba:»), sin mayúscula ni punto al final.
test("la nota del río: el umbral siguiente o «sobre el rojo», y aguas arriba con caudal y tendencia o «sin dato de»", () => {
  const c = cargarPortada({ ahora: AHORA });
  const d = datos();
  c.with({ data: d }, "state.data = data");
  const s = (code) => `data.stations.find((x) => x.code === "${code}")`;
  assert.equal(sp(c.with({ data: d }, `thresholdNote(${s("47E0B1DE")}, data)`)), "sobre el rojo, 1 300 m³/s");
  assert.match(sp(c.with({ data: d }, `thresholdNote(${s("210503")}, data)`)), /^el amarillo empieza en 900 m³\/s$/);
  const by = "Object.fromEntries(data.stations.map((x) => [x.code, x]))";
  // En la copia de prueba pasó una crecida por las dos: eso es agua en camino y va la oración de llegada.
  assert.match(sp(c.with({ data: d }, `upstreamNote(${by}, data)`)), /^por Puente Ñácara pasó una crecida hace \d+ h/);
  // Sin crecida ni subida: la lista, con caudal y tendencia.
  for (const code of ["47E0415A", "47E0522C"]) Object.assign(d.stations.find((x) => x.code === code), { peak_72h: null, status: "normal", trend: { ...d.stations.find((x) => x.code === code).trend, label: "estable" } });
  const note = sp(c.with({ data: d }, `state.data = data; upstreamNote(${by}, data)`));
  assert.match(note, /^Puente Ñácara, [\d ]+ m³\/s(, \S+)?; (sin dato de Tambogrande|Tambogrande, [\d ]+ m³\/s.*)$/);
  // Sin dato al día de Ñácara: «sin dato de Puente Ñácara».
  const viejo = structuredClone(d);
  viejo.stations.find((x) => x.code === "47E0415A").time_local = "2026-11-27T08:00:00-05:00";
  assert.match(sp(c.with({ data: viejo }, `state.data = data; upstreamNote(${by}, data)`)), /sin dato de Puente Ñácara/);
});

test("la fila de las lluvias: «Hoy:»; «En la ciudad:» solo con nivel 3 o 4 y el río normal; «Ahora:» si pasa de 10 mm", () => {
  const c = cargarPortada({ ahora: AHORA });
  // D88: una línea por dato, con su etiqueta.
  const fila = (d) => sp(c.with({ data: d }, "state.data = data; notesHtml(rainLines(data))").replace(/<\/li><li>/g, " | ").replace(/<[^>]+>/g, ""));
  const tail = "En la ciudad: la lluvia puede inundar calles aunque el río esté normal";
  // Nivel 2: sin la línea de las calles.
  assert.equal(fila(datos({ lluvia: { 200101: 2 } })), "Hoy: aviso en 1 de los 65 distritos de Piura, nivel 2 (moderado); rige hasta el 29 nov");
  // Nivel 3 con la ciudad normal y al día: con la coletilla.
  assert.ok(fila(datos({ lluvia: { 200101: 3 } })).endsWith(tail));
  // Nivel 4 con la ciudad en amarillo: sin ella.
  const amarillo = datos({ lluvia: { 200101: 4 } });
  amarillo.stations.find((x) => x.code === "210503").status = "amarillo";
  assert.ok(!fila(amarillo).includes(tail));
  // La lluvia medida: solo si alguna estación con dato reciente pasó de 10 mm en la última hora.
  assert.ok(!fila(datos({ lluvia: { 200101: 2 }, rain: [est("Piura", "Castilla", 10)] })).includes("Ahora:"));
  assert.ok(fila(datos({ lluvia: { 200101: 2 }, rain: [est("Hacienda Bigote", "San Juan de Bigote", 21.2), est("Piura", "Castilla", 12)] }))
    .endsWith(" | Ahora: llueve fuerte, 21,2 mm en una hora en Hacienda Bigote, San Juan de Bigote (16:00)"));
  // Un dato de más de 3 horas no cuenta.
  assert.ok(!fila(datos({ lluvia: { 200101: 2 }, rain: [est("Chulucanas", "Chulucanas", 30, "12:00")] })).includes("Ahora:"));
});

test("con un río en naranja o rojo, su fila lleva la línea de INDECI, sin comillas; en amarillo, no", () => {
  const c = cargarPortada({ ahora: AHORA });
  const d = datos();
  const chira = c.with({ data: d }, "state.data = data; frontRowsHtml(data)").split('<div class="hl-srow')[1];
  assert.match(chira, /<p class="hl-act">.*No cruce el río ni las quebradas crecidas, a pie ni en vehículo \(INDECI\)\. <a href="que-hacer\.html#rio-crecido">Qué hacer<\/a>/);
  assert.doesNotMatch(chira, /«|»/);
  // Revisión: con la lista de avisos sin confirmar, el aviso de la fila lo dice; cada botón dice de qué estación es.
  assert.match(chira, /<span class="sr-only"> de Pte\. Simón Rodríguez<\/span>|<span class="sr-only"> de [^<]+<\/span>/);
  const held = datos();
  const st = held.stations.find((x) => x.code === "47E0B1DE");
  held.hydro_warnings = [{ number: 1964, level: "rojo", station: st.name, river: "Chira", danger: "Probable desborde del río.", status: "Vigente" }];
  held.hydro_warnings_unconfirmed = true;
  held.hydro_warnings_confirmed_utc = "2026-11-28T15:00:00Z";
  const row = c.with({ data: held }, "state.data = data; frontRowsHtml(data)").split('<div class="hl-srow')[1];
  // D88: en su propia línea, «Sin confirmar:».
  const said = c.with({ data: held }, "heldSince(data, 'hydro') ? esc(noDot(lowerFirst(heldText(data, 'hydro', true)))) : ''");
  if (said && c.with({ data: held }, "!!warningFor(data.stations.find((x) => x.code === '47E0B1DE'), data)")) assert.ok(sp(row).includes(`<li><span class="hl-lab">Sin confirmar:</span> ${sp(said)}</li>`), row);
  const amarillo = datos();
  amarillo.stations.find((x) => x.code === "47E0B1DE").status = "amarillo";
  assert.doesNotMatch(c.with({ data: amarillo }, "state.data = data; frontRowsHtml(data)"), /INDECI/);
});

test("la escala: una línea por hecho con el resultado de etiqueta, sin relato ni fuentes; el umbral con «Aviso … vigente»", () => {
  const c = cargarPortada({ ahora: AHORA });
  const area = { id: "ciudad", filas: [
    { caudal: 3468, anio: 2017, tipo: "impacto", resultado: "Desborde", resumen: "El río se desbordó hacia las 06:00.", relato: "RELATO LARGO", fuentes: [{ texto: "FUENTE" }], confianza: "documentado", donde_se_midio: "Sánchez Cerro" },
    { caudal: 1664, anio: 2023, tipo: "sin_desborde", resultado: "Sin desborde", resumen: "No se desbordó.", relato: "OTRO RELATO", fuentes: [], confianza: "documentado", donde_se_midio: "Eguiguren" },
  ] };
  const d = datos();
  const chira = d.stations.find((x) => x.code === "47E0B1DE");
  d.hydro_warnings = [{ number: 1964, level: "rojo", station: chira.name, river: "Chira", danger: "Probable desborde del río.", status: "Vigente" }];
  const html = c.with({ data: d, area }, `state.data = data; ladderHtml(data.stations.find((x) => x.code === "210503"), data, area)`);
  assert.match(html, /<p class="b">2017 · Qué pasó <span class="res bad">Desborde<\/span><\/p><p class="t12 muted">El río se desbordó hacia las 06:00\.<\/p>/);
  // «Sin desborde» es el tipo del hecho: sin etiqueta repetida.
  assert.match(html, /<p class="b">2023 · Sin desborde<\/p>/);
  assert.doesNotMatch(html, /RELATO|FUENTE|Fuente:|Confianza/);
  assert.match(html, /UMBRAL AMARILLO<\/span><\/div>|Umbral amarillo/i);
  const rojo = c.with({ data: d }, `state.data = data; ladderHtml(data.stations.find((x) => x.code === "47E0B1DE"), data, null)`);
  if (c.with({ data: d }, `!!warningFor(data.stations.find((x) => x.code === "47E0B1DE"), data)`)) assert.match(rojo, /Aviso de SENAMHI N\.° 1964 vigente\./);
});

test("la ficha: «Qué hacer» con una oración, los cuatro teléfonos y el enlace; sin «Compartir el boletín»", () => {
  const c = cargarPortada({ ahora: AHORA });
  const d = datos();
  d.contacts = [{ number: "115", label: "Defensa Civil" }, { number: "116", label: "Bomberos" }, { number: "105", label: "Policía Nacional" },
    { number: "106", label: "SAMU (urgencias médicas)" }, { number: "113", label: "Salud" }];
  const html = c.with({ data: d }, `state.data = data; stationHtml(data.stations.find((x) => x.code === "210503"), data)`);
  const phones = [...html.matchAll(/<li><a href="tel:(\d+)"><b class="num">\d+<\/b> ([^<]+)<\/a><\/li>/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(phones, ["115 Defensa Civil", "116 Bomberos", "105 Policía", "106 SAMU"]);
  assert.match(html, /<a href="que-hacer\.html">Qué hacer y teléfonos<\/a>/);
  assert.doesNotMatch(html, /Compartir el boletín|data-share|blockquote/);
});

test("index.html: el recuadro de estaciones sin dato solo para Eguiguren y Simón Rodríguez; sin el recuadro de recomendaciones", () => {
  const index = leer("index.html");
  assert.match(index, /<div class="banner banner-st" id="stale-st" role="status" data-stations="210503 47E0B1DE" hidden><\/div>/);
  assert.ok(!index.includes('id="todo-now"'));
  const js = leer("js/principal.js");
  assert.doesNotMatch(js, /actionsNowHtml|riverCard|class="quick"|bajo-row/);
});
