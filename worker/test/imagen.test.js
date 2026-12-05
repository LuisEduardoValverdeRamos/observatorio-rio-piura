import assert from "node:assert/strict";
import { test } from "node:test";

import { ImageError, sniff, stripMetadata } from "../src/imagen.js";
import { sampleJpeg } from "./dobles.js";

const text = (bytes) => Buffer.from(bytes).toString("latin1");

test("JPEG: se quitan EXIF, GPS, JFIF y comentarios; quedan las tablas, los datos y el final", () => {
  const input = sampleJpeg();
  const { bytes, type } = stripMetadata(input);
  assert.equal(type, "image/jpeg");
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

test("JPEG progresivo: también se quitan los metadatos que vienen después del primer barrido", () => {
  const { bytes } = stripMetadata(sampleJpeg({ progressive: true }));
  const out = text(bytes);
  assert.ok(!out.includes("Exif") && !out.includes("GPS"));
  assert.equal(out.split("\xff\xda").length - 1, 2, "quedan los dos barridos");
});

test("JPEG sin marcador final: se cierra", () => {
  const input = sampleJpeg().subarray(0, -2);
  const { bytes } = stripMetadata(input);
  assert.deepEqual([...bytes.subarray(-2)], [0xff, 0xd9]);
});

test("PNG: se quitan tEXt, iTXt y eXIf", () => {
  const chunk = (type, data) => {
    const body = [...type].map((c) => c.charCodeAt(0)).concat(data);
    const len = data.length;
    return [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...body, 0, 0, 0, 0];
  };
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
  const png = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...chunk("tEXt", ascii("Author\0Juan Perez")),
    ...chunk("eXIf", ascii("MM\0*GPS")),
    ...chunk("iTXt", ascii("Location\0\0\0\0\0Catacaos")),
    ...chunk("IDAT", [1, 2, 3]),
    ...chunk("IEND", []),
  ]);
  const { bytes, type } = stripMetadata(png);
  assert.equal(type, "image/png");
  const out = text(bytes);
  for (const gone of ["tEXt", "eXIf", "iTXt", "Juan", "GPS", "Catacaos"]) assert.ok(!out.includes(gone), gone);
  for (const kept of ["IHDR", "IDAT", "IEND"]) assert.ok(out.includes(kept), kept);
});

test("se rechaza lo que no es JPEG ni PNG", () => {
  assert.equal(sniff(new TextEncoder().encode("GIF89a")), null);
  assert.throws(() => stripMetadata(new TextEncoder().encode("<svg onload=alert(1)>")), ImageError);
  assert.throws(() => stripMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff])), ImageError, "segmento más largo que el archivo");
});
