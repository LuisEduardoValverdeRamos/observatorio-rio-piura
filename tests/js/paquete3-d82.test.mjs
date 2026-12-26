// D82 (paquete 3 del diagnóstico de usabilidad del 22-dic): las etiquetas en tres familias, un tono por nivel de aviso en
// los mapas, el vocabulario («el amarillo de SENAMHI», «nivel 3 (fuerte)», «reporte», «altura del agua»), la hora de
// llegada solo desde la mitad del amarillo, las quebradas que se activaron antes, la imagen del boletín como botón
// principal, el glosario y los botones «i» fuera de la portada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const SITE = new URL("../../site/", import.meta.url);
const leer = (f) => readFileSync(new URL(f, SITE), "utf8");
const BASE = fixture();
const AHORA = Date.parse(BASE.generated_at_utc) + 10 * 60e3;

test("etiquetas: con color el estado, gris liso lo conocido y tranquilo, borde punteado lo que no se sabe", () => {
  const c = cargar({ ahora: AHORA });
  const cls = (name) => c.run(`${name}.cls`);
  assert.deepEqual(["NO_DATA", "OLD_DATA", "NO_STATUS", "RAIN_UNKNOWN", "RAVINE_FAILED", "RAVINE_LAPSED"].map(cls), Array(6).fill("s-u"));
  assert.deepEqual(["RAIN_NONE", "RAVINE_NONE"].map(cls), ["s-x", "s-x"]);
  assert.equal(c.run("RAVINE_NONE.label"), "FUERA DEL AVISO");
  const css = leer("css/style.css");
  assert.match(css, /\.s-u \{ background: var\(--surface\); color: var\(--x-ink\); outline: 1\.5px dashed var\(--s-none-edge\);/);
  // Un tono por nivel en los mapas de Lluvia, Mi zona y Quebradas.
  for (const sel of [".lv-d.l2", ".mz-dd.l2"]) assert.ok(css.includes(`${sel} { fill: var(--lv2-fill); }`), sel);
  for (const sel of [".lv-d.l3", ".mz-dd.l3"]) assert.ok(css.includes(`${sel} { fill: var(--lv3-fill); }`), sel);
  // D90: en el mapa de quebradas, el distrito va en un tono suave de su nivel (las marcas de las zonas, encima).
  for (const l of [2, 3, 4]) assert.match(css, new RegExp(`\\.qc-r\\.q${l} \\{ fill: color-mix\\(in srgb, var\\(--s-\\w+\\) \\d+%, var\\(--map-land\\)\\); \\}`), `q${l}`);
  assert.doesNotMatch(css, /\.mz-dd\.l[23] \{[^}]*fill-opacity/);
});

test("vocabulario: el amarillo de SENAMHI en el titular, el nivel con su número, «reporte» y «altura del agua»", () => {
  const c = cargar({ ahora: AHORA });
  const d = structuredClone(BASE);
  for (const s of d.stations) if (s.status) s.status = "normal";
  const river = c.with({ data: d }, "headline(data).river");
  assert.match(river, /amarillo de SENAMHI\.$/);
  assert.doesNotMatch(river, /umbral/);
  // El nivel del país de un aviso sin mapa, con su número.
  const w = { ...BASE.weather_warnings.find((x) => x.number === 486) };
  assert.match(c.with({ data: { ...d, rain_warning_areas: [] }, w }, "warningPiuraText(w, data)"), /^de nivel \d \((moderado|fuerte|extremo)\) en el país \(aún sin mapa por distrito\)$/);
  const foot = readFileSync(new URL("_inc/footer.html", SITE), "utf8");
  assert.ok(foot.includes(">Reportar un error en los datos</a>") && !/Avis(e|ar) /.test(foot));
  assert.match(leer("js/principal.js"), /s\.variable === "level" \? "Altura del agua" : "Caudal"/);
  assert.match(leer("que-hacer.html"), /en la radio se oye «alerta naranja» por lluvias, suele tratarse del nivel de un aviso de SENAMHI/);
  // «Corrida» queda en los comentarios del código, no en lo que se lee.
  // (ni en el patrón que reconoce el mensaje del pipeline, «no responde en esta corrida»).
  assert.doesNotMatch(leer("js/estado.js").replace(/^\s*\/\/.*$/gm, "").replace("/no responde en esta corrida/", ""), /corrida/);
  assert.doesNotMatch(leer("estado.html"), /corridas/);
});

test("llegada: con la estación en normal, solo desde la mitad del umbral amarillo", () => {
  const c = cargar({ ahora: AHORA });
  const nacara = structuredClone(BASE.stations.find((s) => s.code === "47E0415A"));
  const data = structuredClone(BASE);
  nacara.status = "normal";
  nacara.trend = { ...nacara.trend, label: "subiendo" };
  nacara.downstream = [{ to_code: "210503", to_name: "Puente Eguiguren (ciudad de Piura)", hours_min: 10, hours_max: 36 }];
  const moving = (value) => c.with({ s: { ...nacara, value }, data }, "arrival(s, data).moving");
  const y = nacara.thresholds.yellow;
  assert.equal(moving(Math.floor(y * 0.5) - 1), false);
  assert.equal(moving(Math.ceil(y * 0.5)), true);
  // En color, siempre.
  assert.equal(c.with({ s: { ...nacara, value: y + 10, status: "amarillo", trend: { ...nacara.trend, label: "estable" } }, data }, "arrival(s, data).moving"), true);
});

test("quebradas: donde se activaron antes, la nota no las descarta; Bajo Piura dice 2017 a la vista", () => {
  const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, navegador());
  c.run(leer("js/mi-zona.js"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" };
  c.run("MZ = CFG");
  const flat = (id) => c.with({ p: PLACES.find((x) => x.id === id) }, "ravineFlatText(p)");
  assert.match(flat("catacaos"), /Aun así, en el distrito hay quebradas registradas en lluvias anteriores: están en «Qué pasó aquí»\./);
  // Un centro poblado, las de su distrito (revisión).
  assert.match(flat("pedregal-grande"), /Aun así/);
  assert.match(flat("catacaos"), /cuencas ciegas \(zonas bajas donde se empoza el agua\)/);
  const sinRegistro = PLACES.find((p) => p.rain_zone === "ciudad-bajo-piura" && !(p.ravines || []).length);
  if (sinRegistro) assert.doesNotMatch(flat(sinRegistro.id), /Aun así/);
  assert.doesNotMatch(leer("js/quebradas.js"), /Ahí inundan la lluvia, las cuencas ciegas y los drenes/);
  // D94: lo que Bajo Piura decía a la vista va en la ficha de Mi zona de sus lugares: la frase a la vista y 2017, plegado.
  const mz = leer("mi-zona.html");
  assert.match(mz, /id="mz-timing" hidden>.*<p><strong>El río en la ciudad no adelanta al Bajo Piura\.<\/strong><\/p>\s*<details class="fold">/s);
  assert.match(mz, /se desbordó a la misma hora, hacia las 06:00 del 27 de marzo, en la ciudad, en Catacaos y en Cucungará/);
});

test("compartir: la imagen del boletín como botón principal, si el teléfono puede compartir un archivo", () => {
  const index = leer("index.html");
  assert.match(index, /<button class="btn wa" data-share="img" type="button" hidden>.*Enviar la imagen por WhatsApp<\/button>/);
  assert.ok(index.indexOf('data-share="img"') < index.indexOf('data-share="wa"'));
  // D87: un solo desplegable con la imagen y, dentro, el mismo boletín en texto.
  assert.match(index, /<details class="fold share-img"[^>]*>\s*<summary><span>Ver el boletín que se envía<\/span><\/summary>\s*<img src="data\/boletin\.png" loading="lazy"/);
  assert.match(index, /<\/a>\.<\/pre>\s*<\/details>\s*<\/details>/);
  const js = leer("js/comun.js");
  assert.match(js, /navigator\.canShare\(\{ files: \[new File\(\[""\], "b\.png", \{ type: "image\/png" \}\)\] \}\)/);
  // Si no se puede compartir, el botón queda oculto y sigue «Descargar imagen».
  const c = cargar({ ahora: AHORA });
  Object.assign(c.global, { navigator: {} });
  assert.equal(c.run("canShareImage()"), false);
});

test("glosario: los términos nuevos con su ancla y los botones «i» en Mi zona", () => {
  const g = leer("glosario.html");
  for (const id of ["etiquetas", "nivel-de-aviso", "quebrada", "centro-poblado", "alerta-alarma", "cuenca-ciega"]) {
    assert.ok(g.includes(`<dt id="${id}">`) && g.includes(`href="#${id}"`), id);
  }
  assert.ok(g.includes('<dt id="nivel">Altura del agua (m)</dt>'));
  const c = cargar({ ahora: AHORA });
  assert.match(c.run('info("aviso")'), /href="glosario\.html#nivel-de-aviso"/);
  assert.match(c.run('info("quebrada")'), /huaico/);
  assert.match(leer("js/mi-zona.js"), /setupInfo\(\$\("contenido"\)\);/);
});
