// D91: el menú «Más», el pie y «Cuándo no se actualizó» (estado.html) en un navegador de verdad (Chrome sin ventana), a
// 390 y a 1366 px de ancho: el menú sin Bajo Piura, Glosario ni Fuentes y actualización; el pie con Glosario y Fuentes y
// sin Bajo Piura; en estado.html, la oración del total (y la de las noches, si las hay) arriba y los tramos en un
// <details> cerrado, «Ver los N tramos», con tantos elementos como dice; sin desborde a lo ancho ni errores de JavaScript.
// Con CAPTURAS=<carpeta>, guarda capturas del menú abierto, del pie y de la sección (cerrada y abierta). No corre con
// `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8801 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/menu-91.mjs http://127.0.0.1:8801/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8801/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const MENU = ["./", "lluvia.html", "quebradas.html", "mi-zona.html", "avisos.html", "rios.html", "rio.html", "impactos.html", "acerca.html"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "mn91_"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });

async function json(path) {
  for (let i = 0; i < 50; i++) {
    try { return await (await fetch(`http://127.0.0.1:${port}${path}`, { method: path.startsWith("/json/new") ? "PUT" : "GET" })).json(); } catch (_) { await sleep(200); }
  }
  throw new Error("Chrome no responde");
}

async function page() {
  const target = await json("/json/new?about:blank");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const pending = new Map(), errors = [];
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Network.setBypassServiceWorker", { bypass: true });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "error en la página");
    return r.result.result.value;
  };
  return { send, run, errors, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); } };
}

const fails = [];
const fail = (msg) => { fails.push(msg); console.log(`  FALLA: ${msg}`); };

async function open(p, w, h, mobile, name, ready) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  await p.send("Page.navigate", { url: `${BASE}${name}` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(ready)) break; } catch (_) { /* cargando */ }
  }
  await sleep(400);
}

// Captura de un elemento (selector) o de la pantalla (sin selector).
async function shot(p, file, selector = "") {
  if (!SHOTS) return;
  let params = { format: "png" };
  if (selector) {
    const r = await p.run(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: b.left + scrollX, y: b.top + scrollY, width: b.width, height: b.height }; })()`);
    params = { ...params, captureBeyondViewport: true, clip: { ...r, x: Math.max(0, r.x), scale: 1 } };
  }
  const s = await p.send("Page.captureScreenshot", params);
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, file), Buffer.from(s.result.data, "base64"));
}

try {
  for (const [w, h, mobile] of WIDTHS) {
    console.log(`${w} px`);
    const p = await page();
    // Menú abierto, en la portada.
    await open(p, w, h, mobile, "index.html", `!!state.data`);
    await p.run(`document.querySelector("#menu > summary").click()`);
    await sleep(300);
    const menu = await p.run(`[...document.querySelectorAll("#menu .service-nav a")].map((a) => a.getAttribute("href"))`);
    if (JSON.stringify(menu) !== JSON.stringify(MENU)) fail(`${w} px: menú ${JSON.stringify(menu)}`);
    const shown = await p.run(`(() => { const b = document.querySelector("#menu .service-nav").getBoundingClientRect(); return b.height > 0 && b.bottom <= innerHeight; })()`);
    if (!shown) fail(`${w} px: el menú abierto no cabe en la pantalla`);
    console.log(`  menú: ${(await p.run(`[...document.querySelectorAll("#menu .service-nav a, #menu .nav-guide")].map((a) => a.textContent.trim()).join(" · ")`))}`);
    await shot(p, `menu-${w}.png`);
    // Pie y sección de estado.html.
    await open(p, w, h, mobile, "estado.html", `!!document.querySelector("#gaps p") && !/Cargando/.test(document.getElementById("gaps").textContent)`);
    const foot = await p.run(`[...document.querySelectorAll("footer nav a")].map((a) => a.getAttribute("href"))`);
    if (foot.includes("bajo-piura.html")) fail(`${w} px: el pie lleva Bajo Piura`);
    for (const href of ["glosario.html", "estado.html", "que-hacer.html"]) if (!foot.includes(href)) fail(`${w} px: el pie no lleva ${href}`);
    const g = await p.run(`(() => {
      const box = document.getElementById("gaps"), d = box.querySelector("details");
      return { text: box.querySelector("p").textContent, open: d ? d.open : null, summary: d ? d.querySelector("summary").textContent : "",
        items: box.querySelectorAll(".gap-list li").length, wide: document.documentElement.scrollWidth > innerWidth };
    })()`);
    console.log(`  estado: ${g.text}`);
    console.log(`  plegado: «${g.summary}» (${g.items} elementos)`);
    if (g.open !== false) fail(`${w} px: los tramos no están en un <details> cerrado`);
    const n = g.summary === "Ver el tramo" ? 1 : Number((g.summary.match(/^Ver los (\d+) tramos$/) || [])[1]);
    if (n !== g.items) fail(`${w} px: «${g.summary}» con ${g.items} elementos`);
    const said = Number((g.text.match(/en (\d+) tramos de más/) || [])[1] || (/en un tramo de más/.test(g.text) ? 1 : NaN));
    if (said !== g.items) fail(`${w} px: la oración dice ${said} tramos y la lista tiene ${g.items}`);
    if (g.wide) fail(`${w} px: la página se desborda a lo ancho`);
    await shot(p, `pie-${w}.png`, "footer");
    await p.run(`document.getElementById("gaps").closest("section").scrollIntoView()`);
    await shot(p, `estado-${w}.png`, "#gaps");
    await p.run(`document.querySelector("#gaps details").open = true`);
    await sleep(200);
    await shot(p, `estado-abierto-${w}.png`, "#gaps");
    if (p.errors.length) fail(`${w} px: errores de JavaScript: ${p.errors.join(" | ")}`);
    await p.close();
  }
} finally {
  chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
}
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
