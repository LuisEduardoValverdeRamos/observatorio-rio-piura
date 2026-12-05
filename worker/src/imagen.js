// Quita los metadatos de una foto (EXIF con la ubicación GPS, la marca del teléfono, la hora, la
// miniatura) sin decodificar la imagen: se copian solo los bloques que hacen falta para verla.
// El navegador ya la reduce y la vuelve a codificar; esto es la segunda barrera, en el servidor.

export class ImageError extends Error {}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// Bloques de PNG necesarios para dibujar la imagen. Se descartan tEXt, zTXt, iTXt, eXIf, tIME y los demás.
const PNG_KEEP = new Set(["IHDR", "PLTE", "tRNS", "cHRM", "gAMA", "iCCP", "sBIT", "sRGB", "bKGD", "IDAT", "IEND"]);

export function sniff(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return "image/png";
  return null;
}

export function stripMetadata(bytes) {
  const type = sniff(bytes);
  if (type === "image/jpeg") return { bytes: stripJpeg(bytes), type };
  if (type === "image/png") return { bytes: stripPng(bytes), type };
  throw new ImageError("La foto debe ser JPEG o PNG.");
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function isAdobe(bytes, start, end) {
  // APP14 «Adobe» indica cómo convertir los colores; no lleva datos de la persona ni del teléfono.
  return end - start >= 5 && String.fromCharCode(...bytes.subarray(start, start + 5)) === "Adobe";
}

// Recorre los segmentos del JPEG. Se quitan APP0-APP15 (salvo APP14 Adobe) y los comentarios (COM).
// Después de cada SOS vienen datos comprimidos hasta el siguiente marcador; en un JPEG progresivo
// hay varios SOS y entre ellos puede haber más segmentos, que también se revisan.
export function stripJpeg(bytes) {
  const parts = [bytes.subarray(0, 2)];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new ImageError("La foto está dañada.");
    while (bytes[i + 1] === 0xff) i++; // bytes de relleno antes del marcador
    const marker = bytes[i + 1];
    if (marker === undefined) break;
    const start = i;
    i += 2;
    if (marker === 0xd9) return concat([...parts, bytes.subarray(start, i)]); // EOI
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(bytes.subarray(start, i));
      continue;
    }
    if (i + 2 > bytes.length) throw new ImageError("La foto está incompleta.");
    const length = (bytes[i] << 8) | bytes[i + 1];
    const end = i + length;
    if (length < 2 || end > bytes.length) throw new ImageError("La foto está dañada.");
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const drop = marker === 0xfe || (isApp && !(marker === 0xee && isAdobe(bytes, i + 2, end)));
    if (!drop) parts.push(bytes.subarray(start, end));
    i = end;
    if (marker === 0xda) {
      let j = i;
      for (;;) {
        j = bytes.indexOf(0xff, j);
        if (j === -1 || j + 1 >= bytes.length) {
          // Sin marcador final: se copia lo que queda y se cierra la imagen.
          parts.push(bytes.subarray(i), Uint8Array.of(0xff, 0xd9));
          return concat(parts);
        }
        const next = bytes[j + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) j += 2;
        else if (next === 0xff) j += 1;
        else break;
      }
      parts.push(bytes.subarray(i, j));
      i = j;
    }
  }
  parts.push(Uint8Array.of(0xff, 0xd9));
  return concat(parts);
}

export function stripPng(bytes) {
  const parts = [bytes.subarray(0, 8)];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = 8;
  while (i + 12 <= bytes.length) {
    const length = view.getUint32(i);
    const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    const end = i + 12 + length;
    if (end > bytes.length) throw new ImageError("La foto está dañada.");
    if (PNG_KEEP.has(type)) parts.push(bytes.subarray(i, end));
    i = end;
    if (type === "IEND") return concat(parts);
  }
  throw new ImageError("La foto está incompleta.");
}
