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

function conApp(ahora = AHORA) {
  const c = cargar({ ahora });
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
  // Sin negrita: el nivel 3 es del país, no de Piura.
  assert.equal(c.with({ data: sin }, "avisosLines(data)[1]"), "Lluvia: aviso de nivel 3 (fuerte) en el país (aún sin mapa por distrito), vigente hasta el 23 dic.");
  // Pendiente: no se sabe. 0 («no marca distritos de Piura») solo si se conocen todos los días que le quedan (22 y 23 dic):
  // con el 23 sin mapa, no se sabe.
  const sinNada = (n) => dia(n, [{ number: 529, level: 3 }], {});
  assert.equal(c.with({ data: { ...DATOS, rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3 }], {}, [529])] }, w: A529 }, "warningPiuraLevel(w, data)"), null);
  assert.equal(c.with({ data: { ...DATOS, rain_warning_areas: [sinNada("2026-12-22")] }, w: A529 }, "warningPiuraLevel(w, data)"), null);
  assert.equal(c.with({ data: { ...DATOS, rain_warning_areas: [sinNada("2026-12-22"), sinNada("2026-12-23")] }, w: A529 }, "warningPiuraLevel(w, data)"), 0);
  // Un aviso reemplazado por una actualización no va en la línea.
  const upd = { ...A529, id: 531, number: 531, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA (ACTUALIZACIÓN DEL AVISO 529)" };
  const reemplazo = { ...DATOS, weather_warnings: [A529, upd], rain_warning_areas: [dia("2026-12-22", [{ number: 531, level: 3, piura_level: 2 }], { 200101: 2 })] };
  assert.equal(c.with({ data: reemplazo }, "avisosLines(data)[1]"), "Lluvia: aviso de nivel 2 (moderado) en Piura, vigente hasta el 23 dic.");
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
  assert.match(sin, /N\.° 529 · en el país, nivel 3 \(fuerte\) ·/);
  assert.match(sin, /Aún falta su mapa por distrito/);
  // Un aviso que no es de lluvias, como antes.
  // D82: también con su número.
  const calor = { ...A529, title: "INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA", level: "Extrema", level_code: 4 };
  assert.match(c.with({ data: DATOS, w: calor }, "weatherCard(w, data)"), /N\.° 529 · nivel 4 \(extremo\) ·/);
});

test("estaciones sin dato: hasta tres con la hora de su último dato; más, cuántas y cuáles plegadas", () => {
  const d = fixture();
  const ahora = Date.parse(d.generated_at_utc) + 10 * 60e3;
  const c = cargar({ ahora });
  const viejas = d.stations.filter((s) => ["piura", "chira"].includes(s.river_id)).slice(0, 5);
  for (const s of viejas) s.time_local = new Date(ahora - 8 * 3600e3).toISOString();
  const html = c.with({ data: d }, "staleListHtml(staleStations(data), piuraChiraStations(data).length)");
  assert.match(html, /^<details class="st-more"><summary><svg[^]*<\/svg><span>Estaciones sin dato nuevo: 5 de 12\. <span class="st-link"><span class="st-show">Ver cuáles<\/span><span class="st-hide">Ocultar<\/span><\/span><\/span><\/summary><p>/);
  for (const s of viejas) assert.ok(html.includes(`${s.name} (último: `), s.name);
  // Sin «hace 4 h 1 min», que cambiaba en cada refresco.
  assert.doesNotMatch(html, /hace \d/);
  // Una sola: en una línea.
  assert.match(c.with({ data: d, s: viejas[0] }, "staleListHtml([s], 12)"), /<span>Sin dato nuevo de .+ \(último: \d{2}:\d{2}\)\.<\/span>$/);
  // Sin dato en 72 horas.
  assert.match(c.with({ s: { name: "X", value: null, time_local: null } }, "staleListHtml([s], 1)"), /Sin dato nuevo de X \(ningún dato en 72 horas\)\./);
  // El CSS: al abrir, «Ver cuáles» pasa a «Ocultar».
  assert.match(leer("css/style.css"), /\.st-more \.st-hide, \.st-more\[open\] \.st-show \{ display: none; \}\n\.st-more\[open\] \.st-hide \{ display: inline; \}/);
});

test("actualización vieja: desde cuándo, el último dato de la ciudad en pasado y qué hacer mientras tanto", () => {
  const d = fixture();
  const ahora = Date.parse(d.generated_at_utc) + 9 * 3600e3;
  const c = cargar({ ahora });
  const text = c.with({ data: d }, 'staleUpdateText(data, "SENAMHI")');
  const city = d.stations.find((s) => s.code === "210503");
  // Sin «hace 9 h»: el recuadro es role="alert" y se anunciaría de nuevo en cada refresco.
  assert.match(text, /^Este sitio no se actualiza desde (las|el \d+ \w+ a las) \d{2}:\d{2}; pasa a veces, sobre todo de noche\./);
  assert.doesNotMatch(text, /hace \d/);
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

// ---------- Revisión independiente de D80 ----------

test("revisión: un aviso sin mapa junto a otro que marca el Bajo Piura deja la duda; «hasta cuándo», de los que marcan Piura", () => {
  const c = cargar({ ahora: AHORA });
  const a533 = { ...A529, id: 533, number: 533, level: "Extrema", level_code: 4, end: "sábado, 26 de diciembre de 2026 a las 23:59 horas", points: ["Bajo Piura (Catacaos)"] };
  const data = { ...DATOS, weather_warnings: [A529, a533],
    rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3, piura_level: 2 }, { number: 533, level: 4 }], { 200105: 2 }, [533])] };
  assert.ok(c.with({ data }, "rainNoticeHtml(data)").includes("En el Bajo Piura: nivel 2 (moderado) en Catacaos. Falta el mapa por distrito del aviso N.° 533: "
    + "el nivel puede ser mayor. La consulta por punto de SENAMHI lo da como vigente en Bajo Piura (Catacaos)."));
  // El color es el del nivel que se sabe; el texto dice que puede ser mayor.
  assert.match(c.with({ data }, "rainNoticeHtml(data)"), /^<div class="notice rain-amarillo">/);
  assert.equal(c.with({ data }, "bajoRainClause(data)"), "rige un aviso de lluvias de nivel 2 (moderado) en Catacaos (puede ser mayor: falta un mapa por distrito) hasta el 26 dic");
  assert.match(c.with({ data }, "piuraRainSentence(data)"), /; rige hasta el 26 dic\. Falta un mapa por distrito: el nivel puede ser mayor\./);
  // Sin mapa y con lugares de la consulta por punto fuera del Bajo Piura: no se sabe si lo incluye.
  const fuera = { ...DATOS, rain_warning_areas: [] };
  assert.match(c.with({ data: fuera }, "rainNoticeHtml(data)"), /Falta el mapa por distrito del aviso N\.° 529: aún no se sabe si incluye el Bajo Piura\. La consulta por punto/);
  // Un aviso que no marca Piura no alarga «hasta cuándo».
  const a534 = { ...a533, id: 534, number: 534 };
  const otro = { ...DATOS, weather_warnings: [A529, a534],
    rain_warning_areas: [dia("2026-12-22", [{ number: 529, level: 3, piura_level: 2 }, { number: 534, level: 4, piura_level: 0 }], { 200101: 2 })] };
  assert.match(c.with({ data: otro }, "piuraRainSentence(data)"), /; rige hasta el 23 dic\. La lluvia/);
});

test("revisión: el Bajo Piura dice la parte del distrito si es chica, y «sus 11 distritos» después de «En el Bajo Piura»", () => {
  const c = cargar({ ahora: AHORA });
  const day = dia("2026-12-22", [{ number: 529, level: 3, piura_level: 2 }], {});
  day.districts = { 200105: { level: 2, share: 0.61 }, 200107: { level: 2, share: 0.08 }, 200801: { level: 2, share: 0.3 } };
  const data = { ...DATOS, rain_warning_areas: [day] };
  assert.match(c.with({ data }, "rainNoticeHtml(data)"), /En el Bajo Piura: nivel 2 \(moderado\) en Catacaos, Cura Mori \(una parte pequeña\) y Sechura \(menos de la mitad\)\./);
  const todos = dia("2026-12-22", [{ number: 529, level: 3, piura_level: 2 }], Object.fromEntries(Object.keys(c.run("BAJO_DISTRICTS")).map((u) => [u, 2])));
  assert.match(c.with({ data: { ...DATOS, rain_warning_areas: [todos] } }, "rainNoticeHtml(data)"), /En el Bajo Piura: nivel 2 \(moderado\) en sus 11 distritos\./);
});

test("revisión: la tarjeta de un aviso que no marca Piura o que reemplazó una actualización", () => {
  const c = conApp();
  const cero = { ...DATOS, rain_warning_areas: ["2026-12-22", "2026-12-23"].map((d) => dia(d, [{ number: 529, level: 3, piura_level: 0 }], {})) };
  const card = c.with({ data: cero }, "weatherCard(data.weather_warnings[0], data)");
  assert.match(card, /N\.° 529 · sin distritos de Piura ·/);
  assert.match(card, /Su mapa por distrito no marca ningún distrito de Piura\. En el país llega a nivel 3 \(fuerte\)\./);
  assert.doesNotMatch(card, /cambia de un distrito a otro/);
  const upd = { ...A529, id: 531, number: 531, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA (ACTUALIZACIÓN DEL AVISO 529)" };
  const old = c.with({ data: { ...DATOS, weather_warnings: [A529, upd] } }, "weatherCard(data.weather_warnings[0], data)");
  assert.match(old, /N\.° 529 · en el país, nivel 3 \(fuerte\) ·/);
  assert.match(old, /Lo reemplaza el aviso N\.° 531\./);
});

test("revisión: Gráficos por río saca de los datos si los ríos están tranquilos, también con el dato viejo de D80", () => {
  const d = fixture();
  for (const s of d.stations) if (s.status && s.status !== "normal") s.status = "normal";
  const ahora = Date.parse(d.generated_at_utc) + 10 * 60e3;
  const c = conApp(ahora);
  assert.equal(c.with({ data: d }, "riversQuiet(data)"), true);
  // Una estación sin dato no lo cambia (antes, el texto nuevo del titular no calzaba con las palabras que se buscaban).
  const una = structuredClone(d);
  una.stations.find((s) => s.code === "47E067B6").time_local = new Date(ahora - 8 * 3600e3).toISOString();
  assert.equal(c.with({ data: una }, "riversQuiet(data)"), true);
  // La ciudad en color, o todas sin dato: no.
  const roja = structuredClone(d);
  Object.assign(roja.stations.find((s) => s.code === "210503"), { status: "rojo", value: 2000 });
  assert.equal(c.with({ data: roja }, "riversQuiet(data)"), false);
  assert.equal(conApp(ahora + 5 * 3600e3).with({ data: d }, "riversQuiet(data)"), false);
});

test("revisión: «normales en su último dato» pide la ciudad y Amotape; «y sin subir», todas las tendencias conocidas", () => {
  const d = fixture();
  for (const s of d.stations) if (s.status && s.status !== "normal") s.status = "normal";
  const ahora = Date.parse(d.generated_at_utc) + 5 * 3600e3;
  const c = cargar({ ahora });
  const text = (data) => c.with({ data }, "staleRiversText(piuraChiraStations(data), data)");
  assert.match(text(d), /^Ríos Piura y Chira: normales en su último dato/);
  // Sin la ciudad: nada (el titular dice lo de antes).
  const sinCiudad = structuredClone(d);
  Object.assign(sinCiudad.stations.find((s) => s.code === "210503"), { value: null, time_local: null });
  assert.equal(text(sinCiudad), "");
  // Una estación con la serie corta (sin tendencia): no se dice «y sin subir».
  const corta = structuredClone(d);
  const st = corta.stations.find((s) => s.code === "47E067B6");
  st.series_72h = st.series_72h.slice(-1);
  assert.doesNotMatch(text(corta), /sin subir/);
  // Concordancia del texto de respaldo: una sola estación.
  assert.match(leer("js/comun.js"), /\$\{n === 1 \? "1 no tiene" : `\$\{n\} no tienen`\} dato reciente/);
});
