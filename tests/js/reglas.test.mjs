// Reglas de site/js/comun.js que usan la portada y las páginas con datos: llegada a la ciudad (D49), avisos de
// SENAMHI por estación, lo que viene hacia el Bajo Piura, grupos de estaciones y formato de cifras. Además, el
// titular de la portada (headline y worstStation, en principal.js, D52), cargado con un DOM de juguete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada } from "./dom-juguete.mjs";

const H = 3600e3;
const NBSP = " ";
// Reloj de las pruebas: 10-dic-2026, 16:00 en Lima.
const AHORA = Date.parse("2026-12-10T16:00:00-05:00");
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
const datos = (extra = {}) => ({ generated_at_utc: new Date(AHORA).toISOString(), stale_after_minutes: 180, stations: [], hydro_warnings: [], ...extra });
// Tiempos de tránsito a la ciudad de pipeline/config/transit.yml (use_for_eta).
const TRAMO = { "47E0415A": [10, 36], "47E0522C": [7, 18] };

// Estación con un dato de hace `hace` horas. tramo: [horas mín., horas máx.] hasta la ciudad, con la hora de llegada
// que calcula el pipeline para un dato al día. serie: valores horarios que terminan en el dato (el último va al final).
function estacion({ code = "X", name = "Prueba", value = 500, status = "normal", hace = 1, trend = "estable", tramo, serie, ...extra } = {}) {
  const t = AHORA - hace * H;
  const valores = serie || Array(72).fill(value);
  const s = {
    code, name, value, status, quality: "ok", unit: "m3/s", river: "Piura", basin: "Piura",
    thresholds: { yellow: 900, orange: 1290, red: 1900 }, time_local: lima(t), trend: { label: trend, delta_6h: 0 },
    series_72h: valores.map((v, i) => [lima(t - (valores.length - 1 - i) * H).slice(0, 16), v]),
    peak_72h: null, downstream: [], ...extra,
  };
  if (tramo) {
    const [a, b] = tramo;
    s.downstream = [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: a, hours_max: b,
      eta_from_local: hace <= 3 ? lima(t + a * H) : null, eta_to_local: hace <= 3 ? lima(t + b * H) : null }];
  }
  return s;
}
const nacara = (o = {}) => estacion({ code: "47E0415A", name: "Puente Ñácara", thresholds: { yellow: 647, orange: 830, red: 1100 }, tramo: TRAMO["47E0415A"], value: 300, ...o });
const tambo = (o = {}) => estacion({ code: "47E0522C", name: "Tambogrande", thresholds: { yellow: 760, orange: 1100, red: 1600 }, tramo: TRAMO["47E0522C"], value: 400, ...o });
const porCodigo = (...list) => Object.fromEntries(list.map((s) => [s.code, s]));

// ---------- Cifras ----------

test("num: coma decimal, espacio duro de miles y signo menos tipográfico", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(c.run("num(999)"), "999");
  assert.equal(c.run("num(1234.5)"), `1${NBSP}235`);
  assert.equal(c.run("num(1234.56, 1)"), `1${NBSP}234,6`);
  assert.equal(c.run("num(1000000)"), `1${NBSP}000${NBSP}000`);
  assert.equal(c.run("num(0.05, 2)"), "0,05");
  assert.equal(c.run("num(-5.25, 2)"), "−5,25");
  assert.equal(c.run("num(null)"), "—");
  assert.equal(c.run("num(NaN)"), "—");
});

test("val: unidad separada por espacio duro y decimales según la unidad", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(c.run('val(1900, "m3/s")'), `1${NBSP}900${NBSP}m³/s`);
  assert.equal(c.run('val(1.256, "m")'), `1,26${NBSP}m`);
  assert.equal(c.run('val(12.4, "mm")'), `12${NBSP}mm`);
  assert.equal(c.run('val(null, "m3/s")'), "sin dato");
  assert.equal(c.run('signed(12.4, "m3/s")'), `+12${NBSP}m³/s`);
  assert.equal(c.run('signed(-1234.6, "m3/s")'), `−1${NBSP}235${NBSP}m³/s`);
  assert.equal(c.run('signed(0.4, "m3/s")'), `±0${NBSP}m³/s`);
});

// ---------- Llegada a la ciudad (D49) ----------

test("travelWindow: ventana desde la hora del último dato con los tiempos de tránsito", () => {
  const c = cargar({ ahora: AHORA });
  const s = nacara({ hace: 1 });
  const t0 = AHORA - H;
  assert.deepEqual({ ...c.with({ s }, "travelWindow(s)") }, { from: t0 + 10 * H, to: t0 + 36 * H });
  // Sin tramo hacia la ciudad (Eguiguren, estaciones del Chira) no hay ventana.
  assert.equal(c.with({ s: estacion() }, "travelWindow(s)"), null);
  // Sánchez Cerro (PECHP) está en el tramo urbano: cuenta como la ciudad aunque no tenga código de SENAMHI.
  const pechp = estacion({ downstream: [{ to_code: null, to_name: "Puente Sánchez Cerro", hours_min: 2, hours_max: 4 }] });
  assert.deepEqual({ ...c.with({ s: pechp }, "travelWindow(s)") }, { from: t0 + 2 * H, to: t0 + 4 * H });
  // Un tramo sin horas no sirve para la ventana.
  const sinHoras = estacion({ downstream: [{ to_code: "210503", to_name: "Puente Eguiguren", hours_min: null, hours_max: null }] });
  assert.equal(c.with({ s: sinHoras }, "travelWindow(s)"), null);
});

test("arrival: con dato al día y sobre un umbral, la hora que calcula el pipeline", () => {
  const c = cargar({ ahora: AHORA });
  const s = nacara({ value: 700, status: "amarillo" });
  // El pipeline ya calculó la ventana: se usa esa, aunque no coincida con la cuenta desde la hora del dato.
  s.downstream[0].eta_from_local = lima(AHORA + 12 * H);
  const a = c.with({ s, data: datos() }, "arrival(s, data)");
  assert.equal(a.moving, true);
  assert.equal(a.old, false);
  assert.equal(a.from, AHORA + 12 * H);
  assert.equal(a.to, AHORA - H + 36 * H);
  assert.equal(a.text, "entre el 11 dic a las 04:00 y el 12 dic a las 03:00");
});

test("arrival: sin umbral ni subida no da hora; subiendo, sí", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos();
  assert.deepEqual({ ...c.with({ s: nacara(), data }, "arrival(s, data)") }, { text: "Sin subida ahora", moving: false });
  const sube = c.with({ s: tambo({ trend: "subiendo" }), data }, "arrival(s, data)");
  assert.equal(sube.moving, true);
  assert.equal(sube.text, "entre el 10 dic a las 22:00 y el 11 dic a las 09:00");
  // Una estación sin tramo hacia la ciudad no da hora aunque pase un umbral.
  assert.equal(c.with({ s: estacion({ value: 950, status: "amarillo" }), data }, "arrival(s, data).moving"), false);
  assert.deepEqual({ ...c.with({ s: nacara({ value: null }), data }, "arrival(s, data)") }, { text: "Sin dato", moving: false });
});

test("arrival: estación cortada sobre un umbral, estimación con el último dato", () => {
  const c = cargar({ ahora: AHORA });
  const a = c.with({ s: nacara({ value: 900, status: "naranja", hace: 5 }), data: datos() }, "arrival(s, data)");
  assert.equal(a.moving, true);
  assert.equal(a.old, true);
  assert.equal(a.from, AHORA - 5 * H + 10 * H);
  assert.equal(a.text, "entre el 10 dic a las 21:00 y el 11 dic a las 23:00");
});

test("arrival: estación cortada mientras subía (tendencia con la regla de D09)", () => {
  const c = cargar({ ahora: AHORA });
  // De 400 a 500 en 6 h: +100, más que el 5 % del valor (25) y que 5 m³/s.
  const serie = [...Array(66).fill(400), 420, 440, 460, 480, 490, 500];
  const a = c.with({ s: tambo({ value: 500, hace: 5, serie }), data: datos() }, "arrival(s, data)");
  assert.equal(c.with({ s: tambo({ value: 500, hace: 5, serie }) }, "lastTrend(s)"), "subiendo");
  assert.equal(a.moving, true);
  assert.equal(a.old, true);
});

test("arrival: plazo del dato viejo, 24 horas o fin de la ventana de llegada", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos();
  // 25 horas: vence aunque la ventana de Ñácara (hasta 36 h) siga abierta.
  const vieja = c.with({ s: nacara({ value: 900, status: "naranja", hace: 25 }), data }, "arrival(s, data)");
  assert.deepEqual({ ...vieja }, { text: "Sin dato reciente", moving: false, passed: false, old: true });
  // 20 horas en Tambogrande: la ventana (7 a 18 h) ya terminó.
  const pasada = c.with({ s: tambo({ value: 900, status: "amarillo", hace: 20 }), data }, "arrival(s, data)");
  assert.deepEqual({ ...pasada }, { text: "Sin dato reciente", moving: false, passed: true, old: true });
  assert.equal(c.with({ s: tambo({ value: 900, status: "amarillo", hace: 20 }), data }, "toneOf(s, data)"), "none");
  assert.equal(c.with({ s: tambo({ value: 900, status: "amarillo", hace: 17 }), data }, "toneOf(s, data)"), "amarillo");
});

test("windowText: el mismo día en una línea corta", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(c.run(`windowText(${AHORA}, ${AHORA + 4 * H})`), "el 10 dic, entre las 16:00 y las 20:00");
  assert.equal(c.run(`windowText(${AHORA}, ${AHORA + 10 * H})`), "entre el 10 dic a las 16:00 y el 11 dic a las 02:00");
});

// ---------- Avisos de SENAMHI por estación ----------

const aviso = (number, station, river, level, issued = "2026-12-10T10:00:00Z", extra = {}) => ({
  number, station, level, issued_utc: issued, title: `SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO ${river} - ESTACIÓN ${station}`, ...extra,
});

test("warningFor: el nombre se compara sin tildes ni espacios y gana el nivel mayor, luego el más reciente", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos({ hydro_warnings: [
    aviso(1, "TAMBO GRANDE", "PIURA", "amarillo", "2026-12-10T12:00:00Z"),
    aviso(2, "TAMBO GRANDE", "PIURA", "naranja", "2026-12-09T10:00:00Z"),
    aviso(3, "TAMBOGRANDE", "PIURA", "naranja", "2026-12-10T08:00:00Z"),
    aviso(4, "TAMBOGRANDE", "PIURA", "verde"),
    aviso(5, "TAMBOGRANDE", "PIURA", null),
  ] });
  assert.equal(c.with({ s: tambo(), data }, "warningFor(s, data).number"), 3);
});

test("warningFor: «Pte.» es «Puente» y un aviso de otro río no cuenta", () => {
  const c = cargar({ ahora: AHORA });
  const data = datos({ hydro_warnings: [aviso(1821, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "rojo"), aviso(1830, "SAN PEDRO", "TUMBES", "naranja")] });
  for (const name of ["Puente Simón Rodríguez", "Pte. Simón Rodríguez"]) {
    const s = estacion({ name, river: "Chira", basin: "Chira" });
    assert.equal(c.with({ s, data }, "warningFor(s, data).number"), 1821, name);
  }
  // San Pedro (río Charanal, cuenca del Piura) no es el San Pedro del Tumbes.
  const sanPedro = estacion({ name: "San Pedro", river: "Charanal", basin: "Piura" });
  assert.equal(c.with({ s: sanPedro, data }, "warningFor(s, data)"), null);
  // Un título sin río no descarta el aviso.
  const sinRio = datos({ hydro_warnings: [{ number: 9, station: "SAN PEDRO", level: "amarillo", title: "AVISO HIDROLÓGICO" }] });
  assert.equal(c.with({ s: sanPedro, data: sinRio }, "warningFor(s, data).number"), 9);
  // Sin la lista de avisos (latest.json viejo), ninguno.
  assert.equal(c.with({ s: sanPedro, data: { stations: [] } }, "warningFor(s, data)"), null);
});

test("sameRiverWarnings: avisos vigentes de otras estaciones del mismo río, una vez cada estación", () => {
  const c = cargar({ ahora: AHORA });
  const s = estacion({ name: "El Ciruelo", river: "Chira", basin: "Chira" });
  const data = datos({ hydro_warnings: [
    aviso(1821, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "rojo"),
    aviso(1822, "LA ARDILLA", "CHIRA", "amarillo"),
    aviso(1823, "LA ARDILLA", "CHIRA", "naranja"),
    aviso(1824, "EL TIGRE", "TUMBES", "amarillo"),
    aviso(1825, "ALAMOR", "CHIRA", "naranja", "2026-12-10T10:00:00Z", { status: "Próximo" }),
    aviso(1826, "LAGARTERA", "CHIRA", null),
  ] });
  assert.equal(c.with({ s, data }, "sameRiverWarnings(s, data)"), " Sí tenía avisos para Puente Simón Rodríguez (rojo) y La Ardilla (naranja), en el mismo río.");
  const uno = datos({ hydro_warnings: [aviso(1822, "LA ARDILLA", "CHIRA", "naranja")] });
  assert.equal(c.with({ s, data: uno }, "sameRiverWarnings(s, data)"), " Sí tenía uno para La Ardilla (naranja), en el mismo río.");
  assert.equal(c.with({ s, data: datos({ hydro_warnings: [aviso(1824, "EL TIGRE", "TUMBES", "rojo")] }) }, "sameRiverWarnings(s, data)"), "");
  // El nombre va escapado: es HTML.
  const raro = datos({ hydro_warnings: [aviso(1, "A<B", "CHIRA", "rojo")] });
  assert.match(c.with({ s, data: raro }, "sameRiverWarnings(s, data)"), /A&lt;b \(rojo\)/);
});

// ---------- Hacia el Bajo Piura ----------

function bajo(c, ...list) {
  return c.with({ by: porCodigo(...list), data: datos() }, "bajoSummary(by, data)");
}

test("bajoSummary: aguas arriba normal y sin subir", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(bajo(c, nacara(), tambo()), "aguas arriba (Ñácara y Tambogrande), caudal normal y sin subir.");
});

test("bajoSummary: sobre un umbral o subiendo, con la llegada rotulada como estimación del observatorio", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(bajo(c, nacara({ value: 700, status: "amarillo" }), tambo()),
    "Puente Ñácara en amarillo. Esa agua llegaría a la ciudad entre el 11 dic a las 01:00 y el 12 dic a las 03:00 (estimación del observatorio).");
  assert.equal(bajo(c, nacara(), tambo({ trend: "subiendo" })),
    "el caudal sube en Tambogrande. Esa agua llegaría a la ciudad entre el 10 dic a las 22:00 y el 11 dic a las 09:00 (estimación del observatorio).");
  // Con las dos, la ventana va de la primera llegada a la última.
  assert.equal(bajo(c, nacara({ value: 700, status: "amarillo" }), tambo({ value: 800, status: "amarillo" })),
    "Puente Ñácara en amarillo y Tambogrande en amarillo. Esa agua llegaría a la ciudad entre el 10 dic a las 22:00 y el 12 dic a las 03:00 (estimación del observatorio).");
});

test("bajoSummary: una estación cortada en color cuenta con su último dato (D49)", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(bajo(c, nacara({ value: 900, status: "naranja", hace: 5 }), tambo()),
    "Puente Ñácara en naranja (último dato a las 11:00; sin dato desde entonces). Esa agua llegaría a la ciudad entre el 10 dic a las 21:00 y el 11 dic a las 23:00 (estimación del observatorio con el último dato).");
  const serie = [...Array(66).fill(400), 420, 440, 460, 480, 490, 500];
  assert.equal(bajo(c, nacara(), tambo({ value: 500, hace: 5, serie })),
    "el caudal subía en Tambogrande (último dato a las 11:00; sin dato desde entonces). Esa agua llegaría a la ciudad entre el 10 dic a las 18:00 y el 11 dic a las 05:00 (estimación del observatorio con el último dato).");
});

test("bajoSummary: sin dato reciente y plazo vencido", () => {
  const c = cargar({ ahora: AHORA });
  assert.equal(bajo(c, nacara({ hace: 5 }), tambo({ hace: 8 })), "sin dato reciente de Puente Ñácara y Tambogrande.");
  // Un naranja de hace 25 horas ya no da color ni hora: se dice que no hay dato reciente.
  assert.equal(bajo(c, nacara({ value: 900, status: "naranja", hace: 25 }), tambo()), "sin dato reciente de Puente Ñácara.");
});

test("bajoSummary: una crecida que pasó por Ñácara puede estar en camino", () => {
  const c = cargar({ ahora: AHORA });
  const s = nacara({ peak_72h: { value: 600, time_local: lima(AHORA - 20 * H) } });
  assert.equal(bajo(c, s, tambo()),
    `por Puente Ñácara pasó una crecida hace 20 h (máximo de 600${NBSP}m³/s). Esa agua puede estar en camino a la ciudad (estimación del observatorio).`);
  // Un pico chico (menos de 300 m³/s) no cuenta.
  assert.equal(bajo(c, nacara({ value: 100, peak_72h: { value: 250, time_local: lima(AHORA - 20 * H) } }), tambo()),
    "aguas arriba (Ñácara y Tambogrande), caudal normal y sin subir.");
});

// ---------- Grupos de estaciones ----------

test("riverGroups: cauce del Piura, afluentes en la sierra, Chira y Tumbes de referencia", () => {
  const data = fixture();
  const c = cargar({ ahora: data.generated_at_utc });
  // Por JSON: los arreglos del contexto vm tienen otro prototipo y deepEqual los distingue.
  const g = JSON.parse(c.with({ data }, "JSON.stringify(riverGroups(data).map((g) => ({ id: g.id, codes: g.list.map((s) => s.code), context: !!g.context })))"));
  assert.deepEqual(g.map((x) => x.id), ["piura", "afluentes", "chira", "tumbes"]);
  assert.deepEqual(g[0].codes, ["47E0415A", "47E0522C", "210503"]);
  assert.deepEqual(g[1].codes, ["47E067B6", "47E074C0", "47E08444"]);
  assert.equal(g[2].codes.length, 6);
  assert.deepEqual(g.map((x) => x.context), [false, false, false, true]);
});

test("worstStation: peor color; a igual color, la de dato al día y luego la de más aguas abajo", () => {
  const c = cargarPortada({ ahora: AHORA });
  const data = datos();
  const w = (...list) => c.with({ list, data }, "worstStation(list, data)?.name ?? null");
  const s = (name, order, o) => estacion({ name, order, ...o });
  assert.equal(w(s("A", 1), s("B", 2)), null);
  assert.equal(w(s("A", 1, { value: 950, status: "amarillo" }), s("B", 2, { value: 1300, status: "naranja", hace: 5 })), "B");
  assert.equal(w(s("A", 2, { value: 950, status: "amarillo", hace: 5 }), s("B", 1, { value: 950, status: "amarillo" })), "B");
  assert.equal(w(s("A", 4, { value: 950, status: "amarillo" }), s("B", 2, { value: 950, status: "amarillo" })), "A");
  // Un naranja de hace 25 horas ya no cuenta.
  assert.equal(w(s("A", 1, { value: 1300, status: "naranja", hace: 25 })), null);
});

// ---------- Titular de la portada (D52) ----------
// Los 13 escenarios con que se revisó el titular el 5-dic (más los datos de la copia de pruebas), armados sobre
// tests/fixtures/latest.json con los tiempos de tránsito de transit.yml. Reloj: 10 minutos después de la copia.

const BASE = fixture();
const T = Date.parse(BASE.generated_at_utc) + 10 * 60e3;
function base() {
  const d = structuredClone(BASE);
  for (const s of d.stations) {
    if (!TRAMO[s.code]) continue;
    const [a, b] = TRAMO[s.code];
    const t = Date.parse(s.time_local);
    s.downstream = [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: a, hours_max: b, eta_from_local: lima(t + a * H), eta_to_local: lima(t + b * H) }];
  }
  return d;
}
const st = (d, code) => d.stations.find((s) => s.code === code);
// Deja una estación con un valor, un estado y la hora de su dato (horas enteras antes del reloj), con 72 datos iguales.
function poner(s, { value, status, hace = 1, trend = "estable" }) {
  const t = Math.floor((T - hace * H) / H) * H;
  s.value = value; s.status = status; s.time_local = value === null ? null : lima(t); s.quality = value === null ? "missing" : "ok";
  s.trend = { delta_1h: 0, delta_3h: 0, delta_6h: 0, label: value === null ? null : trend };
  s.series_72h = value === null ? [] : Array.from({ length: 72 }, (_, i) => [lima(t - (71 - i) * H).slice(0, 16), value]);
  s.peak_72h = value === null ? null : { value, time_local: s.time_local };
  for (const l of s.downstream) {
    l.eta_from_local = value === null ? null : lima(t + l.hours_min * H);
    l.eta_to_local = value === null ? null : lima(t + l.hours_max * H);
  }
}
function normal(d) {
  for (const s of d.stations) poner(s, { value: s.thresholds.yellow ? Math.round(s.thresholds.yellow * 50) / 100 : 50, status: "normal" });
  return d;
}

const ESCENARIOS = [
  ["0. Copia de pruebas (28-nov): Simón Rodríguez en rojo", () => base(), {
    bajo: `Hacia el Bajo Piura: por Puente Ñácara pasó una crecida hace 36 h (máximo de 425${NBSP}m³/s). Esa agua puede estar en camino a la ciudad (estimación del observatorio).`,
    river: "Río Chira: rojo en Pte. Simón Rodríguez (Amotape).",
    time: "Actualizado a las 16:36, hora de Perú." }],
  ["1. Todo normal", () => normal(base()), {
    bajo: "Hacia el Bajo Piura: aguas arriba (Ñácara y Tambogrande), caudal normal y sin subir.",
    river: "Ríos Piura y Chira: ninguna estación sobre un umbral de SENAMHI." }],
  // Ñácara ya va con su color en la oración del Bajo Piura: no se repite.
  ["2. Aguas arriba en amarillo (Ñácara), ciudad normal", () => { const d = normal(base()); poner(st(d, "47E0415A"), { value: 700, status: "amarillo", trend: "subiendo" }); return d; }, {
    bajo: "Hacia el Bajo Piura: Puente Ñácara en amarillo. Esa agua llegaría a la ciudad entre el 29 nov a las 01:00 y el 30 nov a las 03:00 (estimación del observatorio).",
    river: "" }],
  ["3a. Eguiguren cortado hace 6 h en rojo; el resto al día", () => { const d = normal(base()); poner(st(d, "210503"), { value: 1950, status: "rojo", hace: 6 }); return d; }, {
    bajo: "Hacia el Bajo Piura: aguas arriba (Ñácara y Tambogrande), caudal normal y sin subir.",
    river: "Río Piura en la ciudad: rojo en Puente Eguiguren a las 10:00; sin dato desde entonces." }],
  ["3b. Todo viejo: la página no se actualiza hace 5 h; Eguiguren en rojo", () => {
    const d = normal(base()); poner(st(d, "210503"), { value: 1950, status: "rojo" });
    d.generated_at_utc = new Date(T - 30 * 60e3).toISOString().replace(/\.\d+Z$/, "Z");
    return d;
  }, {
    bajo: "Hacia el Bajo Piura: sin dato reciente de Puente Ñácara y Tambogrande.",
    river: "Río Piura en la ciudad: rojo en Puente Eguiguren a las 15:00; sin dato desde entonces.",
    time: "Última actualización a las 16:16, hora de Perú." }, 5],
  ["4. Sin ningún dato de estaciones", () => { const d = base(); for (const s of d.stations) poner(s, { value: null, status: null }); return d; }, {
    bajo: "Hacia el Bajo Piura: sin dato reciente de Puente Ñácara y Tambogrande.",
    river: "Ríos Piura y Chira: sin dato reciente de SENAMHI.",
    time: "Actualizado a las 16:36, hora de Perú, pero SENAMHI no tiene datos de estos ríos en las últimas 72 horas." }],
  ["5. Chira peor que Piura (La Ardilla en naranja, Eguiguren en amarillo)", () => {
    const d = normal(base());
    poner(st(d, "210503"), { value: 950, status: "amarillo" }); poner(st(d, "47E09732"), { value: 1100, status: "naranja" }); poner(st(d, "47E0B1DE"), { value: 700, status: "amarillo" });
    return d;
  }, { river: "Río Chira: naranja en La Ardilla (Lancones). Río Piura en la ciudad: amarillo en Puente Eguiguren." }],
  ["6. Empate: amarillo en los dos ríos", () => {
    const d = normal(base()); poner(st(d, "210503"), { value: 950, status: "amarillo" }); poner(st(d, "47E9177A"), { value: 650, status: "amarillo" }); return d;
  }, { river: "Río Piura en la ciudad: amarillo en Puente Eguiguren. Río Chira: amarillo en El Ciruelo (Suyo, Ayabaca)." }],
  ["7. Todo normal, Tambogrande sin dato hace 8 h", () => { const d = normal(base()); poner(st(d, "47E0522C"), { value: 600, status: "normal", hace: 8 }); return d; }, {
    bajo: "Hacia el Bajo Piura: sin dato reciente de Tambogrande.",
    river: "Ríos Piura y Chira: ninguna estación con dato reciente sobre un umbral de SENAMHI; 1 sin dato reciente." }],
  ["8. Página al día, pero SENAMHI sin datos nuevos hace 7 h", () => {
    const d = base();
    for (const s of d.stations) if (["piura", "chira"].includes(s.river_id)) poner(s, { value: s.thresholds.yellow ? s.thresholds.yellow * 0.4 : 40, status: "normal", hace: 7 });
    return d;
  }, {
    river: "Ríos Piura y Chira: sin dato reciente de SENAMHI.",
    time: "Actualizado a las 16:36, hora de Perú, pero el último dato de SENAMHI es de las 09:00." }],
  // Un afluente en color va aparte, y solo si el cauce principal no pasa ningún umbral (revisión de D52).
  ["9. Solo un afluente en amarillo (San Pedro, Charanal)", () => { const d = normal(base()); poner(st(d, "47E08444"), { value: 70, status: "amarillo" }); return d; }, {
    river: "Ríos Piura y Chira: ninguna estación del cauce principal sobre un umbral de SENAMHI. Afluente del Piura: amarillo en San Pedro (río Charanal, Chulucanas)." }],
  // La ciudad va siempre que pase un umbral, aunque Ñácara esté peor (revisión de D52).
  ["10. Ñácara en naranja y la ciudad en amarillo", () => {
    const d = normal(base()); poner(st(d, "47E0415A"), { value: 1000, status: "naranja", trend: "subiendo" }); poner(st(d, "210503"), { value: 950, status: "amarillo" }); return d;
  }, {
    bajo: "Hacia el Bajo Piura: Puente Ñácara en naranja. Esa agua llegaría a la ciudad entre el 29 nov a las 01:00 y el 30 nov a las 03:00 (estimación del observatorio).",
    river: "Río Piura en la ciudad: amarillo en Puente Eguiguren." }],
  ["11. Solo Alamor (afluente del Chira) en amarillo", () => { const d = normal(base()); poner(st(d, "47E0D438"), { value: 250, status: "amarillo" }); return d; }, {
    river: "Ríos Piura y Chira: ninguna estación del cauce principal sobre un umbral de SENAMHI. Afluente del Chira: amarillo en Alamor (río Alamor, Lancones)." }],
  ["12. Tambogrande en rojo sin dato reciente y la ciudad en amarillo", () => {
    const d = normal(base()); poner(st(d, "47E0522C"), { value: 1500, status: "rojo", hace: 6 }); poner(st(d, "210503"), { value: 950, status: "amarillo" }); return d;
  }, {
    bajo: "Hacia el Bajo Piura: Tambogrande en rojo (último dato a las 10:00; sin dato desde entonces). Esa agua llegaría a la ciudad entre el 28 nov a las 17:00 y el 29 nov a las 04:00 (estimación del observatorio con el último dato).",
    river: "Río Piura en la ciudad: amarillo en Puente Eguiguren." }],
];

for (const [nombre, armar, esperado, horasDespues] of ESCENARIOS) {
  test(`titular: ${nombre}`, () => {
    const data = armar();
    const ahora = horasDespues ? Date.parse(data.generated_at_utc) + horasDespues * H : T;
    const c = cargarPortada({ ahora });
    const h = { ...c.with({ data }, "headline(data)") };
    const completo = { time: "Actualizado a las 16:36, hora de Perú.", ...esperado };
    for (const k of Object.keys(completo)) assert.equal(h[k], completo[k], k);
  });
}
