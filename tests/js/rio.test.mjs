// Nodos vivos de «Cómo funciona el río» (site/js/rio.js, D69): cada estación de la espina con su estado de latest.json,
// escrito y en el borde del nodo; sin dato, el nodo queda neutro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar, fixture } from "./cargar.mjs";

const ARCHIVOS = ["js/comun.js", "js/rio.js"];
const plano = (t) => String(t).replace(/\s/g, " ");

// Una página mínima: las tres etapas con estación, con su nodo y su línea de estado.
function pagina(codes) {
  const stages = codes.map((code) => {
    const node = { dataset: {}, attrs: {}, title: "", toggleAttribute(n, on) { if (on) this.attrs[n] = ""; else delete this.attrs[n]; }, setAttribute(n, v) { this.attrs[n] = v; } };
    const now = { innerHTML: "", hidden: true };
    return { dataset: { station: code }, node, now, querySelector: (sel) => (sel === ".rio-node" ? node : now) };
  });
  return { stages, document: { querySelectorAll: (sel) => (sel === ".rio-station[data-station]" ? stages : []) } };
}

test("con dato al día: el estado escrito, el caudal y la hora, en el nodo y en la línea bajo el nombre", () => {
  const data = fixture();
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-28T21:40:00Z" });
  const { stages, document } = pagina(["47E0415A", "47E0522C", "210503"]);
  c.with({ document, D: data }, "paintRiver(D)");
  assert.deepEqual(stages.map((s) => plano(s.node.attrs["aria-label"])), [
    "Puente Ñácara: normal · 200 m³/s · dato de las 15:00",
    "Tambogrande: normal · 351 m³/s · dato de las 15:00",
    "Puente Eguiguren: normal · 523 m³/s · dato de las 16:00",
  ]);
  assert.ok(stages.every((s) => s.node.title === s.node.attrs["aria-label"] && s.node.dataset.tone === "normal" && !("data-old" in s.node.attrs)));
  // Nunca solo el color (D51): la etiqueta con ícono y palabra.
  assert.equal(plano(stages[0].now.innerHTML), '<span class="chip s-n"><svg class="i" aria-hidden="true" focusable="false"><use href="#i-circle-check"/></svg>NORMAL</span> 200 m³/s · dato de las 15:00');
  assert.ok(stages.every((s) => s.now.hidden === false));
});

test("sin dato al día: neutro, salvo un último dato en color, que lo conserva con borde punteado (D49)", () => {
  const data = fixture();
  // Ocho horas después del último dato.
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-29T05:40:00Z" });
  const nacara = data.stations.find((s) => s.code === "47E0415A");
  const { stages, document } = pagina(["47E0415A"]);
  c.with({ document, D: data }, "paintRiver(D)");
  assert.equal(stages[0].node.dataset.tone, "none");
  // D80: si estaba normal, se dice, en pasado.
  assert.equal(plano(stages[0].node.title), "Puente Ñácara: estaba normal, sin dato reciente · último dato 200 m³/s el 28 nov a las 15:00");
  assert.match(stages[0].now.innerHTML, /ESTABA NORMAL · 28 NOV, 15:00<\/span> último/);

  const rojo = { ...nacara, status: "rojo", value: 1200 };
  const otra = pagina(["47E0415A"]);
  c.with({ document: otra.document, D: { ...data, stations: [rojo] } }, "paintRiver(D)");
  assert.equal(otra.stages[0].node.dataset.tone, "rojo");
  assert.ok("data-old" in otra.stages[0].node.attrs);
  assert.equal(plano(otra.stages[0].node.title), "Puente Ñácara: rojo, sin dato reciente · último dato 1 200 m³/s el 28 nov a las 15:00");

  assert.equal(plano(c.with({ S: { ...nacara, value: null, time_local: null }, D: data }, "riverNodeLabel(S, D)")), "Puente Ñácara: sin dato en 72 horas");
});

test("una estación que no viene en latest.json deja su nodo como estaba, neutro y sin línea de estado", () => {
  const data = fixture();
  const c = cargar({ archivos: ARCHIVOS, ahora: "2026-11-28T21:40:00Z" });
  const { stages, document } = pagina(["210503"]);
  c.with({ document, D: { ...data, stations: data.stations.filter((s) => s.code !== "210503") } }, "paintRiver(D)");
  assert.equal(stages[0].node.dataset.tone, undefined);
  assert.equal(stages[0].node.title, "");
  assert.equal(stages[0].now.hidden, true);
});
