// D88: las notas de las filas de la portada en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px de ancho:
// ninguna fila con más de cuatro líneas de datos; 14 px con 20 px de interlínea, 4 px entre líneas, sin viñetas y la
// etiqueta en peso 600 y del color del texto; para el lector de pantalla, la etiqueta y su dato en el mismo elemento de
// la lista (árbol de accesibilidad de Chrome); con agua en camino (Ñácara en amarillo y Tambogrande en naranja, subiendo),
// la nota del Piura en seis renglones o menos a 390 px (también con la ciudad en amarillo sin aviso) y la base de la llegada solo dentro de «Cómo se estima la llegada»,
// cerrado. Con CAPTURAS=<carpeta>, guarda capturas de las cuatro filas con los datos del sitio y con agua en camino. No
// corre con `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/notas-88.mjs http://127.0.0.1:8791/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8791/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "nt88_"));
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

async function open(p, w, h, mobile, tall = 0) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: tall || h, deviceScaleFactor: 1, mobile });
  await p.send("Page.navigate", { url: `${BASE}index.html` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!!state.data && !document.getElementById("hl-sema").hidden`)) break; } catch (_) { /* cargando */ }
  }
  await sleep(500);
  if (mobile) { await p.run(`document.getElementById("sheet-handle").click()`); await sleep(600); }
}

// Agua en camino, el caso más largo: Ñácara en amarillo y Tambogrande en naranja, subiendo y con dato al día, las dos con
// su ventana de llegada a la ciudad dentro de unas horas (entre dos días).
const ISO = (ms) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 16) + ":00-05:00";
function coming(data) {
  const now = Math.floor(Date.now() / 3600e3) * 3600e3;
  for (const [code, status, value] of [["47E0415A", "amarillo", 620], ["47E0522C", "naranja", 1250]]) {
    const s = data.stations.find((x) => x.code === code);
    if (!s) continue;
    Object.assign(s, { status, value, gone_since: null, quality: "ok", time_local: ISO(now - 20 * 60e3), trend: { ...(s.trend || {}), label: "subiendo" } });
    if (!s.thresholds || typeof s.thresholds.yellow !== "number") s.thresholds = code === "47E0415A" ? { yellow: 500, orange: 800, red: 1100 } : { yellow: 800, orange: 1100, red: 1500 };
    for (const l of s.downstream || []) if (l.to_code === "210503") Object.assign(l, { eta_from_local: ISO(now + 6 * 3600e3), eta_to_local: ISO(now + 30 * 3600e3) });
  }
  data.generated_at_utc = new Date(now - 10 * 60e3).toISOString();
}

// Revisión de D88: además, la ciudad en amarillo sin aviso de SENAMHI que lo confirme (la fila suma «Sin aviso:»).
function comingCity(data) {
  coming(data);
  const city = data.stations.find((x) => x.code === "210503");
  const t = data.stations.find((x) => x.code === "47E0415A").time_local;
  Object.assign(city, { status: "amarillo", value: 950, next_threshold: "orange", quality: "ok", time_local: t, flat_hours: 0 });
  data.hydro_warnings = (data.hydro_warnings || []).filter((w) => !/EGUIGUREN/i.test(w.station || ""));
}

async function check(p, w, mobile, label) {
  // Las notas: cuántas líneas por fila, el estilo y, para el Piura, los renglones.
  const notes = await p.run(`(() => [...document.querySelectorAll("#hl-sema .hl-srow")].map((r) => {
    const ul = r.querySelector(".hl-notes");
    const lis = ul ? [...ul.children] : [];
    const cs = ul ? getComputedStyle(ul) : null;
    const lab = ul ? ul.querySelector(".hl-lab") : null;
    return { title: r.querySelector(".hl-shead span").firstChild.textContent.trim(), n: lis.length,
      rows: lis.reduce((a, li) => a + Math.round(li.getBoundingClientRect().height / 20), 0),
      size: cs && cs.fontSize, lh: cs && cs.lineHeight, bullets: cs && cs.listStyleType, pad: cs && cs.paddingLeft,
      gaps: lis.slice(1).map((li, i) => Math.round(li.getBoundingClientRect().top - lis[i].getBoundingClientRect().bottom)),
      weight: lab && getComputedStyle(lab).fontWeight, color: lab && getComputedStyle(lab).color,
      ink: getComputedStyle(r.querySelector(".hl-shead")).color,
      lines: lis.map((li) => li.innerText.replace(/\\s+/g, " ").trim()),
      basis: r.querySelector("details.hl-basis") ? { open: r.querySelector("details.hl-basis").open, summary: r.querySelector("details.hl-basis summary").textContent } : null };
  }))()`);
  for (const r of notes) {
    if (r.title === "Quebradas") { if (r.n) fail(`${label} ${w} px: Quebradas cambió`); continue; }
    if (!r.n) { fail(`${label} ${w} px: ${r.title} sin notas`); continue; }
    if (r.n > 4) fail(`${label} ${w} px: ${r.title} tiene ${r.n} líneas`);
    if (r.size !== "14px" || r.lh !== "20px" || r.bullets !== "none" || r.pad !== "0px") fail(`${label} ${w} px: ${r.title}: estilo ${JSON.stringify(r)}`);
    if (r.gaps.some((g) => g !== 4)) fail(`${label} ${w} px: ${r.title}: separación ${r.gaps.join(", ")}`);
    if (r.weight !== "600" || r.color !== r.ink) fail(`${label} ${w} px: ${r.title}: etiqueta ${r.weight} ${r.color} (texto ${r.ink})`);
    console.log(`  ${r.title}: ${r.n} líneas, ${r.rows} renglones${r.basis ? `; «${r.basis.summary}» ${r.basis.open ? "abierto" : "cerrado"}` : ""}`);
    for (const l of r.lines) console.log(`    ${l}`);
  }
  const piura = notes.find((r) => r.title === "Río Piura");
  if (label.startsWith("agua en camino")) {
    if (!piura || !piura.basis || piura.basis.open) fail(`${label} ${w} px: sin «Cómo se estima la llegada» cerrado`);
    if (mobile && piura && piura.rows > 6) fail(`${label} ${w} px: la nota del Piura ocupa ${piura.rows} renglones`);
  }
  // La base de la llegada no está a la vista fuera del plegable.
  const leak = await p.run(`(() => {
    const bases = state.data.stations.flatMap((s) => (s.downstream || []).map((l) => l.basis).filter(Boolean));
    const view = document.getElementById("hl-sema").cloneNode(true);
    view.querySelectorAll("details.hl-basis").forEach((x) => x.remove());
    return bases.filter((b) => view.textContent.includes(b));
  })()`);
  if (leak.length) fail(`${label} ${w} px: la base de la llegada fuera del plegable`);
  // Lector de pantalla: en el árbol de accesibilidad de Chrome, cada elemento de la lista lleva la etiqueta y su dato.
  const ax = (await p.send("Accessibility.getFullAXTree")).result.nodes;
  const byId = new Map(ax.map((n) => [n.nodeId, n]));
  const textOf = (n) => (n.role && n.role.value === "StaticText" ? [n.name.value] : []).concat(...(n.childIds || []).map((c) => (byId.has(c) ? textOf(byId.get(c)) : [])));
  const items = ax.filter((n) => n.role && n.role.value === "listitem" && !n.ignored).map((n) => textOf(n).join("").replace(/\s+/g, " ").trim())
    .filter((t) => /^(Umbral|Aviso de SENAMHI|Sin confirmar|Sin aviso|Aviso menor|Dato de SENAMHI|Aguas arriba|Bajo Piura|Hoy|Ahora|En la ciudad):/.test(t));
  const total = notes.reduce((a, r) => a + r.n, 0);
  if (items.length !== total || items.some((t) => !/^[^:]+: \S/.test(t))) fail(`${label} ${w} px: árbol de accesibilidad: ${items.length} de ${total}: ${items.join(" | ")}`);
}

async function shotRows(p, file) {
  const r = await p.run(`(() => { const b = document.getElementById("hl-sema").getBoundingClientRect(); return { x: b.left - 8, y: b.top + scrollY - 8, width: b.width + 16, height: b.height + 16 }; })()`);
  const s = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...r, x: Math.max(0, r.x), scale: 1 } });
  writeFileSync(file, Buffer.from(s.result.data, "base64"));
}

for (const [label, change] of [["datos del sitio", null], ["agua en camino", coming], ["agua en camino y la ciudad en amarillo sin aviso", comingCity]]) {
  for (const [w, h, mobile] of WIDTHS) {
    console.log(`— ${label}, ${w} px`);
    const p = await page(change);
    await open(p, w, h, mobile, SHOTS ? 2400 : 0);
    await check(p, w, mobile, label);
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await shotRows(p, join(SHOTS, `${w}-filas${change === coming ? "-agua-en-camino" : change ? "-ciudad-amarilla" : ""}.png`));
      if (change === coming) {
        await p.run(`document.querySelector("details.hl-basis").open = true`);
        await sleep(200);
        await shotRows(p, join(SHOTS, `${w}-filas-agua-en-camino-base-abierta.png`));
      }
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
