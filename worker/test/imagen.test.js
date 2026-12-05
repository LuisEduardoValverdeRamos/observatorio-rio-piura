import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ImageError, MAX_SIDE, cleanJpeg } from "../src/imagen.js";
import { sampleJpeg } from "./dobles.js";

const text = (bytes) => Buffer.from(bytes).toString("latin1");
// Foto con la estructura de un teléfono, hecha con Pillow por la revisión de seguridad (make_images.py):
// EXIF con GPS, marca y modelo, miniatura, perfil ICC, XMP, IPTC, comentario, MPF y una segunda
// imagen pegada después del final.
const PHONE = new Uint8Array(readFileSync(new URL("./fixtures/telefono.jpg", import.meta.url)));

// La misma foto con otra medida en su cabecera. Se recorren los segmentos: la miniatura que va dentro
// del EXIF también tiene un SOF0, y no es el de la foto.
function withSize(bytes, width, height) {
  const out = bytes.slice();
  for (let i = 2; i + 8 < out.length; i += 2 + ((out[i + 2] << 8) | out[i + 3])) {
    if (out[i + 1] === 0xc0) {
      out.set([height >> 8, height & 255, width >> 8, width & 255], i + 5);
      return out;
    }
  }
  throw new Error("sin SOF0");
}

test("JPEG: se quitan EXIF, GPS, JFIF y comentarios; quedan las tablas, los datos y el final", () => {
  const input = sampleJpeg();
  const { bytes, width, height } = cleanJpeg(input);
  assert.deepEqual([width, height], [1, 1]);
  const out = text(bytes);
  for (const gone of ["Exif", "GPS", "Samsung", "Juan", "JFIF"]) assert.ok(!out.includes(gone), gone);
  assert.ok(out.includes("Adobe"), "APP14 Adobe se conserva: indica el color, no a la persona");
  assert.deepEqual([...bytes.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual([...bytes.subarray(-2)], [0xff, 0xd9]);
  // Los datos comprimidos (con 0xFF00 y el reinicio 0xFFD0) pasan intactos.
  const scan = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
  assert.ok(text(bytes).includes(text(scan)));
  assert.ok(bytes.length < input.length);
});

test("foto de teléfono: no queda EXIF, GPS, XMP, IPTC, ICC, comentario, MPF, miniatura ni segunda imagen", () => {
  const { bytes, width, height } = cleanJpeg(PHONE);
  assert.deepEqual([width, height], [640, 480]);
  const out = text(bytes);
  for (const gone of ["Exif", "SAMSUNG", "SM-A135", "XMP_CIUDAD", "IPTC_CIUDAD", "COMENTARIO_JUAN", "MPF", "THUMB", "SEGUNDA_IMAGEN", "ICC_PROFILE", "Photoshop", "http://ns.adobe.com"]) {
    assert.ok(!out.includes(gone), `quedó ${gone}`);
  }
  assert.ok(!out.includes("\xff\xfe"), "sin segmentos de comentario");
  assert.equal(out.indexOf("\xff\xd9"), out.length - 2, "termina en el primer final; lo de después se descarta");
});

test("JPEG progresivo: también se quitan los metadatos que vienen después del primer barrido", () => {
  const { bytes } = cleanJpeg(sampleJpeg({ progressive: true }));
  const out = text(bytes);
  assert.ok(!out.includes("Exif") && !out.includes("GPS"));
  assert.equal(out.split("\xff\xda").length - 1, 2, "quedan los dos barridos");
});

test("JPEG sin marcador final, o cortado a la mitad del barrido: se cierra", () => {
  assert.deepEqual([...cleanJpeg(sampleJpeg().subarray(0, -2)).bytes.subarray(-2)], [0xff, 0xd9]);
  const cut = cleanJpeg(PHONE.subarray(0, Math.floor(PHONE.length / 2)));
  assert.deepEqual([...cut.bytes.subarray(-2)], [0xff, 0xd9]);
});

test("se rechaza la foto «bomba»: más de 4096 píxeles por lado según su cabecera", () => {
  assert.equal(MAX_SIDE, 4096);
  assert.throws(() => cleanJpeg(withSize(PHONE, 60000, 60000)), ImageError);
  assert.throws(() => cleanJpeg(withSize(PHONE, 4097, 10)), /4096/);
  assert.deepEqual([cleanJpeg(withSize(PHONE, 4096, 3072)).width], [4096]);
  assert.throws(() => cleanJpeg(withSize(PHONE, 0, 480)), ImageError, "sin medida");
});

test("se rechaza lo que no es JPEG: PNG, GIF, SVG, HEIC; y un JPEG sin cuadro", () => {
  for (const content of ["\x89PNG\r\n\x1a\n", "GIF89a", '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', "\0\0\0\x18ftypheic"]) {
    assert.throws(() => cleanJpeg(Uint8Array.from(content, (c) => c.charCodeAt(0))), ImageError, JSON.stringify(content));
  }
  assert.throws(() => cleanJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff])), ImageError, "segmento más largo que el archivo");
  assert.throws(() => cleanJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])), ImageError, "sin SOF no hay medida");
});
