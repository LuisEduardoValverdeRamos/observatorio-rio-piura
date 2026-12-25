// D76 (auditoría A6): Lluvia y Quebradas llevan el recuadro de datos desactualizados (renderHeader, comun.js), y el
// título de la lluvia diaria de Lluvia dice la fecha del dato. Con los relojes simulados de relojes.mjs: el latest.json
// de las 12:20 del 20 dic, con la lluvia diaria de SENAMHI del 19 dic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";
import { DATO, RELOJES } from "./relojes.mjs";

const SITE = new URL("../../site/", import.meta.url);
const DATA = { generated_at_utc: DATO, stale_after_minutes: 180, stations: [], sources: [], rain_day: { date: "2026-12-19", stations: [] } };
const ESPERADO = {
  "13:10 del mismo día": { titulo: "Dónde llovió ayer, 19 dic", recuadro: null },
  "00:30 del día siguiente": { titulo: "Dónde llovió el 19 dic", recuadro: /^Este sitio no se actualiza desde el 20 dic a las 12:20; pasa a veces, sobre todo de noche\. Si llueve fuerte donde usted está, no espere a este sitio: siga lo que diga su municipalidad\. Emergencias: 115\./ },
  "30 horas después": { titulo: "Dónde llovió el 19 dic", recuadro: /^Este sitio no se actualiza desde el 20 dic a las 12:20; pasa a veces/ },
};

// renderHeader con un documento de juguete que solo tiene el recuadro (como en lluvia.html y quebradas.html).
function recuadro(ahora) {
  const c = cargar({ ahora });
  const box = { hidden: true, innerHTML: "", dataset: { scope: "update" } };
  c.global.document = { getElementById: (id) => (id === "stale" ? box : null), querySelectorAll: () => [] };
  c.with({ DATA }, "renderHeader(DATA, false)");
  return box;
}

for (const [reloj, ahora] of Object.entries(RELOJES)) {
  test(`A6, reloj ${reloj}: el recuadro de datos desactualizados y el título de la lluvia de ayer con la fecha del dato`, () => {
    const box = recuadro(ahora);
    const e = ESPERADO[reloj];
    if (e.recuadro) {
      assert.equal(box.hidden, false);
      assert.match(box.innerHTML.replace(/<svg.*?<\/svg>/, "").replace(/<\/?span>/g, ""), e.recuadro);
    } else {
      assert.equal(box.hidden, true);
    }
    const c = cargar({ archivos: ["js/comun.js", "js/lluvia.js"], ahora });
    assert.equal(c.with({ rd: DATA.rain_day }, "lvRainTitle(rd)"), e.titulo);
  });
}

test("A6: lluvia.html y quebradas.html tienen el recuadro, solo para la actualización vieja", () => {
  for (const page of ["lluvia.html", "quebradas.html"]) {
    const html = readFileSync(new URL(page, SITE), "utf8");
    assert.match(html, /<div class="banner" id="stale" role="alert" data-scope="update" hidden><\/div>/, page);
    // Arriba de todo, después del título.
    assert.ok(html.indexOf('id="stale"') < html.indexOf("</h1>") + 400, page);
  }
  // El título fijo «Dónde llovió ayer» ya no queda solo en el HTML: lluvia.js lo arma con la fecha.
  // D86: con la pestaña «Ayer» de la lista (listTitle); las otras dos, «la última hora» y «las últimas 24 horas».
  assert.match(readFileSync(new URL("js/lluvia.js", SITE), "utf8"), /\$\("h-lv-rain"\)\.textContent = listTitle\(data\)/);
  assert.match(readFileSync(new URL("js/lluvia.js", SITE), "utf8"), /: lvRainTitle\(data\.rain_day\);/);
});
