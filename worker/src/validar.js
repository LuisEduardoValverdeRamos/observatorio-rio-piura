// Validación del formulario contra las listas cerradas y los largos máximos.
// Devuelve los datos limpios o un mensaje por campo, en el mismo lenguaje del formulario.

import { DISTRITOS, PROFUNDIDADES, TENDENCIAS, TIPOS } from "./listas.js";

export const MAX_LUGAR = 120;
export const MAX_DETALLE = 280;
export const MAX_DAYS_BACK = 7;
export const MAX_MINUTES_AHEAD = 15;
// Celda de 0,005° (unos 550 m en Piura): la ubicación nunca se guarda con más detalle.
export const CELL = 0.005;
// Región Piura con margen. Una ubicación fuera de este recuadro se rechaza.
export const BBOX = { latMin: -6.6, latMax: -3.9, lonMin: -81.5, lonMax: -79.0 };

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const length = (text) => [...text].length;

export function toCell(value) {
  return Number((Math.round(value / CELL) * CELL).toFixed(3));
}

// Caracteres de control e invisibles (anchos cero, marcas y cambios de dirección, BOM), por código
// numérico para que el archivo no los contenga.
const INVISIBLE = [[0x0, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]];
const isInvisible = (ch) => {
  const code = ch.codePointAt(0);
  return INVISIBLE.some(([from, to]) => code >= from && code <= to);
};

// Un número de 7 cifras o más, aunque lleve espacios, puntos o guiones entre cifras: casi siempre un
// teléfono o un documento. No se publica (admin.js).
export function hasLongNumber(text) {
  return /(?:\d[\s.-]?){6}\d/.test(String(text || ""));
}

// Quita caracteres de control e invisibles y junta los espacios.
export function cleanText(value) {
  return [...String(value ?? "").normalize("NFC")]
    .map((ch) => (isInvisible(ch) ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function field(form, name) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function validate(form, now = new Date()) {
  const errors = {};
  const data = {};

  const tipo = field(form, "tipo");
  if (!has(TIPOS, tipo)) errors.tipo = "Elija qué vio.";
  data.tipo = tipo;

  const sinAgua = tipo === "sin_agua";
  const profundidad = field(form, "profundidad");
  if (sinAgua) data.profundidad = null;
  else if (has(PROFUNDIDADES, profundidad)) data.profundidad = profundidad;
  else errors.profundidad = "Elija hasta dónde llega el agua, o «No sé».";

  const tendencia = field(form, "tendencia");
  if (sinAgua || tendencia === "") data.tendencia = null;
  else if (has(TENDENCIAS, tendencia)) data.tendencia = tendencia;
  else errors.tendencia = "Elija una opción de la lista.";

  const distrito = field(form, "distrito");
  if (!has(DISTRITOS, distrito)) errors.distrito = "Elija su distrito, u «Otro distrito».";
  data.distrito = distrito;

  const lugar = cleanText(field(form, "lugar"));
  if (length(lugar) < 3) errors.lugar = "Escriba un lugar de referencia.";
  else if (length(lugar) > MAX_LUGAR) errors.lugar = `El lugar de referencia es muy largo (máximo ${MAX_LUGAR} caracteres).`;
  data.lugar = lugar;

  const detalle = cleanText(field(form, "detalle"));
  if (length(detalle) > MAX_DETALLE) errors.detalle = `El texto es muy largo (máximo ${MAX_DETALLE} caracteres).`;
  data.detalle = detalle || null;

  const latText = field(form, "lat").trim();
  const lonText = field(form, "lon").trim();
  data.lat = data.lon = null;
  if (latText || lonText) {
    const lat = Number(latText);
    const lon = Number(lonText);
    if (!latText || !lonText || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      errors.ubicacion = "La ubicación no es válida. Quítela y vuelva a intentarlo.";
    } else if (lat < BBOX.latMin || lat > BBOX.latMax || lon < BBOX.lonMin || lon > BBOX.lonMax) {
      errors.ubicacion = "La ubicación no está en la región Piura. Quítela para enviar el reporte.";
    } else {
      data.lat = toCell(lat);
      data.lon = toCell(lon);
    }
  }

  const visto = field(form, "visto").trim();
  const seen = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(visto) ? new Date(visto) : null;
  if (!seen || Number.isNaN(seen.getTime())) errors.visto = "Escriba la fecha y la hora en que lo vio.";
  else if (seen.getTime() > now.getTime() + MAX_MINUTES_AHEAD * 60000) errors.visto = "La fecha y la hora no pueden ser posteriores a este momento.";
  else if (seen.getTime() < now.getTime() - MAX_DAYS_BACK * 86400000) errors.visto = `Solo se reciben reportes de los últimos ${MAX_DAYS_BACK} días.`;
  data.visto = seen;

  const consentimiento = field(form, "consentimiento");
  if (!/^v\d{1,3}$/.test(consentimiento)) errors.consentimiento = "Para enviar, marque la casilla de consentimiento.";
  data.consentimiento = consentimiento;

  // Identificador del envío (UUID que genera el teléfono). Es opcional; si viene, debe ser un UUID.
  const envio = field(form, "envio_id").trim().toLowerCase();
  if (envio && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(envio)) {
    errors.envio_id = "El envío no es válido. Vuelva a cargar la página.";
  }
  data.envio_id = envio || null;

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}
