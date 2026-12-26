// D86: Lluvia en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px de ancho: «¿Dónde vive?» empieza antes
// de los 450 px; los 65 distritos muestran la línea «Ahora» (con estación propia o con la más cercana y sus km); el
// mensaje, la lista y la ficha dicen los mismos números; una estación sin dato reciente no sale como «no llovió»; sin
// errores de JavaScript ni desbordes a 390 px; el recuadro del mapa al pasar el cursor. Con CAPTURAS=<carpeta>, guarda
// capturas de las fichas de los distritos de DISTRITOS (por defecto San Juan de Bigote, Cura Mori, Piura y Lancones).
// No corre con `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/lluvia-86.mjs http://127.0.0.1:8791/
//
// Termina con código 1 si algo falla. CHROME cambia la ruta de Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.argv[2] || "http://127.0.0.1:8791/").replace(/\/?$/, "/");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SHOTS = process.env.CAPTURAS || "";
const SHOT_IDS = (process.env.DISTRITOS || "200407,200107,200101,200604").split(",");
const WIDTHS = [[390, 844, true], [1366, 768, false]];
const MAX_TOP = 450;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "lv86_"));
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
const plain = (t) => String(t).replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ").trim();

async function open(p, w, h, mobile, hash = "") {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  await p.send("Page.navigate", { url: `${BASE}lluvia.html${hash}` });
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("lv-body").hidden && document.querySelectorAll("#lv-map path[data-ubigeo]").length === 65`)) break; } catch (_) { /* cargando */ }
  }
  await sleep(300);
}

for (const [w, h, mobile] of WIDTHS) {
  console.log(`— ${w} px`);
  const p = await page();
  await open(p, w, h, mobile);
  await p.run(`localStorage.clear()`);

  // «¿Dónde vive?» antes de los 450 px.
  const top = await p.run(`Math.round(document.querySelector('label[for="lv-q"]').getBoundingClientRect().top + scrollY)`);
  console.log(`  «¿Dónde vive?» a ${top} px`);
  if (top >= MAX_TOP) fail(`${w} px: «¿Dónde vive?» empieza a ${top} px (debe ser antes de ${MAX_TOP})`);

  // El mensaje: dos oraciones con los números de las estaciones.
  const lead = plain(await p.run(`document.getElementById("lv-lead").textContent`));
  const counts = await p.run(`(() => {
    const live = state.data.rain_now.filter((r) => typeof r.last_hour_mm === "number" && r.time_local && !isStale(r.time_local, state.data));
    const wet = live.filter((r) => r.last_hour_mm > 0).sort((a, b) => b.last_hour_mm - a.last_hour_mm);
    return { live: live.length, wet: wet.length, top: wet[0] ? [wet[0].name, wet[0].last_hour_mm] : null, stale: state.data.rain_now.filter((r) => !live.includes(r)).map((r) => r.code) };
  })()`);
  const m = /llovió en (\d+) de las (\d+) estaciones que miden cada hora; lo más fuerte, ([\d,]+) mm en ([^(]+) \(/.exec(lead);
  if (counts.wet) {
    if (!m) fail(`${w} px: el mensaje no dice la lluvia de la última hora: «${lead}»`);
    else if (+m[1] !== counts.wet || +m[2] !== counts.live || !counts.top[0].startsWith(m[4].trim()) || m[3] !== counts.top[1].toFixed(1).replace(".", ","))
      fail(`${w} px: el mensaje no coincide con las estaciones (${m.slice(1).join(" · ")} / ${JSON.stringify(counts)})`);
  }
  if (/rige hasta/.test(lead) || /donde más llovió/.test(lead)) fail(`${w} px: el mensaje todavía dice «rige hasta» o «donde más llovió»`);
  if (w === 1366) console.log(`  mensaje: ${lead}`);
  const sub = plain(await p.run(`document.getElementById("lv-rain-sub").textContent`));
  if (!sub.includes(`en ${counts.live} estaciones`)) fail(`${w} px: la línea de la lista no dice ${counts.live} estaciones: «${sub}»`);
  const keys = plain(await p.run(`document.getElementById("lv-keys").textContent`));
  if (!/rige hasta el/.test(keys) && /rige hasta/.test(lead)) fail(`${w} px: «rige hasta» no está en la leyenda`);

  // La lista: última hora por defecto; los valores de cada fila contra la ficha.
  const tabs = await p.run(`[...document.querySelectorAll("[data-lv-mode]")].map((b) => b.textContent + ":" + b.getAttribute("aria-pressed")).join(" ")`);
  if (tabs !== "Última hora:true 24 horas:false Ayer:false") fail(`${w} px: pestañas: ${tabs}`);
  const listRows = async () => p.run(`[...document.querySelectorAll("#lv-rain li[data-ubigeo]")].map((li) => [li.dataset.ubigeo, li.querySelector(".lv-v").textContent.replace(/[\\u00a0\\u202f]/g, " ")])`);
  const h1 = await listRows();
  const titles = [await p.run(`document.getElementById("h-lv-rain").textContent`)];
  await p.run(`document.querySelector('[data-lv-mode="h24"]').click()`);
  await sleep(100);
  const h24 = await listRows();
  titles.push(await p.run(`document.getElementById("h-lv-rain").textContent`));
  await p.run(`document.querySelector('[data-lv-mode="day"]').click()`);
  await sleep(100);
  titles.push(await p.run(`document.getElementById("h-lv-rain").textContent`));
  const dayLead = plain(await p.run(`(document.querySelector("#lv-rain .lv-daylead") || {}).textContent || ""`));
  if (!/donde más llovió|no llovió en ninguna/.test(dayLead)) fail(`${w} px: la pestaña Ayer no dice dónde llovió más: «${dayLead}»`);
  if (titles[0] !== "Dónde llovió en la última hora" || titles[1] !== "Dónde llovió en las últimas 24 horas" || !/^Dónde llovió (ayer|el)/.test(titles[2])) fail(`${w} px: títulos de la lista: ${titles.join(" | ")}`);
  const gap = plain(await p.run(`document.querySelector('[data-lv-mode="h1"]').click(), (document.querySelector("#lv-rain .lv-gap") || {}).textContent || ""`));
  const stale = counts.stale;
  const dryText = plain(await p.run(`[...document.querySelectorAll("#lv-rain .lv-dry")].map((x) => x.textContent).join(" | ")`));
  if (w === 1366) console.log(`  lista: ${h1.length} distritos con lluvia en la última hora, ${h24.length} en 24 horas; ${gap.split(".")[0]}`);

  // Los 65 distritos: la línea «Ahora».
  const districts = await p.run(`Object.keys(lv.byUbigeo)`);
  if (districts.length !== 65) fail(`${w} px: ${districts.length} distritos`);
  const byH1 = Object.fromEntries(h1), byH24 = Object.fromEntries(h24);
  let checked = 0;
  for (const u of districts) {
    const f = await p.run(`selectDistrict("${u}", true), (() => {
      const box = document.querySelector("#lv-place .lv-ahora");
      const t = box ? box.textContent.replace(/[\\u00a0\\u202f]/g, " ") : "";
      const h = hourlyOf(lv.byUbigeo["${u}"], state.data);
      return { name: lv.byUbigeo["${u}"].name, t, own: h.own.map((r) => r.code), live: h.live.map((r) => [r.code, r.last_hour_mm, r.sum_24h_mm]) };
    })()`);
    if (!f.t) { fail(`${w} px: ${f.name} sin la línea «Ahora»`); continue; }
    if (!/^Ahora · (dato|sin dato reciente)/.test(f.t)) fail(`${w} px: ${f.name}: la línea no empieza con «Ahora · dato…»: «${f.t.slice(0, 60)}»`);
    if (f.own.length && f.live.length && !/dentro del distrito|la mayor del distrito|sus \d+ estaciones/.test(f.t)) fail(`${w} px: ${f.name}: con estación propia y no lo dice: «${f.t}»`);
    if (!f.own.length && !/ km/.test(f.t) && !/no tienen dato reciente/.test(f.t)) {
      // Sin estación de ningún tipo: la más cercana va arriba («La más cercana es …, a N km»).
      const above = plain(await p.run(`(document.querySelector("#lv-place .lv-near") || {}).textContent || ""`));
      if (!/ km/.test(above)) fail(`${w} px: ${f.name}: sin estación propia y sin los km de la más cercana: «${f.t}»`);
    }
    // Una estación sin dato reciente no sale como «no llovió».
    if (f.own.length && !f.live.length && /No llovió/.test(f.t.split("·")[1] || "")) fail(`${w} px: ${f.name}: sin dato reciente y dice «No llovió»`);
    if (f.own.some((c) => stale.includes(c)) && !/Sin dato reciente/.test(f.t)) fail(`${w} px: ${f.name}: tiene una estación sin dato reciente y no lo dice`);
    // La ficha y la lista: la misma lluvia de la última hora y de 24 horas.
    if (f.live.length) {
      const maxH1 = Math.max(...f.live.map((x) => x[1]));
      const maxH24 = Math.max(...f.live.map((x) => x[2] ?? 0));
      const fmt = (v) => `${v.toFixed(1).replace(".", ",")} mm`;
      if (maxH1 > 0 && byH1[u] !== fmt(maxH1)) fail(`${w} px: ${f.name}: lista ${byH1[u]} y estaciones ${fmt(maxH1)} (última hora)`);
      if (maxH1 > 0 && !f.t.includes(`${fmt(maxH1)} en la última hora`)) fail(`${w} px: ${f.name}: la ficha no dice ${fmt(maxH1)} en la última hora`);
      if (maxH24 > 0 && byH24[u] !== fmt(maxH24)) fail(`${w} px: ${f.name}: lista ${byH24[u]} y estaciones ${fmt(maxH24)} (24 horas)`);
      if (maxH24 > 0 && !f.t.includes(fmt(maxH24))) fail(`${w} px: ${f.name}: la ficha no dice ${fmt(maxH24)} en 24 horas`);
      if (!(maxH1 > 0) && byH1[u]) fail(`${w} px: ${f.name}: no llovió y está en la lista de la última hora`);
      if (!(maxH1 > 0) && !dryText.includes(f.name)) fail(`${w} px: ${f.name}: no llovió y no está en «No llovió…»`);
    } else if (f.own.length && !dryText.includes(f.name)) fail(`${w} px: ${f.name}: sin dato reciente y no está en la lista`);
    checked++;
  }
  console.log(`  ${checked} fichas con «Ahora»`);

  // Sin desbordes a 390 px.
  const over = await p.run(`(() => { const out = []; const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw) out.push("página " + document.documentElement.scrollWidth);
    for (const el of document.querySelectorAll("main *")) { const r = el.getBoundingClientRect(); if (r.width && r.right > vw + 1 && !el.closest("details:not([open])")) out.push(el.tagName + "." + el.className + " " + Math.round(r.right)); }
    return out.slice(0, 5); })()`);
  if (over.length) fail(`${w} px: desbordes: ${over.join(", ")}`);

  // El recuadro del mapa al pasar el cursor (solo en la computadora).
  if (!mobile) {
    await p.run(`document.getElementById("lv-map").scrollIntoView()`);
    const pt = await p.run(`(() => { const el = document.querySelector('#lv-map path[data-ubigeo="200104"]'); const r = el.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
    await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt[0], y: pt[1] });
    await sleep(150);
    const tip = await p.run(`(() => { const t = document.getElementById("lv-tip"); return { shown: !t.hidden, text: t.textContent, hover: document.querySelector("#lv-map .lv-hover").getAttribute("d").length > 10, titles: document.querySelectorAll("#lv-map title").length, aria: document.querySelector('#lv-map path[data-ubigeo="200104"]').getAttribute("aria-label") }; })()`);
    if (!tip.shown || !/Castillaprovincia de Piura/.test(tip.text) || !tip.hover || tip.titles || !/^Castilla: /.test(tip.aria)) fail(`recuadro del mapa: ${JSON.stringify(tip)}`);
    else console.log(`  recuadro: ${tip.text}`);
  } else {
    await p.run(`document.querySelector('#lv-map path[data-ubigeo="200104"]').dispatchEvent(new MouseEvent("click", { bubbles: true }))`);
    await sleep(100);
    const info = await p.run(`(() => { const a = document.querySelector("#lv-info a.lv-up"); return a ? [a.textContent, getComputedStyle(a).display] : null; })()`);
    if (!info || info[0] !== "Ver su ficha" || info[1] === "none") fail(`celular: la línea del mapa sin «Ver su ficha»: ${JSON.stringify(info)}`);
    // Revisión de D86: con otro distrito guardado por Mi zona, «Ver su ficha» sube a la ficha del distrito tocado.
    await p.run(`localStorage.setItem("observatorio-piura:mi-zona", JSON.stringify({ distrito: "200101" })), document.querySelector("#lv-info a.lv-up").click()`);
    await sleep(400);
    const after = await p.run(`[lv.ubigeo, location.hash]`);
    if (after[0] !== "200104" || after[1] !== "#distrito=200104") fail(`celular: «Ver su ficha» cambió el distrito: ${after.join(" ")}`);
    await p.run(`localStorage.clear()`);
  }

  // La portada lleva a la lista.
  await open(p, w, h, mobile, "#lv-lista");
  const listTop = await p.run(`Math.round(document.getElementById("lv-lista").getBoundingClientRect().top)`);
  if (Math.abs(listTop) > 40) fail(`${w} px: lluvia.html#lv-lista no lleva a la lista (queda a ${listTop} px)`);

  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    for (const u of SHOT_IDS) {
      await open(p, w, h, mobile, `#distrito=${u}`);
      const name = await p.run(`lv.byUbigeo["${u}"].name`);
      const box = await p.run(`(() => { const r = document.getElementById("lv-find").getBoundingClientRect(); return { y: Math.max(0, r.top + scrollY - 8), h: r.height + 16 }; })()`);
      const shot = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: box.y, width: w, height: Math.min(box.h, 2400), scale: 1 } });
      const file = join(SHOTS, `${w}-${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "-").toLowerCase()}.png`);
      writeFileSync(file, Buffer.from(shot.result.data, "base64"));
    }
    // La parte de arriba de la página y la lista, para ver el orden.
    await open(p, w, h, mobile);
    const top0 = await p.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(SHOTS, `${w}-arriba.png`), Buffer.from(top0.result.data, "base64"));
    const reg = await p.run(`(() => { const r = document.querySelector(".lv-region").getBoundingClientRect(); return { y: r.top + scrollY, h: r.height }; })()`);
    const regShot = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: reg.y, width: w, height: Math.min(reg.h, 3000), scale: 1 } });
    writeFileSync(join(SHOTS, `${w}-mapa-y-lista.png`), Buffer.from(regShot.result.data, "base64"));
  }

  if (p.errors.length) fail(`${w} px: errores de JavaScript: ${p.errors.join(" | ")}`);
  await p.close();
}

chrome.kill();
await sleep(300);
try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltarla */ }
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
