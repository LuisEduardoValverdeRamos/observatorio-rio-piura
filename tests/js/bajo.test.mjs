// El veredicto de los lugares de Mi zona con Puente Eguiguren de referencia (la ciudad y el Bajo Piura), con Catacaos. Fue
// bajoVerdict (comun.js), el de la página Bajo Piura hasta D94 y de Mi zona hasta D96; D98 lo borró y sus casos pasaron
// aquí al veredicto nuevo de la ficha (placeVerdict, mi-zona.js, D96): el estado del río en la ciudad, lo que viene de
// aguas arriba con su llegada y el aviso de lluvias, en tres oraciones como máximo y sin cifras.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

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

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
function veredicto(data) {
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.with({ P: PLACES }, "MZ = { frame: null, places: P, zones: {}, facts: {}, write: '', ravines_doc: '' }");
  return c.with({ data }, "plainText(placeVerdict(MZ.places.find((p) => p.id === 'catacaos'), data))").replace(/[\u00a0\u202f]/g, " ");
}
const CALMA = "El río Piura está normal en la ciudad y baja. Aguas arriba, Tambogrande y Puente Ñácara no suben.";

// ---------- Veredicto ----------

test("veredicto: con aguas arriba tranquilo y sin aviso de lluvias, el río en la ciudad y aguas arriba, sin crecida", () => {
  assert.equal(veredicto(datos()), CALMA);
});

test("veredicto: tranquilo, con el aviso de lluvias del lugar al final (sin él, nada de lluvias: el caso de arriba)", () => {
  assert.equal(veredicto(datos({ avisos: [aviso()], niveles: NIVELES })), `${CALMA} Hoy rige un aviso de lluvias de nivel 3.`);
});

test("veredicto: con una crecida en camino, quién viene y la ventana de llegada con «hoy» y «mañana», sin la base (va plegada en la fila)", () => {
  const data = datos({ tambo: { value: 843, status: "amarillo", trend: "subiendo", delta6: 520 }, avisos: [aviso()], niveles: NIVELES });
  assert.equal(veredicto(data), "El río Piura está normal en la ciudad y baja. Aguas arriba, Tambogrande está en amarillo: esa agua llegaría a la "
    + "ciudad entre hoy a las 17:00 y mañana a las 04:00. Hoy rige un aviso de lluvias de nivel 3.");
  assert.doesNotMatch(veredicto(data), /crecidas de 2026/);
  // Desde la mitad del amarillo (D82), una subida sin color sí da hora de llegada.
  assert.match(veredicto(datos({ nacara: { value: 400, trend: "subiendo", delta6: 60 } })), /Aguas arriba, Puente Ñácara sube: esa agua llegaría a la ciudad entre /);
  // D82: una subida chica (bajo la mitad del amarillo) no da hora de llegada.
  assert.equal(veredicto(datos({ nacara: { trend: "subiendo", delta6: 60 } })),
    "El río Piura está normal en la ciudad y baja. Aguas arriba, Puente Ñácara sube, lejos del amarillo de SENAMHI.");
});

test("veredicto: con dato viejo aguas arriba o en la ciudad, lo dice; nunca «no viene una crecida»", () => {
  assert.equal(veredicto(datos({ nacara: { hace: 5 }, tambo: { hace: 5 } })),
    "El río Piura está normal en la ciudad y baja. Aguas arriba, no hay dato reciente de Tambogrande y Puente Ñácara.");
  // Tambogrande cortado en naranja: conserva el color con su hora (D49) y la llegada desde su último dato.
  assert.equal(veredicto(datos({ tambo: { value: 1200, status: "naranja", hace: 5 } })),
    "El río Piura está normal en la ciudad y baja. Aguas arriba, Tambogrande estaba en naranja (último dato a las 06:00): esa agua llegaría a "
    + "la ciudad entre hoy a las 13:00 y mañana a las 00:00.");
  // La ciudad cortada, en color o subiendo.
  assert.equal(veredicto(datos({ ciudad: { value: 1402, status: "naranja", hace: 7 } })),
    "El río Piura en la ciudad estaba en naranja en su último dato, a las 04:00. Aguas arriba, Tambogrande y Puente Ñácara no suben.");
  assert.equal(veredicto(datos({ ciudad: { value: 950, status: "amarillo" } })),
    "El río Piura está en amarillo en la ciudad y baja. Aguas arriba, Tambogrande y Puente Ñácara no suben.");
  assert.equal(veredicto(datos({ ciudad: { trend: "subiendo", delta6: 40 } })),
    "El río Piura está normal en la ciudad, pero sube. Aguas arriba, Tambogrande y Puente Ñácara no suben.");
  assert.equal(veredicto(datos({ ciudad: { hace: 5 } })),
    "El río Piura en la ciudad estaba normal en su último dato, a las 06:00. Aguas arriba, Tambogrande y Puente Ñácara no suben.");
  // Con una sola estación de aguas arriba sin dato reciente, de esa no se dice que no sube (antes, bajoVerdict cuidaba no
  // decir «no viene una crecida» con dato viejo).
  const uno = veredicto(datos({ nacara: { hace: 5 } }));
  assert.match(uno, /de Puente Ñácara no hay dato reciente/);
  assert.doesNotMatch(uno, /Puente Ñácara no sube|y Puente Ñácara no suben/);
});

test("bajoVerdict y cityCalm ya no están en comun.js (D98)", () => {
  const comun = readFileSync(new URL("../../site/js/comun.js", import.meta.url), "utf8");
  assert.doesNotMatch(comun, /function bajoVerdict\(|function cityCalm\(/);
});
