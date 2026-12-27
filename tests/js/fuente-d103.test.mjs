// D103: en las tarjetas de río de la portada, el dato se comprueba con un toque. El número del aviso enlaza a la lista
// oficial de avisos hidrológicos de SENAMHI (no hay una dirección por aviso) y «Fuente: SENAMHI» enlaza a la página de
// SENAMHI de la estación (source_url de latest.json). Cada dato una vez: el número del aviso no se repite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargarPortada } from "./dom-juguete.mjs";

const DATA = JSON.parse(readFileSync(new URL("../../data/latest.json", import.meta.url), "utf8"));
const AHORA = Date.parse(DATA.generated_at_utc) + 10 * 60e3;
const AVISOS = "https://observatorio.senamhi.gob.pe/gestion-riesgo-desastres/avisos-hidrologicos";

function portada() {
  return cargarPortada({ ahora: AHORA });
}

test("cada tarjeta de río lleva «Fuente: SENAMHI» con el source_url de su estación, una vez", () => {
  const c = portada();
  const html = c.with({ data: DATA }, "state.data = data; frontRowsHtml(data)");
  const rivers = html.split('<div class="hl-srow').filter((r) => r.includes("hl-river"));
  assert.ok(rivers.length >= 2);
  for (const r of rivers) {
    const code = r.match(/data-code="([^"]+)"/)[1];
    const st = DATA.stations.find((s) => s.code === code);
    const links = [...r.matchAll(/<a href="([^"]+)" rel="noopener">Fuente: SENAMHI(?:<span class="sr-only"> de [^<]+<\/span>)?<\/a>/g)];
    assert.equal(links.length, 1, code);
    assert.equal(links[0][1], st.source_url, code);
    if (code === "210503") {
      // D105: en la ciudad, bajo el caudal, con la otra medición oficial, y no en la línea de los enlaces.
      assert.match(r, /<\/div><p class="hl-src"><a [^>]*>Fuente: SENAMHI<span class="sr-only"> de [^<]+<\/span><\/a>, puente Eguiguren\. El PECHP mide en el puente Sánchez Cerro y suele registrar más\. <a href="rio\.html#dos-mediciones">Por qué difieren<\/a><\/p>/);
      assert.doesNotMatch(r.slice(r.indexOf('<p class="hl-links">')), /Fuente: SENAMHI/);
    } else {
      // En la línea de los enlaces, después de «Ver el gráfico y los umbrales».
      assert.match(r, /<p class="hl-links"><button[^>]*>Ver el gráfico y los umbrales.*?<\/button><a [^>]*>Fuente: SENAMHI</);
    }
  }
});

test("el número del aviso enlaza a la lista oficial de SENAMHI y no se repite", () => {
  const c = portada();
  const html = c.with({ data: DATA }, "state.data = data; frontRowsHtml(data)");
  const nums = [...html.matchAll(/<a href="([^"]+)" rel="noopener">N\.° (\d+)<\/a>/g)];
  for (const [, href, n] of nums) {
    assert.equal(href, AVISOS);
    const row = html.split('<div class="hl-srow').find((r) => r.includes(`>N.° ${n}</a>`));
    assert.equal((row.match(new RegExp(`N\\.° ${n}\\b`, "g")) || []).length, 1, n);
  }
  assert.equal(c.run("SENAMHI_HYDRO_URL"), AVISOS);
});
