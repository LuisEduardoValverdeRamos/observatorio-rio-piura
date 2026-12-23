// D76 (auditoría A5): el boletín de la portada por WhatsApp y con «Copiar texto». Pasados 180 minutos del dato, el texto
// compartido empieza con «Dato de hace X horas»; las horas se cuentan al tocar el botón. Con los relojes simulados de
// relojes.mjs: el latest.json y el boletín son de las 12:20 del 20 dic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cargar.mjs";
import { DATO, RELOJES } from "./relojes.mjs";

const BOLETIN = "*🌊 Observatorio Río Piura* · dom 20 dic · dato de las 12:00\n*Los ríos Piura y Chira están normales, por debajo del amarillo de SENAMHI.*\n";
const DATA = { generated_at_utc: DATO, stale_after_minutes: 180, stations: [] };
const ESPERADO = {
  "13:10 del mismo día": BOLETIN,
  "00:30 del día siguiente": `Dato de hace 12 horas (boletín del 20 dic, 12:20, hora de Perú).\n\n${BOLETIN}`,
  "30 horas después": `Dato de hace 30 horas (boletín del 20 dic, 12:20, hora de Perú).\n\n${BOLETIN}`,
};

// La portada con sus dos botones (index.html) y el portapapeles, de juguete.
function portada(ahora) {
  const c = cargar({ ahora });
  const copiado = [];
  const wa = { href: "data/boletin.txt", onclick: null };
  const msg = { textContent: "" };
  const copy = { onclick: null, parentElement: { parentElement: { querySelector: () => msg } } };
  const root = { querySelectorAll: (sel) => (sel.includes('"wa"') ? [wa] : sel.includes('"copy"') ? [copy] : []) };
  c.global.navigator = { clipboard: { writeText: async (t) => { copiado.push(t); } } };
  c.with({ BOLETIN, DATA, root }, "state.bulletin = BOLETIN; state.data = DATA; bindShare(root);");
  return { c, wa, copy, msg, copiado };
}

for (const [reloj, ahora] of Object.entries(RELOJES)) {
  test(`A5, reloj ${reloj}: WhatsApp y «Copiar texto» comparten el mismo texto, con la edad del dato si pasó de 180 minutos`, async () => {
    const { c, wa, copy, msg, copiado } = portada(ahora);
    assert.equal(c.with({ BOLETIN, DATA }, "bulletinShareText(BOLETIN, DATA)"), ESPERADO[reloj]);
    assert.equal(decodeURIComponent(wa.href.replace("https://wa.me/?text=", "")), ESPERADO[reloj]);
    await copy.onclick();
    assert.deepEqual(copiado, [ESPERADO[reloj]]);
    assert.equal(msg.textContent, "Boletín copiado. Péguelo en WhatsApp.");
  });
}

test("A5: con la página abierta, la edad se cuenta al tocar el botón, no al cargarla", async () => {
  // Se carga a las 13:10 (dato al día) y se toca a las 00:30 del día siguiente.
  const { c, wa, copy, copiado } = portada(RELOJES["13:10 del mismo día"]);
  assert.equal(decodeURIComponent(wa.href.replace("https://wa.me/?text=", "")), BOLETIN);
  c.global.__ahora = Date.parse(RELOJES["00:30 del día siguiente"]);
  wa.onclick();
  assert.ok(decodeURIComponent(wa.href).includes("Dato de hace 12 horas"));
  await copy.onclick();
  assert.ok(copiado[0].startsWith("Dato de hace 12 horas (boletín del 20 dic, 12:20, hora de Perú)."));
});

test("A5: Mi zona comparte su propio texto, sin el aviso del boletín", async () => {
  const c = cargar({ ahora: RELOJES["30 horas después"] });
  const wa = { href: "#" };
  const root = { querySelectorAll: (sel) => (sel.includes('"wa"') ? [wa] : []) };
  c.with({ root }, "state.data = { generated_at_utc: '2026-12-20T17:20:00Z', stale_after_minutes: 180 }; bindShare(root, 'Texto del lugar');");
  assert.equal(decodeURIComponent(wa.href.replace("https://wa.me/?text=", "")), "Texto del lugar");
});
