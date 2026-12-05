import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import worker, { cleanup, handleReport } from "../src/index.js";
import { NOW, ORIGIN, makeEnv, reportForm, reportRequest, sampleJpeg } from "./dobles.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function send(env, fields = {}, options = {}) {
  const res = await handleReport(await reportRequest(reportForm(fields, options.photo), options), env, options.now || NOW);
  return { res, data: await res.json() };
}

test("un reporte válido se guarda como «recibido» y se responde con su código", async () => {
  const env = makeEnv();
  const { res, data } = await send(env, { lat: "-5.27183", lon: "-80.68021" });
  assert.equal(res.status, 201);
  assert.match(data.codigo, /^R-[2-9A-HJKMNP-TW-Z]{4}$/);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  const [row] = env.DB.rows("SELECT * FROM reportes");
  assert.equal(row.codigo, data.codigo);
  assert.equal(row.estado, "recibido");
  assert.equal(row.lat_celda, -5.27);
  assert.equal(row.lon_celda, -80.68);
  assert.equal(row.visto_en, "2026-12-05T18:30:00Z");
  assert.equal(row.recibido_en, "2026-12-05T19:00:00Z");
  assert.equal(row.consentimiento, "v1");
  assert.equal(row.foto_estado, "ninguna");
  assert.equal(row.lugar_publico, null, "lo publicable lo escribe Luis al revisar");
});

test("el servidor vuelve a redondear la ubicación aunque llegue exacta", async () => {
  const env = makeEnv();
  await send(env, { lat: "-5.188123456", lon: "-80.62777777" });
  const [row] = env.DB.rows("SELECT lat_celda, lon_celda FROM reportes");
  assert.deepEqual(row, { lat_celda: -5.19, lon_celda: -80.63 });
});

test("campo trampa lleno: se responde bien pero no se guarda nada", async () => {
  const env = makeEnv();
  const { res, data } = await send(env, { sitio_web: "https://spam.example" });
  assert.equal(res.status, 201);
  assert.match(data.codigo, /^R-/);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
  assert.equal(env.DB.rows("SELECT * FROM envios").length, 0);
});

test("un error de validación devuelve el mensaje de cada campo", async () => {
  const env = makeEnv();
  const { res, data } = await send(env, { tipo: "otra_cosa", lugar: "" });
  assert.equal(res.status, 400);
  assert.ok(data.campos.tipo && data.campos.lugar);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
});

test("CORS: solo los orígenes configurados", async () => {
  const env = makeEnv();
  const preflight = (origin) => handleReport(new Request("https://w.example/reportes", { method: "OPTIONS", headers: { origin } }), env, NOW);
  const ok = await preflight(ORIGIN);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("access-control-allow-origin"), ORIGIN);
  assert.match(ok.headers.get("access-control-allow-methods"), /POST/);
  const other = await preflight("https://otro.example");
  assert.equal(other.status, 403);
  assert.equal(other.headers.get("access-control-allow-origin"), null);
  assert.equal((await preflight("https://observatorio.example.pe")).status, 204, "el segundo origen, sin la barra final");

  const { res } = await send(env, {}, { origin: "https://otro.example" });
  assert.equal(res.status, 403);
  assert.equal((await send(env, {}, { origin: null })).res.status, 403, "sin cabecera Origin");
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
});

test("límite por hora con hash de IP y sal diaria; la IP no se guarda", async () => {
  const env = makeEnv({ LIMITE_POR_HORA: "3" });
  const ip = "198.51.100.77";
  for (let i = 0; i < 3; i++) assert.equal((await send(env, {}, { ip })).res.status, 201);
  const blocked = await send(env, {}, { ip });
  assert.equal(blocked.res.status, 429);
  assert.equal((await send(env, {}, { ip: "198.51.100.78" })).res.status, 201, "otra conexión sí puede");
  const later = new Date(NOW.getTime() + 3601 * 1000);
  assert.equal((await send(env, { visto: "2026-12-05T14:30-05:00" }, { ip, now: later })).res.status, 201, "una hora después");

  const dump = JSON.stringify([env.DB.rows("SELECT * FROM envios"), env.DB.rows("SELECT * FROM sales"), env.DB.rows("SELECT * FROM reportes")]);
  assert.ok(!dump.includes(ip) && !dump.includes("198.51.100"), "la IP no aparece en ninguna tabla");
  assert.match(env.DB.rows("SELECT hash FROM envios")[0].hash, /^[0-9a-f]{64}$/);
});

test("la tarea programada borra los hashes de más de 24 h y las sales de días pasados", async () => {
  const env = makeEnv();
  await send(env);
  const nextDay = new Date(NOW.getTime() + 25 * 3600 * 1000);
  await cleanup(env, nextDay);
  assert.equal(env.DB.rows("SELECT * FROM envios").length, 0);
  assert.equal(env.DB.rows("SELECT * FROM sales").length, 0);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 1, "los reportes no se tocan");
});

test("Turnstile: se verifica con el secreto y se rechaza si no pasa", async () => {
  const env = makeEnv({ TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: String(init.body) });
    const ok = String(init.body).includes("response=bueno");
    return Response.json({ success: ok, "error-codes": ok ? [] : ["invalid-input-response"] });
  };
  assert.equal((await send(env, { "cf-turnstile-response": "bueno" })).res.status, 201);
  assert.match(calls[0].url, /challenges\.cloudflare\.com\/turnstile\/v0\/siteverify/);
  assert.match(calls[0].body, /secret=1x0/);
  assert.ok(!calls[0].body.includes("remoteip"), "no se envía la IP");
  assert.equal((await send(env, { "cf-turnstile-response": "malo" })).res.status, 403);
  assert.equal((await send(env)).res.status, 403, "sin token");

  globalThis.fetch = async () => { throw new TypeError("sin red"); };
  const down = await send(env, { "cf-turnstile-response": "bueno" });
  assert.equal(down.res.status, 503, "Turnstile caído: el teléfono guarda el borrador y reintenta");
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 1);
});

test("sin secreto de Turnstile no se consulta a Cloudflare", async () => {
  globalThis.fetch = async () => { throw new Error("no debía consultar"); };
  assert.equal((await send(makeEnv())).res.status, 201);
});

test("la foto se guarda en R2 sin metadatos y queda pendiente", async () => {
  const env = makeEnv();
  const { res, data } = await send(env, {}, { photo: sampleJpeg() });
  assert.equal(res.status, 201);
  const [row] = env.DB.rows("SELECT * FROM reportes");
  assert.equal(row.foto_estado, "pendiente");
  assert.equal(row.foto_clave, `fotos/${data.codigo}.jpg`);
  const stored = Buffer.from(env.FOTOS.objects.get(row.foto_clave).bytes).toString("latin1");
  assert.ok(!stored.includes("Exif") && !stored.includes("GPS"));
  assert.equal(env.FOTOS.objects.get(row.foto_clave).httpMetadata.contentType, "image/jpeg");
});

test("se rechaza una foto que no es JPEG ni PNG, o que pesa demasiado", async () => {
  const env = makeEnv();
  const bad = await send(env, {}, { photo: new TextEncoder().encode("<html>no soy una foto</html>") });
  assert.equal(bad.res.status, 415);
  assert.ok(bad.data.campos.foto);
  const big = new Uint8Array(3 * 1024 * 1024 + 10);
  big.set(sampleJpeg().subarray(0, 4));
  assert.equal((await send(env, {}, { photo: big })).res.status, 413);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
  assert.equal(env.FOTOS.objects.size, 0);
});

test("se rechaza un cuerpo sin largo o más grande que el máximo", async () => {
  const env = makeEnv();
  const req = new Request("https://w.example/reportes", { method: "POST", headers: { origin: ORIGIN, "content-length": String(5 * 1024 * 1024) }, body: "x" });
  assert.equal((await handleReport(req, env, NOW)).status, 413);
});

test("si R2 falla, el reporte no queda a medias", async () => {
  const env = makeEnv();
  env.FOTOS.put = async () => { throw new Error("R2 caído"); };
  const { res } = await send(env, {}, { photo: sampleJpeg() });
  assert.equal(res.status, 500);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN, "el navegador puede leer el error");
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
});

test("desde FECHA_BORRADO no se reciben reportes y la tarea programada borra todo", async () => {
  const env = makeEnv();
  await send(env, {}, { photo: sampleJpeg() });
  env.FECHA_BORRADO = "2027-05-31";
  const before = new Date("2027-05-31T04:59:00Z"); // 30 de mayo, 23:59 en Piura
  await cleanup(env, before);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 1);
  const after = new Date("2027-05-31T05:30:00Z");
  await cleanup(env, after);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
  assert.equal(env.FOTOS.objects.size, 0);
  const closed = await handleReport(await reportRequest(reportForm({ visto: "2027-05-31T00:10-05:00" })), env, after);
  assert.equal(closed.status, 410);
});

test("rutas: la raíz no muestra datos y lo demás responde 404", async () => {
  const env = makeEnv();
  const root = await worker.fetch(new Request("https://w.example/"), env);
  assert.equal(root.status, 200);
  assert.equal((await worker.fetch(new Request("https://w.example/otra"), env)).status, 404);
});
