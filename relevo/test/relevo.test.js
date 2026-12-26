// Relevo hacia la API de SENAMHI (D99): solo GET, con la clave, solo las rutas del pipeline; reenvía el User-Agent y
// devuelve el mismo código y el mismo cuerpo. Con fetch reemplazado (sin red).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import relevo, { ORIGEN, RUTAS, permitida } from "../src/index.js";

const ENV = { RELEVO_CLAVE: "clave-de-prueba" };
const BASE = "https://relevo-senamhi.ejemplo.workers.dev";
const CON_CLAVE = { "X-Relevo-Clave": "clave-de-prueba", "User-Agent": "ObservatorioPiura/1.0 (+https://ejemplo)" };
let pedidos = [];
const real = globalThis.fetch;
beforeEach(() => {
  pedidos = [];
  globalThis.fetch = async (url, init) => {
    pedidos.push({ url, init });
    return new Response(JSON.stringify({ ok: true, url }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
});
afterEach(() => { globalThis.fetch = real; });

const pedir = (path, init = {}) => relevo.fetch(new Request(BASE + path, { headers: CON_CLAVE, ...init }), ENV);

test("acepta las rutas que usa el pipeline y las pide a servicios.senamhi.gob.pe con su consulta", async () => {
  const ok = [
    "/api/hydrology/stations?product=MONITORING",
    "/api/hydrology/stations/210503/hydrogram?type=HOURLY&variable=FLOW&date=2026-12-26T14:00",
    "/api/hydrology/stations/47E0415A/hydrogram?type=DAILY&variable=FLOW&date=2026-12-26T14:00",
    "/api/risks/weather-warnings",
    "/api/risks/weather-warnings/540",
    "/api/risks/weather-warnings/by-location?latitude=-5.2&longitude=-80.6",
    "/api/station/variables/LLUVIA/stations",
    "/api/station/stations/actives",
    "/api/station/stations/105134/time-series",
    "/api/meteorology/observations?variable=PREC&date=2026-12-25&department=PIURA",
  ];
  for (const path of ok) {
    const res = await pedir(path);
    assert.equal(res.status, 200, path);
  }
  assert.deepEqual(pedidos.map((p) => p.url), ok.map((p) => ORIGEN + p));
  // El User-Agent del pipeline llega a SENAMHI; la clave no.
  for (const p of pedidos) {
    assert.equal(p.init.headers["User-Agent"], CON_CLAVE["User-Agent"]);
    assert.equal(p.init.method, "GET");
    assert.ok(!Object.keys(p.init.headers).some((k) => /clave/i.test(k)));
  }
});

test("rechaza otras rutas, otros métodos y la falta de clave, sin pedir nada a SENAMHI", async () => {
  for (const path of ["/", "/api/hydrology", "/api/hydrology/stations/210503", "/api/hydrology/x", "/api/station/stations/105134/otra",
    "/api/risks/weather-warnings/abc", "/api/meteorology/forecast", "/api/users", "/admin", "/api/hydrology/stations/../../x",
    "/api/station/variables/TEMP/stations"]) {
    assert.equal((await pedir(path)).status, 404, path);
  }
  assert.equal((await pedir("/api/hydrology/stations", { method: "POST" })).status, 405);
  assert.equal((await pedir("/api/hydrology/stations", { method: "HEAD" })).status, 405);
  assert.equal((await relevo.fetch(new Request(BASE + "/api/hydrology/stations"), ENV)).status, 403);
  assert.equal((await relevo.fetch(new Request(BASE + "/api/hydrology/stations", { headers: { "X-Relevo-Clave": "otra" } }), ENV)).status, 403);
  // Sin la clave configurada en el Worker, nadie pasa.
  assert.equal((await relevo.fetch(new Request(BASE + "/api/hydrology/stations", { headers: CON_CLAVE }), {})).status, 403);
  assert.equal(pedidos.length, 0);
});

test("devuelve el mismo código y el mismo cuerpo de SENAMHI; sin respuesta, 504 o 502", async () => {
  globalThis.fetch = async () => new Response("no existe", { status: 404, headers: { "Content-Type": "text/plain" } });
  const r = await pedir("/api/hydrology/stations/47E0522C/hydrogram?type=HOURLY");
  assert.equal(r.status, 404);
  assert.equal(await r.text(), "no existe");
  globalThis.fetch = async () => { const e = new Error("tope"); e.name = "TimeoutError"; throw e; };
  assert.equal((await pedir("/api/hydrology/stations")).status, 504);
  globalThis.fetch = async () => { throw new TypeError("red"); };
  assert.equal((await pedir("/api/hydrology/stations")).status, 502);
});

test("cada ruta del pipeline tiene su regla, y nada fuera de los cuatro prefijos", () => {
  const py = readFileSync(new URL("../../pipeline/sources/senamhi_api.py", import.meta.url), "utf8")
    + readFileSync(new URL("../../pipeline/geo_lluvia.py", import.meta.url), "utf8");
  // Las rutas del código, con un código de ejemplo donde va una variable.
  const rutas = [...py.matchAll(/get_json\(f"\{(SENAMHI_API|HYDRO)\}(\/[^"?]*)"/g), ...py.matchAll(/url = f"\{(SENAMHI_API|HYDRO)\}(\/[^"?]*)"/g)].map((m) => (m[1] === "HYDRO" ? "/api/hydrology" : "/api") + m[2].replace(/\{[^}]+\}/g, "210503"));
  assert.ok(rutas.length >= 9, rutas.join(", "));
  for (const r of rutas) assert.ok(permitida(r), `${r} no está en RUTAS`);
  for (const r of RUTAS) assert.match(r.source, /^\^\\\/api\\\/(hydrology|station|risks|meteorology)\\\//);
});

test("el tope de espera es menor que el del cliente del pipeline (60 s), pero no tan corto", async () => {
  const { TOPE_MS } = await import("../src/index.js");
  assert.ok(TOPE_MS >= 45000 && TOPE_MS < 60000, String(TOPE_MS));
});

test("wrangler.toml: el nombre del definitivo y los registros apagados", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^name = "relevo-senamhi"$/m);
  assert.match(toml, /\[observability\]\nenabled = false/);
  assert.doesNotMatch(toml, /RELEVO_CLAVE\s*=/);
});
