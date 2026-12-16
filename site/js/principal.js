"use strict";

// Portada (D51): mapa a pantalla completa con un panel a la izquierda (escritorio) o una hoja inferior
// (celular). Usa las reglas y el formato de comun.js. El mapa empieza como un dibujo liviano (SVG del
// armado, analysis/mapa/build_map.py); después, si la conexión lo permite, se cambia por MapLibre
// (mapa-interactivo.js) con los mismos puntos y rótulos en HTML.

const DESK = matchMedia("(min-width: 900px)");
const HOVER = matchMedia("(hover: hover)");
const COARSE = matchMedia("(pointer: coarse)");
// Menos de 600 px: el mapa interactivo no se carga solo por la conexión; se carga al tocar el mapa.
const NARROW = matchMedia("(max-width: 599px)");
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)");
const UPLOT_JS = "vendor/uplot-1.6.31/uPlot.iife.min.js";
const UPLOT_CSS = "vendor/uplot-1.6.31/uPlot.min.css";
// uPlot multiplica por la densidad de la pantalla el tamaño de letra de los ejes: va en px CSS, sin escalar.
const AXIS_FONT = `12px Inter, "Segoe UI", system-ui, sans-serif`;
const ML_JS = "js/mapa-interactivo.js";
const IMPACTS_URL = "data/impactos.json";
const DETAIL_KEY = "observatorio-piura:mapa-detallado";
const ML_KEY = "observatorio-piura:mapa-interactivo";
// Capa «Quebradas» del mapa (D59): apagada hasta que el usuario la encienda; la elección se recuerda.
const RAVINES_KEY = "observatorio-piura:capa-quebradas";
// Capa «Lluvia: aviso por distrito» (D62): apagada hasta que el usuario la encienda; la elección se recuerda. La
// geometría de los distritos se pide solo al encenderla.
const DISTRICTS_KEY = "observatorio-piura:capa-distritos";
const DISTRICTS_URL = "geo/distritos.json";
const SVG_NS = "http://www.w3.org/2000/svg";
const LEGEND_KEY = "observatorio-piura:leyenda";
// Alamor queda casi encima de La Ardilla (confluencia): se corre unos píxeles para poder tocarlo.
const NUDGE = { "47E0D438": [-12, -9] };
// Estaciones principales del río Piura (Ñácara, Tambogrande y Eguiguren): punto mayor en el mapa.
const MAIN = new Set([...UPSTREAM, CITY]);
// Nombres de las estaciones en el mapa: desde este zoom (el de MapLibre; el mapa liviano usa su equivalente).
const NAME_ZOOM = 9;
const TONE = { normal: "n", amarillo: "a", naranja: "o", rojo: "r", none: "x" };
const KIND = { record: "Máximo registrado", impact: "Qué pasó", nodamage: "Sin desborde", reference: "Referencia" };
const CONF = { documented: "documentado", press: "versión de prensa", testimony: "testimonio o crónica", estimate: "estimación" };

Object.assign(state, {
  view: "summary", code: null, pushed: false, origin: null, first: true,
  mode: "72", crests: false, area: null, season: null, seasonFailed: false,
  impacts: null, impactsFailed: false, plot: null, plotWatch: null,
});

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.onload = resolve;
    el.onerror = () => reject(new Error("No se pudo cargar " + src));
    document.head.appendChild(el);
  });
}

function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const el = document.createElement("link");
  el.rel = "stylesheet";
  el.href = href;
  document.head.appendChild(el);
}

function cssVar(name, el = document.documentElement) {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

function stationByCode(code) {
  return state.data ? state.data.stations.find((s) => s.code === code) : null;
}

// ---------- Hoja inferior (celular): asomada, media o completa ----------

const sheet = {
  pos: "half",
  order: ["peek", "half", "full"],
  heights() {
    const h = $("app").clientHeight;
    const half = Math.round(h * 0.5);
    return { peek: Math.min(176, Math.round(h * 0.4)), half, full: Math.max(h - 160, half + 48) };
  },
  set(pos) {
    this.pos = pos;
    if (DESK.matches) return;
    $("app").style.setProperty("--sheet-h", `${this.heights()[pos]}px`);
    const i = this.order.indexOf(pos);
    $("sheet-handle").setAttribute("aria-label", i < 2 ? "Mostrar más del panel" : "Mostrar menos del panel");
    $("panel").dataset.sheet = pos;
    $("app").dataset.sheet = pos;
  },
  step(dir) {
    const i = this.order.indexOf(this.pos);
    this.set(this.order[Math.max(0, Math.min(2, i + dir))]);
  },
  init() {
    const bar = $("sheet-bar"), panel = $("panel"), handle = $("sheet-handle");
    let start = null;
    bar.addEventListener("pointerdown", (ev) => {
      if (DESK.matches) return;
      start = { y: ev.clientY, h: panel.getBoundingClientRect().height, t: performance.now(), moved: false };
      bar.setPointerCapture(ev.pointerId);
      panel.classList.add("dragging");
    });
    bar.addEventListener("pointermove", (ev) => {
      if (!start) return;
      const dy = ev.clientY - start.y;
      if (Math.abs(dy) > 4) start.moved = true;
      const hs = this.heights();
      const h = Math.max(hs.peek - 40, Math.min(hs.full + 24, start.h - dy));
      $("app").style.setProperty("--sheet-h", `${h}px`);
    });
    const end = (ev) => {
      if (!start) return;
      panel.classList.remove("dragging");
      const dy = ev.clientY - start.y;
      if (!start.moved) { start = null; return; }
      const speed = dy / Math.max(1, performance.now() - start.t);
      const h = start.h - dy;
      start = null;
      const hs = this.heights();
      let pos = this.order.reduce((best, p) => (Math.abs(hs[p] - h) < Math.abs(hs[best] - h) ? p : best), "half");
      if (Math.abs(speed) > 0.6) pos = this.order[Math.max(0, Math.min(2, this.order.indexOf(this.pos) + (speed < 0 ? 1 : -1)))];
      this.set(pos);
    };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
    // Con un toque o con el teclado: Enter sube un paso (y desde «completa» baja a «media»); flechas arriba y abajo.
    handle.addEventListener("click", () => this.set(this.pos === "full" ? "half" : this.order[this.order.indexOf(this.pos) + 1]));
    handle.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowUp") { ev.preventDefault(); this.step(1); }
      if (ev.key === "ArrowDown") { ev.preventDefault(); this.step(-1); }
      if (ev.key === "Home") { ev.preventDefault(); this.set("full"); }
      if (ev.key === "End") { ev.preventDefault(); this.set("peek"); }
    });
    this.set(this.pos);
  },
};

// ---------- Mapa ----------

const map = {
  engine: null,
  frame: null,      // proyección del dibujo: lon0, lat0, kx, ky
  info: null,       // encuadre, límites, rótulos y estaciones (JSON del armado)
  markers: new Map(),
  ravines: [],      // zonas del aviso de quebradas, si la capa está encendida: { el, lat, lon }
  ravineShapes: null, // contornos de las zonas grandes de quebradas para MapLibre (GeoJSON), si la capa está encendida
  // Capa de distritos (D62): geometría (geo/distritos.json), su descarga, el nivel de hoy por ubigeo, el GeoJSON para
  // MapLibre con ese nivel y el lugar de «Mi zona» de cada distrito.
  dist: { geo: null, loading: null, levels: {}, unknown: [], computed: false, shapes: null, places: null },
  onMap: [],        // estaciones dentro del mapa (updateMarkers), para la leyenda
  touched: false,
  ml: null,
  mlLoading: false,
  mlFailed: false,  // no hay WebGL o MapLibre no cargó: queda el mapa liviano
  started: false,   // afterFirstDraw ya corrió
  auto: false,      // MapLibre se carga solo (conexión 4G o elección guardada)
  offered: false,   // ya se decidió si se carga solo o se ofrece
  free: false,      // en pantallas angostas, el usuario tocó el mapa y no hay MapLibre: el liviano se mueve
};

// Posición en pantalla (píxeles dentro de #map) de un punto en longitud y latitud: la da el motor activo.
const toFrame = (lat, lon) => [(lon - map.frame.lon0) * map.frame.kx, (map.frame.lat0 - lat) * map.frame.ky];
const toGeo = (x, y) => [map.frame.lon0 + x / map.frame.kx, map.frame.lat0 - y / map.frame.ky];

// Visible del mapa: en el celular, lo que no tapa la hoja inferior (con la altura a la que va, aunque
// todavía se esté moviendo).
function visibleBox() {
  const r = $("map").getBoundingClientRect();
  const cover = DESK.matches ? 0 : Math.min(r.height - 80, sheet.heights()[sheet.pos]);
  return { w: r.width, h: r.height, vh: r.height - Math.max(0, cover) };
}

// Mapa liviano: el SVG del armado, con zoom y arrastre propios. Los trazos no cambian de grosor.
const svgEngine = {
  kind: "svg",
  cx: 0, cy: 0, s: 1, fitS: 1,
  // Encuadre de referencia: en el celular, con la hoja a media altura, aunque esté en otra posición.
  fit() {
    const [vx, vy, vw, vh] = map.info.view;
    const r = $("map").getBoundingClientRect();
    const avail = DESK.matches ? r.height : r.height - Math.min(r.height - 80, sheet.heights().half);
    this.s = this.fitS = Math.min(r.width / vw, avail / vh);
    this.cx = vx + vw / 2;
    this.cy = vy + vh / 2 + (r.height - avail) / 2 / this.s;
    this.apply();
  },
  // El centro puede salir del marco hasta media pantalla: así una estación del borde se puede llevar al
  // centro de la franja visible del celular.
  clamp() {
    const [bx, by, bw, bh] = map.info.bounds;
    this.s = Math.max(this.fitS * 0.7, Math.min(this.fitS * 10, this.s));
    const r = $("map").getBoundingClientRect();
    const mx = r.width / 2 / this.s, my = r.height / 2 / this.s;
    this.cx = Math.max(bx - mx, Math.min(bx + bw + mx, this.cx));
    this.cy = Math.max(by - my, Math.min(by + bh + my, this.cy));
  },
  apply() {
    this.clamp();
    const r = $("map").getBoundingClientRect();
    const svg = $("basemap");
    const w = r.width / this.s, h = r.height / this.s;
    svg.setAttribute("viewBox", `${(this.cx - w / 2).toFixed(2)} ${(this.cy - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
    // La franja rayada del Bajo Piura mide 26 px de ancho a cualquier zoom.
    const u = 1 / this.s;
    const pat = $("mb-hatch");
    pat.setAttribute("width", (7 * u).toFixed(3));
    pat.setAttribute("height", (7 * u).toFixed(3));
    const line = pat.querySelector("line");
    line.setAttribute("y2", (7 * u).toFixed(3));
    line.setAttribute("stroke-width", (1.6 * u).toFixed(3));
    svg.querySelector(".mb-band").setAttribute("stroke-width", (26 * u).toFixed(3));
    layoutOverlay();
  },
  project(lon, lat) {
    const [x, y] = toFrame(lat, lon);
    const r = $("map").getBoundingClientRect();
    return [r.width / 2 + (x - this.cx) * this.s, r.height / 2 + (y - this.cy) * this.s];
  },
  // Longitud y latitud de un punto de la pantalla (px dentro de #map): lo contrario de project.
  unproject(px, py) {
    const r = $("map").getBoundingClientRect();
    return toGeo(this.cx + (px - r.width / 2) / this.s, this.cy + (py - r.height / 2) / this.s);
  },
  zoomAt(factor, px, py) {
    const r = $("map").getBoundingClientRect();
    if (px === undefined) { px = r.width / 2; py = r.height / 2; }
    const fx = this.cx + (px - r.width / 2) / this.s, fy = this.cy + (py - r.height / 2) / this.s;
    this.s *= factor;
    this.clamp();
    this.cx = fx - (px - r.width / 2) / this.s;
    this.cy = fy - (py - r.height / 2) / this.s;
    this.apply();
  },
  // Los botones acercan y alejan alrededor del centro de lo visible (en el celular, sobre la hoja).
  zoomIn(box) { this.zoomAt(1.5, box.w / 2, box.vh / 2); },
  zoomOut(box) { this.zoomAt(1 / 1.5, box.w / 2, box.vh / 2); },
  // Lleva el punto al centro de lo visible (en el celular, la franja de mapa sobre la hoja).
  centerOn(lon, lat) {
    const box = visibleBox();
    const [x, y] = toFrame(lat, lon);
    this.cx = x;
    this.cy = y + (box.h / 2 - box.vh / 2) / this.s;
    this.apply();
  },
  // Zoom equivalente en MapLibre: a zoom z, el mundo mide 512·2^z píxeles de ancho (360 grados de longitud).
  zoom() { return Math.log2((this.s * map.frame.kx * 360) / 512); },
  // Centro y zoom equivalentes en MapLibre, para que el cambio de mapa no mueva nada.
  view() {
    return { center: toGeo(this.cx, this.cy), zoom: this.zoom() };
  },
  resize() { if (map.touched) this.apply(); else this.fit(); },
};

// Lo que está sobre el mapa y no es el mapa: puntos, botones, leyenda, atribución y ficha.
const onControl = (t) => t.closest(".mk, .ctl, .legend-box, .attr, .ml-activate, .tip-card");

// En pantallas de menos de 600 px el mapa liviano queda quieto, con sus puntos, hasta que el usuario lo toca.
function mapStill() {
  return NARROW.matches && !map.ml && !map.free;
}

// Arrastre, rueda y pellizco sobre el mapa liviano. Los botones de las estaciones no arrastran.
function setupSvgGestures() {
  const el = $("map");
  const pts = new Map();
  let last = null;
  const skip = (t) => mapStill() || onControl(t);
  el.addEventListener("pointerdown", (ev) => {
    if (map.engine !== svgEngine || skip(ev.target)) return;
    el.setPointerCapture(ev.pointerId);
    pts.set(ev.pointerId, [ev.clientX, ev.clientY]);
    last = null;
  });
  el.addEventListener("pointermove", (ev) => {
    if (map.engine !== svgEngine || !pts.has(ev.pointerId)) return;
    const prev = pts.get(ev.pointerId);
    pts.set(ev.pointerId, [ev.clientX, ev.clientY]);
    map.touched = true;
    if (pts.size === 1) {
      svgEngine.cx -= (ev.clientX - prev[0]) / svgEngine.s;
      svgEngine.cy -= (ev.clientY - prev[1]) / svgEngine.s;
      svgEngine.apply();
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const r = el.getBoundingClientRect();
      if (last) svgEngine.zoomAt(dist / last, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      last = dist;
    }
  });
  const up = (ev) => { pts.delete(ev.pointerId); last = null; };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", (ev) => {
    if (map.engine !== svgEngine || skip(ev.target)) return;
    ev.preventDefault();
    map.touched = true;
    const r = el.getBoundingClientRect();
    svgEngine.zoomAt(Math.pow(1.0015, -ev.deltaY), ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });
  el.addEventListener("dblclick", (ev) => {
    if (map.engine !== svgEngine || skip(ev.target)) return;
    map.touched = true;
    const r = el.getBoundingClientRect();
    svgEngine.zoomAt(1.6, ev.clientX - r.left, ev.clientY - r.top);
  });
}

// Rótulos de pueblos, zonas y ríos, en HTML: se leen nítidos a cualquier zoom.
function buildLabels() {
  const layer = $("overlay");
  map.labels = map.info.labels.map(([lat, lon, text, cls, dx, dy, anchor]) => {
    const el = document.createElement("span");
    el.className = `lb ${cls}`;
    el.textContent = text;
    el.setAttribute("aria-hidden", "true");
    layer.appendChild(el);
    let dot = null;
    if (cls === "lb-town") {
      dot = document.createElement("span");
      dot.className = "lb lb-dot";
      dot.setAttribute("aria-hidden", "true");
      layer.appendChild(dot);
    }
    const k = anchor === "middle" ? 0.5 : anchor === "end" ? 1 : 0;
    return { lat, lon, el, dot, dx, dy, k, ax: `${-k * 100}%`, text: plain(text) };
  });
}

// Ancho de un rótulo en pantalla, medido una vez (y otra vez cuando llega la letra Inter).
const labelWidths = new Map();
function labelWidth(el) {
  if (!labelWidths.has(el)) labelWidths.set(el, el.offsetWidth);
  return labelWidths.get(el);
}
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => { labelWidths.clear(); layoutOverlay(); });

// Puntos grises mientras llegan los datos, en el lugar de cada estación (stations.yml).
function skeletonMarkers() {
  for (const [code, lat, lon] of map.info.stations) {
    const b = document.createElement("span");
    b.className = `mk skel${MAIN.has(code) ? " main" : ""}`;
    b.dataset.code = code;
    b.innerHTML = `<span class="d sk"></span>`;
    b.setAttribute("aria-hidden", "true");
    $("overlay").appendChild(b);
    map.markers.set(code, { el: b, lat, lon, skel: true, r: MAIN.has(code) ? 11 : 8 });
  }
}

function layoutOverlay() {
  if (!map.engine) return;
  const r = $("map").getBoundingClientRect();
  // Lo que tapa el mapa (leyenda, botones, atribución y, en el celular, la hoja), leído antes de mover nada.
  const view = visibleBox();
  map.coverEls = map.coverEls || [...$("map").querySelectorAll("#legend, #map-ctl, #ml-activate, #ml-hint, .attr")];
  const covers = map.coverEls.map((el) => el.getBoundingClientRect()).filter((c) => c.width)
    .map((c) => [c.left - r.left, c.top - r.top, c.right - r.left, c.bottom - r.top]);
  const place = (el, x, y, extra = "") => {
    const out = x < -60 || y < -40 || x > r.width + 60 || y > r.height + 40;
    el.style.visibility = out ? "hidden" : "";
    if (!out) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${extra}`;
    return !out;
  };
  // Cada rótulo guarda su caja en pantalla (izquierda, arriba, derecha, abajo) para ubicar los nombres.
  for (const l of map.labels || []) {
    const [x, y] = map.engine.project(l.lon, l.lat);
    const lx = x + l.dx, ly = y + l.dy;
    const w = place(l.el, lx, ly, ` translate(${l.ax}, -12px)`) ? labelWidth(l.el) : 0;
    l.box = w ? [lx - l.k * w, ly - 12, lx + (1 - l.k) * w, ly + 4] : null;
    if (l.dot) place(l.dot, x, y);
  }
  for (const z of map.ravines) {
    const [x, y] = map.engine.project(z.lon, z.lat);
    place(z.el, x, y);
  }
  for (const [code, m] of map.markers) {
    const [x, y] = map.engine.project(m.lon, m.lat);
    const [nx, ny] = NUDGE[code] || [0, 0];
    m.x = x + nx;
    m.y = y + ny;
    m.shown = place(m.el, m.x, m.y);
  }
  placeNames(view, covers);
  placeTip();
}

// Nombres de las estaciones: solo desde el zoom 9 (en MapLibre, y la escala equivalente en el mapa liviano),
// para que el mapa entero no se llene de nombres. Cada nombre va a la derecha, a la izquierda, abajo o arriba
// de su punto, donde no tape otro punto, otro nombre, la leyenda ni los botones; primero las estaciones
// principales y las que están en color. Se prefiere un lugar dentro de lo visible y libre; si solo cabe sobre
// el rótulo de un pueblo, ese rótulo se esconde mientras tanto, y el del pueblo que se llama como la estación
// (Tambogrande) también.
function placeNames(view, covers) {
  const on = map.engine.zoom() >= NAME_ZOOM;
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const all = [...map.markers.values()];
  const dots = all.filter((m) => m.shown).map((m) => [m, [m.x - m.r, m.y - m.r, m.x + m.r, m.y + m.r]]);
  const labels = (map.labels || []).filter((l) => l.box);
  const taken = covers.slice();
  const hide = new Set();
  for (const m of all.filter((m) => m.name).sort((a, b) => b.rank - a.rank)) {
    let best = null;
    if (on && m.shown) {
      const w = labelWidth(m.name), h = 16, g = m.r + 4;
      for (const [x, y] of [[m.x + g, m.y - h / 2], [m.x - g - w, m.y - h / 2], [m.x - w / 2, m.y + g], [m.x - w / 2, m.y - g - h]]) {
        const b = [x, y, x + w, y + h];
        if (dots.some(([o, d]) => o !== m && hit(b, d)) || taken.some((t) => hit(b, t))) continue;
        const under = labels.filter((l) => l.text !== m.text && hit(b, l.box));
        const outside = x < 4 || y < 4 || x + w > view.w - 4 || y + h > view.vh - 4;
        const cost = (outside ? 2 : 0) + (under.length ? 1 : 0);
        if (!best || cost < best.cost) best = { b, under, cost };
        if (!cost) break;
      }
    }
    m.name.style.visibility = best ? "" : "hidden";
    if (!best) continue;
    taken.push(best.b);
    m.name.style.transform = `translate(${best.b[0].toFixed(1)}px, ${best.b[1].toFixed(1)}px)`;
    best.under.forEach((l) => hide.add(l));
    labels.filter((l) => l.text === m.text).forEach((l) => hide.add(l));
  }
  for (const l of hide) l.el.style.visibility = "hidden";
}

// Un botón por estación: color e ícono según su estado, halo para amarillo, naranja y rojo (con pulso en
// rojo), borde punteado para el último dato en color (D49) y hueco punteado sin dato reciente o sin umbral.
function updateMarkers(data) {
  const layer = $("overlay");
  const [bx, by, bw, bh] = map.info.bounds;
  const onMap = data.stations.filter((s) => {
    const [x, y] = toFrame(s.lat, s.lon);
    return x >= bx && x <= bx + bw && y >= by && y <= by + bh;
  });
  for (const [code, m] of map.markers) {
    if (m.skel || !onMap.some((s) => s.code === code)) dropMarker(code);
  }
  // Los puntos en color van encima de los normales y, a igual color, los de las estaciones principales.
  const rank = (s) => (LEVEL_RANK[toneOf(s, data)] || 0) * 2 + (MAIN.has(s.code) ? 1 : 0);
  for (const s of onMap.slice().sort((a, b) => rank(a) - rank(b))) {
    const tone = toneOf(s, data);
    const t = TONE[tone] || "x";
    const big = tone !== "none" && tone !== "normal";
    const old = isOldAlert(s, data);
    let m = map.markers.get(s.code);
    if (!m) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.code = s.code;
      b.addEventListener("click", () => openStation(s.code, { from: b }));
      b.addEventListener("pointerenter", () => { if (HOVER.matches) showTip(s.code, true); });
      b.addEventListener("pointerleave", () => showTip(null));
      b.addEventListener("focus", () => showTip(s.code, true));
      b.addEventListener("blur", () => showTip(null));
      // Nombre de la estación en el mapa (desde el zoom 9): el botón ya lo dice al lector de pantalla.
      const n = document.createElement("span");
      n.className = "lb lb-st";
      n.setAttribute("aria-hidden", "true");
      layer.appendChild(n);
      m = { el: b, name: n, lat: s.lat, lon: s.lon };
      map.markers.set(s.code, m);
    }
    layer.appendChild(m.el);
    m.lat = s.lat; m.lon = s.lon;
    if (m.name.textContent !== s.name) { m.name.textContent = s.name; labelWidths.delete(m.name); }
    m.text = plain(s.name);
    m.rank = rank(s);
    // Radio del punto en pantalla (style.css), para poner el nombre al lado.
    m.r = MAIN.has(s.code) ? (big ? 18 : 11) : big ? 14 : 8;
    m.el.className = `mk t-${t}${big ? " big" : ""}${MAIN.has(s.code) ? " main" : ""}${old ? " old" : ""}${state.code === s.code ? " on" : ""}`;
    const when = !s.time_local ? "sin dato en 72 horas" : isLive(s, data) ? `dato de las ${hour(s.time_local)}` : `último dato del ${dayHour(s.time_local)}`;
    m.el.setAttribute("aria-label", `${s.name}: ${val(s.value, s.unit)}, ${stateWords(s, data)}, ${when}`);
    m.el.innerHTML = `<span class="h"></span><span class="ring"></span><span class="d">${big ? icon(STATUS[tone].icon) : ""}</span>`;
  }
  map.onMap = onMap;
  renderLegend(data, onMap);
  layoutOverlay();
}

// Zonas del aviso de quebradas de SENAMHI (ravineCurrent), debajo de las estaciones y sin toque: el detalle está en
// quebradas.html. Solo con la capa encendida.
function updateRavines(data) {
  for (const z of map.ravines) z.el.remove();
  map.ravines = [];
  const rw = data && ravineCurrent(data);
  const on = $("layer-ravines").checked;
  $("ravines-state").textContent = !data ? "" : rw ? ravineShort(data) : "Hoy SENAMHI no marca zonas de Piura donde puedan activarse quebradas.";
  drawRavineOutlines(on && rw ? rw.zones.filter((z) => Array.isArray(z.outline) && z.outline.length > 2) : []);
  if (!on || !rw) return;
  const layer = $("overlay");
  const first = layer.firstChild;
  for (const z of rw.zones.slice().sort((a, b) => a.level - b.level)) {
    const el = document.createElement("span");
    el.className = "qz";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<svg viewBox="-6 -6 12 12" focusable="false">${ravineShape(z.level, 0, 0, `qd l${z.level}`)}</svg>`;
    layer.insertBefore(el, first);
    map.ravines.push({ el, lat: z.lat, lon: z.lon });
  }
}

// Grupo de trazos dentro del dibujo del mapa liviano (sigue el zoom con el viewBox), debajo de lagos y ríos: los
// distritos (.mb-dist) y, encima, los contornos de quebradas (.mb-rav). null quita el grupo.
function basemapGroup(cls, html) {
  const svg = $("basemap");
  let g = svg.querySelector(`.${cls}`);
  if (html === null) {
    if (g) g.remove();
    return;
  }
  if (!g) {
    g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", cls);
    const before = cls === "mb-dist" ? svg.querySelector(".mb-rav") || svg.querySelector(".mb-lake") : svg.querySelector(".mb-lake");
    svg.insertBefore(g, before);
  }
  g.innerHTML = html;
}

// Contornos de las zonas grandes del aviso de quebradas (outline, D60), debajo de las figuras, con relleno tenue y borde
// del color del nivel, como en quebradas.html: en el mapa liviano y en MapLibre (pendiente de D60).
function drawRavineOutlines(zones) {
  const ring = (z) => z.outline.map(([lon, lat]) => toFrame(lat, lon).map((v) => v.toFixed(2)).join(" ")).join("L");
  basemapGroup("mb-rav", zones.length ? zones.map((z) => `<path class="qo l${z.level}" d="M${ring(z)}Z"/>`).join("") : null);
  map.ravineShapes = zones.length ? {
    type: "FeatureCollection",
    features: zones.map((z) => ({ type: "Feature", properties: { level: z.level }, geometry: { type: "Polygon", coordinates: [[...z.outline, z.outline[0]]] } })),
  } : null;
  if (map.ml) map.ml.setRavineOutlines(map.ravineShapes, mapColors());
}

// ---------- Capa «Lluvia: aviso por distrito» (D62) ----------
// Los polígonos de INEI pintados SOLO con el nivel de hoy del aviso de lluvias de SENAMHI (rain_warning_areas, cálculo
// del observatorio): 2 amarillo, 3 naranja, 4 rojo, con relleno semitransparente. El caudal sigue solo en los puntos de
// las estaciones. Tocar un distrito de «Mi zona» abre su vista; con el mouse, una ficha dice el nivel en palabras.

// Lugar de «Mi zona» de cada distrito, por nombre y provincia (hay dos Salitral y dos Bellavista), del índice del
// buscador (#lugares, build_site.py): { "SALITRAL|SULLANA": "salitral-sullana", … }.
function districtPlaces() {
  if (!map.dist.places) {
    let index = [];
    try { index = JSON.parse($("lugares").textContent); } catch (_) { /* sin índice: los distritos no llevan a Mi zona */ }
    map.dist.places = Object.fromEntries((index || []).filter((p) => p.kind === "distrito").map((p) => [`${plain(p.district)}|${plain(p.province)}`, p.id]));
  }
  return map.dist.places;
}

const placeOfDistrict = (f) => districtPlaces()[`${plain(f.properties.name)}|${plain(f.properties.province)}`] || null;

// La geometría, una sola vez, con la caja de cada distrito para el toque.
function loadDistricts() {
  if (!map.dist.loading) {
    map.dist.loading = fetch(DISTRICTS_URL)
      .then((res) => { if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); })
      .then((geo) => {
        for (const f of geo.features) {
          const pts = (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.flat(1) : f.geometry.coordinates).flat(1);
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          f.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
          f.path = (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates])
            .map((rings) => rings.map((r) => `M${r.map(([lon, lat]) => toFrame(lat, lon).map((v) => v.toFixed(2)).join(" ")).join("L")}Z`).join("")).join("");
        }
        map.dist.geo = geo;
        return geo;
      })
      .catch((err) => { console.error(err); map.dist.loading = null; return null; });
  }
  return map.dist.loading;
}

// Nivel de hoy de cada distrito (ubigeo → { level, share }), los avisos de hoy de los que no se sabe qué distritos
// incluyen (unknown, rainTodayUnknown), si hay un día de hoy calculado (computed) y la línea del panel de capas. Con
// unknown, un distrito sin color no es un distrito sin aviso: la línea y la ficha lo dicen (D61).
function districtLevels(data) {
  if (!data) return { levels: {}, unknown: [], computed: false, text: "" };
  const areas = rainAreas(data);
  const unknown = rainTodayUnknown(data);
  const numbers = (list) => `N.° ${listJoin(list.map(String))}`;
  if (!areas) {
    return { levels: {}, unknown, computed: false, text: `Estos datos todavía no traen el aviso de lluvias por distrito${unknown.length ? `: no se sabe qué distritos incluye el aviso ${numbers(unknown)}` : ""}.` };
  }
  const today = areas.days.find((d) => d.date === todayLima());
  const levels = (today && today.districts) || {};
  const counts = [4, 3, 2].map((l) => [l, Object.values(levels).filter((d) => d.level === l).length]).filter(([, n]) => n);
  let text;
  if (counts.length) {
    text = `Hoy, aviso de lluvias de SENAMHI: ${listJoin(counts.map(([l, n]) => `${rainLevelText(l)} en ${n} ${n === 1 ? "distrito" : "distritos"}`))} (cálculo del observatorio).`;
    if (unknown.length) text += ` Falta el mapa por distrito del aviso ${numbers(unknown)}: puede haber más distritos o un nivel mayor.`;
  } else if (unknown.length) {
    text = `No se sabe todavía qué distritos incluye el aviso de lluvias ${numbers(unknown)} de hoy: falta su mapa por distrito.`;
  } else {
    text = today ? "Hoy el aviso de lluvias de SENAMHI no incluye distritos de Piura." : "Hoy no rige un aviso de lluvias de SENAMHI con mapa para Piura.";
  }
  const missing = areas.missing.filter((w) => w.status !== "Próximo" && !unknown.includes(w.number));
  if (missing.length) text += ` El aviso ${numbers(missing.map((w) => w.number))} no trae mapa por distrito.`;
  return { levels, unknown, computed: !!today, text };
}

// Dibuja o quita la capa en los dos motores: en el liviano, trazos dentro del dibujo; en MapLibre, una fuente GeoJSON con
// una capa de relleno y otra de borde (mapa-interactivo.js).
function updateDistricts(data) {
  const on = $("layer-districts").checked;
  const { levels, unknown, computed, text } = districtLevels(data);
  map.dist.levels = levels;
  map.dist.unknown = unknown;
  map.dist.computed = computed;
  $("districts-state").textContent = text || "Los distritos de INEI con el nivel de hoy del aviso de lluvias de SENAMHI.";
  if (!on) {
    basemapGroup("mb-dist", null);
    map.dist.shapes = null;
    if (map.ml) map.ml.setDistricts(null);
    $("dtip").hidden = true;
    return;
  }
  loadDistricts().then((geo) => {
    if (!$("layer-districts").checked) return;
    if (!geo) {
      $("districts-state").textContent = `No se pudo cargar el mapa de distritos. ${text}`;
      return;
    }
    const lv = (f) => (map.dist.levels[f.properties.ubigeo] || {}).level || 0;
    basemapGroup("mb-dist", geo.features.map((f) => `<path${lv(f) ? ` class="l${lv(f)}"` : ""} d="${f.path}"/>`).join(""));
    map.dist.shapes = { type: "FeatureCollection", features: geo.features.map((f) => ({ type: "Feature", properties: { level: lv(f) }, geometry: f.geometry })) };
    if (map.ml) map.ml.setDistricts(map.dist.shapes, mapColors());
  });
}

// Punto dentro de un anillo [[lon, lat], …] (cruces de un rayo horizontal) y de un polígono con sus huecos.
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inGeometry(lon, lat, g) {
  return (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]).some((rings) => inRing(lon, lat, rings[0]) && !rings.slice(1).some((h) => inRing(lon, lat, h)));
}

// Distrito bajo un punto de la pantalla (px dentro de #map), con la capa encendida; null si no hay.
function districtAt(px, py) {
  const geo = map.dist.geo;
  if (!geo || !map.engine || !$("layer-districts").checked) return null;
  const [lon, lat] = map.engine.unproject(px, py);
  return geo.features.find((f) => lon >= f.box[0] && lon <= f.box[2] && lat >= f.box[1] && lat <= f.box[3] && inGeometry(lon, lat, f.geometry)) || null;
}

// El nivel de hoy de un distrito en la ficha. Sin color no siempre es sin aviso: si falta el mapa por distrito de un
// aviso de hoy, lo dice.
function districtTipLevel(ubigeo) {
  const d = map.dist.levels[ubigeo];
  if (d) return `Lluvia, hoy: ${rainLevelText(d.level)}${rainShareText(d)}.`;
  const unknown = map.dist.unknown || [];
  if (unknown.length) return `Lluvia, hoy: no se sabe si el aviso N.° ${listJoin(unknown.map(String))} incluye este distrito (falta su mapa por distrito).`;
  return map.dist.computed ? "Lluvia, hoy: el aviso de lluvias de SENAMHI no incluye este distrito." : "Lluvia, hoy: sin aviso de lluvias de SENAMHI con mapa para Piura.";
}

// Ficha de un distrito, al pasar el mouse o, si no tiene vista en «Mi zona», al tocarlo: su nombre, el nivel de hoy en
// palabras y si tiene vista. Así el nivel también se lee con el dedo, no solo por el color.
function districtTip(ev) {
  const tip = $("dtip");
  const r = $("map").getBoundingClientRect();
  const f = onControl(ev.target) ? null : districtAt(ev.clientX - r.left, ev.clientY - r.top);
  $("map").classList.toggle("on-district", !!(f && placeOfDistrict(f)));
  if (!f) { tip.hidden = true; return; }
  tip.innerHTML = `<p class="b">${esc(f.properties.name)}</p><p class="t12">${esc(districtTipLevel(f.properties.ubigeo))}</p>`
    + `<p class="t12 muted">${placeOfDistrict(f) ? "Toque para ver su zona." : "Todavía no tiene vista en «Mi zona»."}</p>`;
  tip.hidden = false;
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  const left = x + 16 + w > r.width - 8 ? x - 16 - w : x + 16;
  tip.style.transform = `translate(${Math.max(8, left).toFixed(0)}px, ${Math.max(8, Math.min(r.height - h - 8, y + 16)).toFixed(0)}px)`;
}

function dropMarker(code) {
  const m = map.markers.get(code);
  m.el.remove();
  if (m.name) m.name.remove();
  map.markers.delete(code);
}

// Leyenda: solo los estados que hay ahora en el mapa, con las mismas reglas que los puntos (toneOf,
// stateOf, isOldAlert), y la franja del Bajo Piura, que siempre está. Sin datos, solo la franja.
function renderLegend(data, list = []) {
  const rows = [];
  if (data) {
    const tones = new Set(list.map((s) => toneOf(s, data)));
    for (const tone of ["normal", "amarillo", "naranja", "rojo"]) {
      if (tones.has(tone)) rows.push(`<div class="lg"><span class="d t-${TONE[tone]}">${tone === "normal" ? "" : icon(STATUS[tone].icon)}</span>${capitalize(tone)}</div>`);
    }
    const grey = list.filter((s) => toneOf(s, data) === "none");
    const noTh = grey.some((s) => stateOf(s, data) === NO_STATUS);
    const noData = grey.some((s) => stateOf(s, data) !== NO_STATUS);
    if (grey.length) rows.push(`<div class="lg"><span class="d t-x"></span>${noTh && noData ? "Sin umbral o sin dato reciente" : noTh ? "Sin umbral" : "Sin dato reciente"}</div>`);
    // Dato viejo en color (D49): la muestra lleva el color del peor de esos últimos datos.
    const old = list.filter((s) => isOldAlert(s, data)).map((s) => s.status);
    if (old.length) {
      const worst = old.reduce((a, b) => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a));
      rows.push(`<div class="lg"><span class="d t-${TONE[worst]} old">${icon(STATUS[worst].icon)}</span>Borde punteado: color del último dato, sin dato reciente</div>`);
    }
    if (list.some((s) => MAIN.has(s.code))) rows.push(`<div class="lg"><span class="d main"></span>Punto mayor: estación principal del río Piura</div>`);
    // Capa de distritos encendida (D62): los niveles de hoy que hay, con su nombre.
    const levels = new Set(Object.values(map.dist.levels).map((d) => d.level));
    if ($("layer-districts").checked && levels.size) {
      rows.push(`<p class="t12 b lg-h">Lluvia hoy, aviso de SENAMHI por distrito</p>`);
      for (const l of [2, 3, 4]) if (levels.has(l)) rows.push(`<div class="lg"><span class="sw l${l}"></span>${capitalize(rainLevelText(l))}</div>`);
    }
  }
  const html = rows.join("");
  if (map.legendHtml === html) return;
  map.legendHtml = html;
  $("legend-rows").innerHTML = html;
  $("legend-h").hidden = !rows.length;
}

// Abierta o cerrada: lo que eligió el usuario («1» o «0»), o null si no eligió.
function legendChoice() {
  try { const v = localStorage.getItem(LEGEND_KEY); return v === "1" || v === "0" ? v === "1" : null; } catch (_) { return null; }
}

function setLegend(open, save) {
  $("legend").dataset.open = open ? "1" : "0";
  $("legend-btn").setAttribute("aria-expanded", String(open));
  $("legend-body").hidden = !open;
  if (save) try { localStorage.setItem(LEGEND_KEY, open ? "1" : "0"); } catch (_) { /* vale para esta visita */ }
  if (map.offered) offerMap();
}

// Ficha junto al punto: al pasar el puntero o al enfocar (escritorio); con una estación abierta, una
// ficha corta fija junto a ella.
function showTip(code, hover) {
  const tip = $("tip");
  const data = state.data;
  map.tipCode = code || (DESK.matches ? state.code : null);
  map.tipHover = !!(code && hover);
  const s = map.tipCode && data ? stationByCode(map.tipCode) : null;
  if (!s || !map.markers.has(s.code)) { tip.hidden = true; return; }
  const live = isLive(s, data);
  const when = !s.time_local ? "sin dato en 72 horas" : live ? `dato de las ${hour(s.time_local)}` : `último dato: ${dayHour(s.time_local)}, ${ago(s.time_local)}`;
  if (map.tipHover) {
    const trend = live && s.trend.label ? `<p class="row t12">${icon(TREND_ICON[s.trend.label], "s")}${TREND_WORD[s.trend.label]}${s.trend.delta_6h !== null ? ` · ${signed(s.trend.delta_6h, s.unit)} en 6 h` : ""}</p>` : "";
    tip.className = "card tip-card";
    tip.innerHTML = `<p class="b">${esc(s.name)}</p>
      <p class="t12 muted">${esc(RIVER_NAME[s.river_id] || s.river)} · ${esc(s.place)} · ${when}</p>
      <div class="row between"><span class="num"><span class="t20${live ? "" : " muted"}">${num(s.value, decimals(s.unit))}</span> <span class="t12 muted">${unitLabel(s.unit)}</span></span><span>${stationPill(s, data)}</span></div>
      ${trend}<p class="t12 muted">Toque para ver el gráfico y qué pasó en crecidas anteriores.</p>`;
  } else {
    tip.className = "card tip-card pin";
    tip.innerHTML = `<p class="b">${esc(s.name)}</p><p class="t12 muted num">${val(s.value, s.unit)} · ${stateWords(s, data)} · ${live ? hour(s.time_local) : dayHour(s.time_local)}</p>`;
  }
  tip.hidden = false;
  placeTip();
}

function placeTip() {
  const tip = $("tip");
  if (tip.hidden || !map.tipCode || !map.engine) return;
  const m = map.markers.get(map.tipCode);
  if (!m) { tip.hidden = true; return; }
  const r = $("map").getBoundingClientRect();
  const [x, y] = map.engine.project(m.lon, m.lat);
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let left = x + 24, top = y - h / 2;
  if (!map.tipHover) { left = x - w / 2; top = y + 28; }
  if (left + w > r.width - 8) left = x - 24 - w;
  left = Math.max(8, Math.min(r.width - w - 8, left));
  top = Math.max(8, Math.min(r.height - h - 8, top));
  tip.style.transform = `translate(${left.toFixed(0)}px, ${top.toFixed(0)}px)`;
}

function selectMarker(code) {
  for (const [c, m] of map.markers) m.el.classList.toggle("on", c === code);
  showTip(null);
}

// Lleva una estación a la vista si quedó fuera (escritorio) o al centro de la franja visible (celular).
function focusMap(code) {
  const m = map.markers.get(code);
  if (!m || !map.engine) return;
  const box = visibleBox();
  const [x, y] = map.engine.project(m.lon, m.lat);
  if (!DESK.matches || x < 64 || y < 64 || x > box.w - 64 || y > box.vh - 64) map.engine.centerOn(m.lon, m.lat, box);
}

// Colores del mapa interactivo y, para las capas de distritos y de quebradas, los de cada nivel (relleno l2…l4 y borde
// e2…e4).
function mapColors() {
  const names = ["sea", "land", "lake", "lake-edge", "border", "trib", "river", "canal"];
  return {
    ...Object.fromEntries(names.map((n) => [n, cssVar(`--map-${n}`)])),
    l2: cssVar("--s-amarillo"), l3: cssVar("--s-naranja"), l4: cssVar("--s-rojo"),
    e2: cssVar("--th-yellow"), e3: cssVar("--th-orange"), e4: cssVar("--th-red"),
  };
}

function setupMapControls() {
  $("zoom-in").addEventListener("click", () => { map.touched = true; map.engine && map.engine.zoomIn(visibleBox()); });
  $("zoom-out").addEventListener("click", () => { map.touched = true; map.engine && map.engine.zoomOut(visibleBox()); });
  const btn = $("layers-btn"), box = $("layers");
  btn.addEventListener("click", () => {
    box.hidden = !box.hidden;
    btn.setAttribute("aria-expanded", String(!box.hidden));
    // En el celular la leyenda y las capas ocupan el mismo lugar: se abre una a la vez.
    if (!box.hidden && !DESK.matches) setLegend(false, false);
  });
  document.addEventListener("click", (ev) => {
    if (!box.hidden && !ev.target.closest("#map-ctl")) { box.hidden = true; btn.setAttribute("aria-expanded", "false"); }
  });
  const osm = $("layer-osm");
  osm.checked = detailOn();
  osm.addEventListener("change", () => {
    try { localStorage.setItem(DETAIL_KEY, osm.checked ? "1" : "0"); } catch (_) { /* vale para esta visita */ }
    if (map.ml) map.ml.setDetail(osm.checked);
    else if (osm.checked) startInteractive();
  });
  const ravines = $("layer-ravines");
  try { ravines.checked = localStorage.getItem(RAVINES_KEY) === "1"; } catch (_) { /* apagada */ }
  ravines.addEventListener("change", () => {
    try { localStorage.setItem(RAVINES_KEY, ravines.checked ? "1" : "0"); } catch (_) { /* vale para esta visita */ }
    updateRavines(state.data);
    layoutOverlay();
  });
  const districts = $("layer-districts");
  try { districts.checked = localStorage.getItem(DISTRICTS_KEY) === "1"; } catch (_) { /* apagada */ }
  districts.addEventListener("change", () => {
    try { localStorage.setItem(DISTRICTS_KEY, districts.checked ? "1" : "0"); } catch (_) { /* vale para esta visita */ }
    updateDistricts(state.data);
    if (state.data) renderLegend(state.data, map.onMap);
  });
  // Un toque en un distrito de «Mi zona» abre su vista (antes que el toque que despierta el mapa quieto). En uno sin
  // vista, muestra su ficha con el nivel. No después de arrastrar el mapa.
  let down = null;
  $("map").addEventListener("pointerdown", (ev) => { down = [ev.clientX, ev.clientY]; }, true);
  $("map").addEventListener("click", (ev) => {
    if (!districts.checked || onControl(ev.target)) return;
    if (down && Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 8) return;
    const r = $("map").getBoundingClientRect();
    const f = districtAt(ev.clientX - r.left, ev.clientY - r.top);
    const id = f && placeOfDistrict(f);
    if (!id) {
      if (f) districtTip(ev);
      return;
    }
    ev.stopPropagation();
    location.href = `mi-zona.html#lugar=${encodeURIComponent(id)}`;
  }, true);
  $("map").addEventListener("pointermove", (ev) => { if (ev.pointerType === "mouse" && !ev.buttons) districtTip(ev); });
  $("map").addEventListener("pointerleave", () => { $("dtip").hidden = true; });
  $("ml-activate").addEventListener("click", () => {
    // Se recuerda que el usuario lo pidió: la próxima vez se carga solo.
    try { localStorage.setItem(ML_KEY, "1"); } catch (_) { /* vale para esta visita */ }
    startInteractive();
  });
  // Pantallas angostas: un toque en el fondo del mapa o en el aviso carga el mapa interactivo (no se guarda
  // como elección). Un toque en un punto abre la estación y no carga nada.
  $("ml-hint").addEventListener("click", wakeMap);
  $("map").addEventListener("click", (ev) => { if (mapStill() && !onControl(ev.target)) wakeMap(); });
  NARROW.addEventListener && NARROW.addEventListener("change", offerMap);
  // Leyenda: abierta en la computadora y cerrada en el celular (lo pone un script en index.html antes de
  // pintar), salvo que el usuario la haya abierto o cerrado; esa elección se recuerda en el teléfono.
  $("legend-btn").addEventListener("click", () => {
    setLegend($("legend-body").hidden, true);
    if (!$("legend-body").hidden && !DESK.matches) { box.hidden = true; btn.setAttribute("aria-expanded", "false"); }
  });
  DESK.addEventListener && DESK.addEventListener("change", () => { if (legendChoice() === null) setLegend(DESK.matches, false); });
}

function detailOn() {
  try { return localStorage.getItem(DETAIL_KEY) === "1"; } catch (_) { return false; }
}

function interactiveChosen() {
  try { return localStorage.getItem(ML_KEY) === "1"; } catch (_) { return false; }
}

// MapLibre pide dos dedos para mover el mapa en el celular: pantalla angosta (con hoja inferior) y táctil.
const cooperative = () => !DESK.matches && COARSE.matches;

function canUseWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (_) {
    return false;
  }
}

// MapLibre se carga solo si el navegador informa una conexión 4G sin ahorro de datos. Si no la informa
// (Safari, Firefox), no se baja solo: queda el botón.
function connectionAllows() {
  const c = navigator.connection;
  return !!c && !c.saveData && c.effectiveType === "4g";
}

// Botones para pasar al mapa interactivo, después del primer dibujo: «Activar mapa interactivo» desde 600 px
// y, en pantallas más angostas, el aviso «Toque el mapa para moverlo y acercarlo» mientras el mapa está quieto.
function offerMap() {
  const still = mapStill();
  $("map").classList.toggle("still", still);
  $("ml-activate").hidden = !map.offered || map.auto || !!map.ml || map.mlLoading || map.mlFailed || NARROW.matches;
  const hint = $("ml-hint");
  // Con la leyenda abierta, el aviso se oculta: en pantallas angostas le taparía las últimas filas.
  hint.hidden = !map.offered || map.auto || !still || $("legend").dataset.open === "1";
  hint.lastChild.textContent = map.mlLoading ? "Cargando el mapa interactivo…" : "Toque el mapa para moverlo y acercarlo";
}

// Toque en el mapa quieto: MapLibre si hay WebGL; si no, startInteractive deja mover el mapa liviano.
function wakeMap() {
  if (!map.mlLoading && !map.auto) startInteractive();
}

async function startInteractive() {
  if (map.ml || map.mlLoading) return;
  const note = $("ml-state");
  if (!canUseWebGL()) {
    note.textContent = "Este navegador no puede mostrar el mapa interactivo. Se usa el mapa liviano.";
    map.mlFailed = true;
    map.free = true;
    offerMap();
    return;
  }
  map.mlLoading = true;
  offerMap();
  note.textContent = "Cargando el mapa interactivo…";
  try {
    if (!window.ObsMapa) await loadScript(ML_JS);
    const engine = await window.ObsMapa.create($("ml-box"), { ...svgEngine.view(), detail: detailOn(), colors: mapColors(), cooperative: cooperative() });
    // Si el mapa liviano se movió mientras cargaba, el interactivo aparece donde quedó.
    engine.jumpTo(svgEngine.view());
    map.ml = engine;
    map.engine = engine;
    // Las capas encendidas mientras se cargaba: distritos y contornos de quebradas.
    if (map.dist.shapes) engine.setDistricts(map.dist.shapes, mapColors());
    if (map.ravineShapes) engine.setRavineOutlines(map.ravineShapes, mapColors());
    engine.onMove(layoutOverlay);
    $("map").classList.add("ml-on");
    layoutOverlay();
    note.textContent = "Mapa interactivo activo.";
  } catch (err) {
    console.error(err);
    note.textContent = "No se pudo cargar el mapa interactivo. Se usa el mapa liviano.";
    $("map").classList.remove("ml-on");
    map.mlFailed = true;
    map.free = true;
  } finally {
    map.mlLoading = false;
    offerMap();
  }
}

function initMap() {
  const svg = $("basemap");
  map.frame = { lon0: Number(svg.dataset.lon0), lat0: Number(svg.dataset.lat0), kx: Number(svg.dataset.kx), ky: Number(svg.dataset.ky) };
  map.info = JSON.parse($("mapa-datos").textContent);
  map.engine = svgEngine;
  buildLabels();
  skeletonMarkers();
  svgEngine.fit();
  setupSvgGestures();
  setupMapControls();
  if (window.ResizeObserver) {
    let last = "";
    new ResizeObserver(() => {
      const r = $("map").getBoundingClientRect();
      const key = `${Math.round(r.width)}x${Math.round(r.height)}`;
      if (key === last) return;
      last = key;
      if (map.engine === svgEngine) svgEngine.resize();
      else if (map.engine) { map.engine.resize(); layoutOverlay(); }
      if (state.view === "station") focusMap(state.code);
    }).observe($("map"));
  }
  document.addEventListener("obs:tema", () => { if (map.ml) map.ml.setColors(mapColors()); });
  for (const q of [DESK, COARSE]) q.addEventListener && q.addEventListener("change", () => { if (map.ml) map.ml.setCooperative(cooperative()); });
}

// ---------- Titular ----------

// headline (las reglas del titular) está en comun.js: la usa también Gráficos por río (D60).

// Titular en el h1 del panel (id="contenido", destino de «Ir al contenido»). Solo se reescribe si cambió. El
// paréntesis de la llegada («(estimación del observatorio: …)») va sin negrita: es la base, no la noticia.
function renderHeadline(data) {
  const h = headline(data);
  const main = [h.bajo, h.river].filter(Boolean).map(esc).join(" ").replace(/\(estimación del observatorio[^)]*\)/g, '<span class="hl-note">$&</span>');
  const html = `<span class="hl-main">${main}</span> <span class="hl-time">${esc(h.time)}</span>`;
  if (state.headline === html) return;
  state.headline = html;
  $("contenido").innerHTML = html;
}

// ---------- Resumen ----------

// Resumen de las estaciones en una línea. Cuentan las estaciones al día y las que se cortaron en color (D49);
// las que no tienen dato reciente se dicen aparte, y «ninguna sobre un umbral» solo vale si todas las que
// tienen umbral están al día.
function stationsText(data) {
  const n = data.stations.length;
  const colored = data.stations.filter((s) => toneOf(s, data) !== "none");
  const counts = listJoin(["rojo", "naranja", "amarillo"].map((l) => [l, colored.filter((s) => s.status === l).length]).filter(([, k]) => k).map(([l, k]) => `${k} en ${l}`));
  const old = data.stations.filter((s) => !isLive(s, data)).length;
  const allRatedLive = data.stations.filter(hasThresholds).every((s) => isLive(s, data));
  if (old === n) return `Sin dato reciente de las ${n} estaciones.${counts ? ` En su último dato: ${counts}.` : ""}`;
  if (counts) return `${n} estaciones; ${counts}${old ? `; ${old} sin dato reciente` : ""}.`;
  if (allRatedLive) return `${n} estaciones, ninguna sobre un umbral${old ? `; ${old} sin dato reciente` : ""}.`;
  return `${n} estaciones; ${old} sin dato reciente y ninguna de las demás sobre un umbral.`;
}

// Nota del río Piura en la portada (la misma de antes del rediseño). La tabla de capacidad está en Impactos.
const RED_NOTE = `Si el río pasa el umbral rojo, SENAMHI advierte «probable desborde del río». <a href="impactos.html#capacidad">¿Cuánto aguanta el río?</a>`;

// Umbrales de SENAMHI en una línea: «Amarillo desde 900 · naranja desde 1 290 · rojo desde 1 900 m³/s».
function thresholdsLine(s) {
  const th = s.thresholds || {};
  const parts = TH_KEYS.filter((k) => th[k] !== null && th[k] !== undefined).map((k) => `${TH_NAME[k]} desde ${num(th[k], decimals(s.unit))}`);
  if (!parts.length) return "SENAMHI no publica umbrales para esta estación.";
  return `Umbrales de SENAMHI: ${parts.join(" · ")} ${unitLabel(s.unit)}.`;
}

// Explicaciones cortas de los botones «i», tomadas del glosario (la tendencia en 6 horas es la de D33).
const GLOSS = {
  "m3/s": ["m³/s", `Metros cúbicos por segundo, la unidad del caudal: cuánta agua pasa por el río en un segundo. Un metro cúbico son ${num(1000)} litros. Con ${num(1000)}${NBSP}m³/s, el río llenaría una piscina olímpica cada dos segundos y medio.`],
  m: ["el nivel en metros", "Altura del agua en la regla o el sensor de la estación, en metros. Cada estación tiene su propio cero: un nivel no se compara con el de otra estación."],
  umbral: ["un umbral", "Valor de caudal o nivel que SENAMHI fija para cada estación. Al pasarlo, el río pasa de un estado a otro: normal, amarillo, naranja o rojo. Cada estación tiene los suyos; el observatorio no fija umbrales propios."],
  tendencia: ["la tendencia", `Cómo cambió el caudal en las últimas 6 horas (en las últimas 3, si falta el dato de hace 6). «Subiendo» quiere decir que aumentó al menos un 5${NBSP}%, o 5${NBSP}m³/s si el río trae poca agua; «bajando», lo mismo hacia abajo; si no, «estable». La calcula el observatorio: describe lo que ya pasó, no es un pronóstico.`],
  // Las estaciones que miden nivel usan 5 cm en vez de 5 m³/s (TREND_ABS en pipeline/transform/derive.py).
  "tendencia-m": ["la tendencia", `Cómo cambió el nivel en las últimas 6 horas (en las últimas 3, si falta el dato de hace 6). «Subiendo» quiere decir que subió al menos un 5${NBSP}%, o 5${NBSP}cm si el nivel es bajo; «bajando», lo mismo hacia abajo; si no, «estable». La calcula el observatorio: describe lo que ya pasó, no es un pronóstico.`],
};

// Término del glosario de cada botón «i» (id de su <dt> en glosario.html).
const GLOSS_ID = { "m3/s": "m3s", m: "nivel", umbral: "umbral", tendencia: "tendencia", "tendencia-m": "tendencia" };

// Botón «i» con su explicación: un <details>, que funciona con el dedo, con el teclado y sin JavaScript. La
// explicación se abre debajo de la línea, a lo ancho de la tarjeta (style.css).
function info(key) {
  const [term, text] = GLOSS[key];
  return `<details class="info"><summary>${icon("info", "s")}<span class="sr-only">Qué es ${term}</span></summary><div class="info-pop">${text} <a href="glosario.html#${GLOSS_ID[key]}">Ver el glosario</a></div></details>`;
}

// Un botón «i» abierto a la vez: un toque fuera lo cierra; Escape también, sin cerrar la estación.
function setupInfo() {
  document.addEventListener("click", (ev) => {
    document.querySelectorAll("details.info[open]").forEach((d) => { if (!d.contains(ev.target)) d.open = false; });
  });
  $("panel").addEventListener("keydown", (ev) => {
    const open = ev.key === "Escape" && ev.target.closest && ev.target.closest("details.info[open]");
    if (!open) return;
    ev.preventDefault();
    open.open = false;
    open.querySelector("summary").focus();
  });
}

// Tarjeta de un río: su estación de referencia, el estado, el valor con la hora del dato, 72 horas, la
// tendencia, los umbrales y el aviso de SENAMHI. El nombre del río es el botón que abre la estación y cubre
// toda la tarjeta; los botones «i» y los enlaces quedan encima, fuera de él. En el celular va completa.
function riverCard(s, river, where, data, lines, notes = []) {
  const live = isLive(s, data);
  const when = !s.time_local ? "Sin dato en 72 horas" : live ? `Dato de las ${hour(s.time_local)}` : `Último dato: ${dayHour(s.time_local)} (${ago(s.time_local)})`;
  const trend = live && s.trend.label
    ? `<span class="trend">${icon(TREND_ICON[s.trend.label], "s")}${TREND_WORD[s.trend.label]}${s.trend.delta_6h !== null ? ` · ${signed(s.trend.delta_6h, s.unit)} en 6 h` : ""}</span>`
    : `<span class="muted">${live ? "Sin dato de tendencia" : "Sin dato reciente"}</span>`;
  const th = live && hasThresholds(s) ? thresholdText(s) : isOldAlert(s, data) ? `${STATUS[s.status].label.toLowerCase()} en el último dato` : "";
  const warn = warningFor(s, data);
  return `<article class="card river${live ? "" : " old"}">
    <div class="river-head"><button class="river-main" type="button" data-code="${esc(s.code)}">${river}<span class="sr-only">: ver ${esc(s.name)}</span></button><span class="river-chips">${stationPill(s, data)}</span></div>
    <div class="river-val"><div><div><span class="num"><span class="t20${live ? "" : " big-old"}">${num(s.value, decimals(s.unit))}</span> <span class="t12 muted">${unitLabel(s.unit)}</span></span>${info(s.unit === "m" ? "m" : "m3/s")}</div>
      <span class="t12 muted river-where">${where} · ${esc(s.name)}</span><span class="t12 river-where">${when}</span></div>${sparkline(s)}</div>
    <div class="river-trend t12"><span>${trend}${info(s.unit === "m" ? "tendencia-m" : "tendencia")}</span>${th ? `<span class="muted river-th">${capitalize(th)}</span>` : ""}</div>
    <div class="t12 muted river-line">${thresholdsLine(s)}${hasThresholds(s) ? info("umbral") : ""}</div>
    ${warn && warn.danger ? `<p class="t12 river-line river-warn">${icon("triangle-alert", "s")} Aviso de SENAMHI N.° ${esc(warn.number)} (${esc(warn.level)}${warn.status === "Próximo" ? ", próximo" : ""}): ${esc(warn.danger.split(". ")[0].replace(/\.$/, "").toLowerCase())}.${heldSince(data, "hydro") && !overWithoutWarning(s, data) ? ` ${heldText(data, "hydro", true)}` : ""}</p>` : ""}
    ${overWithoutWarning(s, data) ? `<p class="t12 river-line river-nowarn">${icon("circle-alert", "s")} ${noWarningHtml(s, data)}</p>` : ""}
    ${cardDataNotes(s, data)}
    ${lines.filter(Boolean).map((t) => `<p class="t12 muted river-line">${t}</p>`).join("")}
    ${notes.map((t) => `<p class="t12 muted">${t}</p>`).join("")}
  </article>`;
}

// Dato que casi no cambia (flatNote) en la tarjeta del río: el de su estación y, con su nombre, el de la estación
// que manda el estado o la llegada: en el Piura, Ñácara o Tambogrande sobre un umbral o con agua en camino a la
// ciudad (las de bajoSummary, en el titular); en el Chira, la estación de su peor color (la del titular). Las
// correcciones de SENAMHI van solo en la ficha de la estación, para no cargar la tarjeta.
function cardDataNotes(s, data) {
  let drivers = [];
  if (s.code === CITY) {
    drivers = UPSTREAM.map((c) => data.stations.find((x) => x.code === c)).filter((x) => x && ((toneOf(x, data) !== "none" && x.status !== "normal") || arrival(x, data).moving));
  } else if (s.river_id === "chira") {
    const top = worstStation(data.stations.filter((x) => x.key && x.river_id === "chira"), data);
    if (top) drivers = [top];
  }
  const line = (text) => `<p class="t12 river-line river-datanote">${icon("circle-alert", "s")} ${text}</p>`;
  const own = flatNote(s);
  return (own ? line(own) : "") + drivers.filter((x) => x.code !== s.code).map((x) => {
    const text = flatNote(x);
    return text ? line(`${esc(x.name)}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`) : "";
  }).join("");
}

function stationRow(s, data, extra = "") {
  const live = isLive(s, data);
  const tone = toneOf(s, data);
  const st = stateOf(s, data);
  // Sin dato al día, el último valor con su fecha y hora (D49): «último dato 4 dic, 17:00: 900 m³/s».
  const sub = s.value === null || !s.time_local ? "sin dato en 72 horas"
    : live ? `${val(s.value, s.unit)}${s.trend.label ? ` · ${s.trend.label}` : ""}` : `último dato ${dayHour(s.time_local)}: ${val(s.value, s.unit)}`;
  return `<button class="st${extra}" type="button" data-code="${esc(s.code)}">
    <span class="st-ic t-${TONE[tone] || "x"}">${icon(st.icon)}</span>
    <span><span class="st-name">${esc(s.name)}</span><span class="st-sub num">${esc(s.place)} · ${sub}</span></span>
    <span class="st-chips">${stationPill(s, data)}</span>
  </button>`;
}

// Orden del panel: titular (en index.html), río Piura, Bajo Piura, lluvia en la sierra, avisos, río Chira y
// las estaciones; el boletín para compartir va al final (en index.html).
function renderSummary(data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const city = by[CITY], amotape = by[AMOTAPE];
  // Lo que viene hacia el Bajo Piura (bajoSummary) va en el titular; aquí, dónde se mide.
  const measured = [...UPSTREAM.map((c) => by[c]).filter(Boolean).map(where), city ? `la ciudad (${city.name})` : "la ciudad"];
  let html = "";
  if (city) html += riverCard(city, "Río Piura", "En la ciudad", data, [], [RED_NOTE]);
  html += `<div class="bajo-row"><span class="hatch" aria-hidden="true"></span><div>
      <p class="b t15">Bajo Piura · sin estación de medición</p>
      <p>124 km de río de la ciudad al mar sin medir. Lo que viene se mide antes, en ${esc(listJoin(measured))}. <a href="bajo-piura.html">Ver Bajo Piura</a></p>
    </div></div>`;
  html += `<nav class="quick" aria-label="Lluvia y avisos">
      <a class="card" href="lluvia.html">${icon("cloud-rain")}<span><span class="quick-title">Lluvia en la sierra</span><span class="quick-text">${rainText(data)}</span></span>${icon("chevron-right", "s")}</a>
      ${ravineShort(data) ? `<a class="card" href="quebradas.html">${icon("droplets")}<span><span class="quick-title">Quebradas</span><span class="quick-text">${esc(ravineShort(data))}</span></span>${icon("chevron-right", "s")}</a>` : ""}
      <a class="card" href="avisos.html">${icon("triangle-alert")}<span><span class="quick-title">Avisos de SENAMHI</span>${avisosLines(data).map((t) => `<span class="quick-text">${t}</span>`).join("")}</span>${icon("chevron-right", "s")}</a>
    </nav>`;
  if (amotape) html += riverCard(amotape, "Río Chira", "En Amotape", data, ["El Chira no pasa por el Bajo Piura."]);

  const groups = riverGroups(data);
  const gap = `<div class="st gap"><span class="st-ic"><span class="hatch"></span></span><span><span class="st-name">Bajo Piura</span><span class="st-sub">124 km de río hasta el mar, sin estación de medición</span></span><span></span></div>`;
  html += `<section id="estaciones" aria-labelledby="est-h" tabindex="-1">
    <h2 class="label" id="est-h">Estaciones, de la sierra al mar</h2>
    <p class="t12 muted" style="margin: 8px 0 0">${esc(stationsText(data))} <a href="rios.html">Ver los gráficos por río</a></p>
    ${groups.map((g) => `<div class="group">${esc(g.title)}${g.context ? ` <span class="muted">· solo de referencia, fuera del mapa</span>` : ""}</div>
      ${g.list.map((s) => stationRow(s, data, g.context ? " ref" : "")).join("")}${g.id === "piura" ? gap : ""}`).join("")}
  </section>`;
  $("summary").innerHTML = html;
  $("summary").querySelectorAll("[data-code]").forEach((el) => el.addEventListener("click", () => openStation(el.dataset.code, { from: el })));
  const say = [city && `Río Piura en la ciudad: ${stateWords(city, data)}`, amotape && `Río Chira en Amotape: ${stateWords(amotape, data)}`].filter(Boolean).join(". ");
  if (state.said !== say) { state.said = say; $("sr-status").textContent = say + "."; }
}

// ---------- Estación ----------

function seasonPeakNow(s) {
  return (s.season_peaks || [])[0] || null;
}

// Enlace a la estación en Gráficos por río: la sección de su río (o el plegable de sus afluentes), con la fila
// de la estación resaltada (markLinked en app.js).
function riosHref(s) {
  const group = s.key ? s.river_id : ({ piura: "afluentes", chira: "afluentes-chira" }[s.river_id] || s.river_id);
  return `rios.html?estacion=${encodeURIComponent(s.code)}#g-${encodeURIComponent(group)}`;
}

function longDate(iso) {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat("es-PE", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
  return `el ${f.format(d).replace(/ de (\d{4})$/, " de $1")} a las ${hour(iso)}`;
}

// Texto de SENAMHI para un nivel: solo un aviso vigente de ese nivel para la misma estación o para el mismo
// río (el de la estación o su cuenca), primero el de la estación y, entre varios, el más reciente. Se nombra
// el aviso, la estación, el río y la fecha. Sin aviso de ese nivel para ese río, se dice.
function levelText(level, s, data) {
  const squash = (t) => plain(stationLabel(t)).replace(/[^A-Z0-9]/g, "");
  const rivers = [s.river, s.basin].map(plain);
  const own = (w) => squash(w.station) === squash(s.name) && (!riverOf(w) || rivers.includes(plain(riverOf(w))));
  const list = (data.hydro_warnings || []).filter((w) => w.level === level && w.danger && (own(w) || (riverOf(w) && rivers.includes(plain(riverOf(w))))));
  // Se dice de qué consulta: con la lista sin confirmar, la última que trajo avisos.
  if (!list.length) return `No había un aviso ${level} de SENAMHI para este río en la consulta ${ofTime(heldSince(data, "hydro") || warningsCheckedAt(data))}.`;
  const w = list.slice().sort((a, b) => (own(b) ? 1 : 0) - (own(a) ? 1 : 0) || String(b.issued_utc || "").localeCompare(String(a.issued_utc || "")))[0];
  const first = w.danger.split(". ")[0].replace(/\.$/, "");
  const river = riverOf(w) ? `, río ${esc(riverOf(w))}` : "";
  return `En el aviso N.° ${esc(w.number)} (${esc(level)}) para ${esc(stationLabel(w.station))}${river}, del ${day(w.issued_utc)}, SENAMHI escribe «${esc(first.charAt(0).toLowerCase() + first.slice(1))}».`;
}

function sourcesHtml(row, area) {
  const link = (s) => (s.url ? `<a href="${safeUrl(s.url)}" rel="noopener">${esc(s.label)}</a>` : esc(s.label));
  const list = row.sources || [];
  const more = list.length > 2 ? ` y ${list.length - 2} más (<a href="impactos.html#${esc(area.id)}">ver todas</a>)` : "";
  return `Fuente: ${list.slice(0, 2).map(link).join("; ")}${more}. Confianza: ${CONF[row.confidence] || esc(row.confidence)}.`;
}

// Peldaños de «Cómo afecta este nivel a la zona», de mayor a menor caudal: umbrales de SENAMHI, máximos
// históricos y de temporada, hechos de impacts.yml del área (con su fuente) y el dato de ahora.
function ladderHtml(s, data, area) {
  const rungs = [];
  const th = s.thresholds || {};
  for (const [k, level] of [["red", "rojo"], ["orange", "naranja"], ["yellow", "amarillo"]]) {
    if (th[k] === null || th[k] === undefined) continue;
    rungs.push({ v: th[k], node: `n-${TONE[level]}`, html: `${chip({ ...STATUS[level], label: `Umbral ${level}` })}<p class="t12 muted">${levelText(level, s, data)}</p>` });
  }
  const rows = area ? area.rows.slice() : [];
  const used = new Set();
  const rowRung = (r, title, extra) => ({
    v: r.flow,
    approx: r.flow_approx,
    node: r.flow_approx || r.confidence === "estimate" ? "dash" : "",
    html: `<p class="b">${esc(title || `${r.year} · ${r.kind === "record" && r.estimated ? "Máximo estimado" : KIND[r.kind] || "Qué pasó"}`)}</p>
      <p class="t12 muted">${esc(r.reference)}${extra || ""}. ${esc(r.text)}</p>
      <p class="t12 muted">${sourcesHtml(r, area)}</p>`,
  });
  for (const p of s.historical_peaks || []) {
    const year = String(p.date).slice(0, 4);
    const other = stationLabel(p.reference_station).toLowerCase() !== s.name.toLowerCase();
    const i = rows.findIndex((r, j) => !used.has(j) && String(r.year) === year && Math.abs(r.flow - p.value) < 1);
    if (i >= 0) {
      used.add(i);
      rungs.push(rowRung(rows[i], `${year} · ${p.event}`, other ? " (otra estación)" : ""));
    } else {
      rungs.push({ v: p.value, node: "", html: `<p class="b">${esc(year)} · ${esc(p.event)}</p>
        <p class="t12 muted">${esc(p.reference_station)}${other ? ", otra estación" : ""}. Fuente: <a href="${safeUrl(p.url)}" rel="noopener">${esc(p.source)}</a>.</p>` });
    }
  }
  // Un máximo de temporada y una fila de impacts.yml con el mismo valor y el mismo año son el mismo hecho:
  // van en un solo peldaño, con las dos fuentes.
  const archive = (sp) => `Archivo del observatorio con los datos horarios de SENAMHI${sp.data_from ? `, desde el ${day(sp.data_from)} ${sp.data_from.slice(0, 4)}` : ""}.`;
  for (const sp of s.season_peaks || []) {
    const i = rows.findIndex((r, j) => !used.has(j) && String(r.year) === String(sp.time_local).slice(0, 4) && Math.abs(r.flow - sp.value) < 1);
    if (i >= 0) {
      used.add(i);
      const r = rowRung(rows[i], `Máximo de la temporada ${sp.season}`);
      r.html += `<p class="t12 muted">${archive(sp)}</p>`;
      rungs.push(r);
      continue;
    }
    rungs.push({ v: sp.value, node: "", html: `<p class="b">Máximo de la temporada ${esc(sp.season)}</p>
      <p class="t12 muted">En esta estación, ${longDate(sp.time_local)}. ${archive(sp)}</p>` });
  }
  rows.forEach((r, j) => { if (!used.has(j)) rungs.push(rowRung(r)); });
  if (s.value !== null && s.time_local) {
    const live = isLive(s, data);
    const ref = live && hasThresholds(s) ? thresholdText(s) : "";
    const st = stateOf(s, data);
    const text = live ? `${capitalize(stateWords(s, data))}${ref ? `, ${ref.startsWith("sobre") ? "" : "al "}${ref}` : ""}.`
      : st.old ? `${capitalize(STATUS[s.status].label.toLowerCase())} en el último dato; sin dato desde entonces.` : "Sin dato reciente.";
    rungs.push({ v: s.value, now: true, node: "n-now", html: `<p class="b">${live ? `Ahora, a las ${hour(s.time_local)}` : `Último dato, ${atTime(s.time_local)}`}</p>
      <p class="t12 muted">${text}</p>` });
  }
  rungs.sort((a, b) => b.v - a.v || (a.now ? 1 : 0) - (b.now ? 1 : 0));
  return `<p class="ladder-unit t12 muted">${unitLabel(s.unit)}</p><div class="ladder">${rungs.map((r) => `<div class="rung${r.now ? " now" : ""}">
      <span class="v num">${r.approx ? "~" : ""}${num(r.v, decimals(s.unit))}</span><span class="rail"><span class="node ${r.node}"></span></span>
      <div class="txt">${r.html}</div></div>`).join("")}</div>`;
}

// Orden de las zonas de impacts.yml en la escala de una estación, cuando tiene más de una (decisión del
// 5-dic: en Eguiguren, primero la ciudad, como en la maqueta). Las demás, en el orden del archivo.
const AREA_ORDER = { "210503": ["ciudad", "bajo-piura"] };

function areasOf(s) {
  if (!state.impacts) return [];
  const list = state.impacts.areas.filter((a) => a.station_code === s.code);
  const order = AREA_ORDER[s.code] || [];
  const rank = (a) => (order.includes(a.id) ? order.indexOf(a.id) : order.length);
  return list.map((a, i) => [a, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([a]) => a);
}

const shortArea = (a) => a.title.replace(/\s*\(.*\)$/, "").split(",")[0];

function renderLadder() {
  const box = $("ladder-box");
  const s = stationByCode(state.code);
  if (!box || !s) return;
  const areas = areasOf(s);
  const area = areas.find((a) => a.id === state.area) || areas[0] || null;
  const th = hasThresholds(s);
  if (!th && !area && !(s.historical_peaks || []).length && !(s.season_peaks || []).length) {
    box.innerHTML = `<p class="t12 muted">SENAMHI no publica umbrales para esta estación y no hay máximos históricos con fuente.</p>`;
    return;
  }
  const tabs = areas.length > 1
    ? `<div class="seg area-tabs" role="group" aria-label="Zona">${areas.map((a) => `<button type="button" data-area="${esc(a.id)}" aria-pressed="${a === area}">${esc(shortArea(a))}</button>`).join("")}</div>`
    : "";
  const intro = `Umbrales de SENAMHI y lo que pasó en crecidas anteriores, de mayor a menor caudal.${area ? ` Fuentes de cada hecho en <a href="impactos.html#${esc(area.id)}">Qué pasó en cada zona</a>.` : ""}`;
  const failed = state.impactsFailed ? `<p class="t12 muted">No se pudieron cargar los hechos de crecidas anteriores. Están en <a href="impactos.html">Qué pasó en cada zona</a>.</p>` : "";
  box.innerHTML = `${tabs}
    ${area ? `<p class="t12"><strong>${esc(area.title)}.</strong> ${esc(area.note)}</p>` : ""}
    <p class="t12 muted">${intro}</p>${failed}
    ${ladderHtml(s, state.data, area)}
    ${area && area.gaps ? `<p class="t12 muted">Sin dato verificado: ${esc(area.gaps)}</p>` : ""}`;
  box.querySelectorAll("[data-area]").forEach((b) => b.addEventListener("click", () => { state.area = b.dataset.area; renderLadder(); }));
}

async function loadImpacts() {
  if (state.impacts || state.impactsLoading) return;
  state.impactsLoading = true;
  try {
    const res = await fetch(IMPACTS_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    state.impacts = await res.json();
    state.impactsFailed = false;
  } catch (_) {
    state.impactsFailed = true;
  } finally {
    state.impactsLoading = false;
  }
  if (state.view === "station") renderLadder();
}

// Con menos datos que estos en 24 horas no se calcula la media.
const MIN_24H = 12;

// Últimas 24 horas antes del último dato: último, media, máximo y mínimo, con su hora. Con menos de
// MIN_24H datos no hay media (mean null).
function last24(s) {
  const pts = seriesOf(s).filter(([, v]) => v !== null);
  if (!pts.length) return null;
  const tEnd = pts[pts.length - 1][0];
  const win = pts.filter(([t]) => t > tEnd - DAY_MS);
  const max = win.reduce((a, p) => (p[1] > a[1] ? p : a));
  const min = win.reduce((a, p) => (p[1] < a[1] ? p : a));
  const mean = win.length >= MIN_24H ? win.reduce((a, p) => a + p[1], 0) / win.length : null;
  return { last: pts[pts.length - 1], mean, max, min, n: win.length };
}

// Llegada a la ciudad desde una estación de aguas arriba (Ñácara, Tambogrande). Estimación del observatorio.
function arrivalNote(s, data) {
  const links = (s.downstream || []).filter((l) => isCity(l) && typeof l.hours_min === "number");
  if (!links.length || s.value === null || !s.time_local) return "";
  const name = esc(s.name.replace("Puente ", ""));
  const arr = arrival(s, data);
  const live = isLive(s, data);
  const hours = `entre ${num(Math.min(...links.map((l) => l.hours_min)))} y ${num(Math.max(...links.map((l) => l.hours_max)))} horas`;
  let text;
  if (arr.moving) text = live ? `El agua que pasa ahora por ${name} llegaría a la ciudad ${arr.text}.` : `Con el último dato, el agua que pasó por ${name} ${atTime(s.time_local)} llegaría a la ciudad ${arr.text}.`;
  else if (arr.passed && live) text = "La hora estimada de llegada a la ciudad ya pasó.";
  else if (live && passedPeak(s) !== null) text = `Pasó una crecida hace ${passedPeak(s)} h (máximo de ${val(s.peak_72h.value, s.unit)}): esa agua puede estar en camino a la ciudad.`;
  else text = `Si el caudal sube aquí, el agua llega a la ciudad ${hours} después.`;
  return `<div class="note">${icon("history", "s")}<p><span class="estimate">Estimación</span>${text} Tiempo calculado por el observatorio con las crecidas de 2026; no es un pronóstico oficial.</p></div>`;
}

function stationHtml(s, data) {
  const live = isLive(s, data);
  const what = s.variable === "level" ? "Nivel" : "Caudal";
  const warn = warningFor(s, data);
  const sp = seasonPeakNow(s);
  const month = monthLongFmt.format(new Date(data.generated_at_utc)).toLowerCase();
  // Con cuatro cifras o más, el caudal va a lo ancho y los otros dos datos debajo.
  const wide = s.value !== null && Math.abs(s.value) >= 1000;
  const crests = (s.historical_peaks || []).length > 0;
  const csvMonth = s.time_local ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(new Date(s.time_local)).slice(0, 7) : null;
  const trendWord = live && s.trend.label ? TREND_WORD[s.trend.label] : "Sin dato";
  const delta = live ? (s.trend.delta_6h !== null ? `${signed(s.trend.delta_6h, s.unit)} en 6 h` : s.trend.delta_3h !== null ? `${signed(s.trend.delta_3h, s.unit)} en 3 h` : "") : "Sin dato reciente";
  const stNote = s.value === null || !s.time_local ? "Sin dato en 72 horas"
    : !live ? lastData(s, data)
    : !hasThresholds(s) ? "SENAMHI no publica umbrales para esta estación"
    : capitalize(thresholdText(s));
  const areas = areasOf(s);
  const h24 = last24(s);
  const actions = data.actions || [];
  const quote = (a) => `<div class="card quote"><span class="b">${esc(a.title)}</span><blockquote>«${esc(a.quote)}»</blockquote><a href="${safeUrl(a.url)}" rel="noopener">${esc(a.source)}</a></div>`;
  const official = officialDiffers(s, data)
    ? `<div class="note">${icon("info", "s")}<p>El mapa del Observatorio SENAMHI muestra esta estación en ${STATUS[s.status_official].label.toLowerCase()}. El color de aquí sale de comparar el último dato con los umbrales de SENAMHI. Si no coinciden, guíese por los avisos de SENAMHI.</p></div>`
    : "";
  return `
    <div class="row between">
      <button class="back only-d" type="button" data-close>${icon("chevron-left")}Todos los ríos</button>
      <span class="only-m"></span>
      <button class="icon-btn" type="button" data-close aria-label="Cerrar y volver al resumen">${icon("x")}</button>
    </div>
    <div class="st-head" style="margin-top: -16px">
      <p class="label">${esc(RIVER_NAME[s.river_id] || s.river)} · ${esc(s.place)}</p>
      <h2 id="st-title" tabindex="-1">${esc(s.name)}</h2>
      ${s.note ? `<p class="t12 muted">${esc(s.note)}</p>` : ""}
    </div>
    <div class="sec" style="gap: 16px">
      <div class="tiles${wide ? " wide" : ""}">
        <div class="card tile flow${live ? "" : " old"}">
          <div class="t12 muted">${what}${info(s.unit === "m" ? "m" : "m3/s")}</div>
          <span class="num"><span class="t36">${num(s.value, decimals(s.unit))}</span> <span class="t12">${unitLabel(s.unit)}</span></span>
          <span class="t12 muted">${!s.time_local ? "Sin dato en 72 horas" : live ? `Dato de las ${hour(s.time_local)}<span class="tile-src"> · provisional, de SENAMHI</span>` : `Último dato: ${dayHour(s.time_local)}, ${ago(s.time_local)}`}</span>
        </div>
        <div class="card tile">
          <div class="t12 muted">Tendencia${info(s.unit === "m" ? "tendencia-m" : "tendencia")}</div>
          <span class="row t20">${live && s.trend.label ? icon(TREND_ICON[s.trend.label]) : ""}${trendWord}</span>
          <span class="t12 muted num">${delta}</span>
        </div>
        <div class="card tile">
          <div class="t12 muted">Estado${hasThresholds(s) ? info("umbral") : ""}</div>
          <span class="row" style="flex-wrap: wrap">${stationPill(s, data)}</span>
          <span class="t12 muted">${stNote}</span>
        </div>
      </div>
      ${warn ? `<div class="warn l-${esc(warn.level)}">${icon("triangle-alert")}<div><p class="b">Aviso de SENAMHI N.° ${esc(warn.number)} · ${esc(warn.level)}${warn.status === "Próximo" ? " · próximo" : ""}</p><p>«${esc(warn.danger)}» <a href="avisos.html">Ver el aviso</a></p>${heldSince(data, "hydro") && !overWithoutWarning(s, data) ? `<p class="t12">${heldText(data, "hydro", true)}</p>` : ""}</div></div>` : ""}
      ${overWithoutWarning(s, data) ? `<div class="note nowarn">${icon("circle-alert", "s")}<p>${noWarningHtml(s, data)}</p></div>` : ""}
      ${official}
      ${dataNotesHtml(s, data)}
      ${arrivalNote(s, data)}
      <div class="note">${icon("info", "s")}<p>${sp ? `Máximo de esta temporada: ${val(sp.value, s.unit)} (${dayHour(sp.time_local)}). ` : ""}El observatorio todavía no tiene años suficientes de datos para calcular el rango normal de ${month}.</p></div>
    </div>

    <section class="sec" aria-labelledby="h-hydro">
      <div class="sec-head">
        <h3 id="h-hydro">${state.mode === "season" ? `${what}: máximo de cada día en la temporada` : `${what} de las últimas 72 horas`}</h3>
        <div class="seg" role="group" aria-label="Periodo"><button type="button" data-mode="72" aria-pressed="${state.mode === "72"}">72 h</button><button type="button" data-mode="season" aria-pressed="${state.mode === "season"}">Temporada</button></div>
      </div>
      ${crests ? `<button class="switch" type="button" role="switch" aria-checked="${state.crests}" id="crests"><span class="tr"></span>Mostrar máximos históricos</button>` : ""}
      <div class="hydro" id="hydro"><span class="sk"></span></div>
      <p class="t12 muted" id="hydro-note"></p>
      <details class="table"><summary><span>Ver los datos en tabla</span></summary><div class="table-scroll" id="hydro-table"></div></details>
    </section>

    ${h24 ? `<section class="sec" aria-labelledby="h-24">
      <h3 id="h-24">${live ? "Últimas 24 horas" : "Las 24 horas antes del último dato"}</h3>
      <table class="tbl"><tbody>
        <tr><th scope="row">Último dato (${live ? hour(h24.last[0]) : dayHour(h24.last[0])})</th><td class="num b">${val(h24.last[1], s.unit)}</td></tr>
        ${h24.mean !== null ? `<tr><th scope="row">Media</th><td class="num">${val(h24.mean, s.unit)}</td></tr>` : ""}
        <tr><th scope="row">Máximo (${dayHour(h24.max[0])})</th><td class="num">${val(h24.max[1], s.unit)}</td></tr>
        <tr><th scope="row">Mínimo (${dayHour(h24.min[0])})</th><td class="num">${val(h24.min[1], s.unit)}</td></tr>
      </tbody></table>
      <p class="t12 muted">${h24.mean !== null ? `Calculado por el observatorio con ${h24.n} datos horarios de SENAMHI.` : `Solo ${h24.n === 1 ? "1 dato" : `${h24.n} datos`} en las últimas 24 horas: no se calcula la media.`}</p>
    </section>` : ""}

    <section class="sec" aria-labelledby="h-ladder">
      <h3 id="h-ladder">Cómo afecta este nivel a la zona</h3>
      <div class="sec" id="ladder-box" style="gap: 16px"><span class="sk" style="height: 120px"></span></div>
    </section>

    <section class="sec" aria-labelledby="h-que">
      <div><h3 id="h-que">Qué hacer</h3><p class="t12 muted" style="margin: 8px 0 0">La alerta y la orden de evacuar las dan su municipalidad, el COER Piura o INDECI, no este observatorio ni el color del río.</p></div>
      ${actions.slice(0, 2).map(quote).join("")}
      ${actions.length > 2 ? `<details class="fold" style="margin: 0"><summary><span>Otras recomendaciones de INDECI (${actions.length - 2})</span></summary><div class="sec" style="gap: 8px">${actions.slice(2).map(quote).join("")}</div></details>` : ""}
      <ul class="phones">${(data.contacts || []).map((c) => `<li><a class="phone-row" href="tel:${esc(c.number)}"><span class="phone num">${esc(c.number)}</span><span>${esc(c.label)}</span></a></li>`).join("")}</ul>
      <p class="t12" style="margin: 0"><a href="que-hacer.html">Ver todas las recomendaciones y teléfonos</a></p>
    </section>

    <section class="sec" aria-labelledby="h-more">
      <h3 id="h-more">Más sobre esta estación</h3>
      <div class="links">
        ${areas.map((a) => `<a class="lk" href="impactos.html#${esc(a.id)}">${icon("history")}<span>Qué pasó en ${esc(shortArea(a))} en crecidas anteriores</span>${icon("chevron-right", "s")}</a>`).join("")}
        <a class="lk" href="rio.html">${icon("book-open")}<span>Cómo funciona el río</span>${icon("chevron-right", "s")}</a>
        ${csvMonth ? `<a class="lk" href="data/history/${csvMonth}/${encodeURIComponent(s.code)}.csv" download>${icon("download")}<span>Descargar los datos del mes (CSV)</span>${icon("chevron-right", "s")}</a>` : ""}
        <a class="lk" href="${riosHref(s)}">${icon("list")}<span>Ver en Gráficos por río</span>${icon("chevron-right", "s")}</a>
        <a class="lk" href="${safeUrl(s.source_url || (data.project || {}).senamhi_url || SENAMHI_URL)}" rel="noopener">${icon("external-link")}<span>Ver en el Observatorio SENAMHI</span>${icon("chevron-right", "s")}</a>
      </div>
    </section>

    <section class="sec share" aria-labelledby="h-share">
      <h3 id="h-share">Compartir el boletín</h3>
      <div class="share-btns">
        <a class="btn wa" data-share="wa" href="data/boletin.txt" rel="noopener">${icon("message-circle", "s")}Enviar por WhatsApp</a>
        <button class="btn" data-share="copy" type="button">${icon("copy", "s")}Copiar texto</button>
        <a class="btn" href="data/boletin.png" download="observatorio-rio-piura.png">${icon("download", "s")}Descargar imagen</a>
      </div>
      <p class="t12 muted" data-share="msg" role="status" style="margin: 0"></p>
    </section>

    <p class="legal">Este observatorio no es una fuente de alerta oficial. La alerta y la orden de evacuar las dan su municipalidad, el COER Piura o INDECI. Los umbrales y avisos son de SENAMHI; las tendencias y los tiempos de llegada son estimaciones del observatorio, no un pronóstico oficial. Datos provisionales de SENAMHI, sujetos a revisión.</p>`;
}

function renderStation(animate) {
  const s = stationByCode(state.code);
  const view = $("view-station");
  if (!s) { showSummary(false); return; }
  destroyPlot();
  view.innerHTML = stationHtml(s, state.data);
  view.classList.remove("enter");
  if (animate && !REDUCED.matches) {
    void view.offsetWidth;
    view.classList.add("enter");
  }
  view.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeStation));
  view.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  const sw = $("crests");
  if (sw) sw.addEventListener("click", () => { state.crests = !state.crests; sw.setAttribute("aria-checked", String(state.crests)); drawHydro(false); });
  bindShare(view);
  if (state.impacts || state.impactsFailed) renderLadder();
  else loadImpacts();
  drawHydro(!!animate);
}

async function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll("#view-station [data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  const s = stationByCode(state.code);
  const what = s && s.variable === "level" ? "Nivel" : "Caudal";
  $("h-hydro").textContent = mode === "season" ? `${what}: máximo de cada día en la temporada` : `${what} de las últimas 72 horas`;
  if (mode === "season" && !state.season) {
    state.seasonFailed = false;
    drawHydro(false);
    try {
      const res = await fetch(SEASON_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.season = await res.json();
    } catch (_) {
      // No se guarda el fallo: al tocar «Temporada» otra vez se vuelve a intentar.
      state.season = null;
      state.seasonFailed = true;
    }
  }
  drawHydro(true);
}

// ---------- Hidrograma (uPlot) ----------

let uplotReady = null;
function ensureUplot() {
  if (window.uPlot) return Promise.resolve(true);
  if (!uplotReady) {
    loadCss(UPLOT_CSS);
    uplotReady = loadScript(UPLOT_JS).then(() => true, () => { uplotReady = null; return false; });
  }
  return uplotReady;
}

function destroyPlot() {
  if (state.plotWatch) { state.plotWatch.disconnect(); state.plotWatch = null; }
  if (state.plot) { state.plot.destroy(); state.plot = null; }
}

// Alto del gráfico: más bajo en el celular.
const plotHeight = () => (DESK.matches ? 240 : 200);

// Ancho en píxeles de un texto con la letra de los ejes, para que el eje Y deje sitio a «1 000».
let measureCtx = null;
function textWidth(str) {
  measureCtx = measureCtx || document.createElement("canvas").getContext("2d");
  measureCtx.font = AXIS_FONT;
  return measureCtx.measureText(str).width;
}

// Escala: el máximo de la serie o el umbral siguiente, si no está más de tres veces arriba; con los máximos
// históricos, hasta el mayor de ellos.
function yTop(values, th, crests) {
  const limits = TH_KEYS.map((k) => th[k]).filter((v) => v !== null && v !== undefined);
  const vmax = Math.max(...values);
  let hi = vmax;
  const next = limits.find((v) => v > vmax);
  if (next !== undefined && (vmax <= 0 || next <= vmax * 3)) hi = next;
  if (crests.length) hi = Math.max(hi, ...crests.map((c) => c.value));
  if (!(hi > 0)) hi = 1;
  return hi * 1.12;
}

async function drawHydro(animate) {
  const box = $("hydro");
  const s = stationByCode(state.code);
  if (!box || !s) return;
  destroyPlot();
  const data = state.data;
  const unit = s.unit;
  let pts, tMin, tMax, days = false;
  if (state.mode === "season") {
    const item = state.season ? state.season.stations.find((x) => x.code === s.code) : null;
    if (!state.season) {
      box.innerHTML = state.seasonFailed
        ? `<p class="t12 muted">No se pudo cargar la temporada. Revise su conexión y toque «Temporada» otra vez.</p>`
        : `<span class="sk"></span><span class="sr-only">Cargando la temporada.</span>`;
      $("hydro-table").innerHTML = "";
      $("hydro-note").textContent = "";
      return;
    }
    if (!item || item.daily_max.length < 2) {
      box.innerHTML = `<p class="t12 muted">Todavía no hay datos guardados de la temporada para esta estación.</p>`;
      $("hydro-table").innerHTML = "";
      $("hydro-note").textContent = "";
      return;
    }
    pts = item.daily_max.map(([d, v]) => [new Date(d + "T12:00:00-05:00").getTime(), v]);
    tMin = pts[0][0]; tMax = pts[pts.length - 1][0]; days = true;
    $("hydro-table").innerHTML = `<table><thead><tr><th scope="col">Día</th><th scope="col" class="r">Máximo (${unitLabel(unit)})</th></tr></thead><tbody>${
      item.daily_max.slice().reverse().map(([d, v]) => `<tr><td>${dateLabel(d)} ${d.slice(0, 4)}</td><td class="r num">${num(v, decimals(unit))}</td></tr>`).join("")}</tbody></table>`;
  } else {
    ({ tMin, tMax } = window72());
    pts = seriesOf(s).filter(([t]) => t >= tMin && t <= tMax);
    $("hydro-table").innerHTML = `<table><thead><tr><th scope="col">Hora (Perú)</th><th scope="col" class="r">${unitLabel(unit)}</th></tr></thead><tbody>${
      pts.slice().reverse().map(([t, v]) => `<tr><td>${dayHour(t)}</td><td class="r num">${num(v, decimals(unit))}</td></tr>`).join("")}</tbody></table>`;
  }
  const values = pts.map(([, v]) => v).filter((v) => v !== null);
  if (values.length < 2) {
    box.innerHTML = `<p class="t12 muted">Sin datos suficientes para el gráfico.</p>`;
    $("hydro-note").textContent = "";
    return;
  }
  const th = s.thresholds || {};
  const crests = state.crests ? (s.historical_peaks || []) : [];
  const hi = yTop(values, th, crests);
  const hidden = TH_KEYS.filter((k) => th[k] !== null && th[k] !== undefined && th[k] > hi).map((k) => `${TH_NAME[k]} desde ${val(th[k], unit)}`);
  const notes = [];
  if (!isLive(s, data)) notes.push(s.time_local ? `Sin dato reciente: el último es del ${dayHour(s.time_local)} (${ago(s.time_local)}).` : "Sin dato en las últimas 72 horas.");
  if (hidden.length) notes.push(`Fuera de la escala: ${listJoin(hidden)}.`);
  if (crests.length && crests.some((c) => stationLabel(c.reference_station).toLowerCase() !== s.name.toLowerCase())) {
    notes.push(`Los máximos de ${listJoin(crests.map((c) => String(c.date).slice(0, 4)))} se midieron en ${listJoin([...new Set(crests.map((c) => c.reference_station))])}, otro punto del mismo río.`);
  }
  if (days) notes.push("Los cortes en la línea son días sin dato guardado.");
  if (s.thresholds_source === "config") notes.push("Umbrales de SENAMHI, según la copia que guarda el observatorio.");
  notes.push(`Umbrales y datos: ${s.source}.`);
  $("hydro-note").textContent = notes.join(" ");
  const last = pts.filter(([, v]) => v !== null).pop();
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", `${s.name}: ${days ? "máximo de cada día de la temporada" : "últimas 72 horas"}, entre ${val(Math.min(...values), unit)} y ${val(Math.max(...values), unit)}; último dato ${val(last[1], unit)} (${dayHour(last[0])}).${hasThresholds(s) ? ` Umbrales de SENAMHI: ${TH_KEYS.filter((k) => th[k] !== null && th[k] !== undefined).map((k) => `${TH_NAME[k]} ${val(th[k], unit)}`).join(", ")}.` : ""} Los datos están en la tabla de abajo.`);

  if (!(await ensureUplot())) {
    box.innerHTML = `<p class="t12 muted">No se pudo cargar el gráfico. Los datos están en la tabla.</p>`;
    return;
  }
  if (stationByCode(state.code) !== s || $("hydro") !== box) return;
  // En la hoja inferior el contenedor puede no tener ancho todavía: se espera a que lo tenga.
  if (!box.clientWidth && window.ResizeObserver) {
    const wait = new ResizeObserver(() => {
      if (!box.clientWidth) return;
      wait.disconnect();
      if (state.plotWatch === wait) state.plotWatch = null;
      if ($("hydro") === box) drawHydro(animate);
    });
    state.plotWatch = wait;
    wait.observe(box);
    return;
  }
  box.innerHTML = "";
  box.classList.toggle("enter", !!animate && !REDUCED.matches);
  // Un hueco de más de 3 horas (1,5 días en la temporada) corta la línea.
  const xs = [], ys = [];
  const gap = days ? 1.5 * DAY_MS : 3 * HOUR_MS;
  pts.forEach(([t, v], i) => {
    if (i && t - pts[i - 1][0] > gap) { xs.push((pts[i - 1][0] + t) / 2000); ys.push(null); }
    xs.push(t / 1000); ys.push(v);
  });
  const c = (n) => cssVar(n, box);
  // Lo que dibujan los ganchos va en píxeles del lienzo: ahí sí se multiplica por la densidad. Se lee en
  // cada dibujo, porque cambia con el zoom del navegador sin que cambie el ancho del gráfico.
  const ratio = () => window.uPlot.pxRatio || devicePixelRatio || 1;
  const fontOf = (pr, weight = "") => `${weight}${Math.round(12 * pr)}px Inter, "Segoe UI", system-ui, sans-serif`;
  const chartC = c("--chart");
  const levels = [["yellow", "--s-amarillo", "38", "--th-yellow", "Amarillo"], ["orange", "--s-naranja", "33", "--th-orange", "Naranja"], ["red", "--s-rojo", "1f", "--th-red", "Rojo"]];
  const shown = (k) => th[k] !== null && th[k] !== undefined && th[k] <= hi;
  const text = (ctx, pr, str, x, y, align, color, f) => {
    ctx.font = f; ctx.textAlign = align; ctx.lineJoin = "round"; ctx.setLineDash([]);
    ctx.lineWidth = 4 * pr; ctx.strokeStyle = c("--surface"); ctx.strokeText(str, x, y);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  };
  const drawBands = (u) => {
    const pr = ratio();
    const { ctx } = u;
    const { left, top, width, height } = u.bbox;
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top, width, height); ctx.clip();
    levels.forEach(([k, fill, alpha], i) => {
      if (!shown(k)) return;
      const nextV = levels.slice(i + 1).map(([kk]) => th[kk]).find((x) => x !== null && x !== undefined);
      const y0 = u.valToPos(th[k], "y", true), y1 = nextV !== undefined && nextV < hi ? u.valToPos(nextV, "y", true) : top;
      ctx.fillStyle = c(fill) + alpha;
      ctx.fillRect(left, y1, width, y0 - y1);
    });
    levels.forEach(([k, , , line]) => {
      if (!shown(k)) return;
      const y = Math.round(u.valToPos(th[k], "y", true)) + 0.5;
      ctx.strokeStyle = c(line); ctx.lineWidth = 1.5 * pr; ctx.setLineDash([6 * pr, 4 * pr]);
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + width, y); ctx.stroke();
    });
    ctx.restore();
  };
  // Rótulos de umbrales y máximos: cada uno prueba lugares arriba o abajo de su línea, a la izquierda o a la
  // derecha, y se queda con el primero que no pisa otro rótulo ni tapa la curva (8 px de aire).
  const drawLabels = (u) => {
    const pr = ratio(), font = fontOf(pr), bold = fontOf(pr, "600 ");
    const { ctx } = u;
    const { left, top, width, height } = u.bbox;
    const lh = 12 * pr;
    const boxes = [];
    const box = (x, y, tw, align) => {
      const x0 = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
      return [x0, y - lh, x0 + tw, y + lh / 4];
    };
    const hits = (b) => boxes.some((o) => b[0] < o[2] + 4 * pr && b[2] > o[0] - 4 * pr && b[1] < o[3] + 2 * pr && b[3] > o[1] - 2 * pr);
    const lineYs = levels.filter(([k]) => shown(k)).map(([k]) => u.valToPos(th[k], "y", true));
    const onLine = (b) => lineYs.some((ly) => ly > b[1] - 2 * pr && ly < b[3] + 2 * pr);
    // Distancia en px CSS entre el centro del rótulo y la curva, en el tramo que cubre el rótulo.
    const room = (b) => {
      const mid = (b[1] + b[3]) / 2;
      let d = Infinity;
      for (let i = 0; i < xs.length; i++) {
        if (ys[i] === null) continue;
        const px = u.valToPos(xs[i], "x", true);
        if (px >= b[0] - 4 * pr && px <= b[2] + 4 * pr) d = Math.min(d, Math.abs(u.valToPos(ys[i], "y", true) - mid));
      }
      return d / pr;
    };
    // spots: [alineación, desplazamiento vertical]. avoidLines: los máximos no se escriben sobre un umbral.
    const place = (str, f, y, spots, avoidLines) => {
      ctx.font = f;
      const tw = ctx.measureText(str).width;
      const opts = spots.map(([align, dy]) => {
        const x = align === "right" ? left + width - 6 * pr : align === "center" ? left + width / 2 : left + 6 * pr, ty = y + dy;
        return { x, y: ty, align, b: box(x, ty, tw, align) };
      }).filter((o) => o.b[1] >= top && o.y <= top + height - 2 * pr);
      if (!opts.length) return null;
      const free = (o) => !hits(o.b) && !(avoidLines && onLine(o.b));
      // 8 px de aire más medio alto de letra, medido desde el centro del rótulo. Si no hay lugar libre, mejor
      // cruzar una línea que pisar otro rótulo.
      const pick = opts.find((o) => free(o) && room(o.b) >= 14) || opts.find(free) || opts.find((o) => !hits(o.b))
        || opts.slice().sort((a, b) => room(b.b) - room(a.b))[0];
      boxes.push(pick.b);
      return pick;
    };
    ctx.save();
    for (const p of crests) {
      const y = Math.round(u.valToPos(p.value, "y", true)) + 0.5;
      ctx.strokeStyle = c("--ink-2"); ctx.lineWidth = 1 * pr; ctx.setLineDash([2 * pr, 3 * pr]);
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + width, y); ctx.stroke();
    }
    const above = -4 * pr, below = 15 * pr;
    levels.forEach(([k, , , line, name]) => {
      if (!shown(k)) return;
      const label = `${name} · ${num(th[k], decimals(unit))}`;
      const o = place(label, bold, u.valToPos(th[k], "y", true), [["left", above], ["right", above], ["left", below], ["right", below]], false);
      if (o) text(ctx, pr, label, o.x, o.y, o.align, c(line), bold);
    });
    for (const p of crests) {
      const other = stationLabel(p.reference_station).toLowerCase() !== s.name.toLowerCase();
      // En pantallas angostas el rótulo va corto; la nota de abajo dice dónde se midió.
      const label = narrow ? `${String(p.date).slice(0, 4)} · ${num(p.value)}` : `${String(p.date).slice(0, 4)} · ${num(p.value)} ${unitLabel(unit)}${other ? " (otra estación)" : ""}`;
      const y = Math.round(u.valToPos(p.value, "y", true)) + 0.5;
      const o = place(label, font, y, [["right", above], ["right", below], ["left", above], ["left", below], ["center", above], ["center", below]], true);
      if (o) text(ctx, pr, label, o.x, o.y, o.align, c("--ink-2"), font);
    }
    // Último dato: un punto al final de la línea.
    const i = ys.length - 1 - [...ys].reverse().findIndex((v) => v !== null);
    if (i >= 0 && i < ys.length) {
      const x = u.valToPos(xs[i], "x", true), y = u.valToPos(ys[i], "y", true);
      ctx.setLineDash([]);
      ctx.fillStyle = chartC; ctx.strokeStyle = c("--surface"); ctx.lineWidth = 2 * pr;
      ctx.beginPath(); ctx.arc(x, y, 4 * pr, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  };
  const tip = document.createElement("div");
  tip.className = "hydro-tip";
  tip.hidden = true;
  const moveTip = (u) => {
    const i = u.cursor.idx;
    if (i === null || i === undefined || ys[i] === null || u.cursor.left < 0) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.innerHTML = `${days ? day(xs[i] * 1000) : dayHour(xs[i] * 1000)}<b class="num">${val(ys[i], unit)}</b>`;
    const ox = u.over.offsetLeft, x = u.valToPos(xs[i], "x") + ox;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(box.clientWidth - w, x - w / 2))}px`;
    tip.style.top = `${Math.max(0, u.valToPos(ys[i], "y") + u.over.offsetTop - 64)}px`;
  };
  const limaMidnights = (u, ax, min, max) => {
    const out = [];
    for (let t = Math.ceil((min * 1000 - 5 * HOUR_MS) / DAY_MS) * DAY_MS + 5 * HOUR_MS; t <= max * 1000; t += DAY_MS) out.push(t / 1000);
    return out;
  };
  const width = Math.max(240, box.clientWidth);
  const height = plotHeight();
  const narrow = width < 480;
  const fmtY = (v) => num(v, decimals(unit));
  const opts = {
    width, height,
    padding: [12, 8, 0, 0],
    legend: { show: false },
    cursor: { y: false, drag: { x: false, y: false, setScale: false }, points: { size: 8, width: 2, fill: chartC, stroke: c("--surface") } },
    scales: { x: { time: true, range: () => [tMin / 1000, tMax / 1000] }, y: { range: () => [0, hi] } },
    tzDate: (ts) => window.uPlot.tzDate(new Date(ts * 1000), TZ),
    axes: [
      {
        stroke: c("--muted"), font: AXIS_FONT, size: 32, gap: 6, space: narrow ? 64 : 80,
        grid: { stroke: c("--line"), width: 1, dash: [2, 4] }, ticks: { show: false },
        splits: days ? undefined : limaMidnights,
        // «8 dic»: «mar 8» se leía como «8 mar» (marzo). Igual que en Gráficos por río.
        values: (u, sp) => sp.map((v) => day(v * 1000)),
      },
      {
        stroke: c("--muted"), font: AXIS_FONT, gap: 6, space: 28,
        // Ancho fijo de 48 px, o más si el número más largo no cabe.
        size: (u, vals) => Math.max(48, Math.ceil(Math.max(0, ...(vals || []).map((t) => textWidth(String(t))))) + 14),
        grid: { stroke: c("--line"), width: 1 }, ticks: { show: false },
        values: (u, sp) => sp.map(fmtY),
      },
    ],
    series: [{}, { stroke: chartC, width: 2, fill: chartC + "1f", points: { show: false }, spanGaps: false }],
    hooks: { drawAxes: [drawBands], draw: [drawLabels], setCursor: [moveTip] },
  };
  state.plot = new window.uPlot(opts, [xs, ys], box);
  box.appendChild(tip);
  // Si cambia el ancho del contenedor (giro del teléfono, panel, hoja), el gráfico se ajusta sin rehacerse.
  if (window.ResizeObserver) {
    let lastW = width;
    const plot = state.plot;
    const watch = new ResizeObserver(() => {
      const w = Math.max(240, box.clientWidth);
      if (!box.clientWidth || (w === lastW && plot.height === plotHeight()) || state.plot !== plot) return;
      lastW = w;
      tip.hidden = true;
      plot.setSize({ width: w, height: plotHeight() });
    });
    watch.observe(box);
    state.plotWatch = watch;
  }
  // En pantallas táctiles, arrastrar el dedo sobre el gráfico mueve el cursor.
  const over = state.plot.over;
  over.style.touchAction = "pan-y";
  over.addEventListener("pointermove", (ev) => {
    if (ev.pointerType === "mouse") return;
    const r = over.getBoundingClientRect();
    state.plot.setCursor({ left: ev.clientX - r.left, top: ev.clientY - r.top });
  });
  over.addEventListener("pointerleave", () => { tip.hidden = true; });
}

// ---------- Navegación entre el resumen y una estación ----------

function codeFromHash() {
  const m = location.hash.match(/^#estacion=([^&]+)/) || location.hash.match(/^#e-(.+)$/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (_) { return null; }
}

function openStation(code, opts = {}) {
  if (!stationByCode(code)) return;
  if (opts.from) state.origin = { el: opts.from, code };
  const url = "#estacion=" + encodeURIComponent(code);
  if (state.view === "station" && state.pushed) history.replaceState({ estacion: code }, "", url);
  else { history.pushState({ estacion: code }, "", url); state.pushed = true; }
  showStation(code, true);
}

function showStation(code, animate) {
  const s = stationByCode(code);
  if (!s) { showSummary(false); return; }
  const changed = state.code !== code;
  state.code = code;
  state.view = "station";
  if (changed) { state.area = null; state.crests = false; }
  $("view-summary").hidden = true;
  $("view-station").hidden = false;
  renderStation(animate);
  $("panel-scroll").scrollTop = 0;
  selectMarker(code);
  if (DESK.matches) showTip(null);
  if (!DESK.matches) sheet.set("full");
  focusMap(code);
  document.title = `${s.name} · Observatorio Río Piura`;
  const title = $("st-title");
  if (title) title.focus({ preventScroll: true });
}

function closeStation() {
  if (state.pushed && history.state && history.state.estacion) { history.back(); return; }
  history.replaceState(null, "", location.pathname + location.search);
  showSummary(true);
}

function showSummary(restore) {
  const code = state.code;
  state.view = "summary";
  state.code = null;
  state.pushed = false;
  destroyPlot();
  $("view-station").hidden = true;
  $("view-station").innerHTML = "";
  $("view-summary").hidden = false;
  selectMarker(null);
  if (!DESK.matches) sheet.set("half");
  document.title = "Observatorio Río Piura";
  if (!restore) return;
  // El foco vuelve a donde estaba: el punto del mapa, la tarjeta o la fila que abrió la estación.
  const o = state.origin;
  let el = o && o.el && o.el.isConnected ? o.el : null;
  if (!el && code) el = document.querySelector(`#summary [data-code="${CSS.escape(code)}"]`) || (map.markers.get(code) || {}).el;
  if (el && el.focus) el.focus({ preventScroll: false });
  state.origin = null;
}

window.addEventListener("popstate", () => {
  // «Ir al contenido» y otros saltos dentro de la página no abren ni cierran una estación.
  if (location.hash && !/^#(estacion=|e-)/.test(location.hash)) return;
  const code = codeFromHash();
  if (code && stationByCode(code)) { state.pushed = !!(history.state && history.state.estacion); showStation(code, true); }
  else if (state.view === "station") { state.pushed = false; showSummary(true); }
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && state.view === "station" && !ev.defaultPrevented) { ev.preventDefault(); closeStation(); }
});
// Con una estación abierta, «Ir al contenido» lleva a su título: el del resumen está oculto.
document.querySelector(".skip")?.addEventListener("click", (ev) => {
  if (state.view !== "station") return;
  ev.preventDefault();
  $("st-title")?.focus();
});

// ---------- Datos ----------

// Vuelve a dibujar un bloque con datos nuevos sin perder el foco ni los desplegables que el usuario abrió.
// El elemento con foco se reconoce por su etiqueta y sus atributos (y, si se puede, por su texto).
function redraw(container, fn) {
  const focusables = () => [...container.querySelectorAll("a, button, summary, [tabindex]")];
  const attrs = (el) => [el.tagName, el.id, ...["data-code", "data-share", "data-mode", "data-area", "data-close", "href"].map((a) => el.getAttribute(a))].join("|");
  const opened = [...container.querySelectorAll("details")].map((d) => d.open);
  const active = document.activeElement;
  const key = active && active !== container && container.contains(active) ? { attrs: attrs(active), text: active.textContent.trim() } : null;
  fn();
  container.querySelectorAll("details").forEach((d, i) => { if (opened[i]) d.open = true; });
  if (!key) return;
  const same = focusables().filter((el) => attrs(el) === key.attrs);
  const el = same.find((e) => e.textContent.trim() === key.text) || same[0];
  if (el) el.focus({ preventScroll: true });
}

function render(data, fromCache) {
  renderHeader(data, fromCache);
  $("skeleton").hidden = true;
  $("panel").removeAttribute("aria-busy");
  renderHeadline(data);
  redraw($("summary"), () => renderSummary(data));
  updateRavines(data);
  updateDistricts(data);
  updateMarkers(data);
  if (state.first) {
    state.first = false;
    // El boletín en texto queda plegado cuando hay datos; después, como lo deje el usuario.
    $("snapshot").open = false;
    // Enlaces viejos: rios.html#e-CODE llega aquí como #e-CODE; se cambia a #estacion=CODE.
    const code = codeFromHash();
    if (code && stationByCode(code)) {
      history.replaceState(null, "", "#estacion=" + encodeURIComponent(code));
      showStation(code, false);
    }
    afterFirstDraw();
  } else if (state.view === "station") {
    const top = $("panel-scroll").scrollTop;
    redraw($("view-station"), () => renderStation(false));
    $("panel-scroll").scrollTop = top;
  }
  if (state.view === "station") selectMarker(state.code);
}

function failed() {
  $("skeleton").hidden = true;
  $("panel").removeAttribute("aria-busy");
  const tag = $("live-tag");
  if (tag) tag.hidden = true;
  $("summary").innerHTML = `<div class="banner">${icon("circle-alert")}<span>No se pudieron cargar los datos. Abajo está el último boletín en texto. Consulte también el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span></div>`;
  $("snapshot").open = true;
  for (const code of [...map.markers.keys()]) dropMarker(code);
  renderLegend(null);
  afterFirstDraw();
}

// Después del primer dibujo, el mapa interactivo: solo si el navegador informa una conexión 4G sin ahorro de
// datos (desde 600 px de ancho), o si el usuario ya lo activó antes. Si no, el botón «Activar mapa
// interactivo» o, en pantallas más angostas, el mapa quieto con «Toque el mapa…». uPlot se pide al abrir la
// primera estación. También corre si no llegaron los datos, para que el mapa no quede quieto.
function afterFirstDraw() {
  if (map.started) return;
  map.started = true;
  const go = () => {
    // Lo que el usuario activó antes no se baja solo si hoy pide ahorrar datos.
    const saveData = !!(navigator.connection && navigator.connection.saveData);
    map.auto = (!NARROW.matches && connectionAllows()) || ((detailOn() || interactiveChosen()) && !saveData);
    map.offered = true;
    if (map.auto) setTimeout(() => { map.auto = false; startInteractive(); }, 400);
    offerMap();
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

let resizeTimer;
let lastWidth = innerWidth;
window.addEventListener("resize", () => {
  if (!DESK.matches) sheet.set(sheet.pos);
  if (innerWidth === lastWidth) return;
  lastWidth = innerWidth;
  clearTimeout(resizeTimer);
  // Sin ResizeObserver, el gráfico se rehace con el ancho nuevo.
  if (!window.ResizeObserver) resizeTimer = setTimeout(() => { if (state.view === "station" && state.plot) drawHydro(false); }, 200);
});
DESK.addEventListener && DESK.addEventListener("change", () => { sheet.set(sheet.pos); showTip(null); });
document.addEventListener("obs:tema", () => { if (state.view === "station" && state.plot) drawHydro(false); });

// Al iniciar: hoja, mapa con puntos grises y la etiqueta «EN VIVO» en gris mientras llegan los datos.
sheet.init();
initMap();
setupInfo();
// En el celular, al tocar «¿Cómo está mi zona?» la hoja sube entera: la lista de lugares queda a la vista (D62).
$("mz-q").addEventListener("focus", () => { if (!DESK.matches) sheet.set("full"); });
if (!readCache()) {
  const tag = $("live-tag");
  tag.hidden = false;
  tag.classList.add("sk");
  tag.setAttribute("aria-hidden", "true");
}
startData({ render, failed, tick: renderHeadline });
