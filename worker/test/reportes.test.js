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
  assert.match(data.codigo, /^R-[2-9A-HJKMNP-TW-Z]{6}$/);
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

test("límite por hora con una huella HMAC de la conexión; la IP no se guarda", async () => {
  const env = makeEnv({ LIMITE_POR_HORA: "3" });
  const ip = "198.51.100.77";
  for (let i = 0; i < 3; i++) assert.equal((await send(env, {}, { ip })).res.status, 201);
  const blocked = await send(env, {}, { ip });
  assert.equal(blocked.res.status, 429);
  assert.equal((await send(env, {}, { ip: "198.51.100.78" })).res.status, 201, "otra conexión sí puede");
  const later = new Date(NOW.getTime() + 3601 * 1000);
  assert.equal((await send(env, { visto: "2026-12-05T14:30-05:00" }, { ip, now: later })).res.status, 201, "en la hora siguiente");

  const tables = env.DB.rows("SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => t.name);
  const dump = JSON.stringify(tables.map((t) => env.DB.rows(`SELECT * FROM ${t}`)));
  assert.ok(!dump.includes(ip) && !dump.includes("198.51.100"), "la IP no aparece en ninguna tabla");
  assert.ok(!tables.includes("sales"), "la clave no está en la base");
  const rows = env.DB.rows("SELECT * FROM envios ORDER BY hora");
  assert.deepEqual(Object.keys(rows[0]).sort(), ["hash", "hora", "n"], "solo la hora entera, no el segundo");
  assert.equal(rows[0].hora, Math.floor(NOW.getTime() / 3600000));
  assert.match(rows[0].hash, /^[0-9a-f]{64}$/);
});

test("la huella no se puede rehacer sin IP_KEY: probar IPs con SHA-256 no da con ella", async () => {
  const { createHash, createHmac } = await import("node:crypto");
  const env = makeEnv();
  const ip = "190.42.17.200";
  await send(env, {}, { ip });
  const [{ hash }] = env.DB.rows("SELECT hash FROM envios");
  const day = "2026-12-05";
  for (const guess of [`${day}|${ip}`, ip, `|${ip}`]) assert.notEqual(createHash("sha256").update(guess).digest("hex"), hash);
  assert.notEqual(createHmac("sha256", "otra clave cualquiera de 32 caracteres").update(`${day}|${ip}`).digest("hex"), hash);
  assert.equal(createHmac("sha256", env.IP_KEY).update(`${day}|${ip}`).digest("hex"), hash, "solo con la clave secreta");
});

test("IPv6: las direcciones de un mismo /64 comparten el cupo", async () => {
  const env = makeEnv({ LIMITE_POR_HORA: "2" });
  const statuses = [];
  for (let i = 1; i <= 3; i++) statuses.push((await send(env, {}, { ip: `2001:db8:1:2::${i}` })).res.status);
  assert.deepEqual(statuses, [201, 201, 429]);
  assert.equal((await send(env, {}, { ip: "2001:db8:1:3::1" })).res.status, 201, "otro /64");
  assert.equal((await send(env, {}, { ip: "2001:0db8:0001:0002:ffff:0:0:9" })).res.status, 429, "el mismo /64 escrito completo");
});

test("sin IP_KEY el Worker no recibe reportes", async () => {
  const env = makeEnv({ IP_KEY: "" });
  const { res, data } = await send(env);
  assert.equal(res.status, 503);
  assert.equal(data.error, "configuracion");
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
});

test("un reintento con el mismo envio_id no crea otro reporte ni cuenta en el límite", async () => {
  const env = makeEnv({ LIMITE_POR_HORA: "1" });
  const envio_id = "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b";
  const first = await send(env, { envio_id }, { photo: sampleJpeg() });
  assert.equal(first.res.status, 201);
  const again = await send(env, { envio_id: envio_id.toUpperCase() }, { photo: sampleJpeg() });
  assert.equal(again.res.status, 200);
  assert.equal(again.data.codigo, first.data.codigo);
  assert.equal(again.data.repetido, true);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 1);
  assert.equal(env.FOTOS.objects.size, 1);
  assert.deepEqual(env.DB.rows("SELECT n FROM envios"), [{ n: 1 }], "el reintento no se contó");
  assert.equal((await send(env, { envio_id: "00000000-0000-4000-8000-000000000001" })).res.status, 429, "otro envío sí cuenta");
  assert.equal((await send(env, { envio_id: "no-es-un-uuid" })).res.status, 400);
});

test("la tarea programada borra los descartados a los 30 días, con su foto", async () => {
  const env = makeEnv();
  const { data } = await send(env, {}, { photo: sampleJpeg() });
  await send(env, { lugar: "Otro reporte, sin revisar" });
  env.DB.db.prepare("UPDATE reportes SET estado = 'descartado', actualizado_en = ? WHERE codigo = ?").run("2026-12-05T19:00:00Z", data.codigo);
  await cleanup(env, new Date(NOW.getTime() + 29 * 86400000));
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 2, "a los 29 días sigue");
  await cleanup(env, new Date(NOW.getTime() + 31 * 86400000));
  assert.deepEqual(env.DB.rows("SELECT lugar FROM reportes"), [{ lugar: "Otro reporte, sin revisar" }], "solo se borra el descartado");
  assert.equal(env.FOTOS.objects.size, 0);
});

test("la tarea programada borra las huellas de más de 24 h", async () => {
  const env = makeEnv();
  await send(env);
  await cleanup(env, new Date(NOW.getTime() + 24 * 3600 * 1000));
  assert.equal(env.DB.rows("SELECT * FROM envios").length, 1, "24 h exactas: todavía no");
  await cleanup(env, new Date(NOW.getTime() + 25 * 3600 * 1000));
  assert.equal(env.DB.rows("SELECT * FROM envios").length, 0);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 1, "los reportes no se tocan");
});

test("Turnstile: se verifica con el secreto y el dominio, y se rechaza si no pasa", async () => {
  const env = makeEnv({ TURNSTILE: undefined, TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: String(init.body) });
    const body = String(init.body);
    const ok = body.includes("response=bueno") || body.includes("response=otro_sitio");
    const hostname = body.includes("otro_sitio") ? "sitio-copiado.example" : "luiseduardovalverderamos.github.io";
    return Response.json({ success: ok, hostname, "error-codes": ok ? [] : ["invalid-input-response"] });
  };
  assert.equal((await send(env, { "cf-turnstile-response": "bueno" })).res.status, 201);
  assert.match(calls[0].url, /challenges\.cloudflare\.com\/turnstile\/v0\/siteverify/);
  assert.match(calls[0].body, /secret=1x0/);
  assert.ok(!calls[0].body.includes("remoteip"), "no se envía la IP");
  assert.equal((await send(env, { "cf-turnstile-response": "malo" })).res.status, 403);
  assert.equal((await send(env, { "cf-turnstile-response": "otro_sitio" })).res.status, 403, "token resuelto en otro dominio");
  assert.equal((await send(env)).res.status, 403, "sin token");

  globalThis.fetch = async () => { throw new TypeError("sin red"); };
  const down = await send(env, { "cf-turnstile-response": "bueno" });
  assert.equal(down.res.status, 503, "Turnstile caído: el teléfono guarda el borrador y reintenta");
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 1);
});

test("sin TURNSTILE_SECRET no se reciben reportes, salvo TURNSTILE = \"no\" explícito", async () => {
  globalThis.fetch = async () => { throw new Error("no debía consultar"); };
  const missing = await send(makeEnv({ TURNSTILE: undefined }));
  assert.equal(missing.res.status, 503);
  assert.equal(missing.data.error, "configuracion");
  assert.equal((await send(makeEnv({ TURNSTILE: "si" }))).res.status, 503, "solo «no» lo desactiva");
  assert.equal((await send(makeEnv({ TURNSTILE: "no" }))).res.status, 201, "desarrollo en el equipo");
});

test("GET / dice si falta configurar algo, sin mostrar secretos; otros métodos no", async () => {
  const text = async (env) => (await worker.fetch(new Request("https://w.example/"), env)).text();
  const ok = await text(makeEnv({ TURNSTILE: undefined, TURNSTILE_SECRET: "secreto-que-no-debe-verse" }));
  assert.match(ok, /Turnstile: activo/);
  assert.match(ok, /huellas de conexión: activa/);
  assert.ok(!ok.includes("secreto-que-no-debe-verse") && !ok.includes("k".repeat(43)));
  assert.match(await text(makeEnv({ TURNSTILE: undefined })), /Turnstile: FALTA/);
  assert.match(await text(makeEnv({ IP_KEY: "" })), /huellas de conexión: FALTA/);
  assert.match(await text(makeEnv()), /Turnstile: desactivado/);
  assert.match(await text(makeEnv({ FECHA_BORRADO: "2027-05-31" })), /Borrado programado: 2027-05-31/);
  assert.match(await text(makeEnv()), /Borrado programado: sin fecha/);
  assert.equal((await worker.fetch(new Request("https://w.example/", { method: "POST" }), makeEnv())).status, 405);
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
