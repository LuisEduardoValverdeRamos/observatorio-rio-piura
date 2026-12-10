// DOM de juguete para cargar la portada (site/js/principal.js) en node:vm sin navegador. Cada elemento, consulta
// o llamada devuelve otro objeto de juguete que acepta cualquier propiedad y cualquier llamada, así que el código
// del mapa, la hoja y los gráficos corre sin hacer nada. Sirve para probar lo que no depende del DOM: el
// titular (headline) y que render() no se caiga con un latest.json viejo. No sirve para mirar el HTML que sale.
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const SITE = new URL("../../site/", import.meta.url);
// La proyección del mapa base y la lista de estaciones van en un JSON dentro del HTML (site/_inc/mapa-base.html).
const MAPA_DATOS = readFileSync(new URL("_inc/mapa-base.html", SITE), "utf8").match(/id="mapa-datos">([^<]*)</)[1];

function juguete(nombre = "") {
  const fn = function () {};
  return new Proxy(fn, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return (hint) => (hint === "number" ? 0 : "");
      if (k === Symbol.iterator) return function* () {};
      if (k === "then") return undefined; // no es una promesa
      if (k === "matches" || k === "hidden" || k === "open") return false;
      if (k === "textContent" && nombre === "mapa-datos") return MAPA_DATOS;
      if (k === "dataset") return { lon0: "-80.6", lat0: "-5.1", kx: "100", ky: "100" };
      return juguete(`${nombre}.${String(k)}`);
    },
    apply(_, __, args) { return juguete(typeof args[0] === "string" ? args[0].replace(/^#/, "") : ""); },
    construct() { return juguete(); },
    set() { return true; },
  });
}

// Almacenamiento del teléfono en memoria (localStorage).
export function almacen(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _m: m,
  };
}

// Globales del navegador que usan comun.js y principal.js. fetch no responde nunca (las pruebas que lo necesitan
// lo cambian) y los temporizadores no corren: así el proceso de node no queda esperando.
export function navegador(extra = {}) {
  const document = juguete("document");
  return {
    document, matchMedia: () => juguete("media"), innerWidth: 360, innerHeight: 740,
    localStorage: almacen(), sessionStorage: almacen(), navigator: {}, history: juguete("history"),
    location: { hash: "", href: "http://127.0.0.1/", pathname: "/" }, getComputedStyle: () => juguete("estilo"),
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {},
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    fetch: () => new Promise(() => {}),
    ...extra,
  };
}

// comun.js y principal.js en el mismo contexto, con el reloj fijo de cargar.mjs.
export function cargarPortada({ ahora, extra = {} } = {}) {
  const c = cargar({ ahora });
  Object.assign(c.global, navegador(extra));
  c.run(readFileSync(new URL("js/principal.js", SITE), "utf8"));
  return c;
}
