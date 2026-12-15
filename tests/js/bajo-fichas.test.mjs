// Bajo Piura, ajustes del 15-dic-2026 (site/js/app.js), una sección por cambio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const H = 3600e3;
const NB = " ";
const AHORA = Date.parse("2026-12-15T11:00:00-05:00");
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
const TH = { "47E0415A": { yellow: 647, orange: 830, red: 1100 }, "47E0522C": { yellow: 760, orange: 1100, red: 1600 }, "210503": { yellow: 900, orange: 1290, red: 1900 } };
const NAME = { "47E0415A": "Puente Ñácara", "47E0522C": "Tambogrande", "210503": "Puente Eguiguren" };

function estacion(code, { value = 300, status = "normal", hace = 1, trend = "estable", ...extra } = {}) {
  const t = AHORA - hace * H;
  return {
    code, name: NAME[code], value, status, quality: "ok", unit: "m3/s", river: "Piura", basin: "Piura", lat: -5.18792, lon: -80.625,
    thresholds: TH[code], time_local: lima(t), trend: { label: trend, delta_6h: 0 }, series_72h: [], next_threshold: "yellow",
    pct_next: (100 * value) / TH[code].yellow, downstream: [], ...extra,
  };
}

function datos({ nacara = {}, tambo = {}, ciudad = {} } = {}) {
  return {
    generated_at_utc: new Date(AHORA - 0.5 * H).toISOString(), stale_after_minutes: 180, hydro_warnings: [], weather_warnings: [],
    stations: [estacion("47E0415A", nacara), estacion("47E0522C", tambo), estacion("210503", { value: 148, ...ciudad })],
  };
}

// comun.js y app.js con lo mínimo del navegador que app.js toca al cargarse (como bajo.test.mjs).
function cargarApp() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    addEventListener: () => {},
    innerWidth: 360,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(readFileSync(new URL("../../site/js/app.js", import.meta.url), "utf8"));
  return c;
}

const app = cargarApp();

// ---------- Hora de aguas arriba ----------

test("aguas arriba: «dato de las HH:MM» en el encabezado si es la misma hora, y en cada tarjeta si no", () => {
  const c = cargarApp();
  const ids = { "h-up": { innerHTML: "" }, "bajo-up": { innerHTML: "" }, "bajo-notes": { innerHTML: "", hidden: true } };
  c.global.document.getElementById = (id) => ids[id] || null;
  const run = (data) => c.with({ data }, "renderUpstream(Object.fromEntries(data.stations.map((s) => [s.code, s])), data)");
  run(datos());
  assert.equal(ids["h-up"].innerHTML, 'Viene de aguas arriba · <span class="bp-up-t">dato de las 10:00</span>');
  assert.doesNotMatch(ids["bajo-up"].innerHTML, /bp-chip-t/);
  run(datos({ tambo: { hace: 2 } }));
  assert.equal(ids["h-up"].innerHTML, "Viene de aguas arriba");
  assert.match(ids["bajo-up"].innerHTML, /<strong>Puente Ñácara<\/strong> <span class="bp-chip-t">· dato de las 10:00<\/span>/);
  assert.match(ids["bajo-up"].innerHTML, /<strong>Tambogrande<\/strong> <span class="bp-chip-t">· dato de las 09:00<\/span>/);
  // Una sin dato reciente: el encabezado sin hora, la otra con la suya y la vieja con la hora en su línea.
  run(datos({ tambo: { hace: 12 } }));
  assert.equal(ids["h-up"].innerHTML, "Viene de aguas arriba");
  assert.match(ids["bajo-up"].innerHTML, /<strong>Puente Ñácara<\/strong> <span class="bp-chip-t">· dato de las 10:00<\/span>/);
  assert.match(ids["bajo-up"].innerHTML, /<strong>Tambogrande<\/strong><\/span><span class="bp-chip-v">sin dato reciente/);
});

// ---------- Estado de aguas arriba y de la ciudad ----------

test("aguas arriba: en amarillo, naranja o rojo, todo el borde y la etiqueta con ícono y palabra; normal, como antes", () => {
  const card = (nacara) => {
    const data = datos({ nacara });
    return app.with({ data }, "upstreamCard(data.stations[0], data, false)");
  };
  const normal = card({});
  assert.match(normal, /^<p class="bp-chip" data-tone="normal">/);
  assert.match(normal, new RegExp(`300${NB}m³/s · normal · <span class="trend">estable`));
  assert.doesNotMatch(normal, /bp-badge/);
  const naranja = card({ value: 905, status: "naranja", trend: "subiendo" });
  assert.match(naranja, /^<p class="bp-chip alert" data-tone="naranja">/);
  assert.match(naranja, /<span class="chip s-o bp-badge"><svg [^>]*><use href="#i-triangle-alert"\/><\/svg>NARANJA<\/span>/);
  assert.match(naranja, new RegExp(`<span class="bp-chip-v">905${NB}m³/s · <span class="trend">subiendo`));
  assert.doesNotMatch(naranja, / · naranja/);
  assert.match(card({ value: 1200, status: "rojo" }), /<span class="chip s-r bp-badge">.*ROJO<\/span>/);
  // Último dato en color sin dato reciente: borde y etiqueta punteados, la hora del último dato en la línea.
  const old = card({ value: 905, status: "naranja", hace: 5 });
  assert.match(old, /^<p class="bp-chip alert old" data-tone="naranja">/);
  assert.match(old, /<span class="chip s-o bp-badge chip-old">/);
  assert.match(old, new RegExp(`sin dato reciente, último 905${NB}m³/s a las 06:00</span>`));
  // Sin estado (dato viejo normal): gris, sin etiqueta.
  assert.doesNotMatch(card({ hace: 5 }), /bp-badge|alert/);
});

test("píldora de la ciudad: la etiqueta del estado solo fuera de normal (alertBadge)", () => {
  const badge = (ciudad) => {
    const data = datos({ ciudad });
    return app.with({ data }, "alertBadge(data.stations[2], data)");
  };
  assert.equal(badge({}), "");
  assert.match(badge({ value: 950, status: "amarillo" }), /^<span class="chip s-a bp-badge"><svg [^>]*><use href="#i-circle-alert"\/><\/svg>AMARILLO<\/span>$/);
  assert.match(badge({ value: 1950, status: "rojo", hace: 5 }), /^<span class="chip s-r bp-badge chip-old">/);
  assert.equal(badge({ value: 1950, status: "rojo", hace: 30 }), "", "un color vencido va en gris");
});

// ---------- Pueblos sin registro ----------

test("ficha sin registro: la pregunta y «Escriba al autor» con el enlace del pie; sin correo", () => {
  const cfg = {
    none: "Sin registro de 2017 ni 2023 en el archivo del observatorio. ¿Sabe qué pasó aquí en esas crecidas?",
    ask: "Escriba al autor", write: "https://luiseduardovalverderamos.github.io/es/",
    towns: [{ name: "Catacaos", facts: [{ year: "2017", text: "el río se desbordó", source: "INDECI", url: "https://portal.indeci.gob.pe/x.pdf" }] }],
  };
  const html = (name) => app.with({ name, cfg }, "townHtml(name, cfg)");
  assert.equal(html("Vice"), "<strong>Vice.</strong> Sin registro de 2017 ni 2023 en el archivo del observatorio. ¿Sabe qué pasó aquí en esas crecidas? "
    + '<a href="https://luiseduardovalverderamos.github.io/es/" rel="noopener">Escriba al autor</a>.');
  assert.doesNotMatch(html("Vice"), /@|mailto/);
  // Con hechos, sin la pregunta.
  assert.equal(html("Catacaos"), '<strong>Catacaos.</strong> 2017: el río se desbordó (<a href="https://portal.indeci.gob.pe/x.pdf" rel="noopener">INDECI</a>).');
  // Sin el enlace (pie sin «Escribir al autor»), solo el texto.
  assert.equal(app.with({ cfg: { ...cfg, write: "" } }, "townHtml('Vice', cfg)"), `<strong>Vice.</strong> ${cfg.none}`);
});
