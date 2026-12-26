// El veredicto del Bajo Piura (bajoVerdict, comun.js): el de los lugares de Mi zona con Puente Eguiguren de referencia. Fue
// el de la página Bajo Piura (rediseño del 15-dic-2026) hasta D94; con ella se fueron la tendencia con su cambio
// (trendText), el recuadro del aviso de lluvias (rainNoticeHtml, bajoRainClause) y las tarjetas de la ciudad y de aguas
// arriba (cityCard, upstreamCard), que se probaban aquí.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const H = 3600e3;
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

const veredicto = (data, rain) => cargar({ ahora: AHORA }).with({ data, rain }, "bajoVerdict(data, rain)");
// La frase del aviso de lluvias del lugar, como la arma Mi zona (placeRainClause, ya escapada).
const LLUVIA = "rige un aviso de lluvias de nivel 3 (fuerte) hasta el 17 dic";

// ---------- Veredicto ----------

test("veredicto: con aguas arriba tranquilo y sin aviso de lluvias, una oración sin nombres de estaciones", () => {
  assert.equal(veredicto(datos()), "Por ahora no viene una crecida por el río.");
});

test("veredicto: tranquilo, con el aviso de lluvias del lugar en negrita; sin él, nada de lluvias (D94)", () => {
  assert.equal(veredicto(datos({ avisos: [aviso()], niveles: NIVELES }), LLUVIA),
    "Por ahora no viene una crecida por el río. <strong>Pero rige un aviso de lluvias de nivel 3 (fuerte) hasta el 17 dic:</strong> "
    + "la lluvia puede inundar calles y drenes aunque el río siga normal.");
  // D94: sin la frase del lugar, ninguna: la del Bajo Piura entero (bajoRainClause) era de la página.
  assert.equal(veredicto(datos({ avisos: [aviso()], niveles: NIVELES })), "Por ahora no viene una crecida por el río.");
  assert.equal(veredicto(datos({ avisos: [aviso()], niveles: NIVELES }), ""), "Por ahora no viene una crecida por el río.");
});

test("veredicto: con una crecida en camino, la frase de bajoSummary con su llegada y su base, y el aviso aparte", () => {
  const data = datos({ tambo: { value: 843, status: "amarillo", trend: "subiendo", delta6: 520 }, avisos: [aviso()], niveles: NIVELES });
  assert.equal(veredicto(data, LLUVIA),
    "Hacia el Bajo Piura: Tambogrande en amarillo. Esa agua llegaría a la ciudad entre el 15 dic a las 17:00 y el 16 dic a las 04:00 "
    + "(estimación del observatorio: en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro). "
    + "<strong>Además, rige un aviso de lluvias de nivel 3 (fuerte) hasta el 17 dic.</strong>");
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
