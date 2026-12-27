// D88: la nota de cada fila de la portada, una lista sin viñetas con un dato por línea y su etiqueta en seminegrita al
// inicio, hasta cuatro líneas; la base de la estimación de llegada, solo dentro de «Cómo se estima la llegada»
// (cerrado); el boletín, WhatsApp y la imagen siguen con la oración larga de bajoSummary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./cargar.mjs";
import { cargarPortada } from "./dom-juguete.mjs";
import { BASE_LLEGADA, ESCENARIOS, T } from "./escenarios-titular.mjs";

const BASE = fixture();
const AHORA = Date.parse(BASE.generated_at_utc) + 10 * 60e3;
const sp = (t) => String(t).replace(/[  ]/g, " ");
const filas = (html) => html.split('<div class="hl-srow').slice(1);
const etiquetas = (fila) => [...fila.matchAll(/<li><span class="hl-lab">([^<]+)<\/span> /g)].map((m) => m[1]);

test("ninguna fila tiene más de cuatro líneas de datos, en todos los escenarios del titular", () => {
  for (const [nombre, armar] of ESCENARIOS) {
    const data = armar();
    const c = cargarPortada({ ahora: T });
    for (const fila of filas(c.with({ data }, "state.data = data; frontRowsHtml(data)"))) {
      assert.ok((fila.match(/<li>/g) || []).length <= 4, `${nombre}: ${fila.slice(0, 200)}`);
    }
  }
});

test("con todo lo que puede decir una fila: hasta cuatro líneas y unos seis renglones; salen «Bajo Piura» y después «Umbral», nunca el aviso ni «Aguas arriba»", () => {
  const c = cargarPortada({ ahora: AHORA });
  const d = structuredClone(BASE);
  const city = d.stations.find((s) => s.code === "210503");
  const chira = d.stations.find((s) => s.code === "47E0B1DE");
  // Eguiguren en amarillo con su aviso, la lista de avisos sin confirmar y el dato quieto; el Chira en rojo, igual.
  Object.assign(city, { status: "amarillo", flat_hours: 6, flat_range: [950, 952] });
  Object.assign(chira, { flat_hours: 5, flat_range: [1400, 1401] });
  d.hydro_warnings = [
    { number: 1990, level: "amarillo", station: city.name, river: "Piura", danger: "Incremento del caudal. Tome precauciones.", status: "Vigente" },
    { number: 1964, level: "rojo", station: chira.name, river: "Chira", danger: "Probable desborde del río.", status: "Vigente" },
  ];
  d.hydro_warnings_unconfirmed = true;
  d.hydro_warnings_confirmed_utc = "2026-11-28T15:00:00Z";
  const html = c.with({ data: d }, "state.data = data; frontRowsHtml(data)");
  const [rojo, piura] = filas(html);
  // La nota del dato quieto es larga: con ella no caben el umbral ni la línea del Bajo Piura.
  assert.deepEqual(etiquetas(rojo), ["Aviso de SENAMHI:", "Sin confirmar:", "Dato de SENAMHI:"]);
  assert.deepEqual(etiquetas(piura), ["Aviso de SENAMHI:", "Sin confirmar:", "Dato de SENAMHI:", "Aguas arriba:"]);
  // Sin el dato quieto, el umbral vuelve.
  delete city.flat_hours;
  delete chira.flat_hours;
  assert.deepEqual(etiquetas(filas(c.with({ data: d }, "state.data = data; frontRowsHtml(data)"))[0]), ["Umbral:", "Aviso de SENAMHI:", "Sin confirmar:"]);
  city.flat_hours = 6;
  chira.flat_hours = 5;
  // D103: el número enlaza a la lista oficial de avisos hidrológicos de SENAMHI.
  assert.match(rojo, /<li><span class="hl-lab">Aviso de SENAMHI:<\/span> <a href="https:\/\/observatorio\.senamhi\.gob\.pe\/gestion-riesgo-desastres\/avisos-hidrologicos" rel="noopener">N\.° 1964<span class="sr-only">[^<]+<\/span><\/a>, probable desborde del río<\/li>/);
  assert.match(sp(rojo), /<li><span class="hl-lab">Dato de SENAMHI:<\/span> casi no cambia desde [^<]+ \(5 h, entre 1 400,0 y 1 401,0 m³\/s\)\. /);
  // El enlace a Bajo Piura queda aunque su línea salga (D94: al grupo Bajo Piura de Mi zona).
  assert.match(piura, /<a href="mi-zona\.html#grupo=bajo-piura">Ver Bajo Piura<\/a>/);
  // Sin aviso que lo confirme, «Sin aviso:» corto (la oración larga queda en la ficha), con la hora de la consulta.
  d.hydro_warnings = [];
  d.hydro_warnings_unconfirmed = false;
  const sin = filas(c.with({ data: d }, "state.data = data; frontRowsHtml(data)"))[0];
  assert.match(sin, /<li><span class="hl-lab">Sin aviso:<\/span> SENAMHI no tenía uno vigente para esta estación a las \d\d:\d\d\. <a href="[^"]+" rel="noopener">Ver avisos<\/a><\/li>/);
  // Con un aviso vigente de nivel menor que el dato: una sola línea, con el número una vez.
  d.hydro_warnings = [{ number: 1880, level: "naranja", station: chira.name, river: "Chira", danger: "Incremento del caudal.", status: "Vigente" }];
  const menor = filas(c.with({ data: d }, "state.data = data; frontRowsHtml(data)"))[0];
  assert.match(menor, /<li><span class="hl-lab">Aviso de SENAMHI:<\/span> <a href="[^"]+" rel="noopener">N\.° 1880<span class="sr-only">[^<]+<\/span><\/a> \(naranja, menor que el dato\), incremento del caudal<\/li>/);
  assert.equal(menor.split("1880").length - 1, 1);
  assert.doesNotMatch(menor, /Sin aviso:/);
});

test("el orden de un río: Umbral, Aviso, Aguas arriba (solo el Piura) y Bajo Piura; el Chira «no pasa por ahí»", () => {
  const c = cargarPortada({ ahora: AHORA });
  const d = structuredClone(BASE);
  for (const code of ["47E0415A", "47E0522C"]) Object.assign(d.stations.find((x) => x.code === code), { peak_72h: null, status: "normal", trend: { ...d.stations.find((x) => x.code === code).trend, label: "estable" } });
  const [chira, piura] = filas(c.with({ data: d }, "state.data = data; frontRowsHtml(data)"));
  assert.deepEqual(etiquetas(piura), ["Umbral:", "Aguas arriba:", "Bajo Piura:"]);
  assert.match(sp(piura), /<li><span class="hl-lab">Aguas arriba:<\/span> Puente Ñácara, [\d ]+ m³\/s, estable; [^<]+<\/li>/);
  assert.match(piura, /<li><span class="hl-lab">Bajo Piura:<\/span> no tiene estación; se guía por este dato<\/li>/);
  assert.deepEqual(etiquetas(chira).slice(-1), ["Bajo Piura:"]);
  assert.match(chira, /<li><span class="hl-lab">Bajo Piura:<\/span> el Chira no pasa por ahí<\/li>/);
});

test("la base de la llegada no aparece fuera de «Cómo se estima la llegada», en ningún escenario; el boletín la conserva", () => {
  const bases = Object.values(BASE_LLEGADA);
  for (const [nombre, armar] of ESCENARIOS) {
    const data = armar();
    const c = cargarPortada({ ahora: T });
    const html = c.with({ data }, "state.data = data; frontRowsHtml(data)");
    const fuera = html.replace(/<details class="fold hl-basis">.*?<\/details>/g, "");
    for (const b of bases) assert.ok(!fuera.includes(b), `${nombre}: la base fuera del plegable`);
    // El plegable va cerrado y solo con ventana de llegada.
    const moving = c.with({ data }, "['47E0415A', '47E0522C'].some((k) => { const s = data.stations.find((x) => x.code === k); return s && arrival(s, data).moving; })");
    const conBase = c.with({ data }, "data.stations.some((s) => ['47E0415A', '47E0522C'].includes(s.code) && (s.downstream || []).some((l) => l.basis))");
    assert.equal(html.includes('class="fold hl-basis"'), moving && conBase, nombre);
    assert.doesNotMatch(html, /<details class="fold hl-basis" open/);
    // La versión larga de bajoSummary (boletín, WhatsApp, titular) sigue con la base entre paréntesis.
    if (moving && conBase) assert.match(c.with({ data }, "bajoSummary(Object.fromEntries(data.stations.map((s) => [s.code, s])), data)"), /\(estimación del observatorio(?: con el último dato)?: /, nombre);
  }
});

test("un lector de pantalla lee la etiqueta y su dato juntos: los dos en el mismo <li>, sin nada oculto", () => {
  const c = cargarPortada({ ahora: AHORA });
  const html = c.with({ data: structuredClone(BASE) }, "state.data = data; frontRowsHtml(data)");
  const items = [...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]);
  assert.ok(items.length >= 5);
  for (const li of items) assert.match(li, /^<span class="hl-lab">[^<]+:<\/span> \S/);
  assert.doesNotMatch(html.match(/<ul class="hl-notes"[\s\S]*?<\/ul>/g).join(""), /aria-hidden|sr-only/);
  assert.match(html, /<ul class="hl-notes" role="list">/);
});

test("Lluvias: «Ver su distrito» en su propia línea; Quebradas no cambia", () => {
  const c = cargarPortada({ ahora: AHORA });
  const html = c.with({ data: structuredClone(BASE) }, "state.data = data; frontRowsHtml(data)");
  const [lluvias, quebradas] = filas(html).slice(2);
  assert.match(lluvias, /<\/ul><p class="hl-links"><a href="lluvia\.html">Ver su distrito<\/a><\/p><\/div>$/);
  assert.match(quebradas, /<p class="hl-stext">[^<]+ <a href="quebradas\.html">Ver quebradas<\/a><\/p><\/div>$/);
  assert.doesNotMatch(quebradas, /hl-notes/);
});

test("revisión: «Aguas arriba» queda siempre que hay algo que decir, y ningún pedazo de la base sale del plegable", () => {
  const pedazos = Object.values(BASE_LLEGADA).flatMap((b) => b.split(/[;,] /).filter((p) => p.length > 15));
  for (const [nombre, armar] of ESCENARIOS) {
    const data = armar();
    const c = cargarPortada({ ahora: T });
    const html = c.with({ data }, "state.data = data; frontRowsHtml(data)");
    const piura = filas(html).find((r) => r.includes("Río Piura"));
    if (!piura) continue;
    const up = c.with({ data }, "upstreamNote(Object.fromEntries(data.stations.map((s) => [s.code, s])), data)");
    assert.equal(etiquetas(piura).includes("Aguas arriba:"), !!up, nombre);
    const fuera = html.replace(/<details class="fold hl-basis">.*?<\/details>/g, "");
    for (const p of pedazos) assert.ok(!fuera.includes(p), `${nombre}: «${p}» fuera del plegable`);
  }
});

test("revisión: «Ahora:» con el día si el dato es de ayer (pasada la medianoche)", () => {
  // 00:40 del 29 nov en Lima: el dato de las 23:20 del 28 todavía es reciente.
  const c = cargarPortada({ ahora: Date.parse("2026-11-29T05:40:00Z") });
  const d = structuredClone(BASE);
  d.generated_at_utc = "2026-11-29T05:30:00Z";
  d.rain_now = [{ code: "x", name: "Chulucanas", district: "Chulucanas", zone: null, time_local: "2026-11-28T23:20:00-05:00", last_hour_mm: 35.4, quality: "ok", series_24h: [] }];
  assert.equal(sp(c.with({ data: d }, "heavyRainText(data)")), "llueve fuerte, 35,4 mm en una hora en Chulucanas (28 nov, 23:20)");
  d.rain_now[0].time_local = "2026-11-29T00:20:00-05:00";
  assert.equal(sp(c.with({ data: d }, "heavyRainText(data)")), "llueve fuerte, 35,4 mm en una hora en Chulucanas (00:20)");
});
