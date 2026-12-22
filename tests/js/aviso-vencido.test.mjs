// D76 (auditoría A1 y A2): el aviso de quebradas vencido sin una consulta posterior al vencimiento. Mi zona, Quebradas
// y la portada dicen que venció, qué marcaba (zonas y nivel más alto del distrito) y que el siguiente no se consultó;
// nunca «no marca zonas» ni «no hay uno nuevo». Con los relojes simulados de relojes.mjs: el latest.json es de las 12:20
// del 20 dic y trae el aviso del 19 dic, que venció el 20 dic a las 13:00.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";
import { DATO, RELOJES } from "./relojes.mjs";

const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const MARCAVELICA = PLACES.find((p) => p.id === "marcavelica");
const sin = (t) => t.replace(/[  ]/g, " ");
const zona = (district, province, level) => ({ lat: -4.6, lon: -80.7, level, province, district, city_or_lower: false });
const varias = (n, z) => Array.from({ length: n }, () => z);
// El aviso del 19 dic: 22 zonas en Marcavelica (5 de nivel 4, 13 de nivel 3 y 4 de nivel 2) y 3 en Ayabaca, de nivel 3.
const AVISO = {
  date: "2026-12-19", texts: [], source: "SENAMHI PHISIS (WFS)", fetched_at_utc: DATO,
  zones: [...varias(5, zona("Marcavelica", "Sullana", 4)), ...varias(13, zona("Marcavelica", "Sullana", 3)),
    ...varias(4, zona("Marcavelica", "Sullana", 2)), ...varias(3, zona("Ayabaca", "Ayabaca", 3))],
};
// latest.json con el aviso del 19 dic. intento: hora de la última consulta del aviso; ok: si respondió (si no, su último
// éxito es el de las 12:20).
function datos({ intento = DATO, ok = true, aviso = AVISO } = {}) {
  const data = fixture();
  data.generated_at_utc = intento;
  data.ravine_warnings = aviso;
  data.sources = [...data.sources.filter((s) => s.source !== "senamhi_wfs_quebradas"),
    { source: "senamhi_wfs_quebradas", ok, last_attempt_utc: intento, last_success_utc: ok ? intento : DATO }];
  return data;
}
const HOY = "El aviso de quebradas de SENAMHI del 19 dic venció hoy a las 13:00.";
const AYER = "El aviso de quebradas de SENAMHI del 19 dic venció el 20 dic a las 13:00.";
const ESPERADO = {
  "13:10 del mismo día": { vencio: HOY, consulta: "Aún no se consultó el siguiente: la última consulta que respondió fue a las 12:20." },
  "00:30 del día siguiente": { vencio: AYER, consulta: "Aún no se consultó el siguiente: la última consulta que respondió fue el 20 dic a las 12:20." },
  "30 horas después": { vencio: AYER, consulta: "Aún no se consultó el siguiente: la última consulta que respondió fue el 20 dic a las 12:20." },
};
const NUNCA = /no marca zonas|no hay uno nuevo|Sin aviso|no había uno nuevo/;

function miZona(ahora) {
  const c = cargar({ ahora });
  Object.assign(c.global, navegador());
  c.run(readFileSync(new URL("../../site/js/mi-zona.js", import.meta.url), "utf8"));
  c.with({ CFG: { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" } }, "MZ = CFG");
  return c;
}

const cuadro = (ubigeo, name, province, lon, lat) => ({
  type: "Feature", properties: { ubigeo, name, province },
  geometry: { type: "Polygon", coordinates: [[[lon, lat], [lon + 0.1, lat], [lon + 0.1, lat + 0.1], [lon, lat + 0.1], [lon, lat]]] },
});
const GEO = { type: "FeatureCollection", features: [cuadro("200605", "Marcavelica", "Sullana", -80.8, -4.7), cuadro("200201", "Ayabaca", "Ayabaca", -79.8, -4.7), cuadro("200105", "Catacaos", "Piura", -80.7, -5.35)] };
function quebradas(ahora, data) {
  const c = cargar({ archivos: ["js/comun.js", "js/quebradas.js"], ahora });
  c.with({ GEO, L: data }, "var ctx = qcContext(L, GEO, null); var d = (n) => ctx.districts.find((x) => x.name === n);");
  return c;
}

for (const [reloj, ahora] of Object.entries(RELOJES)) {
  const { vencio, consulta } = ESPERADO[reloj];

  test(`A1, Mi zona, reloj ${reloj}: venció, qué marcaba en el distrito y que no se consultó el siguiente`, () => {
    const c = miZona(ahora);
    const data = datos();
    assert.equal(JSON.parse(c.with({ data }, "JSON.stringify(ravineState(data).kind)")), "lapsed");
    const texto = c.with({ P: MARCAVELICA, data }, "ravineText(P, data)");
    assert.equal(texto, `${vencio} Marcaba 22 zonas en Marcavelica, la más alta de nivel 4. ${consulta}`);
    assert.doesNotMatch(texto, NUNCA);
    // La etiqueta del semáforo no dice «sin zonas» y el mensaje de WhatsApp lleva la misma línea.
    const chip = c.with({ P: MARCAVELICA, data }, "ravineChip(placeRavines(P, data))");
    assert.match(chip, /AVISO VENCIDO/);
    assert.doesNotMatch(chip, /SIN ZONAS/);
    const share = sin(c.with({ P: MARCAVELICA, data }, "placeShareText(P, data)"));
    assert.ok(share.includes(`\n• Quebradas: e${vencio.slice(1)} Marcaba 22 zonas en Marcavelica, la más alta de nivel 4. ${consulta}\n`), share);
    // Un distrito sin zonas en el aviso vencido: «no marcaba», en pasado, nunca «no marca».
    const sechura = PLACES.find((p) => p.id === "sechura");
    assert.equal(c.with({ P: sechura, data }, "ravineText(P, data)"), `${vencio} No marcaba zonas en Sechura. ${consulta}`);
  });

  test(`A2, Quebradas, reloj ${reloj}: la frase de arriba y la ficha del distrito dicen lo mismo`, () => {
    const c = quebradas(ahora, datos());
    assert.equal(c.run("ctx.st.kind"), "lapsed");
    assert.equal(c.run("qcLeadText(ctx)"), `${vencio} Marcaba 25 zonas en Piura, la más alta de nivel 4. ${consulta}`);
    assert.equal(c.run("qcHeadText(d('Marcavelica'), null, null, null, ctx)"), `${vencio} Marcaba 22 zonas en Marcavelica, la más alta de nivel 4. ${consulta}`);
    assert.equal(c.run("qcHeadText(d('Ayabaca'), null, null, null, ctx)"), `${vencio} Marcaba 3 zonas en Ayabaca, la más alta de nivel 3. ${consulta}`);
    const card = c.run("qcCardHtml(d('Catacaos'), ctx, null)");
    assert.ok(card.includes(`${vencio} No marcaba zonas en Catacaos. ${consulta}`), card);
    assert.doesNotMatch(c.run("qcLeadText(ctx)") + card + c.run("qcWhenHtml(ctx.st, ctx.data)"), NUNCA);
    assert.match(c.run("qcWhenHtml(ctx.st, ctx.data)"), /aviso oficial de SENAMHI/);
  });

  test(`A1, portada, reloj ${reloj}: la tarjeta de quebradas no desaparece y dice lo mismo`, () => {
    const c = cargar({ ahora });
    const t = c.with({ data: datos() }, "ravineFrontText(data)");
    assert.equal(t, `${vencio} Marcaba 25 zonas en Piura, la más alta de nivel 4. ${consulta}`);
  });
}

test("A1: la consulta de después del vencimiento falló: «no pudimos consultar el siguiente»", () => {
  const c = miZona(RELOJES["13:10 del mismo día"]);
  const data = datos({ intento: "2026-12-20T18:05:00Z", ok: false });
  assert.equal(c.with({ P: MARCAVELICA, data }, "ravineText(P, data)"),
    `${HOY} Marcaba 22 zonas en Marcavelica, la más alta de nivel 4. No pudimos consultar el siguiente: la última consulta que respondió fue a las 12:20.`);
});

test("A1: antes del vencimiento, el aviso rige; con una consulta posterior al vencimiento, se puede decir que no hay uno nuevo", () => {
  // 12:50 del 20 dic: el aviso del 19 dic todavía rige.
  const antes = miZona("2026-12-20T17:50:00Z");
  assert.equal(antes.with({ P: MARCAVELICA, data: datos() }, "ravineText(P, data)"), "SENAMHI marca 22 zonas en Marcavelica hasta hoy a las 13:00.");
  // 13:30: la consulta de las 13:20 respondió y SENAMHI seguía con el aviso del 19 dic.
  const despues = quebradas("2026-12-20T18:30:00Z", datos({ intento: "2026-12-20T18:20:00Z" }));
  assert.equal(despues.run("ctx.st.kind"), "none");
  assert.equal(despues.run("qcLeadText(ctx)"), "El aviso de activación de quebradas de SENAMHI venció hoy a las 13:00 y en la consulta de las 13:20 no había uno nuevo.");
});

test("A1: la portada arma la tarjeta y la capa del mapa con ravineFrontText, no con ravineShort", () => {
  const js = readFileSync(new URL("../../site/js/principal.js", import.meta.url), "utf8");
  assert.ok(!/ravineShort\(/.test(js), "principal.js no usa ravineShort: la tarjeta desaparecería con el aviso vencido");
  // D81: la fila de quebradas del resumen de la portada (antes, la tarjeta) y la capa del mapa.
  assert.equal((js.match(/ravineFrontText\(data\)/g) || []).length, 2);
});
