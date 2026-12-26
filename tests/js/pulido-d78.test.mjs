// D78 (resto de la auditoría del 20-dic): el nivel 4 con cuadriculado en los mapas y sus leyendas (D4) y los rótulos del
// mapa de la región de Quebradas a 11 px de la pantalla, sin taparse (D6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";

const AHORA = "2026-12-21T15:20:00Z";
const cuadro = (lon, lat, s = 0.2) => ({ type: "Polygon", coordinates: [[[lon, lat], [lon + s, lat], [lon + s, lat + s], [lon, lat + s], [lon, lat]]] });
const distrito = (ubigeo, name, lon, lat, province = "Piura") => ({ ubigeo, name, province, center: [lat + 0.1, lon + 0.1], geometry: cuadro(lon, lat) });

test("el patrón del nivel 4: cuadriculado diagonal (dos líneas), con su id y su escala", () => {
  const c = cargar({ ahora: AHORA });
  const p = c.run(`level4Pattern("lv-h4")`);
  assert.match(p, /^<pattern id="lv-h4" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate\(45\)">/);
  assert.match(p, /<rect class="h4-bg" width="7" height="7"\/><path class="h4-ln" d="M3\.5 0V7M0 3\.5H7"\/><\/pattern>$/);
  assert.match(c.run(`level4Pattern("mz-h4", 7, 0.25)`), /patternTransform="rotate\(45\) scale\(0\.25\)"/);
});

test("Lluvia: el mapa define el cuadriculado y la leyenda lleva la muestra de cada nivel", () => {
  const c = cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora: AHORA });
  const ds = [distrito("200101", "Piura", -80.7, -5.3), distrito("200104", "Castilla", -80.5, -5.3), distrito("200105", "Catacaos", -80.3, -5.3)];
  const levels = { 200101: { level: 4, share: 1 }, 200104: { level: 3, share: 1 } };
  const svg = c.with({ ds, levels }, "mapHtml(ds, levels)");
  assert.match(svg, /<defs><pattern id="lv-h4"/);
  assert.match(svg, /<path class="lv-d l4" data-ubigeo="200101"/);
  const keys = c.with({ ds, levels }, "legendHtml(ds, levels, [529])");
  assert.match(keys, /<li><i class="lv-sw l4"><\/i><span class="lv-pill l4">/);
  assert.match(keys, /<li><i class="lv-sw l3"><\/i><span class="lv-pill l3">/);
  assert.match(keys, /<li><i class="lv-sw"><\/i><span class="lv-pill none">Sin aviso<\/span> 1<\/li>/);
});

function quebradas() {
  const c = cargar({ archivos: ["js/comun.js", "js/quebradas.js"], ahora: AHORA });
  // Capitales: [nombre, código, rango (1 departamento, 2 provincia, 3 distrito), lat, lon].
  c.run(`Object.assign(QB, { capitals: {
    200101: ["Piura", "0001", 1, -5.2, -80.6], 200601: ["Sullana", "0001", 2, -5.2, -80.55],
    200104: ["Castilla", "0001", 3, -5.2, -80.62], 200801: ["Sechura", "0001", 2, -6.4, -80.6] } })`);
  // Piura, Sullana y Castilla, pegados; Sechura, lejos.
  const ds = [distrito("200101", "Piura", -80.7, -5.3), distrito("200601", "Sullana", -80.68, -5.3), distrito("200104", "Castilla", -80.72, -5.3),
    distrito("200801", "Sechura", -80.7, -6.5)];
  c.global.ctx = { districts: ds, byDistrict: { 200101: { n: 3, max: 4 } }, rw: null };
  return c;
}
const rotulos = (svg) => [...svg.matchAll(/<text class="qc-rl[^"]*"[^>]*>([^<]+)<\/text>/g)].map((m) => m[1]);

test("Quebradas: el nivel 4 de la región, sin cuadriculado desde D90; los rótulos a 11 px de la pantalla con --k", () => {
  const c = quebradas();
  const svg = c.run(`qcRegionMap(ctx, null, 1.5)`);
  assert.match(svg, /^<svg viewBox="-6 -6 572 \d+" style="--k:1\.500" role="img"/);
  assert.doesNotMatch(svg, /<pattern/);
  assert.match(svg, /<path class="qc-r q4" data-ubigeo="200101"/);
  // Sin un ancho que medir (pruebas), el de un teléfono de 360 px: 572 / 312 unidades por píxel.
  assert.match(c.run(`qcRegionMap(ctx, null)`), /style="--k:1\.833"/);
});

test("Quebradas: con la letra a 11 px, los rótulos que se tapan no salen; quedan el elegido y Piura primero", () => {
  const c = quebradas();
  // En la computadora (unidades chicas), Piura y Sullana caben; Castilla no es capital de provincia y no va.
  assert.deepEqual(rotulos(c.run(`qcRegionMap(ctx, null, 0.3)`)), ["Piura", "Sullana", "Sechura"]);
  // En el teléfono (unidades grandes), Sullana tapa a Piura: queda Piura.
  assert.deepEqual(rotulos(c.run(`qcRegionMap(ctx, null, 2)`)), ["Piura", "Sechura"]);
  // El elegido va primero aunque sea un distrito sin rango de provincia.
  const sel = c.run(`qcRegionMap(ctx, "200104", 2)`);
  assert.deepEqual(rotulos(sel), ["Castilla", "Sechura"]);
  assert.match(sel, /<text class="qc-rl t0 on"[^>]*>Castilla<\/text>/);
});
