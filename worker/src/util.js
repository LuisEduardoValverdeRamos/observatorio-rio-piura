// Utilidades sin dependencias: respuestas, CORS, comparación en tiempo constante, códigos y horas.

const enc = new TextEncoder();

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

export function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

// Cabeceras CORS solo para un origen de la lista (el sitio en GitHub Pages y el dominio futuro).
export function corsHeaders(request, env) {
  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins(env).includes(origin)) return null;
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

// HMAC-SHA256 en hexadecimal. Con una clave secreta, quien vea el resultado no puede probar
// direcciones IP una por una hasta dar con la que lo produjo.
export async function hmacHex(key, message) {
  const cryptoKey = await crypto.subtle.importKey("raw", enc.encode(String(key)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(message));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// La conexión que se cuenta: la IPv4 entera o, en IPv6, el prefijo /64, que suele ser un hogar o un
// teléfono (cambiar los últimos 64 bits no da un cupo nuevo).
export function connectionKey(ip) {
  const text = String(ip || "").trim().toLowerCase();
  if (!text.includes(":")) return text;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  if (mapped) return mapped[1];
  const [head, tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":")}::/64`;
}

// Compara dos secretos sin cortar en el primer carácter distinto: se comparan sus resúmenes SHA-256,
// que siempre miden 32 bytes, recorriéndolos enteros.
export async function safeEqual(a, b) {
  const [da, db] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(a))),
    crypto.subtle.digest("SHA-256", enc.encode(String(b))),
  ]);
  const x = new Uint8Array(da);
  const y = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// Código del reporte: «R-» y seis caracteres sin los que se confunden (0/O, 1/I/L, U/V). Son 29^6,
// unos 594 millones: adivinar uno para pedir el borrado de un reporte ajeno no es práctico.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
export const CODE_LENGTH = 6;
export function newCode() {
  const limit = 256 - (256 % ALPHABET.length); // sin sesgo: se descartan los bytes del último tramo
  let out = "";
  while (out.length < CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(12))) {
      if (b < limit && out.length < CODE_LENGTH) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return `R-${out}`;
}

// Acepta el código con o sin «R-», en minúsculas o con espacios: «r 7k2q4m», «R7K2Q4M».
export function normalizeCode(text) {
  const raw = String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith("R") && raw.length === CODE_LENGTH + 1 ? raw.slice(1) : raw;
  return new RegExp(`^[A-Z0-9]{${CODE_LENGTH}}$`).test(body) ? `R-${body}` : null;
}

// Hora en UTC, sin milisegundos, para que las cadenas se ordenen bien en SQLite.
export function isoUtc(date) {
  return new Date(date).toISOString().replace(/\.\d{3}Z$/, "Z");
}

// Fecha AAAA-MM-DD en hora de Perú (UTC-5, sin horario de verano).
export function limaDate(date) {
  return new Date(new Date(date).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}
