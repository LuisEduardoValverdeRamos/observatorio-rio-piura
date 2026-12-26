// Escenarios del titular de la portada (headline en site/js/comun.js, D52). Los usan los tests del titular
// (reglas.test.mjs) y la prueba de paridad con el boletín de WhatsApp (tests/test_paridad_js.py, por medio de
// titular.mjs): el veredicto del boletín sale de las mismas reglas, portadas a Python.
import { fixture } from "./cargar.mjs";

const H = 3600e3;
const NBSP = " ";
const lima = (ms) => new Date(ms - 5 * H).toISOString().slice(0, 19) + "-05:00";
// Tiempos de tránsito a la ciudad y base de la estimación, de pipeline/config/transit.yml (use_for_eta).
const TRAMO = { "47E0415A": [10, 36], "47E0522C": [7, 18] };
export const BASE_LLEGADA = {
  "47E0415A": "en 11 crecidas de 2026, el pico tardó de 14 a 37 horas y la subida puede empezar antes; esta ventana, de 10 a 36 horas desde Ñácara, se fijó con menos crecidas",
  "47E0522C": "en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro",
};

// ---------- Titular de la portada (D52) ----------
// Los 13 escenarios con que se revisó el titular el 5-dic (más los datos de la copia de pruebas), armados sobre
// tests/fixtures/latest.json con los tiempos de tránsito de transit.yml. Reloj: 10 minutos después de la copia.

const BASE = fixture();
export const T = Date.parse(BASE.generated_at_utc) + 10 * 60e3;
function base() {
  const d = structuredClone(BASE);
  for (const s of d.stations) {
    if (!TRAMO[s.code]) continue;
    const [a, b] = TRAMO[s.code];
    const t = Date.parse(s.time_local);
    s.downstream = [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: a, hours_max: b, source: "transit.yml",
      status: "estimate", eta_from_local: lima(t + a * H), eta_to_local: lima(t + b * H), basis: BASE_LLEGADA[s.code] }];
  }
  return d;
}
const st = (d, code) => d.stations.find((s) => s.code === code);
// Deja una estación con un valor, un estado y la hora de su dato (horas enteras antes del reloj), con 72 datos iguales.
function poner(s, { value, status, hace = 1, trend = "estable" }) {
  const t = Math.floor((T - hace * H) / H) * H;
  s.value = value; s.status = status; s.time_local = value === null ? null : lima(t); s.quality = value === null ? "missing" : "ok";
  // Revisión de D88: el umbral siguiente según el estado, como lo da el pipeline (run.py), para que la fila no diga «el
  // amarillo empieza en…» de una estación en amarillo.
  if (s.thresholds) s.next_threshold = { amarillo: "orange", naranja: "red", rojo: null }[status] ?? (status === "normal" ? "yellow" : s.next_threshold);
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

// [nombre, armar, lo que se espera del titular, horas del reloj después de generated_at_utc (si no, T)].
export const ESCENARIOS = [
  ["0. Copia de pruebas (28-nov): Simón Rodríguez en rojo", () => base(), {
    bajo: `Hacia el Bajo Piura: por Puente Ñácara pasó una crecida hace 36 h (máximo de 425${NBSP}m³/s). Esa agua puede estar en camino a la ciudad (estimación del observatorio).`,
    river: "Río Chira: rojo en Pte. Simón Rodríguez (Amotape).",
    time: "Actualizado a las 16:36, hora de Perú." }],
  // Con todo normal, una sola oración, la misma del boletín (13-dic).
  ["1. Todo normal", () => normal(base()), {
    bajo: "",
    river: "Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI." }],
  // Ñácara ya va con su color en la oración del Bajo Piura: no se repite.
  ["2. Aguas arriba en amarillo (Ñácara), ciudad normal", () => { const d = normal(base()); poner(st(d, "47E0415A"), { value: 700, status: "amarillo", trend: "subiendo" }); return d; }, {
    bajo: "Hacia el Bajo Piura: Puente Ñácara en amarillo. Esa agua llegaría a la ciudad entre el 29 nov a las 01:00 y el 30 nov a las 03:00 (estimación del observatorio: en 11 crecidas de 2026, el pico tardó de 14 a 37 horas y la subida puede empezar antes; esta ventana, de 10 a 36 horas desde Ñácara, se fijó con menos crecidas).",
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
    // D80: lo que dijo el último dato, en pasado y con su hora.
    river: "Ríos Piura y Chira: normales en su último dato y sin subir. Tambogrande no tiene dato después de las 08:00." }],
  ["8. Página al día, pero SENAMHI sin datos nuevos hace 7 h", () => {
    const d = base();
    for (const s of d.stations) if (["piura", "chira"].includes(s.river_id)) poner(s, { value: s.thresholds.yellow ? s.thresholds.yellow * 0.4 : 40, status: "normal", hace: 7 });
    return d;
  }, {
    river: "Ríos Piura y Chira: normales en su último dato y sin subir. Ninguna estación tiene dato después de las 09:00.",
    time: "Actualizado a las 16:36, hora de Perú, pero el último dato de SENAMHI es de las 09:00." }],
  // Un afluente en color va aparte, y solo si el cauce principal no pasa ningún umbral (revisión de D52).
  ["9. Solo un afluente en amarillo (San Pedro, Charanal)", () => { const d = normal(base()); poner(st(d, "47E08444"), { value: 70, status: "amarillo" }); return d; }, {
    river: "Ríos Piura y Chira: ninguna estación del cauce principal llega al amarillo de SENAMHI. Afluente del Piura: amarillo en San Pedro (río Charanal, Chulucanas)." }],
  // La ciudad va siempre que pase un umbral, aunque Ñácara esté peor (revisión de D52).
  ["10. Ñácara en naranja y la ciudad en amarillo", () => {
    const d = normal(base()); poner(st(d, "47E0415A"), { value: 1000, status: "naranja", trend: "subiendo" }); poner(st(d, "210503"), { value: 950, status: "amarillo" }); return d;
  }, {
    bajo: "Hacia el Bajo Piura: Puente Ñácara en naranja. Esa agua llegaría a la ciudad entre el 29 nov a las 01:00 y el 30 nov a las 03:00 (estimación del observatorio: en 11 crecidas de 2026, el pico tardó de 14 a 37 horas y la subida puede empezar antes; esta ventana, de 10 a 36 horas desde Ñácara, se fijó con menos crecidas).",
    river: "Río Piura en la ciudad: amarillo en Puente Eguiguren." }],
  ["11. Solo Alamor (afluente del Chira) en amarillo", () => { const d = normal(base()); poner(st(d, "47E0D438"), { value: 250, status: "amarillo" }); return d; }, {
    river: "Ríos Piura y Chira: ninguna estación del cauce principal llega al amarillo de SENAMHI. Afluente del Chira: amarillo en Alamor (río Alamor, Lancones)." }],
  ["12. Tambogrande en rojo sin dato reciente y la ciudad en amarillo", () => {
    const d = normal(base()); poner(st(d, "47E0522C"), { value: 1500, status: "rojo", hace: 6 }); poner(st(d, "210503"), { value: 950, status: "amarillo" }); return d;
  }, {
    bajo: "Hacia el Bajo Piura: Tambogrande en rojo (último dato a las 10:00; sin dato desde entonces). Esa agua llegaría a la ciudad entre el 28 nov a las 17:00 y el 29 nov a las 04:00 (estimación del observatorio con el último dato: en 5 crecidas de 2026 tardó de 7 a 18 horas; en una crecida grande, el tiempo puede ser otro).",
    river: "Río Piura en la ciudad: amarillo en Puente Eguiguren." }],
];
