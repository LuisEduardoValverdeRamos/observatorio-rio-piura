// D82 (diagnóstico de usabilidad, punto 17): la oración de la lluvia de la última hora en las estaciones automáticas de la
// sierra (rainText), la de la tarjeta «Lluvia en la sierra» de la portada, solo con datos de las últimas 3 horas. D86: la
// sección «Ahora en la sierra» de lluvia.html ya no está (la lluvia de cada hora va en el mensaje, la ficha y la lista);
// la tarjeta lleva a la lista (lluvia.html#lv-lista). Con el reloj del 22-dic-2026, 16:30 en Lima.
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

test("con lluvia: cuántas estaciones y la mayor, con su cuenca y su hora", () => {
  const c = pagina();
  assert.equal(sp(c.with({ D: datos() }, "rainText(D)")),
    "En la última hora llovió en 2 estaciones de la parte alta de los ríos. La mayor lluvia fue de 17,5 mm en Huarmaca, cuenca del Piura, a las 16:00.");
});

test("sin lluvia: cuántas de las estaciones tienen dato reciente y de qué hora", () => {
  const c = pagina();
  const seco = datos();
  seco.rain_now = seco.rain_now.map((r) => (r.last_hour_mm > 0 && r.name !== "Sapillica" ? { ...r, last_hour_mm: 0 } : r));
  assert.equal(c.with({ D: seco }, "rainText(D)"),
    "En la última hora no llovió en 6 de las 8 estaciones de la parte alta de los ríos Piura y Chira (datos de las 15:00 y las 16:00).");
  const todas = { ...seco, rain_now: seco.rain_now.slice(0, 6) };
  assert.equal(c.with({ D: todas }, "rainText(D)"),
    "En la última hora no llovió en las seis estaciones de la parte alta de los ríos Piura y Chira (datos de las 15:00 y las 16:00).");
});

test("dato viejo: la hora del último dato, sin sus mm", () => {
  const c = pagina("2026-12-23T03:30:00Z");
  assert.equal(c.with({ D: datos() }, "rainText(D)"), "Sin dato reciente de lluvia en las estaciones de la sierra: el último es del 22 dic, 16:00.");
});

test("latest.json sin rain_now (anterior) o con la lista vacía: no se cae", () => {
  const c = pagina();
  const viejo = fixture();
  assert.equal(viejo.rain_now, undefined, "la copia del 28-nov no trae rain_now");
  for (const D of [viejo, { ...viejo, rain_now: [] }, { ...viejo, rain_now: null }]) {
    assert.equal(c.with({ D }, "rainText(D)"), "Sin dato reciente de lluvia en las estaciones de la sierra.");
  }
});

test("D86: las demás estaciones automáticas de Piura (zone null) no cuentan en la sierra; sin el campo, sí", () => {
  const c = pagina();
  const D = datos();
  D.rain_now.push({ ...fila("Hacienda Bigote", null, "16:00", 21.2), zone: null });
  assert.match(sp(c.with({ D }, "rainText(D)")), /La mayor lluvia fue de 17,5 mm en Huarmaca/);
  const sin = datos({ rain_now: [{ ...fila("Canchaque", "Piura", "16:00", 1.4) }] });
  assert.equal(sin.rain_now[0].zone, undefined);
  assert.match(sp(c.with({ D: sin }, "rainText(D)")), /1,4 mm en Canchaque/);
});

test("lluvia.html sin «Ahora en la sierra»; la tarjeta de la portada lleva a la lista de la lluvia de cada hora", () => {
  const html = leer("lluvia.html");
  assert.doesNotMatch(html, /id="lv-now"|id="lv-ciudad"/);
  assert.match(html, /<section id="lv-lista" aria-labelledby="h-lv-rain">/);
  assert.match(leer("js/principal.js"), /<a class="card" href="lluvia\.html#lv-lista">.*Lluvia en la sierra.*\$\{rainText\(data\)\}/);
  assert.doesNotMatch(leer("js/lluvia.js"), /drawNow|nowGroups|lv-now-body/);
});
