import assert from "node:assert/strict";
import { test } from "node:test";

import { DISTRITOS, PROFUNDIDADES, TENDENCIAS, TIPOS } from "../src/listas.js";
import { cleanText, toCell, validate } from "../src/validar.js";
import { NOW, reportForm } from "./dobles.js";

test("un reporte completo pasa y la ubicación queda en la celda de 0,005°", () => {
  const result = validate(reportForm({ lat: "-5.27183", lon: "-80.68021", detalle: "  El agua  entró\npor la pista " }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.data.lat, -5.27);
  assert.equal(result.data.lon, -80.68);
  assert.equal(result.data.detalle, "El agua entró por la pista");
  assert.equal(result.data.visto.toISOString(), "2026-12-05T18:30:00.000Z");
});

test("el redondeo nunca deja más de tres decimales", () => {
  for (const v of [-5.27249, -5.2725, -80.62499, -4.88013, -6.0, -3.9025]) {
    const cell = toCell(v);
    assert.ok(Math.abs(cell - v) <= 0.0025 + 1e-9, `${v} → ${cell}`);
    assert.match(String(cell), /^-?\d+(\.\d{1,3})?$/);
    assert.equal(Math.abs(Math.round(cell * 1000)) % 5, 0);
  }
});

test("solo se aceptan valores de las listas cerradas", () => {
  const result = validate(reportForm({ tipo: "tsunami", profundidad: "1 metro", tendencia: "rapido", distrito: "lima" }), NOW);
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ["distrito", "profundidad", "tendencia", "tipo"]);
});

test("las listas tienen todos los valores del formulario", () => {
  assert.equal(Object.keys(TIPOS).length, 8);
  assert.ok(TIPOS.sin_agua && PROFUNDIDADES.no_se && TENDENCIAS.no_se && DISTRITOS.otro && DISTRITOS.catacaos);
});

test("faltan los campos obligatorios", () => {
  const result = validate(new FormData(), NOW);
  assert.equal(result.ok, false);
  for (const field of ["tipo", "profundidad", "distrito", "lugar", "visto", "consentimiento"]) assert.ok(result.errors[field], field);
  assert.equal(result.errors.tendencia, undefined, "la tendencia es opcional");
});

test("«en mi zona no hay inundación» no lleva profundidad ni tendencia", () => {
  const result = validate(reportForm({ tipo: "sin_agua", profundidad: "", tendencia: "sube" }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.data.profundidad, null);
  assert.equal(result.data.tendencia, null);
});

test("largos máximos: lugar 120 y texto 280 caracteres", () => {
  assert.equal(validate(reportForm({ lugar: "ñ".repeat(120), detalle: "á".repeat(280) }), NOW).ok, true);
  const result = validate(reportForm({ lugar: "x".repeat(121), detalle: "y".repeat(281) }), NOW);
  assert.ok(result.errors.lugar && result.errors.detalle);
  assert.ok(validate(reportForm({ lugar: " a " }), NOW).errors.lugar);
});

test("la ubicación debe estar en la región Piura y venir completa", () => {
  assert.ok(validate(reportForm({ lat: "-12.05", lon: "-77.04" }), NOW).errors.ubicacion, "Lima");
  assert.ok(validate(reportForm({ lat: "-5.2" }), NOW).errors.ubicacion, "falta la longitud");
  assert.ok(validate(reportForm({ lat: "abc", lon: "-80.6" }), NOW).errors.ubicacion);
  assert.equal(validate(reportForm({ lat: "", lon: "" }), NOW).data.lat, null);
});

test("la hora vista no puede ser futura ni de hace más de 7 días", () => {
  assert.ok(validate(reportForm({ visto: "2026-12-05T15:00-05:00" }), NOW).errors.visto, "una hora en el futuro");
  assert.equal(validate(reportForm({ visto: "2026-12-05T14:10-05:00" }), NOW).ok, true, "10 minutos de margen");
  assert.ok(validate(reportForm({ visto: "2026-11-27T14:00-05:00" }), NOW).errors.visto, "8 días");
  assert.ok(validate(reportForm({ visto: "ayer en la tarde" }), NOW).errors.visto);
  assert.ok(validate(reportForm({ visto: "2026-12-05T13:30" }), NOW).errors.visto, "sin zona horaria");
});

test("el consentimiento debe traer la versión aceptada", () => {
  assert.ok(validate(reportForm({ consentimiento: "" }), NOW).errors.consentimiento);
  assert.ok(validate(reportForm({ consentimiento: "si" }), NOW).errors.consentimiento);
  assert.equal(validate(reportForm({ consentimiento: "v2" }), NOW).data.consentimiento, "v2");
});

test("se quitan caracteres de control e invisibles", () => {
  const invisible = String.fromCodePoint(0x0, 0x200b, 0x200f, 0x202e, 0x2066, 0xfeff);
  assert.equal(cleanText(`Calle${invisible[0]} Lima${invisible.slice(1)} 12\t`), "Calle Lima 12");
});

test("los fuentes no contienen caracteres invisibles escritos tal cual", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = new URL("../src/", import.meta.url);
  for (const name of readdirSync(dir)) {
    const text = readFileSync(new URL(name, dir), "utf8");
    assert.ok(![...text].some((ch) => /[\p{Cf}]/u.test(ch)), name);
  }
});
