// D82 (diagnóstico de usabilidad, punto 17): «Ahora en la sierra», arriba de lluvia.html, con la lluvia de la última hora
// de las estaciones automáticas de la sierra (rain_now). La oración es la de la tarjeta de la portada (rainText); debajo,
// estación por estación, los mm y la hora, solo con datos de las últimas 3 horas. Con el reloj del 22-dic-2026, 16:30 en
// Lima.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";

const SITE = new URL("../../site/", import.meta.url);
const AHORA = "2026-12-22T21:30:00Z";
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
// Los mm van con espacio que no se parte («17,5 mm»): las comparaciones lo leen como espacio común.
const sp = (text) => text.replace(/ /g, " ");

const fila = (name, basin, hora, mm) => ({
  code: name, name, basin, time_local: hora ? `2026-12-22T${hora}:00-05:00` : null, last_hour_mm: mm,
  sum_24h_mm: mm, hours_24h: mm === null ? 0 : 12, quality: mm === null ? "missing" : "ok",
});

// Las ocho estaciones de pipeline/config, con lluvia en dos, una con su último dato a las 09:00 (más de 3 horas) y una
// sin ningún dato en 24 horas.
function datos(cambios = {}) {
  return {
    generated_at_utc: "2026-12-22T21:20:09Z",
    stale_after_minutes: 180,
    stations: [],
    rain_now: [
      fila("Chulucanas", "Piura", "15:00", 0),
      fila("Morropón", "Piura", "15:00", 0),
      fila("Canchaque", "Piura", "15:00", 4.2),
      fila("Huarmaca", "Piura", "16:00", 17.5),
      fila("Chalaco", "Piura", "15:00", 0),
      fila("Santo Domingo", "Piura", "16:00", 0),
      fila("Sapillica", "Chira", "09:00", 2),
      fila("Hualcuy (Ayabaca)", "Chira", null, null),
    ],
    ...cambios,
  };
}

function pagina(ahora = AHORA) {
  return cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora });
}

// Las filas de la lista, en texto: [nombre, cuenca, lo de la derecha].
function filas(html) {
  return [...html.matchAll(/<li( class="none")?><span><b>([^<]*)<\/b>(?:<small>([^<]*)<\/small>)?<\/span><span class="lv-now-v">(.*?)<\/span><\/li>/g)]
    .map((m) => [m[2], m[3] || "", sp(m[4].replace(/<small>/, " · ").replace(/<[^>]+>/g, "")), !!m[1]]);
}

test("con lluvia: la oración de la portada y, estación por estación, los mm y la hora de cada dato", () => {
  const c = pagina();
  const D = datos();
  const html = c.with({ D }, "nowHtml(D)");
  const frase = c.with({ D }, "rainText(D)");
  assert.equal(sp(frase), "En la última hora llovió en 2 estaciones de la parte alta de los ríos. La mayor lluvia fue de 17,5 mm en Huarmaca, cuenca del Piura, a las 16:00.");
  assert.ok(html.startsWith(`<p class="lv-now-text">${frase}</p>`), "la misma oración que la tarjeta de la portada");
  assert.deepEqual(filas(html), [
    ["Huarmaca", "cuenca del Piura", "17,5 mm · a las 16:00", false],
    ["Canchaque", "cuenca del Piura", "4,2 mm · a las 15:00", false],
    ["Sapillica", "cuenca del Chira", "Sin dato reciente · último: 09:00", true],
    ["Hualcuy (Ayabaca)", "cuenca del Chira", "Sin dato reciente · ningún dato en 24 horas", true],
  ]);
  assert.match(html, /<p class="lv-now-rest">No llovió en Chulucanas, Morropón, Chalaco y Santo Domingo \(datos de las 15:00 y las 16:00\)\.<\/p>$/);
  // Lo que agrega la sección va solo en mm: «fuerte» es el nivel 3 del aviso de lluvias.
  const agregado = html.slice(html.indexOf("</p>") + 4);
  assert.doesNotMatch(agregado, /débil|moderad|fuerte|torrencial/i);
  // El dato de las 09:00 tiene más de 3 horas: su número no sale.
  assert.doesNotMatch(html, /2,0/);
});

test("sin lluvia: la oración; con estaciones sin dato reciente, cuáles y la hora de su último dato", () => {
  const c = pagina();
  const seco = datos();
  seco.rain_now = seco.rain_now.map((r) => (r.last_hour_mm > 0 && r.name !== "Sapillica" ? { ...r, last_hour_mm: 0 } : r));
  const html = c.with({ D: seco }, "nowHtml(D)");
  assert.ok(html.startsWith('<p class="lv-now-text">En la última hora no llovió en 6 de las 8 estaciones de la parte alta de los ríos Piura y Chira (datos de las 15:00 y las 16:00).</p>'));
  assert.deepEqual(filas(html).map((f) => f[0]), ["Sapillica", "Hualcuy (Ayabaca)"]);
  assert.doesNotMatch(html, /lv-now-rest/, "la oración ya cuenta las estaciones secas");
  // Todas al día y secas: solo la oración.
  const todas = { ...seco, rain_now: seco.rain_now.slice(0, 6) };
  assert.equal(c.with({ D: todas }, "nowHtml(D)"),
    '<p class="lv-now-text">En la última hora no llovió en las seis estaciones de la parte alta de los ríos Piura y Chira (datos de las 15:00 y las 16:00).</p>');
});

test("dato viejo: la hora del último dato, sin sus mm ni la lista", () => {
  // Seis horas después: ningún dato tiene menos de 3 horas.
  const c = pagina("2026-12-23T03:30:00Z");
  const html = c.with({ D: datos() }, "nowHtml(D)");
  assert.equal(html, '<p class="lv-now-text">Sin dato reciente de lluvia en las estaciones de la sierra: el último es del 22 dic, 16:00.</p>');
  assert.doesNotMatch(html, /mm/);
});

test("un dato reciente de antes de la medianoche lleva su día", () => {
  const c = pagina("2026-12-23T05:30:00Z");
  const D = datos({ rain_now: [{ ...fila("Canchaque", "Piura", "23:00", 1.4), time_local: "2026-12-22T23:00:00-05:00" }, fila("Huarmaca", "Piura", null, null)] });
  assert.deepEqual(filas(c.with({ D }, "nowHtml(D)")).map((f) => f[2]), ["1,4 mm · el 22 dic a las 23:00", "Sin dato reciente · ningún dato en 24 horas"]);
});

test("latest.json sin rain_now (anterior) o con la lista vacía: la oración de la portada, sin lista, y no se cae", () => {
  const c = pagina();
  const viejo = fixture();
  assert.equal(viejo.rain_now, undefined, "la copia del 28-nov no trae rain_now");
  for (const D of [viejo, { ...viejo, rain_now: [] }, { ...viejo, rain_now: null }]) {
    const html = c.with({ D }, "nowHtml(D)");
    assert.equal(html, `<p class="lv-now-text">${c.with({ D }, "rainText(D)")}</p>`);
    assert.equal(html, '<p class="lv-now-text">Sin dato reciente de lluvia en las estaciones de la sierra.</p>');
  }
});

test("la sección sale aunque no carguen los distritos y cambia con el reloj en el refresco sin datos nuevos", () => {
  const c = pagina();
  const els = {};
  c.global.document = { getElementById: (id) => (els[id] ||= { id, hidden: true, innerHTML: "", textContent: "" }) };
  c.with({ D: datos() }, "state.data = D; lv.geoFailed = true; drawPage();");
  assert.equal(els["lv-now"].hidden, false);
  assert.match(els["lv-now-body"].innerHTML, /^<p class="lv-now-text">En la última hora llovió en 2 estaciones/);
  assert.match(els["lv-lead"].textContent, /No se pudo cargar la lista de distritos/);
  // tick: los mismos datos, cuatro horas después.
  c.global.__ahora = Date.parse("2026-12-23T01:30:00Z");
  c.run("drawPage()");
  assert.equal(els["lv-now-body"].innerHTML, '<p class="lv-now-text">Sin dato reciente de lluvia en las estaciones de la sierra: el último es del 22 dic, 16:00.</p>');
});

test("lluvia.html: «Ahora en la sierra» arriba, entre la frase y el buscador, oculta hasta que llegan los datos", () => {
  const html = leer("lluvia.html");
  assert.match(html, /<section class="lv-now" id="lv-now" aria-labelledby="h-lv-now" hidden>\s*<h2 id="h-lv-now">Ahora en la sierra<\/h2>/);
  const at = (s) => html.indexOf(s);
  assert.ok(at('id="lv-lead"') < at('id="lv-now"') && at('id="lv-now"') < at('id="lv-body"') && at('id="lv-body"') < at('id="lv-q"'));
  // La tarjeta de la portada que lleva aquí dice la misma oración (rainText).
  assert.match(leer("js/principal.js"), /<a class="card" href="lluvia\.html">.*\$\{rainText\(data\)\}/);
  // D83: en la ciudad, su propia oración (cityRainText); en la sierra, la de la portada.
  assert.match(leer("js/lluvia.js"), /<p class="lv-now-text">\$\{zone === "ciudad" \? esc\(cityRainText\(data\)\) : rainText\(data\)\}<\/p>/);
});
