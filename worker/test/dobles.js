// Dobles en memoria de D1 y R2 para correr el Worker con «node --test», sin wrangler ni red.
// D1 se imita con SQLite en memoria (node:sqlite) y el mismo schema.sql: las consultas son las reales.

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const SCHEMA = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");

class FakeStatement {
  constructor(db, sql, args = []) {
    this.db = db;
    this.sql = sql;
    this.args = args;
  }

  bind(...args) {
    return new FakeStatement(this.db, this.sql, args);
  }

  async first() {
    const row = this.db.prepare(this.sql).get(...this.args);
    return row ? { ...row } : null;
  }

  async all() {
    return { success: true, results: this.db.prepare(this.sql).all(...this.args).map((r) => ({ ...r })), meta: {} };
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...this.args);
    return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
  }
}

export class FakeD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec(SCHEMA);
  }

  prepare(sql) {
    return new FakeStatement(this.db, sql);
  }

  // Como D1: todas o ninguna.
  async batch(statements) {
    this.db.exec("BEGIN");
    try {
      const out = [];
      for (const s of statements) out.push(await s.run());
      this.db.exec("COMMIT");
      return out;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  rows(sql, ...args) {
    return this.db.prepare(sql).all(...args).map((r) => ({ ...r }));
  }
}

export class FakeR2 {
  constructor() {
    this.objects = new Map();
  }

  async put(key, value, options = {}) {
    const bytes = new Uint8Array(value instanceof Uint8Array ? value : await new Response(value).arrayBuffer());
    this.objects.set(key, { bytes: bytes.slice(), httpMetadata: options.httpMetadata || {} });
    return { key };
  }

  async get(key) {
    const object = this.objects.get(key);
    if (!object) return null;
    return { body: new Blob([object.bytes]).stream(), httpMetadata: object.httpMetadata, arrayBuffer: async () => object.bytes.slice().buffer };
  }

  async delete(keys) {
    for (const key of [].concat(keys)) this.objects.delete(key);
  }

  // El cursor es la última clave de la página, como un cursor opaco que no se mueve al borrar.
  async list({ cursor, limit = 1000 } = {}) {
    const keys = [...this.objects.keys()].sort().filter((k) => !cursor || k > cursor);
    const page = keys.slice(0, limit);
    return { objects: page.map((key) => ({ key })), truncated: keys.length > limit, cursor: page.at(-1) };
  }
}

export const ORIGIN = "https://luiseduardovalverderamos.github.io";
export const ADMIN = "a".repeat(43);
export const PIPELINE = "p".repeat(43);
export const NOW = new Date("2026-12-05T19:00:00Z"); // 14:00 en Piura

export function makeEnv(overrides = {}) {
  return {
    DB: new FakeD1(),
    FOTOS: new FakeR2(),
    ALLOWED_ORIGINS: `${ORIGIN}, https://observatorio.example.pe/`,
    ADMIN_TOKEN: ADMIN,
    PIPELINE_TOKEN: PIPELINE,
    IP_KEY: "k".repeat(43),
    TURNSTILE: "no", // como en el equipo de desarrollo; las pruebas de Turnstile lo quitan
    ...overrides,
  };
}

export function reportForm(fields = {}, photo = null) {
  const base = {
    tipo: "rio",
    profundidad: "rodilla",
    tendencia: "sube",
    distrito: "catacaos",
    lugar: "Pedregal Grande, junto al puente del dren",
    visto: "2026-12-05T13:30-05:00",
    consentimiento: "v1",
    ...fields,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(base)) if (value !== undefined) form.append(key, value);
  if (photo) form.append("foto", new Blob([photo], { type: "image/jpeg" }), "foto.jpg");
  return form;
}

// Arma la petición como la arma el navegador: cuerpo multipart con su largo.
export async function reportRequest(form, { origin = ORIGIN, ip = "203.0.113.5" } = {}) {
  const encoded = new Response(form);
  const type = encoded.headers.get("content-type");
  const body = await encoded.arrayBuffer();
  const headers = { "content-type": type, "content-length": String(body.byteLength), "cf-connecting-ip": ip };
  if (origin) headers.origin = origin;
  return new Request("https://reportes.example.workers.dev/reportes", { method: "POST", body, headers });
}

export function adminRequest(path, { method = "GET", token = ADMIN, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`https://reportes.example.workers.dev${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

// JPEG mínimo con la estructura de una foto de teléfono: JFIF, EXIF con GPS, comentario, tablas,
// un SOS con datos que contienen 0xFF00 y un reinicio, y el final. No hace falta que se pueda ver.
export function sampleJpeg({ progressive = false } = {}) {
  const seg = (marker, payload) => [0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff, ...payload];
  const ascii = (text) => [...text].map((c) => c.charCodeAt(0));
  const bytes = [
    0xff, 0xd8,
    ...seg(0xe0, ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")),
    ...seg(0xe1, ascii("Exif\0\0GPSLatitude -5.27183 GPSLongitude -80.68021 Samsung SM-A135")),
    ...seg(0xfe, ascii("comentario con nombre: Juan Perez")),
    ...seg(0xee, ascii("Adobe\0\x64\0\0\0\0\x01")),
    ...seg(0xdb, [0, ...new Array(64).fill(1)]),
    ...seg(progressive ? 0xc2 : 0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...seg(0xc4, [0, ...new Array(16).fill(0)]),
    ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56,
  ];
  if (progressive) {
    bytes.push(...seg(0xe1, ascii("Exif\0\0GPS otra vez")), ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x78, 0x9a);
  }
  bytes.push(0xff, 0xd9);
  return Uint8Array.from(bytes);
}
