// Quita los metadatos de una foto JPEG (EXIF con la ubicación GPS, la marca del teléfono, la hora,
// la miniatura, XMP, IPTC, perfiles y la segunda imagen que algunos teléfonos agregan al final) sin
// decodificarla: se copian solo los segmentos que hacen falta para verla. El navegador ya la reduce y
// la vuelve a codificar como JPEG; esto es la segunda barrera, en el servidor.
//
// Solo se acepta JPEG: el formulario siempre envía JPEG. Se rechaza la foto si dice medir más de
// MAX_SIDE píxeles por lado (una foto «bomba» que pesa poco y al abrirse ocupa gigas de memoria).

export class ImageError extends Error {}

export const MAX_SIDE = 4096;

// Marcadores SOF (inicio de cuadro): llevan el alto y el ancho. C4, C8 y CC no son SOF.
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export function isJpeg(bytes) {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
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

// Devuelve { bytes, width, height }. Recorre los segmentos: quita APP0-APP15 (salvo APP14 Adobe) y
// los comentarios (COM). Después de cada SOS vienen datos comprimidos hasta el siguiente marcador; en
// un JPEG progresivo hay varios SOS y entre ellos puede haber más segmentos, que también se revisan.
// Lo que venga después del marcador final (EOI) se descarta.
export function cleanJpeg(bytes) {
  if (!isJpeg(bytes)) throw new ImageError("La foto debe ser JPEG.");
  const parts = [bytes.subarray(0, 2)];
  let width = 0;
  let height = 0;
  let i = 2;
  const finish = () => {
    if (!width || !height) throw new ImageError("La foto está dañada.");
    return { bytes: concat(parts), width, height };
  };
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new ImageError("La foto está dañada.");
    while (bytes[i + 1] === 0xff) i++; // bytes de relleno antes del marcador
    const marker = bytes[i + 1];
    if (marker === undefined) break;
    const start = i;
    i += 2;
    if (marker === 0xd9) {
      parts.push(bytes.subarray(start, i)); // EOI
      return finish();
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(bytes.subarray(start, i));
      continue;
    }
    if (i + 2 > bytes.length) throw new ImageError("La foto está incompleta.");
    const length = (bytes[i] << 8) | bytes[i + 1];
    const end = i + length;
    if (length < 2 || end > bytes.length) throw new ImageError("La foto está dañada.");
    if (SOF.has(marker)) {
      if (length < 7) throw new ImageError("La foto está dañada.");
      height = (bytes[i + 3] << 8) | bytes[i + 4];
      width = (bytes[i + 5] << 8) | bytes[i + 6];
      if (width > MAX_SIDE || height > MAX_SIDE) {
        throw new ImageError(`La foto mide más de ${MAX_SIDE} píxeles por lado. Pruebe con otra.`);
      }
    }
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
          return finish();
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
  return finish();
}
