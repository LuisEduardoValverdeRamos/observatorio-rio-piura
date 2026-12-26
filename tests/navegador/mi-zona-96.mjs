// D96: los textos de Mi zona en un navegador de verdad (Chrome sin ventana), a 390 y a 1366 px de ancho, con los datos del
// sitio y con un escenario fijo (latest.json cambiado con Fetch: el río en la ciudad normal y subiendo, Puente Ñácara en
// amarillo con su ventana de llegada a la ciudad, Tambogrande retirada por SENAMHI y Puente Simón Rodríguez en rojo). En
// la ficha: el veredicto en tres oraciones como máximo y sin cifras de caudal, porcentaje ni umbral; el orden de las filas
// (sin estación de río, el río al final); la fila del río con sus etiquetas (Ahora primero, Estación al final), 14 px con
// 20 px de interlínea, sin viñetas y la etiqueta en peso 600; con ventana de llegada, «Llegada:» y «Cómo se estima la
// llegada» cerrado, con la base solo dentro; el aviso del Bajo Piura justo debajo del veredicto y antes de las filas; la
// estación retirada fuera del recuadro de estaciones sin dato; la nota fija de quebradas, plegada. En el tablero: la
// oración antes del buscador, las ocho provincias y todos los distritos del mapa con enlace. Sin errores de JavaScript.
// Con CAPTURAS=<carpeta>, guarda la ficha de La Legua, Tambogrande, Paita y Sullana con los datos del sitio. No corre con
// `node --test` (necesita Chrome y el sitio servido):
//
//   python -m pipeline.build_site --out <carpeta>
//   python -m http.server 8791 --bind 127.0.0.1 -d <carpeta>
//   node tests/navegador/mi-zona-96.mjs http://127.0.0.1:8791/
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
// Las cuatro de las capturas y más: Catacaos (Bajo Piura, distrito), Chulucanas (tres estaciones aguas arriba) y, con los
// 65 distritos (D95), Pariñas (sin estación de río) y San Juan de Bigote (la estación está en el distrito).
const IDS = ["la-legua", "tambogrande", "paita", "sullana", "catacaos", "chulucanas", "parinas", "san-juan-de-bigote"].filter((id) => PLACES.some((p) => p.id === id));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "mz96_"));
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

// Escenario fijo, a la hora del reloj: la ciudad normal y subiendo; Ñácara en amarillo y subiendo, con la ventana de
// llegada a la ciudad de dentro de 8 a 34 horas; Tambogrande retirada; Simón Rodríguez en rojo y subiendo.
const ISO = (ms) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 16) + ":00-05:00";
function fixed(data) {
  const now = Math.floor(Date.now() / 3600e3) * 3600e3;
  const t = ISO(now - 20 * 60e3);
  const s = (code) => data.stations.find((x) => x.code === code);
  const city = s("210503");
  if (city) Object.assign(city, { status: "normal", value: 700, quality: "ok", time_local: t, next_threshold: "yellow", pct_next: 78, flat_hours: 0, trend: { ...(city.trend || {}), label: "subiendo" } });
  const nacara = s("47E0415A");
  if (nacara) {
    Object.assign(nacara, { status: "amarillo", value: 700, quality: "ok", gone_since: null, time_local: t, flat_hours: 0, trend: { ...(nacara.trend || {}), label: "subiendo" } });
    if (!nacara.thresholds || typeof nacara.thresholds.yellow !== "number") nacara.thresholds = { yellow: 500, orange: 800, red: 1100 };
    for (const l of nacara.downstream || []) if (l.to_code === "210503") Object.assign(l, { eta_from_local: ISO(now + 8 * 3600e3), eta_to_local: ISO(now + 34 * 3600e3) });
  }
  const tg = s("47E0522C");
  if (tg) Object.assign(tg, { value: null, time_local: null, quality: "missing", status: null, peak_72h: null, gone_since: tg.gone_since || "2026-12-23T17:43:00Z", pechp_ref: null, trend: { label: null } });
  const am = s("47E0B1DE");
  if (am) Object.assign(am, { status: "rojo", value: 1700, quality: "ok", time_local: t, flat_hours: 0, trend: { ...(am.trend || {}), label: "subiendo" } });
  data.generated_at_utc = new Date(now - 10 * 60e3).toISOString();
}

async function waitPlace(p) {
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("mz-body").hidden && !document.getElementById("mz-sema").hidden && !!document.querySelector("#mz-map svg")`)) return true; } catch (_) { /* cargando */ }
  }
  return false;
}
async function waitBoard(p) {
  for (let i = 0; i < 100; i++) {
    await sleep(150);
    try { if (await p.run(`!document.getElementById("mz-find").hidden && document.querySelectorAll("#mz-list li").length > 0 && !!document.querySelector("#mz-dmap svg")`)) return true; } catch (_) { /* cargando */ }
  }
  return false;
}

// Lo que se mide en la ficha.
const MEASURE = `(() => {
  const v = document.getElementById("mz-verdict");
  const sema = document.getElementById("mz-sema");
  const rows = [...sema.querySelectorAll(".mz-srow")];
  const river = rows.find((r) => /^El río/.test(r.querySelector(".mz-stitle").textContent));
  const ul = river && river.querySelector(".mz-notes");
  const cs = ul && getComputedStyle(ul);
  const lab = ul && ul.querySelector(".mz-lab");
  const lis = ul ? [...ul.children] : [];
  const basis = river && river.querySelector("details.mz-basis");
  const bases = state.data.stations.flatMap((s) => (s.downstream || []).map((l) => l.basis).filter(Boolean));
  const view = sema.cloneNode(true);
  view.querySelectorAll("details").forEach((d) => d.remove());
  const timing = document.getElementById("mz-timing");
  const tb = timing.getBoundingClientRect(), vb = v.getBoundingClientRect(), sb = sema.getBoundingClientRect();
  const stale = document.getElementById("stale-st");
  const qrow = rows.find((r) => /^Quebradas/.test(r.querySelector(".mz-stitle").textContent));
  const fold = qrow && qrow.querySelector("details.mz-fold");
  return {
    verdict: v.textContent.replace(/\\s+/g, " ").trim(),
    titles: rows.map((r) => r.querySelector(".mz-stitle").textContent.trim()),
    labels: lis.map((li) => li.querySelector(".mz-lab").textContent),
    lines: lis.map((li) => li.textContent.replace(/\\s+/g, " ").trim()),
    style: cs ? { size: cs.fontSize, lh: cs.lineHeight, bullets: cs.listStyleType, pad: cs.paddingLeft, weight: getComputedStyle(lab).fontWeight } : null,
    basis: basis ? { open: basis.open, summary: basis.querySelector("summary").textContent.trim() } : null,
    leak: bases.filter((b) => view.textContent.includes(b) || v.textContent.includes(b)),
    timing: !timing.hidden && tb.height > 0 ? { belowVerdict: tb.top >= vb.bottom - 1, aboveRows: tb.bottom <= sb.top + 1 } : null,
    stale: stale.hidden ? "" : stale.textContent,
    qfold: fold ? { open: fold.open, summary: fold.querySelector("summary").textContent.trim() } : null,
    chartCard: document.getElementById("mz-rio-card").getBoundingClientRect().height > 0,
    week: document.getElementById("mz-7d").textContent.trim(),
  };
})()`;

// Oraciones: cortes en «. » seguido de mayúscula, sin contar «N.° », «Pte. » ni «Int. ».
const sentences = (t) => t.replace(/N\.°/g, "N°").replace(/\b(Pte|Int)\. /g, "$1 ").split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ¿])/).filter(Boolean);
const FIGURES = /m³\/s|\d\s?m\b|%|umbral/;

async function checkPlace(p, id, label, scenario) {
  const pl = PLACES.find((x) => x.id === id);
  await p.send("Page.navigate", { url: `${BASE}mi-zona.html#lugar=${id}` });
  await sleep(500);
  if (!(await waitPlace(p))) { fail(`${label}: ${id} no cargó`); return; }
  await sleep(300);
  const m = await p.run(MEASURE);
  console.log(`  ${id}: ${m.verdict}`);
  const n = sentences(m.verdict).length;
  if (n > 3) fail(`${label}: ${id}: ${n} oraciones en el veredicto`);
  if (FIGURES.test(m.verdict)) fail(`${label}: ${id}: cifras de las filas en el veredicto: ${m.verdict}`);
  const riverAt = m.titles.findIndex((t) => /^El río/.test(t));
  if (!pl.river_station && riverAt !== m.titles.length - 1) fail(`${label}: ${id}: sin estación, el río no va al final (${m.titles.join(" | ")})`);
  if (pl.river_station && riverAt !== 0) fail(`${label}: ${id}: el río no va primero (${m.titles.join(" | ")})`);
  if (pl.river_station && m.labels.length) {
    const okOrder = m.labels[0] === "Ahora:" && m.labels[m.labels.length - 1] === "Estación:"
      && m.labels.every((l) => ["Ahora:", "Aguas arriba:", "Llegada:", "Estación:"].includes(l))
      && (!(pl.upstream || []).length || m.labels.includes("Aguas arriba:"));
    if (!okOrder) fail(`${label}: ${id}: etiquetas de la fila del río: ${m.labels.join(" ")}`);
    if (!m.style || m.style.size !== "14px" || m.style.lh !== "20px" || m.style.bullets !== "none" || m.style.pad !== "0px" || m.style.weight !== "600") fail(`${label}: ${id}: estilo ${JSON.stringify(m.style)}`);
    for (const l of m.lines) console.log(`    ${l}`);
  } else if (pl.river_station) fail(`${label}: ${id}: la fila del río sin etiquetas`);
  if (m.labels.includes("Llegada:") && m.lines.some((l) => /^Llegada: a la ciudad, /.test(l)) && (!m.basis || m.basis.open || m.basis.summary !== "Cómo se estima la llegada")) {
    fail(`${label}: ${id}: con ventana de llegada y sin «Cómo se estima la llegada» cerrado`);
  }
  if (m.leak.length) fail(`${label}: ${id}: la base de la llegada fuera del plegable`);
  const lower = pl.impacts_anchor === "impactos.html#bajo-piura";
  if (lower && (!m.timing || !m.timing.belowVerdict || !m.timing.aboveRows)) fail(`${label}: ${id}: el aviso del Bajo Piura no va entre el veredicto y las filas (${JSON.stringify(m.timing)})`);
  if (!lower && m.timing) fail(`${label}: ${id}: el aviso del Bajo Piura sale`);
  if (/Tambogrande/.test(m.stale) && /retiró/.test(m.stale)) fail(`${label}: ${id}: Tambogrande en el recuadro de estaciones sin dato`);
  if ((pl.upstream || []).includes("47E0522C") && scenario && !m.lines.some((l) => /^Aguas arriba: .*Tambogrande, sin dato: SENAMHI la retiró/.test(l))) fail(`${label}: ${id}: Tambogrande no va en «Aguas arriba»`);
  if (m.qfold && (m.qfold.open || m.qfold.summary !== "Por qué el aviso casi nunca marca el Bajo Piura")) fail(`${label}: ${id}: plegable de quebradas ${JSON.stringify(m.qfold)}`);
  // Sin estación de río, sin la tarjeta del gráfico del río; sin estaciones de lluvia diaria, lo dice la de 7 días.
  if (m.chartCard !== !!pl.river_station) fail(`${label}: ${id}: la tarjeta del río ${m.chartCard ? "sale" : "no sale"}`);
  if (!(pl.rain_stations || []).some((s) => s.network === "diaria") && m.week !== `El observatorio no tiene estaciones de lluvia diaria para ${pl.name}.`) fail(`${label}: ${id}: 7 días: ${m.week}`);
  // Con el mapa de distritos, la estación de Hacienda Barrios («Río Bigote (Morropón)») está en San Juan de Bigote.
  if (id === "san-juan-de-bigote" && !m.lines.includes("Estación: La estación está en San Juan de Bigote.")) fail(`${label}: ${id}: ${m.lines.join(" | ")}`);
  if (scenario && id === "la-legua" && !/^El río Piura está normal en la ciudad, pero sube\. Aguas arriba, Puente Ñácara está en amarillo: esa agua llegaría a la ciudad /.test(m.verdict)) {
    fail(`${label}: La Legua: ${m.verdict}`);
  }
}

// La ficha, de arriba hasta las filas y los botones (con «Cómo se estima la llegada» cerrado).
async function shotPlace(p, file) {
  const r = await p.run(`(() => { const a = document.getElementById("mz-name").getBoundingClientRect(); const b = document.getElementById("mz-actions").getBoundingClientRect();
    return { x: 0, y: Math.max(0, a.top + scrollY - 56), width: document.documentElement.clientWidth, height: b.bottom - a.top + 72 }; })()`);
  const s = await p.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...r, scale: 1 } });
  writeFileSync(join(SHOTS, file), Buffer.from(s.result.data, "base64"));
}

try {
  await json("/json/version");
  for (const [label, change] of [["datos del sitio", null], ["escenario fijo", fixed]]) {
    for (const [w, h, mobile] of WIDTHS) {
      const at = `${label}, ${w} px`;
      console.log(`— ${at}`);
      const p = await page(change);
      await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
      // El tablero.
      await p.send("Page.navigate", { url: `${BASE}mi-zona.html` });
      await sleep(400);
      if (!(await waitBoard(p))) fail(`${at}: el tablero no cargó`);
      const b = await p.run(`(() => {
        const lead = document.getElementById("mz-lead"), form = document.getElementById("mz-form");
        const paths = [...document.querySelectorAll("#mz-dmap path.mz-dd")];
        return { lead: lead.textContent, before: lead.getBoundingClientRect().bottom <= form.getBoundingClientRect().top + 1, msg: !!document.getElementById("mz-find-msg"),
          provs: [...document.querySelectorAll("#mz-provs [data-prov]")].map((x) => x.textContent), paths: paths.length,
          linked: paths.filter((x) => x.parentElement.tagName.toLowerCase() === "a" && x.parentElement.getAttribute("href")).length };
      })()`);
      if (b.lead !== "Elija su distrito o centro poblado y vea cómo están ahí el río, la lluvia y las quebradas." || !b.before || b.msg) fail(`${at}: la oración del tablero: ${JSON.stringify(b)}`);
      const want = ["Todas", "Ayabaca", "Huancabamba", "Morropón", "Paita", "Piura", "Sechura", "Sullana", "Talara"];
      if (JSON.stringify(b.provs) !== JSON.stringify(want)) fail(`${at}: provincias: ${b.provs.join(", ")}`);
      if (b.paths !== 65 || b.linked !== b.paths) fail(`${at}: ${b.linked} de ${b.paths} distritos del mapa con enlace`);
      console.log(`  tablero: ${b.provs.length - 1} provincias; ${b.linked} de ${b.paths} distritos con enlace`);
      for (const id of IDS) {
        p.errors.length = 0;
        await checkPlace(p, id, at, !!change);
        if (SHOTS && !change && ["la-legua", "tambogrande", "paita", "sullana"].includes(id)) {
          mkdirSync(SHOTS, { recursive: true });
          await shotPlace(p, `${w}-${id}.png`);
        }
        if (p.errors.length) fail(`${at}: ${id}: errores de JavaScript: ${p.errors.join(" | ")}`);
      }
      if (SHOTS && !change) {
        // La Legua con «Cómo se estima la llegada» abierto, si lo tiene, y el tablero.
        await p.send("Page.navigate", { url: `${BASE}mi-zona.html#lugar=la-legua` });
        await sleep(400);
        await waitPlace(p);
        if (await p.run(`!!document.querySelector("details.mz-basis")`)) {
          await p.run(`document.querySelector("details.mz-basis").open = true`);
          await sleep(200);
          await shotPlace(p, `${w}-la-legua-llegada-abierta.png`);
        }
        await p.send("Page.navigate", { url: `${BASE}mi-zona.html` });
        await sleep(400);
        await waitBoard(p);
        const s = await p.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(SHOTS, `${w}-tablero.png`), Buffer.from(s.result.data, "base64"));
      }
      await p.close();
    }
  }
} finally {
  chrome.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* Chrome puede tardar en soltar la carpeta */ }
}
console.log(fails.length ? `${fails.length} fallas` : "Sin fallas");
process.exit(fails.length ? 1 : 0);
