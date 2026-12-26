// D76 (auditoría A4): el titular de la portada. a) La tendencia compuesta cuando el cambio de 3 h contradice al de 6 h;
// b) la oración del aviso de lluvias que tiene el boletín; c) si Puente Eguiguren sube, sus dos valores y horas. Con los
// relojes simulados de relojes.mjs: el latest.json de las 12:20 del 20 dic (dato de las 12:00), con Eguiguren de 380 a
// 420 m³/s en 6 horas, el aviso de lluvias 522 (hasta el 20 dic) y el 530 (del 21 al 23 dic). La paridad con el
// boletín está en tests/test_paridad_js.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada } from "./dom-juguete.mjs";
import { DATO, RELOJES } from "./relojes.mjs";

const H = 3600e3;
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
const T0 = Date.parse("2026-12-20T12:00:00-05:00");
const sin = (t) => t.replace(/[  ]/g, " ");
const PUNTOS = ["Bajo Piura (Catacaos)", "Cuenca media y alta del Piura (Chulucanas)", "Bajo Chira (Sullana)"];
const lluvia = (number, level, code, status, start, end) => ({ id: number, number, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level, level_code: code, status, start, end, points: PUNTOS, description: "" });

function datos() {
  const d = fixture();
  d.generated_at_utc = DATO;
  d.hydro_warnings = [];
  d.weather_warnings = [
    lluvia(522, "Extrema", 4, "Vigente", "viernes, 18 de diciembre de 2026 a las 00:00 horas", "domingo, 20 de diciembre de 2026 a las 23:59 horas"),
    lluvia(530, "Fuerte", 3, "Próximo", "lunes, 21 de diciembre de 2026 a las 00:00 horas", "miércoles, 23 de diciembre de 2026 a las 23:59 horas"),
  ];
  for (const s of d.stations) {
    const value = s.thresholds.yellow ? Math.round(s.thresholds.yellow * 50) / 100 : 50;
    Object.assign(s, { value, status: "normal", quality: "ok", time_local: lima(T0), peak_72h: null,
      trend: { delta_1h: 0, delta_3h: 0, delta_6h: 0, label: "estable" },
      series_72h: Array.from({ length: 72 }, (_, i) => [lima(T0 - (71 - i) * H).slice(0, 16), value]) });
    for (const l of s.downstream || []) l.eta_from_local = l.eta_to_local = null;
  }
  // D80: el aviso por distrito de cada día: el 522 da nivel 3 en Piura y 2 en Catacaos; el 530, nivel 2 en Piura.
  const dia = (date, number, level, districts) => ({ date, warnings: [{ number, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level }],
    districts: Object.fromEntries(Object.entries(districts).map(([u, l]) => [u, { level: l, share: 1 }])), places: {}, pending: [] });
  d.rain_warning_areas = [dia("2026-12-20", 522, 4, { 200101: 3, 200105: 2 }), dia("2026-12-21", 530, 3, { 200101: 2 })];
  const city = d.stations.find((s) => s.code === "210503");
  Object.assign(city, { value: 420, trend: { delta_1h: 6.67, delta_3h: 20, delta_6h: 40, label: "subiendo" } });
  city.series_72h.forEach((p, i) => { p[1] = i < 66 ? 380 : 380 + (i - 65) * (40 / 6); });
  return d;
}

const ESPERADO = {
  "13:10 del mismo día": {
    river: "Río Piura en la ciudad: sube en Puente Eguiguren, de 380 m³/s a las 06:00 a 420 m³/s a las 12:00. Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI.",
    // D80: el nivel de los distritos de Piura, no el del aviso (extremo en el país).
    rain: "Aviso de lluvias de SENAMHI para hoy en 2 de los 65 distritos de Piura: nivel 3 (fuerte) en 1 y nivel 2 (moderado) en 1; "
      + "rige hasta el 20 dic. La lluvia puede inundar calles aunque el río esté normal.",
    // D88: en la portada, solo el nivel más alto; con nivel 3 y la ciudad normal al día, «En la ciudad:».
    front: "aviso en 2 de los 65 distritos de Piura; lo más alto, nivel 3 (fuerte) en 1; rige hasta el 20 dic",
    city: true,
  },
  // D80: con el dato viejo, lo que dijo el último dato, en pasado, y la ciudad que subía.
  "00:30 del día siguiente": {
    river: "Ríos Piura y Chira: normales en su último dato, pero Puente Eguiguren subía. Ninguna estación tiene dato después del 20 dic a las 12:00.",
    rain: "Aviso de lluvias de SENAMHI para hoy: nivel 2 (moderado) en 1 de los 65 distritos de Piura; rige hasta el 23 dic. La lluvia puede inundar calles aunque el río esté normal.",
    front: "aviso en 1 de los 65 distritos de Piura, nivel 2 (moderado); rige hasta el 23 dic",
    city: false,
  },
  "30 horas después": {
    river: "Ríos Piura y Chira: normales en su último dato, pero Puente Eguiguren subía. Ninguna estación tiene dato después del 20 dic a las 12:00.",
    rain: "Aviso de lluvias de SENAMHI para hoy: nivel 2 (moderado) en 1 de los 65 distritos de Piura; rige hasta el 23 dic. La lluvia puede inundar calles aunque el río esté normal.",
    front: "aviso en 1 de los 65 distritos de Piura, nivel 2 (moderado); rige hasta el 23 dic",
    city: false,
  },
};

for (const [reloj, ahora] of Object.entries(RELOJES)) {
  test(`A4 b y c, reloj ${reloj}: el titular dice si Eguiguren sube (con dato al día) y lleva el aviso de lluvias que rige`, () => {
    const c = cargarPortada({ ahora });
    const h = c.with({ data: datos() }, "headline(data)");
    assert.equal(sin(h.river), ESPERADO[reloj].river);
    assert.equal(h.rain, ESPERADO[reloj].rain);
    // D87: la portada ya no lleva el titular («Situación a las HH:MM»); el aviso de lluvias va en su fila. D88: tras «Hoy:»,
    // y la oración de las calles en su línea solo con nivel 3 o 4 y la ciudad normal al día.
    c.with({ data: datos() }, "renderHeadline(data)");
    assert.match(c.run("state.headline"), /^<span class="hl-main">Situación a las \d\d:\d\d<\/span> <span class="hl-time">\S+ \d+ \S+ · hora de Perú<\/span>$/);
    const front = sin(c.with({ data: datos() }, "frontRowsHtml(data)"));
    assert.ok(front.includes(`<li><span class="hl-lab">Hoy:</span> ${ESPERADO[reloj].front}</li>`), front);
    assert.equal(front.includes("En la ciudad:</span> la lluvia puede inundar calles aunque el río esté normal"), ESPERADO[reloj].city);
  });
}

test("A4 c: Eguiguren en color y subiendo; sin dato al día no se dice que sube", () => {
  const c = cargarPortada({ ahora: RELOJES["13:10 del mismo día"] });
  const d = datos();
  const city = d.stations.find((s) => s.code === "210503");
  Object.assign(city, { value: 950, status: "amarillo", trend: { delta_1h: 10, delta_3h: 30, delta_6h: 70, label: "subiendo" } });
  assert.equal(sin(c.with({ data: d }, "headline(data).river")),
    "Río Piura en la ciudad: amarillo en Puente Eguiguren y sube de 880 m³/s a las 06:00 a 950 m³/s a las 12:00.");
  // Bajó en 6 h pero sube en las últimas 3: el valor de hace 3 horas.
  Object.assign(city, { value: 400, status: "normal", trend: { delta_1h: 8, delta_3h: 25, delta_6h: -40, label: "bajó y ahora sube" } });
  assert.match(sin(c.with({ data: d }, "headline(data).river")), /^Río Piura en la ciudad: sube en Puente Eguiguren, de 375 m³\/s a las 09:00 a 400 m³\/s a las 12:00\./);
  // Subió y ahora baja: no «sube».
  Object.assign(city, { trend: { delta_1h: -8, delta_3h: -25, delta_6h: 40, label: "subió y ahora baja" } });
  assert.doesNotMatch(c.with({ data: d }, "headline(data).river"), /sube/);
});

test("A4 a: la tendencia compuesta, con su palabra, su ícono y los dos cambios", () => {
  const c = cargar({ ahora: RELOJES["13:10 del mismo día"] });
  const s = { unit: "m3/s", trend: { delta_6h: 60, delta_3h: -40, label: "subió y ahora baja" } };
  // D94: sin trendText (era de la tarjeta de la página Bajo Piura): la palabra y el cambio de 3 h que la explica.
  assert.equal(sin(c.with({ s }, "TREND_WORD[s.trend.label] + trendRecent(s)")), "Subió y ahora baja, −40 m³/s en 3 h");
  assert.equal(c.run('TREND_ICON["subió y ahora baja"] + " " + TREND_ICON["bajó y ahora sube"]'), "trending-down trending-up");
  // La regla de trendLabel con su piso (18 m³/s para 360 m³/s).
  const label = (d6, d3) => c.with({ d6, d3 }, "trendLabel(d6, d3, 18)");
  assert.equal(label(60, -40), "subió y ahora baja");
  assert.equal(label(-60, 40), "bajó y ahora sube");
  assert.equal(label(60, -10), "subiendo");
  assert.equal(label(null, -40), "bajando");
  // Aguas arriba, la ola de la subida sigue en camino: el titular la dice y da la llegada.
  const d = datos();
  const nacara = d.stations.find((x) => x.code === "47E0415A");
  nacara.trend = { delta_1h: -10, delta_3h: -40, delta_6h: 60, label: "subió y ahora baja" };
  const p = cargarPortada({ ahora: RELOJES["13:10 del mismo día"] });
  assert.match(p.with({ data: d }, "headline(data).bajo"), /^Hacia el Bajo Piura: el caudal subió y ahora baja en Puente Ñácara\./);
});
