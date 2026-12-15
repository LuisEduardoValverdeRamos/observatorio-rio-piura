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
