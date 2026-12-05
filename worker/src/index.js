// Worker de reportes ciudadanos del Observatorio Río Piura (D50, docs/reporte-ciudadano.md).
//
// POST /reportes   recibe el formulario de site/reportar.html (multipart) y responde con el código.
// GET /fotos/N.jpg foto aprobada de un reporte publicado (las fotos no van al repositorio).
// /admin           página de moderación para Luis y su API (admin.js).
// Tarea programada borra cada hora los hashes de IP de más de 24 h y, desde FECHA_BORRADO,
//                  todos los datos crudos.
//
// Enlaces (wrangler.toml): DB (D1) y FOTOS (R2). Variables: ALLOWED_ORIGINS, LIMITE_POR_HORA,
// FECHA_BORRADO. Secretos (wrangler secret put): ADMIN_TOKEN, PIPELINE_TOKEN, TURNSTILE_SECRET, IP_KEY.

import { handleAdmin, publicPhoto, purgeAll } from "./admin.js";
import { ImageError, cleanJpeg } from "./imagen.js";
import { validate } from "./validar.js";
import { allowedOrigins, connectionKey, corsHeaders, hmacHex, isoUtc, json, limaDate, newCode } from "./util.js";

// El teléfono manda la foto reducida a 1 280 px (unos 100-400 KB). 1,5 MB deja margen y mantiene el
// trabajo del Worker dentro de los 10 ms de CPU del plan gratuito.
export const MAX_PHOTO = 1.5 * 1024 * 1024;
export const MAX_BODY = 2 * 1024 * 1024;
// Envíos por hora y conexión. Con CGNAT, un operador móvil pone a muchos teléfonos detrás de una
// misma IPv4: el límite solo frena avalanchas; contra robots está Turnstile.
const DEFAULT_LIMIT_PER_HOUR = 20;
const MIN_IP_KEY = 32;
const TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/reportes") return handleReport(request, env);
    const photo = /^\/fotos\/(\d{1,9})\.jpg$/.exec(url.pathname);
    if (photo && request.method === "GET") {
      return publicPhoto(env, Number(photo[1])).catch(() => json({ ok: false, mensaje: "Foto no disponible." }, 500));
    }
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
      try {
        return await handleAdmin(request, env, url);
      } catch (err) {
        console.error("admin:", err?.message || err);
        return json({ ok: false, mensaje: "Error del servidor. Intente de nuevo." }, 500);
      }
    }
    if (url.pathname === "/") {
      if (request.method !== "GET") return json({ ok: false, mensaje: "Use GET." }, 405, { allow: "GET" });
      return new Response(statusText(env), {
        headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" },
      });
    }
    return json({ ok: false, mensaje: "No existe." }, 404);
  },

  async scheduled(event, env) {
    await cleanup(env, new Date(event.scheduledTime));
  },
};

// «activo», «desactivado» (TURNSTILE = "no", solo para probar en el equipo) o «falta» (no se reciben reportes).
export function turnstileMode(env) {
  if (env.TURNSTILE === "no") return "desactivado";
  return env.TURNSTILE_SECRET ? "activo" : "falta";
}

// GET /: para comprobar la configuración desplegada sin entrar a /admin. No muestra secretos.
export function statusText(env) {
  const turnstile = {
    activo: "activo",
    desactivado: "desactivado (TURNSTILE = \"no\"): solo para probar en el equipo, nunca en Cloudflare",
    falta: "FALTA el secreto TURNSTILE_SECRET: no se reciben reportes",
  }[turnstileMode(env)];
  const ipKey = String(env.IP_KEY || "").length >= MIN_IP_KEY ? "activa" : "FALTA el secreto IP_KEY: no se reciben reportes";
  const date = String(env.FECHA_BORRADO || "");
  const deletion = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "sin fecha (FECHA_BORRADO está vacío en wrangler.toml)";
  return [
    "Observatorio Río Piura: recepción de reportes ciudadanos.",
    `Turnstile: ${turnstile}`,
    `Clave de las huellas de conexión: ${ipKey}`,
    `Borrado programado: ${deletion}`,
    "",
  ].join("\n");
}

export function seasonClosed(env, now) {
  const date = String(env.FECHA_BORRADO || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && limaDate(now) >= date;
}

export async function handleReport(request, env, now = new Date()) {
  const cors = corsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
  if (!cors) return json({ ok: false, error: "origen", mensaje: "Este sitio no puede enviar reportes aquí." }, 403);
  const reply = (data, status) => json(data, status, cors);
  if (request.method !== "POST") return reply({ ok: false, error: "metodo", mensaje: "Use POST." }, 405);

  try {
    if (seasonClosed(env, now)) {
      return reply({ ok: false, error: "cerrado", mensaje: "La recepción de reportes de esta temporada terminó." }, 410);
    }
    // Sin la clave de las huellas o sin Turnstile, el Worker no recibe nada: es mejor que el teléfono
    // guarde el reporte y reintente que aceptar envíos sin filtro. GET / dice qué falta.
    if (String(env.IP_KEY || "").length < MIN_IP_KEY || turnstileMode(env) === "falta") {
      console.error("reportes: falta configurar IP_KEY o TURNSTILE_SECRET");
      return reply({ ok: false, error: "configuracion", mensaje: "La recepción de reportes no está lista. Se reintentará." }, 503);
    }
    const size = Number(request.headers.get("content-length"));
    if (!size || size > MAX_BODY) {
      return reply({ ok: false, error: "muy_grande", mensaje: "El reporte pesa demasiado. Pruebe con otra foto o sin foto." }, 413);
    }
    let form;
    try {
      form = await request.formData();
    } catch {
      return reply({ ok: false, error: "formato", mensaje: "No se pudo leer el formulario." }, 400);
    }

    // Campo trampa: una persona no lo ve; un robot lo llena. Se responde como si todo hubiera salido
    // bien, para que el robot no aprenda, pero no se guarda nada.
    const trap = form.get("sitio_web");
    if (typeof trap === "string" && trap.trim()) return reply({ ok: true, codigo: newCode() }, 201);

    const result = validate(form, now);
    if (!result.ok) return reply({ ok: false, error: "validacion", mensaje: "Revise los campos marcados.", campos: result.errors }, 400);

    // Reintento de un envío que ya llegó (se perdió la respuesta): se devuelve el mismo código, sin
    // guardar otro reporte ni contarlo en el límite por hora.
    const earlier = await sameSubmission(env, result.data.envio_id);
    if (earlier) return reply({ ok: true, codigo: earlier, repetido: true }, 200);

    let image = null;
    const photo = form.get("foto");
    if (photo && typeof photo !== "string" && photo.size > 0) {
      if (photo.size > MAX_PHOTO) {
        return reply({ ok: false, error: "validacion", mensaje: "Revise los campos marcados.", campos: { foto: "La foto pesa más de 1,5 MB." } }, 413);
      }
      try {
        image = cleanJpeg(new Uint8Array(await photo.arrayBuffer()));
      } catch (err) {
        if (!(err instanceof ImageError)) throw err;
        return reply({ ok: false, error: "validacion", mensaje: "Revise los campos marcados.", campos: { foto: err.message } }, 415);
      }
    }

    if (turnstileMode(env) === "activo") {
      const hostnames = allowedOrigins(env).map((o) => new URL(o).hostname);
      const check = await verifyTurnstile(env.TURNSTILE_SECRET, form.get("cf-turnstile-response"), hostnames);
      if (check === "error") return reply({ ok: false, error: "verificacion_caida", mensaje: "No se pudo comprobar el envío. Se reintentará." }, 503);
      if (!check) return reply({ ok: false, error: "verificacion", mensaje: "La verificación contra robots no pasó o venció. Vuelva a intentarlo." }, 403);
    }

    if (!(await underHourlyLimit(env, request.headers.get("cf-connecting-ip") || "", now))) {
      return reply({ ok: false, error: "limite", mensaje: "Desde su conexión se enviaron muchos reportes en la última hora. Intente más tarde." }, 429);
    }

    const codigo = await store(env, result.data, image, now);
    return reply({ ok: true, codigo }, 201);
  } catch (err) {
    console.error("reportes:", err?.message || err);
    return reply({ ok: false, error: "servidor", mensaje: "Error del servidor. Se reintentará." }, 500);
  }
}

// true: pasó; false: no pasó; "error": Turnstile no respondió (el teléfono guarda el borrador y reintenta).
// Además del éxito se comprueba el dominio donde se resolvió el desafío: un token sacado de otro sitio
// con la misma clave no sirve.
export async function verifyTurnstile(secret, token, hostnames) {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const res = await fetch(TURNSTILE_URL, { method: "POST", body: new URLSearchParams({ secret, response: token }) });
    if (!res.ok) return "error";
    const data = await res.json();
    if (data.success === true) return hostnames.includes(data.hostname);
    return (data["error-codes"] || []).includes("internal-error") ? "error" : false;
  } catch {
    return "error";
  }
}

// Cuenta los envíos por conexión en cada hora entera (UTC). La huella es HMAC-SHA256 con IP_KEY, que
// es un secreto del Worker y no está en la base, sobre el día y la conexión: cambia cada día y no
// permite averiguar la IP. Se guarda la hora entera, no el segundo. El conteo es una sola sentencia,
// así que dos envíos simultáneos no se saltan el límite.
export async function underHourlyLimit(env, ip, now) {
  const limit = Number(env.LIMITE_POR_HORA) || DEFAULT_LIMIT_PER_HOUR;
  const hash = await hmacHex(env.IP_KEY, `${isoUtc(now).slice(0, 10)}|${connectionKey(ip)}`);
  const { n } = await env.DB.prepare(
    "INSERT INTO envios (hash, hora, n) VALUES (?, ?, 1) ON CONFLICT (hash, hora) DO UPDATE SET n = n + 1 RETURNING n",
  ).bind(hash, Math.floor(now.getTime() / 3600000)).first();
  return n <= limit;
}

async function sameSubmission(env, envioId) {
  if (!envioId) return null;
  const row = await env.DB.prepare("SELECT codigo FROM reportes WHERE envio_id = ?").bind(envioId).first();
  return row ? row.codigo : null;
}

// Devuelve el código del reporte guardado. Si mientras tanto llegó el mismo envío (dos reintentos a la
// vez), devuelve el código de ese.
async function store(env, data, image, now) {
  const stamp = isoUtc(now);
  for (let attempt = 0; attempt < 6; attempt++) {
    const codigo = newCode();
    const key = image ? `fotos/${codigo}.jpg` : null;
    const { meta } = await env.DB.prepare(
      `INSERT INTO reportes (codigo, envio_id, tipo, profundidad, tendencia, distrito, lugar, detalle, lat_celda, lon_celda,
                             visto_en, recibido_en, consentimiento, foto_estado, foto_clave, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    ).bind(
      codigo, data.envio_id, data.tipo, data.profundidad, data.tendencia, data.distrito, data.lugar, data.detalle,
      data.lat, data.lon, isoUtc(data.visto), stamp, data.consentimiento,
      image ? "pendiente" : "ninguna", key, stamp,
    ).run();
    if (!meta.changes) {
      const earlier = await sameSubmission(env, data.envio_id);
      if (earlier) return earlier;
      continue; // el código ya existía: se prueba otro
    }
    if (image) {
      try {
        await env.FOTOS.put(key, image.bytes, { httpMetadata: { contentType: "image/jpeg" } });
      } catch (err) {
        await env.DB.prepare("DELETE FROM reportes WHERE codigo = ?").bind(codigo).run();
        throw err;
      }
    }
    return codigo;
  }
  throw new Error("No se pudo generar un código libre.");
}

export const DISCARDED_DAYS = 30;

// Cada hora: borra las huellas de más de 24 horas y los reportes descartados hace más de 30 días
// (con su foto). Desde FECHA_BORRADO, borra todo.
export async function cleanup(env, now) {
  await env.DB.prepare("DELETE FROM envios WHERE hora < ?").bind(Math.floor(now.getTime() / 3600000) - 24).run();
  const cutoff = isoUtc(now.getTime() - DISCARDED_DAYS * 86400000);
  const { results } = await env.DB.prepare(
    "SELECT foto_clave FROM reportes WHERE estado = 'descartado' AND actualizado_en < ? AND foto_clave IS NOT NULL",
  ).bind(cutoff).all();
  if (results.length) await env.FOTOS.delete(results.map((r) => r.foto_clave));
  await env.DB.prepare("DELETE FROM reportes WHERE estado = 'descartado' AND actualizado_en < ?").bind(cutoff).run();
  if (seasonClosed(env, now)) await purgeAll(env);
}
