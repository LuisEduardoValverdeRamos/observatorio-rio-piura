// D93: «Cómo funciona el río», una página por río, en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px de
// ancho: rio.html y rio-chira.html sin desborde horizontal; el selector con dos enlaces de 44 px o más, la página actual
// marcada (aria-current) y el otro llevando a la otra página; cada estación pintada con su estado de latest.json; en el
// Chira, las líneas de Poechos, San Lorenzo y la presa Sullana; con Tambogrande retirada por SENAMHI (D84), su nota con
// el texto de comun.js; los saltos #poechos, #capacidad y #tiempos llegan a su lugar; la escala del Chira sin filas
// cortadas. Con CAPTURAS=<carpeta>, guarda las dos páginas completas a los dos anchos. No corre con `node --test`
// (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8803 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/rio-93.mjs http://127.0.0.1:8803/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8803/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "rio93_"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });

async function json(path) {
  for (let i = 0; i < 50; i++) {
    try { return await (await fetch(`http://127.0.0.1:${port}${path}`, { method: path.startsWith("/json/new") ? "PUT" : "GET" })).json(); } catch (_) { await sleep(200); }
  }
  throw new Error("Chrome no responde");
}

// change: función que recibe el latest.json y lo cambia, o null.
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

// Abre la página y espera a que rio.js pinte las estaciones.
async function open(p, name, w, h, mobile) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  await p.send("Page.navigate", { url: `${BASE}${name}` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!!document.querySelector(".rio-now:not([hidden])")`)) break; } catch (_) { /* cargando */ }
  }
  await sleep(400);
}

const PAGES = {
  "rio.html": { title: "Cómo funciona el río Piura", stations: 3, current: "Río Piura", other: "rio-chira.html", anchors: ["capacidad", "tiempos", "poechos"] },
  "rio-chira.html": { title: "Cómo funciona el río Chira", stations: 6, current: "Río Chira", other: "rio.html", anchors: ["poechos", "capacidad", "tiempos"] },
};

async function check(p, name, w, mobile) {
  const want = PAGES[name];
  const r = await p.run(`(() => {
    const links = [...document.querySelectorAll(".rio-pick a")];
    const rows = [...document.querySelectorAll(".rio-scale-row")];
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      h1: document.querySelector("h1").textContent,
      pick: links.map((a) => ({ text: a.textContent, href: a.getAttribute("href"), current: a.getAttribute("aria-current"), h: Math.round(a.getBoundingClientRect().height) })),
      painted: [...document.querySelectorAll(".rio-station")].filter((s) => s.querySelector(".rio-node").title && !s.querySelector(".rio-now").hidden).length,
      datos: [...document.querySelectorAll(".rio-dato")].map((d) => ({ dato: d.dataset.dato, hidden: d.hidden, text: d.textContent })),
      cut: rows.filter((x) => x.scrollWidth > x.clientWidth + 1).length,
      minFont: Math.min(...[...document.querySelectorAll(".rio-scale-row span, .rio-scale-row small")].map((e) => parseFloat(getComputedStyle(e).fontSize)), 99),
      outside: [...document.querySelectorAll(".rio p, .rio h2, .rio li")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length,
    };
  })()`);
  if (r.overflow > 0) fail(`${name} ${w} px: desborde horizontal de ${r.overflow} px`);
  if (r.outside) fail(`${name} ${w} px: ${r.outside} elementos se salen por la derecha`);
  if (r.h1 !== want.title) fail(`${name} ${w} px: título «${r.h1}»`);
  const cur = r.pick.filter((a) => a.current === "page");
  if (r.pick.length !== 2 || cur.length !== 1 || cur[0].text !== want.current) fail(`${name} ${w} px: selector ${JSON.stringify(r.pick)}`);
  if (r.pick.some((a) => a.h < 44)) fail(`${name} ${w} px: botón del selector de menos de 44 px`);
  if (r.painted !== want.stations) fail(`${name} ${w} px: ${r.painted} de ${want.stations} estaciones pintadas`);
  if (name === "rio-chira.html") {
    const poechos = r.datos.find((d) => d.dato === "poechos");
    if (!poechos || poechos.hidden || !/Llenado de Poechos/.test(poechos.text)) fail(`${name} ${w} px: sin el llenado de Poechos (${JSON.stringify(poechos)})`);
    if (r.cut) fail(`${name} ${w} px: ${r.cut} filas de la escala cortadas`);
    if (r.minFont < 12) fail(`${name} ${w} px: letra de ${r.minFont} px en la escala`);
    for (const d of r.datos) console.log(`  ${d.dato}: ${d.hidden ? "(oculta)" : d.text}`);
  }
  console.log(`  selector ${r.pick.map((a) => `${a.text}${a.current ? " (actual)" : ""} ${a.h} px`).join(" · ")}; ${r.painted} estaciones pintadas`);
  // Los saltos llegan a su lugar: el elemento queda arriba de la pantalla.
  for (const a of want.anchors) {
    await p.send("Page.navigate", { url: `${BASE}${name}#${a}` });
    await sleep(700);
    const top = await p.run(`(() => { const e = document.getElementById(${JSON.stringify(a)}); return e ? Math.round(e.getBoundingClientRect().top) : null; })()`);
    const max = await p.run(`document.documentElement.scrollHeight - innerHeight - scrollY`);
    // Al final de la página puede no subir del todo: basta que se vea.
    if (top === null || (top > 60 && max > 2) || top < -2) fail(`${name}#${a} ${w} px: queda a ${top} px del borde`);
  }
  // El otro botón del selector lleva a la otra página.
  await open(p, name, w, 844, mobile);
  await p.run(`document.querySelector('.rio-pick a[href="${want.other}"]').click()`);
  await sleep(1200);
  const href = await p.run("location.pathname");
  if (!href.endsWith(`/${want.other}`)) fail(`${name} ${w} px: el selector llevó a ${href}`);
}

async function fullShot(p, file, w, mobile) {
  const h = await p.run("Math.ceil(document.documentElement.scrollHeight)");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  await sleep(500);
  const s = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(file, Buffer.from(s.result.data, "base64"));
}

for (const name of Object.keys(PAGES)) {
  for (const [w, h, mobile] of WIDTHS) {
    console.log(`— ${name}, ${w} px`);
    const p = await page();
    await open(p, name, w, h, mobile);
    await check(p, name, w, mobile);
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await open(p, name, w, h, mobile);
      await fullShot(p, join(SHOTS, `${name.replace(".html", "")}-${w}.png`), w, mobile);
    }
    if (p.errors.length) fail(`${name} ${w} px: errores de JavaScript: ${p.errors.join(" | ")}`);
    await p.close();
  }
}

// Tambogrande retirada por SENAMHI (D84): la nota de la etapa, con el texto de comun.js.
function retired(data) {
  const s = data.stations.find((x) => x.code === "47E0522C");
  if (s) Object.assign(s, { value: null, time_local: null, gone_since: data.generated_at_utc, pechp_ref: null });
}
for (const [w, h, mobile] of WIDTHS) {
  console.log(`— rio.html con Tambogrande retirada, ${w} px`);
  const p = await page(retired);
  await open(p, "rio.html", w, h, mobile);
  const note = await p.run(`(() => { const n = document.querySelector("#tambogrande .rio-note"); return { hidden: n.hidden, text: n.textContent,
    others: [...document.querySelectorAll(".rio-note")].filter((x) => !x.hidden).length }; })()`);
  if (note.hidden || !/^SENAMHI la retiró de su monitoreo de caudal el \d+ \S+\./.test(note.text)) fail(`Tambogrande ${w} px: nota ${JSON.stringify(note)}`);
  if (note.others !== 1) fail(`Tambogrande ${w} px: ${note.others} notas a la vista`);
  console.log(`  ${note.text}`);
  if (p.errors.length) fail(`Tambogrande ${w} px: errores de JavaScript: ${p.errors.join(" | ")}`);
  await p.close();
}

chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
