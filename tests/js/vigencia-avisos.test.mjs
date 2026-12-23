// D76 (auditoría A3): la vigencia de los avisos de lluvia sale de su inicio y su fin contra el reloj (warningPhase,
// comun.js), no del campo status, que es el de la hora de la consulta. La usan la portada (avisosLines), avisos.html
// (avisosLines, weatherCard) y bajo-piura.html (rainNoticeHtml, bajoVerdict). Con los relojes simulados de relojes.mjs:
// la consulta de las 12:20 del 20 dic trajo el aviso 522 como vigente (termina el 20 dic a las 23:59) y el 530 como
// próximo (empieza el 21 dic a las 00:00). D80: sin el aviso por distrito en estos datos, ningún nivel de Piura: el del
// país, dicho como del país.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { DATO, RELOJES } from "./relojes.mjs";

const PUNTOS = ["Bajo Piura (Catacaos)", "Cuenca media y alta del Piura (Chulucanas)", "Bajo Chira (Sullana)"];
const aviso = (number, level, code, status, start, end) => ({ id: number, number, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level, level_code: code, status, start, end, points: PUNTOS, description: "" });
const A522 = aviso(522, "Extrema", 4, "Vigente", "viernes, 18 de diciembre de 2026 a las 00:00 horas", "domingo, 20 de diciembre de 2026 a las 23:59 horas");
const A530 = aviso(530, "Fuerte", 3, "Próximo", "lunes, 21 de diciembre de 2026 a las 00:00 horas", "miércoles, 23 de diciembre de 2026 a las 23:59 horas");
const DATOS = { generated_at_utc: DATO, stale_after_minutes: 180, stations: [], hydro_warnings: [], weather_warnings: [A522, A530], sources: [] };

const ESPERADO = {
  "13:10 del mismo día": {
    fases: ["vigente", "proximo"], rige: [522],
    lluvia: "Lluvia: dos avisos: uno de nivel 4 (extremo) en el país (aún sin mapa por distrito), vigente hasta el 20 dic y otro de nivel 3 (fuerte) en el país (aún sin mapa por distrito), del 21 dic al 23 dic.",
    nota: /Falta el mapa por distrito del aviso N\.° 522\. La consulta por punto de SENAMHI lo da como vigente en Bajo Piura \(Catacaos\), .* Rige hasta el 20 dic\. <strong>Próximo:<\/strong> aviso de nivel 3 \(fuerte\) en el país \(aún sin mapa por distrito\), del 21 dic al 23 dic\./,
    tarjetas: ["Vigente hasta el 20 dic", "<strong>Próximo</strong> · del 21 dic al 23 dic"],
  },
  "00:30 del día siguiente": {
    fases: ["vencido", "vigente"], rige: [530],
    lluvia: "Lluvia: aviso de nivel 3 (fuerte) en el país (aún sin mapa por distrito), vigente hasta el 23 dic.",
    nota: /Falta el mapa por distrito del aviso N\.° 530\. La consulta por punto de SENAMHI .* Rige hasta el 23 dic\./,
    tarjetas: ["<strong>Vencido</strong> · terminó el 20 dic", "Vigente hasta el 23 dic"],
  },
  "30 horas después": {
    fases: ["vencido", "vigente"], rige: [530],
    lluvia: "Lluvia: aviso de nivel 3 (fuerte) en el país (aún sin mapa por distrito), vigente hasta el 23 dic.",
    nota: /Falta el mapa por distrito del aviso N\.° 530\. La consulta por punto de SENAMHI .* Rige hasta el 23 dic\./,
    tarjetas: ["<strong>Vencido</strong> · terminó el 20 dic", "Vigente hasta el 23 dic"],
  },
};

function conApp(ahora) {
  const c = cargar({ ahora });
  Object.assign(c.global, {
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    addEventListener: () => {},
    innerWidth: 360,
    document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} },
  });
  c.global.startData = () => {};
  c.run(readFileSync(new URL("../../site/js/app.js", import.meta.url), "utf8"));
  return c;
}

for (const [reloj, ahora] of Object.entries(RELOJES)) {
  const e = ESPERADO[reloj];
  test(`A3, reloj ${reloj}: vigente, próximo o vencido por inicio y fin, en la portada, avisos.html y bajo-piura.html`, () => {
    const c = conApp(ahora);
    c.with({ data: DATOS }, "0");
    assert.deepEqual(JSON.parse(c.run("JSON.stringify(data.weather_warnings.map(warningPhase))")), e.fases);
    // Bajo Piura: el aviso de hoy es el que rige ahora (sin su mapa por distrito).
    assert.deepEqual(JSON.parse(c.run("JSON.stringify(rainTodayUnknown(data))")), e.rige);
    assert.match(c.run("rainNoticeHtml(data)"), e.nota);
    // Portada y avisos.html: la línea de lluvia.
    assert.equal(c.run("avisosLines(data)[1]"), e.lluvia);
    // avisos.html: la tarjeta de cada aviso.
    for (const [i, t] of e.tarjetas.entries()) assert.ok(c.run(`weatherCard(data.weather_warnings[${i}], data)`).includes(t), `${reloj}: ${t}`);
  });
}

test("A3: sin fechas legibles, el campo status; el fin incluye su último minuto", () => {
  const c = cargar({ ahora: "2026-12-21T04:59:30Z" });
  assert.equal(c.with({ w: { status: "Próximo", start: "", end: "" } }, "warningPhase(w)"), "proximo");
  assert.equal(c.with({ w: { status: "Vigente" } }, "warningPhase(w)"), "vigente");
  // 23:59:30 del 20 dic: el aviso que termina «a las 23:59 horas» todavía rige.
  assert.equal(c.with({ w: A522 }, "warningPhase(w)"), "vigente");
});

test("A3: en la portada, avisos.html y bajo-piura.html la vigencia de los avisos de lluvia no lee el campo status", () => {
  const comun = readFileSync(new URL("../../site/js/comun.js", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../site/js/app.js", import.meta.url), "utf8");
  const cuerpo = (src, name) => src.slice(src.indexOf(`function ${name}(`), src.indexOf("\n}\n", src.indexOf(`function ${name}(`)));
  for (const name of ["rainNoticeHtml", "piuraRain", "rainWarningsToday"]) assert.doesNotMatch(cuerpo(comun, name), /\.status\b/, name);
  assert.doesNotMatch(cuerpo(comun, "avisosLines").split("const rain =")[1], /\.status\b/, "avisosLines (lluvia)");
  assert.doesNotMatch(cuerpo(app, "weatherCard"), /\.status\b/, "weatherCard");
  assert.doesNotMatch(cuerpo(app, "renderWarnings").split("// Lluvia")[1], /\.status\b/, "renderWarnings (lluvia)");
});
