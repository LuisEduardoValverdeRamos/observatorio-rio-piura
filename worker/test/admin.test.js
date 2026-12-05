import assert from "node:assert/strict";
import { test } from "node:test";

import { handleAdmin } from "../src/admin.js";
import worker, { handleReport } from "../src/index.js";
import { safeEqual } from "../src/util.js";
import { ADMIN, NOW, PIPELINE, adminRequest, makeEnv, reportForm, reportRequest, sampleJpeg } from "./dobles.js";

const LATER = new Date(NOW.getTime() + 3600 * 1000);

async function call(env, path, options = {}) {
  const req = adminRequest(path, options);
  const res = await handleAdmin(req, env, new URL(req.url), options.now || LATER);
  const type = res.headers.get("content-type") || "";
  return { res, data: type.includes("json") ? await res.json() : null };
}

async function newReport(env, fields = {}, photo = null) {
  const res = await handleReport(await reportRequest(reportForm(fields, photo)), env, NOW);
  return (await res.json()).codigo;
}

test("la comparación de claves no depende del largo ni del contenido", async () => {
  assert.equal(await safeEqual("abc", "abc"), true);
  assert.equal(await safeEqual("abc", "abd"), false);
  assert.equal(await safeEqual("abc", "abcd"), false);
  assert.equal(await safeEqual("", ""), true);
});

test("/admin: la página se sirve sin datos y con cabeceras de seguridad", async () => {
  const env = makeEnv();
  const { res } = await call(env, "/admin", { token: null });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  const html = await res.text();
  assert.match(html, /Clave de administración/);
  const script = await (await call(env, "/admin/admin.js", { token: null })).res.text();
  assert.match(script, /"sin_agua":"En mi zona no hay inundación"/);
  assert.doesNotThrow(() => new Function(script), "el JavaScript de la página es válido");
});

test("la API pide la clave correcta", async () => {
  const env = makeEnv();
  await newReport(env);
  assert.equal((await call(env, "/admin/api/reportes", { token: null })).res.status, 401);
  assert.equal((await call(env, "/admin/api/reportes", { token: "x".repeat(43) })).res.status, 401);
  assert.equal((await call(env, "/admin/api/reportes", { token: ADMIN.slice(0, -1) })).res.status, 401);
  const ok = await call(env, "/admin/api/reportes");
  assert.equal(ok.res.status, 200);
  assert.equal(ok.data.por_revisar, 1);
  assert.equal(ok.data.reportes[0].lugar, "Pedregal Grande, junto al puente del dren");
});

test("sin ADMIN_TOKEN, o con uno corto, la API no se abre", async () => {
  const env = makeEnv({ ADMIN_TOKEN: "corto" });
  assert.equal((await call(env, "/admin/api/reportes", { token: "corto" })).res.status, 503);
  const none = makeEnv({ ADMIN_TOKEN: undefined });
  assert.equal((await call(none, "/admin/api/reportes", { token: "" })).res.status, 503);
});

test("el token del pipeline solo lee lo publicado", async () => {
  const env = makeEnv();
  const code = await newReport(env);
  assert.equal((await call(env, "/admin/api/publicados", { token: PIPELINE })).res.status, 200);
  assert.equal((await call(env, "/admin/api/reportes", { token: PIPELINE })).res.status, 403);
  assert.equal((await call(env, `/admin/api/reportes/${code}`, { token: PIPELINE, method: "POST", body: { accion: "publicar" } })).res.status, 403);
  assert.equal((await call(env, "/admin/api/borrar-todo", { token: PIPELINE, method: "POST", body: { confirmacion: "BORRAR TODO" } })).res.status, 403);
});

test("transiciones: publicar, confirmar, quitar la confirmación, retirar y volver", async () => {
  const env = makeEnv();
  const code = await newReport(env, { lat: "-5.271", lon: "-80.681", detalle: "Soy Juan, casa 23" });
  const act = (body) => call(env, `/admin/api/reportes/${code}`, { method: "POST", body });

  const noPlace = await act({ accion: "publicar", lugar_publico: "  " });
  assert.equal(noPlace.res.status, 400, "no se publica sin lugar de referencia");

  const published = await act({ accion: "publicar", lugar_publico: "Pedregal Grande, puente del dren", nota_publica: "El agua entró a la pista", mostrar_ubicacion: true });
  assert.equal(published.res.status, 200);
  assert.equal(published.data.reporte.estado, "publicado");
  assert.equal(published.data.reporte.publicado_en, "2026-12-05T20:00:00Z");

  assert.equal((await act({ accion: "publicar" })).res.status, 409, "ya estaba publicado");
  assert.equal((await act({ accion: "confirmar", fuente_oficial_url: "javascript:alert(1)" })).res.status, 400);
  const confirmed = await act({ accion: "confirmar", fuente_oficial_url: "https://portal.indeci.gob.pe/reporte.pdf" });
  assert.equal(confirmed.data.reporte.estado, "confirmado");
  assert.equal(confirmed.data.reporte.fuente_oficial_url, "https://portal.indeci.gob.pe/reporte.pdf");
  const unconfirmed = await act({ accion: "quitar_confirmacion" });
  assert.equal(unconfirmed.data.reporte.estado, "publicado");
  assert.equal(unconfirmed.data.reporte.fuente_oficial_url, null);

  const withdrawn = await act({ accion: "descartar" });
  assert.equal(withdrawn.data.reporte.estado, "descartado");
  assert.deepEqual(env.DB.rows("SELECT id FROM retirados"), [{ id: 1 }], "el pipeline lo quitará del archivo");
  assert.equal((await act({ accion: "confirmar", fuente_oficial_url: "https://a.pe" })).res.status, 409);
  assert.equal((await act({ accion: "volver" })).data.reporte.estado, "recibido");
  await act({ accion: "publicar" });
  assert.equal(env.DB.rows("SELECT id FROM retirados").length, 0, "publicado de nuevo");
  assert.equal((await act({ accion: "inventada" })).res.status, 400);
});

test("no se publica un teléfono ni un documento en el lugar o el texto", async () => {
  const env = makeEnv();
  const raw = "Calle Lima 345, casa de la señora Rosa, cel 987654321";
  const code = await newReport(env, { lugar: raw });
  const act = (body) => call(env, `/admin/api/reportes/${code}`, { method: "POST", body });
  assert.equal((await act({ accion: "publicar", lugar_publico: raw })).res.status, 400, "el lugar tal como llegó");
  assert.equal((await act({ accion: "publicar", lugar_publico: "Calle Lima", nota_publica: "Llamar al 987 654 321" })).res.status, 400, "con espacios");
  assert.equal((await act({ accion: "publicar", lugar_publico: "Calle Lima", nota_publica: "DNI 4512-3456" })).res.status, 400, "con guion");
  assert.equal((await act({ accion: "publicar", lugar_publico: "Calle Lima, cuadra 3, km 1045" })).res.status, 200, "números cortos sí");
  assert.equal((await act({ accion: "guardar", nota_publica: "cel 987654321" })).res.status, 400, "tampoco al corregir lo publicado");
  const script = await (await call(env, "/admin/admin.js", { token: null })).res.text();
  assert.match(script, /¿es un número de casa o un teléfono\?/, "la página pregunta antes de publicar números de 3 cifras");
});

test("descartar un reporte nunca publicado no lo anota como retirado", async () => {
  const env = makeEnv();
  const code = await newReport(env);
  await call(env, `/admin/api/reportes/${code}`, { method: "POST", body: { accion: "descartar" } });
  assert.equal(env.DB.rows("SELECT * FROM retirados").length, 0);
});

test("la foto se aprueba o se rechaza aparte; rechazada se borra", async () => {
  const env = makeEnv();
  const a = await newReport(env, {}, sampleJpeg());
  const b = await newReport(env, {}, sampleJpeg());
  const photo = await call(env, `/admin/api/reportes/${a}/foto`);
  assert.equal(photo.res.status, 200);
  assert.equal(photo.res.headers.get("content-type"), "image/jpeg");
  assert.equal((await call(env, `/admin/api/reportes/${a}/foto`, { method: "POST", body: { accion: "aprobar" } })).data.reporte.foto_estado, "aprobada");
  const rejected = await call(env, `/admin/api/reportes/${b}/foto`, { method: "POST", body: { accion: "rechazar" } });
  assert.equal(rejected.data.reporte.foto_estado, "rechazada");
  assert.equal(env.FOTOS.objects.size, 1, "la rechazada ya no está en R2");
  assert.equal((await call(env, `/admin/api/reportes/${b}/foto`, { method: "POST", body: { accion: "aprobar" } })).res.status, 409);
});

test("/publicados entrega solo campos publicables", async () => {
  const env = makeEnv();
  const a = await newReport(env, { lat: "-5.271", lon: "-80.681", detalle: "Soy Juan, casa 23" }, sampleJpeg());
  const b = await newReport(env, { lat: "-5.19", lon: "-80.63" });
  await newReport(env); // queda sin revisar
  await call(env, `/admin/api/reportes/${a}`, { method: "POST", body: { accion: "publicar", lugar_publico: "Pedregal Grande", mostrar_ubicacion: true } });
  await call(env, `/admin/api/reportes/${a}/foto`, { method: "POST", body: { accion: "aprobar" } });
  await call(env, `/admin/api/reportes/${b}`, { method: "POST", body: { accion: "publicar", lugar_publico: "Caserío", mostrar_ubicacion: false } });

  const { data } = await call(env, "/admin/api/publicados?desde=2026-09-01T00:00:00Z", { token: PIPELINE });
  assert.equal(data.publicados.length, 2);
  const [first, second] = data.publicados;
  assert.deepEqual(Object.keys(first).sort(), [
    "actualizado_en", "distrito", "estado", "foto", "fuente_oficial_url", "id", "lat_celda", "lon_celda",
    "lugar_publico", "nota_publica", "profundidad", "publicado_en", "tendencia", "tipo", "visto_en",
  ]);
  const dump = JSON.stringify(data);
  assert.ok(!dump.includes(a) && !dump.includes("Juan") && !dump.includes("junto al puente"), "ni el código ni lo escrito tal cual");
  assert.equal(first.lat_celda, -5.27);
  assert.equal(first.foto, true);
  assert.equal(second.lat_celda, null, "ubicación oculta por Luis");
  assert.equal(second.foto, false);

  const photo = await call(env, `/admin/api/publicados/${first.id}/foto`, { token: PIPELINE });
  assert.equal(photo.res.status, 200);
  assert.equal((await call(env, `/admin/api/publicados/${second.id}/foto`, { token: PIPELINE })).res.status, 404);
  assert.equal((await call(env, "/admin/api/publicados?desde=mañana", { token: PIPELINE })).res.status, 400);
  const none = await call(env, "/admin/api/publicados?desde=2027-01-01T00:00:00Z", { token: PIPELINE });
  assert.equal(none.data.publicados.length, 0);
});

test("/fotos/N.jpg sirve solo la foto aprobada de un reporte publicado, como imagen y sin ejecutar nada", async () => {
  const env = makeEnv();
  const code = await newReport(env, {}, sampleJpeg());
  const get = (id) => worker.fetch(new Request(`https://reportes.example.workers.dev/fotos/${id}.jpg`), env);
  assert.equal((await get(1)).status, 404, "recibido, sin revisar");
  await call(env, `/admin/api/reportes/${code}`, { method: "POST", body: { accion: "publicar", lugar_publico: "Catacaos" } });
  assert.equal((await get(1)).status, 404, "publicado, pero la foto sigue pendiente");
  await call(env, `/admin/api/reportes/${code}/foto`, { method: "POST", body: { accion: "aprobar" } });
  const ok = await get(1);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-type"), "image/jpeg");
  assert.equal(ok.headers.get("cache-control"), "public, max-age=3600");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  assert.equal(ok.headers.get("content-security-policy"), "default-src 'none'; sandbox");
  assert.deepEqual([...new Uint8Array(await ok.arrayBuffer())].slice(0, 2), [0xff, 0xd8]);
  await call(env, `/admin/api/reportes/${code}`, { method: "POST", body: { accion: "descartar" } });
  assert.equal((await get(1)).status, 404, "retirado del sitio");
  assert.equal((await worker.fetch(new Request("https://reportes.example.workers.dev/fotos/1.png"), env)).status, 404);
});

test("borrar por código: el reporte y su foto; si estaba publicado queda anotado", async () => {
  const env = makeEnv();
  const code = await newReport(env, {}, sampleJpeg());
  await call(env, `/admin/api/reportes/${code}`, { method: "POST", body: { accion: "publicar", lugar_publico: "Catacaos" } });
  const lower = code.toLowerCase().replace("-", "");
  const deleted = await call(env, `/admin/api/reportes/${lower}`, { method: "DELETE" });
  assert.equal(deleted.res.status, 200, "el código se acepta en minúsculas y sin guion");
  assert.equal(deleted.data.estaba_publicado, true);
  assert.equal(env.DB.rows("SELECT * FROM reportes").length, 0);
  assert.equal(env.FOTOS.objects.size, 0);
  assert.equal(env.DB.rows("SELECT * FROM retirados").length, 1);
  const { data } = await call(env, "/admin/api/publicados", { token: PIPELINE });
  assert.deepEqual(data.retirados, [{ id: 1, visto_en: "2026-12-05T18:30:00Z" }], "con la hora vista, para saber su temporada");
  assert.equal((await call(env, `/admin/api/reportes/${code}`, { method: "DELETE" })).res.status, 404);
  assert.equal((await call(env, "/admin/api/reportes/R-%3Cscript%3Ealert%3C%2Fscript%3E", { method: "DELETE" })).res.status, 400);
  assert.equal((await call(env, "/admin/api/reportes/R-7K2Q", { method: "DELETE" })).res.status, 400, "los códigos tienen seis caracteres");
  const malformed = await call(env, "/admin/api/reportes/R-%E0%A4%A", { method: "DELETE" });
  assert.equal(malformed.res.status, 400, "un «%» mal escrito no tumba la API");
  assert.equal(malformed.res.headers.get("x-content-type-options"), "nosniff", "toda respuesta JSON lleva nosniff");
});

test("borrar todo pide la frase y borra reportes, fotos y huellas; el contador de números sigue", async () => {
  const env = makeEnv();
  await newReport(env, {}, sampleJpeg());
  await newReport(env);
  assert.equal((await call(env, "/admin/api/borrar-todo", { method: "POST", body: { confirmacion: "borrar" } })).res.status, 400);
  const done = await call(env, "/admin/api/borrar-todo", { method: "POST", body: { confirmacion: "BORRAR TODO" } });
  assert.deepEqual([done.data.reportes, done.data.fotos], [2, 1]);
  for (const table of ["reportes", "envios"]) assert.equal(env.DB.rows(`SELECT * FROM ${table}`).length, 0, table);
  assert.equal(env.FOTOS.objects.size, 0);
  await newReport(env);
  assert.deepEqual(env.DB.rows("SELECT id FROM reportes"), [{ id: 3 }], "la temporada siguiente no repite números");
});
