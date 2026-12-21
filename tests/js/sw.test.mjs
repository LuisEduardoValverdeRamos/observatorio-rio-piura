// Copia sin conexión (site/sw.js): red primero siempre, copia solo si la red falla, y nada del mapa interactivo.
// El service worker corre en node:vm con una red y un almacenamiento de juguete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SITIO = "https://ejemplo.github.io/observatorio-rio-piura/";
const FUENTE = readFileSync(new URL("../../site/sw.js", import.meta.url), "utf8");

class Copias {
  constructor() { this.m = new Map(); }
  async put(key, res) {
    this.m.set(String(key), { body: await res.arrayBuffer(), status: res.status, statusText: res.statusText, headers: [...res.headers] });
  }
  async match(key) {
    const e = this.m.get(String(key));
    return e ? new Response(e.body, { status: e.status, statusText: e.statusText, headers: e.headers }) : undefined;
  }
}
class Almacen {
  constructor() { this.c = new Map(); }
  async open(name) { if (!this.c.has(name)) this.c.set(name, new Copias()); return this.c.get(name); }
  async keys() { return [...this.c.keys()]; }
  async delete(name) { return this.c.delete(name); }
}

// Respuesta de la red como la vería el service worker: del mismo sitio («basic»).
function deLaRed(body, { status = 200, redirected = false, type = "basic" } = {}) {
  const res = new Response(body, { status, headers: { "Content-Type": "text/plain" } });
  Object.defineProperty(res, "type", { value: type });
  Object.defineProperty(res, "redirected", { value: redirected });
  return res;
}

function cargarSw() {
  const handlers = {};
  const red = { conectada: true, pedidos: [], responder: (url, n) => deLaRed(`${url} #${n}`) };
  const caches = new Almacen();
  const self = {
    addEventListener: (tipo, fn) => { handlers[tipo] = fn; },
    registration: { scope: SITIO },
    location: new URL(SITIO + "sw.js"),
    skipWaiting() {},
    clients: { reclamado: false, async claim() { this.reclamado = true; } },
  };
  const fetch = async (req) => {
    const url = typeof req === "string" ? req : req.url;
    red.pedidos.push(url);
    if (!red.conectada) throw new TypeError("Failed to fetch");
    return red.responder(url, red.pedidos.length);
  };
  vm.runInContext(FUENTE, vm.createContext({ self, caches, fetch, Request, Response, Headers, URL, console }), { filename: "sw.js" });
  const evento = (extra) => ({ esperas: [], waitUntil(p) { this.esperas.push(p); }, ...extra });
  return {
    handlers, red, caches, self,
    // Pedido de la página: null si el service worker no lo toma (va directo a la red).
    async pedir(url, init) {
      const ev = evento({ request: new Request(url, init), respondWith(p) { this.respuesta = p; } });
      handlers.fetch(ev);
      if (!ev.respuesta) return null;
      const res = await ev.respuesta;
      await Promise.all(ev.esperas);
      return res;
    },
    async avisar(data) {
      const ev = evento({ data });
      handlers.message(ev);
      await Promise.all(ev.esperas);
    },
    async activar() {
      const ev = evento({});
      handlers.activate(ev);
      await Promise.all(ev.esperas);
    },
  };
}

test("con red, siempre la respuesta de la red, aunque haya copia", async () => {
  const sw = cargarSw();
  const url = SITIO + "data/latest.json";
  assert.equal(await (await sw.pedir(url)).text(), `${url} #1`);
  const otra = await sw.pedir(url);
  assert.equal(await otra.text(), `${url} #2`);
  assert.equal(otra.headers.get("X-Observatorio-Copia"), null);
});

test("sin red, la última copia, marcada como copia", async () => {
  const sw = cargarSw();
  const url = SITIO + "data/latest.json";
  await sw.pedir(url);
  await sw.pedir(url);
  sw.red.conectada = false;
  const res = await sw.pedir(url);
  assert.equal(await res.text(), `${url} #2`);
  assert.equal(res.headers.get("X-Observatorio-Copia"), "1");
  assert.equal(res.headers.get("Content-Type"), "text/plain");
});

test("sin red y sin copia, el error normal del navegador", async () => {
  const sw = cargarSw();
  sw.red.conectada = false;
  await assert.rejects(sw.pedir(SITIO + "glosario.html"), /Failed to fetch/);
});

test("la carpeta y su index.html son la misma página", async () => {
  const sw = cargarSw();
  await sw.pedir(SITIO);
  sw.red.conectada = false;
  assert.equal(await (await sw.pedir(SITIO + "index.html")).text(), `${SITIO} #1`);
  // El ancla no va al servidor: #estacion=… abre la misma copia.
  assert.equal(await (await sw.pedir(SITIO + "#estacion=210503")).text(), `${SITIO} #1`);
});

test("no guarda errores, redirecciones ni respuestas de otro servidor", async () => {
  const sw = cargarSw();
  const casos = { "a.html": { status: 404 }, "b.html": { redirected: true }, "c.html": { type: "opaque" } };
  sw.red.responder = (url) => deLaRed("x", casos[url.slice(SITIO.length)]);
  for (const nombre of Object.keys(casos)) await sw.pedir(SITIO + nombre);
  sw.red.conectada = false;
  for (const nombre of Object.keys(casos)) await assert.rejects(sw.pedir(SITIO + nombre), nombre);
});

test("no toma el mapa interactivo, las teselas, el archivo histórico ni pedidos que no son GET", async () => {
  const sw = cargarSw();
  const fuera = [
    SITIO + "vendor/maplibre-gl-4.7.1/maplibre-gl.js",
    SITIO + "vendor/maplibre-gl-4.7.1/maplibre-gl.css",
    SITIO + "geo/cuencas.json",
    SITIO + "js/mapa-interactivo.js",
    SITIO + "data/history/2026-12/210503.csv",
    "https://tile.openstreetmap.org/9/150/260.png",
    "https://ejemplo.github.io/otro-sitio/index.html",
  ];
  for (const url of fuera) assert.equal(await sw.pedir(url), null, url);
  assert.equal(await sw.pedir(SITIO + "data/latest.json", { method: "POST", body: "x" }), null);
  assert.equal(await sw.pedir(SITIO + "data/latest.json", { headers: { Range: "bytes=0-10" } }), null);
  assert.equal(sw.red.pedidos.length, 0);
  // Lo demás del sitio sí: uPlot, la letra, el boletín.
  for (const ruta of ["vendor/uplot-1.6.31/uPlot.iife.min.js", "vendor/inter-5.1.0/inter-subset-wght-normal.woff2", "data/boletin.txt"]) {
    assert.notEqual(await sw.pedir(SITIO + ruta), null, ruta);
  }
});

test("al activarse borra las copias de otras versiones y deja las ajenas", async () => {
  const sw = cargarSw();
  await sw.caches.open("observatorio-piura-viejo");
  await sw.caches.open("otra-cosa");
  await sw.pedir(SITIO + "index.html");
  await sw.activar();
  assert.deepEqual(await sw.caches.keys(), ["otra-cosa", "observatorio-piura-__VERSION__"]);
  assert.equal(sw.self.clients.reclamado, true);
});

test("guarda lo que la página bajó antes de que la controlara, una sola vez", async () => {
  const sw = cargarSw();
  const urls = [SITIO + "lluvia.html", SITIO + "css/style.css", SITIO + "vendor/maplibre-gl-4.7.1/maplibre-gl.js", "https://tile.openstreetmap.org/1/1/1.png", "no es una url"];
  await sw.avisar({ type: "guardar", urls });
  assert.deepEqual(sw.red.pedidos, [SITIO + "lluvia.html", SITIO + "css/style.css"]);
  await sw.avisar({ type: "guardar", urls });
  assert.equal(sw.red.pedidos.length, 2, "lo que ya tiene copia no se vuelve a pedir");
  await sw.avisar({ type: "otra cosa" });
  sw.red.conectada = false;
  assert.equal(await (await sw.pedir(SITIO + "lluvia.html")).text(), `${SITIO}lluvia.html #1`);
});

test("con el almacenamiento bloqueado, la red funciona igual y sin red queda el error normal", async () => {
  const sw = cargarSw();
  sw.caches.open = async () => { throw new Error("UnknownError: Unexpected internal error."); };
  const url = SITIO + "index.html";
  assert.equal(await (await sw.pedir(url)).text(), `${url} #1`);
  await sw.avisar({ type: "guardar", urls: [url] });
  sw.red.conectada = false;
  await assert.rejects(sw.pedir(url), /Failed to fetch/);
});

test("D2: al instalarse guarda «Qué hacer y teléfonos», y sin red se instala igual", async () => {
  const sw = cargarSw();
  const ev = { esperas: [], waitUntil(p) { this.esperas.push(p); } };
  sw.handlers.install(ev);
  await Promise.all(ev.esperas);
  assert.deepEqual(sw.red.pedidos, [SITIO + "que-hacer.html"]);
  // Sin conexión, la copia guardada al instalarse.
  sw.red.conectada = false;
  const copia = await sw.pedir(SITIO + "que-hacer.html");
  assert.equal(await copia.text(), `${SITIO}que-hacer.html #1`);
  assert.equal(copia.headers.get("X-Observatorio-Copia"), "1");
  // Sin red al instalarse: no falla.
  const otro = cargarSw();
  otro.red.conectada = false;
  const ev2 = { esperas: [], waitUntil(p) { this.esperas.push(p); } };
  otro.handlers.install(ev2);
  await Promise.all(ev2.esperas);
});
