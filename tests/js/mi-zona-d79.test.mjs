// D79: Mi zona, el mapa chico y el mensaje de WhatsApp. El mapa: en un centro poblado, solo su punto (sin distrito
// resaltado) y un encuadre de unos 20 km alrededor; en un distrito, el distrito resaltado encima de los demás. El mensaje:
// cada dato una vez; «Ver el mensaje», «Copiar texto» y WhatsApp dan el mismo texto, también con el dato viejo. Lo que
// necesita un navegador (la letra en px, los nombres que se pisan, errores de JavaScript en los 38 lugares) está en
// tests/navegador/mi-zona-38.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const PLACES = JSON.parse(read("../../pipeline/config/places.json")).places;
const GEO = JSON.parse(read("../../pipeline/config/distritos_piura.geojson"));
const CAPS = JSON.parse(read("../../pipeline/config/capitales_piura.json")).capitals;
const BASE_HTML = read("../../site/_inc/mapa-base.html");
const place = (id) => PLACES.find((p) => p.id === id);
const CPS = PLACES.filter((p) => p.kind !== "distrito");
const AHORA = "2026-11-28T21:40:00Z";

// Lo que build_site.py pone en mz-cfg (map_frame, base_shapes, place_capitals; bajo_towns, comprobado en pytest).
const [, lon0, lat0, kx, ky] = BASE_HTML.match(/data-lon0="([-\d.]+)" data-lat0="([-\d.]+)" data-kx="([-\d.]+)" data-ky="([-\d.]+)"/).map(Number);
const group = (cls) => [...BASE_HTML.match(new RegExp(`<g class="${cls}">(.*?)</g>`, "s"))[1].matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
const CFG = {
  frame: { lon0, lat0, kx, ky }, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "",
  base: { land: BASE_HTML.match(/<path class="mb-land" d="([^"]+)"/)[1], rivers: [...group("mb-river"), BASE_HTML.match(/<path class="mb-band" d="([^"]+)"/)[1]], tribs: group("mb-trib") },
  capitals: Object.fromEntries(Object.entries(CAPS).filter(([u]) => CPS.some((p) => p.ubigeo === u)).map(([u, c]) => [u, [c.name, c.lat, c.lon]])),
  bajo_towns: { "pedregal-grande": "Pedregal Grande", "pedregal-chico": "Pedregal Chico", narihuala: "Narihualá", simbila: "Simbilá", "la-legua": "La Legua", cucungara: "Cura Mori" },
};

// Elementos de la página: objetos simples que guardan lo que se les escribe.
function elementos() {
  const els = {};
  const el = (id) => (els[id] ||= { id, hidden: false, innerHTML: "", textContent: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, querySelector() { return (els[`${id} a`] ||= { href: "" }); } });
  return { els, document: { getElementById: el, querySelectorAll: () => [] } };
}

function pagina(ahora = AHORA) {
  const c = cargar({ ahora });
  Object.assign(c.global, navegador());
  c.run(read("../../site/js/mi-zona.js"));
  c.global.CFG = CFG;
  c.global.GEO = GEO;
  c.run("MZ = CFG; mz.geo = GEO;");
  return c;
}

// El mapa de un lugar: el SVG y el encuadre.
function mapa(c, id, data = fixture()) {
  const { els, document } = elementos();
  c.global.document = document;
  c.with({ P: place(id), DATA: data }, "mzMap(P, DATA, byCode(DATA))");
  const svg = els["mz-map"].innerHTML;
  const [x, y, w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
  return { svg, box: [x, y, x + w, y + h], els };
}

test("centros poblados: ningún distrito resaltado y un encuadre que no abarca el distrito entero", () => {
  const c = pagina();
  for (const p of CPS) {
    const { svg, box } = mapa(c, p.id);
    assert.ok(!svg.includes('class="mz-d on"'), p.id);
    const own = GEO.features.find((f) => f.properties.ubigeo === p.ubigeo);
    const pts = c.with({ G: own.geometry }, "mzPoints(G)");
    assert.ok(pts.some(([x, y]) => x < box[0] || x > box[2] || y < box[1] || y > box[3]), `${p.id}: el encuadre abarca todo ${p.district}`);
    // Al menos 8 km de margen alrededor del lugar y unos 20 km de ancho y de alto.
    const km = CFG.frame.ky / 110.6;
    const [px, py] = c.with({ P: p }, "mzXY(P.lon, P.lat)");
    assert.ok(px - box[0] >= 8 * km && box[2] - px >= 8 * km && py - box[1] >= 8 * km && box[3] - py >= 8 * km, p.id);
    assert.ok(box[2] - box[0] >= 20 * km && box[3] - box[1] >= 20 * km, p.id);
    // El anillo del lugar y el pie con su distrito.
    assert.match(svg, /<circle class="mz-ring"/);
  }
});

test("distritos: el resaltado es el último de los distritos, para que su borde sea parejo", () => {
  const c = pagina();
  for (const p of PLACES.filter((x) => x.kind === "distrito")) {
    const paths = [...mapa(c, p.id).svg.matchAll(/<path class="(mz-d(?: on)?)"/g)].map((m) => m[1]);
    assert.equal(paths.filter((k) => k === "mz-d on").length, 1, p.id);
    assert.equal(paths.at(-1), "mz-d on", p.id);
  }
});

test("orden del dibujo: mar, tierra, distritos, afluentes, río, estaciones, capital, anillo, lugar y nombres", () => {
  const c = pagina();
  const { svg } = mapa(c, "pedregal-grande");
  const order = ['class="mz-sea"', 'class="mz-land"', 'class="mz-d"', 'class="mz-trib"', 'class="mz-river"', 'class="mz-st ', 'class="mz-cap"', 'class="mz-ring"', 'class="mz-me"', 'class="mz-lbl'];
  const at = order.map((k) => svg.indexOf(k));
  assert.ok(at.every((i) => i >= 0), JSON.stringify(at));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  // El río principal (con el tramo del Bajo Piura) y los afluentes de la portada.
  assert.equal((svg.match(/class="mz-river"/g) || []).length, CFG.base.rivers.length);
  assert.equal((svg.match(/class="mz-trib"/g) || []).length, CFG.base.tribs.length);
});

test("la capital del distrito, en gris, salvo a menos de 1 km del lugar: en Cucungará no va «Cura Mori»", () => {
  const c = pagina();
  assert.match(mapa(c, "pedregal-grande").svg, /<text class="mz-lbl g"[^>]*>Catacaos<\/text>/);
  const cuc = mapa(c, "cucungara").svg;
  assert.ok(!cuc.includes("Cura Mori") && !cuc.includes('class="mz-cap"'), cuc.slice(-400));
  // En un distrito no hay capital aparte: el lugar es el distrito.
  assert.ok(!mapa(c, "catacaos").svg.includes('class="mz-cap"'));
});

test("nombres: ninguno se pisa con otro ni sale del dibujo (con el ancho estimado de cada letra)", () => {
  const c = pagina();
  for (const p of PLACES) {
    const { svg, box } = mapa(c, p.id);
    const labels = [...svg.matchAll(/<text class="mz-lbl( b)?[^"]*" x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)">([^<]+)<\/text>/g)]
      .map(([, b, x, y, fs, text]) => { const f = Number(fs); const w = text.length * f * (b ? 0.62 / 1.08 : 0.58); return [Number(x), Number(y) - f * 0.8, Number(x) + w, Number(y) + f * 0.25, text]; });
    for (const [i, a] of labels.entries()) {
      assert.ok(a[0] >= box[0] && a[2] <= box[2] && a[1] >= box[1] && a[3] <= box[3], `${p.id}: «${a[4]}» sale del dibujo`);
      for (const b of labels.slice(i + 1)) {
        const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        assert.ok(!(ox > 0 && oy > 0), `${p.id}: «${a[4]}» pisa a «${b[4]}»`);
      }
    }
  }
});

test("pie del mapa y enlace al mapa del Bajo Piura", () => {
  const c = pagina();
  const pg = mapa(c, "pedregal-grande").els;
  assert.equal(pg["mz-credit"].textContent, "Queda en el distrito de Catacaos. Línea azul: río Piura y afluentes. Puntos de color: estaciones de río de SENAMHI, con su estado. El nombre en negrita es el lugar. Límites distritales referenciales de INEI (2023).");
  assert.equal(pg["mz-bajo"].hidden, false);
  assert.equal(pg["mz-bajo a"].href, "bajo-piura.html#pueblo=Pedregal%20Grande");
  assert.equal(mapa(c, "cucungara").els["mz-bajo a"].href, "bajo-piura.html#pueblo=Cura%20Mori");
  const cat = mapa(c, "catacaos").els;
  assert.ok(cat["mz-credit"].textContent.startsWith("Línea azul: río Piura y afluentes."));
  assert.equal(cat["mz-bajo"].hidden, true);
  // En el Chira, su río.
  assert.ok(mapa(c, "sullana").els["mz-credit"].textContent.startsWith("Línea azul: río Chira y afluentes."));
});

// Un día de rain_warning_areas con el aviso 486 del latest.json de prueba.
const dia = (date, districts = {}, places = {}) => ({ date, warnings: [{ number: 486, title: "PRECIPITACIONES EN LA COSTA NORTE Y SIERRA", level: 4 }], districts, places, pending: [] });
const nivel = (id, level, share = 1) => ({ [place(id).ubigeo]: { level, share } });
function conAviso() {
  const data = fixture();
  data.weather_warnings.find((w) => w.number === 486).points = ["Bajo Piura (Catacaos)", "Cuenca media y alta del Piura (Chulucanas)", "Bajo Chira (Sullana)"];
  data.rain_warning_areas = [
    dia("2026-11-28", { ...nivel("chulucanas", 4, 0.79), ...nivel("catacaos", 2, 0.06), ...nivel("sullana", 3) }, { narihuala: 3 }),
    dia("2026-11-29", { ...nivel("chulucanas", 4, 0.79), ...nivel("catacaos", 3, 0.5), ...nivel("sullana", 3) }, { narihuala: 2 }),
  ];
  return data;
}
const DATOS = [["latest.json de prueba", fixture], ["con aviso de lluvias por distrito", conAviso]];

test("el mensaje: ninguna oración ni cifra se repite, y el veredicto de la página no se copia (38 lugares)", () => {
  const c = pagina();
  for (const [name, make] of DATOS) {
    for (const p of PLACES) {
      const data = make();
      const t = c.with({ P: p, DATA: data }, "placeShareText(P, DATA)");
      const body = t.split("\n").slice(1, -4).join("\n");
      const sentences = body.replace(/\*/g, "").split(/\n|(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ•])/).map((x) => x.replace(/^• /, "").trim()).filter(Boolean);
      assert.equal(new Set(sentences).size, sentences.length, `${p.id} (${name}): oración repetida\n${t}`);
      const figures = [...body.matchAll(/\d[\d ,.]*\s?(?:m³\/s|mm|m\b|%|h\b|km)/g)].map((m) => m[0]);
      assert.equal(new Set(figures).size, figures.length, `${p.id} (${name}): cifra repetida ${figures}\n${t}`);
      // El veredicto ya no va como segunda línea (en Paita es una sola oración, la misma de la línea del río: sin estación).
      const verdict = c.with({ P: p, DATA: data }, "plainText(placeVerdict(P, DATA))").replace(/[  ]/g, " ");
      const river = c.with({ P: p, DATA: data }, "riverShareLine(P, DATA)").replace(/[  ]/g, " ");
      if (verdict !== river) assert.ok(!t.includes(verdict), `${p.id} (${name}): copia el veredicto`);
      assert.equal(t.split("\n")[1].replace(/[  ]/g, " "), `*${river}*`, p.id);
      assert.ok(t.startsWith(`*🌊 ${p.name}* · 28 nov, 16:36\n*`), p.id);
    }
  }
});

test("el mensaje de Pedregal Grande, con la forma pedida", () => {
  const c = pagina();
  const t = c.with({ P: place("pedregal-grande"), DATA: conAviso() }, "placeShareText(P, DATA)").split("\n");
  assert.equal(t[0], "*🌊 Pedregal Grande* · 28 nov, 16:36");
  assert.match(t[1], /^\*Río Piura en la ciudad \(Puente Eguiguren, la última estación antes del Bajo Piura\): normal, 523 m³\/s, estable, al 58 % del umbral amarillo \(900 m³\/s\)\.\*$/);
  assert.match(t[2], /^• Aguas arriba: Tambogrande 351 m³\/s \(normal\); Puente Ñácara 200 m³\/s \(normal\)\. Por Puente Ñácara pasó una crecida hace 36 h/);
  assert.equal(t[3], "• Aviso de lluvias de SENAMHI. Hoy: no incluye Pedregal Grande; sí una parte pequeña del distrito de Catacaos, de nivel 2 (moderado). 29 nov: la mitad del distrito, de nivel 3 (fuerte).");
  assert.deepEqual(t.slice(-3), ["☎️ 115 Defensa Civil · 116 Bomberos · 105 Policía · 106 SAMU", "Datos de SENAMHI, provisionales. No es una fuente de alerta oficial.", "http://127.0.0.1/mi-zona.html#lugar=pedregal-grande"]);
  // Un solo día: «, hoy:».
  const one = conAviso();
  one.rain_warning_areas = one.rain_warning_areas.slice(0, 1);
  assert.ok(c.with({ P: place("pedregal-grande"), DATA: one }, "placeShareText(P, DATA)")
    .includes("\n• Aviso de lluvias de SENAMHI, hoy: no incluye Pedregal Grande; sí una parte pequeña del distrito de Catacaos, de nivel 2 (moderado).\n"));
});

test("la nota del umbral siguiente, solo desde el 50 %", () => {
  const c = pagina();
  const s = (pct) => ({ status: "normal", value: 300, unit: "m3/s", quality: "ok", time_local: "2026-11-28T16:00:00-05:00", thresholds: { yellow: 900, orange: 1300, red: 1900 }, next_threshold: "yellow", pct_next: pct });
  const data = fixture();
  assert.equal(c.with({ S: s(49.9), DATA: data }, "nextThresholdNote(S, DATA)"), "");
  assert.match(c.with({ S: s(50), DATA: data }, "nextThresholdNote(S, DATA)").replace(/[  ]/g, " "), /^, al 50 % del umbral amarillo \(900 m³\/s\)$/);
});

// Los tres caminos del mensaje: el enlace de WhatsApp, «Copiar texto» y «Ver el mensaje» (con negritas en lugar de *…*).
async function tresTextos(c, p, data) {
  c.global.STATE_DATA = data;
  c.run("state.data = STATE_DATA");
  const share = () => c.with({ P: p }, "placeShareNow(P, state.data)");
  let copied = "";
  c.global.navigator.clipboard = { writeText: async (t) => { copied = t; } };
  const wa = { href: "" }, btn = { parentElement: { parentElement: { querySelector: () => null } } };
  c.with({ ROOT: { querySelectorAll: (q) => (q.includes('"wa"') ? [wa] : [btn]) }, SHARE: share }, "bindShare(ROOT, SHARE)");
  wa.onclick();
  await btn.onclick();
  const shown = c.with({ T: share() }, "shareHtml(T)").replace(/<\/?strong>/g, "*").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return { wa: decodeURIComponent(wa.href.replace("https://wa.me/?text=", "")), copied, shown };
}

test("«Ver el mensaje», «Copiar texto» y WhatsApp dan el mismo texto; «Ver el mensaje» con negritas", async () => {
  const c = pagina();
  for (const id of ["pedregal-grande", "chulucanas", "paita"]) {
    const { wa, copied, shown } = await tresTextos(c, place(id), conAviso());
    assert.equal(copied, wa, id);
    assert.equal(shown, wa, id);
    assert.ok(!wa.startsWith("Dato de hace"), id);
  }
  assert.match(c.with({ T: "*🌊 Simbilá* · 21 dic\n• a < b" }, "shareHtml(T)"), /^<strong>🌊 Simbilá<\/strong> · 21 dic\n• a &lt; b$/);
});

test("con el dato viejo, el mensaje empieza con «Dato de hace X horas»; los tres textos, iguales", async () => {
  const c = pagina("2026-11-30T03:40:00Z"); // 31 horas después del latest.json de prueba (21:36 UTC del 28-nov)
  const { wa, copied, shown } = await tresTextos(c, place("pedregal-grande"), conAviso());
  assert.ok(wa.startsWith("Dato de hace 30 horas.\n\n*🌊 Pedregal Grande* · 28 nov, 16:36\n"), wa.slice(0, 80));
  assert.equal(copied, wa);
  assert.equal(shown, wa);
});
