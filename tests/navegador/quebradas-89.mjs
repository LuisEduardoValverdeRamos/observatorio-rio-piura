// D89: el aviso de quebradas que no se pudo leer, en un navegador de verdad (Chrome sin ventana), a 390 px: con el aviso
// del sitio, la fila de Quebradas de la portada con su nivel; con ravine_warnings_unread (sin aviso guardado y con uno
// vencido), SIN DATO y «No pudimos leer…» en la portada, en quebradas.html y en Mi zona (Chulucanas), nunca «sin aviso»; sin
// errores de JavaScript en ningún caso. Cambia el latest.json con Chrome (Fetch), sin el service worker. No corre con
// `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8792 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/quebradas-89.mjs http://127.0.0.1:8792/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8792/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "qb89_"));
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

const unread = (rw) => (data) => {
  data.ravine_warnings = rw === "lapsed" ? { ...data.ravine_warnings, date: "2026-12-20" } : null;
  data.ravine_warnings_unread = "708 zonas sin nivel reconocible";
  for (const s of data.sources || []) if (s.source === "senamhi_wfs_quebradas") Object.assign(s, { ok: false, error: "no se pudo leer el aviso" });
};

async function load(p, path, ready) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await p.send("Page.navigate", { url: `${BASE}${path}` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(ready)) break; } catch (_) { /* cargando */ }
  }
  await sleep(700);
}

for (const [label, change] of [["aviso del sitio", null], ["sin leer, sin aviso guardado", unread(null)], ["sin leer, con uno vencido", unread("lapsed")]]) {
  console.log(`— ${label}`);
  const p = await page(change);
  await load(p, "index.html", `!!state.data && !document.getElementById("hl-sema").hidden`);
  const front = await p.run(`(() => { const r = [...document.querySelectorAll("#hl-sema .hl-srow")].find((x) => /Quebradas/.test(x.textContent)); return { chip: r.querySelector(".chip").textContent.trim(), text: r.querySelector(".hl-stext").textContent.replace(/\\s+/g, " ").trim() }; })()`);
  console.log(`  portada: ${front.chip} · ${front.text}`);
  await load(p, "quebradas.html", `!document.getElementById("qc-body").hidden`);
  const qc = await p.run(`(() => ({ chip: (document.querySelector("#qc-lead .chip") || {}).textContent || "", lead: document.getElementById("qc-lead").textContent.replace(/\\s+/g, " ").trim() }))()`);
  console.log(`  quebradas: ${qc.lead}`);
  await load(p, "mi-zona.html#lugar=chulucanas", `!document.getElementById("mz-sema").hidden && document.querySelectorAll("#mz-sema .mz-srow").length >= 3`);
  const row = `[...document.querySelectorAll("#mz-sema .mz-srow")].find((r) => /Quebradas/.test(r.textContent))`;
  const mz = await p.run(`${row}.textContent.includes("No pudimos leer el aviso de quebradas")`);
  const mzChip = await p.run(`${row}.querySelector(".chip").textContent.trim()`);
  console.log(`  Mi zona (Chulucanas): ${mzChip}`);
  if (change) {
    if (front.chip !== "SIN DATO" || !/No pudimos leer el aviso de quebradas/.test(front.text) || /sin aviso/i.test(front.text)) fail(`${label}: portada ${JSON.stringify(front)}`);
    if (!/SIN DATO/.test(qc.chip) || !/No pudimos leer/.test(qc.lead)) fail(`${label}: quebradas ${JSON.stringify(qc)}`);
    if (!mz || !/SIN DATO/.test(mzChip)) fail(`${label}: Mi zona sin «No pudimos leer» o sin SIN DATO (${mzChip})`);
  } else if (!/NIVEL [234]/.test(front.chip)) fail(`${label}: la portada no muestra el nivel del aviso (${front.chip})`);
  if (p.errors.length) fail(`${label}: errores de JavaScript: ${p.errors.join(" | ")}`);
  await p.close();
}

chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
