// Avisos en el orden de los ríos y resumen de dos líneas (comun.js), que usan la portada y Avisos.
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

test("los avisos de ríos van del Piura (de la sierra al mar) al Chira y al Tumbes, de referencia", () => {
  const data = datos();
  const c = cargar({ ahora: data.generated_at_utc });
  const orden = JSON.parse(c.with({ data }, "JSON.stringify(sortedHydroWarnings(data).map(({ w, river }) => [w.number, river.id, river.context]))"));
  assert.deepEqual(orden, [[1891, "piura", false], [1895, "piura", false], [1901, "chira", false], [1903, "tumbes", true]]);
});

test("un aviso de una estación que el sitio no sigue va por el río de su título, después de las conocidas", () => {
  const data = datos();
  data.hydro_warnings.push({ number: 1, station: "PUENTE SANCHEZ CERRO", level: "rojo", issued_utc: "2026-12-10T15:00:00Z",
    title: "INCREMENTO DEL CAUDAL DEL RÍO PIURA - ESTACIÓN PUENTE SANCHEZ CERRO" });
  const c = cargar({ ahora: data.generated_at_utc });
  const orden = JSON.parse(c.with({ data }, "JSON.stringify(sortedHydroWarnings(data).map(({ w }) => w.number))"));
  assert.deepEqual(orden, [1891, 1895, 1, 1901, 1903]);
});

test("el resumen de ríos nombra nivel y estación, en orden, y rotula el Tumbes como de referencia", () => {
  const data = datos();
  const c = cargar({ ahora: data.generated_at_utc });
  const [rios, lluvia] = c.with({ data }, "avisosLines(data)");
  assert.equal(rios, "Ríos: 4 avisos vigentes: naranja en Tambogrande y amarillo en Puente Eguiguren (río Piura); "
    + "naranja en Pte. Simón Rodríguez (río Chira); amarillo en El Tigre (río Tumbes, de referencia).");
  // El aviso de lluvias de nivel extremo va en negrita, como antes en la portada.
  // D80: sin el aviso por distrito, el nivel del país, dicho como del país y sin negrita (la negrita va desde el nivel 3
  // en Piura).
  assert.match(lluvia, /^Lluvia: aviso de nivel 4 \(extremo\) en el país \(aún sin mapa por distrito\)/);
});

test("sin avisos de ríos, el resumen lo dice; un aviso próximo se cuenta aparte", () => {
  const data = datos();
  data.hydro_warnings = [];
  const c = cargar({ ahora: data.generated_at_utc });
  assert.equal(c.with({ data }, "avisosLines(data)[0]"), "Ríos: sin avisos vigentes en la última consulta.");
  data.hydro_warnings = avisos10dic().slice(0, 1).map((w) => ({ ...w, status: "Próximo" }));
  assert.equal(c.with({ data }, "avisosLines(data)[0]"), "Ríos: sin avisos vigentes en la última consulta. Además, 1 aviso próximo.");
});

test("el aviso de lluvias dice en qué lugares consultados rige, sin repetirlos", () => {
  const data = datos();
  const c = cargar({ ahora: data.generated_at_utc });
  const html = c.with({ data }, "rainNoticeHtml(data)");
  // D80: sin el mapa por distrito (la copia de pruebas es anterior a D61), los lugares de la consulta por punto.
  assert.match(html, /Falta el mapa por distrito del aviso N\.° 486\. La consulta por punto de SENAMHI lo da como vigente en Bajo Piura \(Catacaos\), cuenca media y alta del Piura \(Chulucanas\) y Bajo Chira \(Sullana\)\./);
  // Sin points (un latest.json viejo), la línea queda como antes.
  data.weather_warnings = data.weather_warnings.map(({ points, ...w }) => w);
  assert.doesNotMatch(c.with({ data }, "rainNoticeHtml(data)"), /Incluye/);
});
