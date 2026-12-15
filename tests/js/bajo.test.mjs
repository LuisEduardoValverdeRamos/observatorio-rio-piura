// Página Bajo Piura (rediseño del 15-dic-2026): el veredicto (bajoVerdict), la tendencia con su cambio (trendText),
// el aviso de lluvias con el color de su nivel y sin fechas repetidas (rainNoticeHtml, rainTone, comun.js), y las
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
  "47E0415A": [10, 36, "en 11 crecidas de 2026, el pico tardó de 14 a 37 horas; la subida puede empezar antes"],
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

function datos({ nacara = {}, tambo = {}, ciudad = {}, avisos = [] } = {}) {
  return {
    generated_at_utc: new Date(AHORA - 0.5 * H).toISOString(), stale_after_minutes: 180, hydro_warnings: [], weather_warnings: avisos,
    stations: [estacion("47E0415A", nacara), estacion("47E0522C", { value: 320, ...tambo }), estacion("210503", { value: 148, trend: "bajando", delta6: -8.71, ...ciudad })],
  };
}

const veredicto = (data) => cargar({ ahora: AHORA }).with({ data }, "bajoVerdict(data)");

// ---------- Veredicto ----------

test("veredicto: con aguas arriba tranquilo y sin aviso de lluvias, una oración sin nombres de estaciones", () => {
  assert.equal(veredicto(datos()), "Por ahora no viene una crecida por el río.");
});

test("veredicto: tranquilo, con un aviso de lluvias fuerte o más vigente para el Piura, en negrita", () => {
  assert.equal(veredicto(datos({ avisos: [aviso()] })),
    "Por ahora no viene una crecida por el río. <strong>Pero rige un aviso de lluvias de nivel extremo hasta el 17 dic:</strong> "
    + "la lluvia puede inundar calles y drenes aunque el río siga normal.");
  // De dos, el de mayor nivel; el próximo, el moderado, el vencido, el de otra cosa y el que solo rige en el Bajo Chira no cuentan.
  const otros = [
    aviso({ number: 1, level: "Fuerte", code: 3, end: "domingo, 20 de diciembre de 2026 a las 23:59 horas" }),
    aviso({ number: 2, status: "Próximo", end: "lunes, 21 de diciembre de 2026 a las 23:59 horas" }),
    aviso({ number: 3, level: "Moderada", code: 2 }),
    aviso({ number: 4, end: "lunes, 14 de diciembre de 2026 a las 23:59 horas" }),
    aviso({ number: 5, title: "INCREMENTO DE TEMPERATURA DIURNA EN LA COSTA Y SIERRA" }),
    aviso({ number: 6, points: ["Bajo Chira (Sullana)"], end: "sábado, 19 de diciembre de 2026 a las 23:59 horas" }),
  ];
  assert.match(veredicto(datos({ avisos: [...otros, aviso()] })), /nivel extremo hasta el 17 dic:/);
  assert.match(veredicto(datos({ avisos: otros })), /nivel fuerte hasta el 20 dic:/);
  assert.equal(veredicto(datos({ avisos: otros.slice(1) })), "Por ahora no viene una crecida por el río.");
  // Un latest.json anterior a los lugares de cada aviso: cuenta.
  const { points, ...sinLugares } = aviso();
  assert.match(veredicto(datos({ avisos: [sinLugares] })), /^Por ahora no viene una crecida por el río\. <strong>Pero rige/);
});

test("veredicto: con una crecida en camino, la frase de bajoSummary con su llegada y su base, y el aviso aparte", () => {
  const data = datos({ tambo: { value: 843, status: "amarillo", trend: "subiendo", delta6: 520 }, avisos: [aviso()] });
  assert.equal(veredicto(data),
    "Hacia el Bajo Piura: Tambogrande en amarillo. Esa agua llegaría a la ciudad entre el 15 dic a las 17:00 y el 16 dic a las 04:00 "
    + "(estimación del observatorio: en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro). "
    + "<strong>Además, rige un aviso de lluvias de nivel extremo hasta el 17 dic.</strong>");
  // Subiendo sin color también es «no tranquilo».
  assert.match(veredicto(datos({ nacara: { trend: "subiendo", delta6: 60 } })), /^Hacia el Bajo Piura: el caudal sube en Puente Ñácara\. Esa agua llegaría/);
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

test("aviso de lluvias: dos vigentes con la misma fecha en una frase; con fechas distintas o próximos, el detalle", () => {
  const c = cargar({ ahora: AHORA });
  const html = (avisos) => c.with({ data: { weather_warnings: avisos } }, "rainNoticeHtml(data)");
  assert.match(html([aviso(), aviso({ number: 519 })]), /<\/strong> Dos avisos vigentes hasta el 17 dic\. Incluye /);
  assert.doesNotMatch(html([aviso(), aviso({ number: 519 })]), /uno vigente/);
  assert.match(html([aviso({ end: "lunes, 14 de diciembre de 2026 a las 23:59 horas" }), aviso({ number: 519 })]),
    /Dos avisos: uno vigente hasta el 14 dic y otro vigente hasta el 17 dic\./);
  assert.match(html([aviso(), aviso({ number: 520, status: "Próximo", start: "jueves, 17 de diciembre de 2026 a las 00:00 horas" })]),
    /Dos avisos: uno vigente hasta el 17 dic y otro del 17 dic al 17 dic\./);
  assert.match(html([aviso()]), /<\/strong> Vigente hasta el 17 dic\./);
});

test("aviso de lluvias: el color de su nivel (moderado amarillo, fuerte naranja, extremo rojo)", () => {
  const c = cargar({ ahora: AHORA });
  const tone = (w) => c.with({ w }, "rainTone(w)");
  assert.equal(tone({ level: "Moderada", level_code: 2 }), "amarillo");
  assert.equal(tone({ level: "Fuerte", level_code: 3 }), "naranja");
  assert.equal(tone({ level: "Extrema", level_code: 4 }), "rojo");
  assert.equal(tone({ level: "Fuerte" }), "naranja");
  assert.equal(tone({ level: "Bajo", level_code: 1 }), "");
  const html = (avisos) => c.with({ data: { weather_warnings: avisos } }, "rainNoticeHtml(data)");
  assert.match(html([aviso()]), /^<div class="notice rain-rojo">/);
  assert.match(html([aviso({ level: "Fuerte", code: 3 })]), /^<div class="notice rain-naranja">/);
  // Con varios, el color del de mayor nivel, que es el que nombra la línea.
  assert.match(html([aviso({ level: "Fuerte", code: 3 }), aviso({ number: 2 })]), /^<div class="notice rain-rojo">.*nivel extremo\./);
});
