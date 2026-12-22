// D82 (punto 19 del diagnóstico de usabilidad): el gráfico «El río · últimas 72 horas» de Mi zona se lee como los de
// Gráficos por río. El eje termina en «ahora»; con el dato viejo (la regla de 3 horas de isLive), del último dato hasta
// ahora va la franja rayada «sin dato desde …»; los umbrales se rotulan dentro, en el borde del gráfico, junto a su línea,
// sin pisarse ni pisar la curva. Con el latest.json de prueba (28-nov-2026; Puente Ñácara, último dato a las 15:00) y
// relojes fijos. Lo que necesita un navegador (la letra en px de la pantalla, textos que se pisan con la letra real) se
// mira en tests/navegador/mi-zona-38.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cargar, fixture } from "./cargar.mjs";
import { navegador } from "./dom-juguete.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const PLACES = JSON.parse(read("../../pipeline/config/places.json")).places;
const CSS = read("../../site/css/style.css");
const place = (id) => PLACES.find((p) => p.id === id);
const HOUR = 3600e3;
// El último dato de Puente Ñácara (Chulucanas) en el latest.json de prueba: 28 nov, 15:00 en Lima.
const NACARA = "47E0415A";
const ULTIMO = Date.parse("2026-11-28T15:00:00-05:00");
// 16:40 en Lima: el dato tiene 1 h 40 min (al día).
const AHORA = "2026-11-28T21:40:00Z";
const sin = (t) => t.replace(/[  ]/g, " ");

function pagina(ahora = AHORA) {
  const c = cargar({ ahora });
  Object.assign(c.global, navegador());
  c.run(read("../../site/js/mi-zona.js"));
  c.global.CFG = { frame: null, places: PLACES, zones: {}, facts: {}, write: "", ravines_doc: "" };
  c.run("MZ = CFG");
  return c;
}

// El gráfico de un lugar, con el reloj dado (ISO o milisegundos), el ancho y, si hace falta, los datos cambiados.
function grafico(id, { ahora = AHORA, ancho = 640, cambiar } = {}) {
  const c = pagina(ahora);
  const data = fixture();
  if (cambiar) cambiar(data);
  return { c, html: sin(c.with({ P: place(id), DATA: data, W: ancho }, "riverChartHtml(P, DATA, byCode(DATA), W)")) };
}

// Lo que se lee del SVG: el borde izquierdo y derecho del gráfico (las líneas de los umbrales y «ahora» van de borde a
// borde), la curva, el último punto, los rótulos, las líneas de los umbrales y la franja sin dato.
function leer(html) {
  const num = (m) => (m ? Number(m) : null);
  const now = html.match(/<g class="now"><line x1="([\d.]+)" x2="[\d.]+" y1="[\d.]+" y2="[\d.]+"\/><text x="([\d.]+)" y="([\d.]+)" text-anchor="end">ahora<\/text><\/g>/);
  const last = html.match(/<circle class="mz-last" cx="([\d.]+)" cy="([\d.]+)"/);
  const curve = [...(html.match(/<path class="mz-line" d="([^"]+)"/) || ["", ""])[1].matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const texts = [...html.matchAll(/<text class="([^"]+)" x="([-\d.]+)" y="([-\d.]+)"(?: text-anchor="(\w+)")?>([^<]*)<\/text>/g)]
    .map((m) => ({ cls: m[1], x: Number(m[2]), y: Number(m[3]), anchor: m[4] || "start", text: m[5] }));
  const thLines = [...html.matchAll(/<line class="mz-th (th-\w)" x1="([\d.]+)" x2="([\d.]+)" y1="([\d.]+)"/g)]
    .map((m) => ({ cls: m[1], x0: Number(m[2]), x1: Number(m[3]), y: Number(m[4]) }));
  const bgs = [...html.matchAll(/<rect class="th-bg" x="([\d.]+)" y="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const band = html.match(/<rect class="nodata" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"\/>/);
  return {
    nowX: num(now && now[1]), nowText: now && { x: Number(now[2]), y: Number(now[3]) },
    last: last && { x: Number(last[1]), y: Number(last[2]) }, curve, texts, thLines, bgs,
    band: band && { x: Number(band[1]), y: Number(band[2]), w: Number(band[3]), h: Number(band[4]) },
    hatch: html.includes('fill="url(#mz-nodata)"'),
  };
}

// x de un instante con el eje de 72 horas que termina en tMax, entre los bordes l y r del gráfico.
const xDe = (t, tMax, l, r) => l + (t - (tMax - 72 * HOUR)) / (72 * HOUR) * (r - l);

test("el eje termina en «ahora», no en el último dato", () => {
  const ahora = Date.parse(AHORA);
  const { html } = grafico("chulucanas");
  const g = leer(html);
  // Bordes: la línea del amarillo va de borde a borde y «ahora» está en el derecho, con su rótulo arriba.
  const [{ x0: l, x1: r }] = g.thLines;
  assert.equal(g.nowX, r);
  assert.ok(g.nowText.y < 24 && g.nowText.x < r, JSON.stringify(g.nowText));
  // El último dato (15:00) queda 1 h 40 min antes del borde: el eje llega a las 16:40, no a las 15:00.
  assert.ok(Math.abs(g.last.x - xDe(ULTIMO, ahora, l, r)) < 0.11, `${g.last.x} ≠ ${xDe(ULTIMO, ahora, l, r)}`);
  assert.ok(r - g.last.x > 13, "el último dato no está en el borde");
  // Las medianoches del eje, en su lugar: el 26 nov a las 00:00, con su nombre.
  const dia = g.texts.find((t) => t.text === "26 nov");
  assert.ok(dia && Math.abs(dia.x - 4 - xDe(Date.parse("2026-11-26T00:00:00-05:00"), ahora, l, r)) < 0.11, JSON.stringify(dia));
  // Once horas después: las primeras horas de la serie quedan fuera de las 72 horas; la curva empieza en el borde.
  const tarde = Date.parse("2026-11-29T07:40:00Z");
  const g2 = leer(grafico("chulucanas", { ahora: tarde }).html);
  assert.ok(Math.abs(g2.last.x - xDe(ULTIMO, tarde, l, r)) < 0.11);
  assert.ok(g2.curve[0][0] >= l && g2.curve[0][0] < l + 4, `la curva empieza en ${g2.curve[0][0]}`);
  // Con el reloj del teléfono atrasado respecto del dato (14:30), el eje llega hasta el último dato y no lo deja fuera.
  const g3 = leer(grafico("chulucanas", { ahora: "2026-11-28T19:30:00Z" }).html);
  assert.ok(Math.abs(g3.last.x - r) < 0.11 && g3.nowX === r);
});

test("tramo sin dato: con el dato viejo, la franja rayada hasta ahora; con el dato al día, no", () => {
  const al = (min) => ULTIMO + min * 60e3;
  // Al día (1 h 40 min y 2 h 59 min después del dato): sin franja, y el último dato con su hora.
  for (const ahora of [Date.parse(AHORA), al(179)]) {
    const { html } = grafico("chulucanas", { ahora });
    const g = leer(html);
    assert.ok(!g.band && !g.hatch && !html.includes("sin dato desde"), html.slice(0, 120));
    assert.ok(html.startsWith('<svg class="mz-chart" '));
    assert.ok(g.texts.some((t) => t.cls === "mz-lastl" && t.text === "200 m³/s · 15:00"));
  }
  // Pasada la regla de 3 horas (stale_after_minutes del latest.json): la franja va del último dato hasta «ahora».
  for (const [ahora, desde] of [[al(181), "sin dato desde 28 nov, 15:00"], [al(11 * 60), "sin dato desde 28 nov, 15:00"]]) {
    const { html } = grafico("chulucanas", { ahora });
    const g = leer(html);
    assert.ok(html.startsWith('<svg class="mz-chart old" '));
    assert.ok(g.band && g.hatch, "sin franja");
    assert.ok(Math.abs(g.band.x - g.last.x) < 0.11 && Math.abs(g.band.x + g.band.w - g.nowX) < 0.11, JSON.stringify(g.band));
    // De arriba abajo del gráfico, como las líneas de los días.
    assert.equal(g.band.y + g.band.h, Number(html.match(/<line class="mz-gl" x1="[\d.]+" x2="[\d.]+" y1="[\d.]+" y2="([\d.]+)"/)[1]));
    // El rótulo, arriba y a la izquierda de «ahora», en la misma línea; el último dato, sin la hora, que ya está ahí.
    const label = g.texts.find((t) => t.cls === "nodata-label");
    assert.ok(label && label.text === desde, JSON.stringify(label));
    assert.ok(label.y === g.nowText.y && label.anchor === "end" && label.x < g.nowText.x - 30, JSON.stringify(label));
    assert.ok(g.texts.some((t) => t.cls === "mz-lastl" && t.text === "200 m³/s"));
    assert.ok(html.includes("Sin dato reciente: la línea va en gris."));
  }
  // Un dato que el pipeline marcó viejo, aunque su hora sea reciente, también lleva la franja (isLive, como Gráficos por río).
  const { html } = grafico("chulucanas", { cambiar: (d) => { d.stations.find((s) => s.code === NACARA).quality = "stale"; } });
  assert.ok(leer(html).band && html.includes(">sin dato desde 28 nov, 15:00</text>"));
});

test("umbrales: rotulados en el borde del gráfico, junto a su línea, sin pisarse ni pisar la curva", () => {
  const casos = [];
  // Amotape: 1 770 m³/s, sobre el rojo (los tres umbrales); Chulucanas: solo el amarillo; Morropón: nivel, en metros.
  for (const id of ["amotape", "chulucanas", "morropon"]) {
    for (const ancho of [324, 526, 640]) {
      for (const ahora of [AHORA, "2026-11-29T07:40:00Z"]) casos.push({ id, ancho, ahora });
    }
  }
  const esperados = { amotape: ["Rojo · 1 300", "Naranja · 1 000", "Amarillo · 600"], chulucanas: ["Amarillo · 647"], morropon: ["Amarillo · 3,50"] };
  for (const { id, ancho, ahora } of casos) {
    const { c, html } = grafico(id, { ancho, ahora });
    const g = leer(html);
    const where = `${id}, ${ancho} px, ${ahora}`;
    const w = (text, size) => c.with({ T: text, S: size }, "chartTextW(T, S)");
    const l = g.thLines[0].x0, r = g.thLines[0].x1;
    const labels = g.texts.filter((t) => t.cls.startsWith("mz-thl "));
    assert.deepEqual(labels.map((t) => t.text), esperados[id], where);
    const boxes = [];
    for (const t of labels) {
      const own = g.thLines.find((ln) => t.cls.endsWith(ln.cls));
      // Al margen: contra el borde izquierdo o el derecho (o al centro), nunca a la derecha del gráfico como antes.
      const x0 = { start: t.x, end: t.x - w(t.text), middle: t.x - w(t.text) / 2 }[t.anchor];
      assert.ok((t.anchor === "start" && t.x === l + 5) || (t.anchor === "end" && t.x === r - 5) || (t.anchor === "middle" && t.x === (l + r) / 2), `${where}: ${JSON.stringify(t)}`);
      // Junto a su línea: 5 px arriba o 14 px abajo (la línea, entre el rótulo y la curva).
      assert.ok([-5, 14].some((dy) => Math.abs(t.y - (own.y + dy)) < 0.11), `${where}: ${t.text} a ${t.y}, su línea a ${own.y}`);
      const box = [x0 - 2, t.y - 11, x0 + w(t.text) + 2, t.y + 3];
      // Sin fondo, la curva pasa a 4 px o más del rótulo.
      if (!g.bgs.some(([bx, by]) => Math.abs(bx - box[0]) < 0.11 && Math.abs(by - box[1]) < 0.11)) {
        const near = g.curve.filter(([cx]) => cx >= box[0] - 4 && cx <= box[2] + 4).map(([, cy]) => Math.max(0, box[1] - cy, cy - box[3]));
        assert.ok(!near.length || Math.min(...near) >= 4, `${where}: «${t.text}» sobre la curva`);
      }
      boxes.push([t.text, box]);
    }
    // Ningún rótulo pisa a otro: los de los umbrales, el último dato y «ahora».
    const lastT = g.texts.find((t) => t.cls === "mz-lastl");
    const lw = w(lastT.text, 13);
    const lx0 = lastT.anchor === "end" ? lastT.x - lw : lastT.x;
    boxes.push([lastT.text, [lx0, lastT.y - 12, lx0 + lw, lastT.y + 3]]);
    boxes.push(["ahora", [g.nowText.x - w("ahora"), 0, g.nowText.x, 18]]);
    for (const [i, [a, ba]] of boxes.entries()) {
      for (const [b, bb] of boxes.slice(i + 1)) {
        assert.ok(!(ba[0] < bb[2] && ba[2] > bb[0] && ba[1] < bb[3] && ba[3] > bb[1]), `${where}: «${a}» pisa «${b}»`);
      }
    }
    // Nada a la derecha del borde salvo el margen de 14 px; nada fuera del dibujo.
    for (const t of g.texts) assert.ok(t.x <= ancho, `${where}: ${t.text} fuera del dibujo`);
  }
});

test("el último dato no queda sobre la línea de un umbral si tiene otro lugar", () => {
  // Como Amotape el 22-dic en el celular: 430 m³/s y estable, debajo del amarillo (600), con una crecida de 1 088 dos días
  // antes. Antes, «430 m³/s · 16:00» iba encima del punto, sobre la línea del amarillo; ahora va debajo.
  const fin = Date.parse("2026-11-28T16:00:00-05:00");
  const serie = Array.from({ length: 72 }, (_, i) => {
    const t = new Date(fin - (71 - i) * HOUR - 5 * HOUR).toISOString().slice(0, 16);
    return [t, i >= 20 && i <= 30 ? 430 + (1088 - 430) * (1 - Math.abs(i - 25) / 5) : 430];
  });
  const { c, html } = grafico("amotape", {
    ancho: 324,
    cambiar: (d) => Object.assign(d.stations.find((x) => x.code === "47E0B1DE"), { series_72h: serie, value: 430, status: "normal" }),
  });
  const g = leer(html);
  const t = g.texts.find((x) => x.cls === "mz-lastl");
  assert.equal(t.text, "430 m³/s · 16:00");
  const lw = c.with({ T: t.text }, "chartTextW(T, 13)");
  const box = [t.anchor === "end" ? t.x - lw : t.x, t.y - 12, t.anchor === "end" ? t.x : t.x + lw, t.y + 3];
  assert.ok(g.thLines.length === 2);
  for (const ln of g.thLines) assert.ok(ln.y < box[1] || ln.y > box[3], `«${t.text}» sobre la línea ${ln.cls} (${ln.y}): ${box}`);
  assert.ok(t.y > g.last.y, "debajo del punto");
});

test("la letra del gráfico, de 12 px o más", () => {
  // La clase de cada texto del gráfico y su tamaño en style.css (el SVG se dibuja al ancho del recuadro: 1 unidad = 1 px).
  const size = (selector) => {
    const rule = CSS.match(new RegExp(`(?:^|\\n)[^{}\\n]*${selector.replace(/[.]/g, "\\.")}[^{}\\n]*\\{([^}]*)\\}`));
    assert.ok(rule, `sin regla para ${selector}`);
    const m = rule[1].match(/font-size:\s*([\d.]+)px/) || rule[1].match(/font:\s*(?:\d{3}\s+)?([\d.]+)px/);
    assert.ok(m, `${selector}: sin tamaño de letra`);
    return Number(m[1]);
  };
  const viejo = grafico("amotape", { ahora: "2026-11-29T07:40:00Z" }).html;
  const clases = new Set([...viejo.matchAll(/<text class="([\w-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...clases].sort(), ["mz-ax", "mz-lastl", "mz-thl", "nodata-label"]);
  for (const cls of clases) assert.ok(size(`.${cls}`) >= 12, `.${cls}`);
  // «ahora» va en <g class="now">, con la regla de Gráficos por río.
  assert.ok(viejo.includes('<g class="now">') && size(".now text") >= 12);
});

test("sin umbrales, sin serie o con la serie fuera de las 72 horas: como antes", () => {
  // Sin umbrales: sin líneas ni rótulos de umbral, con la nota de siempre; el eje igual llega a «ahora».
  const sinUmbral = grafico("chulucanas", { cambiar: (d) => { d.stations.find((s) => s.code === NACARA).thresholds = { yellow: null, orange: null, red: null }; } }).html;
  assert.ok(!sinUmbral.includes("mz-th") && sinUmbral.includes("La estación no tiene umbrales de SENAMHI.") && sinUmbral.includes('<g class="now">'));
  // Sin serie: el mensaje de antes.
  const vacia = grafico("chulucanas", { cambiar: (d) => { d.stations.find((s) => s.code === NACARA).series_72h = []; } }).html;
  assert.equal(vacia, '<p class="muted">Sin datos de las últimas 72 horas en Puente Ñácara.</p>');
  // Con el último dato de hace más de 72 horas, no queda nada en el eje: el mismo mensaje (Gráficos por río dice que no hay
  // datos suficientes).
  assert.equal(grafico("chulucanas", { ahora: ULTIMO + 73 * HOUR }).html, '<p class="muted">Sin datos de las últimas 72 horas en Puente Ñácara.</p>');
  // Sin estación de referencia o sin su dato en esta actualización: los mensajes de antes.
  assert.equal(grafico("paita").html, '<p class="muted">Este lugar no tiene una estación de río de referencia.</p>');
  assert.equal(grafico("chulucanas", { cambiar: (d) => { d.stations = d.stations.filter((s) => s.code !== NACARA); } }).html,
    '<p class="muted">Esta actualización no trae el dato de su estación.</p>');
});
