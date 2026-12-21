"use strict";

// Copia del sitio para abrirlo sin conexión. Red primero, siempre: cada pedido va a la red y, si responde bien, se
// guarda una copia; la copia solo se usa si la red falla. Nunca se sirve una copia teniendo red: en una emergencia
// no debe quedar en pantalla una versión vieja del código ni de los datos. Si no hay copia, queda el error normal
// del navegador. latest.json servido desde la copia va marcado (COPY_HEADER) y la página lo trata como dato guardado
// («DATO GUARDADO», startData en comun.js). No se guardan el mapa interactivo (MapLibre y su geometría, cuencas.json), las teselas
// de OpenStreetMap (otro servidor) ni los CSV del archivo histórico. Lo registra site/js/ui.js.
//
// Para desactivarlo: reemplazar este archivo por uno que borre sus copias y se desregistre, y quitar el registro de
// ui.js. Borrar sw.js no basta: el navegador sigue usando el que ya tiene. Por ejemplo:
//   self.addEventListener("install", () => self.skipWaiting());
//   self.addEventListener("activate", (ev) => ev.waitUntil((async () => {
//     for (const name of await caches.keys()) if (name.startsWith("observatorio-piura-")) await caches.delete(name);
//     await self.registration.unregister();
//   })()));

// build_site.py pone aquí un resumen del contenido de site/: cambia cuando cambia el sitio, no con cada dato.
const VERSION = "__VERSION__";
const PREFIX = "observatorio-piura-";
const CACHE = PREFIX + VERSION;
const COPY_HEADER = "X-Observatorio-Copia";
// Los distritos de INEI (geo/distritos.json, D62) sí se guardan: los mapas de «Mi zona» funcionan sin conexión si se
// abrieron antes. La lluvia de los últimos días (data/rain_days.json, D64) también, como todo lo de data/.
const SKIP = /\/(vendor\/maplibre-[^/]+\/|geo\/cuencas\.json$|js\/mapa-interactivo\.js$|data\/history\/)/;
// Carpeta del sitio: «/observatorio-rio-piura/» en GitHub Pages, «/» en un servidor local.
const SCOPE = new URL(self.registration.scope).pathname;

// Llave de la copia, o null si el pedido no se guarda: solo GET del mismo sitio y dentro de su carpeta. La carpeta
// y su index.html son la misma página.
function keyOf(request) {
  if (request.method !== "GET" || request.headers.has("range")) return null;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE) || SKIP.test(url.pathname)) return null;
  return url.origin + url.pathname.replace(/\/$/, "/index.html") + url.search;
}

// Solo respuestas completas del propio sitio: ni errores, ni redirecciones (un portal de wifi), ni otro servidor.
function storable(response) {
  return response.status === 200 && response.type === "basic" && !response.redirected;
}

async function store(key, response) {
  try {
    await (await caches.open(CACHE)).put(key, response);
  } catch (_) { /* sin espacio o almacenamiento bloqueado: la página sigue igual, sin copia */ }
}

async function networkFirst(ev, key) {
  try {
    const response = await fetch(ev.request);
    if (storable(response)) ev.waitUntil(store(key, response.clone()));
    return response;
  } catch (err) {
    let copy = null;
    try { copy = await (await caches.open(CACHE)).match(key, { ignoreVary: true }); } catch (_) { /* almacenamiento bloqueado */ }
    if (!copy) throw err;
    const headers = new Headers(copy.headers);
    headers.set(COPY_HEADER, "1");
    return new Response(copy.body, { status: copy.status, statusText: copy.statusText, headers });
  }
}

self.addEventListener("fetch", (ev) => {
  const key = keyOf(ev.request);
  if (key) ev.respondWith(networkFirst(ev, key));
});

// La página avisa qué bajó antes de que este service worker la controlara (la primera visita, o la visita en que
// llega una versión nueva): se guarda una copia de lo que falte, pidiéndolo otra vez (casi siempre sale de la
// caché HTTP del navegador, sin volver a bajarlo).
self.addEventListener("message", (ev) => {
  if (!ev.data || ev.data.type !== "guardar" || !Array.isArray(ev.data.urls)) return;
  ev.waitUntil((async () => {
    let cache;
    try { cache = await caches.open(CACHE); } catch (_) { return; /* almacenamiento bloqueado: sin copia */ }
    for (const url of ev.data.urls.slice(0, 100)) {
      let request;
      try { request = new Request(url); } catch (_) { continue; }
      const key = keyOf(request);
      try {
        if (!key || await cache.match(key, { ignoreVary: true })) continue;
        const response = await fetch(request);
        if (storable(response)) await cache.put(key, response);
      } catch (_) { /* sin red o sin espacio: queda para la próxima visita */ }
    }
  })());
});

// D76 (auditoría D2): al instalarse guarda «Qué hacer y teléfonos», aunque no se haya abierto: es la página que hace
// falta sin conexión. Sin red, se instala igual y la guarda cuando se abra.
const ON_INSTALL = ["que-hacer.html"];

self.addEventListener("install", (ev) => {
  self.skipWaiting();
  ev.waitUntil((async () => {
    let cache;
    try { cache = await caches.open(CACHE); } catch (_) { return; /* almacenamiento bloqueado: sin copia */ }
    for (const path of ON_INSTALL) {
      try {
        const request = new Request(new URL(path, self.registration.scope));
        const response = await fetch(request);
        if (storable(response)) await cache.put(keyOf(request), response);
      } catch (_) { /* sin red o sin espacio: se guarda al abrirla */ }
    }
  })());
});

// Al activarse una versión nueva se borran las copias de las anteriores; las páginas abiertas pasan a esta.
self.addEventListener("activate", (ev) => {
  ev.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
