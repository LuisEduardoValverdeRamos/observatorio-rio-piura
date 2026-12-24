"use strict";

// Lluvia por distrito (D74). Para cada uno de los 65 distritos de Piura, dos preguntas: qué espera SENAMHI (el aviso de
// lluvias por distrito, rain_warning_areas: el cruce del observatorio de D61) y cuánto llovió ayer (la lluvia diaria de
// SENAMHI, rain_day, en la estación del distrito o, si no tiene, en la más cercana). Lo esperado va siempre con borde
// punteado y la palabra «aviso»; lo medido, sólido. Nunca «no lloverá»: sin aviso, «sin aviso por ahora». Las reglas
// del aviso por distrito son las de Mi zona (placeRain, rainDayUnknown, comun.js). Arriba, antes de los distritos, la
// lluvia de la última hora en la sierra (D82, drawNow).

const LV_GEO_URL = "geo/distritos.json";
const LV_DAYS_URL = "data/rain_days.json";
const LV_ZONE_KEY = "observatorio-piura:mi-zona";
const LV_TOP = 8;
const LV_WEEKDAY = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const lv = { geo: null, geoFailed: false, days: null, ubigeo: null, open: -1, now: "" };

// ---------- Datos ----------

// Coordenadas de una estación: las de rain_geo.json (en la página) o, si no está, las de su código
// («P-4.6429_-80.5472_LANCONES»). [lat, lon] o null.
function stationLatLon(code, geo) {
  if (geo && geo[code]) return [geo[code][0], geo[code][1]];
  const m = /^P(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)/.exec(String(code));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// Nombre de una estación de SENAMHI («SAN MIGUEL» → «San Miguel»).
function stationName(name) {
  const small = new Set(["de", "del", "la", "las", "los", "el", "y"]);
  return String(name).toLowerCase().split(" ").map((w, i) => (i && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

// Las estaciones con lluvia de ayer (rain_day), cada una con su distrito (ubigeo) y sus coordenadas. El distrito sale del
// nombre que da SENAMHI; si dos distritos se llaman igual (Salitral) o ninguno se llama así, del punto de la estación.
// place: el nombre del distrito como en el mapa («Morropón», no «MORROPON»).
function rainStations(rd, districts, geo) {
  const byName = {};
  for (const d of districts) (byName[plain(d.name)] = byName[plain(d.name)] || []).push(d);
  return ((rd && rd.stations) || []).filter((s) => typeof s.value_mm === "number").map((s) => {
    const pt = stationLatLon(s.code, geo);
    const same = byName[plain(s.district)] || [];
    const d = same.length === 1 ? same[0] : (same.length ? same : districts).find((x) => pt && inDistrict(pt, x.geometry)) || null;
    return { ...s, ubigeo: d ? d.ubigeo : null, place: d ? d.name : stationName(s.district), pt };
  });
}

// La lluvia de ayer de cada distrito con estación: la de la estación con más lluvia. { ubigeo: estación }.
function rainByDistrict(stations) {
  const by = {};
  for (const s of stations) if (s.ubigeo && (!by[s.ubigeo] || s.value_mm > by[s.ubigeo].value_mm)) by[s.ubigeo] = s;
  return by;
}

// La estación con lluvia de ayer más cercana a un distrito sin estación: { station, km }, o null. Se mide desde su
// capital (capitals: {ubigeo: [nombre, lat, lon, {código: km}]}), el mismo punto de Mi zona, y con la distancia que da
// Mi zona a esa estación si la tiene, para que las dos páginas digan el mismo número (D76, C7); sin capital, desde el
// centro del distrito.
function nearestStation(d, stations, capitals = {}) {
  const cap = capitals[d.ubigeo];
  const from = cap ? [cap[1], cap[2]] : d.center;
  if (!from) return null;
  const known = (cap && cap[3]) || {};
  let best = null;
  for (const s of stations) {
    if (!s.pt) continue;
    const km = typeof known[s.code] === "number" ? known[s.code] : kmBetween(from, s.pt);
    if (!best || km < best.km) best = { station: s, km };
  }
  return best;
}

// Clave de una estación en rain_days.json: las dos primeras partes de su código («P-4.6429_-80.5472»).
function dayKey(code) {
  return String(code).split("_").slice(0, 2).join("_");
}

// Los siete días que terminan en el de la lista de ayer, con los mm de una estación: de rain_days.json y, para el último,
// de rain_day. [{ date, mm }] (mm null sin dato).
function weekOf(code, rd, days) {
  if (!rd || !rd.date) return [];
  const t0 = new Date(`${rd.date}T12:00:00Z`);
  const byDate = Object.fromEntries(((days && days.days) || []).map((d) => [d.date, d]));
  const own = Object.fromEntries((rd.stations || []).map((s) => [dayKey(s.code), s.value_mm]));
  const out = [];
  for (let k = 6; k >= 0; k--) {
    const t = new Date(t0);
    t.setUTCDate(t.getUTCDate() - k);
    const date = t.toISOString().slice(0, 10);
    const v = k === 0 ? own[dayKey(code)] : ((byDate[date] || {}).stations || {})[dayKey(code)];
    out.push({ date, mm: typeof v === "number" ? v : null });
  }
  return out;
}

// El aviso de hoy de cada distrito: { ubigeo: { level, share } } y los números de los avisos de hoy con mapa.
function todayLevels(data) {
  const areas = rainAreas(data);
  const day = areas ? areas.days.find((d) => d.date === todayLima()) : null;
  return { levels: (day && day.districts) || {}, numbers: day ? (day.warnings || []).map((w) => w.number) : [] };
}

// ---------- Textos ----------

const lvlName = (level) => capitalize(rainLevelText(level));
const shareWords = (r) => (typeof r.share === "number" && r.share < 1 ? rainShareText(r).trim() : "en todo el distrito");

// Lo que dice cada uno de los tres días del distrito (hoy, mañana y pasado): el nivel del aviso con la parte del
// distrito que cubre, «Aún no se sabe: falta el mapa del aviso N.° …» o «Sin aviso por ahora».
function dayCell(d, data, iso) {
  const areas = rainAreas(data);
  const day = areas ? areas.days.find((x) => x.date === iso) : null;
  const r = day ? placeRainDay(day, { kind: "distrito", ubigeo: d.ubigeo }) : null;
  if (r && r.level >= 2) return { level: r.level, share: r.share, text: `${lvlName(r.level)} ${shareWords(r)}` };
  const unknown = rainDayUnknown(data, iso);
  if (unknown.length) return { level: 0, text: `Aún no se sabe: falta el mapa del aviso ${warningNumbers(unknown)}` };
  return { level: 0, text: "Sin aviso por ahora" };
}

// «¿Va a llover en X?»: la frase de hoy. Nunca «no lloverá».
function expectText(d, data) {
  const today = todayLima();
  const cell = dayCell(d, data, today);
  const nums = todayLevels(data).numbers;
  if (cell.level >= 2) {
    const part = typeof cell.share === "number" && cell.share < 1;
    return `SENAMHI espera lluvia de ${rainLevelText(cell.level)} en ${part ? "parte del distrito" : "todo el distrito"}, según su aviso ${warningNumbers(nums)}.`;
  }
  if (/^Aún/.test(cell.text)) return `${cell.text}.`;
  const later = [1, 2].map((k) => dayCell(d, data, nextDay(today, k))).find((c) => c.level >= 2);
  return `Hoy no hay aviso de lluvias de SENAMHI para ${d.name}${later ? "; sí para los próximos días" : ""}.`;
}

// «Ayer, 26,4 mm: un día extremadamente lluvioso.»: la lluvia del día de la lista de SENAMHI, con su calificación.
function measuredText(s, rd) {
  const when = /^ayer/.test(relDay(rd.date)) ? "Ayer" : `El ${dateLabel(rd.date)}`;
  if (!(s.value_mm > 0)) return `${when} no llovió en ${stationName(s.name)} (0 mm).`;
  return `${when}, ${num(s.value_mm, 1)}${NBSP}mm${s.extreme ? `: un ${s.extreme.toLowerCase()}` : ""}.`;
}

// La frase de arriba: cuántos distritos tienen aviso de lluvias hoy y de qué nivel, hasta cuándo rige (de todos los
// avisos de lluvias vigentes, rainWarningsUntil) y dónde llovió más ayer.
function leadText(data, districts, byDistrict) {
  const { levels } = todayLevels(data);
  const counts = [4, 3, 2].map((l) => [l, districts.filter((d) => (levels[d.ubigeo] || {}).level === l).length]).filter(([, n]) => n);
  const total = counts.reduce((a, [, n]) => a + n, 0);
  const until = rainWarningsUntil(data);
  const unknown = rainTodayUnknown(data);
  let first;
  if (total) {
    first = `SENAMHI tiene aviso de lluvias para hoy en ${total === districts.length ? `los ${total}` : `${total} de los ${districts.length}`} distritos de Piura: ${listJoin(counts.map(([l, n]) => `${rainLevelText(l)} en ${n}`))}`
      + `${until ? `; rige hasta el ${dateLabel(until)}` : ""}.`;
    if (unknown.length) first += ` Falta el mapa por distrito del aviso ${warningNumbers(unknown)}.`;
  } else if (unknown.length) {
    first = `Hay aviso de lluvias de SENAMHI para hoy (${warningNumbers(unknown)}), pero aún falta su mapa por distrito.`;
  } else {
    first = "Hoy no hay aviso de lluvias de SENAMHI para Piura.";
  }
  const rd = data.rain_day;
  const top = Object.values(byDistrict).sort((a, b) => b.value_mm - a.value_mm)[0];
  if (!rd || !top) return first;
  const name = districts.find((d) => d.ubigeo === top.ubigeo).name;
  const when = /^ayer/.test(relDay(rd.date)) ? "Ayer" : `El ${dateLabel(rd.date)}`;
  return `${first} ${top.value_mm > 0 ? `${when}, donde más llovió fue ${name}: ${num(top.value_mm, 1)}${NBSP}mm.` : `${when} no llovió en ninguna estación de SENAMHI con dato.`}`;
}

// ---------- HTML ----------

const pill = (level) => (level >= 2 ? `<span class="lv-pill l${level}">${esc(lvlName(level))}</span>` : `<span class="lv-pill none">Sin aviso</span>`);

// «¿Llovió en X?»: la de su estación o, sin estación, la de la más cercana con su distancia; y siete barras.
function measuredHtml(d, data, stations, byDistrict) {
  const rd = data.rain_day;
  if (!rd) return `<p class="lv-a">Todavía no hay lluvia diaria de SENAMHI.</p>`;
  const own = byDistrict[d.ubigeo];
  const near = own ? null : nearestStation(d, stations, lv.capitals);
  const s = own || (near && near.station);
  if (!s) return `<p class="lv-a">${esc(d.name)} no tiene estación de lluvia.</p>`;
  const week = weekOf(s.code, rd, lv.days);
  const max = Math.max(1, ...week.map((w) => w.mm || 0));
  const bars = week.map((w, i) => {
    const last = i === week.length - 1;
    const label = last && /^ayer/.test(relDay(w.date)) ? "ayer" : LV_WEEKDAY[new Date(`${w.date}T12:00:00Z`).getUTCDay()];
    return `<li${last ? ' class="y"' : ""}><em>${w.mm === null ? "–" : num(w.mm, Number.isInteger(w.mm) ? 0 : 1)}</em><i style="height:${w.mm ? Math.max(1, Math.round(44 * w.mm / max)) : 0}px"></i><span>${label}</span></li>`;
  }).join("");
  const said = measuredText(s, rd);
  const head = own
    ? `<p class="lv-a">${esc(said)}</p>`
    : `<p class="lv-a">${esc(d.name)} no tiene estación de lluvia.</p><p class="lv-near">La más cercana es ${esc(stationName(s.name))}, a ${num(near.km, 1)}${NBSP}km${(lv.capitals || {})[d.ubigeo] ? ` de ${esc(lv.capitals[d.ubigeo][0])}, la capital del distrito` : ""}, en ${esc(s.place)}. ${esc(said)}</p>`;
  return `${head}<ul class="lv-week" aria-label="Milímetros de cada día en la estación ${esc(stationName(s.name))}">${bars}</ul>`
    + `<p class="lv-small">Milímetros de cada día, de 07:00 a 07:00, en la estación ${esc(stationName(s.name))}${own ? ", dentro del distrito" : ""}.</p>`;
}

function mineHtml(d, data, stations, byDistrict, places) {
  const today = todayLima();
  const days = [0, 1, 2].map((k) => {
    const iso = nextDay(today, k);
    const c = dayCell(d, data, iso);
    const name = k === 0 ? "Hoy" : k === 1 ? "Mañana" : capitalize(LV_WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]);
    return `<li class="${c.level >= 2 ? `l${c.level}` : "none"}"><b>${name}, ${dateLabel(iso)}</b>${esc(c.text)}</li>`;
  }).join("");
  const place = places[d.ubigeo];
  const link = place ? `<a class="lv-go" href="mi-zona.html#lugar=${esc(place)}">Ver todo sobre ${esc(d.name)} en Mi zona: río, quebradas y qué hacer</a>`
    : `<a class="lv-go" href="mi-zona.html">Mi zona: río, quebradas y qué hacer en su lugar</a>`;
  return `<div class="lv-halves">
      <div class="lv-expect"><h2 class="lv-k">¿Va a llover en ${esc(d.name)}?</h2><p class="lv-a">${esc(expectText(d, data))}</p>
        <ul class="lv-days" aria-label="Aviso de lluvias de SENAMHI para los próximos tres días">${days}</ul>
        <p class="lv-small">Pronóstico: aviso de lluvias de SENAMHI cruzado con los límites del distrito.</p></div>
      <div class="lv-measured"><h2 class="lv-k">¿Llovió en ${esc(d.name)}?</h2>${measuredHtml(d, data, stations, byDistrict)}</div>
    </div>${link}`;
}

// Proyección simple de los distritos al dibujo (longitud corregida por la latitud media).
function projector(districts, w) {
  const pts = districts.flatMap((d) => outerRings(d.geometry).flat());
  const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const s = w / ((x1 - x0) * k);
  return { h: Math.round((y1 - y0) * s), xy: ([lon, lat]) => [((lon - x0) * k * s).toFixed(1), ((y1 - lat) * s).toFixed(1)] };
}

function mapHtml(districts, levels) {
  const pr = projector(districts, 560);
  // El elegido va al final, encima de los demás, para que se vea su borde.
  const order = [...districts.filter((d) => d.ubigeo !== lv.ubigeo), ...districts.filter((d) => d.ubigeo === lv.ubigeo)];
  const paths = order.map((d) => {
    const r = levels[d.ubigeo] || {};
    const path = outerRings(d.geometry).map((ring) => `M${ring.map((p) => pr.xy(p).join(" ")).join("L")}Z`).join("");
    const what = r.level >= 2 ? `${lvlName(r.level)} ${shareWords(r)}` : "sin aviso";
    return `<path class="lv-d ${r.level >= 2 ? `l${r.level}` : "none"}${d.ubigeo === lv.ubigeo ? " on" : ""}" data-ubigeo="${esc(d.ubigeo)}" d="${path}"><title>${esc(d.name)}: ${esc(what)}</title></path>`;
  }).join("");
  return `<svg viewBox="-4 -4 568 ${pr.h + 8}" role="img" aria-label="Mapa de los distritos de Piura según el nivel del aviso de lluvias de hoy"><defs>${level4Pattern("lv-h4")}</defs>${paths}</svg>`;
}

function legendHtml(districts, levels, numbers) {
  const counts = [4, 3, 2].map((l) => [l, districts.filter((d) => (levels[d.ubigeo] || {}).level === l).length]).filter(([, n]) => n);
  const none = districts.length - counts.reduce((a, [, n]) => a + n, 0);
  // Cada nivel con su muestra del mapa: el 4, cuadriculado (D78).
  const items = counts.map(([l, n]) => `<li><i class="lv-sw l${l}"></i>${pill(l)} ${n} ${n === 1 ? "distrito" : "distritos"}</li>`).join("") + (none ? `<li><i class="lv-sw"></i>${pill(0)} ${none}</li>` : "");
  return `<ul class="lv-keys">${items}</ul><p class="lv-small">${numbers.length ? `Aviso de SENAMHI ${warningNumbers(numbers)}. ` : ""}Es un pronóstico, no una medición. Toque un distrito para ver su nivel. El nivel es el más alto que cubre al menos el 1${NBSP}% del distrito. ${RAIN_SHARE_NOTE}</p>`;
}

function rainRowHtml(d, s, max) {
  return `<li><div><b>${esc(d.name)}</b><small>estación ${esc(stationName(s.name))}${s.extreme ? ` · ${esc(s.extreme.replace(/^Día /, "").toLowerCase())}` : ""}</small></div>`
    + `<span class="lv-bar"><i style="width:${s.value_mm > 0 ? Math.max(2, Math.round(100 * s.value_mm / max)) : 0}%"></i></span><b class="lv-v">${num(s.value_mm, 1)}${NBSP}mm</b></li>`;
}

function rainListHtml(districts, byDistrict) {
  const rows = districts.filter((d) => byDistrict[d.ubigeo]).sort((a, b) => byDistrict[b.ubigeo].value_mm - byDistrict[a.ubigeo].value_mm);
  if (!rows.length) return `<p class="lv-small">Todavía no hay lluvia diaria de SENAMHI.</p>`;
  const max = Math.max(1, byDistrict[rows[0].ubigeo].value_mm);
  const li = rows.map((d) => rainRowHtml(d, byDistrict[d.ubigeo], max));
  const without = districts.length - rows.length;
  return `<ul class="lv-rain">${li.slice(0, LV_TOP).join("")}</ul>`
    + (rows.length > LV_TOP ? `<details class="lv-more"><summary>Ver los ${rows.length} distritos con estación</summary><ul class="lv-rain">${li.slice(LV_TOP).join("")}</ul></details>` : "")
    + `<p class="lv-gap"><b>${without} de los ${districts.length} distritos no tienen estación de lluvia.</b> En ellos no se sabe cuánto llovió; se muestra la estación más cercana y se dice a qué distancia está.</p>`;
}

function provincesHtml(districts, levels, stations, byDistrict) {
  return PROVINCES.map((prov) => {
    const list = districts.filter((d) => d.province === prov);
    if (!list.length) return "";
    const counts = [4, 3, 2].map((l) => [l, list.filter((d) => (levels[d.ubigeo] || {}).level === l).length]).filter(([, n]) => n);
    const open = lv.ubigeo && list.some((d) => d.ubigeo === lv.ubigeo);
    const rows = list.map((d) => {
      const r = levels[d.ubigeo] || {};
      const own = byDistrict[d.ubigeo];
      const near = own ? null : nearestStation(d, stations, lv.capitals);
      const rain = own ? `<b>${num(own.value_mm, 1)}${NBSP}mm</b> <small>en ${esc(stationName(own.name))}${own.extreme ? ` · ${esc(own.extreme.replace(/^Día /, "").toLowerCase())}` : ""}</small>`
        : `<small class="none">Sin estación de lluvia${near ? `; la más cercana, ${esc(stationName(near.station.name))}, a ${num(near.km, 1)}${NBSP}km: ${num(near.station.value_mm, 1)}${NBSP}mm` : ""}</small>`;
      return `<tr${d.ubigeo === lv.ubigeo ? ' class="me"' : ""}><th scope="row"><button type="button" class="lv-pick" data-ubigeo="${esc(d.ubigeo)}">${esc(d.name)}</button></th>`
        + `<td class="lv-exp">${pill(r.level)}${r.level >= 2 ? ` <small>${esc(shareWords(r))}</small>` : ""}</td><td>${rain}</td></tr>`;
    }).join("");
    return `<details class="lv-prov"${open ? " open" : ""}><summary><b>${esc(prov)}</b><span class="lv-cnt">${list.length} distritos</span><span class="lv-pills">${counts.map(([l, n]) => `<span class="lv-pill l${l}">${esc(lvlName(l))}: ${n}</span>`).join("")}</span></summary>`
      + `<table><thead><tr><th scope="col">Distrito</th><th scope="col">Se espera hoy · aviso de SENAMHI</th><th scope="col">Llovió ayer · medido</th></tr></thead><tbody>${rows}</tbody></table></details>`;
  }).join("");
}

// ---------- Ahora en la sierra (D82) ----------

// D82 (diagnóstico de usabilidad, punto 17): la tarjeta «Lluvia en la sierra» de la portada lleva a esta página, que no
// decía la lluvia de la última hora (D74 la había sacado). Arriba va la oración de la tarjeta (rainText, comun.js), para
// que las dos digan siempre lo mismo. Debajo, estación por estación, dónde llovió, cuántos mm y a qué hora, y cuáles no
// tienen dato reciente. La regla es la de rainText: solo cuentan los datos de las últimas 3 horas (isStale); de un dato
// más viejo se da la hora, no el número. Las filas van solo en mm, sin «débil» ni «fuerte» («fuerte» es el nivel 3 del
// aviso de lluvias); la oración va tal como la dice la portada.

// Una estación de rain_now con algún dato en las 24 horas que guarda el pipeline (con su hora y sus mm).
const nowKnown = (r) => typeof r.last_hour_mm === "number" && !!r.time_local;

// Las estaciones de rain_now de una zona (D83: «sierra» o «ciudad»; sin zone, de la sierra) en tres grupos: con lluvia en
// su último dato reciente (de más a menos), sin lluvia, y sin dato reciente (en el orden de latest.json). Un latest.json
// sin rain_now da tres listas vacías.
function nowGroups(data, zone = "sierra") {
  const rows = (Array.isArray(data.rain_now) ? data.rain_now : []).filter((r) => (r.zone || "sierra") === zone);
  const fresh = rows.filter((r) => nowKnown(r) && !isStale(r.time_local, data));
  return {
    wet: fresh.filter((r) => r.last_hour_mm > 0).sort((a, b) => b.last_hour_mm - a.last_hour_mm),
    dry: fresh.filter((r) => r.last_hour_mm === 0),
    old: rows.filter((r) => !fresh.includes(r)),
  };
}

function nowHtml(data, zone = "sierra") {
  const { wet, dry, old } = nowGroups(data, zone);
  // D83: en la ciudad, su oración (cityRainText, con lo acumulado en 24 horas), y el distrito de cada estación.
  const text = `<p class="lv-now-text">${zone === "ciudad" ? esc(cityRainText(data)) : rainText(data)}</p>`;
  // Sin ningún dato reciente, la oración ya lo dice, con la hora del último: no se repite estación por estación.
  if (!wet.length && !dry.length) return text;
  const name = (r) => `<span><b>${esc(r.name)}</b>${zone === "ciudad" ? (r.place ? `<small>${esc(r.place)}</small>` : "") : r.basin ? `<small>cuenca del ${esc(r.basin)}</small>` : ""}</span>`;
  const last = (r) => (!nowKnown(r) ? "ningún dato en 24 horas"
    : `último: ${day(r.time_local) === day(Date.now()) ? hour(r.time_local) : dayHour(r.time_local)}`);
  const rows = [
    ...wet.map((r) => `<li>${name(r)}<span class="lv-now-v"><b>${num(r.last_hour_mm, 1)}${NBSP}mm</b><small>${atTime(r.time_local)}</small></span></li>`),
    ...old.map((r) => `<li class="none">${name(r)}<span class="lv-now-v">Sin dato reciente<small>${last(r)}</small></span></li>`),
  ];
  const list = rows.length ? `<ul class="lv-now-list" aria-label="Lluvia de la última hora en cada estación">${rows.join("")}</ul>` : "";
  // Con lluvia, las estaciones secas van en una línea; sin lluvia, ya las cuenta la oración.
  const hours = listJoin([...new Set(dry.map((r) => hour(r.time_local)))].sort().map((h) => `las ${h}`));
  const rest = wet.length && dry.length ? `<p class="lv-now-rest">No llovió en ${listJoin(dry.map((r) => esc(r.name)))} (datos de ${hours}).</p>` : "";
  return text + list + rest;
}

// La sección se arma con cada dibujo, también en el refresco sin datos nuevos: un dato deja de ser reciente con el reloj.
// Solo se reescribe si cambió.
function drawNow(data) {
  const html = nowHtml(data);
  if (lv.now !== html) {
    lv.now = html;
    $("lv-now-body").innerHTML = html;
  }
  $("lv-now").hidden = false;
  // D83: la ciudad, solo si el latest.json trae sus estaciones.
  const city = cityRainRows(data).length ? nowHtml(data, "ciudad") : "";
  if (lv.city !== city) {
    lv.city = city;
    $("lv-ciudad-body").innerHTML = city;
  }
  $("lv-ciudad").hidden = !city;
}

// ---------- Buscador ----------

// Los distritos que coinciden con lo escrito, sin tildes: primero los que empiezan así. Como mucho 8.
function districtMatches(query, districts) {
  const q = plain(query);
  if (!q) return [];
  const starts = districts.filter((d) => plain(d.name).startsWith(q));
  const inside = districts.filter((d) => !plain(d.name).startsWith(q) && plain(d.name).includes(q));
  return [...starts, ...inside].slice(0, 8);
}

function setupFind(districts) {
  const input = $("lv-q"), list = $("lv-opts");
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); lv.open = -1; };
  const show = () => {
    const found = districtMatches(input.value, districts);
    list.innerHTML = found.map((d, i) => `<li role="option" id="lv-o-${esc(d.ubigeo)}" data-ubigeo="${esc(d.ubigeo)}" aria-selected="${i === lv.open}">${esc(d.name)} <small>provincia de ${esc(d.province)}</small></li>`).join("")
      || `<li class="lv-empty" role="presentation">No hay un distrito de Piura con ese nombre.</li>`;
    list.hidden = !input.value.trim();
    input.setAttribute("aria-expanded", String(!list.hidden));
    const active = found[lv.open];
    if (active) input.setAttribute("aria-activedescendant", `lv-o-${active.ubigeo}`);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => { lv.open = -1; show(); });
  input.addEventListener("keydown", (ev) => {
    const found = districtMatches(input.value, districts);
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!found.length) return;
      lv.open = (lv.open + (ev.key === "ArrowDown" ? 1 : -1) + found.length) % found.length;
      show();
    } else if (ev.key === "Enter") {
      const pick = found[Math.max(0, lv.open)];
      if (pick) { ev.preventDefault(); close(); selectDistrict(pick.ubigeo, true); }
    } else if (ev.key === "Escape") {
      close();
    }
  });
  list.addEventListener("mousedown", (ev) => {
    const li = ev.target.closest("li[data-ubigeo]");
    if (!li) return;
    ev.preventDefault();
    close();
    selectDistrict(li.dataset.ubigeo, true);
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
}

// ---------- Página ----------

function pageData() {
  const data = state.data;
  const geo = JSON.parse(($("rain-geo") || {}).textContent || "{}");
  const places = JSON.parse(($("rain-places") || {}).textContent || "{}");
  lv.capitals = lv.capitals || JSON.parse(($("rain-capitals") || {}).textContent || "{}");
  const districts = districtList(lv.geo);
  const stations = rainStations(data.rain_day, districts, geo);
  return { data, districts, stations, byDistrict: rainByDistrict(stations), places, ...todayLevels(data) };
}

function selectDistrict(ubigeo, user) {
  lv.ubigeo = ubigeo;
  if (user) history.replaceState(null, "", `#distrito=${ubigeo}`);
  drawPage(true);
}

// El buscador muestra el distrito elegido, pero el redibujo de cada actualización no borra lo que la persona está
// escribiendo (D77, auditoría: menores). picked: se acaba de elegir un distrito.
function syncQuery(d, picked) {
  const input = $("lv-q");
  if (d && (picked || document.activeElement !== input)) input.value = d.name;
}

function drawPage(picked = false) {
  const data = state.data;
  if (!data) return;
  // D82: no necesita los distritos; sale aunque no carguen.
  drawNow(data);
  if (!lv.geo) {
    $("lv-lead").textContent = lv.geoFailed ? "No se pudo cargar la lista de distritos. Revise su conexión y vuelva a intentar." : "Cargando los distritos…";
    return;
  }
  const p = pageData();
  const d = p.districts.find((x) => x.ubigeo === lv.ubigeo) || null;
  $("lv-lead").textContent = leadText(data, p.districts, p.byDistrict);
  syncQuery(d, picked);
  $("lv-where").textContent = d ? `Distrito, provincia de ${d.province}` : "Escriba el nombre de su distrito para ver qué espera SENAMHI y cuánto llovió.";
  $("lv-place").innerHTML = d ? mineHtml(d, data, p.stations, p.byDistrict, p.places) : "";
  $("lv-place").hidden = !d;
  $("lv-map").innerHTML = mapHtml(p.districts, p.levels);
  const r = d ? p.levels[d.ubigeo] || {} : null;
  $("lv-info").textContent = d ? `${d.name}: ${r.level >= 2 ? `${rainLevelText(r.level)} ${shareWords(r)}, según el aviso ${warningNumbers(p.numbers)}` : "sin aviso de lluvias hoy"}.` : "";
  $("lv-keys").innerHTML = legendHtml(p.districts, p.levels, p.numbers);
  $("h-lv-rain").textContent = lvRainTitle(data.rain_day);
  $("lv-provs-sub").textContent = lvProvsSub(data.rain_day);
  $("lv-rain").innerHTML = rainListHtml(p.districts, p.byDistrict);
  $("lv-provs").innerHTML = provincesHtml(p.districts, p.levels, p.stations, p.byDistrict);
  const rd = data.rain_day;
  $("lv-src").textContent = `Aviso de lluvias: SENAMHI${p.numbers.length ? `, aviso ${warningNumbers(p.numbers)}` : ""}; el cruce con los límites distritales (INEI) lo hace el observatorio.`
    + (rd ? ` Lluvia diaria: SENAMHI, ${dateLabel(rd.date)}${rd.fetched_at_utc ? `, consulta del ${dayHour(rd.fetched_at_utc)}` : ""}. Datos provisionales.` : "");
  $("lv-body").hidden = false;
}

// D76 (auditoría A6): el título de la lista y la línea de «Distrito por distrito» con la fecha del dato: «Dónde llovió
// ayer, 19 dic» si la lista de SENAMHI es de ayer; si no, «Dónde llovió el 18 dic». Sin lista, sin fecha.
function lvRainTitle(rd) {
  if (!rd || !rd.date) return "Dónde llovió";
  return /^ayer/.test(relDay(rd.date)) ? `Dónde llovió ayer, ${dateLabel(rd.date)}` : `Dónde llovió el ${dateLabel(rd.date)}`;
}

function lvProvsSub(rd) {
  const when = !rd || !rd.date ? "" : /^ayer/.test(relDay(rd.date)) ? ` ayer (${dateLabel(rd.date)})` : ` el ${dateLabel(rd.date)}`;
  return `Qué espera SENAMHI hoy y cuánto llovió${when} en cada distrito. Toque una provincia.`;
}

// El distrito del enlace (#distrito=UBIGEO) o, si no hay, el que guardó Mi zona.
function startDistrict() {
  const m = /^#distrito=(\d{6})$/.exec(location.hash);
  if (m) return m[1];
  try { return (JSON.parse(localStorage.getItem(LV_ZONE_KEY) || "null") || {}).distrito || null; } catch (_) { return null; }
}

if (typeof document !== "undefined" && $("lv-body")) {
  lv.ubigeo = startDistrict();
  fetch(LV_GEO_URL).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then((g) => { lv.geo = g; setupFind(districtList(g)); drawPage(); })
    .catch(() => { lv.geoFailed = true; drawPage(); });
  fetch(LV_DAYS_URL, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((d) => { lv.days = d; drawPage(); }).catch(() => {});
  // El mapa y la tabla eligen el distrito; el buscador se llena con él.
  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("#lv-map path[data-ubigeo], .lv-pick");
    if (!el) return;
    selectDistrict(el.dataset.ubigeo, true);
    if (el.classList.contains("lv-pick")) $("lv-find").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  addEventListener("hashchange", () => { const u = startDistrict(); if (u && u !== lv.ubigeo) selectDistrict(u, false); });
  startData({
    render: (data, fromCache) => { renderHeader(data, fromCache); drawPage(); },
    failed: () => { $("lv-lead").textContent = "No se pudieron cargar los datos. Revise su conexión y vuelva a intentar."; },
    // tick(data): sin argumento, para que drawPage no tome los datos por «se acaba de elegir un distrito».
    tick: () => drawPage(),
  });
}
