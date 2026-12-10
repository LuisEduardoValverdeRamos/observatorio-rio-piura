// Carga de latest.json (startData en site/js/comun.js): la copia guardada en el teléfono se muestra primero, pero
// si no calza con el código no debe cortar la descarga; y la línea de la hora no dice que falló mientras descarga.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";
import { almacen, cargarPortada } from "./dom-juguete.mjs";

const CACHE_KEY = "observatorio-piura:latest";
const pausa = () => new Promise((r) => setImmediate(r));
// Los arreglos armados dentro del contexto vm tienen otro prototipo: deepEqual los compara por JSON.
const plano = (x) => JSON.parse(JSON.stringify(x));
const respuesta = (data, headers = {}) => ({ ok: true, status: 200, json: async () => data, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });

// Página con comun.js y solo la línea de la hora ([data-updated]). render dibuja esa línea y se cae si a los datos
// les falta weather_warnings, como pasaba en la portada con una copia de otra versión.
function pagina({ copia, ahora }) {
  const c = cargar({ ahora });
  const linea = { innerHTML: "" };
  const registro = [];
  const consola = [];
  const pedidos = [];
  Object.assign(c.global, {
    document: { querySelectorAll: (sel) => (sel === "[data-updated]" ? [linea] : []), querySelector: () => null, getElementById: () => null, addEventListener() {}, hidden: false },
    localStorage: almacen(copia ? { [CACHE_KEY]: JSON.stringify(copia) } : {}),
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    console: { log() {}, error: (...a) => consola.push(["error", String(a[0])]), warn: (...a) => consola.push(["warn", String(a[0])]) },
    fetch: (url) => new Promise((resolve, reject) => { pedidos.push({ url, resolve, reject }); }),
    registro,
  });
  c.run(`startData({
    render(data, fromCache) {
      renderHeader(data, fromCache);
      if (!data.weather_warnings) throw new TypeError("falta weather_warnings");
      registro.push([data.generated_at_utc, fromCache]);
    },
    failed() { registro.push(["falló"]); },
  })`);
  return { c, linea, registro, consola, pedidos };
}

test("una copia guardada que no calza se descarta y la descarga sigue", async () => {
  const net = fixture();
  const copia = { ...fixture(), generated_at_utc: "2026-11-28T20:36:22Z" };
  delete copia.weather_warnings;
  const p = pagina({ copia, ahora: net.generated_at_utc });
  assert.equal(p.pedidos.length, 1, "se pidió latest.json");
  assert.deepEqual(p.consola.map(([k, m]) => [k, m]), [["warn", "Copia guardada descartada:"]]);
  assert.equal(p.c.global.localStorage.getItem(CACHE_KEY), null, "la copia se borró del teléfono");
  p.pedidos[0].resolve(respuesta(net));
  await pausa();
  assert.deepEqual(plano(p.registro), [[net.generated_at_utc, false]]);
  assert.equal(JSON.parse(p.c.global.localStorage.getItem(CACHE_KEY)).generated_at_utc, net.generated_at_utc);
});

test("una copia que no calza y una descarga que falla: la página dice que no pudo cargar", async () => {
  const copia = fixture();
  delete copia.weather_warnings;
  const p = pagina({ copia, ahora: copia.generated_at_utc });
  p.pedidos[0].reject(new TypeError("Failed to fetch"));
  await pausa();
  assert.deepEqual(plano(p.registro), [["falló"]]);
});

test("con la copia en pantalla, mientras descarga dice «buscando datos nuevos…»; si falla, que no se pudo actualizar", async () => {
  const copia = fixture();
  const p = pagina({ copia, ahora: Date.parse(copia.generated_at_utc) + 3600e3 });
  assert.deepEqual(plano(p.registro), [[copia.generated_at_utc, true]]);
  assert.match(p.linea.innerHTML, /buscando datos nuevos…/);
  assert.doesNotMatch(p.linea.innerHTML, /no se pudo actualizar/);
  p.pedidos[0].reject(new TypeError("Failed to fetch"));
  await pausa();
  assert.match(p.linea.innerHTML, /no se pudo actualizar: se muestran los últimos datos guardados en este teléfono/);
  assert.doesNotMatch(p.linea.innerHTML, /buscando/);
});

test("con la copia en pantalla y la descarga bien, la línea no lleva notas de la copia", async () => {
  const copia = { ...fixture(), generated_at_utc: "2026-11-28T20:36:22Z" };
  const net = fixture();
  const p = pagina({ copia, ahora: net.generated_at_utc });
  p.pedidos[0].resolve(respuesta(net));
  await pausa();
  assert.deepEqual(plano(p.registro), [[copia.generated_at_utc, true], [net.generated_at_utc, false]]);
  assert.doesNotMatch(p.linea.innerHTML, /buscando|no se pudo actualizar/);
});

test("sin copia y sin conexión: failed()", async () => {
  const p = pagina({ ahora: fixture().generated_at_utc });
  assert.deepEqual(plano(p.registro), []);
  p.pedidos[0].reject(new TypeError("Failed to fetch"));
  await pausa();
  assert.deepEqual(plano(p.registro), [["falló"]]);
});

test("la portada se dibuja con un latest.json viejo que solo trae las estaciones", () => {
  const data = fixture();
  const viejo = { generated_at_utc: data.generated_at_utc, stale_after_minutes: 180, stations: data.stations };
  const c = cargarPortada({ ahora: data.generated_at_utc });
  assert.doesNotThrow(() => c.with({ viejo }, "render(viejo, true)"));
  assert.doesNotThrow(() => c.with({ data }, "render(data, false)"));
});

test("sin red, latest.json de la copia de sw.js cuenta como dato guardado", async () => {
  const data = fixture();
  const p = pagina({ ahora: Date.parse(data.generated_at_utc) + 3600e3 });
  p.pedidos[0].resolve(respuesta(data, { "x-observatorio-copia": "1" }));
  await pausa();
  assert.deepEqual(plano(p.registro), [[data.generated_at_utc, true]]);
  assert.match(p.linea.innerHTML, /no se pudo actualizar: se muestran los últimos datos guardados en este teléfono/);
  assert.equal(p.c.global.localStorage.getItem("observatorio-piura:latest"), null, "la copia de sw.js no reemplaza la del teléfono");
  assert.deepEqual(p.consola, []);
});

test("sin red, con la copia del teléfono que no calza, se usa la de sw.js", async () => {
  const nueva = fixture();
  const rota = { ...fixture(), generated_at_utc: "2026-11-28T19:36:22Z" };
  delete rota.weather_warnings;
  const p = pagina({ copia: rota, ahora: Date.parse(nueva.generated_at_utc) + 3600e3 });
  p.pedidos[0].resolve(respuesta(nueva, { "x-observatorio-copia": "1" }));
  await pausa();
  assert.deepEqual(plano(p.registro), [[nueva.generated_at_utc, true]]);
  assert.match(p.linea.innerHTML, /no se pudo actualizar/);
});
