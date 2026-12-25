"use strict";

// Lluvia por distrito (D74). Para cada uno de los 65 distritos de Piura, dos preguntas: qué espera SENAMHI (el aviso de
// lluvias por distrito, rain_warning_areas: el cruce del observatorio de D61) y cuánto llovió ayer (la lluvia diaria de
// SENAMHI, rain_day, en la estación del distrito o, si no tiene, en la más cercana). Lo esperado va siempre con borde
// punteado y la palabra «aviso»; lo medido, sólido. Nunca «no lloverá»: sin aviso, «sin aviso por ahora». Las reglas
// del aviso por distrito son las de Mi zona (placeRain, rainDayUnknown, comun.js). D86: la lluvia de cada hora de todas
// las estaciones automáticas de Piura va en el mensaje de arriba, en la ficha del distrito y en la lista junto al mapa.

const LV_GEO_URL = "geo/distritos.json";
const LV_DAYS_URL = "data/rain_days.json";
const LV_ZONE_KEY = "observatorio-piura:mi-zona";
const LV_TOP = 8;
const LV_WEEKDAY = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const lv = { geo: null, geoFailed: false, days: null, ubigeo: null, open: -1, mode: "h1", byUbigeo: {}, jumped: false };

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

// ---------- Lluvia de cada hora (D86) ----------

// D86 (a pedido de Luis, 25-dic-2026): la lluvia de cada hora de las estaciones automáticas de Piura (rain_now: las que
// publican en la consulta nacional de SENAMHI, 33 el 25-dic) en el mensaje de arriba, la ficha del distrito y la lista
// junto al mapa. La regla es la de rainText: solo cuentan los datos de las últimas 3 horas; una estación sin dato reciente
// se dice así, no cuenta en los totales y nunca sale como «no llovió». Las estaciones de cada distrito y las más cercanas,
// con los km desde su capital, vienen hechas del pipeline (rain_hourly_districts).

const hourKnown = (r) => typeof r.last_hour_mm === "number" && !!r.time_local;
const hourLive = (r, data) => hourKnown(r) && !isStale(r.time_local, data);
const sum24 = (r) => (typeof r.sum_24h_mm === "number" ? r.sum_24h_mm : 0);
const mmText = (v) => `${num(v, 1)}${NBSP}mm`;
const hourlyRows = (data) => (Array.isArray(data.rain_now) ? data.rain_now : []);
// «último dato de las 08:00» o, sin ninguno en 24 horas, «ningún dato en 24 horas».
const lastSeen = (r) => (hourKnown(r) ? `último dato ${ofTime(r.time_local)}` : "ningún dato en 24 horas");

// Lo de cada hora de un distrito: sus estaciones (own), las de dato reciente (live) y la más cercana de fuera con dato
// reciente ({ station, km } o null). null si latest.json no trae rain_hourly_districts (anterior a D86).
function hourlyOf(d, data) {
  const map = (data.rain_hourly_districts || {})[d.ubigeo];
  if (!map) return null;
  const by = Object.fromEntries(hourlyRows(data).map((r) => [r.code, r]));
  const own = (map.own || []).map((c) => by[c]).filter(Boolean);
  const near = (map.near || []).map(([c, km]) => ({ station: by[c], km })).find((x) => x.station && hourLive(x.station, data)) || null;
  return { own, live: own.filter((r) => hourLive(r, data)), near };
}

// La segunda oración del mensaje: en cuántas estaciones llovió en la última hora y dónde más. "" sin rain_now.
function hourLeadText(data) {
  const rows = hourlyRows(data);
  if (!rows.length) return "";
  const live = rows.filter((r) => hourLive(r, data));
  if (!live.length) {
    const last = rows.filter(hourKnown).map((r) => r.time_local).sort().pop();
    return `Sin dato reciente de las estaciones que miden la lluvia cada hora${last ? `: el último es del ${dayHour(last)}` : ""}.`;
  }
  const wet = live.filter((r) => r.last_hour_mm > 0).sort((a, b) => b.last_hour_mm - a.last_hour_mm);
  if (!wet.length) {
    const last = live.map((r) => r.time_local).sort().pop();
    return `En la última hora no llovió en ninguna de las ${live.length} estaciones que miden cada hora (dato ${ofTime(last)}).`;
  }
  return `En la última hora llovió en ${wet.length} de las ${live.length} estaciones que miden cada hora; lo más fuerte, ${mmText(wet[0].last_hour_mm)} en ${wet[0].name} (dato ${ofTime(wet[0].time_local)}).`;
}

// El mensaje de arriba (D86), en dos oraciones: en cuántos distritos hay aviso de lluvias hoy y de qué nivel el mayor,
// y la lluvia de la última hora. Hasta cuándo rige el aviso va en la leyenda del mapa; dónde llovió más ayer, en la
// pestaña «Ayer» de la lista.
function leadText(data, districts) {
  const { levels } = todayLevels(data);
  const counts = [4, 3, 2].map((l) => [l, districts.filter((d) => (levels[d.ubigeo] || {}).level === l).length]).filter(([, n]) => n);
  const total = counts.reduce((a, [, n]) => a + n, 0);
  const unknown = rainTodayUnknown(data);
  let first;
  if (total) {
    const [top, n] = counts[0];
    first = `Hoy hay aviso de lluvias de SENAMHI en ${total === districts.length ? `los ${total}` : `${total} de los ${districts.length}`} distritos de Piura`
      + `${n < total ? `; en ${n}, de ${rainLevelText(top)}` : `, de ${rainLevelText(top)}`}.`;
    if (unknown.length) first += ` Falta el mapa por distrito del aviso ${warningNumbers(unknown)}.`;
  } else if (unknown.length) {
    first = `Hay aviso de lluvias de SENAMHI para hoy (${warningNumbers(unknown)}), pero aún falta su mapa por distrito.`;
  } else {
    first = "Hoy no hay aviso de lluvias de SENAMHI para Piura.";
  }
  const second = hourLeadText(data);
  return second ? `${first} ${second}` : first;
}

// La pestaña «Ayer»: dónde llovió más el día de la lista de SENAMHI. "" sin lista.
function dayLeadText(data, districts, byDistrict) {
  const rd = data.rain_day;
  const top = Object.values(byDistrict).sort((a, b) => b.value_mm - a.value_mm)[0];
  if (!rd || !top) return "";
  const name = districts.find((d) => d.ubigeo === top.ubigeo).name;
  const when = /^ayer/.test(relDay(rd.date)) ? "Ayer" : `El ${dateLabel(rd.date)}`;
  return top.value_mm > 0 ? `${when}, donde más llovió fue ${name}: ${num(top.value_mm, 1)}${NBSP}mm.` : `${when} no llovió en ninguna estación de SENAMHI con dato.`;
}

// ---------- HTML ----------

const pill = (level) => (level >= 2 ? `<span class="lv-pill l${level}">${esc(lvlName(level))}</span>` : `<span class="lv-pill none">Sin aviso</span>`);

// 24 barras, una por hora (series_24h); la última, más oscura; una hora sin dato, una raya gris.
function sparkHtml(r) {
  const series = Array.isArray(r.series_24h) ? r.series_24h : [];
  if (!series.length) return "";
  const max = Math.max(1, ...series.map(([, v]) => v || 0));
  const bars = series.map(([, v], i) => {
    const cls = [v === null ? "na" : "", i === series.length - 1 ? "y" : ""].filter(Boolean).join(" ");
    return `<i${cls ? ` class="${cls}"` : ""} style="height:${v ? Math.max(2, Math.round(26 * v / max)) : 1}px"></i>`;
  }).join("");
  return `<span class="lv-spark" aria-hidden="true">${bars}</span>`;
}

// « de Chulucanas, la capital del distrito» o "".
function capitalOf(d) {
  const cap = (lv.capitals || {})[d.ubigeo];
  return cap ? ` de ${esc(cap[0])}, la capital del distrito` : "";
}
const lastHourValue = (r) => (r.last_hour_mm > 0 ? `${mmText(r.last_hour_mm)} en la última hora` : "No llovió en la última hora");
const stationWhere = (r) => (r.district && plain(r.district) !== plain(r.name) ? `la estación ${esc(r.name)}, en el distrito de ${esc(r.district)}` : `la estación de ${esc(r.name)}`);
const nowBlock = (r, value, small) => `<div class="lv-ahora"><p class="lv-k2">${r ? `Ahora · dato ${ofTime(r.time_local)}` : "Ahora · sin dato reciente"}</p>`
  + `<div class="lv-ahora-row"><p class="lv-v1">${value}</p>${r ? sparkHtml(r) : ""}</div><p class="lv-small">${small}</p></div>`;

// «Ahora» en la ficha (D86): la lluvia de la última hora y de 24 horas en la estación de cada hora del distrito o, si no
// tiene, en la más cercana con dato reciente, con sus km desde la capital. named: arriba ya se dijo que el distrito no
// tiene estación de lluvia; es el nombre de la más cercana que se dio ("" si ninguna). "" sin rain_hourly_districts.
function nowHtml(d, data, named = null) {
  const bare = named !== null;
  const h = hourlyOf(d, data);
  if (!h) return "";
  const old = h.own.filter((r) => !h.live.includes(r));
  const oldText = old.length ? ` Sin dato reciente en ${listJoin(old.map((r) => `${esc(r.name)} (${lastSeen(r)})`))}.` : "";
  if (h.live.length) {
    // Si llovió, la estación con más lluvia en la última hora; si no, la de más lluvia en 24 horas.
    const wet = h.live.filter((r) => r.last_hour_mm > 0).sort((a, b) => b.last_hour_mm - a.last_hour_mm);
    const most = [...h.live].sort((a, b) => sum24(b) - sum24(a))[0];
    const s = wet[0] || most;
    const n = h.live.length;
    const value = wet.length ? lastHourValue(s) : n > 1 ? `No llovió en la última hora en sus ${n} estaciones` : "No llovió en la última hora";
    let small;
    if (wet.length) {
      small = `Estación ${esc(s.name)}, dentro del distrito. En 24 horas, ${mmText(sum24(s))}; cada barra es una hora.`;
      if (sum24(most) > sum24(s)) small += ` La mayor del distrito en 24 horas: ${esc(most.name)}, ${mmText(sum24(most))}.`;
      if (wet.length > 1) small += ` También llovió en ${listJoin(wet.slice(1).map((r) => `${esc(r.name)} (${mmText(r.last_hour_mm)})`))}.`;
    } else {
      small = `En 24 horas, ${mmText(sum24(s))} en la estación ${esc(s.name)}${n > 1 ? ", la mayor del distrito" : ", dentro del distrito"}; cada barra es una hora.`;
    }
    return nowBlock(s, value, small + oldText);
  }
  const near = h.near;
  const nearText = near ? `${stationWhere(near.station)}, a ${num(near.km, 1)}${NBSP}km${capitalOf(d)}` : "";
  if (h.own.length) {
    // Sus estaciones no tienen dato reciente: lo dice y da la más cercana con dato.
    const small = `${oldText.trim()}${near ? ` La más cercana con dato reciente es ${nearText}: ${lastHourValue(near.station).toLowerCase()}; en 24 horas, ${mmText(sum24(near.station))}.` : ""}`;
    // Sin la hora ni las barras de la cercana: se leerían como del distrito (revisión de D86).
    return nowBlock(null, "Sin dato reciente", small);
  }
  if (!near) {
    return nowBlock(null, "Sin dato reciente", `${bare ? "" : `${esc(d.name)} no tiene estación que mida cada hora. `}Las estaciones cercanas que miden cada hora no tienen dato reciente.`);
  }
  const r = near.station;
  if (bare) {
    const same = named && plain(named) === plain(r.name);
    return nowBlock(r, lastHourValue(r), `En 24 horas, ${mmText(sum24(r))}; cada barra es una hora.${same ? "" : ` Es ${nearText}: la más cercana que mide cada hora.`}`);
  }
  return nowBlock(r, `${lastHourValue(r)}<span> · ${esc(r.name)}, a ${num(near.km, 1)}${NBSP}km</span>`,
    `${esc(d.name)} no tiene estación que mida cada hora. La más cercana es ${nearText}. En 24 horas, ${mmText(sum24(r))}; cada barra es una hora.`);
}

// «¿Llovió en X?»: arriba, «Ahora» (nowHtml); debajo, la lluvia del día de su estación o, sin estación, de la más cercana
// con su distancia, y siete barras. Sin estación de ningún tipo (ni de cada hora ni diaria), se dice una sola vez, arriba.
function measuredHtml(d, data, stations, byDistrict) {
  const rd = data.rain_day;
  const h = hourlyOf(d, data);
  const own = rd ? byDistrict[d.ubigeo] : null;
  const near = own || !rd ? null : nearestStation(d, stations, lv.capitals);
  const s = own || (near && near.station);
  const none = !own && !(h && h.own.length);
  // Sin estación de ningún tipo, arriba va la más cercana: la de cada hora si está más cerca que la diaria (Piura: la
  // estación Piura, en Castilla, a 0,8 km; la diaria con dato puede estar a 8 km), y entonces la diaria se nombra abajo.
  const hn = none && h ? h.near : null;
  const hourFirst = !!hn && (!s || (hn.km < near.km && plain(hn.station.name) !== plain(stationName(s.name))));
  let top = "";
  if (none) {
    top = `<p class="lv-a">${esc(d.name)} no tiene estación de lluvia.</p>`;
    if (hourFirst) top += `<p class="lv-near">La más cercana es ${stationWhere(hn.station)}, a ${num(hn.km, 1)}${NBSP}km${capitalOf(d)}.</p>`;
    else if (s) top += `<p class="lv-near">La más cercana es ${esc(stationName(s.name))}, en ${esc(s.place)}, a ${num(near.km, 1)}${NBSP}km${capitalOf(d)}.</p>`;
  }
  const now = nowHtml(d, data, none ? (hourFirst ? hn.station.name : s ? stationName(s.name) : "") : null);
  if (!rd) return `${top}${now}<p class="lv-day">Todavía no hay lluvia diaria de SENAMHI.</p>`;
  if (!s) return `${top}${now}`;
  const week = weekOf(s.code, rd, lv.days);
  const max = Math.max(1, ...week.map((w) => w.mm || 0));
  const bars = week.map((w, i) => {
    const last = i === week.length - 1;
    const label = last && /^ayer/.test(relDay(w.date)) ? "ayer" : LV_WEEKDAY[new Date(`${w.date}T12:00:00Z`).getUTCDay()];
    return `<li${last ? ' class="y"' : ""}><em>${w.mm === null ? "–" : num(w.mm, Number.isInteger(w.mm) ? 0 : 1)}</em><i style="height:${w.mm ? Math.max(1, Math.round(44 * w.mm / max)) : 0}px"></i><span>${label}</span></li>`;
  }).join("");
  const said = `<p class="${now || none ? "lv-day" : "lv-a"}">${esc(measuredText(s, rd))}</p>`;
  // Con estación de cada hora pero sin estación diaria, o si arriba se nombró la de cada hora: la diaria más cercana,
  // antes de su número.
  const where = `${esc(stationName(s.name))}, en ${esc(s.place)}, a ${num(near ? near.km : 0, 1)}${NBSP}km${capitalOf(d)}`;
  const head = own || (none && !hourFirst) ? said
    : `<p class="lv-near">Lluvia del día: ${none ? `la estación diaria más cercana es ${where}` : `${esc(d.name)} no tiene estación diaria de SENAMHI. La más cercana es ${where}`}.</p>${said}`;
  return `${top}${now}${head}<ul class="lv-week" aria-label="Milímetros de cada día en la estación ${esc(stationName(s.name))}">${bars}</ul>`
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
    // D86: sin <title> (el recuadro de showTip lo reemplaza); el texto queda en aria-label.
    return `<path class="lv-d ${r.level >= 2 ? `l${r.level}` : "none"}${d.ubigeo === lv.ubigeo ? " on" : ""}" data-ubigeo="${esc(d.ubigeo)}" data-what="${esc(what)}" aria-label="${esc(d.name)}: ${esc(what)}" d="${path}"></path>`;
  }).join("");
  // D86: el contorno del distrito bajo el cursor, encima de los vecinos (showTip le copia el trazo).
  return `<svg viewBox="-4 -4 568 ${pr.h + 8}" role="img" aria-label="Mapa de los distritos de Piura según el nivel del aviso de lluvias de hoy"><defs>${level4Pattern("lv-h4")}</defs>${paths}<path class="lv-hover" d="M0 0" pointer-events="none"></path></svg>`;
}

function legendHtml(districts, levels, numbers, data) {
  const counts = [4, 3, 2].map((l) => [l, districts.filter((d) => (levels[d.ubigeo] || {}).level === l).length]).filter(([, n]) => n);
  const none = districts.length - counts.reduce((a, [, n]) => a + n, 0);
  // Cada nivel con su muestra del mapa: el 4, cuadriculado (D78).
  const items = counts.map(([l, n]) => `<li><i class="lv-sw l${l}"></i>${pill(l)} ${n} ${n === 1 ? "distrito" : "distritos"}</li>`).join("") + (none ? `<li><i class="lv-sw"></i>${pill(0)} ${none}</li>` : "");
  // D86: hasta cuándo rige (de todos los avisos de lluvias vigentes, rainWarningsUntil) va aquí, no en el mensaje.
  const until = data ? rainWarningsUntil(data) : null;
  const which = numbers.length ? `Aviso de SENAMHI ${warningNumbers(numbers)}${until ? `; rige hasta el ${dateLabel(until)}` : ""}. ` : until ? `El aviso rige hasta el ${dateLabel(until)}. ` : "";
  return `<ul class="lv-keys">${items}</ul><p class="lv-small">${which}Es un pronóstico, no una medición. El nivel es el más alto que cubre al menos el 1${NBSP}% del distrito. ${RAIN_SHARE_NOTE}</p>`;
}

// Una fila de la lista: al tocarla se elige el distrito (D86).
function rainRowHtml(d, s, max) {
  return `<li class="lv-row" data-ubigeo="${esc(d.ubigeo)}"><div><button type="button" class="lv-name" data-ubigeo="${esc(d.ubigeo)}">${esc(d.name)}</button><small>estación ${esc(stationName(s.name))}${s.extreme ? ` · ${esc(s.extreme.replace(/^Día /, "").toLowerCase())}` : ""}</small></div>`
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

// La lista de la última hora o de 24 horas (D86): una fila por distrito con estación de cada hora y dato reciente, con
// la mayor de sus estaciones; debajo, dónde no llovió, dónde no hay dato reciente y cuántos distritos no tienen estación.
function hourListHtml(districts, data, mode) {
  const val = mode === "h1" ? (r) => r.last_hour_mm : sum24;
  const rows = [], old = [];
  let without = 0;
  for (const d of districts) {
    const h = hourlyOf(d, data);
    if (!h || !h.own.length) { without++; continue; }
    if (!h.live.length) { old.push({ d, h }); continue; }
    const s = [...h.live].sort((a, b) => val(b) - val(a))[0];
    rows.push({ d, s, v: val(s), n: h.live.length });
  }
  rows.sort((a, b) => b.v - a.v || a.d.name.localeCompare(b.d.name, "es"));
  const wet = rows.filter((x) => x.v > 0), dry = rows.filter((x) => !(x.v > 0));
  const max = Math.max(1, wet.length ? wet[0].v : 1);
  const li = wet.map((x) => `<li class="lv-row" data-ubigeo="${esc(x.d.ubigeo)}"><div><button type="button" class="lv-name" data-ubigeo="${esc(x.d.ubigeo)}">${esc(x.d.name)}</button>`
    + `<small>estación ${esc(x.s.name)}${x.n > 1 ? ` · la mayor de sus ${x.n} estaciones` : ""}</small></div>`
    + `<span class="lv-bar"><i style="width:${Math.max(2, Math.round(100 * x.v / max))}%"></i></span><b class="lv-v">${mmText(x.v)}</b></li>`);
  const none = mode === "h1" ? "No llovió en la última hora" : "No llovió en las últimas 24 horas";
  let html = "";
  if (li.length) {
    html += `<ul class="lv-rain">${li.slice(0, LV_TOP).join("")}</ul>`
      + (li.length > LV_TOP ? `<details class="lv-more"><summary>${li.length - LV_TOP === 1 ? "Ver 1 distrito más" : `Ver los otros ${li.length - LV_TOP} distritos`} donde llovió</summary><ul class="lv-rain">${li.slice(LV_TOP).join("")}</ul></details>` : "");
    if (dry.length) html += `<p class="lv-dry">${none} en ${esc(listJoin(dry.map((x) => x.d.name)))}.</p>`;
  } else if (dry.length) {
    html += `<p class="lv-dry">${none} en ninguno de los ${dry.length} distritos con estación de cada hora y dato reciente.</p>`;
  } else {
    html += `<p class="lv-dry">Sin dato reciente de las estaciones que miden la lluvia cada hora.</p>`;
  }
  if (old.length) html += `<p class="lv-dry">Sin dato reciente en ${listJoin(old.map(({ d, h }) => `${esc(d.name)} (${h.own.map((r) => `estación ${esc(r.name)}, ${lastSeen(r)}`).join("; ")})`))}.</p>`;
  return html + `<p class="lv-gap"><b>${without} de los ${districts.length} distritos no tienen estación que mida cada hora.</b> En su ficha se muestra la más cercana y a qué distancia está.</p>`;
}

// La lista junto al mapa (D86), con tres pestañas: «Última hora» (la primera), «24 horas» y «Ayer». Sin
// rain_hourly_districts (latest.json anterior a D86), solo «Ayer», sin pestañas.
const LV_MODES = [["h1", "Última hora"], ["h24", "24 horas"], ["day", "Ayer"]];
const listMode = (data) => (data.rain_hourly_districts ? lv.mode : "day");

function listHtml(p, data) {
  const mode = listMode(data);
  const tabs = data.rain_hourly_districts ? `<div class="lv-seg" role="group" aria-label="Qué lluvia ver">${LV_MODES.map(([k, t]) => `<button type="button" data-lv-mode="${k}" aria-pressed="${mode === k}">${t}</button>`).join("")}</div>` : "";
  if (mode !== "day") return tabs + hourListHtml(p.districts, data, mode);
  const lead = dayLeadText(data, p.districts, p.byDistrict);
  return tabs + (lead ? `<p class="lv-daylead">${esc(lead)}</p>` : "") + rainListHtml(p.districts, p.byDistrict);
}

function listTitle(data) {
  const mode = listMode(data);
  return mode === "h1" ? "Dónde llovió en la última hora" : mode === "h24" ? "Dónde llovió en las últimas 24 horas" : lvRainTitle(data.rain_day);
}

function listSub(data) {
  if (listMode(data) === "day") return "Medido por SENAMHI, de 07:00 a 07:00, en los distritos que tienen estación.";
  const rows = hourlyRows(data), live = rows.filter((r) => hourLive(r, data));
  const last = live.map((r) => r.time_local).sort().pop();
  return `Medido por SENAMHI cada hora en ${live.length} estaciones automáticas de Piura con dato reciente`
    + `${rows.length > live.length ? ` (${rows.length - live.length} sin dato reciente)` : ""}${last ? `; dato ${ofTime(last)}` : ""}.`;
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
  if (!Object.keys(lv.byUbigeo).length) lv.byUbigeo = Object.fromEntries(districts.map((d) => [d.ubigeo, d]));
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
  if (!lv.geo) {
    $("lv-lead").textContent = lv.geoFailed ? "No se pudo cargar la lista de distritos. Revise su conexión y vuelva a intentar." : "Cargando los distritos…";
    return;
  }
  const p = pageData();
  const d = p.districts.find((x) => x.ubigeo === lv.ubigeo) || null;
  $("lv-lead").textContent = leadText(data, p.districts);
  syncQuery(d, picked);
  $("lv-where").textContent = d ? `Distrito, provincia de ${d.province}` : "Escriba el nombre de su distrito para ver qué espera SENAMHI y cuánto llovió.";
  $("lv-place").innerHTML = d ? mineHtml(d, data, p.stations, p.byDistrict, p.places) : "";
  $("lv-place").hidden = !d;
  $("lv-map").innerHTML = mapHtml(p.districts, p.levels);
  const r = d ? p.levels[d.ubigeo] || {} : null;
  // D86: en el celular, la línea del distrito tocado lleva a su ficha (arriba); en la computadora se ve al lado.
  $("lv-info").innerHTML = d ? `${esc(d.name)}: ${r.level >= 2 ? `${rainLevelText(r.level)} ${esc(shareWords(r))}, según el aviso ${warningNumbers(p.numbers)}` : "sin aviso de lluvias hoy"}. <a class="lv-up" href="#lv-find">Ver su ficha</a>` : "";
  $("lv-keys").innerHTML = legendHtml(p.districts, p.levels, p.numbers, data);
  $("h-lv-rain").textContent = listTitle(data);
  $("lv-rain-sub").textContent = listSub(data);
  $("lv-provs-sub").textContent = lvProvsSub(data.rain_day);
  $("lv-rain").innerHTML = listHtml(p, data);
  $("lv-provs").innerHTML = provincesHtml(p.districts, p.levels, p.stations, p.byDistrict);
  const rd = data.rain_day;
  $("lv-src").textContent = `Aviso de lluvias: SENAMHI${p.numbers.length ? `, aviso ${warningNumbers(p.numbers)}` : ""}; el cruce con los límites distritales (INEI) lo hace el observatorio.`
    + (rd ? ` Lluvia diaria: SENAMHI, ${dateLabel(rd.date)}${rd.fetched_at_utc ? `, consulta del ${dayHour(rd.fetched_at_utc)}` : ""}. Datos provisionales.` : "");
  $("lv-body").hidden = false;
  // D86: la portada lleva a la lista (lluvia.html#lv-lista), que está oculta hasta este primer dibujo.
  if (!lv.jumped && location.hash === "#lv-lista") {
    lv.jumped = true;
    $("lv-lista").scrollIntoView();
  }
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

// D86: el recuadro del mapa al pasar el cursor (solo con mouse): nombre, provincia y nivel; y el contorno del distrito,
// encima de los vecinos. En el celular no sale: al tocar se elige el distrito (la línea de abajo y «Ver su ficha»).
function showTip(ev) {
  const tip = $("lv-tip"), hov = document.querySelector("#lv-map .lv-hover");
  const el = ev.pointerType === "mouse" && ev.target.closest ? ev.target.closest("#lv-map path[data-ubigeo]") : null;
  const d = el ? lv.byUbigeo[el.dataset.ubigeo] : null;
  if (!d) {
    tip.hidden = true;
    if (hov) hov.setAttribute("d", "M0 0");
    return;
  }
  if (hov && hov.getAttribute("d") !== el.getAttribute("d")) hov.setAttribute("d", el.getAttribute("d"));
  tip.innerHTML = `<b>${esc(d.name)}</b><span>provincia de ${esc(d.province)}</span><span class="w">${esc(capitalize(el.dataset.what || ""))}</span>`;
  tip.hidden = false;
  const vw = document.documentElement.clientWidth;
  tip.style.left = `${Math.max(scrollX + 8, Math.min(ev.pageX + 14, scrollX + vw - tip.offsetWidth - 8))}px`;
  tip.style.top = `${ev.pageY + 16}px`;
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
  // El mapa y la tabla eligen el distrito; el buscador se llena con él. D86: las pestañas de la lista.
  document.addEventListener("click", (ev) => {
    const tab = ev.target.closest("[data-lv-mode]");
    if (tab) {
      lv.mode = tab.dataset.lvMode;
      drawPage();
      // El dibujo reemplaza las pestañas: el foco vuelve a la elegida (teclado y lector de pantalla).
      const again = document.querySelector(`[data-lv-mode="${lv.mode}"]`);
      if (again) again.focus();
      return;
    }
    // «Ver su ficha» (celular): sube a la ficha y deja el enlace del distrito como está.
    const up = ev.target.closest("a.lv-up");
    if (up) {
      ev.preventDefault();
      $("lv-find").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const el = ev.target.closest("#lv-map path[data-ubigeo], .lv-pick, .lv-row");
    if (!el) return;
    selectDistrict(el.dataset.ubigeo, true);
    if (!el.matches("path")) $("lv-find").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const tip = document.createElement("div");
  Object.assign(tip, { id: "lv-tip", className: "lv-tip", hidden: true });
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  $("lv-map").addEventListener("pointermove", showTip);
  $("lv-map").addEventListener("pointerleave", () => showTip({}));
  // Solo un enlace #distrito=…: otro hash (#lv-find, #lv-lista) no cambia el distrito (revisión de D86).
  addEventListener("hashchange", () => {
    const m = /^#distrito=(\d{6})$/.exec(location.hash);
    if (m && m[1] !== lv.ubigeo) selectDistrict(m[1], false);
    else if (location.hash === "#lv-lista" && !$("lv-body").hidden) $("lv-lista").scrollIntoView();
  });
  startData({
    render: (data, fromCache) => { renderHeader(data, fromCache); drawPage(); },
    failed: () => { $("lv-lead").textContent = "No se pudieron cargar los datos. Revise su conexión y vuelva a intentar."; },
    // tick(data): sin argumento, para que drawPage no tome los datos por «se acaba de elegir un distrito».
    tick: () => drawPage(),
  });
}
