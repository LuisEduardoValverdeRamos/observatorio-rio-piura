// Carga los scripts del sitio (scripts clásicos, sin módulos) en un contexto aislado para probar sus
// reglas con node:test. Las funciones y constantes de nivel superior quedan en el ámbito global del
// contexto: se leen con ctx.run("toneOf(s, data)") o como propiedades (las funciones) en ctx.global.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SITE = new URL("../../site/", import.meta.url);
const FIXTURES = new URL("../fixtures/", import.meta.url);

// ahora: hora fija del reloj (texto ISO o milisegundos) para Date.now() y new Date() sin argumentos.
export function cargar({ archivos = ["js/comun.js"], ahora = Date.now() } = {}) {
  const global = {
    console, Intl, URL, AbortController, setTimeout, clearTimeout,
    __ahora: typeof ahora === "number" ? ahora : Date.parse(ahora),
  };
  global.window = global;
  global.globalThis = global;
  const ctx = vm.createContext(global);
  // Reloj fijo: las reglas de dato vigente dependen de Date.now().
  vm.runInContext(`(() => {
    const Real = Date;
    class Fijo extends Real {
      constructor(...a) { if (a.length) super(...a); else super(__ahora); }
      static now() { return __ahora; }
    }
    globalThis.Date = Fijo;
  })();`, ctx);
  for (const f of archivos) vm.runInContext(readFileSync(new URL(f, SITE), "utf8"), ctx, { filename: f });
  return {
    global,
    run: (code) => vm.runInContext(code, ctx),
    // Pasa un valor al contexto con un nombre y evalúa la expresión.
    with: (vars, code) => { Object.assign(global, vars); return vm.runInContext(code, ctx); },
  };
}

// Copia de tests/fixtures/latest.json (datos reales del 28-nov-2026, 21:36 UTC).
export function fixture() {
  return JSON.parse(readFileSync(new URL("latest.json", FIXTURES), "utf8"));
}
