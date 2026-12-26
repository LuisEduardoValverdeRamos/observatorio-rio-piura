// D94: la página Bajo Piura pasó a Mi zona. En un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px de ancho:
// - bajo-piura.html lleva a mi-zona.html#grupo=bajo-piura, también sin JavaScript (la redirección de <noscript>);
//   bajo-piura.html#pueblo=Narihualá, a la ficha de Narihualá; un pueblo que no es del grupo o mal escrito, al grupo;
// - en el tablero, «Bajo Piura» es el primer botón de la fila de filtros: con él, los 17 lugares del grupo (11 distritos y
//   6 centros poblados) en la lista y en el mapa, la dirección #grupo=bajo-piura sin saltar al título (el foco queda en el
//   botón) y «Atrás», desde una ficha, vuelve al grupo; «Todas» o una provincia lo dejan;
// - en la ficha de un lugar del grupo, «El río en la ciudad no adelanta al Bajo Piura.» a la vista y el resto plegado y
//   cerrado; en uno de fuera, sin el aviso; sin errores de JavaScript.
// Con CAPTURAS=<carpeta>, guarda capturas del tablero con el filtro, de una ficha con el aviso cerrado y abierto y de la
// página de paso (bajo-piura.html sin la redirección automática, lo que se ve un instante). No corre con `node --test`
// (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/bajo-piura-94.mjs http://127.0.0.1:8791/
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
const PLACES = JSON.parse(readFileSync(new URL("../../pipeline/config/places.json", import.meta.url), "utf8")).places;
const GROUP = PLACES.filter((p) => p.impacts_anchor === "impactos.html#bajo-piura");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "bp94_"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });

async function json(path) {
  for (let i = 0; i < 50; i++) {
    try { return await (await fetch(`http://127.0.0.1:${port}${path}`, { method: path.startsWith("/json/new") ? "PUT" : "GET" })).json(); } catch (_) { await sleep(200); }
  }
  throw new Error("Chrome no responde");
}

// still: con true, bajo-piura.html llega sin su redirección de <noscript> (solo para la captura de la página de paso).
async function page({ still = false } = {}) {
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
      const text = (r.result.base64Encoded ? Buffer.from(r.result.body, "base64").toString("utf8") : r.result.body).replace(/<noscript><meta http-equiv="refresh"[^>]*><\/noscript>/, "");
      await send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(text, "utf8").toString("base64") });
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Network.setBypassServiceWorker", { bypass: true });
  if (still) await send("Fetch.enable", { patterns: [{ urlPattern: "*bajo-piura.html*", requestStage: "Response" }] });
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "error en la página");
    return r.result.result.value;
  };
  return { send, run, errors, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); } };
}

const fails = [];
const fail = (msg) => { fails.push(msg); console.log(`  FALLA: ${msg}`); };

const url = (p) => p.run("location.href");
// Espera el tablero de Mi zona con su lista (o la ficha, si se pide).
async function waitBoard(p) {
  for (let i = 0; i < 80; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("mz-find").hidden && document.querySelectorAll("#mz-list li").length > 0 && !!document.querySelector("#mz-dmap svg")`)) return true; } catch (_) { /* cargando */ }
  }
  return false;
}
async function waitPlace(p) {
  for (let i = 0; i < 80; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("mz-body").hidden && !document.getElementById("mz-actions").hidden && !!document.querySelector("#mz-map svg")`)) return true; } catch (_) { /* cargando */ }
  }
  return false;
}
async function go(p, path) {
  await p.send("Page.navigate", { url: `${BASE}${path}` });
  await sleep(400);
}
// Un toque de verdad en el centro del elemento (el foco va a él, como con el dedo o el mouse).
async function tap(p, selector) {
  await p.run(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center" })`);
  const r = await p.run(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await p.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
  await sleep(300);
}
const listIds = (p) => p.run(`[...document.querySelectorAll("#mz-list a.mz-row")].map((a) => a.getAttribute("href").replace("#lugar=", ""))`);
async function shot(p, file, full = false) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  let params = { format: "png" };
  if (full) {
    const m = await p.send("Page.getLayoutMetrics");
    const { width, height } = m.result.cssContentSize;
    params = { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(height, 6000), scale: 1 } };
  }
  const s = await p.send("Page.captureScreenshot", params);
  writeFileSync(join(SHOTS, file), Buffer.from(s.result.data, "base64"));
}

try {
  await json("/json/version");
  for (const [w, h, mobile] of WIDTHS) {
    const at = `${w} px`;
    console.log(`A ${at}:`);
    const p = await page();
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });

    // 1. La redirección.
    await go(p, "bajo-piura.html");
    if (!(await waitBoard(p))) fail(`${at}: bajo-piura.html no llegó al tablero de Mi zona`);
    if (!(await url(p)).endsWith("mi-zona.html#grupo=bajo-piura")) fail(`${at}: bajo-piura.html llevó a ${await url(p)}`);
    const ids = await listIds(p);
    if (ids.length !== 17 || !GROUP.every((g) => ids.includes(g.id))) fail(`${at}: el grupo tiene ${ids.length} lugares: ${ids.join(", ")}`);
    const row = await p.run(`[...document.querySelectorAll("#mz-provs button")].map((b) => [b.textContent, b.getAttribute("aria-pressed")])`);
    if (row[0][0] !== "Bajo Piura" || row[0][1] !== "true" || row.slice(1).some(([, v]) => v === "true")) fail(`${at}: la fila de filtros: ${JSON.stringify(row)}`);
    const count = await p.run(`document.getElementById("mz-count").textContent`);
    if (!count.startsWith(`17 de ${PLACES.length} lugares del Bajo Piura.`)) fail(`${at}: el texto de la lista: «${count}»`);
    const dots = await p.run(`document.querySelectorAll("#mz-dmap circle.mz-ddot").length`);
    if (dots !== 17) fail(`${at}: ${dots} puntos en el mapa del tablero`);
    await shot(p, `${w}-mi-zona-filtro-bajo-piura.png`, true);
    console.log(`  bajo-piura.html → ${(await url(p)).replace(BASE, "")}: ${ids.length} lugares, ${dots} puntos.`);

    // 2. Un pueblo del esquema viejo, uno que no es del grupo y uno mal escrito.
    for (const [hash, want] of [["#pueblo=Narihual%C3%A1", "mi-zona.html#lugar=narihuala"], ["#pueblo=Cura%20Mori", "mi-zona.html#lugar=cura-mori"],
      ["#pueblo=pedregal%20grande", "mi-zona.html#lugar=pedregal-grande"], ["#pueblo=Bellavista", "mi-zona.html#grupo=bajo-piura"],
      ["#pueblo=%E0%A4", "mi-zona.html#grupo=bajo-piura"], ["#otra-cosa", "mi-zona.html#grupo=bajo-piura"]]) {
      await go(p, `bajo-piura.html${hash}`);
      await sleep(1200);
      const got = (await url(p)).replace(BASE, "");
      if (got !== want) fail(`${at}: bajo-piura.html${hash} llevó a ${got}, no a ${want}`);
    }

    // 3. El filtro en el tablero: el toque, la dirección, el foco; «Todas» y una provincia.
    await go(p, "mi-zona.html");
    await waitBoard(p);
    if ((await listIds(p)).length !== PLACES.length) fail(`${at}: sin filtro, la lista no tiene los ${PLACES.length} lugares`);
    await p.run(`window.__hc = 0; addEventListener("hashchange", () => window.__hc++)`);
    await tap(p, '#mz-provs [data-group="bajo-piura"]');
    if ((await listIds(p)).length !== 17) fail(`${at}: con el filtro, la lista no tiene 17 lugares`);
    if (!(await url(p)).endsWith("mi-zona.html#grupo=bajo-piura")) fail(`${at}: el filtro dejó la dirección en ${await url(p)}`);
    if (await p.run("window.__hc")) fail(`${at}: el filtro disparó hashchange`);
    if (!(await p.run(`document.activeElement && document.activeElement.dataset.group === "bajo-piura"`))) fail(`${at}: el foco no quedó en el botón «Bajo Piura»`);
    // Desde una ficha del grupo, «Atrás» vuelve al grupo.
    await tap(p, '#mz-list a[href="#lugar=catacaos"]');
    await waitPlace(p);
    await p.run("history.back()");
    await sleep(600);
    if (!(await url(p)).endsWith("#grupo=bajo-piura") || (await listIds(p)).length !== 17) fail(`${at}: «Atrás» desde Catacaos no volvió al grupo (${await url(p)})`);
    await tap(p, '#mz-provs [data-prov=""]');
    if ((await listIds(p)).length !== PLACES.length || (await url(p)).includes("#")) fail(`${at}: «Todas» no dejó el grupo (${await url(p)})`);
    await tap(p, '#mz-provs [data-group="bajo-piura"]');
    await tap(p, '#mz-provs [data-prov="Sechura"]');
    const sechura = await listIds(p);
    const wantSechura = PLACES.filter((x) => x.province === "Sechura").map((x) => x.id);
    if (sechura.length !== wantSechura.length || (await url(p)).includes("#grupo")) fail(`${at}: Sechura: ${sechura.join(", ")}`);
    const pressed = await p.run(`[...document.querySelectorAll("#mz-provs [aria-pressed=true]")].map((b) => b.textContent)`);
    if (JSON.stringify(pressed) !== '["Sechura"]') fail(`${at}: botones marcados: ${JSON.stringify(pressed)}`);

    // 4. El aviso en la ficha: a la vista la frase; el resto plegado y cerrado. Fuera del grupo, sin aviso.
    for (const id of ["catacaos", "pedregal-grande", "piura", "chulucanas"]) {
      await go(p, `mi-zona.html#lugar=${id}`);
      await waitPlace(p);
      const t = await p.run(`(() => { const b = document.getElementById("mz-timing"); const d = b.querySelector("details");
        return { shown: !b.hidden && b.getBoundingClientRect().height > 0, text: b.querySelector("p").textContent, open: d.open,
          before: b.compareDocumentPosition(document.querySelector(".mz-charts")) & Node.DOCUMENT_POSITION_FOLLOWING }; })()`);
      const inGroup = GROUP.some((g) => g.id === id);
      if (t.shown !== inGroup) fail(`${at}: ${id}: el aviso ${t.shown ? "sale" : "no sale"}`);
      if (inGroup && (t.text !== "El río en la ciudad no adelanta al Bajo Piura." || t.open || !t.before)) fail(`${at}: ${id}: el aviso: ${JSON.stringify(t)}`);
      if (id === "catacaos" && SHOTS) {
        await p.run(`window.scrollTo(0, document.getElementById("mz-timing").getBoundingClientRect().top + scrollY - 80)`);
        await sleep(300);
        await shot(p, `${w}-ficha-catacaos-aviso-cerrado.png`);
        await tap(p, "#mz-timing summary");
        await p.run(`window.scrollTo(0, document.getElementById("mz-timing").getBoundingClientRect().top + scrollY - 80)`);
        await sleep(300);
        if (!(await p.run(`document.querySelector("#mz-timing details").open`))) fail(`${at}: el plegable del aviso no se abre`);
        await shot(p, `${w}-ficha-catacaos-aviso-abierto.png`);
      }
    }
    if (p.errors.length) fail(`${at}: errores de JavaScript: ${p.errors.join(" | ")}`);
    await p.close();

    // 5. Sin JavaScript: la redirección de <noscript>.
    const q = await page();
    await q.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
    await q.send("Emulation.setScriptExecutionDisabled", { value: true });
    await go(q, "bajo-piura.html");
    await sleep(1500);
    const nojs = (await q.send("Runtime.evaluate", { expression: "location.href", returnByValue: true })).result.result.value;
    if (!nojs.endsWith("mi-zona.html#grupo=bajo-piura")) fail(`${at}: sin JavaScript, bajo-piura.html llevó a ${nojs}`);
    await q.close();

    // 6. La página de paso, para la captura: sin la redirección automática (sin JavaScript y sin <noscript>).
    if (SHOTS) {
      const r = await page({ still: true });
      await r.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
      await r.send("Emulation.setScriptExecutionDisabled", { value: true });
      await go(r, "bajo-piura.html");
      await sleep(800);
      await shot(r, `${w}-bajo-piura-html-pagina-de-paso.png`);
      await r.close();
    }
  }
} finally {
  chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltar la carpeta */ }
}
if (fails.length) {
  console.log(`${fails.length} fallas:\n${fails.map((f) => `- ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("Sin fallas.");
