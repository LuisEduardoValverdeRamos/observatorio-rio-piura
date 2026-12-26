// D90: quebradas.html en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px: tantas marcas como zonas tiene el
// aviso, las de nivel 4 al final y en triángulo, sin clics y debajo de los rótulos (ninguna tapa el nombre de una
// provincia); sin <title> en los distritos; el recuadro al pasar el cursor (1366) y, al tocar (390), la línea de abajo
// con «Ver su ficha» sin bajar la página; «¿Dónde vive?» antes de los 450 px a 390; sin errores de JavaScript con el
// aviso, sin aviso y con el aviso sin leer (latest.json cambiado por Chrome, sin el service worker). Con
// CAPTURAS=<carpeta>, guarda capturas de la página con el aviso. No corre con `node --test` (necesita Chrome y el sitio
// servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8793 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/quebradas-90.mjs http://127.0.0.1:8793/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8793/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "qb90_"));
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
const STATES = [
  ["con aviso", null],
  ["sin aviso", (data) => { data.ravine_warnings = { ...data.ravine_warnings, zones: [] }; data.ravine_warnings_unread = null; }],
  ["aviso sin leer", (data) => {
    data.ravine_warnings = null;
    data.ravine_warnings_unread = "708 zonas sin nivel reconocible";
    for (const s of data.sources || []) if (s.source === "senamhi_wfs_quebradas") Object.assign(s, { ok: false });
  }],
];

async function open(p, w, h, mobile, tall = 0) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: tall || h, deviceScaleFactor: 1, mobile });
  await p.send("Page.navigate", { url: `${BASE}quebradas.html` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("qc-body").hidden && !!document.querySelector("#qc-map svg")`)) break; } catch (_) { /* cargando */ }
  }
  await sleep(900);
}

for (const [label, change] of STATES) {
  for (const [w, h, mobile] of [[390, 844, true], [1366, 768, false]]) {
    console.log(`— ${label}, ${w} px`);
    const p = await page(change);
    if (mobile) await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await open(p, w, h, mobile);
    const m = await p.run(`(() => {
      const svg = document.querySelector("#qc-map svg");
      const marks = [...svg.querySelectorAll(".qc-m")];
      const g = svg.querySelector(".qc-marks");
      const labels = [...svg.querySelectorAll(".qc-rl")];
      const kids = [...svg.children];
      const levels = marks.map((x) => Number(x.getAttribute("class").match(/l(\\d)/)[1]));
      const ctx = qcContext(state.data, qc.geo, qc.doc);
      return { marks: marks.length, zones: ctx.zones.length, aviso: (state.data.ravine_warnings && ctx.rw ? state.data.ravine_warnings.zones.length : 0),
        sorted: levels.every((l, i) => !i || levels[i - 1] <= l), tri: marks.every((x, i) => (levels[i] === 4) === (x.tagName === "polygon")),
        events: g ? getComputedStyle(g).pointerEvents : "", above: labels.every((t) => kids.indexOf(t) > kids.indexOf(g)),
        labels: labels.map((t) => t.textContent), titles: svg.querySelectorAll("title").length,
        find: Math.round(document.querySelector('label[for="qc-q"]').getBoundingClientRect().top + scrollY) };
    })()`);
    console.log(`  marcas: ${m.marks} (zonas del aviso: ${m.aviso}); rótulos: ${m.labels.join(", ")}; «¿Dónde vive?» a ${m.find} px`);
    if (m.marks !== m.aviso || m.marks !== m.zones) fail(`${label} ${w}: ${m.marks} marcas para ${m.aviso} zonas`);
    if (!m.sorted || !m.tri) fail(`${label} ${w}: las marcas no van por nivel (el 4 al final, en triángulo)`);
    if (m.marks && (m.events !== "none" || !m.above)) fail(`${label} ${w}: las marcas reciben clics (${m.events}) o tapan rótulos`);
    if (m.titles) fail(`${label} ${w}: ${m.titles} <title> en el mapa`);
    if (mobile && m.find >= 450) fail(`${label} ${w}: «¿Dónde vive?» a ${m.find} px`);
    if (label === "con aviso" && !m.aviso) fail(`${w}: los datos del sitio no traen un aviso vigente: arme el sitio con un latest.json con zonas`);
    if (label === "con aviso" && m.aviso) {
      // El distrito con más zonas: un punto suyo que no tape otra cosa (las marcas no reciben clics).
      const u = await p.run(`(() => { const ctx = qcContext(state.data, qc.geo, qc.doc); return Object.keys(ctx.byDistrict).sort((a, b) => ctx.byDistrict[b].n - ctx.byDistrict[a].n)[0]; })()`);
      await p.run(`document.querySelector('#qc-map path[data-ubigeo="${u}"]').scrollIntoView({ block: "center" })`);
      await sleep(500);
      const box = await p.run(`(() => { const r = document.querySelector('#qc-map path[data-ubigeo="${u}"]').getBoundingClientRect();
        for (let dx = 0.3; dx < 0.8; dx += 0.05) for (let dy = 0.3; dy < 0.8; dy += 0.05) { const x = r.left + r.width * dx, y = r.top + r.height * dy; const hit = document.elementFromPoint(x, y); if (hit && hit.closest && hit.closest('path[data-ubigeo="${u}"]')) return { x, y }; }
        return null; })()`);
      if (!box) fail(`${w}: no se encontró un punto del distrito ${u}`);
      if (!mobile && box) {
        await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
        await sleep(300);
        const tip = await p.run(`(() => { const t = document.querySelector(".map-tip"); return { shown: !t.hidden, text: t.innerText.replace(/\\s+/g, " ") }; })()`);
        console.log(`  recuadro: ${tip.text}`);
        if (!tip.shown || !/provincia de/.test(tip.text) || !/zona/.test(tip.text)) fail(`${w}: recuadro ${JSON.stringify(tip)}`);
        await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 });
      }
      if (mobile && box) {
        // Sin bajar la página: el mapa queda donde estaba en la pantalla (la ficha aparece arriba y el navegador corre la
        // página para no moverlo).
        const y0 = await p.run(`Math.round(document.getElementById("qc-map").getBoundingClientRect().top)`);
        await p.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x, y: box.y }] });
        await p.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await sleep(800);
        const info = await p.run(`({ text: document.getElementById("qc-info").innerText, up: !!document.querySelector("#qc-info a.qc-up"), y: Math.round(document.getElementById("qc-map").getBoundingClientRect().top), card: !document.getElementById("qc-card").hidden, tip: !document.querySelector(".map-tip").hidden })`);
        console.log(`  al tocar: ${info.text}`);
        if (!info.up || !info.card || info.tip || Math.abs(info.y - y0) > 4) fail(`${w}: al tocar ${JSON.stringify(info)} (antes en ${y0})`);
      }
      if (SHOTS) {
        mkdirSync(SHOTS, { recursive: true });
        await p.run(`(() => { history.replaceState(null, "", "#distrito=${u}"); qcSelect("${u}", null, false); scrollTo(0, 0); })()`);
        await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: mobile ? 5200 : 2600, deviceScaleFactor: 1, mobile });
        await sleep(1200);
        await p.run(`$("qc-map").innerHTML = qcRegionMap(...qc.region)`);
        await sleep(400);
        const hgt = await p.run(`Math.ceil(document.documentElement.scrollHeight)`);
        const s = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(hgt, mobile ? 5200 : 2600), scale: 1 } });
        writeFileSync(join(SHOTS, `${w}-quebradas.png`), Buffer.from(s.result.data, "base64"));
      }
    }
    if (p.errors.length) fail(`${label} ${w}: errores de JavaScript: ${p.errors.join(" | ")}`);
    await p.close();
  }
}

chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
