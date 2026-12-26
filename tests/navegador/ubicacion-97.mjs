// D97: «Usar mi ubicación» de Mi zona en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px, con la ubicación
// simulada por Chrome: dentro de un distrito (se abre con «Ubicación aproximada: Catacaos. Cambiar»), en un lugar con
// centros poblados del aviso de quebradas cerca («Cerca de usted», como mucho tres), en el borde entre Piura y Castilla
// con un margen que toca los dos (se muestran para elegir, no se elige solo), fuera de Piura y con el permiso negado (un
// mensaje de una línea). Comprueba que la página no pida la ubicación al cargar, que las coordenadas no queden en la
// dirección ni en el almacenamiento y que no haya errores de JavaScript. Con CAPTURAS=<carpeta>, guarda la ficha con la
// ubicación y la lista para elegir. No corre con `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/ubicacion-97.mjs http://127.0.0.1:8791/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8791/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "ub97_"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });

async function json(path) {
  for (let i = 0; i < 50; i++) {
    try { return await (await fetch(`http://127.0.0.1:${port}${path}`, { method: path.startsWith("/json/new") ? "PUT" : "GET" })).json(); } catch (_) { await sleep(200); }
  }
  throw new Error("Chrome no responde");
}

// change: función que recibe el latest.json y lo cambia (agua en camino), o null.
async function page(change = null) {
  const target = await json("/json/new?about:blank");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const pending = new Map(), errors = [];
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    if (m.method === "Fetch.requestPaused") {
      const { requestId } = m.params;
      const r = await send("Fetch.getResponseBody", { requestId });
      const text = r.result.base64Encoded ? Buffer.from(r.result.body, "base64").toString("utf8") : r.result.body;
      const data = JSON.parse(text);
      change(data);
      await send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json; charset=utf-8" }],
        body: Buffer.from(JSON.stringify(data), "utf8").toString("base64") });
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  // Sin sw.js: si no, la descarga la hace el service worker y no pasa por Fetch.
  await send("Network.setBypassServiceWorker", { bypass: true });
  if (change) await send("Fetch.enable", { patterns: [{ urlPattern: "*latest.json*", requestStage: "Response" }] });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "error en la página");
    return r.result.result.value;
  };
  return { send, run, errors, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); } };
}

const fails = [];
const fail = (msg) => { fails.push(msg); console.log(`  FALLA: ${msg}`); };
const ORIGIN = new URL(BASE).origin;
const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const at = (id) => { const p = PLACES.find((x) => x.id === id); return { latitude: p.lat, longitude: p.lon }; };
const mid = (a, b) => ({ latitude: (a.latitude + b.latitude) / 2, longitude: (a.longitude + b.longitude) / 2 });

// Abre el tablero con la ubicación simulada (o el permiso negado) y cuenta los pedidos de ubicación desde el inicio.
async function open(p, w, mobile, geo) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__asked = 0; if (navigator.geolocation) { const g = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation); navigator.geolocation.getCurrentPosition = (...a) => { window.__asked++; return g(...a); }; }` });
  if (geo === "never") {
    // Un navegador que nunca llama de vuelta (algunas apps con su propio navegador).
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (navigator.geolocation) navigator.geolocation.getCurrentPosition = () => { window.__asked++; };` });
  } else if (geo === "denied") {
    await p.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin: ORIGIN });
  } else {
    await p.send("Browser.grantPermissions", { permissions: ["geolocation"], origin: ORIGIN });
    await p.send("Emulation.setGeolocationOverride", { ...geo });
  }
  await p.send("Page.navigate", { url: `${BASE}mi-zona.html` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("mz-find").hidden && document.querySelectorAll("#mz-provs button").length > 0`)) break; } catch (_) { /* cargando */ }
  }
  await sleep(800);
}

async function tap(p) {
  if (await p.run("window.__asked") !== 0) fail("pide la ubicación al cargar la página");
  await p.run(`document.getElementById("mz-locate").click()`);
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if (await p.run(`!!document.getElementById("mz-locate-msg").textContent && !/Buscando/.test(document.getElementById("mz-locate-msg").textContent) || location.hash.startsWith("#lugar=")`)) break;
  }
  await sleep(1200);
  return p.run(`({ disabled: document.getElementById("mz-locate").getAttribute("aria-disabled") === "true", focus: document.activeElement && document.activeElement.id, hash: location.hash, msg: document.getElementById("mz-locate-msg").textContent, picks: [...document.querySelectorAll("#mz-locate-pick button, #mz-locate-pick a")].map((b) => b.textContent),
    pickShown: !document.getElementById("mz-locate-pick").hidden, located: document.getElementById("mz-located").hidden ? "" : document.getElementById("mz-located").textContent,
    near: document.getElementById("mz-near").hidden ? [] : [...document.querySelectorAll("#mz-near li")].map((li) => li.textContent.replace(/\\s+/g, " ")),
    stored: (() => { try { return JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => k !== "observatorio-piura:latest").map((k) => [k, localStorage.getItem(k)]))); } catch (_) { return ""; } })() })`);
}

const CASES = [
  ["dentro de un distrito (Catacaos)", { ...at("catacaos"), accuracy: 100 }, (r, geo) => {
    if (r.hash !== "#lugar=catacaos" || !/^Ubicación aproximada: Catacaos\. Cambiar/.test(r.located)) return `ficha ${JSON.stringify(r)}`;
  }],
  ["con un centro poblado cerca (Huarmaca, en el aviso de quebradas)", { ...at("huarmaca"), accuracy: 150 }, (r) => {
    if (r.hash !== "#lugar=huarmaca" || !r.located) return `ficha ${JSON.stringify(r)}`;
    if (!r.near.length || r.near.length > 3) return `«Cerca de usted» con ${r.near.length}`;
  }],
  ["en el borde entre Piura y Castilla", { ...mid(at("piura"), at("castilla")), accuracy: 1500 }, (r) => {
    if (r.hash.startsWith("#lugar=") || !r.pickShown || r.picks.length < 2) return `debió preguntar: ${JSON.stringify(r)}`;
  }],
  ["fuera de Piura (Lima)", { latitude: -12.0464, longitude: -77.0428, accuracy: 50 }, (r) => {
    if (r.hash.startsWith("#lugar=") || !/fuera de Piura/.test(r.msg)) return `mensaje ${JSON.stringify(r)}`;
  }],
  ["el navegador no responde (sin respuesta de la ubicación)", "never", (r) => {
    if (r.hash.startsWith("#lugar=") || !/no llegó/.test(r.msg) || r.disabled) return `debió dejar de esperar: ${JSON.stringify(r)}`;
  }],
  ["permiso negado", "denied", (r) => {
    if (r.hash.startsWith("#lugar=") || !/permiso|bloqueado/.test(r.msg)) return `mensaje ${JSON.stringify(r)}`;
  }],
];

for (const [w, mobile] of [[390, true], [1366, false]]) {
  for (const [label, geo, check] of CASES) {
    console.log(`— ${label}, ${w} px`);
    const p = await page();
    await open(p, w, mobile, geo);
    const r = await tap(p);
    console.log(`  ${r.located || r.msg}${r.picks.length ? ` [${r.picks.join(", ")}]` : ""}${r.near.length ? ` · cerca: ${r.near.join(" | ")}` : ""}`);
    const bad = check(r, geo);
    if (bad) fail(`${label} ${w} px: ${bad}`);
    // Las coordenadas no van en la dirección ni en el almacenamiento (salvo la copia de latest.json, que trae las de las
    // estaciones, no las de la persona).
    const coords = typeof geo === "object" ? [geo.latitude, geo.longitude].map((v) => String(Math.abs(v)).slice(0, 5)) : [];
    if (coords.some((c) => r.hash.includes(c) || r.stored.includes(c))) fail(`${label} ${w} px: las coordenadas quedaron en la dirección o el almacenamiento`);
    if (SHOTS && (label.startsWith("con un centro") || label.startsWith("en el borde"))) {
      mkdirSync(SHOTS, { recursive: true });
      await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: mobile ? 1400 : 1000, deviceScaleFactor: 1, mobile });
      await sleep(600);
      const s = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: mobile ? 1400 : 1000, scale: 1 } });
      writeFileSync(join(SHOTS, `${w}-${label.startsWith("con") ? "ficha-con-ubicacion" : "elegir-distrito"}.png`), Buffer.from(s.result.data, "base64"));
    }
    if (label.startsWith("dentro de un distrito")) {
      // «Cambiar» vuelve al buscador; abrir Catacaos desde la lista ya no lleva la línea de la ubicación.
      await p.run(`document.querySelector("[data-mz-relocate]").click()`);
      await sleep(900);
      const back = await p.run(`({ board: !document.getElementById("mz-find").hidden, focus: document.activeElement && document.activeElement.id })`);
      if (!back.board || back.focus !== "mz-q") fail(`${w} px: «Cambiar» ${JSON.stringify(back)}`);
      await p.run(`location.hash = "lugar=catacaos"`);
      await sleep(1200);
      if (await p.run(`!document.getElementById("mz-located").hidden`)) fail(`${w} px: la línea de la ubicación volvió al abrir el lugar desde la lista`);
    }
    if (p.errors.length) fail(`${label} ${w} px: errores de JavaScript: ${p.errors.join(" | ")}`);
    await p.close();
  }
}

chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
