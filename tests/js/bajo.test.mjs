// Página Bajo Piura (rediseño del 15-dic-2026): el veredicto (bajoVerdict), la tendencia con su cambio (trendText),
// el aviso de lluvias con el nivel de sus distritos y su color (rainNoticeHtml, bajoRainClause, comun.js; D80), y las
// tarjetas de la ciudad y de aguas arriba (cityCard, upstreamCard, app.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const H = 3600e3;
const NB = " ";
// Reloj de las pruebas: 15-dic-2026, 11:00 en Lima.
const AHORA = Date.parse("2026-12-15T11:00:00-05:00");
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
const TH = { "47E0415A": { yellow: 647, orange: 830, red: 1100 }, "47E0522C": { yellow: 760, orange: 1100, red: 1600 }, "210503": { yellow: 900, orange: 1290, red: 1900 } };
const NAME = { "47E0415A": "Puente Ñácara", "47E0522C": "Tambogrande", "210503": "Puente Eguiguren" };
// Tiempos de tránsito a la ciudad de pipeline/config/transit.yml, con su base (D57).
const TRAMO = {
  "47E0415A": [10, 36, "en 11 crecidas de 2026, el pico tardó de 14 a 37 horas y la subida puede empezar antes; esta ventana, de 10 a 36 horas desde Ñácara, se fijó con menos crecidas"],
  "47E0522C": [7, 18, "en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro"],
};

// Estación con un dato de hace `hace` horas, normal y estable salvo que se diga otra cosa.
function estacion(code, { value = 300, status = "normal", hace = 1, trend = "estable", delta6 = 0, ...extra } = {}) {
  const t = AHORA - hace * H;
  const s = {
    code, name: NAME[code], value, status, quality: "ok", unit: "m3/s", river: "Piura", basin: "Piura", lat: -5.18792, lon: -80.625,
    thresholds: TH[code], time_local: lima(t), trend: { label: trend, delta_1h: null, delta_3h: null, delta_6h: delta6 },
    series_72h: Array.from({ length: 72 }, (_, i) => [lima(t - (71 - i) * H).slice(0, 16), value]),
    next_threshold: "yellow", pct_next: (100 * value) / TH[code].yellow, peak_72h: null, downstream: [], ...extra,
  };
  if (TRAMO[code]) {
    const [a, b, basis] = TRAMO[code];
    s.downstream = [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: a, hours_max: b, basis,
      eta_from_local: hace <= 3 ? lima(t + a * H) : null, eta_to_local: hace <= 3 ? lima(t + b * H) : null }];
  }
  return s;
}

// Aviso de lluvias de SENAMHI como lo guarda el pipeline (weather_warnings de latest.json).
function aviso({ number = 515, level = "Extrema", code = 4, status = "Vigente", start = "martes, 15 de diciembre de 2026 a las 00:00 horas",
  end = "jueves, 17 de diciembre de 2026 a las 23:59 horas", points = ["Bajo Piura (Catacaos)", "Cuenca media y alta del Piura (Chulucanas)", "Bajo Chira (Sullana)"],
  title = "PRECIPITACIONES EN LA COSTA Y SIERRA NORTE Y CENTRO" } = {}) {
  return { id: number, number, title, level, level_code: code, status, start, end, points, description: "" };
}

// El aviso por distrito de hoy (rain_warning_areas, D61) con estos niveles por ubigeo; sin niveles, sin el día.
function areas(levels = {}, extra = {}) {
  const districts = Object.fromEntries(Object.entries(levels).map(([u, level]) => [u, { level, share: 1 }]));
  return [{ date: "2026-12-15", warnings: [{ number: 515, title: "PRECIPITACIONES", level: 4 }], districts, places: {}, pending: [], ...extra }];
}
// Catacaos en nivel 3, La Arena y la ciudad (Piura) en nivel 2.
const NIVELES = { 200105: 3, 200109: 2, 200101: 2 };

function datos({ nacara = {}, tambo = {}, ciudad = {}, avisos = [], niveles = null } = {}) {
  return {
    generated_at_utc: new Date(AHORA - 0.5 * H).toISOString(), stale_after_minutes: 180, hydro_warnings: [], weather_warnings: avisos,
    rain_warning_areas: niveles ? areas(niveles) : [],
    stations: [estacion("47E0415A", nacara), estacion("47E0522C", { value: 320, ...tambo }), estacion("210503", { value: 148, trend: "bajando", delta6: -8.71, ...ciudad })],
  };
}

const veredicto = (data) => cargar({ ahora: AHORA }).with({ data }, "bajoVerdict(data)");

// ---------- Veredicto ----------

test("veredicto: con aguas arriba tranquilo y sin aviso de lluvias, una oración sin nombres de estaciones", () => {
  assert.equal(veredicto(datos()), "Por ahora no viene una crecida por el río.");
});

test("veredicto: tranquilo, con un aviso de lluvias que hoy marca distritos del Bajo Piura, con su nivel y en negrita (D80)", () => {
  assert.equal(veredicto(datos({ avisos: [aviso()], niveles: NIVELES })),
    "Por ahora no viene una crecida por el río. <strong>Pero rige un aviso de lluvias de nivel 3 (fuerte) en Catacaos y de nivel 2 "
    + "(moderado) en La Arena hasta el 17 dic:</strong> la lluvia puede inundar calles y drenes aunque el río siga normal.");
  // El nivel del aviso (extremo, en el país) no aparece: el de cada distrito sí.
  assert.doesNotMatch(veredicto(datos({ avisos: [aviso()], niveles: NIVELES })), /extremo/);
  // Solo la ciudad: no es el Bajo Piura.
  assert.equal(veredicto(datos({ avisos: [aviso()], niveles: { 200101: 3 } })), "Por ahora no viene una crecida por el río.");
  // Los 11 distritos, o más de cuatro en un nivel: cuántos.
  const once = { 200105: 2, 200107: 2, 200108: 2, 200109: 2, 200110: 2, 200801: 2, 200802: 2, 200803: 2, 200804: 2, 200805: 2, 200806: 2 };
  assert.match(veredicto(datos({ avisos: [aviso()], niveles: once })), /rige un aviso de lluvias de nivel 2 \(moderado\) en los 11 distritos del Bajo Piura hasta el 17 dic:/);
  const seis = { 200105: 2, 200107: 2, 200108: 2, 200109: 2, 200110: 2, 200801: 2 };
  assert.match(veredicto(datos({ avisos: [aviso()], niveles: seis })), /en 6 de los 11 distritos del Bajo Piura hasta el 17 dic:/);
  // Sin el mapa por distrito de hoy: que falta, sin nivel.
  assert.equal(veredicto(datos({ avisos: [aviso()] })),
    "Por ahora no viene una crecida por el río. <strong>Pero rige un aviso de lluvias de SENAMHI hasta el 17 dic que aún no trae su "
    + "mapa por distrito:</strong> la lluvia puede inundar calles y drenes aunque el río siga normal.");
  // Un aviso vencido o de otra cosa no cuenta.
  const otros = [aviso({ number: 4, end: "lunes, 14 de diciembre de 2026 a las 23:59 horas" }), aviso({ number: 5, title: "INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA" })];
  assert.equal(veredicto(datos({ avisos: otros })), "Por ahora no viene una crecida por el río.");
});

test("veredicto: con una crecida en camino, la frase de bajoSummary con su llegada y su base, y el aviso aparte", () => {
  const data = datos({ tambo: { value: 843, status: "amarillo", trend: "subiendo", delta6: 520 }, avisos: [aviso()], niveles: NIVELES });
  assert.equal(veredicto(data),
    "Hacia el Bajo Piura: Tambogrande en amarillo. Esa agua llegaría a la ciudad entre el 15 dic a las 17:00 y el 16 dic a las 04:00 "
    + "(estimación del observatorio: en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro). "
    + "<strong>Además, rige un aviso de lluvias de nivel 3 (fuerte) en Catacaos y de nivel 2 (moderado) en La Arena hasta el 17 dic.</strong>");
  // Subiendo sin color también es «no tranquilo».
  // D82: desde la mitad del umbral amarillo; con una subida chica, sin hora de llegada.
  assert.match(veredicto(datos({ nacara: { value: 400, trend: "subiendo", delta6: 60 } })), /^Hacia el Bajo Piura: el caudal sube en Puente Ñácara\. Esa agua llegaría/);
  assert.equal(veredicto(datos({ nacara: { trend: "subiendo", delta6: 60 } })).split(". Además")[0], "Hacia el Bajo Piura: el caudal sube en Puente Ñácara, lejos del amarillo de SENAMHI.");
});

test("veredicto: con dato viejo aguas arriba o en la ciudad, no dice que no viene una crecida", () => {
  assert.equal(veredicto(datos({ nacara: { hace: 5 }, tambo: { hace: 5 } })), "Hacia el Bajo Piura: sin dato reciente de Puente Ñácara y Tambogrande.");
  // Tambogrande cortado en naranja: conserva el color con su hora (D49).
  assert.match(veredicto(datos({ tambo: { value: 1200, status: "naranja", hace: 5 } })),
    /^Hacia el Bajo Piura: Tambogrande en naranja \(último dato a las 06:00; sin dato desde entonces\)\. Esa agua llegaría/);
  // La ciudad cortada en naranja (o al día en color o subiendo) con aguas arriba tranquilo: la frase de aguas arriba, sin
  // «no viene una crecida».
  for (const ciudad of [{ value: 1402, status: "naranja", hace: 7 }, { value: 950, status: "amarillo" }, { trend: "subiendo", delta6: 40 }]) {
    assert.equal(veredicto(datos({ ciudad })), "Hacia el Bajo Piura: aguas arriba (Ñácara y Tambogrande), caudal normal y sin subir.");
  }
  // La ciudad cortada en normal: va en gris y no cambia el veredicto.
  assert.equal(veredicto(datos({ ciudad: { hace: 5 } })), "Por ahora no viene una crecida por el río.");
});

// ---------- Tendencia con su cambio ----------

test("trendText: la palabra, el signo y el cambio de 6 h con su unidad; nunca «estable · subió»", () => {
  const c = cargar({ ahora: AHORA });
  const t = (trend, unit = "m3/s") => c.with({ s: { unit, trend } }, "trendText(s)");
  assert.equal(t({ label: "estable", delta_3h: 2, delta_6h: 8.2 }), `Estable · +8${NB}m³/s en 6${NB}h`);
  assert.equal(t({ label: "bajando", delta_3h: -19.1, delta_6h: -8.71 }), `Bajando · −9${NB}m³/s en 6${NB}h`);
  assert.equal(t({ label: "subiendo", delta_3h: 240.5, delta_6h: 1519.8 }), `Subiendo · +1${NB}520${NB}m³/s en 6${NB}h`);
  // Sin el dato de hace 6 horas, el de 3 (el que usó el pipeline para la palabra); sin ninguno, solo la palabra.
  assert.equal(t({ label: "estable", delta_3h: -2, delta_6h: null }), `Estable · −2${NB}m³/s en 3${NB}h`);
  assert.equal(t({ label: "estable", delta_3h: 0.2, delta_6h: null }), `Estable · ±0${NB}m³/s en 3${NB}h`);
  assert.equal(t({ label: "estable" }), "Estable");
  assert.equal(t({ label: "subiendo", delta_6h: 0.06 }, "m"), `Subiendo · +0,06${NB}m en 6${NB}h`);
  assert.equal(t({ label: null, delta_6h: 5 }), "");
});

// ---------- Aviso de lluvias ----------

test("aviso de lluvias (D80): el nivel de hoy en el Bajo Piura y en todo Piura, hasta cuándo rige y los próximos", () => {
  const c = cargar({ ahora: AHORA });
  const html = (data) => c.with({ data }, "rainNoticeHtml(data)");
  const base = (extra) => ({ stale_after_minutes: 180, weather_warnings: [aviso()], rain_warning_areas: areas(NIVELES), ...extra });
  assert.match(html(base()), new RegExp("<strong>Aviso de lluvias de SENAMHI para hoy\\.</strong> En el Bajo Piura: nivel 3 \\(fuerte\\) en Catacaos "
    + "y nivel 2 \\(moderado\\) en La Arena\\. En todo Piura: nivel 3 \\(fuerte\\) en 1 y nivel 2 \\(moderado\\) en 2 de los 65 distritos\\. "
    + "Rige hasta el 17 dic\\."));
  assert.doesNotMatch(html(base()), /extremo/);
  // Solo la ciudad: lo dice, y el resto de Piura.
  assert.match(html(base({ rain_warning_areas: areas({ 200101: 2 }) })), /No incluye los distritos del Bajo Piura\. En todo Piura: nivel 2 \(moderado\) en 1 de los 65 distritos\./);
  // Un aviso que todavía no rige, con su nivel en Piura (el del día que ya tiene mapa).
  const proximo = aviso({ number: 520, level: "Fuerte", code: 3, status: "Próximo", start: "jueves, 17 de diciembre de 2026 a las 00:00 horas", end: "viernes, 18 de diciembre de 2026 a las 23:59 horas" });
  const later = { date: "2026-12-17", warnings: [{ number: 520, title: "PRECIPITACIONES", level: 3, piura_level: 2 }], districts: {}, places: {}, pending: [] };
  assert.match(html(base({ weather_warnings: [aviso(), proximo], rain_warning_areas: [...areas(NIVELES), later] })),
    /<strong>Próximo:<\/strong> aviso de nivel 2 \(moderado\) en Piura, del 17 dic al 18 dic\./);
  // Solo el próximo, sin mapa: el nivel del país, dicho como del país.
  assert.match(html(base({ weather_warnings: [proximo], rain_warning_areas: [] })),
    /^<div class="notice"><svg[^]*<strong>Próximo:<\/strong> aviso de nivel 3 \(fuerte\) en el país \(aún sin mapa por distrito\), del 17 dic al 18 dic\./);
  // El vencido no cuenta; sin nada, nada.
  assert.equal(html(base({ weather_warnings: [aviso({ end: "lunes, 14 de diciembre de 2026 a las 23:59 horas" })], rain_warning_areas: [] })), "");
});

test("aviso de lluvias (D80): el color del nivel más alto en el Bajo Piura; sin color si no marca ninguno de sus distritos", () => {
  const c = cargar({ ahora: AHORA });
  const html = (niveles) => c.with({ data: { stale_after_minutes: 180, weather_warnings: [aviso()], rain_warning_areas: areas(niveles) } }, "rainNoticeHtml(data)");
  assert.match(html({ 200105: 4 }), /^<div class="notice rain-rojo">/);
  assert.match(html(NIVELES), /^<div class="notice rain-naranja">/);
  assert.match(html({ 200801: 2 }), /^<div class="notice rain-amarillo">/);
  // El aviso es extremo en el país, pero en el Bajo Piura no marca nada: sin color.
  assert.match(html({ 200101: 4 }), /^<div class="notice">/);
});

// ---------- Tarjetas (app.js) ----------

// comun.js y app.js con lo mínimo del navegador que app.js toca al cargarse (como graficos.test.mjs).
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

test("tarjeta de la ciudad: caudal, estado, tendencia con su cambio, porcentaje del umbral siguiente y hora", () => {
  const c = cargarApp();
  const card = (ciudad) => {
    const data = datos({ ciudad });
    return c.with({ data }, "cityCard(data.stations[2], data)");
  };
  const html = card({ pct_next: 16.43 });
  assert.match(html, /<span class="num">148<\/span> <span class="unit">m³\/s<\/span>/);
  assert.match(html, /NORMAL/);
  assert.match(html, new RegExp(`Bajando · −9${NB}m³/s en 6${NB}h`));
  assert.match(html, new RegExp(`16${NB}% del umbral amarillo \\(900${NB}m³/s\\) · <span class="nowrap">dato de las 10:00</span>`));
  assert.match(html, /width: 16%/);
  assert.match(html, /Es la última estación antes del Bajo Piura\./);
  assert.match(card({ value: 1950, status: "rojo", next_threshold: null, pct_next: null }), new RegExp(`sobre el umbral rojo \\(1${NB}900${NB}m³/s\\)`));
  // Sin dato reciente: sin porcentaje ni tendencia; el último dato con su hora y, si estaba en color, el color punteado.
  const old = card({ value: 1402, status: "naranja", hace: 7, next_threshold: "red", pct_next: 73.8 });
  assert.match(old, /chip-old/);
  // D80: al lado del color punteado, la hora del último dato (antes, «SIN DATO RECIENTE»).
  assert.match(old, /DATO DE LAS 04:00/);
  assert.match(old, new RegExp(`Último dato, 04:00: 1${NB}402${NB}m³/s, NARANJA`));
  assert.doesNotMatch(old, /bp-bar|en 6/);
});

test("tarjetas de aguas arriba: caudal, estado y tendencia; la hora solo si no va en el encabezado; dato viejo", () => {
  const c = cargarApp();
  const data = datos({ tambo: { value: 843, status: "amarillo", trend: "subiendo" }, nacara: { value: 253, hace: 5 } });
  const card = (i, withTime) => c.with({ data, i, withTime }, "upstreamCard(data.stations[i], data, withTime)");
  const tambo = card(1, false);
  assert.match(tambo, /data-tone="amarillo"/);
  // En color, la etiqueta del estado con su ícono en lugar de la palabra (tests/js/bajo-fichas.test.mjs).
  assert.match(tambo, new RegExp(`<span><strong>Tambogrande</strong></span><span class="chip s-a bp-badge"><svg[^>]*><use href="#i-circle-alert"/></svg>AMARILLO</span><span class="bp-chip-v">843${NB}m³/s<span class="bp-sep"> · </span><span class="trend">subiendo<svg`));
  assert.doesNotMatch(tambo, /bp-chip-t/);
  assert.match(card(1, true), /<strong>Tambogrande<\/strong><span class="bp-sep"> · <\/span><span class="bp-chip-t">dato de las 10:00<\/span>/);
  const nacara = card(0, true);
  // D80: si estaba normal, se dice.
  assert.match(nacara, new RegExp(`sin dato reciente; a las 06:00 estaba normal, 253${NB}m³/s`));
  assert.match(nacara, /data-tone="none"/);
  assert.doesNotMatch(nacara, /bp-chip-t/);
});

test("notas de aguas arriba: un último dato en color con el plazo vencido dice en qué color estaba (D49)", () => {
  const c = cargarApp();
  const box = { innerHTML: "", hidden: true };
  const ids = { "h-up": { innerHTML: "" }, "bajo-up": { innerHTML: "" }, "bajo-notes": box };
  c.global.document.getElementById = (id) => ids[id] || null;
  const data = datos({ tambo: { value: 1200, status: "naranja", hace: 30 } });
  c.with({ data }, "renderUpstream(Object.fromEntries(data.stations.map((s) => [s.code, s])), data)");
  assert.equal(ids["h-up"].innerHTML, "Viene de aguas arriba");
  assert.match(ids["bajo-up"].innerHTML, /data-tone="none"><span><strong>Tambogrande<\/strong><\/span><span class="bp-chip-v">sin dato reciente, último 1.200.m³\/s el 14 dic a las 05:00/);
  assert.match(box.innerHTML, /<strong>Tambogrande:<\/strong> El último dato \(14 dic, 05:00\) estaba en naranja; la hora estimada de llegada a la ciudad ya pasó\./);
  assert.equal(box.hidden, false);
  // Con todo al día y tranquilo, sin notas, y la hora en el encabezado.
  c.with({ data: datos() }, "renderUpstream(Object.fromEntries(data.stations.map((s) => [s.code, s])), data)");
  assert.equal(ids["h-up"].innerHTML, 'Viene de aguas arriba<span class="bp-sep"> · </span><span class="bp-up-t">dato de las 10:00</span>');
  assert.equal(box.hidden, true);
});
