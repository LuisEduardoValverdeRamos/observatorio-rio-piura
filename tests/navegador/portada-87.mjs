// D87: la portada en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px de ancho: el panel, sin el pie, mide
// menos de 1 500 px; cada dato de los ríos, la lluvia y las quebradas aparece una sola vez en lo que se ve; el río de más
// color va primero y, en naranja o rojo, con la línea de INDECI; compartir en una fila y un solo desplegable; la ficha de
// Puente Eguiguren, sin «Compartir», con los cuatro teléfonos y la escala sin relatos ni fuentes; sin errores de
// JavaScript ni desbordes a 390 px. Con CAPTURAS=<carpeta>, guarda capturas de la portada y de la ficha de Puente
// Eguiguren. No corre con `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/portada-87.mjs http://127.0.0.1:8791/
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
const MAX_PANEL = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "pt87_"));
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

const fails = [];
const fail = (msg) => { fails.push(msg); console.log(`  FALLA: ${msg}`); };
const count = (text, part) => text.split(part).length - 1;

async function open(p, w, h, mobile, tall = 0) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: tall || h, deviceScaleFactor: 1, mobile });
  await p.send("Page.navigate", { url: `${BASE}index.html` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!!state.data && !document.getElementById("hl-sema").hidden && document.querySelectorAll("#summary .st-fold").length > 0`)) break; } catch (_) { /* cargando */ }
  }
  await sleep(500);
  if (mobile) { await p.run(`document.getElementById("sheet-handle").click()`); await sleep(600); }
}

async function shot(p, file, w, hgt) {
  const r = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: hgt, scale: 1 } });
  writeFileSync(file, Buffer.from(r.result.data, "base64"));
}

for (const [w, h, mobile] of WIDTHS) {
  console.log(`— ${w} px`);
  const p = await page();
  await open(p, w, h, mobile);

  // El panel sin el pie: la vista del resumen (el pie va después, fuera de ella).
  const panel = await p.run(`Math.round(document.getElementById("view-summary").getBoundingClientRect().height)`);
  console.log(`  panel sin el pie: ${panel} px`);
  if (panel >= MAX_PANEL) fail(`${w} px: el panel mide ${panel} px (debe ser menos de ${MAX_PANEL})`);

  // Las filas: el río de más color primero (a igual color, el Piura); con naranja o rojo, la línea de INDECI.
  const rows = await p.run(`[...document.querySelectorAll("#hl-sema .hl-srow")].map((r) => ({ title: r.querySelector(".hl-shead span").firstChild.textContent.trim(), chip: (r.querySelector(".chip") || {}).textContent || "", indeci: /INDECI/.test(r.textContent) }))`);
  console.log(`  filas: ${rows.map((r) => `${r.title} (${r.chip.trim()}${r.indeci ? ", INDECI" : ""})`).join(" · ")}`);
  const rank = (c) => (/ROJO/.test(c) ? 3 : /NARANJA/.test(c) ? 2 : /AMARILLO/.test(c) ? 1 : 0);
  const rivers = rows.filter((r) => /^Río /.test(r.title));
  if (rows.map((r) => r.title).slice(2).join() !== "Lluvias,Quebradas" || rivers.length !== 2) fail(`${w} px: filas ${rows.map((r) => r.title).join(", ")}`);
  if (rivers.length === 2 && (rank(rivers[1].chip) > rank(rivers[0].chip) || (rank(rivers[1].chip) === rank(rivers[0].chip) && rivers[0].title !== "Río Piura"))) fail(`${w} px: el río de más color no va primero`);
  for (const r of rivers) if ((rank(r.chip) >= 2) !== r.indeci) fail(`${w} px: ${r.title} (${r.chip.trim()}) ${r.indeci ? "lleva" : "no lleva"} la línea de INDECI`);

  // Cada dato una sola vez en lo que se ve (innerText: sin los plegables cerrados ni el boletín para compartir).
  const seen = await p.run(`(() => {
    const view = document.getElementById("view-summary").cloneNode(true);
    view.querySelectorAll(".hl-share, .sr-only, [hidden]").forEach((x) => x.remove());
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;left:-9999px;top:0;width:400px";
    box.appendChild(view);
    document.body.appendChild(box);
    const text = view.innerText.replace(/[\\u00a0\\u202f]/g, " ");
    box.remove();
    const by = Object.fromEntries(state.data.stations.map((s) => [s.code, s]));
    const v = (s) => (s && s.value !== null ? val(s.value, s.unit).replace(/[\\u00a0\\u202f]/g, " ") : null);
    // D88: la línea «Hoy:» de la fila de las lluvias.
    const rain = rainTodayText(state.data).replace(/[\\u00a0\\u202f]/g, " ");
    const ravine = (ravineFrontText(state.data) || ravineStateText(ravineState(state.data))).replace(/[\\u00a0\\u202f]/g, " ");
    return { text, values: [["Puente Eguiguren", v(by["210503"])], ["Puente Simón Rodríguez", v(by["47E0B1DE"])], ["Puente Ñácara", v(by["47E0415A"])]],
      rain, ravine: ravine.split(" · ")[0] };
  })()`);
  for (const [name, value] of seen.values) if (value && count(seen.text, value) !== 1) fail(`${w} px: ${name} (${value}) aparece ${count(seen.text, value)} veces`);
  if (count(seen.text, seen.rain) !== 1) fail(`${w} px: la lluvia («${seen.rain}») aparece ${count(seen.text, seen.rain)} veces`);
  if (count(seen.text, seen.ravine) !== 1) fail(`${w} px: las quebradas («${seen.ravine}») aparecen ${count(seen.text, seen.ravine)} veces`);
  for (const gone of ["Qué recomiendan", "Lluvia en la ciudad", "Lluvia en la sierra", "Bajo Piura · sin estación", "Estaciones, de la sierra al mar"]) {
    if (seen.text.includes(gone)) fail(`${w} px: todavía dice «${gone}»`);
  }

  // Compartir: tres botones en una fila (en el celular, WhatsApp arriba a todo el ancho) y un solo desplegable.
  const share = await p.run(`(() => {
    const btns = [...document.querySelectorAll(".hl-share .share-btns > *")].filter((b) => !b.hidden && getComputedStyle(b).display !== "none");
    const r = btns.map((b) => b.getBoundingClientRect());
    return { labels: btns.map((b) => b.textContent.trim().replace(/\\s+/g, " ")), tops: r.map((x) => Math.round(x.top)), wa: Math.round(r[0].width),
      box: Math.round(document.querySelector(".hl-share .share-btns").getBoundingClientRect().width),
      folds: [...document.querySelectorAll(".hl-share > details > summary")].map((s) => s.textContent.trim()),
      inner: (document.querySelector(".hl-share details.share-img details summary") || {}).textContent };
  })()`);
  if (share.folds.join() !== "Ver el boletín que se envía" || share.inner !== "Ver el mismo boletín en texto") fail(`${w} px: desplegables de compartir: ${JSON.stringify(share)}`);
  if (mobile ? !(share.wa >= share.box - 1 && share.tops[1] > share.tops[0]) : new Set(share.tops).size !== 1) fail(`${w} px: botones de compartir: ${JSON.stringify(share)}`);
  else console.log(`  compartir: ${share.labels.join(" · ")}`);

  // Sin desbordes.
  const over = await p.run(`(() => { const out = []; const vw = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll("#panel *")) { const r = el.getBoundingClientRect(); if (r.width && r.right > vw + 1 && !el.closest("details:not([open])")) out.push(el.tagName + "." + el.className + " " + Math.round(r.right)); }
    return out.slice(0, 5); })()`);
  if (over.length) fail(`${w} px: desbordes: ${over.join(", ")}`);

  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await open(p, w, h, mobile, 2400);
    await shot(p, join(SHOTS, `${w}-portada.png`), w, 2400);
  }

  // La ficha de Puente Eguiguren: «Qué hacer» con los cuatro teléfonos; sin «Compartir»; la escala sin relatos ni fuentes.
  await p.run(`openStation("210503")`);
  for (let i = 0; i < 40; i++) { await sleep(150); if (await p.run(`!!document.querySelector("#ladder-box .ladder")`)) break; }
  await sleep(400);
  const ficha = await p.run(`(() => { const v = document.getElementById("view-station"); return {
    phones: [...v.querySelectorAll(".phone-grid a")].map((a) => a.textContent.trim().replace(/\\s+/g, " ")),
    share: !!v.querySelector(".share, [data-share]"), sources: /Fuente:|Confianza:/.test(v.querySelector("#ladder-box").textContent),
    tags: [...v.querySelectorAll(".ladder .res")].map((x) => x.textContent), que: !!v.querySelector('a[href="que-hacer.html"]') }; })()`);
  if (ficha.phones.join() !== "115 Defensa Civil,116 Bomberos,105 Policía,106 SAMU" || ficha.share || ficha.sources || !ficha.tags.length || !ficha.que) fail(`${w} px: ficha: ${JSON.stringify(ficha)}`);
  else console.log(`  ficha: ${ficha.phones.join(" · ")}; etiquetas: ${ficha.tags.join(", ")}`);
  if (SHOTS) {
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: 3400, deviceScaleFactor: 1, mobile });
    await sleep(900);
    await shot(p, join(SHOTS, `${w}-ficha-eguiguren.png`), w, 3400);
  }

  if (p.errors.length) fail(`${w} px: errores de JavaScript: ${p.errors.join(" | ")}`);
  await p.close();
}

chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
