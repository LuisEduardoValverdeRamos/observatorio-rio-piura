// D80 (diagnóstico de usabilidad del 22-dic): el nivel del aviso de lluvias en Piura y no el del país (avisosLines,
// weatherCard, warningPiuraLevel), las estaciones sin dato en una línea (staleListHtml), el recuadro de la actualización
// vieja con qué hacer (staleUpdateText) y el orden del recuadro de estaciones en Bajo Piura en el celular.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const AHORA = Date.parse("2026-12-22T10:00:00-05:00");

// El aviso 529 del 22-dic: «fuerte» (3) en el país; en Piura, nivel 2 en los distritos que marca.
const A529 = { id: 529, number: 529, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level: "Fuerte", level_code: 3, status: "Vigente",
  start: "lunes, 21 de diciembre de 2026 a las 00:00 horas", end: "miércoles, 23 de diciembre de 2026 a las 23:59 horas",
  points: ["Cuenca media y alta del Piura (Chulucanas)", "Bajo Chira (Sullana)"], description: "" };
const dia = (date, warnings, levels, pending = []) => ({ date, warnings, places: {}, pending,
  districts: Object.fromEntries(Object.entries(levels).map(([u, level]) => [u, { level, share: 1 }])) });
const DATOS = { stale_after_minutes: 180, stations: [], hydro_warnings: [], sources: [], weather_warnings: [A529],
  rain_warning_areas: [dia("2026-12-22", [{ number: 529, title: A529.title, level: 3 }], { 200101: 2, 200104: 2, 200401: 2 })] };

function conApp() {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    addEventListener: () => {},
    innerWidth: 360,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(leer("js/app.js"));
  return c;
}

test("Avisos y portada: la línea de lluvia dice el nivel en Piura, no el del país", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(c.with({ data: DATOS }, "avisosLines(data)[1]"), "Lluvia: aviso de nivel 2 (moderado) en Piura, vigente hasta el 23 dic.");
  // Con piura_level del pipeline manda ese, aunque el día tenga otro aviso.
  const dos = { ...DATOS, rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3, piura_level: 3 }, { number: 530, level: 4 }], { 200101: 4 })] };
  assert.equal(c.with({ data: dos, w: A529 }, "warningPiuraLevel(w, data)"), 3);
  // Sin piura_level y con otro aviso el mismo día, no se sabe.
  const sin = { ...DATOS, rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3 }, { number: 530, level: 4 }], { 200101: 4 })] };
  assert.equal(c.with({ data: sin, w: A529 }, "warningPiuraLevel(w, data)"), null);
  assert.equal(c.with({ data: sin }, "avisosLines(data)[1]"),
    "<strong>Lluvia: aviso de nivel fuerte en el país (aún sin mapa por distrito), vigente hasta el 23 dic.</strong>");
  // Pendiente: no se sabe. Un día en que no marca nada: 0.
  assert.equal(c.with({ data: { ...DATOS, rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3 }], {}, [529])] }, w: A529 }, "warningPiuraLevel(w, data)"), null);
  assert.equal(c.with({ data: { ...DATOS, rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3 }], {})] }, w: A529 }, "warningPiuraLevel(w, data)"), 0);
  // En negrita desde el nivel 3 en Piura.
  const fuerte = { ...DATOS, rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3 }], { 200101: 3 })] };
  assert.equal(c.with({ data: fuerte }, "avisosLines(data)[1]"), "<strong>Lluvia: aviso de nivel 3 (fuerte) en Piura, vigente hasta el 23 dic.</strong>");
});

test("Avisos: la tarjeta lleva el nivel en Piura y, aparte, el del país", () => {
  const c = conApp();
  const card = c.with({ data: DATOS }, "weatherCard(data.weather_warnings[0], data)");
  assert.match(card, /N\.° 529 · en Piura, nivel 2 \(moderado\) · Vigente hasta el 23 dic/);
  assert.match(card, /En el país llega a nivel 3 \(fuerte\)\. En Piura, el nivel cambia de un distrito a otro/);
  assert.doesNotMatch(card, /· nivel fuerte ·/);
  // Sin mapa por distrito: el del país, dicho como del país, y que falta el mapa.
  const sin = c.with({ data: { ...DATOS, rain_warning_areas: [] } }, "weatherCard(data.weather_warnings[0], data)");
  assert.match(sin, /N\.° 529 · en el país, nivel fuerte ·/);
  assert.match(sin, /Aún falta su mapa por distrito/);
  // Un aviso que no es de lluvias, como antes.
  const calor = { ...A529, title: "INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA", level: "Extrema" };
  assert.match(c.with({ data: DATOS, w: calor }, "weatherCard(w, data)"), /N\.° 529 · nivel extremo ·/);
});

test("estaciones sin dato: hasta tres con la hora de su último dato; más, cuántas y cuáles plegadas", () => {
  const d = fixture();
  const ahora = Date.parse(d.generated_at_utc) + 10 * 60e3;
  const c = cargar({ ahora });
  const viejas = d.stations.filter((s) => ["piura", "chira"].includes(s.river_id)).slice(0, 5);
  for (const s of viejas) s.time_local = new Date(ahora - 8 * 3600e3).toISOString();
  const html = c.with({ data: d }, "staleListHtml(staleStations(data), piuraChiraStations(data).length)");
  assert.match(html, /^<details class="st-more"><summary><svg[^]*<\/svg><span>Estaciones sin dato nuevo: 5 de 12\. <span class="st-link">Ver cuáles<\/span><\/span><\/summary><p>/);
  for (const s of viejas) assert.ok(html.includes(`${s.name} (último: `), s.name);
  // Sin «hace 4 h 1 min», que cambiaba en cada refresco.
  assert.doesNotMatch(html, /hace \d/);
  // Una sola: en una línea.
  assert.match(c.with({ data: d, s: viejas[0] }, "staleListHtml([s], 12)"), /<span>Sin dato nuevo de .+ \(último: \d{2}:\d{2}\)\.<\/span>$/);
  // Sin dato en 72 horas.
  assert.match(c.with({ s: { name: "X", value: null, time_local: null } }, "staleListHtml([s], 1)"), /Sin dato nuevo de X \(sin dato en 72 horas\)\./);
  // El CSS: «Ver cuáles» se esconde al abrir.
  assert.match(leer("css/style.css"), /\.st-more\[open\] \.st-link \{ display: none; \}/);
});

test("actualización vieja: desde cuándo, el último dato de la ciudad en pasado y qué hacer mientras tanto", () => {
  const d = fixture();
  const ahora = Date.parse(d.generated_at_utc) + 9 * 3600e3;
  const c = cargar({ ahora });
  const text = c.with({ data: d }, 'staleUpdateText(data, "SENAMHI")');
  const city = d.stations.find((s) => s.code === "210503");
  assert.match(text, /^Este sitio no se actualiza desde (las|el \d+ \w+ a las) \d{2}:\d{2} \(hace 9 h\); pasa a veces, sobre todo de noche\./);
  assert.match(text, new RegExp(`El último dato del río Piura en la ciudad, (de las|del) .+, ${city.status === "normal" ? "estaba normal" : `estaba en ${city.status}`}\\.`));
  assert.match(text, /Si llueve fuerte donde usted está, no espere a este sitio: siga lo que diga su municipalidad\. Emergencias: 115\. Dato al día de los ríos: SENAMHI\.$/);
  assert.doesNotMatch(text, /Datos desactualizados|Consulte el/);
});

test("Bajo Piura en el celular: el recuadro de estaciones va justo debajo del veredicto", () => {
  const css = leer("css/style.css");
  const movil = css.slice(css.indexOf("@media (max-width: 899px) {\n  .bp-grid"));
  assert.match(movil, /\.bp-verdict, \.bp-rail > \.banner-st \{ order: 1; \}/);
  // En el HTML va después del veredicto, así que con el mismo orden queda debajo; y es un div (lleva un desplegable).
  const html = leer("bajo-piura.html");
  assert.ok(html.indexOf('id="bajo-sum"') < html.indexOf('id="stale-st"'));
  assert.match(html, /<div class="banner banner-st" id="stale-st"/);
});
