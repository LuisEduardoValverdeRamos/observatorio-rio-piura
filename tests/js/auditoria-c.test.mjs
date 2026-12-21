// D76 (auditoría del 20-dic, sección C): la guía no se abre sola; el aviso de estaciones sin dato va debajo del veredicto
// y solo con las estaciones que importan en cada página; un solo criterio para contar estaciones sin dato (staleStations).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { cargarPortada, navegador } from "./dom-juguete.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;

test("C: la guía solo la abre el botón «?»: no hay apertura sola ni memoria de primera visita", () => {
  const ui = leer("js/ui.js");
  assert.deepEqual([...ui.matchAll(/\bopen\(([^)]*)\)/g)].map((m) => m[1]), ["btn"], "la única llamada es la del botón");
  assert.doesNotMatch(ui, /observatorio-piura:guia|open\(null\)|getElementById\("app"\)/);
});

// La copia de pruebas (28-nov) 10 minutos después, con las estaciones de `viejas` sin dato desde hace 8 horas.
function datos(viejas = []) {
  const d = fixture();
  const ahora = Date.parse(d.generated_at_utc) + 10 * 60e3;
  for (const s of d.stations) if (viejas.includes(s.code)) s.time_local = new Date(ahora - 8 * 3600e3).toISOString();
  return { d, ahora };
}
// renderStaleStations con el recuadro de la página (data-stations, si lo trae).
function aviso(ahora, data, stations) {
  const c = cargar({ ahora });
  const box = { hidden: true, innerHTML: "", dataset: stations ? { stations } : {} };
  c.global.document = { getElementById: (id) => (id === "stale-st" ? box : null), querySelectorAll: () => [] };
  c.with({ data }, "renderStaleStations(data)");
  return box;
}

test("C: el aviso de estaciones sin dato lleva solo las que importan en la página", () => {
  // Sin dato: Tambogrande (aguas arriba) y Simón Rodríguez (Chira).
  const { d, ahora } = datos(["47E0522C", "47E0B1DE"]);
  // Portada y Avisos: las principales.
  const portada = aviso(ahora, d, null);
  assert.match(portada.innerHTML, /Tambogrande.*Simón Rodríguez/);
  // Bajo Piura: Ñácara, Tambogrande y la ciudad; el Chira no.
  const bajo = aviso(ahora, d, "47E0415A 47E0522C 210503");
  assert.match(bajo.innerHTML, /Sin dato reciente de Tambogrande \(último dato hace 8 h\)\./);
  assert.doesNotMatch(bajo.innerHTML, /Simón Rodríguez/);
  // Un lugar sin estación («-»): nada.
  assert.equal(aviso(ahora, d, "-").hidden, true);
  // Sin estaciones viejas, no sale.
  const { d: bien } = datos();
  assert.equal(aviso(ahora, bien, "47E0415A 47E0522C 210503").hidden, true);
});

test("C: Mi zona: la estación del lugar y las de aguas arriba; en el tablero, las principales", () => {
  const c = cargar();
  Object.assign(c.global, navegador());
  c.run(leer("js/mi-zona.js"));
  const box = { dataset: {} };
  c.global.document = { getElementById: (id) => (id === "stale-st" ? box : null) };
  const catacaos = PLACES.find((p) => p.id === "catacaos");
  c.with({ P: catacaos }, "mzStaleScope(P)");
  assert.equal(box.dataset.stations, [catacaos.river_station, ...catacaos.upstream].join(" "));
  c.run("mzStaleScope(null)");
  assert.equal(box.dataset.stations, undefined);
});

test("C: el aviso de estaciones va debajo del veredicto en la portada, Bajo Piura, Mi zona y Avisos", () => {
  const debajo = { "index.html": 'id="contenido"', "bajo-piura.html": 'id="bajo-sum"', "mi-zona.html": 'id="mz-verdict"', "avisos.html": 'id="warn-sum"' };
  for (const [page, verdict] of Object.entries(debajo)) {
    const html = leer(page);
    assert.ok(html.includes('id="stale-st"'), page);
    assert.ok(html.indexOf(verdict) < html.indexOf('id="stale-st"'), `${page}: debajo del veredicto`);
  }
  assert.match(leer("bajo-piura.html"), /id="stale-st" role="status" data-stations="47E0415A 47E0522C 210503"/);
});

test("C: arriba queda solo «Datos desactualizados»; las estaciones van en el aviso de abajo", () => {
  const { d, ahora } = datos(["47E0415A"]);
  const c = cargar({ ahora });
  const top = { hidden: true, innerHTML: "", dataset: {} };
  const below = { hidden: true, innerHTML: "", dataset: {} };
  c.global.document = { getElementById: (id) => ({ stale: top, "stale-st": below })[id] || null, querySelectorAll: () => [] };
  c.with({ data: d }, "renderHeader(data, false)");
  assert.equal(top.hidden, true);
  assert.match(below.innerHTML, /Sin dato reciente de Puente Ñácara/);
  // Con la actualización vieja, arriba «Datos desactualizados» y abajo nada.
  c.global.__ahora = ahora + 5 * 3600e3;
  c.with({ data: d }, "renderHeader(data, false)");
  assert.match(top.innerHTML, /Datos desactualizados/);
  assert.equal(below.hidden, true);
});

test("C: un solo criterio para contar estaciones sin dato: el resumen de la portada cuenta las de staleStations", () => {
  // Sin dato: Tambogrande (Piura), Hacienda Barrios o cualquier afluente sin umbral, y El Tigre (Tumbes, de referencia).
  const base = fixture();
  const afluente = base.stations.find((s) => s.river_id === "piura" && !s.key);
  const tumbes = base.stations.find((s) => s.river_id === "tumbes");
  const { d, ahora } = datos(["47E0522C", afluente.code, tumbes.code]);
  const p = cargarPortada({ ahora });
  const n = p.with({ data: d }, "staleStations(data).length");
  assert.ok(n >= 2);
  assert.match(p.with({ data: d }, "stationsText(data)"), new RegExp(`^12 estaciones de los ríos Piura y Chira; .*; ${n} sin dato reciente\\.$`));
  // El Tumbes no cuenta: con él al día, el mismo número.
  const { d: sinTumbes } = datos(["47E0522C", afluente.code]);
  assert.equal(p.with({ data: sinTumbes }, "staleStations(data).length"), n);
  // El aviso de estaciones usa el mismo criterio (isLive): un dato reciente pero dudoso cuenta como sin dato.
  const dudosa = structuredClone(datos().d);
  dudosa.stations.find((x) => x.code === "47E0415A").quality = "suspect";
  assert.match(aviso(ahora, dudosa, "47E0415A").innerHTML, /Puente Ñácara/);
});
