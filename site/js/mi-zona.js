"use strict";

// «Mi zona» (D62): la vista de un lugar, mi-zona.html#lugar={id}. Una sola plantilla para los lugares de
// pipeline/config/places.json, que cambia con hashchange: el veredicto, el río de su estación de referencia, la lluvia,
// los avisos de SENAMHI que lo incluyen, qué pasó allí, un mapa chico y el boletín corto para WhatsApp. Usa las reglas
// y el formato de comun.js; el buscador es el de ui.js. La vista de cada lugar va en la página (#mz-cfg, build_site.py);
// la geometría de los distritos se pide aparte (geo/distritos.json).

let MZ = { frame: null, places: [], zones: {}, facts: {}, write: "", ravines_doc: "" };
try { MZ = JSON.parse($("mz-cfg").textContent); } catch (_) { /* sin configuración: queda el buscador */ }

const MZ_GEO_URL = "geo/distritos.json";
// Lugares del Bajo Chira aguas arriba de Puente Simón Rodríguez (Amotape): el agua pasa por ellos antes de que la
// estación la mida. Es lo que dice places.json de cada uno (sources.river_station: «el distrito está aguas arriba de la
// estación», de impacts.yml, zona bajo-chira); tests/js/mi-zona.test.mjs comprueba que coincidan.
const CHIRA_ABOVE = new Set(["sullana", "bellavista", "ignacio-escudero", "marcavelica", "miguel-checa", "querecotillo",
  "salitral-sullana", "la-huaca", "tamarindo"]);
// Nota fija de D59 para la ciudad y el Bajo Piura (la misma de quebradas.html): el aviso de quebradas no marcó zonas allí
// en los avisos revisados. Sin ella, «no marca zonas» se leería como que allí no hay peligro.
const RAVINE_FLAT = "Es un aviso para huaicos: en sus avisos del 26 de noviembre y del 10, 13 y 15 de diciembre no marcó "
  + "ninguna zona en la ciudad de Piura ni en el Bajo Piura. Aquí inundan la lluvia, las cuencas ciegas y los drenes: para "
  + "eso está el aviso de lluvias.";
const mz = { geo: null, geoFailed: false };

// ---------- El lugar ----------

// El lugar de #lugar={id}: { id, place } (place null si no hay id o no existe).
function placeOfHash() {
  const m = location.hash.match(/(?:^#|&)lugar=([^&]*)/);
  let id = null;
  if (m) {
    try { id = decodeURIComponent(m[1]); } catch (_) { id = m[1]; }
  }
  return { id, place: (MZ.places || []).find((p) => p.id === id) || null };
}

// «Distrito · provincia de Piura · Ciudad de Piura y Bajo Piura» (la zona de lluvia de rain_zones.yml).
function placeDescription(p) {
  const kind = p.kind === "distrito" ? `Distrito · provincia de ${p.province}` : `Centro poblado · distrito de ${p.district}, provincia de ${p.province}`;
  const zone = (MZ.zones || {})[p.rain_zone];
  return zone ? `${kind} · ${zone}` : kind;
}

// Qué es la estación de referencia para el lugar, en texto plano (reglas de la maqueta aprobada): la ciudad tiene su
// estación; el Bajo Piura no tiene ninguna y la de referencia es la última antes; en el Bajo Chira la estación está en
// Amotape y el lugar queda aguas arriba (CHIRA_ABOVE) o junto a ella o aguas abajo (places.json); si la estación está en
// el distrito, se dice; si no, solo que es la de referencia.
function placeRelation(p, ref) {
  if (!ref) return "";
  if (ref.code === CITY) {
    return p.impacts_anchor === "impactos.html#ciudad" ? "Es la estación de la ciudad."
      : `${p.name} no tiene estación: ${ref.name}, en la ciudad, es la última antes del Bajo Piura.`;
  }
  if (ref.code === AMOTAPE) {
    if (p.district === "Amotape") return "La estación está en Amotape.";
    if (CHIRA_ABOVE.has(p.id)) return `${p.name} queda aguas arriba de esta estación: el agua pasa por ${p.name} antes de que la mida ${ref.name}, en Amotape.`;
    return `${p.name} queda junto a ${ref.name} (Amotape) o aguas abajo.`;
  }
  if (plain(ref.place) === plain(p.district)) return `La estación está en ${p.district}.`;
  return `${ref.name} es la estación de referencia de ${p.name}.`;
}

// ---------- Avisos de lluvias por distrito ----------

// Dónde se mira el aviso: el distrito o, en un centro poblado, el centro poblado (el nivel en su punto).
const rainWhere = (p) => (p.kind === "distrito" ? p.district : p.name);

// «N.° 519» o «N.° 515 y 519».
const warningNumbers = (list) => `N.° ${listJoin(list.map(String))}`;

// «2026-12-15» → «2026-12-16».
function nextDay(iso) {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

// Avisos de lluvias de weather_warnings que rigen ahora (no «Próximo») y no vencieron.
function rainWarningsNow(data) {
  const today = todayLima();
  return (data.weather_warnings || []).filter((w) => isRain(w.title) && w.status !== "Próximo" && !(senamhiDay(w.end) && senamhiDay(w.end) < today));
}

// El aviso de lluvias para el lugar, de rain_warning_areas (rainAreas, comun.js). null si el latest.json es anterior a
// D61. Si no: days (placeRainDay de hoy en adelante), today (el de hoy o null), missing (avisos sin mapa por distrito)
// y numbers (los avisos que cuentan en esos días).
function placeRain(p, data) {
  const areas = rainAreas(data);
  if (!areas) return null;
  const days = areas.days.map((d) => placeRainDay(d, p));
  const numbers = [...new Set(areas.days.flatMap((d) => (d.warnings || []).map((w) => w.number)))].sort((a, b) => a - b);
  return { days, today: days.find((d) => d.date === todayLima()) || null, missing: areas.missing, numbers };
}

// Avisos de lluvias de hoy que la consulta por punto de SENAMHI da en el distrito del lugar y que su mapa no marca
// (pointRainWarnings): en un distrito, si el distrito no tiene nivel; en un centro poblado, si no lo tiene su distrito
// (el punto de consulta es el pueblo capital, no el centro poblado). Sin los avisos de hoy sin mapa (unknown).
function pointConflicts(p, t, data, unknown) {
  const level = p.kind === "distrito" ? (t ? t.level : 0) : (t && t.district ? t.district.level : 0);
  if (level >= 2) return [];
  return pointRainWarnings(data, p.district).map((w) => w.number).filter((n) => !unknown.includes(n));
}

// La frase del aviso de lluvias para el veredicto (texto plano). sure, en minúscula para ir después de «Pero» o
// «Además,»: «rige un aviso de lluvias de nivel extremo hasta el 17 dic», «hoy rige…» si es solo hoy, o «SENAMHI tiene un
// aviso de lluvias de nivel fuerte del 16 dic al 17 dic» si empieza después; hasta el último día seguido con el mismo
// nivel; "" si ni hoy ni los días que vienen el aviso incluye el lugar. Si un día que viene tiene un nivel mayor, se
// agrega («hoy rige … de nivel moderado; el 17 dic, de nivel extremo»). doubt: una oración aparte si hoy no se sabe, o
// "". Hoy no se sabe con datos anteriores al cálculo por distrito, con el mapa de hoy pendiente, con un aviso que rige
// hoy sin mapa por distrito para hoy (rainTodayUnknown) o si la consulta por punto de SENAMHI da el aviso en el distrito
// y el mapa no (pointRainWarnings). En un centro poblado fuera del aviso, dice si el aviso cubre parte de su distrito.
function placeRainClause(p, data) {
  const where = rainWhere(p);
  const r = placeRain(p, data);
  if (!r) return { sure: "", doubt: rainWarningsNow(data).length ? `Rige un aviso de lluvias de SENAMHI; estos datos todavía no dicen si incluye ${where}.` : "" };
  let sure = "";
  const i = r.days.findIndex((d) => d.level >= 2);
  if (i >= 0) {
    const first = r.days[i];
    let last = first;
    for (const d of r.days.slice(i + 1)) {
      if (d.level !== first.level || d.date !== nextDay(last.date)) break;
      last = d;
    }
    const what = `un aviso de lluvias de nivel ${RAIN_LEVEL[first.level]}${rainShareText(first)}`;
    if (first.date === todayLima()) sure = last === first ? `hoy rige ${what}` : `rige ${what} hasta el ${dateLabel(last.date)}`;
    else sure = `SENAMHI tiene ${what} ${last === first ? `para el ${dateLabel(first.date)}` : `del ${dateLabel(first.date)} al ${dateLabel(last.date)}`}`;
    const higher = r.days.slice(r.days.indexOf(last) + 1).filter((d) => d.level > first.level);
    if (higher.length) {
      const top = higher.reduce((a, d) => (d.level > a.level ? d : a));
      sure += `; el ${dateLabel(top.date)}, de nivel ${RAIN_LEVEL[top.level]}${rainShareText(top)}`;
    }
  }
  let doubt = "";
  const t = r.today;
  if (!(t && t.level >= 2)) {
    const unknown = rainTodayUnknown(data);
    const points = pointConflicts(p, t, data, unknown);
    if (t && t.pending.length) doubt = `Falta el mapa de hoy del aviso de lluvias ${warningNumbers(t.pending)}: todavía no se sabe si incluye ${where}.`;
    else if (points.length) doubt = `SENAMHI da el aviso de lluvias ${warningNumbers(points)} como vigente en ${p.district}, pero su mapa por distrito no marca ${where}: vea Avisos.`;
    else if (unknown.length) doubt = `El aviso de lluvias ${warningNumbers(unknown)} de SENAMHI rige hoy, pero no trae mapa por distrito para hoy: no se sabe si incluye ${where}.`;
    else if (t && t.district && t.district.level >= 2) doubt = `${capitalize(rainDayText(p, t))}.`;
  }
  return { sure, doubt };
}

// «el 60 % del distrito de Catacaos» o «el distrito de Catacaos», si lo cubre entero.
function districtPart(p, d) {
  return typeof d.share === "number" && d.share < 1 ? `el ${num(Math.round(d.share * 100))}${NBSP}% del distrito de ${p.district}` : `el distrito de ${p.district}`;
}

// Nivel de un día para el lugar, en palabras: «nivel 4 (extremo) en el 79 % del distrito», «nivel 4 (extremo) en
// Pedregal Grande», «falta el mapa del aviso N.° 519», «el aviso no incluye el punto de Pedregal Grande, pero sí el
// 60 % del distrito de Catacaos (nivel 4 (extremo))» o «el aviso no incluye Catacaos». Texto plano.
function rainDayText(p, d) {
  if (d.level >= 2) return `${rainLevelText(d.level)}${p.kind === "distrito" ? rainShareText(d) : ` en ${p.name}`}`;
  if (d.pending.length) return `falta el mapa del aviso ${warningNumbers(d.pending)}`;
  if (d.district && d.district.level >= 2) return `el aviso no incluye el punto de ${p.name}, pero sí ${districtPart(p, d.district)}, con ${rainLevelText(d.district.level)}`;
  return `el aviso no incluye ${rainWhere(p)}`;
}

// El aviso de lluvias en la tarjeta de avisos (HTML): hoy, los días que vienen, lo que no se sabe y cómo se calcula. Con
// el color del nivel de hoy o, si hoy no hay, del mayor de los días que vienen; el nivel va siempre escrito.
function placeRainHtml(p, data) {
  const where = esc(rainWhere(p));
  const link = ' <a href="avisos.html">Ver avisos</a>';
  const r = placeRain(p, data);
  if (!r) return `<p><strong>Lluvias:</strong> estos datos todavía no traen el aviso de lluvias por distrito: no se sabe si incluye ${where}.${link}</p>`;
  const t = r.today;
  const lines = [];
  const unknown = rainTodayUnknown(data);
  const points = pointConflicts(p, t, data, unknown);
  // Lo que ya se dijo de hoy no se repite en la línea de los avisos sin mapa.
  const missing = r.missing.map((w) => w.number).filter((n) => !unknown.includes(n) && !points.includes(n));
  if (t && t.level >= 2) {
    lines.push(`<strong>Lluvias, hoy: ${esc(rainDayText(p, t))}.</strong>${t.pending.length ? ` Falta el mapa del aviso ${warningNumbers(t.pending)}: el nivel puede ser mayor.` : ""}`);
  } else if (t && t.pending.length) {
    lines.push(`<strong>Lluvias, hoy:</strong> falta el mapa del aviso ${warningNumbers(t.pending)}: todavía no se sabe si incluye ${where}.`);
  } else if (points.length) {
    lines.push(`<strong>Lluvias, hoy:</strong> SENAMHI da el aviso ${warningNumbers(points)} como vigente en ${esc(p.district)}, pero su mapa por distrito no marca ${where}: no se sabe con certeza.`);
  } else if (unknown.length) {
    lines.push(`<strong>Lluvias, hoy:</strong> rige el aviso ${warningNumbers(unknown)}, pero sin mapa por distrito para hoy: no se sabe si incluye ${where}.`);
  } else if (t) {
    lines.push(`<strong>Lluvias, hoy:</strong> ${t.district && t.district.level >= 2 ? esc(rainDayText(p, t)) : `el aviso de SENAMHI no incluye ${where}`}.`);
  } else {
    lines.push(`<strong>Lluvias, hoy:</strong> SENAMHI no tiene un aviso de lluvias por distrito para hoy en Piura.`);
  }
  const next = r.days.filter((d) => d.date > todayLima());
  if (next.length) lines.push(`Después: ${next.map((d) => `${dateLabel(d.date)}, ${esc(rainDayText(p, d))}`).join("; ")}.`);
  if (missing.length) lines.push(`El aviso ${warningNumbers(missing)} no trae mapa por distrito: no se sabe si incluye ${where}.`);
  const top = t && t.level >= 2 ? t.level : Math.max(0, ...r.days.map((d) => d.level));
  const tone = { 2: "amarillo", 3: "naranja", 4: "rojo" }[top];
  const body = lines.map((l) => `<p>${l}</p>`).join("");
  const box = tone ? `<div class="notice rain-${tone}">${icon("cloud-rain")}<div>${body}</div></div>` : body;
  const how = p.kind === "distrito" ? "El nivel del distrito es el más alto que cubre al menos el 1 % de su área"
    : `El nivel es el del punto de ${esc(p.name)}`;
  const nums = r.numbers.length ? ` (aviso ${warningNumbers(r.numbers)})` : "";
  return r.days.length ? `${box}<p class="bp-small">${how}: cálculo del observatorio con el mapa de SENAMHI${nums}. Cada día va de 00:00 a 23:59.${link}</p>`
    : `${box}<p class="bp-small">${link.trim()}</p>`;
}

// ---------- Tarjetas ----------

// El río: la estación de referencia (stationCard, comun.js) con lo que es para el lugar y lo que viene de aguas arriba
// (upstreamCard). El aviso de SENAMHI de la estación va en la tarjeta de avisos. { title, html }.
function riverCardHtml(p, data, by) {
  if (!p.river_station) return { title: "El río", html: `<p>El observatorio no tiene una estación de río de referencia para ${esc(p.name)}.</p>` };
  const ref = by[p.river_station];
  const ups = (p.upstream || []).map((c) => by[c]).filter(Boolean);
  const shared = upstreamTime(ups, data);
  const up = ups.length ? `<h3 class="mz-h3">Viene de aguas arriba${shared ? ` · dato ${ofTime(shared)}` : ""}</h3>`
    + `<div class="mz-up">${ups.map((s) => upstreamCard(s, data, !shared)).join("")}</div>` : "";
  const notes = upstreamNotesHtml(ups, data);
  return {
    title: ref ? `El río ${ref.river} · ${ref.name}` : "El río",
    html: stationCard(ref, data, esc(placeRelation(p, ref)), ref ? ref.name : "su estación de referencia", false) + up + (notes ? `<div class="bp-notes mz-notes">${notes}</div>` : ""),
  };
}

// Código de una estación de lluvia sin el nombre que SENAMHI agrega a las convencionales: en rain_day vienen como
// «P-5.1947_-79.9711_MORROPON» (y a veces repetidas, «…_MORROPON-2»); en places.json, como «P-5.1947_-79.9711». Es la
// misma clave que usan rainDayList (lluvia.js) y site_key (temporada_lluvia.py).
const rainKey = (code) => String(code).split("_").slice(0, 2).join("_");

// Lluvia de ayer en la estación del lugar: la primera de sus estaciones diarias (places.json, de la más cercana a la
// más lejana) con dato en rain_day; una estación con same_as cuenta como la otra. Si SENAMHI la publica dos veces, la
// de mayor lluvia. { st, row, date } o null.
function dailyFor(p, data) {
  const rd = data.rain_day;
  if (!rd || !Array.isArray(rd.stations)) return null;
  for (const st of (p.rain_stations || []).filter((s) => s.network === "diaria")) {
    const keys = [st.code, st.same_as].filter(Boolean).map(rainKey);
    const rows = rd.stations.filter((x) => keys.includes(rainKey(x.code)) && typeof x.value_mm === "number");
    if (rows.length) return { st, row: rows.reduce((a, x) => (x.value_mm > a.value_mm ? x : a)), date: rd.date };
  }
  return null;
}

// Lluvia: la última hora, solo si el lugar tiene una estación que la mida (si no, se dice, sin un cero); la de ayer en
// su estación, con su calificación de SENAMHI si la tiene, y el enlace a su zona de Lluvia.
function rainCardHtml(p, data) {
  const hourly = (p.rain_stations || []).filter((s) => s.network === "horaria");
  let now;
  if (!hourly.length) now = `No hay estación que mida la lluvia de cada hora en ${esc(p.name)}.`;
  else {
    now = hourly.map((s) => {
      const r = (data.rain_now || []).find((x) => x.code === s.code);
      if (!r || r.last_hour_mm === null || !r.time_local) return `Sin dato de la última hora en ${esc(s.name)}.`;
      if (isStale(r.time_local, data)) return `Sin dato reciente de ${esc(s.name)}: el último es del ${dayHour(r.time_local)}.`;
      const what = rainIntensity(r.last_hour_mm);
      return `Última hora: ${num(r.last_hour_mm, 1)}${NBSP}mm${what ? ` (${what})` : ""} en ${esc(s.name)} (dato ${ofTime(r.time_local)}).`;
    }).join(" ");
  }
  const d = dailyFor(p, data);
  let past;
  if (!(p.rain_stations || []).some((s) => s.network === "diaria")) past = `El observatorio no tiene una estación de lluvia diaria para ${esc(p.name)}.`;
  else if (!d) past = `Sin dato de lluvia${data.rain_day && data.rain_day.date ? ` del ${dateLabel(data.rain_day.date)}` : ""} en sus estaciones.`;
  else {
    const c = rainClass(d.row);
    const far = d.st.scope === "zona" ? `, a ${num(d.st.km, 1)}${NBSP}km de ${esc(p.name)}` : "";
    past = `${capitalize(relDay(d.date))}: ${num(d.row.value_mm, 1)}${NBSP}mm en ${esc(d.st.name)}${far}${c && c.level ? `: ${c.label.toLowerCase()} para esa estación, según SENAMHI` : ""}.`;
  }
  const zone = (MZ.zones || {})[p.rain_zone];
  const link = zone ? `<a href="lluvia.html#zona=${esc(p.rain_zone)}">Lluvia en ${esc(zone.charAt(0).toLowerCase() + zone.slice(1))}</a>` : '<a href="lluvia.html">Lluvia en Piura</a>';
  return `<p>${now}</p><p>${past}</p><p class="bp-small">${link}</p>`;
}

// Quebradas del distrito (D59), por distrito y provincia (hay dos Salitral y dos Bellavista). Sin zonas, «no marca
// zonas en …» y, en la ciudad y el Bajo Piura, la nota fija; nunca «ninguna» como tranquilidad. Con la consulta caída, lo
// dice. HTML.
function ravinesHtml(p, data) {
  const st = ravineState(data);
  const link = ' <a href="quebradas.html">Ver quebradas</a>';
  const flat = p.rain_zone === "ciudad-bajo-piura" ? ` ${RAVINE_FLAT}` : "";
  const none = `<strong>Quebradas:</strong> el aviso de SENAMHI no marca zonas en ${esc(p.district)}.`;
  if (st.kind === "failed") return `<p><strong>Quebradas:</strong> ${esc(ravineStateText(st))}.${link}</p>`;
  if (st.kind === "none") return `<p>${none}${flat}${link}</p>`;
  const held = st.failed ? ` No pudimos consultar el aviso${st.since ? ` ${sinceTime(st.since)}` : ""}: es el último que se tiene.` : "";
  const zones = st.rw.zones.filter((z) => plain(z.district) === plain(p.district) && plain(z.province) === plain(p.province));
  if (!zones.length) return `<p>${none}${flat}${held}${link}</p>`;
  const max = Math.max(...zones.map((z) => z.level));
  return `<p>${chip(ravineStatus(max))} <strong>Quebradas:</strong> SENAMHI marca ${zonesText(zones.length)} en ${esc(p.district)} ${ravineWhen(st.rw)}.${held}${link}</p>`;
}

// Avisos de SENAMHI vigentes: lluvias por distrito, el aviso de ríos de su estación (si lo hay o si pasó un umbral sin
// aviso, warningNote) y las quebradas de su distrito.
function warningsCardHtml(p, data, by) {
  const ref = by[p.river_station];
  const river = ref ? warningNote(ref, data) : "";
  return placeRainHtml(p, data) + (river ? `<p><strong>Río (${esc(ref.name)}):</strong> ${river}</p>` : "") + ravinesHtml(p, data);
}

// Qué pasó aquí: los hechos de bajo_pueblos.yml del lugar (y, en un centro poblado, los de su distrito), las quebradas de
// places.json con su fuente y el enlace a Qué pasó en cada zona. Sin registro, invita a escribir al autor.
function historyHtml(p) {
  const fact = (f) => `<p><strong>${esc(f.year)}.</strong> ${esc(capitalize(f.text))} (<a href="${safeUrl(f.url)}" rel="noopener">${esc(f.source)}</a>).</p>`;
  const own = ((MZ.facts || {})[p.name] || []).map(fact);
  const district = p.kind !== "distrito" ? ((MZ.facts || {})[p.district] || []).map(fact) : [];
  // La fuente de cada hecho va en su texto; el enlace lleva a la revisión documental (docs/quebradas.md), sin nombrar
  // el archivo ni sus secciones, que solo dicen algo en el repositorio.
  const ravines = (p.ravines || []).map((q) => `<p><strong>${esc(q.name === "(sin nombre)" ? "Quebrada sin nombre" : q.name)}.</strong> `
    + `${esc(capitalize(q.fact))} (<a href="${safeUrl(MZ.ravines_doc)}" rel="noopener">revisión de fuentes</a>).</p>`);
  const parts = [...own];
  if (district.length) parts.push(`<h3 class="mz-h3">En el distrito de ${esc(p.district)}</h3>`, ...district);
  if (ravines.length) parts.push(...(own.length || district.length ? [`<h3 class="mz-h3">Quebradas</h3>`] : []), ...ravines);
  const ask = MZ.write ? ` <a href="${safeUrl(MZ.write)}" rel="noopener">Escriba al autor</a>.` : "";
  const html = parts.length ? parts.join("") : `<p>Sin registro de ${esc(p.name)} en el archivo del observatorio. ¿Sabe qué pasó aquí en 1998, 2017 o 2023?${ask}</p>`;
  const zone = /^impactos\.html#[\w-]+$/.test(p.impacts_anchor || "") ? `<p class="bp-small"><a href="${p.impacts_anchor}">Todo lo que pasó en la zona, con caudales y fuentes</a></p>` : "";
  return html + zone;
}

// ---------- Veredicto y boletín corto ----------

// Veredicto por tipo de lugar (HTML). La ciudad y el Bajo Piura (estación de referencia Puente Eguiguren): el de Bajo
// Piura (bajoVerdict), con el aviso de lluvias de su distrito; si el río en la ciudad está en color o subiendo, antes va
// su estado (bajoVerdict habla de lo que viene de aguas arriba). Los demás: el estado de su estación de referencia y el
// aviso de lluvias de su distrito, en negrita. Sin estación de referencia (Paita), lo dice; si la estación no vino en
// los datos, también. Lo que no se sabe del aviso de lluvias va en una oración aparte.
function placeVerdict(p, data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const ref = by[p.river_station];
  const { sure, doubt } = placeRainClause(p, data);
  const tail = doubt ? ` ${esc(doubt)}` : "";
  const now = (s) => `El río ${esc(s.river)} en ${esc(s.name)}: <strong>${esc(stateWords(s, data))}</strong>`
    + `${isLive(s, data) ? `, ${val(s.value, s.unit)}${s.trend && s.trend.label ? `, ${s.trend.label}` : ""}` : ""}.`;
  if (p.river_station === CITY) return `${ref && !cityCalm(ref, data) ? `${now(ref)} ` : ""}${bajoVerdict(data, esc(sure))}${tail}`;
  const rain = sure ? ` <strong>${esc(capitalize(sure))}.</strong>` : "";
  if (!p.river_station) return `El observatorio no tiene una estación de río de referencia para ${esc(p.name)}.${rain}${tail}`;
  if (!ref) return `Esta actualización no trae el dato de la estación de río de referencia de ${esc(p.name)}.${rain}${tail}`;
  return `${now(ref)}${rain}${tail}`;
}

// HTML a texto plano (el veredicto para WhatsApp).
function plainText(html) {
  return String(html).replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[k]);
}

// La línea del aviso de lluvias en el boletín corto: «• Aviso de lluvias de SENAMHI para Catacaos: hoy, nivel 4
// (extremo); 16 dic, nivel 4 (extremo)», con los días que lo incluyen (en un centro poblado, también los que cubren
// parte de su distrito). "" si no hay ninguno: lo que no se sabe ya va en el veredicto, la segunda línea.
function rainShareLine(p, data) {
  const r = placeRain(p, data);
  const cp = p.kind !== "distrito";
  const days = r ? r.days.filter((d) => d.level >= 2 || (cp && d.district && d.district.level >= 2)) : [];
  if (!days.length) return "";
  const when = (d) => (d.date === todayLima() ? "hoy" : dateLabel(d.date));
  // En un centro poblado, el nivel solo: la línea ya dice «para Narihualá».
  const level = (d) => (cp && d.level >= 2 ? rainLevelText(d.level) : rainDayText(p, d));
  return `• Aviso de lluvias de SENAMHI para ${rainWhere(p)}: ${days.map((d) => `${when(d)}, ${level(d)}`).join("; ")}`;
}

// La estación sin dato reciente en el boletín corto: «sin dato reciente; el último, 689 m³/s (amarillo), es del 15 dic,
// 18:00». El color va una sola vez y en minúscula (lastData lo escribe en mayúsculas y stateWords lo repetía).
function oldShare(s) {
  if (!s.time_local || s.value === null) return "sin dato en 72 horas";
  const color = s.status in LEVEL_RANK && s.status !== "normal" ? ` (${s.status})` : "";
  return `sin dato reciente; el último, ${val(s.value, s.unit)}${color}, es del ${dayHour(s.time_local)}`;
}

// Boletín corto del lugar para WhatsApp (la maqueta aprobada): veredicto, su estación, aguas arriba, lluvia de ayer, el
// aviso de lluvias del distrito, las quebradas si hay zonas, los teléfonos y el enlace mi-zona.html#lugar={id}.
function placeShareText(p, data) {
  const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
  const ref = by[p.river_station];
  const lines = [`*🌊 ${p.name}* · ${dayHour(data.generated_at_utc)}`, `*${plainText(placeVerdict(p, data))}*`];
  if (ref) {
    const now = isLive(ref, data) ? `${val(ref.value, ref.unit)} — ${stateOf(ref, data).label}${ref.trend && ref.trend.label ? `, ${ref.trend.label}` : ""}`
      : oldShare(ref);
    lines.push(`• ${ref.name}: ${now}. ${placeRelation(p, ref)}`);
  }
  const ups = (p.upstream || []).map((c) => by[c]).filter(Boolean);
  if (ups.length) lines.push(`• Aguas arriba: ${ups.map((s) => `${s.name} ${isLive(s, data) ? `${val(s.value, s.unit)} ` : ""}(${stateWords(s, data)})`).join("; ")}`);
  const d = dailyFor(p, data);
  if (d) lines.push(`• Lluvia ${relDay(d.date)}: ${num(d.row.value_mm, 1)} mm en ${d.st.name}`);
  const rain = rainShareLine(p, data);
  if (rain) lines.push(rain);
  const rw = ravineCurrent(data);
  const zones = rw ? rw.zones.filter((z) => plain(z.district) === plain(p.district) && plain(z.province) === plain(p.province)) : [];
  if (zones.length) lines.push(`• Quebradas: SENAMHI marca ${zonesText(zones.length)} en ${p.district} ${ravineWhen(rw)}`);
  const base = ((data.project && data.project.public_url) || location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "")).replace(/\/?$/, "/");
  lines.push("", "☎️ 115 Defensa Civil · 116 Bomberos · 105 Policía · 106 SAMU", "Datos de SENAMHI, provisionales. No es una fuente de alerta oficial.",
    `${base}mi-zona.html#lugar=${p.id}`);
  return lines.join("\n").replace(/\u00a0/g, " ");
}

// ---------- Mapa chico ----------

// Posición en el dibujo con la proyección del mapa de la portada (build_site.py la toma de mapa-base.html).
function mzXY(lon, lat) {
  const f = MZ.frame;
  return [(lon - f.lon0) * f.kx, (f.lat0 - lat) * f.ky];
}

function mzRings(rings) {
  return rings.map((r) => `M${r.map(([lon, lat]) => mzXY(lon, lat).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`).join("");
}

function mzPath(g) {
  return g.type === "MultiPolygon" ? g.coordinates.map(mzRings).join("") : mzRings(g.coordinates);
}

function mzPoints(g) {
  return (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]).flatMap((rings) => rings[0]).map(([lon, lat]) => mzXY(lon, lat));
}

// Nombres del mapa chico sin pisarse (D62; en la maqueta, «Chulucanas», «Pte. Ñácara» y «San Pedro» se tapaban). Cada
// nombre prueba, en orden, a la derecha, a la izquierda, arriba y abajo de su punto y en las cuatro diagonales, y se
// queda con el primer lugar que no toca otro nombre ni otro punto; si ninguno está libre, con el que menos se
// superpone. items, en orden de prioridad: [{ x, y, r, w, h }] (centro y radio del punto, ancho y alto del nombre, en
// unidades del dibujo). Devuelve, por item, la caja del nombre [izquierda, arriba, derecha, abajo].
function placeLabels(items) {
  const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const dots = items.map((it) => [it.x - it.r, it.y - it.r, it.x + it.r, it.y + it.r]);
  const placed = [];
  for (const [i, it] of items.entries()) {
    const { x, y, r, w, h } = it;
    const g = r + h * 0.2, d = r * 0.75;
    const tries = [[x + g, y - h / 2], [x - g - w, y - h / 2], [x - w / 2, y - g - h], [x - w / 2, y + g],
      [x + d, y - d - h], [x + d, y + d], [x - d - w, y - d - h], [x - d - w, y + d]];
    let best = null;
    for (const [l, t] of tries) {
      const box = [l, t, l + w, t + h];
      const cost = placed.reduce((s, o) => s + overlap(box, o), 0) + dots.reduce((s, o, j) => s + (j === i ? 0 : overlap(box, o)), 0);
      if (!best || cost < best.cost) best = { box, cost };
      if (!cost) break;
    }
    placed.push(best.box);
  }
  return placed;
}

// El mapa chico: los distritos de INEI, el del lugar resaltado, sus estaciones (la de referencia y las de aguas arriba,
// con el color de su estado) y el lugar, con sus nombres. El encuadre abarca el distrito, las estaciones, el lugar y los
// nombres. Sin la geometría, lo dice.
function mzMap(p, data, by) {
  const fig = $("mz-map");
  if (!fig || !MZ.frame) return;
  const sts = [p.river_station, ...(p.upstream || [])].map((c) => by[c]).filter((s) => s && typeof s.lat === "number");
  fig.setAttribute("aria-label", `Mapa: ${p.name}${p.kind !== "distrito" ? `, en el distrito de ${p.district}` : ""}${sts.length ? `, y ${sts.length === 1 ? "la estación" : "las estaciones"} de río ${listJoin(sts.map((s) => s.name))}` : ""}.`);
  if (!mz.geo) {
    fig.innerHTML = `<p class="mz-map-msg">${mz.geoFailed ? "No se pudo cargar el mapa de distritos." : "Cargando el mapa de distritos…"}</p>`;
    return;
  }
  const feats = mz.geo.features || [];
  const own = feats.find((f) => f.properties.ubigeo === p.ubigeo);
  const pts = [...(own ? mzPoints(own.geometry) : []), ...sts.map((s) => mzXY(s.lon, s.lat)), mzXY(p.lon, p.lat)];
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  let [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const pad = Math.max(4, 0.12 * Math.max(x1 - x0, y1 - y0));
  const inner = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  const short = (n) => n.replace(/^Puente /, "Pte. ");
  const [px, py] = mzXY(p.lon, p.lat);
  // Letra y puntos en unidades del dibujo: unos 13 px en un mapa de 380 px, es decir, 1/28 del ancho final. Los nombres
  // agrandan el encuadre, y con él achicaban la letra (en Sullana, con las estaciones lejos, quedaba en unos 9 px): se
  // repite el cálculo con el ancho que resulta hasta que la letra cambie menos de 2 %.
  let fs = (inner[2] - inner[0]) / 28, items, boxes;
  for (let k = 0; k < 6; k++) {
    const width = (text, bold) => text.length * fs * (bold ? 0.62 : 0.58);
    const rs = fs * 28 / 75, rme = fs * 28 / 85;
    items = [{ x: px, y: py, r: rme * 1.6, w: width(p.name, true), h: fs * 1.3, text: p.name, bold: true },
      ...sts.map((s) => { const [x, y] = mzXY(s.lon, s.lat); return { x, y, r: rs * 1.4, w: width(short(s.name)), h: fs * 1.2, text: short(s.name) }; })];
    boxes = placeLabels(items);
    [x0, y0, x1, y1] = inner;
    for (const b of boxes) [x0, y0, x1, y1] = [Math.min(x0, b[0] - fs * 0.4), Math.min(y0, b[1] - fs * 0.4), Math.max(x1, b[2] + fs * 0.4), Math.max(y1, b[3] + fs * 0.4)];
    const next = (x1 - x0) / 28;
    if (k === 5 || Math.abs(next - fs) < 0.02 * fs) break;
    fs = next;
  }
  const rs = fs * 28 / 75, rme = fs * 28 / 85;
  const n = (v) => v.toFixed(1);
  const dots = sts.map((s) => { const [x, y] = mzXY(s.lon, s.lat); return `<circle class="mz-st t-${toneOf(s, data)}" cx="${n(x)}" cy="${n(y)}" r="${n(rs)}"/>`; }).join("");
  const labels = items.map((it, i) => `<text class="mz-lbl${it.bold ? " b" : ""}" x="${n(boxes[i][0])}" y="${n(boxes[i][1] + it.h * 0.76)}" font-size="${n(it.bold ? fs * 1.08 : fs)}">${esc(it.text)}</text>`).join("");
  fig.innerHTML = `<svg viewBox="${n(x0)} ${n(y0)} ${n(x1 - x0)} ${n(y1 - y0)}" aria-hidden="true" focusable="false">`
    + `<rect class="mz-sea" x="${n(x0)}" y="${n(y0)}" width="${n(x1 - x0)}" height="${n(y1 - y0)}"/>`
    + feats.map((f) => `<path class="mz-d${f === own ? " on" : ""}" d="${mzPath(f.geometry)}"/>`).join("")
    + `${dots}<circle class="mz-me" cx="${n(px)}" cy="${n(py)}" r="${n(rme)}"/>${labels}</svg>`;
}

// La geometría de los distritos, una sola vez; sin conexión la da la copia de sw.js, si la página se abrió antes.
async function mzLoadGeo() {
  try {
    const res = await fetch(MZ_GEO_URL);
    if (!res.ok) throw new Error("HTTP " + res.status);
    mz.geo = await res.json();
  } catch (err) {
    console.error(err);
    mz.geoFailed = true;
  }
  mzDraw(false);
}

// ---------- Armado ----------

// Sin lugar o con un id que no existe: el buscador y un mensaje.
function mzNotFound(id) {
  document.title = "Mi zona · Observatorio Río Piura";
  $("mz-crumb").textContent = "Mi zona";
  $("mz-name").textContent = "Mi zona";
  for (const el of ["mz-sub", "mz-verdict", "mz-actions", "mz-body"]) $(el).hidden = true;
  $("mz-find").hidden = false;
  $("mz-find-msg").textContent = id
    ? `No encontramos «${id}» entre los lugares del observatorio. Escriba el nombre de su distrito o centro poblado.`
    : "Escriba el nombre de su distrito o centro poblado para ver cómo están el río y la lluvia y qué avisos de SENAMHI lo incluyen.";
}

// Dibuja el lugar del hash con los datos que hay (state.data, de startData). focus: se llegó con el buscador o con un
// enlace dentro de la página: el foco va al título.
function mzDraw(focus) {
  const { id, place: p } = placeOfHash();
  if (!p) {
    mzNotFound(id);
    if (focus) $("mz-q").focus();
    return;
  }
  document.title = `${p.name} · Mi zona · Observatorio Río Piura`;
  $("mz-crumb").innerHTML = `<a href="mi-zona.html">Mi zona</a> <span aria-hidden="true">›</span> ${esc(p.name)}`;
  $("mz-name").textContent = p.name;
  $("mz-sub").textContent = placeDescription(p);
  $("mz-sub").hidden = false;
  $("mz-find").hidden = true;
  $("mz-body").hidden = false;
  const data = state.data;
  $("mz-paso").innerHTML = historyHtml(p);
  if (data) {
    const by = Object.fromEntries(data.stations.map((s) => [s.code, s]));
    $("mz-verdict").innerHTML = placeVerdict(p, data);
    const river = riverCardHtml(p, data, by);
    $("h-mz-rio").textContent = river.title;
    $("mz-rio").innerHTML = river.html;
    $("mz-lluvia").innerHTML = rainCardHtml(p, data);
    $("mz-avisos").innerHTML = warningsCardHtml(p, data, by);
    const text = placeShareText(p, data);
    $("mz-wa-text").textContent = text;
    bindShare($("contenido"), text);
    $("mz-actions").hidden = false;
    mzMap(p, data, by);
  } else {
    $("mz-verdict").textContent = mz.failed ? "No se pudieron cargar los datos de la última hora." : "Cargando los datos de la última hora…";
    for (const el of ["mz-rio", "mz-lluvia", "mz-avisos"]) $(el).innerHTML = `<p class="muted">${mz.failed ? "Sin datos." : "Cargando…"}</p>`;
    $("mz-actions").hidden = true;
    mzMap(p, { stations: [] }, {});
  }
  $("mz-verdict").hidden = false;
  if (focus) {
    $("mz-name").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

// Sin datos ni copia guardada: la línea de la hora queda vacía y el recuadro de arriba lo dice (como app.js).
function mzFailed() {
  mz.failed = true;
  document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; });
  $("stale").hidden = false;
  $("stale").innerHTML = `${icon("circle-alert")}<span>No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span>`;
  mzDraw(false);
}

document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
mzDraw(false);
mzLoadGeo();
// En la computadora, la columna más corta (las tarjetas o el mapa con el mensaje) acompaña el desplazamiento.
stickShorter($("mz-cards"), $("mz-side"));
addEventListener("hashchange", () => mzDraw(true));
// tick: con los mismos datos, al pasar la medianoche o la hora de un aviso, «hoy» y lo vigente cambian.
startData({ render: (data, fromCache) => { renderHeader(data, fromCache); mzDraw(false); }, failed: mzFailed, tick: () => mzDraw(false) });
