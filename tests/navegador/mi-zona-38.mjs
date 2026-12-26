// D79: Mi zona en un navegador de verdad (Chrome sin ventana), en todos los lugares (38 hasta D95; 71 desde entonces: los 65
// distritos y 6 centros poblados), a 390 y a 1366 px de ancho: sin errores de
// JavaScript; en el mapa chico, ningún nombre se pisa con otro ni se sale del dibujo y la letra no baja de 11,5 px; en los
// centros poblados, ningún distrito resaltado; «Ver el mensaje», «Copiar texto» y el enlace de WhatsApp dan el mismo texto.
// D82: en el gráfico del río, ningún texto se pisa con otro ni se sale del dibujo y la letra no baja de 12 px.
// D94: el aviso del Bajo Piura (#mz-timing) se ve solo en la ficha de los lugares de su grupo (el enlace
// bajo-piura.html#pueblo=… y el filtro están en tests/navegador/bajo-piura-94.mjs).
// D95: el tablero, sin filtro, lista los 71 lugares, uno por fila. No corre con `node --test` (necesita
// Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/mi-zona-38.mjs http://127.0.0.1:8791/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8791/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const WIDTHS = [[390, 844, true], [1366, 768, false]];
// D95: los 65 distritos de INEI y los 6 centros poblados del Bajo Piura.
const PLACE_COUNT = 71;
const MIN_PX = 11.5;
const MIN_CHART_PX = 12;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// D84: una estación sin ningún dato en 72 horas (Tambogrande, retirada por SENAMHI) no tiene gráfico: no cuenta como falla.
const EMPTY = new Set((await (await fetch(`${BASE}data/latest.json`)).json()).stations.filter((s) => s.value === null).map((s) => s.code));

const profile = mkdtempSync(join(tmpdir(), "mz38_"));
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
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "error en la página");
    return r.result.result.value;
  };
  await send("Runtime.enable");
  await send("Page.enable");
  return { send, run, errors, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); } };
}

// Lo que se mide en la página: las cajas de los nombres en pantalla, el cuadro del dibujo, la letra en px y los tres textos.
const MEASURE = `(async () => {
  const svg = document.querySelector("#mz-map svg");
  if (!svg) return { noMap: true };
  const box = svg.getBoundingClientRect();
  const labels = [...svg.querySelectorAll("text.mz-lbl")].map((t) => {
    const r = t.getBoundingClientRect();
    const px = parseFloat(t.getAttribute("font-size")) * svg.getScreenCTM().a;
    return { text: t.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, px };
  });
  // El gráfico del río (D82): sus textos en pantalla y su cuadro; sin gráfico (sin estación), nada.
  const chart = document.querySelector("#mz-rio svg");
  const cb = chart ? chart.getBoundingClientRect() : null;
  const chartTexts = chart ? [...chart.querySelectorAll("text")].filter((t) => t.textContent.trim()).map((t) => {
    const r = t.getBoundingClientRect();
    return { text: t.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, px: parseFloat(getComputedStyle(t).fontSize) * chart.getScreenCTM().a };
  }) : [];
  const on = svg.querySelectorAll("path.mz-d.on").length;
  const paths = [...svg.querySelectorAll("path.mz-d")];
  const lastOn = paths.length ? paths[paths.length - 1].classList.contains("on") : false;
  let copied = "";
  navigator.clipboard.writeText = async (t) => { copied = t; };
  document.querySelector('#mz-actions [data-share="copy"]').click();
  await new Promise((r) => setTimeout(r, 50));
  const wa = document.getElementById("mz-wa");
  wa.onclick();
  const href = decodeURIComponent(wa.href.replace("https://wa.me/?text=", ""));
  const fold = document.getElementById("mz-wa-fold");
  fold.open = true;
  await new Promise((r) => setTimeout(r, 50));
  const shown = document.getElementById("mz-wa-text").innerHTML.replace(/<\\/?strong>/g, "*").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const timing = document.getElementById("mz-timing");
  return { box: { l: box.left, t: box.top, r: box.right, b: box.bottom }, labels, on, lastOn, copied, href, shown, foldClosed: !fold.hasAttribute("data-was-open"),
    chartBox: cb && { l: cb.left, t: cb.top, r: cb.right, b: cb.bottom }, chartTexts, timing: !!timing && !timing.hidden && timing.getBoundingClientRect().height > 0 };
})()`;

const fails = [];
const fail = (msg) => { fails.push(msg); };
let minPx = Infinity, minChartPx = Infinity, checked = 0;
try {
  await json("/json/version");
  if (PLACES.length !== PLACE_COUNT) fail(`places.json tiene ${PLACES.length} lugares y no ${PLACE_COUNT}`);
  for (const [w, h, mobile] of WIDTHS) {
    const pg = await page();
    await pg.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
    // D95: el tablero sin filtro, con una fila por lugar.
    pg.errors.length = 0;
    await pg.send("Page.navigate", { url: `${BASE}mi-zona.html` });
    await sleep(2500);
    const rows = await pg.run(`[...document.querySelectorAll("#mz-list > li")].length`);
    if (rows !== PLACE_COUNT) fail(`tablero a ${w} px: ${rows} filas en la lista y no ${PLACE_COUNT}`);
    if (pg.errors.length) fail(`tablero a ${w} px: errores de JavaScript: ${pg.errors.join(" | ")}`);
    for (const p of PLACES) {
      pg.errors.length = 0;
      await pg.send("Page.navigate", { url: `${BASE}mi-zona.html#lugar=${p.id}` });
      await sleep(2500);
      for (let i = 0; i < 20 && !(await pg.run(`!!document.querySelector("#mz-map svg") && !document.getElementById("mz-actions").hidden`)); i++) await sleep(250);
      const m = await pg.run(MEASURE);
      const where = `${p.id} a ${w} px`;
      if (m.noMap) { fail(`${where}: sin mapa`); continue; }
      checked++;
      const cp = p.kind !== "distrito";
      if (cp && m.on) fail(`${where}: un centro poblado con un distrito resaltado`);
      if (!cp && (m.on !== 1 || !m.lastOn)) fail(`${where}: el distrito resaltado no es el último (${m.on})`);
      for (const [i, a] of m.labels.entries()) {
        minPx = Math.min(minPx, a.px);
        if (a.px < MIN_PX) fail(`${where}: «${a.text}» a ${a.px.toFixed(1)} px`);
        if (a.l < m.box.l - 0.5 || a.r > m.box.r + 0.5 || a.t < m.box.t - 0.5 || a.b > m.box.b + 0.5) fail(`${where}: «${a.text}» se sale del dibujo`);
        for (const b of m.labels.slice(i + 1)) {
          const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
          if (ox > 0.5 && oy > 0.5) fail(`${where}: «${a.text}» pisa a «${b.text}»`);
        }
      }
      if (p.river_station && !EMPTY.has(p.river_station) && !m.chartBox) fail(`${where}: sin gráfico del río`);
      for (const [i, a] of m.chartTexts.entries()) {
        minChartPx = Math.min(minChartPx, a.px);
        if (a.px < MIN_CHART_PX - 0.01) fail(`${where}: gráfico del río, «${a.text}» a ${a.px.toFixed(1)} px`);
        if (a.l < m.chartBox.l - 0.5 || a.r > m.chartBox.r + 0.5 || a.t < m.chartBox.t - 0.5 || a.b > m.chartBox.b + 0.5) fail(`${where}: gráfico del río, «${a.text}» se sale del dibujo`);
        for (const b of m.chartTexts.slice(i + 1)) {
          const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
          if (ox > 0.5 && oy > 0.5) fail(`${where}: gráfico del río, «${a.text}» pisa a «${b.text}»`);
        }
      }
      if (p.id === "cucungara" && m.labels.some((l) => l.text === "Cura Mori")) fail(`${where}: rótulo «Cura Mori»`);
      // D94: el aviso del Bajo Piura, solo en los lugares de su grupo.
      if (m.timing !== (p.impacts_anchor === "impactos.html#bajo-piura")) fail(`${where}: el aviso del Bajo Piura ${m.timing ? "sale" : "no sale"}`);
      if (m.copied !== m.href || m.shown !== m.href) fail(`${where}: «Copiar texto», «Ver el mensaje» y WhatsApp no dan el mismo texto`);
      if (pg.errors.length) fail(`${where}: errores de JavaScript: ${pg.errors.join(" | ")}`);
    }
    await pg.close();
  }
} finally {
  chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltar la carpeta */ }
}
console.log(`${checked} vistas (${PLACES.length} lugares a 390 y a 1366 px); letra más chica del mapa: ${minPx.toFixed(1)} px; del gráfico del río: ${minChartPx.toFixed(1)} px.`);
if (fails.length) {
  console.log(`${fails.length} fallas:\n${fails.map((f) => `- ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("Sin fallas.");
