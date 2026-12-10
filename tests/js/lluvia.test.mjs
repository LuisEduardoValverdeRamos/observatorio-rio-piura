// Lluvia: calificación de SENAMHI del día (percentiles 90, 95 y 99 de la estación) e intensidad por hora (AEMET).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const c = cargar({ ahora: "2026-12-10T16:00:00Z" });
const clase = (s) => c.with({ s }, "rainClass(s)");

test("la calificación sale del nivel de SENAMHI y, sin nivel, de su texto", () => {
  assert.equal(clase({ value_mm: 28.9, extreme: "Día extremadamente lluvioso", extreme_level: 3 }).label, "Día extremadamente lluvioso");
  assert.equal(clase({ value_mm: 24, extreme: "Día muy lluvioso", extreme_level: 2 }).level, 2);
  assert.equal(clase({ value_mm: 5, extreme: "Día lluvioso", extreme_level: null }).level, 1);
  assert.equal(clase({ value_mm: 5, extreme: "Día muy lluvioso", extreme_level: null }).level, 2);
  assert.equal(clase({ value_mm: 26.6, extreme: null, extreme_level: null }).label, "Sin calificación");
});

test("sin lluvia no hay calificación", () => {
  assert.equal(clase({ value_mm: 0, extreme: null, extreme_level: null }), null);
  assert.equal(clase(null), null);
});

test("el significado de cada clase se dice en días de cada 100", () => {
  assert.equal(c.run("rainClassMeaning(RAIN_CLASSES[3])"), "solo 1 de cada 100 días con lluvia allí llega a tanto");
  assert.equal(c.run("rainClassMeaning(RAIN_CLASSES[1])"), "solo 10 de cada 100 días con lluvia allí llegan a tanto");
  assert.equal(c.run("rainClassMeaning(RAIN_CLASSES[0])"), "");
});

test("intensidad por hora con los cortes de AEMET", () => {
  const word = (mm) => c.with({ mm }, "rainIntensity(mm)");
  assert.equal(word(0), "");
  assert.equal(word(null), "");
  assert.equal(word(0.1), "débil");
  assert.equal(word(2), "débil");
  assert.equal(word(2.1), "moderada");
  assert.equal(word(15), "moderada");
  assert.equal(word(15.1), "fuerte");
  assert.equal(word(30.5), "muy fuerte");
  assert.equal(word(60.1), "torrencial");
});
