// Avisos de SENAMHI en comun.js: el aviso de lluvias con sus lugares.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";

// Avisos hidrológicos del 10-dic-2026 en el orden en que los devolvió el WFS de SENAMHI: el Tumbes primero.
function avisos10dic() {
  const aviso = (number, station, river, level, issued) => ({
    number, station, level, issued_utc: issued,
    title: `SITUACIÓN ACTUAL DEL CAUDAL DEL RÍO ${river} - ESTACIÓN ${station}`,
    danger: "", recommendation: "", source: "SENAMHI PHISIS (WFS)",
  });
  return [
    aviso(1903, "EL TIGRE", "TUMBES", "amarillo", "2026-12-10T13:00:00Z"),
    aviso(1901, "PTE. SIMÓN RODRÍGUEZ", "CHIRA", "naranja", "2026-12-10T09:00:00Z"),
    aviso(1895, "PUENTE EGUIGUREN", "PIURA", "amarillo", "2026-12-10T04:00:00Z"),
    aviso(1891, "TAMBOGRANDE", "PIURA", "naranja", "2026-12-09T19:00:00Z"),
  ];
}

function datos() {
  const data = fixture();
  data.hydro_warnings = avisos10dic();
  return data;
}

test("el aviso de lluvias dice en qué lugares consultados rige, sin repetirlos", () => {
  const data = datos();
  const c = cargar({ ahora: data.generated_at_utc });
  const html = c.with({ data }, "rainNoticeHtml(data)");
  assert.match(html, /Incluye Bajo Piura \(Catacaos\), cuenca media y alta del Piura \(Chulucanas\) y Bajo Chira \(Sullana\)\./);
  // Sin points (un latest.json viejo), la línea queda como antes.
  data.weather_warnings = data.weather_warnings.map(({ points, ...w }) => w);
  assert.doesNotMatch(c.with({ data }, "rainNoticeHtml(data)"), /Incluye/);
});
