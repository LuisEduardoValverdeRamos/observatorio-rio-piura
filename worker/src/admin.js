// Moderación: la página /admin para Luis y la API que usan esa página y el pipeline.
// Todo pide el token en la cabecera «Authorization: Bearer …». ADMIN_TOKEN puede todo;
// PIPELINE_TOKEN (el del laptop) solo puede leer lo ya publicado.

import { ADMIN_CSS, ADMIN_HTML, adminScript } from "./admin_page.js";
import { PUBLICOS, TRANSICIONES } from "./listas.js";
import { MAX_DETALLE, MAX_LUGAR, cleanText, hasLongNumber } from "./validar.js";
import { isoUtc, json, normalizeCode, safeEqual } from "./util.js";

const MIN_TOKEN = 32;
const PURGE_PHRASE = "BORRAR TODO";

const PAGE_HEADERS = {
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; " +
    "form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "x-robots-tag": "noindex, nofollow",
};

const fail = (status, mensaje, extra = {}) => json({ ok: false, mensaje, ...extra }, status, { "x-robots-tag": "noindex" });
const length = (text) => [...text].length;

export async function authenticate(request, env) {
  const match = /^Bearer\s+(\S+)$/.exec(request.headers.get("authorization") || "");
  if (!match) return null;
  const token = match[1];
  const admin = String(env.ADMIN_TOKEN || "");
  const pipeline = String(env.PIPELINE_TOKEN || "");
  // Se comparan los dos siempre, para no dar pistas por el tiempo de respuesta.
  const [isAdmin, isPipeline] = await Promise.all([safeEqual(token, admin), safeEqual(token, pipeline)]);
  if (isAdmin && admin.length >= MIN_TOKEN) return "admin";
  if (isPipeline && pipeline.length >= MIN_TOKEN) return "pipeline";
  return null;
}

export async function handleAdmin(request, env, url, now = new Date()) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method === "GET" && path === "/admin") return new Response(ADMIN_HTML, { headers: { ...PAGE_HEADERS, "content-type": "text/html; charset=utf-8" } });
  if (request.method === "GET" && path === "/admin/admin.js") return new Response(adminScript(), { headers: { ...PAGE_HEADERS, "content-type": "text/javascript; charset=utf-8" } });
  if (request.method === "GET" && path === "/admin/admin.css") return new Response(ADMIN_CSS, { headers: { ...PAGE_HEADERS, "content-type": "text/css; charset=utf-8" } });
  if (!path.startsWith("/admin/api/")) return fail(404, "No existe.");

  if (String(env.ADMIN_TOKEN || "").length < MIN_TOKEN) {
    return fail(503, `Falta configurar ADMIN_TOKEN (al menos ${MIN_TOKEN} caracteres). Vea worker/README.md.`);
  }
  const role = await authenticate(request, env);
  if (!role) return fail(401, "Clave incorrecta.");

  const route = path.slice("/admin/api".length);
  let m;
  if (request.method === "GET" && route === "/publicados") return listPublished(env, url);
  if (request.method === "GET" && (m = /^\/publicados\/(\d+)\/foto$/.exec(route))) return publishedPhoto(env, Number(m[1]));
  if (role !== "admin") return fail(403, "Este token solo puede leer lo publicado.");

  if (request.method === "GET" && route === "/reportes") return listReports(env, url);
  if ((m = /^\/reportes\/([^/]+)(\/foto)?$/.exec(route))) {
    let code = null;
    try {
      code = normalizeCode(decodeURIComponent(m[1]));
    } catch {
      code = null; // «%» mal escrito en la dirección: se responde como código no válido
    }
    if (!code) return fail(400, "El código no es válido. Tiene la forma R-7K2Q4M.");
    if (m[2] && request.method === "GET") return reportPhoto(env, code);
    if (m[2] && request.method === "POST") return photoAction(env, code, await body(request), now);
    if (!m[2] && request.method === "POST") return reportAction(env, code, await body(request), now);
    if (!m[2] && request.method === "DELETE") return deleteReport(env, code, now);
  }
  if (request.method === "POST" && route === "/borrar-todo") {
    const data = await body(request);
    if (data.confirmacion !== PURGE_PHRASE) return fail(400, `Para borrar todo, escriba ${PURGE_PHRASE} en mayúsculas.`);
    return json({ ok: true, ...(await purgeAll(env)) });
  }
  return fail(404, "No existe.");
}

async function body(request) {
  try {
    const data = await request.json();
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

const getByCode = (env, code) => env.DB.prepare("SELECT * FROM reportes WHERE codigo = ?").bind(code).first();

function adminView(row) {
  return {
    id: row.id,
    codigo: row.codigo,
    estado: row.estado,
    tipo: row.tipo,
    profundidad: row.profundidad,
    tendencia: row.tendencia,
    distrito: row.distrito,
    lugar: row.lugar,
    detalle: row.detalle,
    lat: row.lat_celda,
    lon: row.lon_celda,
    visto_en: row.visto_en,
    recibido_en: row.recibido_en,
    foto_estado: row.foto_estado,
    lugar_publico: row.lugar_publico,
    nota_publica: row.nota_publica,
    mostrar_ubicacion: Boolean(row.mostrar_ubicacion),
    fuente_oficial_url: row.fuente_oficial_url,
    publicado_en: row.publicado_en,
  };
}

async function listReports(env, url) {
  const view = url.searchParams.get("ver") || "recibido";
  const queries = {
    recibido: "SELECT * FROM reportes WHERE estado = 'recibido' ORDER BY recibido_en ASC LIMIT 200",
    publicos: "SELECT * FROM reportes WHERE estado IN ('publicado', 'confirmado') ORDER BY visto_en DESC LIMIT 200",
    descartado: "SELECT * FROM reportes WHERE estado = 'descartado' ORDER BY recibido_en DESC LIMIT 200",
  };
  if (!queries[view]) return fail(400, "Vista desconocida.");
  const { results } = await env.DB.prepare(queries[view]).all();
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM reportes WHERE estado = 'recibido'").first();
  return json({ ok: true, ver: view, por_revisar: pending.n, reportes: results.map(adminView) });
}

async function reportAction(env, code, data, now) {
  const row = await getByCode(env, code);
  if (!row) return fail(404, "No hay ningún reporte con ese código.");
  const accion = String(data.accion || "");
  const fields = {};

  if (data.lugar_publico !== undefined) {
    const text = cleanText(data.lugar_publico);
    if (length(text) > MAX_LUGAR) return fail(400, `El lugar de referencia es muy largo (máximo ${MAX_LUGAR} caracteres).`);
    fields.lugar_publico = text || null;
  }
  if (data.nota_publica !== undefined) {
    const text = cleanText(data.nota_publica);
    if (length(text) > MAX_DETALLE) return fail(400, `El texto es muy largo (máximo ${MAX_DETALLE} caracteres).`);
    fields.nota_publica = text || null;
  }
  if (data.mostrar_ubicacion !== undefined) fields.mostrar_ubicacion = data.mostrar_ubicacion ? 1 : 0;

  let estado = row.estado;
  if (accion !== "guardar") {
    const step = TRANSICIONES[accion];
    if (!step) return fail(400, "Acción desconocida.");
    if (!step.desde.includes(row.estado)) return fail(409, `Esa acción no se puede hacer con un reporte en estado «${row.estado}».`);
    estado = step.hacia;
  }
  if (accion === "confirmar") {
    const link = String(data.fuente_oficial_url || "").trim();
    if (!/^https:\/\/[^\s<>"']+$/i.test(link) || link.length > 500) return fail(400, "Pegue el enlace a la fuente oficial (empieza con https://).");
    fields.fuente_oficial_url = link;
  }
  if (accion === "quitar_confirmacion") fields.fuente_oficial_url = null;
  if (PUBLICOS.includes(estado)) {
    const place = "lugar_publico" in fields ? fields.lugar_publico : row.lugar_publico;
    const note = "nota_publica" in fields ? fields.nota_publica : row.nota_publica;
    if (!place) return fail(400, "Escriba el lugar de referencia que se publicará.");
    if (hasLongNumber(place) || hasLongNumber(note)) {
      return fail(400, "El lugar o el texto tienen un número de 7 cifras o más (¿un teléfono o un documento?). Quítelo para publicar.");
    }
  }

  const stamp = isoUtc(now);
  if (accion === "publicar") fields.publicado_en = stamp;
  fields.estado = estado;
  fields.actualizado_en = stamp;
  const names = Object.keys(fields);
  const statements = [
    env.DB.prepare(`UPDATE reportes SET ${names.map((n) => `${n} = ?`).join(", ")} WHERE id = ?`).bind(...names.map((n) => fields[n]), row.id),
  ];
  if (PUBLICOS.includes(estado)) {
    statements.push(env.DB.prepare("DELETE FROM retirados WHERE id = ?").bind(row.id));
  } else if (row.publicado_en && PUBLICOS.includes(row.estado)) {
    statements.push(retire(env, row, stamp));
  }
  await env.DB.batch(statements);
  return json({ ok: true, reporte: adminView(await getByCode(env, code)) });
}

async function photoAction(env, code, data, now) {
  const row = await getByCode(env, code);
  if (!row) return fail(404, "No hay ningún reporte con ese código.");
  const accion = String(data.accion || "");
  if (!["aprobar", "rechazar"].includes(accion)) return fail(400, "Acción desconocida.");
  if (!row.foto_clave || !["pendiente", "aprobada"].includes(row.foto_estado)) return fail(409, "Este reporte no tiene una foto por revisar.");
  const stamp = isoUtc(now);
  if (accion === "aprobar") {
    await env.DB.prepare("UPDATE reportes SET foto_estado = 'aprobada', actualizado_en = ? WHERE id = ?").bind(stamp, row.id).run();
  } else {
    // Una foto rechazada se borra en el acto: no se guarda lo que no se va a publicar.
    await env.FOTOS.delete(row.foto_clave);
    await env.DB.prepare("UPDATE reportes SET foto_estado = 'rechazada', foto_clave = NULL, actualizado_en = ? WHERE id = ?").bind(stamp, row.id).run();
  }
  return json({ ok: true, reporte: adminView(await getByCode(env, code)) });
}

async function reportPhoto(env, code) {
  const row = await getByCode(env, code);
  if (!row || !row.foto_clave) return fail(404, "Sin foto.");
  return photoResponse(env, row.foto_clave);
}

// La foto se entrega siempre como imagen: sin adivinar el tipo y sin poder ejecutar nada si se abre sola.
async function photoResponse(env, key, cache = "no-store") {
  const object = await env.FOTOS.get(key);
  if (!object) return fail(404, "Sin foto.");
  return new Response(object.body, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": cache,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

// GET /fotos/{id}.jpg, público: la foto aprobada de un reporte publicado. Las fotos no se guardan en
// el repositorio (D50): si el reporte se retira o se borra, la foto deja de servirse aquí.
export async function publicPhoto(env, id) {
  const row = await env.DB.prepare(
    "SELECT foto_clave FROM reportes WHERE id = ? AND estado IN ('publicado', 'confirmado') AND foto_estado = 'aprobada'",
  ).bind(id).first();
  if (!row || !row.foto_clave) return json({ ok: false, mensaje: "Foto no disponible." }, 404);
  return photoResponse(env, row.foto_clave, "public, max-age=3600");
}

async function deleteReport(env, code, now) {
  const row = await getByCode(env, code);
  if (!row) return fail(404, "No hay ningún reporte con ese código.");
  if (row.foto_clave) await env.FOTOS.delete(row.foto_clave);
  const statements = [env.DB.prepare("DELETE FROM reportes WHERE id = ?").bind(row.id)];
  if (row.publicado_en) statements.push(retire(env, row, isoUtc(now)));
  await env.DB.batch(statements);
  return json({ ok: true, id: row.id, estaba_publicado: Boolean(row.publicado_en) });
}

// Anota un reporte que estuvo publicado y ya no lo está. Con la hora vista, el pipeline sabe de qué
// temporada sacarlo aunque el número se repita en otra.
function retire(env, row, stamp) {
  return env.DB.prepare("INSERT OR REPLACE INTO retirados (id, visto_en, retirado_en) VALUES (?, ?, ?)").bind(row.id, row.visto_en, stamp);
}

// Lo publicado, solo con los campos publicables: ni el código, ni lo escrito tal cual, ni la ubicación
// si Luis la ocultó. El pipeline lo baja y arma data/reportes/.
async function listPublished(env, url) {
  const since = url.searchParams.get("desde") || "1970-01-01T00:00:00Z";
  const parsed = new Date(since);
  if (Number.isNaN(parsed.getTime())) return fail(400, "El parámetro «desde» debe ser una fecha ISO 8601.");
  const desde = isoUtc(parsed);
  const { results } = await env.DB.prepare(
    `SELECT id, estado, tipo, profundidad, tendencia, distrito, lugar_publico, nota_publica,
            CASE WHEN mostrar_ubicacion = 1 THEN lat_celda END AS lat_celda,
            CASE WHEN mostrar_ubicacion = 1 THEN lon_celda END AS lon_celda,
            visto_en, publicado_en, fuente_oficial_url, foto_estado, actualizado_en
       FROM reportes WHERE estado IN ('publicado', 'confirmado') AND actualizado_en >= ? ORDER BY id`,
  ).bind(desde).all();
  const gone = await env.DB.prepare("SELECT id, visto_en FROM retirados WHERE retirado_en >= ? ORDER BY id").bind(desde).all();
  return json({
    ok: true,
    desde,
    publicados: results.map(({ foto_estado, ...r }) => ({ ...r, foto: foto_estado === "aprobada" })),
    retirados: gone.results,
  });
}

async function publishedPhoto(env, id) {
  const row = await env.DB.prepare(
    "SELECT foto_clave FROM reportes WHERE id = ? AND estado IN ('publicado', 'confirmado') AND foto_estado = 'aprobada'",
  ).bind(id).first();
  if (!row || !row.foto_clave) return fail(404, "Sin foto publicada.");
  return photoResponse(env, row.foto_clave);
}

// Borra todos los datos crudos: reportes, fotos (también las publicadas) y huellas de conexión.
// Quedan solo los números de los reportes retirados, que no dicen nada de nadie, y el contador de
// números (sqlite_sequence), para que la temporada siguiente no repita números. El archivo de texto
// publicado sigue en el repositorio.
export async function purgeAll(env) {
  let photos = 0;
  let cursor;
  do {
    const page = await env.FOTOS.list({ cursor, limit: 1000 });
    const keys = page.objects.map((o) => o.key);
    if (keys.length) await env.FOTOS.delete(keys);
    photos += keys.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const counted = await env.DB.prepare("SELECT COUNT(*) AS n FROM reportes").first();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reportes"),
    env.DB.prepare("DELETE FROM envios"),
  ]);
  return { reportes: counted.n, fotos: photos };
}
