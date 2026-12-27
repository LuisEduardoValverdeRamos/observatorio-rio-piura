"use strict";

// «Mi zona» (D62 y D64): mi-zona.html. Sin lugar, el tablero: el filtro por nombre y por zona o provincia (D94: el
// grupo Bajo Piura, #grupo=bajo-piura), el mapa de los distritos con el color del aviso de lluvias de hoy y la lista de
// los lugares de pipeline/config/places.json con tres etiquetas (río, lluvia hoy y quebradas). Con #lugar={id}, la
// ficha, que cambia con hashchange: el veredicto (D96: tres oraciones como máximo), el aviso del Bajo Piura en los lugares
// de su grupo, el semáforo (río, aviso de lluvias y quebradas), cuatro gráficos (el río en 72 horas, el aviso de los próximos días, la
// lluvia del último día en su zona y la de los últimos 7 días), qué pasó allí, un mapa chico y el boletín corto para
// WhatsApp. Usa las reglas y el formato de comun.js. La vista de cada lugar va en la página (#mz-cfg, build_site.py);
// la geometría de los distritos (geo/distritos.json) y la lluvia de los últimos días (data/rain_days.json) se piden
// aparte.

let MZ = { frame: null, places: [], zones: {}, facts: {}, write: "", ravines_doc: "" };
try { MZ = JSON.parse($("mz-cfg").textContent); } catch (_) { /* sin configuración: queda el tablero vacío */ }

const MZ_GEO_URL = "geo/distritos.json";
const MZ_DAYS_URL = "data/rain_days.json";
// Lugares del Bajo Chira aguas arriba de Puente Simón Rodríguez (Amotape): el agua pasa por ellos antes de que la
// estación la mida. Es lo que dice places.json de cada uno (sources.river_station: «el distrito está aguas arriba de la
// estación», de data/impactos.json, zona bajo-chira); tests/js/mi-zona.test.mjs comprueba que coincidan.
const CHIRA_ABOVE = new Set(["sullana", "bellavista", "ignacio-escudero", "marcavelica", "miguel-checa", "querecotillo",
  "salitral-sullana", "la-huaca", "tamarindo"]);
// Nota fija de D59 para la ciudad y el Bajo Piura (la misma de quebradas.html): el aviso de quebradas no marcó zonas allí
// en los avisos revisados. Sin ella, «no marca zonas» se leería como que allí no hay peligro.
// D82: si el distrito tiene quebradas registradas (places.json, ravines: Catacaos, Castilla, La Arena, La Unión, Vice…; en un
// centro poblado, las de su distrito), lo dice: la nota sola las descartaba y «Qué pasó aquí», en la misma página, las
// registra. «Registradas» y no «se activaron»: en algunos distritos el registro es una faja marginal o un punto crítico.
const RAVINE_FLAT = "Es un aviso para huaicos: en sus avisos del 26 de noviembre y del 10, 13 y 15 de diciembre no marcó "
  + "ninguna zona en la ciudad de Piura ni en el Bajo Piura.";
const RAVINE_KNOWN = "Aun así, en el distrito hay quebradas registradas en lluvias anteriores: están en «Qué pasó aquí».";
const RAVINE_RAIN = "Aquí inundan sobre todo la lluvia, las cuencas ciegas (zonas bajas donde se empoza el agua) y los drenes: para "
  + "eso está el aviso de lluvias.";
const knownRavines = (p) => (p.ravines || []).length > 0
  || (p.kind !== "distrito" && (MZ.places || []).some((q) => q.kind === "distrito" && q.ubigeo === p.ubigeo && (q.ravines || []).length));
const ravineFlatText = (p) => [RAVINE_FLAT, knownRavines(p) ? RAVINE_KNOWN : "", RAVINE_RAIN].filter(Boolean).join(" ");
// Etiquetas de la lista y del semáforo que no son un estado de SENAMHI (las del aviso de lluvias y de quebradas están en
// comun.js desde D81: también las usa el resumen de la portada).
const NO_STATION = { label: "SIN ESTACIÓN", cls: "s-u", icon: "circle-dashed" };
const WEEKDAY = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
// geo: los distritos; days: data/rain_days.json (null mientras no llega, false si falló).
// timingFor: el lugar con el que se dibujó el aviso del Bajo Piura (D94).
const mz = { geo: null, geoFailed: false, days: null, daysAsked: false, failed: false, ravines: null, ravinesAsked: false, timingFor: null, here: null, counted: null, countSeq: 0 };
// Filtro del tablero: grupo ("" = ninguno), provincia ("" = todas) y lo escrito. El grupo va en la dirección
// (#grupo=bajo-piura); la provincia y lo escrito, no.
const board = { group: "", prov: "", text: "" };
// D94 (a pedido de Luis, 26-dic-2026): grupos del tablero, antes de las provincias. «Bajo Piura» reemplaza a la página
// Bajo Piura: los lugares de places.json con la zona bajo-piura de «Qué pasó en cada zona» (11 distritos y 6 centros
// poblados); build_site.py usa la misma regla para bajo-piura.html#pueblo=… (LOWER_PIURA_ANCHOR). Su ficha lleva el aviso
// de que el río en la ciudad no adelanta al Bajo Piura (#mz-timing).
const MZ_GROUPS = { "bajo-piura": { name: "Bajo Piura", has: (p) => p.impacts_anchor === "impactos.html#bajo-piura" } };
const inGroup = (p, group) => !!MZ_GROUPS[group] && MZ_GROUPS[group].has(p);

// ---------- Filtro por nombre (D62; fue el buscador de la barra hasta D64) ----------
// Estas tres funciones no tocan la página (tests/js/buscar.test.mjs).

// Texto para comparar: sin tildes (la ñ cuenta como n), en minúsculas, sin signos y con un solo espacio.
function searchFold(text) {
  return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Lugares que coinciden con lo escrito, del más al menos parecido, como mucho max: primero los que empiezan así (el
// nombre antes que un alias), luego los que tienen una palabra que empieza así, luego los que lo contienen y, al final,
// los centros poblados de un distrito que empieza así (los de Catacaos al escribir «cata»). A igual parecido, los
// distritos antes que los centros poblados y en orden alfabético. Cada resultado: { place, alias }, con el alias que
// coincidió si no fue el nombre (Miguel Checa al escribir «sojo»).
function searchPlaces(index, query, max = 8) {
  const q = searchFold(query);
  if (!q) return [];
  const rank = (p) => {
    let best = null;
    for (const [text, alias] of [[p.name, null], ...(p.aliases || []).map((a) => [a, a])]) {
      const t = searchFold(text);
      const s = t.startsWith(q) ? 0 : ` ${t}`.includes(` ${q}`) ? 2 : t.includes(q) ? 4 : null;
      if (s !== null && (!best || s + (alias ? 1 : 0) < best.score)) best = { score: s + (alias ? 1 : 0), alias };
    }
    if (!best && p.kind !== "distrito" && searchFold(p.district).startsWith(q)) best = { score: 6, alias: null };
    return best;
  };
  const kind = (p) => (p.kind === "distrito" ? 0 : 1);
  return (index || []).map((p) => ({ p, r: rank(p) })).filter((x) => x.r)
    .sort((a, b) => a.r.score - b.r.score || kind(a.p) - kind(b.p) || a.p.name.localeCompare(b.p.name, "es"))
    .slice(0, max).map((x) => ({ place: x.p, alias: x.r.alias }));
}

// «distrito · provincia de Sullana» o «centro poblado · distrito de Catacaos»: lo que distingue a los dos Salitral y
// a los dos Bellavista.
function searchMeta(p) {
  return p.kind === "distrito" ? `distrito · provincia de ${p.province}` : `${p.kind} · distrito de ${p.district}`;
}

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

// El grupo de #grupo={id} (D94), o "" si no hay o no existe.
function groupOfHash() {
  const m = location.hash.match(/(?:^#|&)grupo=([^&]*)/);
  let id = "";
  if (m) {
    try { id = decodeURIComponent(m[1]); } catch (_) { id = m[1]; }
  }
  return MZ_GROUPS[id] ? id : "";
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
  if (stationInDistrict(p, ref)) return `La estación está en ${p.district}.`;
  return `${ref.name} es la estación de referencia de ${p.name}.`;
}

// D96: si la estación está en el distrito del lugar. Con el mapa de distritos cargado, por su punto (inDistrict, comun.js:
// Hacienda Barrios, «Río Bigote (Morropón)», está en San Juan de Bigote); sin él, por el nombre del lugar de la estación
// sin el paréntesis («Salitral (Morropón)», «Suyo (Ayabaca)»). Antes se comparaba el lugar entero con el distrito, y en
// esos tres decía «X es la estación de referencia de Y».
function stationInDistrict(p, ref) {
  const f = mz.geo && p.ubigeo ? (mz.geo.features || []).find((x) => x.properties.ubigeo === p.ubigeo) : null;
  if (f && typeof ref.lat === "number" && typeof ref.lon === "number") return inDistrict([ref.lat, ref.lon], f.geometry);
  return plain(String(ref.place || "").replace(/\s*\([^)]*\)$/, "")) === plain(p.district);
}

const byCode = (data) => Object.fromEntries((data ? data.stations : []).map((s) => [s.code, s]));

// ---------- Avisos de lluvias por distrito ----------

// Dónde se mira el aviso: el distrito o, en un centro poblado, el centro poblado (el nivel en su punto).
const rainWhere = (p) => (p.kind === "distrito" ? p.district : p.name);



// Avisos de lluvias de weather_warnings que rigen ahora, con su inicio y su fin contra el reloj (warningPhase, D76).
function rainWarningsNow(data) {
  return (data.weather_warnings || []).filter((w) => isRain(w.title) && warningPhase(w) === "vigente");
}


// Avisos de lluvias de hoy que la consulta por punto de SENAMHI da en el distrito del lugar y que su mapa no marca
// (pointRainWarnings): en un distrito, si el distrito no tiene nivel; en un centro poblado, si no lo tiene su distrito
// (el punto de consulta es el pueblo capital, no el centro poblado). Sin los avisos de hoy sin mapa (unknown).
function pointConflicts(p, t, data, unknown) {
  const level = p.kind === "distrito" ? (t ? t.level : 0) : (t && t.district ? t.district.level : 0);
  if (level >= 2) return [];
  return pointRainWarnings(data, p.district).map((w) => w.number).filter((n) => !unknown.includes(n));
}


// «Falta el mapa por distrito del aviso de lluvias N.° 520: el nivel puede ser mayor.», si un aviso que cubre el día
// no tiene mapa, aunque otro ya dé un nivel. "" si no falta ninguno.
const higherText = (unknown) => (unknown.length ? `Falta el mapa por distrito del aviso de lluvias ${warningNumbers(unknown)}: el nivel puede ser mayor.` : "");

// El aviso de lluvias de hoy para el lugar, en la etiqueta de la lista y del semáforo: { kind, level, share }. kind:
// "level" (el lugar tiene nivel 2 o más), "district" (un centro poblado fuera del aviso, con parte de su distrito
// dentro), "unknown" (hoy no se sabe: las mismas razones de placeRainClause) o "none". Con un nivel, more: los avisos de
// hoy sin mapa, que pueden subirlo.
function placeRainToday(p, data) {
  const r = placeRain(p, data);
  const unknown = rainTodayUnknown(data);
  if (!r) return { kind: unknown.length ? "unknown" : "none", level: 0, share: null };
  const t = r.today;
  if (t && t.level >= 2) return { kind: "level", level: t.level, share: t.share, more: unknown };
  if ((t && t.pending.length) || unknown.length || pointConflicts(p, t, data, unknown).length) return { kind: "unknown", level: 0, share: null };
  if (p.kind !== "distrito" && t && t.district && t.district.level >= 2) return { kind: "district", level: t.district.level, share: t.district.share };
  return { kind: "none", level: 0, share: null };
}

// La frase del aviso de lluvias para el veredicto (texto plano). sure, en minúscula para ir después de «Pero» o
// «Además,»: «rige un aviso de lluvias de nivel extremo hasta el 17 dic», «hoy rige…» si es solo hoy, o «SENAMHI tiene un
// aviso de lluvias de nivel fuerte del 16 dic al 17 dic» si empieza después; hasta el último día seguido con el mismo
// nivel; "" si ni hoy ni los días que vienen el aviso incluye el lugar. Si un día que viene tiene un nivel mayor, se
// agrega («hoy rige … de nivel moderado; el 17 dic, de nivel extremo»). doubt: una oración aparte si hoy no se sabe, o
// "". Hoy no se sabe con datos anteriores al cálculo por distrito, con el mapa de hoy pendiente, con un aviso que rige
// hoy sin mapa por distrito para hoy (rainTodayUnknown) o si la consulta por punto de SENAMHI da el aviso en el distrito
// y el mapa no (pointRainWarnings). Con un nivel hoy y otro aviso de hoy sin mapa, que el nivel puede ser mayor. En un
// centro poblado fuera del aviso, dice si el aviso cubre parte de su distrito.
function placeRainClause(p, data) {
  const r = placeRain(p, data);
  if (!r) return { sure: "", doubt: rainDoubt(p, data) };
  let sure = "";
  const i = r.days.findIndex((d) => d.level >= 2);
  if (i >= 0) {
    const first = r.days[i];
    let last = first;
    for (const d of r.days.slice(i + 1)) {
      if (d.level !== first.level || d.date !== nextDay(last.date)) break;
      last = d;
    }
    // D82: «de nivel 3 (fuerte)», como el resto del sitio (antes, «de nivel fuerte»).
    const what = `un aviso de lluvias de ${rainLevelText(first.level)}${rainShareText(first)}`;
    if (first.date === todayLima()) sure = last === first ? `hoy rige ${what}` : `rige ${what} hasta el ${dateLabel(last.date)}`;
    else sure = `SENAMHI tiene ${what} ${last === first ? `para el ${dateLabel(first.date)}` : `del ${dateLabel(first.date)} al ${dateLabel(last.date)}`}`;
    const higher = r.days.slice(r.days.indexOf(last) + 1).filter((d) => d.level > first.level);
    if (higher.length) {
      const top = higher.reduce((a, d) => (d.level > a.level ? d : a));
      sure += `; el ${dateLabel(top.date)}, de ${rainLevelText(top.level)}${rainShareText(top)}`;
    }
  }
  const t = r.today;
  let doubt = rainDoubt(p, data);
  if (!doubt && t && !(t.level >= 2) && t.district && t.district.level >= 2) doubt = `${capitalize(rainDayText(p, t))}.`;
  return { sure, doubt };
}

// Lo que no se sabe hoy del aviso de lluvias para el lugar, en una oración, o "" (placeRainClause y el mensaje, D79): sin
// el cálculo por distrito, con el mapa de hoy pendiente, con la consulta por punto que da un aviso que el mapa no marca,
// con un aviso de hoy sin mapa por distrito o, con un nivel hoy, si otro aviso de hoy sin mapa puede subirlo.
function rainDoubt(p, data) {
  const where = rainWhere(p);
  const r = placeRain(p, data);
  if (!r) return rainWarningsNow(data).length ? `Rige un aviso de lluvias de SENAMHI; estos datos todavía no dicen si incluye ${where}.` : "";
  const t = r.today;
  const unknown = rainTodayUnknown(data);
  if (t && t.level >= 2) return higherText(unknown);
  const points = pointConflicts(p, t, data, unknown);
  if (t && t.pending.length) return `Falta el mapa de hoy del aviso de lluvias ${warningNumbers(t.pending)}: todavía no se sabe si incluye ${where}.`;
  if (points.length) return `SENAMHI da el aviso de lluvias ${warningNumbers(points)} como vigente en ${p.district}, pero su mapa por distrito no marca ${where}: vea Avisos.`;
  if (unknown.length) return `El aviso de lluvias ${warningNumbers(unknown)} de SENAMHI rige hoy, pero no trae mapa por distrito para hoy: no se sabe si incluye ${where}.`;
  return "";
}

// «la mayor parte del distrito de Catacaos» o «el distrito de Catacaos», si lo cubre entero (D76, C5).
function districtPart(p, d) {
  return typeof d.share === "number" && d.share < 1 ? `${districtShareWords(d.share)} de ${p.district}` : `el distrito de ${p.district}`;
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

// Nivel de hoy de cada distrito (ubigeo → { level, share }), los avisos de hoy de los que no se sabe qué distritos
// incluyen (unknown, rainTodayUnknown), si hay un día de hoy calculado (computed) y la línea de la leyenda del mapa del
// tablero. Con unknown, un distrito sin color no es un distrito sin aviso: la línea y la ficha de cada distrito lo
// dicen (D61).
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
  const missing = areas.missing.filter((w) => warningPhase(w) !== "proximo" && !unknown.includes(w.number));
  if (missing.length) text += ` El aviso ${numbers(missing.map((w) => w.number))} no trae mapa por distrito.`;
  return { levels, unknown, computed: !!today, text };
}

// El aviso de lluvias de hoy en un distrito del mapa del tablero, con las reglas de placeRainToday para un distrito:
// { kind: "level" | "unknown" | "none", level, text }. text, para su ficha: el nivel (y si puede ser mayor) o por qué no
// se sabe; sin aviso solo si de hoy se sabe todo y la consulta por punto de SENAMHI no dice otra cosa.
function districtToday(data, dist, f) {
  const d = dist.levels[f.properties.ubigeo];
  if (d) return { kind: "level", level: d.level, text: `${capitalize(rainLevelText(d.level))}${rainShareText(d)}.${dist.unknown.length ? ` ${higherText(dist.unknown)}` : ""}` };
  if (dist.unknown.length) return { kind: "unknown", level: 0, text: `No se sabe si el aviso ${warningNumbers(dist.unknown)} lo incluye (falta su mapa por distrito).` };
  const points = data ? pointRainWarnings(data, f.properties.name).map((w) => w.number) : [];
  if (points.length) return { kind: "unknown", level: 0, text: `SENAMHI da el aviso ${warningNumbers(points)} como vigente en el distrito, pero su mapa por distrito no lo marca: no se sabe.` };
  return { kind: "none", level: 0, text: dist.computed ? "El aviso de lluvias de SENAMHI no lo incluye." : "Hoy no hay aviso de lluvias de SENAMHI con mapa para Piura." };
}

// ---------- Quebradas ----------

// Quebradas del distrito (D59), por distrito y provincia (hay dos Salitral y dos Bellavista): { st, zones, max, last }.
// Con el aviso vencido sin consulta posterior (D76), zones va vacío y last lleva las zonas que marcaba el vencido.
function placeRavines(p, data) {
  const st = ravineState(data);
  const mine = (rw) => (rw.zones || []).filter((z) => plain(z.district) === plain(p.district) && plain(z.province) === plain(p.province));
  const zones = st.kind === "zones" ? mine(st.rw) : [];
  return { st, zones, max: zones.length ? Math.max(...zones.map((z) => z.level)) : 0, last: st.kind === "lapsed" ? mine(st.rw) : [] };
}

// Las quebradas del lugar en una oración (texto plano). Sin zonas, «no marca zonas en …» y, en la ciudad y el Bajo
// Piura, la nota fija; nunca «ninguna» como tranquilidad. Con la consulta caída, lo dice. Con el aviso vencido y sin
// consulta posterior, que venció, qué marcaba en el distrito y que el siguiente no se consultó (D76).
function ravineText(p, data) {
  const { lead, why, held } = ravineParts(p, data);
  return [lead, why, held].filter(Boolean).join(" ");
}

// D96 (a pedido de Luis, 26-dic-2026): ravineText en dos partes, para la fila de quebradas de la ficha: lead, a la vista,
// why, la nota fija de la ciudad y el Bajo Piura (ravineFlatText), que va plegada en «Por qué el aviso casi nunca marca
// el Bajo Piura», y held, si la última consulta no se pudo leer (D89), a la vista; "" si no los lleva. Con la consulta
// caída, sin nota: lead es «No pudimos leer…».
function ravineParts(p, data) {
  const { st, zones, last } = placeRavines(p, data);
  if (st.kind === "failed") return { lead: `${ravineStateText(st)}.`, why: "", held: "" };
  if (st.kind === "lapsed") return { lead: ravineLapsedText(st, last, p.district), why: "", held: "" };
  const held = st.kind === "zones" && st.failed ? `${ravineHeldText(st)}: es el último que se tiene.` : "";
  // Revisión de D82: sin aviso vigente no se dice «el aviso no marca zonas», que da a entender que hay uno (la etiqueta
  // dice «SIN AVISO POR AHORA», como la portada).
  const why = p.rain_zone === "ciudad-bajo-piura" ? ravineFlatText(p) : "";
  if (st.kind === "none") return { lead: `No hay aviso de activación de quebradas vigente (consultado ${atTime(st.at)}).`, why, held: "" };
  if (!zones.length) return { lead: `El aviso de SENAMHI no marca zonas en ${p.district}.`, why, held };
  return { lead: `SENAMHI marca ${zonesText(zones.length)} en ${p.district} ${ravineWhen(st.rw)}.${placeRavineCcpp(p, data)}`, why: "", held };
}

// D75: « SENAMHI señala 14 centros poblados del distrito: …» (con espacio delante), si data/quebradas.json es del aviso
// vigente; si no, "".
function placeRavineCcpp(p, data) {
  const doc = ravinePlacesDoc(mz.ravines, data);
  return doc && p.ubigeo ? ` ${ravinePlacesText(ravinePlacesIn(doc, p.ubigeo))}` : "";
}

// ---------- Etiquetas de la lista y del semáforo ----------

function riverChip(p, data, by) {
  if (!p.river_station) return chip(NO_STATION);
  const ref = by[p.river_station];
  if (!ref) return chip(NO_DATA);
  const st = stateOf(ref, data);
  return chip(st, st.old ? " chip-old" : "");
}

function rainChip(today) {
  if (today.kind === "level" || today.kind === "district") return chip(ravineStatus(today.level));
  return chip(today.kind === "unknown" ? RAIN_UNKNOWN : RAIN_NONE);
}

function ravineChip(q) {
  if (q.st.kind === "failed") return chip(ravineFailedStatus(q.st));
  if (q.st.kind === "lapsed") return chip(RAVINE_LAPSED);
  // Revisión de D82: «FUERA DEL AVISO» solo si hay un aviso vigente que no marca el lugar; sin aviso, como la portada.
  if (q.st.kind === "none") return chip(RAIN_NONE);
  return chip(q.max ? ravineStatus(q.max) : RAVINE_NONE);
}

// ---------- Tablero ----------

// D96 (a pedido de Luis, 26-dic-2026): las ocho provincias de Piura (PROVINCES, comun.js), aunque alguna no tenga lugares
// todavía, y las de places.json que no estén ahí, en orden alfabético. Antes, solo las de los lugares (cinco).
const provinces = () => [...new Set([...PROVINCES, ...(MZ.places || []).map((p) => p.province)])].sort((a, b) => a.localeCompare(b, "es"));
// Si places.json ya tiene los 65 distritos de Piura (PIURA_DISTRICTS, comun.js): sin eso, la lista vacía dice adónde ir.
const allDistricts = () => (MZ.places || []).filter((p) => p.kind === "distrito").length >= PIURA_DISTRICTS;

// Si el lugar es del grupo y de la provincia elegidos (sin lo escrito).
const passes = (p, filter) => (!filter.group || inGroup(p, filter.group)) && (!filter.prov || p.province === filter.prov);

// Los lugares que pasan el filtro, primero los de aviso de lluvias más alto hoy («no se sabe» antes que «sin aviso»; a
// igual nivel, el lugar dentro del aviso antes que el centro poblado con parte de su distrito dentro), después los de
// peor estado del río y de quebradas, y por nombre.
function boardPlaces(data, filter = board) {
  const found = filter.text.trim() ? new Set(searchPlaces(MZ.places, filter.text, Infinity).map((x) => x.place.id)) : null;
  const by = byCode(data);
  const rank = (p) => {
    if (!data) return [0, 0, 0, 0];
    const t = placeRainToday(p, data);
    const ref = by[p.river_station];
    return [t.level || (t.kind === "unknown" ? 1 : 0), t.kind === "level" ? 1 : 0, ref ? LEVEL_RANK[toneOf(ref, data)] || 0 : 0, placeRavines(p, data).max];
  };
  return (MZ.places || []).filter((p) => passes(p, filter) && (!found || found.has(p.id)))
    .map((p) => ({ p, r: rank(p) }))
    .sort((a, b) => b.r[0] - a.r[0] || b.r[1] - a.r[1] || b.r[2] - a.r[2] || b.r[3] - a.r[3] || a.p.name.localeCompare(b.p.name, "es"))
    .map((x) => x.p);
}

// El lugar que abre Enter en el filtro: el más parecido a lo escrito (searchPlaces) en el grupo o la provincia elegidos, no el
// primero de la lista, que va ordenada por el aviso: «La Unión» abre La Unión y no Bellavista de la Unión. null si no
// hay ninguno.
function bestMatch(filter = board) {
  const best = searchPlaces((MZ.places || []).filter((p) => passes(p, filter)), filter.text, 1)[0];
  return best ? best.place : null;
}

// Una fila de la lista: el nombre, qué es y las tres etiquetas (sin datos, solo el nombre).
function boardRowHtml(p, data, by) {
  const cells = data ? `<span class="mz-cells"><span class="mz-cell"><small>Río</small>${riverChip(p, data, by)}</span>`
    + `<span class="mz-cell"><small>Lluvia hoy</small>${rainChip(placeRainToday(p, data))}</span>`
    + `<span class="mz-cell"><small>Quebradas</small>${ravineChip(placeRavines(p, data))}</span></span>` : "";
  return `<li><a class="mz-row" href="#lugar=${esc(p.id)}"><span class="mz-rname"><b>${esc(p.name)}</b><small>${esc(searchMeta(p))}</small></span>${cells}</a></li>`;
}

function drawBoard(data) {
  const places = boardPlaces(data);
  const total = (MZ.places || []).length;
  const by = byCode(data);
  const what = [board.group ? ` del ${MZ_GROUPS[board.group].name}` : "", board.prov ? ` de la provincia de ${board.prov}` : "",
    board.text.trim() ? ` con «${board.text.trim()}»` : ""].join("");
  const count = places.length
    ? `${places.length === total ? `Los ${total} lugares` : `${places.length} de ${total} lugares`}${what}. Primero, los de aviso de lluvias más alto hoy.`
    : `Ningún lugar${what}.${board.text.trim() ? " Pruebe con el nombre de su distrito." : ""}`
      + `${allDistricts() ? "" : ` Mi zona tiene ${coverageText()}; los demás distritos están en Lluvia y en Quebradas.`}`;
  const list = places.map((p) => boardRowHtml(p, data, by)).join("");
  // Se reescribe solo si cambió: el redibujo de cada 10 minutos no debe sacar el foco de una fila ni repetir el aviso
  // para lectores de pantalla.
  if (board.count !== count) $("mz-count").textContent = board.count = count;
  if (board.list !== list) $("mz-list").innerHTML = board.list = list;
  for (const b of document.querySelectorAll("[data-group]")) b.setAttribute("aria-pressed", String(b.dataset.group === board.group));
  for (const b of document.querySelectorAll("[data-prov]")) b.setAttribute("aria-pressed", String(!board.group && b.dataset.prov === board.prov));
  drawDistrictMap(data);
}

// Encuadre [x0, y0, x1, y1] de unos puntos del dibujo, con un margen de pad veces el lado mayor.
function frameOf(pts, pad) {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const m = pad * Math.max(x1 - x0, y1 - y0);
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}

// El mapa de los 65 distritos con el color del aviso de lluvias de hoy y un punto en cada lugar que pasa el filtro; con
// una provincia elegida, se acerca a ella; con un grupo (D94), a los distritos de sus lugares. Los distritos con vista llevan a ella (D96: los demás, a Lluvia). Es una ayuda visual: la lista dice lo
// mismo en texto, así que el dibujo no entra en el orden del teclado ni lo leen los lectores de pantalla.
function drawDistrictMap(data) {
  const fig = $("mz-dmap");
  const dist = districtLevels(data);
  const wait = mz.failed ? "No se pudieron cargar los datos de la última hora." : "Cargando el aviso de lluvias de hoy…";
  $("mz-dlegend").innerHTML = `<span><i class="mz-sw l2"></i>Nivel 2 · moderado</span><span><i class="mz-sw l3"></i>Nivel 3 · fuerte</span>`
    + `<span><i class="mz-sw l4"></i>Nivel 4 · extremo</span><span><i class="mz-sw unk"></i>No se sabe</span><span><i class="mz-sw"></i>Sin aviso por ahora</span>`
    + `<p>${esc(dist.text || wait)} Toque un distrito o un punto para ver su zona.</p>`;
  if (!mz.geo || !MZ.frame) {
    fig.innerHTML = `<p class="mz-map-msg">${mz.geoFailed ? "No se pudo cargar el mapa de distritos." : "Cargando el mapa de distritos…"}</p>`;
    return;
  }
  const feats = mz.geo.features || [];
  const groupUbigeos = board.group ? new Set((MZ.places || []).filter((p) => inGroup(p, board.group)).map((p) => p.ubigeo)) : null;
  const inProv = (f) => (!groupUbigeos || groupUbigeos.has(f.properties.ubigeo)) && (!board.prov || plain(f.properties.province) === plain(board.prov));
  const [x0, y0, x1, y1] = frameOf(feats.filter(inProv).flatMap((f) => mzPoints(f.geometry)), 0.04);
  const placeOf = Object.fromEntries((MZ.places || []).filter((p) => p.kind === "distrito").map((p) => [p.ubigeo, p]));
  const n = (v) => v.toFixed(1);
  const paths = feats.map((f) => {
    const p = placeOf[f.properties.ubigeo];
    const today = data ? districtToday(data, dist, f) : { kind: "none", text: "cargando el aviso." };
    const cls = `mz-dd${today.kind === "level" ? ` l${today.level}` : today.kind === "unknown" ? " unk" : ""}${inProv(f) ? "" : " dim"}`;
    const tip = `${f.properties.name}: ${today.text}${p ? "" : " Todavía no tiene vista en «Mi zona»: lleva a su distrito en Lluvia."}`;
    const shape = `<path class="${cls}" d="${mzPath(f.geometry)}"><title>${esc(tip.replace(/[\u00a0\u202f]/g, " "))}</title></path>`;
    // D96: todos los distritos se pueden elegir; uno que todavía no está en places.json lleva a su distrito en Lluvia
    // (lluvia.html#distrito={ubigeo}), que tiene los 65.
    return `<a href="${p ? `#lugar=${esc(p.id)}` : `lluvia.html#distrito=${esc(f.properties.ubigeo)}`}" tabindex="-1">${shape}</a>`;
  }).join("");
  // Cada punto lleva a su lugar (un centro poblado no tiene distrito propio en el mapa), con un área de toque mayor.
  const shown = new Set(boardPlaces(data).map((p) => p.id));
  const r = (x1 - x0) / 140;
  const dots = (MZ.places || []).filter((p) => shown.has(p.id)).map((p) => {
    const [x, y] = mzXY(p.lon, p.lat);
    return `<a href="#lugar=${esc(p.id)}" tabindex="-1"><title>${esc(p.name)}</title><circle class="mz-dhit" cx="${n(x)}" cy="${n(y)}" r="${n(r * 2.5)}"/>`
      + `<circle class="mz-ddot" cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/></a>`;
  }).join("");
  // Rayado de «no se sabe»: en unidades de la pantalla, del mismo ancho con cualquier encuadre.
  const hatch = `<defs><pattern id="mz-unk" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45) scale(${((x1 - x0) / 600).toFixed(3)})">`
    + `<rect width="6" height="6" class="mz-unk-bg"/><line x1="0" y1="0" x2="0" y2="6" class="mz-unk-line"/></pattern>`
    + `${level4Pattern("mz-h4", 7, Number(((x1 - x0) / 600).toFixed(3)))}</defs>`;
  fig.innerHTML = `<svg viewBox="${n(x0)} ${n(y0)} ${n(x1 - x0)} ${n(y1 - y0)}" aria-hidden="true" focusable="false">${hatch}`
    + `<rect class="mz-sea" x="${n(x0)}" y="${n(y0)}" width="${n(x1 - x0)}" height="${n(y1 - y0)}"/>${paths}${dots}</svg>`;
}

// ---------- Ficha: semáforo ----------

// D96 (a pedido de Luis, 26-dic-2026): la fila del río, un dato por línea con su etiqueta, como las notas de la portada
// (D88): «Ahora:» el dato de su estación de referencia (D84: si SENAMHI la retiró o hay dato del PECHP, offlineNote) y su
// aviso hidrológico de SENAMHI (warningNote); «Aguas arriba:» cada estación de aguas arriba (una retirada, con el motivo:
// antes iba aparte, en el recuadro de estaciones sin dato); «Llegada:» la ventana de llegada a la ciudad, solo con
// Puente Eguiguren de referencia, y «Estación:» qué es la estación para el lugar (placeRelation). Debajo, plegada, la base
// de la llegada (riverBasisHtml). Antes, todo en un párrafo, con la base en el veredicto. Sin estación de referencia o
// sin su dato, una oración. HTML.
// D97 (a pedido de Luis, 26-dic-2026): las otras estaciones de río del distrito que no están aguas arriba de la de
// referencia (also_in_district de places.json; Lancones: Alamor), con su río: «río Alamor: Alamor, normal, 12 m³/s,
// estable.». "" si no hay.
function alsoLine(p, data, by) {
  return (p.also_in_district || []).map((c) => by[c]).filter(Boolean).map((s) => {
    const what = isLive(s, data) ? `${stateWords(s, data)}, ${val(s.value, s.unit)}${s.trend && s.trend.label ? `, ${s.trend.label}` : ""}`
      : s.value === null || !s.time_local ? "sin dato en 72 horas" : `${stateWords(s, data)} (último dato, ${dayHour(s.time_local)}: ${val(s.value, s.unit)})`;
    return `río ${s.river}: ${s.name}, ${what}.`;
  }).join(" ");
}

function riverRowHtml(p, data, by) {
  if (!p.river_station) return `<p class="mz-stext">${esc(`El observatorio no tiene una estación de río de referencia para ${p.name}.`)}</p>`;
  const ref = by[p.river_station];
  if (!ref) return `<p class="mz-stext">${esc("Esta actualización no trae el dato de su estación de referencia.")}</p>`;
  const now = isLive(ref, data) ? `${val(ref.value, ref.unit)}${ref.trend && ref.trend.label ? `, ${ref.trend.label}` : ""}${nextThresholdNote(ref, data)}.` : `${oldShare(ref)}.`;
  const nowHtml = [esc(now), esc(offlineNote(ref, data)), warningNote(ref, data)].filter(Boolean).join(" ");
  const lines = [["Ahora:", nowHtml], ["Aguas arriba:", esc(upstreamLine(p, data, by))], ["Llegada:", esc(arrivalLine(p, data, by))],
    ["Estación:", esc(placeRelation(p, ref))], ["También en el distrito:", esc(alsoLine(p, data, by))]].filter(([, html]) => html);
  return `<ul class="mz-notes" role="list">${lines.map(([label, html]) => `<li><span class="mz-lab">${label}</span> ${html}</li>`).join("")}</ul>`
    + riverBasisHtml(p, data, by);
}

// Tras «Aguas arriba:», una oración por estación: «Puente Ñácara, amarillo, 742 m³/s, subiendo.»; sin dato al día, el
// último y su hora; retirada por SENAMHI (D84, D92), «Tambogrande, sin dato: SENAMHI la retiró de su monitoreo de caudal
// el 23 dic.» (offlineParts, con el dato del PECHP si lo hay). Primero las que tienen dato al día. "" sin estaciones de
// aguas arriba. Texto plano.
function upstreamLine(p, data, by) {
  const ups = (p.upstream || []).map((c) => by[c]).filter(Boolean);
  const live = (s) => isLive(s, data);
  return [...ups.filter(live), ...ups.filter((s) => !live(s))].map((s) => {
    if (live(s)) return `${s.name}, ${stateWords(s, data)}, ${val(s.value, s.unit)}${s.trend && s.trend.label ? `, ${s.trend.label}` : ""}.`;
    if (isGone(s, data)) return `${s.name}, sin dato: ${offlineParts(s, data)}.${pechpAlso(s, data) ? ` ${pechpAlso(s, data)}` : ""}`;
    if (s.value === null || !s.time_local) return `${s.name}, sin dato en 72 horas.`;
    return `${s.name}, ${stateWords(s, data)} (último dato, ${dayHour(s.time_local)}: ${val(s.value, s.unit)}).`;
  }).join(" ");
}

// Estaciones de aguas arriba de la ciudad con hora de llegada (arrival, comun.js), solo con Puente Eguiguren de referencia.
const movingUp = (p, data, by) => (p.river_station === CITY ? (p.upstream || []).map((c) => by[c]).filter((s) => s && arrival(s, data).moving) : []);

// Tras «Llegada:», con Puente Eguiguren de referencia: «a la ciudad, entre hoy a las 18:00 y mañana a las 20:00
// (estimación del observatorio)», con las ventanas de arrival (las mismas de bajoSummary); sin ventana, si en las
// últimas 36 horas pasó una crecida por una estación de aguas arriba (passedPeak), que esa agua puede estar en camino.
// "" en los demás casos. Texto plano.
function arrivalLine(p, data, by) {
  if (p.river_station !== CITY) return "";
  const moving = movingUp(p, data, by).map((s) => arrival(s, data));
  if (moving.length) {
    return `a la ciudad, ${windowWords(Math.min(...moving.map((a) => a.from)), Math.max(...moving.map((a) => a.to)))} `
      + `(estimación del observatorio${moving.some((a) => a.old) ? " con el último dato" : ""}).`;
  }
  const passed = (p.upstream || []).map((c) => by[c]).filter((s) => s && isLive(s, data) && passedPeak(s) !== null);
  if (!passed.length) return "";
  return `${passed.map((s) => `por ${s.name} pasó una crecida hace ${passedPeak(s)}${NBSP}h (máximo de ${val(s.peak_72h.value, s.unit)})`).join("; ")}: `
    + "esa agua puede estar en camino a la ciudad (estimación del observatorio).";
}

// D96: la base de la hora de llegada (basis en transit.yml), como en la portada (arrivalBasisHtml, principal.js, D88):
// plegada en «Cómo se estima la llegada», solo con ventana de llegada. Antes iba en el veredicto, entre paréntesis. HTML
// o "".
function riverBasisHtml(p, data, by) {
  const parts = movingUp(p, data, by).map((s) => [s.name, ((s.downstream || []).find((l) => isCity(l) && l.basis) || {}).basis]).filter(([, b]) => b);
  if (!parts.length) return "";
  return `<details class="fold mz-fold mz-basis"><summary><span>Cómo se estima la llegada</span></summary>`
    + parts.map(([name, b]) => `<p>Desde ${esc(name)}: ${esc(b)}.</p>`).join("") + `</details>`;
}

// La fila del aviso de lluvias: hoy y, si los hay, los días que vienen (placeRainClause), y los avisos de los días que
// vienen sin mapa por distrito (los de hoy ya van en la duda de placeRainClause). Texto plano.
function rainRowText(p, data) {
  const today = placeRainToday(p, data);
  const { sure, doubt } = placeRainClause(p, data);
  return [today.kind === "none" ? `Hoy no hay aviso de lluvias de SENAMHI para ${rainWhere(p)}.` : "", sure ? `${capitalize(sure)}.` : "", doubt, laterMissing(p, data)]
    .filter(Boolean).join(" ");
}

// «El aviso de lluvias N.° 490 no trae mapa por distrito: no se sabe si incluye Paita.», por los avisos sin mapa que no
// son de hoy (rainAreas().missing). "" si no hay.
function laterMissing(p, data) {
  const r = placeRain(p, data);
  const todays = rainTodayUnknown(data);
  const later = r ? r.missing.map((w) => w.number).filter((n) => !todays.includes(n)) : [];
  return later.length ? `El aviso de lluvias ${warningNumbers(later)} no trae mapa por distrito: no se sabe si incluye ${rainWhere(p)}.` : "";
}

function semaphoreHtml(p, data, by) {
  const ref = by[p.river_station];
  // D82: con el botón «i» del glosario (el caudal, el nivel de un aviso, la activación de quebradas), como en la portada. El
  // título va en un <div>: un <details> dentro de un <p> lo cierra y el botón caía en otra línea. D96: body es el HTML de
  // la fila, con su enlace (en la del río, la lista, la base plegada y el enlace debajo).
  const row = (title, chipHtml, body, gloss) => `<div class="mz-srow"><div>${chipHtml}</div><div><div class="mz-stitle">${title}${gloss ? info(gloss) : ""}</div>`
    + `${body}</div></div>`;
  const para = (text, link) => `<p class="mz-stext">${text}${link ? ` ${link}` : ""}</p>`;
  // D80: cada fila lleva a lo mismo en la página que lo detalla: la estación en Gráficos por río, el distrito en Lluvia y
  // en Quebradas. Antes, a las páginas generales (Avisos decía el nivel del país, no el del distrito).
  const district = p.ubigeo ? `#distrito=${esc(p.ubigeo)}` : "";
  const of = esc(p.district || p.name);
  const river = row(ref ? `El río ${esc(ref.river)} · ${esc(ref.name)}` : "El río", riverChip(p, data, by),
    riverRowHtml(p, data, by) + (ref ? `<p class="mz-stext mz-slink"><a href="rios.html?estacion=${esc(ref.code)}#e-${esc(ref.code)}">Ver la estación</a></p>` : ""),
    ref ? (ref.unit === "m" ? "m" : "m3/s") : "");
  // D96: la fila de quebradas, con la nota fija de la ciudad y el Bajo Piura plegada (ravineParts).
  const q = ravineParts(p, data);
  const why = q.why ? `<details class="fold mz-fold"><summary><span>Por qué el aviso casi nunca marca el Bajo Piura</span></summary><p>${esc(q.why)}</p></details>` : "";
  const rest = row("Aviso de lluvias", rainChip(placeRainToday(p, data)), para(esc(rainRowText(p, data)), `<a href="lluvia.html${district}">Ver ${of} en Lluvia</a>`), "aviso")
    + row("Quebradas", ravineChip(placeRavines(p, data)), para(esc([q.lead, q.held].filter(Boolean).join(" ")), `<a href="quebradas.html${district}">Ver ${of} en Quebradas</a>`) + why, "quebrada");
  // D96: sin estación de río de referencia, la fila del río va al final (el veredicto sale de la lluvia y las quebradas).
  return p.river_station ? river + rest : rest + river;
}

// D81: lo que recomiendan SENAMHI e INDECI para el lugar (actionsFor, comun.js): con su estación de río o una de aguas
// arriba al día en naranja o rojo, o con un aviso de lluvias de hoy de nivel 3 o 4 en el lugar o, en un centro poblado
// fuera del aviso, en su distrito.
function placeActions(p, data, by) {
  const t = placeRainToday(p, data);
  const where = t.kind === "level" ? `en ${rainWhere(p)}` : `en el distrito de ${p.district}`;
  const rain = t.kind === "level" || t.kind === "district" ? [t.level, where] : null;
  return actionsFor(data, [p.river_station, ...(p.upstream || [])].map((c) => by[c]).filter(Boolean), rain);
}

// ---------- Ficha: gráficos ----------

// «2026-12-16T14:00» (hora de Lima) en milisegundos, y al revés el día («2026-12-16») y la hora («14:00»).
const limaMs = (t) => Date.parse(`${t}-05:00`);
const limaDay = (ms) => new Date(ms - 5 * 3600e3).toISOString().slice(0, 10);
const limaHour = (ms) => new Date(ms - 5 * 3600e3).toISOString().slice(11, 16);

// Ancho aproximado de un rótulo del gráfico del río, en px: en la letra del sitio (Inter), cada carácter mide entre 0,47 y
// 0,55 veces el tamaño de la letra; se toma un poco más, para que los rótulos no se pisen. Es una cuenta, no una medida
// del navegador: da lo mismo en las pruebas.
const chartTextW = (text, size = 12) => text.length * size * 0.56;

// El río en las últimas 72 horas, en SVG del ancho del recuadro (width, en px: la letra queda en 12 px también en el
// celular), con los umbrales de SENAMHI que caben (siempre el amarillo, si la estación lo tiene). Sin dato reciente, la
// línea va en gris. D82 (punto 19 del diagnóstico de usabilidad): se lee como Gráficos por río (lineChart, en app.js).
// El eje termina en «ahora», no en el último dato: sin dato reciente, del último dato hasta ahora va la franja gris
// rayada «sin dato desde …» (antes, la línea llegaba al borde y el corte no se veía). Los umbrales se rotulan dentro, en
// el borde del gráfico, arriba o abajo de su línea («Amarillo · 900»; antes, en un margen a la derecha), y el último dato
// junto a su punto, cada uno donde no pisa otro rótulo, la curva ni una línea (antes iba sobre la curva). HTML.
function riverChartHtml(p, data, by, width) {
  const s = by[p.river_station];
  if (!s) return `<p class="muted">${p.river_station ? "Esta actualización no trae el dato de su estación." : "Este lugar no tiene una estación de río de referencia."}</p>`;
  const all = (s.series_72h || []).filter(([, v]) => typeof v === "number").map(([t, v]) => [limaMs(t), v]);
  // Las 72 horas hasta ahora, como window72 en Gráficos por río; con el reloj del teléfono atrasado respecto del dato,
  // hasta el último dato, para no dejarlo fuera.
  const tMax = Math.max(Date.now(), all.length ? all[all.length - 1][0] : 0), tMin = tMax - 72 * HOUR_MS;
  const pts = all.filter(([t]) => t >= tMin);
  if (pts.length < 2) return `<p class="muted">Sin datos de las últimas 72 horas en ${esc(s.name)}.</p>`;
  const th = s.thresholds || {};
  const dec = s.unit === "m" ? 2 : 0;
  // Arriba, lugar para «ahora»; a la derecha ya no hace falta el margen de los rótulos de los umbrales.
  const W = Math.round(Math.max(260, Math.min(760, width || 640))), H = W < 480 ? 200 : 240, L = 44, R = 14, T = 24, B = 28;
  const x1 = W - R, yBase = H - B;
  const t0 = pts[0][0];
  const top = Math.max(...pts.map(([, v]) => v), th.yellow || 0);
  const vmax = (top || 1) * 1.12;
  const x = (t) => L + (t - tMin) / (tMax - tMin) * (x1 - L);
  const y = (v) => T + (1 - v / vmax) * (yBase - T);
  const f = (v) => v.toFixed(1);
  const line = pts.map(([t, v], i) => `${i ? "L" : "M"}${f(x(t))} ${f(y(v))}`).join("");
  const [lt, lv] = pts[pts.length - 1];
  const area = `${line}L${f(x(lt))} ${f(y(0))}L${f(x(t0))} ${f(y(0))}Z`;
  const unit = UNIT[s.unit] || s.unit;
  const live = isLive(s, data);
  const lines = [["yellow", "th-y"], ["orange", "th-o"], ["red", "th-r"]].filter(([k]) => th[k] && th[k] <= vmax);
  const thY = lines.map(([k]) => y(th[k]));

  // Rótulos ya puestos (cajas [izquierda, arriba, derecha, abajo]), la curva y las líneas de los umbrales. Cada rótulo
  // prueba sus lugares en orden y se queda con el primero que cabe, no pisa otro rótulo y pasa a 4 px o más de la curva y
  // de las líneas (menos la de su umbral, own); si ninguno, con el libre más lejos de ellas (como lineChart, que mira solo
  // la curva: aquí el último dato quedaba sobre la línea del amarillo).
  const boxes = [];
  const curve = pts.map(([t, v]) => [x(t), y(v)]);
  const overlaps = (b) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const gapTo = (b, cy) => Math.max(0, b[1] - cy, cy - b[3]);
  const room = (b, own) => {
    const d = [...curve.filter(([cx]) => cx >= b[0] - 4 && cx <= b[2] + 4).map(([, cy]) => gapTo(b, cy)),
      ...thY.filter((ty) => ty !== own).map((ty) => gapTo(b, ty))];
    return d.length ? Math.min(...d) : 999;
  };
  const pick = (spots, yMin, own) => {
    const fit = spots.filter(({ b }) => b[0] >= 0 && b[2] <= W && b[1] >= yMin && b[3] <= yBase - 1);
    const free = fit.filter(({ b }) => !overlaps(b));
    const best = free.find(({ b }) => room(b, own) >= 4) || free.sort((a, c) => room(c.b, own) - room(a.b, own))[0] || fit[0] || spots[0];
    boxes.push(best.b);
    return best;
  };

  // «Ahora», arriba del gráfico, en su borde derecho.
  const nowX = x(tMax);
  const nowW = chartTextW("ahora");
  boxes.push([nowX - 4 - nowW, 0, nowX, 18]);
  const now = `<g class="now"><line x1="${f(nowX)}" x2="${f(nowX)}" y1="${T - 6}" y2="${yBase}"/><text x="${f(nowX - 4)}" y="${T - 9}" text-anchor="end">ahora</text></g>`;

  // Sin dato reciente: del último dato hasta ahora, la franja rayada de Gráficos por río. Su rótulo, «sin dato desde …»,
  // va arriba, en la línea de «ahora» y a su izquierda: en Gráficos por río va dentro de la franja, pero en el celular
  // la franja de unas horas mide pocos px y el rótulo, en dos líneas, se montaba sobre los de los umbrales.
  let noData = "", noDataText = "";
  const gap = !live && nowX - x(lt) > 2;
  if (gap) {
    const xa = x(lt), w = nowX - xa, tx = nowX - 4 - nowW - 12;
    const text = `sin dato desde ${dayHour(lt)}`;
    boxes.push([tx - chartTextW(text), 0, tx, 18]);
    noData = `<defs><pattern id="mz-nodata" class="nodata-hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6"/></pattern></defs>`
      + `<rect class="nodata" x="${f(xa)}" y="${T}" width="${f(w)}" height="${f(yBase - T)}"/>`
      + `<rect x="${f(xa)}" y="${T}" width="${f(w)}" height="${f(yBase - T)}" fill="url(#mz-nodata)"/>`;
    noDataText = `<text class="nodata-label" x="${f(tx)}" y="${T - 9}" text-anchor="end">${esc(text)}</text>`;
  }

  // El último dato, junto a su punto: a la izquierda (arriba o abajo) o, si no cabe o pisa la curva o una línea, a la
  // derecha. Con la franja, sin la hora: ya la dice «sin dato desde …».
  const label = `${num(lv, dec)} ${unit} · ${limaDay(lt) === todayLima() ? limaHour(lt) : `${dateLabel(limaDay(lt))} ${limaHour(lt)}`}`;
  const shown = gap ? `${num(lv, dec)} ${unit}` : label;
  const lw = chartTextW(shown, 13), lx = x(lt), ly = y(lv);
  const last = pick([[-1, -10], [-1, 21], [1, -10], [1, 21]].map(([side, dy]) => {
    const xa = side < 0 ? lx - 6 - lw : lx + 6;
    return { side, dy, b: [xa, ly + dy - 12, xa + lw, ly + dy + 3] };
  }), 0);
  const lastText = `<text class="mz-lastl" x="${f(last.side < 0 ? lx - 6 : lx + 6)}" y="${f(ly + last.dy)}"${last.side < 0 ? ' text-anchor="end"' : ""}>${esc(shown)}</text>`;

  // Umbrales: la línea de borde a borde y el rótulo como en Gráficos por río, a la izquierda, a la derecha o al centro,
  // arriba o abajo de la línea. El más alto elige primero. Si la curva pasa igual por el rótulo, lleva fondo.
  const thLines = lines.map(([, cls], i) => `<line class="mz-th ${cls}" x1="${L}" x2="${x1}" y1="${f(thY[i])}" y2="${f(thY[i])}"/>`).join("");
  const thLabels = lines.map(([k, cls], i) => [k, cls, thY[i]]).reverse().map(([k, cls, ty]) => {
    const text = `${capitalize(TH_NAME[k])} · ${num(th[k], dec)}`;
    const tw = chartTextW(text);
    const xs = { left: L + 5, right: x1 - 5 - tw, center: (L + x1 - tw) / 2 };
    const best = pick([["left", -5], ["right", -5], ["left", 14], ["right", 14], ["center", -5], ["center", 14]]
      .map(([at, dy]) => ({ at, dy, b: [xs[at] - 2, ty + dy - 11, xs[at] + tw + 2, ty + dy + 3] })), T - 2, ty);
    const bg = room(best.b, ty) < 4 ? `<rect class="th-bg" x="${f(best.b[0])}" y="${f(best.b[1])}" width="${f(best.b[2] - best.b[0])}" height="15"/>` : "";
    // Anclado por el lado que da al borde (o al centro): si la letra real mide algo distinto, no se sale.
    const [ax, anchor] = { left: [L + 5, ""], right: [x1 - 5, ' text-anchor="end"'], center: [(L + x1) / 2, ' text-anchor="middle"'] }[best.at];
    return `${bg}<text class="mz-thl ${cls}" x="${f(ax)}" y="${f(ty + best.dy)}"${anchor}>${text}</text>`;
  }).join("");

  const ticks = [0, top / 2, top].map((v) => `<text class="mz-ax" x="${L - 6}" y="${f(y(v) + 4)}" text-anchor="end">${num(v, dec)}</text>`).join("");
  // Medianoche de cada día del eje; el nombre del día, solo si cabe antes del borde.
  const days = [];
  for (let d = limaMs(`${limaDay(tMin)}T00:00`) + DAY_MS; d <= tMax; d += DAY_MS) days.push(d);
  const grid = days.map((d) => `<line class="mz-gl" x1="${f(x(d))}" x2="${f(x(d))}" y1="${T}" y2="${yBase}"/>`
    + (x1 - x(d) >= chartTextW(dateLabel(limaDay(d))) + 6 ? `<text class="mz-ax" x="${f(x(d) + 4)}" y="${H - 8}">${dateLabel(limaDay(d))}</text>` : "")).join("");
  return `<svg class="mz-chart${live ? "" : " old"}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${s.name}: ${s.variable === "level" ? "altura del agua" : "caudal"} de las últimas 72 horas; el último dato, ${label}`)}">`
    + `${noData}${grid}${ticks}<path class="mz-area" d="${area}"/>${thLines}<path class="mz-line" d="${line}"/>${now}`
    + `<circle class="mz-last" cx="${f(lx)}" cy="${f(ly)}" r="4"/>${noDataText}${thLabels}${lastText}</svg>`
    + `<p class="bp-small">${esc(s.name)}, en ${unit}, hora de Perú.${lines.length ? " Líneas: umbrales de SENAMHI." : " La estación no tiene umbrales de SENAMHI."}`
    + `${live ? "" : " Sin dato reciente: la línea va en gris."} ${esc(placeRelation(p, s))}</p>`
    // D105: en la ciudad, la fuente y la otra medición oficial, visible sin desplegar.
    + (s.code === CITY ? `<p class="bp-small mz-src">${citySourceHtml(safeUrl(s.source_url || (data.project || {}).senamhi_url || SENAMHI_URL))}</p>` : "");
}

// El aviso de lluvias en su distrito (o en el punto de un centro poblado) hoy, mañana y pasado, con el nivel escrito.
// Hoy, lo mismo que la etiqueta del semáforo. Un día con un aviso que lo cubre sin mapa por distrito (rainDayUnknown):
// «no se sabe» o, si otro aviso ya da un nivel, que puede ser mayor. HTML.
function warningStripHtml(p, data) {
  const r = placeRain(p, data);
  const today = placeRainToday(p, data);
  const more = (unknown) => (unknown.length ? `; falta el mapa del aviso ${warningNumbers(unknown)}: puede ser mayor` : "");
  const cells = [0, 1, 2].map((k) => {
    const iso = nextDay(todayLima(), k);
    const d = r ? r.days.find((x) => x.date === iso) : null;
    const unknown = rainDayUnknown(data, iso);
    let lv = 0, what;
    if (k === 0 && today.kind !== "none") {
      lv = today.level;
      what = today.kind === "level" ? `${rainLevelText(lv)}${p.kind === "distrito" ? rainShareText(today) : ""}${more(today.more)}`
        : today.kind === "district" ? `${rainLevelText(lv)} en parte de su distrito, no en su punto${more(unknown)}` : "no se sabe: vea el resumen de arriba";
    } else if (d && d.level >= 2) {
      lv = d.level;
      what = `${rainLevelText(lv)}${p.kind === "distrito" ? rainShareText(d) : ""}${more(unknown)}`;
    } else if (unknown.length) {
      what = `no se sabe: falta el mapa del aviso ${warningNumbers(unknown)}`;
    } else if (d && p.kind !== "distrito" && d.district && d.district.level >= 2) {
      lv = d.district.level;
      what = `${rainLevelText(lv)} en parte de su distrito, no en su punto`;
    } else {
      what = "sin aviso por ahora";
    }
    const name = k === 0 ? "Hoy" : k === 1 ? "Mañana" : capitalize(WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]);
    return `<li class="mz-day${lv ? ` l${lv}` : ""}"><span class="mz-dname">${name}<small>${dateLabel(iso)}</small></span>`
      + `<span class="mz-dlvl">${esc(capitalize(what))}</span></li>`;
  }).join("");
  const how = !r ? "Estos datos todavía no traen el aviso de lluvias por distrito."
    : `${p.kind === "distrito" ? "El del distrito es el más alto que cubre al menos el 1 % de su área" : `El de ${esc(p.name)} es el de su punto`}`
      + ` (cálculo del observatorio con el mapa de SENAMHI${r.numbers.length ? `, aviso ${warningNumbers(r.numbers)}` : ""}).`
      + `${p.kind === "distrito" ? ` ${RAIN_SHARE_NOTE}` : ""}`;
  return `<ol class="mz-strip">${cells}</ol><p class="bp-small">Nivel del aviso de lluvias de SENAMHI en ${esc(rainWhere(p))}, cada día de 00:00 a 23:59. `
    + `${how} <a href="avisos.html">Ver avisos</a></p>`;
}

// Estaciones de lluvia diaria del lugar (places.json, de la más cercana a la más lejana), sin repetir: una estación con
// same_as cuenta como la otra. keys: los códigos con que puede venir su dato (rainKey), el suyo y los de las que la
// repiten: SENAMHI publica a veces el de una y a veces el de otra.
// D98 (a pedido de Luis, 26-dic-2026): sin estación diaria propia, las de la zona («zona» en places.json) van hasta
// MZ_ZONE_DAILY: Canchaque llevaba 16 de piura-alto, hasta a 95 km. Primero las que tienen algún dato en los días de
// data/rain_days.json (archive; revisión de D98: dos de las tres más cercanas a Canchaque casi nunca publican), cada grupo
// de la más cercana a la más lejana; sin el archivo, solo por distancia.
const MZ_ZONE_DAILY = 3;
function dailyStations(p, archive = mz.days) {
  const out = [];
  for (const s of (p.rain_stations || []).filter((x) => x.network === "diaria")) {
    const key = rainKey(s.same_as || s.code);
    const seen = out.find((x) => x.key === key);
    if (seen) seen.keys = [...new Set([...seen.keys, rainKey(s.code)])];
    else out.push({ ...s, key, keys: [...new Set([key, rainKey(s.code)])] });
  }
  const own = out.filter((s) => s.scope !== "zona");
  const days = archive && Array.isArray(archive.days) ? archive.days : [];
  const seen = (s) => days.some((d) => s.keys.some((k) => typeof (d.stations || {})[k] === "number"));
  const zone = out.filter((s) => s.scope === "zona")
    .sort((a, b) => (days.length ? seen(b) - seen(a) : 0) || (a.km ?? 0) - (b.km ?? 0)).slice(0, MZ_ZONE_DAILY);
  return [...own, ...zone];
}

// La lluvia de la última hora, si el lugar tiene una estación que la mida; si no, "". Texto plano.
// D98 (a pedido de Luis, 26-dic-2026): la lluvia de cada hora del lugar sale de rain_hourly_districts, la misma fuente que
// Lluvia (D86; antes, las 11 estaciones horarias de places.json, y las dos páginas podían decir cosas distintas del mismo
// distrito): las estaciones del distrito o, sin ninguna, hasta MZ_HOURLY_NEAR de las más cercanas con dato reciente, con
// los km desde la capital del distrito (la primera es la que nombra Lluvia). null si latest.json no trae
// rain_hourly_districts (anterior a D86): entonces, la lista de places.json, como antes.
// Con estaciones propias, todas sin dato reciente: la más cercana con dato, como Lluvia (revisión de D98).
const MZ_HOURLY_NEAR = 3;
function placeHourly(p, data) {
  const map = p.ubigeo ? (data.rain_hourly_districts || {})[p.ubigeo] : null;
  if (!map) return null;
  const by = Object.fromEntries((Array.isArray(data.rain_now) ? data.rain_now : []).map((r) => [r.code, r]));
  const live = (r) => typeof r.last_hour_mm === "number" && !!r.time_local && !isStale(r.time_local, data);
  const own = (map.own || []).map((c) => by[c]).filter(Boolean);
  const max = !own.length ? MZ_HOURLY_NEAR : own.some(live) ? 0 : 1;
  const near = (map.near || []).map(([c, km]) => ({ station: by[c], km })).filter((x) => x.station && live(x.station)).slice(0, max);
  return { own, near };
}

// Una estación de cada hora con su lugar si no se llama como él: «Piura (Castilla)», «Canchaque (San Miguel de El
// Faique)» (rain_now trae place en las de la ciudad y district en todas; revisión de D98, como stationWhere de Lluvia).
function hourName(r) {
  const where = r.place || r.district;
  return where && plain(where) !== plain(r.name) ? `${r.name} (${titleCase(where)})` : r.name;
}

// La lluvia de la última hora en una estación de rain_now: «Última hora: 0,0 mm en Piura (Castilla), dato de las 10:00. En
// 24 horas, 54,1 mm.», o que no tiene dato (reciente). name: cómo se la nombra si rain_now no trae su lugar.
function hourStationText(r, data, name = r.name) {
  if (!r || r.last_hour_mm === null || r.last_hour_mm === undefined || !r.time_local) return `Sin dato de la última hora en ${name}.`;
  if (isStale(r.time_local, data)) return `Sin dato reciente de la lluvia de cada hora en ${name}: el último es del ${dayHour(r.time_local)}.`;
  // D82: solo los mm, sin «fuerte» o «moderada», que chocaban con los niveles de los avisos. D83: una estación de la
  // ciudad lleva su distrito («Piura (Castilla)»), y con 1 mm o más en 24 horas, también lo acumulado.
  const where = r.place && r.place !== r.name ? `${r.name} (${r.place}), dato ${ofTime(r.time_local)}` : `${name} (dato ${ofTime(r.time_local)})`;
  const missing = r.hours_24h < 24 ? ` (faltan ${24 - r.hours_24h} ${24 - r.hours_24h === 1 ? "hora" : "horas"})` : "";
  const day = typeof r.sum_24h_mm === "number" && r.sum_24h_mm >= 1 ? ` En 24 horas, ${num(r.sum_24h_mm, 1)}${NBSP}mm${missing}.` : "";
  return `Última hora: ${num(r.last_hour_mm, 1)}${NBSP}mm en ${where}.${day}`;
}

function lastHourText(p, data) {
  const h = placeHourly(p, data);
  if (h) {
    const where = p.kind === "distrito" ? p.name : p.district;
    const from = p.kind === "distrito" ? "de la capital" : "de la capital del distrito";
    const items = h.near.map(({ station: r, km }) => `${hourName(r)}, a ${num(km, 1)}${NBSP}km ${from}: ${num(r.last_hour_mm, 1)}${NBSP}mm (dato ${ofTime(r.time_local)})`);
    if (h.own.length) {
      const own = h.own.map((r) => hourStationText(r, data)).join(" ");
      return items.length ? `${own} La más cercana con dato reciente, en la última hora: ${items[0]}.` : own;
    }
    if (!h.near.length) return `${where} no tiene estación que mida la lluvia cada hora, y las más cercanas no tienen dato reciente.`;
    return `${where} no tiene estación que mida la lluvia cada hora. ${h.near.length === 1 ? "La más cercana con dato reciente" : "Las más cercanas con dato reciente"}, en la última hora: ${items.join("; ")}.`;
  }
  // Sin rain_hourly_districts (latest.json anterior a D86): las estaciones horarias de places.json.
  return (p.rain_stations || []).filter((s) => s.network === "horaria")
    .map((s) => hourStationText((data.rain_now || []).find((x) => x.code === s.code), data, s.name)).join(" ");
}

// La lluvia del último día publicado en las estaciones de su zona: una barra por estación, con la calificación de
// SENAMHI; antes, la de la última hora si la hay. { title, html }.
function yesterdayHtml(p, data) {
  const rd = data.rain_day;
  const sts = dailyStations(p);
  const hour = lastHourText(p, data);
  const head = hour ? `<p class="mz-hour">${esc(hour)}</p>` : "";
  if (!rd || !Array.isArray(rd.stations) || !sts.length) {
    return { title: "Lluvia en su zona", html: `${head}<p class="muted">${sts.length ? "Estos datos no traen la lluvia diaria de SENAMHI." : `El observatorio no tiene estaciones de lluvia diaria para ${esc(p.name)}.`}</p>` };
  }
  const rows = sts.map((s) => {
    const ms = rd.stations.filter((x) => s.keys.includes(rainKey(x.code)) && typeof x.value_mm === "number");
    return { s, row: ms.length ? ms.reduce((a, x) => (x.value_mm > a.value_mm ? x : a)) : null };
  });
  const max = Math.max(10, ...rows.map((x) => (x.row ? x.row.value_mm : 0)));
  const bars = rows.map(({ s, row }) => {
    const c = row ? rainClass(row) : null;
    const where = s.scope === "zona" ? `a ${num(s.km, 1)}${NBSP}km` : "en el distrito";
    const width = row ? Math.max(row.value_mm > 0 ? 1 : 0, row.value_mm / max * 100).toFixed(1) : 0;
    return `<li><span class="mz-bname">${esc(s.name)}<small>${where}</small></span><span class="mz-btrack"><span class="mz-bfill ${c ? c.cls : "rc0"}" style="width: ${width}%"></span></span>`
      + `<span class="mz-bval">${row ? `${num(row.value_mm, 1)}${NBSP}mm` : "sin dato"}${c && c.level ? `<small>${esc(c.label)}</small>` : ""}</span></li>`;
  }).join("");
  // El título dice el día del dato: si SENAMHI no publicó el de ayer, no es «ayer».
  return {
    title: `Lluvia en su zona · ${relDay(rd.date)}`,
    html: `${head}<ul class="mz-bars">${bars}</ul><p class="bp-small">De 07:00 a 07:00, según la lluvia diaria de SENAMHI, con su calificación para cada estación. `
      + `<a href="lluvia.html${p.ubigeo ? `#distrito=${esc(p.ubigeo)}` : ""}">Lluvia en el distrito de ${esc(p.district || p.name)}</a></p>`,
  };
}

// La lluvia de cada uno de los últimos 7 días en la primera estación diaria del lugar con dato en al menos 4 de ellos
// (data/rain_days.json: el pipeline guarda la lluvia diaria de cada día; y la de rain_day de latest.json). Días
// seguidos hasta el último; un día sin dato va con «–». HTML. D96: sin estaciones de lluvia diaria (Pariñas), lo dice,
// como «Lluvia en su zona» (antes, «no tienen datos de suficientes días»).
function weekHtml(p, archive, data) {
  if (!dailyStations(p).length) return `<p class="muted">El observatorio no tiene estaciones de lluvia diaria para ${esc(p.name)}.</p>`;
  if (archive === null) return `<p class="muted">Cargando…</p>`;
  const days = archive && Array.isArray(archive.days) ? archive.days : [];
  if (!days.length) return `<p class="muted">No se pudo cargar la lluvia de los últimos días.</p>`;
  const byDate = Object.fromEntries(days.map((d) => [d.date, { ...(d.stations || {}) }]));
  // El último día es el de latest.json si el archivo quedó atrás (se bajó antes o no se actualizó): así termina el mismo
  // día que «Lluvia en su zona».
  const rd = data && data.rain_day;
  if (rd && rd.date && Array.isArray(rd.stations)) {
    const day = byDate[rd.date] || (byDate[rd.date] = {});
    for (const x of rd.stations) {
      const k = rainKey(x.code);
      if (typeof x.value_mm === "number") day[k] = Math.max(x.value_mm, typeof day[k] === "number" ? day[k] : x.value_mm);
    }
  }
  const last = Object.keys(byDate).sort().pop();
  const dates = [6, 5, 4, 3, 2, 1, 0].map((k) => nextDay(last, -k));
  const valueOf = (s, d) => {
    const vs = s.keys.map((k) => (byDate[d] || {})[k]).filter((v) => typeof v === "number");
    return vs.length ? Math.max(...vs) : null;
  };
  const st = dailyStations(p).find((s) => dates.filter((d) => valueOf(s, d) !== null).length >= 4);
  if (!st) return `<p class="muted">Sus estaciones de lluvia diaria no tienen datos de suficientes días.</p>`;
  const vals = dates.map((d) => valueOf(st, d));
  const max = Math.max(10, ...vals.filter((v) => v !== null));
  const cols = dates.map((d, i) => {
    const v = vals[i];
    const h = v === null ? 0 : Math.max(v > 0 ? 3 : 0, v / max * 100);
    const dt = new Date(`${d}T12:00:00Z`);
    return `<li class="mz-wcol"><span class="mz-wv">${v === null ? "–" : num(v, 1)}</span><span class="mz-wbar"><span style="height: ${h.toFixed(1)}%"></span></span>`
      + `<span class="mz-wd">${WEEKDAY[dt.getUTCDay()]}<small>${dt.getUTCDate()}</small></span></li>`;
  }).join("");
  const label = `Lluvia diaria en ${st.name}: ${dates.map((d, i) => `${dateLabel(d)}, ${vals[i] === null ? "sin dato" : `${num(vals[i], 1)} mm`}`).join("; ")}`;
  return `<ol class="mz-week" aria-label="${esc(label.replace(/[\u00a0\u202f]/g, " "))}">${cols}</ol>`
    + `<p class="bp-small">Milímetros de cada día, de 07:00 a 07:00, en ${esc(st.name)}${st.scope === "zona" ? ` (a ${num(st.km, 1)}${NBSP}km)` : ""}. «–»: sin dato. Lluvia diaria de SENAMHI.</p>`;
}

// ---------- Tarjetas ----------

// Código de una estación de lluvia sin el nombre que SENAMHI agrega a las convencionales: en rain_day vienen como
// «P-5.1947_-79.9711_MORROPON» (y a veces repetidas, «…_MORROPON-2»); en places.json, como «P-5.1947_-79.9711». Es la
// misma clave que usan rainDayList (lluvia.js), site_key (temporada_lluvia.py) y data/rain_days.json.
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

// D96 (a pedido de Luis, 26-dic-2026): el veredicto, en tres oraciones cortas como máximo y sin las cifras que ya están en
// las filas (caudal, porcentaje, umbral): el estado del río en su estación de referencia (riverVerdict); lo que viene de
// aguas arriba, con la ventana de llegada a la ciudad si la hay (upstreamVerdict), y el aviso de lluvias del lugar
// (rainVerdict). Sin estación de referencia (Paita), sale de la lluvia y las quebradas (ravineVerdict). Si la estación
// no vino en los datos, lo dice. Antes: el caudal, el porcentaje del umbral, el veredicto del Bajo Piura (bajoVerdict, borrado
// de comun.js en D98) con la base de la llegada entre paréntesis y el aviso con su fracción del distrito. HTML.
function placeVerdict(p, data) {
  const by = byCode(data);
  const ref = by[p.river_station];
  const rain = rainVerdict(p, data);
  if (!p.river_station) return [rain || esc(`Hoy no hay aviso de lluvias de SENAMHI para ${rainWhere(p)}.`), esc(ravineVerdict(p, data))].filter(Boolean).join(" ");
  if (!ref) return [esc(`Esta actualización no trae el dato de la estación de río de referencia de ${p.name}.`), rain].filter(Boolean).join(" ");
  // D97 (a pedido de Luis, 26-dic-2026): con zonas de quebradas en el distrito, la última oración junta los dos avisos
  // («Rigen avisos de lluvias de nivel 4 y de quebradas de nivel 4»); siguen siendo tres oraciones como máximo.
  const parts = [riverVerdict(ref, data), esc(upstreamVerdict(p, data, by))].filter(Boolean);
  const q = placeRavines(p, data);
  const qmax = q.st.kind === "zones" && q.zones.length ? Math.max(...q.zones.map((z) => z.level)) : 0;
  return [...parts, qmax ? rainRavineVerdict(p, data, qmax, rain, parts.length) : rain].filter(Boolean).join(" ");
}

// La última oración del veredicto con zonas de quebradas en el distrito: con un aviso de lluvias de nivel conocido hoy,
// «Rigen avisos de lluvias de nivel 4 y de quebradas de nivel 4; el de lluvias, mañana baja a nivel 3.»; sin aviso de
// lluvias, «Rige un aviso de quebradas de nivel 4.». Si lo de las lluvias es otra cosa (no se sabe el nivel, o el aviso
// no marca el punto), esa oración y, si cabe en las tres, la de quebradas. HTML.
function rainRavineVerdict(p, data, qmax, rain, before) {
  const r = placeRain(p, data);
  const t = placeRainToday(p, data);
  const ravine = `<strong>${esc(`Rige un aviso de quebradas de nivel ${qmax}.`)}</strong>`;
  if (r && t.kind === "level") {
    const more = t.more && t.more.length ? " (puede ser mayor: falta un mapa por distrito)" : "";
    const run = levelRun(r.today, r.days.filter((d) => d.date > todayLima()), t.level, more);
    const rest = run.replace(/^(?:Hoy rige|Rige) un aviso de lluvias de nivel \d+(?: \(puede ser mayor[^)]*\))?/, "");
    const tail = !rest ? "" : rest.startsWith(" hasta ") ? `; el de lluvias,${rest}` : `; el de lluvias${rest.replace(/^;/, ",")}`;
    return `<strong>${esc(`Rigen avisos de lluvias de nivel ${t.level}${more} y de quebradas de nivel ${qmax}${tail}.`)}</strong>`;
  }
  if (!rain) return ravine;
  return before < 2 ? `${rain} ${ravine}` : rain;
}

// Días en palabras para el veredicto: «hoy», «mañana» o, con week, el día de la semana si cae en los próximos seis días
// («el lunes»); si no, la fecha («el 3 ene»). iso: «2026-12-28».
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
function dayWord(iso, week = false) {
  const diff = Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${todayLima()}T12:00:00Z`)) / DAY_MS);
  if (diff === 0) return "hoy";
  if (diff === 1) return "mañana";
  if (week && diff > 1 && diff < 7) return `el ${WEEKDAY_LONG[new Date(`${iso}T12:00:00Z`).getUTCDay()]}`;
  return `el ${dateLabel(iso)}`;
}

// La ventana de llegada con «hoy» y «mañana»: «entre hoy a las 18:00 y mañana a las 20:00», «hoy entre las 18:00 y las
// 23:00» o «entre el 28 dic a las 02:00 y el 29 dic a las 10:00» (windowText, comun.js, dice siempre la fecha). from y
// to, en milisegundos.
function windowWords(from, to) {
  const [a, b] = [limaDay(from), limaDay(to)];
  if (a === b) return `${dayWord(a)} entre las ${hour(from)} y las ${hour(to)}`;
  return `entre ${dayWord(a)} a las ${hour(from)} y ${dayWord(b)} a las ${hour(to)}`;
}

// La tendencia en el veredicto, tras el estado: «sube», «baja»; «estable», nada.
const TREND_VERDICT = { subiendo: "sube", bajando: "baja", "subió y ahora baja": "subió y ahora baja", "bajó y ahora sube": "bajó y ahora sube" };

// Primera oración: el río en la estación de referencia, sin el caudal ni el umbral: «El río Piura está normal en la
// ciudad, pero sube.», «El río Chira está en rojo en Puente Simón Rodríguez y sube.». Sin dato al día, el estado de su
// último dato y su hora; si SENAMHI retiró la estación (D84, D92), con el motivo (goneText): «La estación Tambogrande no
// tiene dato en 72 horas: SENAMHI la retiró de su monitoreo de caudal el 23 dic.». HTML.
function riverVerdict(s, data) {
  const where = s.code === CITY ? "en la ciudad" : `en ${s.name}`;
  const color = (st) => (st === "normal" ? "normal" : `en ${st}`);
  if (isLive(s, data)) {
    const label = (s.trend || {}).label;
    const verb = TREND_VERDICT[label] || "";
    if (!hasThresholds(s) || !STATUS[s.status]) return esc(`El río ${s.river} ${where} no tiene umbrales de SENAMHI${verb ? `; ${verb}` : ""}.`);
    const join = !verb ? "" : s.status === "normal" && TREND_UP_NOW.includes(label) ? `, pero ${verb}` : / ahora /.test(verb) ? `; ${verb}` : ` y ${verb}`;
    return `El río ${esc(s.river)} está <strong>${color(s.status)}</strong> ${esc(where)}${esc(join)}.`;
  }
  const gone = goneText(s, data);
  const who = gone ? `La estación ${s.name}` : `El río ${s.river} ${where}`;
  if (s.value === null || !s.time_local) return esc(gone ? `${who} no tiene dato en 72 horas: ${gone}.` : `No hay dato del río ${s.river} ${where} en 72 horas.`);
  if (isOldAlert(s, data) || wasNormal(s)) {
    return `${esc(who)} estaba <strong>${color(s.status)}</strong> en su último dato, ${esc(atTime(s.time_local))}${gone ? esc(`: ${gone}`) : ""}.`;
  }
  return esc(`${who} no tiene dato reciente: el último es ${atTime(s.time_local).replace(/^a las/, "de las").replace(/^el /, "del ")}${gone ? `; ${gone}` : ""}.`);
}

// Segunda oración: lo que viene de aguas arriba, sin cifras de caudal. Con Puente Eguiguren de referencia y una ventana de
// llegada (arrival, comun.js): «Aguas arriba, Puente Ñácara está en amarillo: esa agua llegaría a la ciudad entre hoy a
// las 18:00 y mañana a las 20:00.» (la base de la estimación, plegada en la fila del río). Sin ventana: las estaciones en
// color o que suben (con Eguiguren, la subida chica que no da hora de llegada, «lejos del amarillo», y la crecida que
// pasó, passedPeak) o, si ninguna, cuáles no suben y de cuáles no hay dato. "" sin estaciones de aguas arriba (Morropón,
// Las Lomas). Texto plano.
function upstreamVerdict(p, data, by) {
  const ups = (p.upstream || []).map((c) => by[c]).filter(Boolean);
  if (!ups.length) return "";
  const city = p.river_station === CITY;
  const live = (s) => isLive(s, data);
  const high = (s) => toneOf(s, data) !== "none" && s.status !== "normal";
  const since = (s) => ` (último dato ${atTime(s.time_local)})`;
  const colorText = (s) => (live(s) ? `${s.name} está en ${s.status}` : `${s.name} estaba en ${s.status}${since(s)}`);
  const names = (list) => listJoin(list.map((s) => s.name));
  const moving = movingUp(p, data, by);
  if (moving.length) {
    const win = moving.map((s) => arrival(s, data));
    const what = moving.map((s) => (high(s) ? colorText(s) : live(s) ? `${s.name} sube` : `${s.name} subía${since(s)}`));
    return `Aguas arriba, ${listJoin(what)}: esa agua llegaría a la ciudad ${windowWords(Math.min(...win.map((a) => a.from)), Math.max(...win.map((a) => a.to)))}.`;
  }
  const parts = [], passed = [], quiet = [], none = [];
  for (const s of ups) {
    const label = live(s) ? (s.trend || {}).label : null;
    if (high(s)) parts.push(`${colorText(s)}${TREND_UP_NOW.includes(label) ? " y sube" : ""}`);
    else if (city && TREND_RISES.includes(label)) parts.push(`${s.name} ${TREND_VERDICT[label]}${bigEnough(s) ? "" : ", lejos del amarillo de SENAMHI"}`);
    else if (!city && TREND_UP_NOW.includes(label)) parts.push(`${s.name} sube`);
    else if (city && live(s) && passedPeak(s) !== null) passed.push(s);
    else if (live(s)) quiet.push(s);
    else none.push(s);
  }
  // La crecida que pasó, una vez para todas: «por Tambogrande pasó una crecida hace 24 h y por Puente Ñácara, hace 36 h:
  // esa agua puede estar en camino a la ciudad».
  const way = passed.length ? `${passed.map((s, i) => `por ${s.name}${i ? "," : " pasó una crecida"} hace ${passedPeak(s)}${NBSP}h`).join(" y ")}: `
    + "esa agua puede estar en camino a la ciudad" : "";
  if (parts.length || way) return `Aguas arriba, ${[parts.length ? listJoin(parts) : "", way].filter(Boolean).join("; ")}.`;
  const verb = (list) => (list.length === 1 ? "no sube" : "no suben");
  if (quiet.length && none.length) return `Aguas arriba, ${names(quiet)} ${verb(quiet)}; de ${names(none)} no hay dato reciente.`;
  if (none.length) return `Aguas arriba, no hay dato reciente de ${names(none)}.`;
  return `Aguas arriba, ${names(quiet)} ${verb(quiet)}.`;
}

// Tercera oración: el aviso de lluvias del lugar, el nivel de hoy y, si cambia, cuándo, sin la fracción del distrito
// (va en la fila): «Rige un aviso de lluvias de nivel 2; el lunes sube a nivel 3.», «Hoy rige un aviso de lluvias de
// nivel 4.», «Rige un aviso de lluvias de nivel 3 hasta mañana.»; sin aviso hoy, «El lunes empieza un aviso de lluvias de
// nivel 3.»; en un centro poblado fuera del aviso, si cubre su distrito. Hoy no se sabe: la oración de rainDoubt. ""
// si no hay nada que decir. HTML.
function rainVerdict(p, data) {
  const r = placeRain(p, data);
  const t = placeRainToday(p, data);
  if (!r || t.kind === "unknown") return esc(rainDoubt(p, data));
  const today = todayLima();
  const later = r.days.filter((d) => d.date > today);
  if (t.kind === "level") {
    const more = t.more && t.more.length ? " (puede ser mayor: falta un mapa por distrito)" : "";
    return `<strong>${esc(`${levelRun(r.today, later, t.level, more)}.`)}</strong>`;
  }
  const next = later.find((d) => d.level >= 2);
  if (t.kind === "district") {
    const what = `Hoy el aviso de lluvias de nivel ${t.level} incluye ${districtPart(p, t)}, pero no el punto de ${p.name}`;
    return esc(`${what}${next ? `; ${dayWord(next.date, true)}, nivel ${next.level} en ${p.name}` : ""}.`);
  }
  return next ? `<strong>${esc(`${capitalize(dayWord(next.date, true))} empieza un aviso de lluvias de nivel ${next.level}.`)}</strong>` : "";
}

// El nivel de hoy (level) y su primer cambio en los días seguidos que vienen (later): sube, baja o termina; si termina o
// baja y después hay un día con un nivel mayor que el de hoy, también. more: lo que va tras el nivel de hoy. Texto plano,
// sin punto final.
function levelRun(first, later, level, more) {
  const what = `un aviso de lluvias de nivel ${level}${more}`;
  let prev = first, change = null;
  for (const d of later) {
    if (d.date !== nextDay(prev.date) || d.level !== level) {
      if (d.date === nextDay(prev.date) && d.level >= 2) change = d;
      break;
    }
    prev = d;
  }
  if (change && change.level > level) return `Rige ${what}; ${dayWord(change.date, true)} sube a nivel ${change.level}`;
  const after = later.filter((d) => d.date > (change || prev).date && d.level > level);
  const top = after.length ? after.reduce((a, d) => (d.level > a.level ? d : a)) : null;
  if (change) return `Rige ${what}; ${dayWord(change.date, true)} baja a nivel ${change.level}${top ? ` y ${dayWord(top.date, true)} sube a nivel ${top.level}` : ""}`;
  const run = prev.date === first.date ? `Hoy rige ${what}` : `Rige ${what} hasta ${dayWord(prev.date, true)}`;
  return `${run}${top ? `; ${dayWord(top.date, true)} empieza otro de nivel ${top.level}` : ""}`;
}

// Sin estación de río, la segunda oración: el aviso de activación de quebradas en el distrito, sin la nota fija ni los
// centros poblados (van en la fila). Con la consulta caída (D89), «No pudimos leer…»; con el aviso vencido sin consulta
// posterior (D76), que venció. Texto plano.
function ravineVerdict(p, data) {
  const { st, zones, last } = placeRavines(p, data);
  if (st.kind === "failed") return `${ravineStateText(st)}.`;
  if (st.kind === "lapsed") return `${ravineLapsedText(st, last, p.district).split(". ")[0]}.`;
  if (st.kind === "none") return "No hay aviso de activación de quebradas vigente.";
  if (!zones.length) return `El aviso de activación de quebradas de SENAMHI no marca zonas en ${p.district}.`;
  return `SENAMHI marca ${zonesText(zones.length)} de activación de quebradas en ${p.district} ${ravineWhen(st.rw)}.`;
}

// D76 (auditoría C8): con dato al día, cuánto le falta al umbral siguiente de SENAMHI: «, al 80 % del umbral amarillo
// (500 m³/s)». Solo desde el 50 % (D79: «al 20 % del umbral amarillo» no ayuda a decidir nada). "" sin umbral siguiente
// (sin umbrales o sobre el rojo). Texto plano.
const NEXT_NOTE_FROM = 50;
function nextThresholdNote(s, data) {
  if (!isLive(s, data) || !hasThresholds(s) || !s.next_threshold || typeof s.pct_next !== "number") return "";
  if (s.pct_next < NEXT_NOTE_FROM) return "";
  const limit = (s.thresholds || {})[s.next_threshold];
  if (limit === null || limit === undefined) return "";
  return `, al ${num(pctOf(s.pct_next))}${NBSP}% del umbral ${TH_NAME[s.next_threshold]} (${val(limit, s.unit)})`;
}

// HTML a texto plano (el veredicto para WhatsApp).
function plainText(html) {
  return String(html).replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[k]);
}

// ---------- Mensaje de WhatsApp (D79) ----------
// Cada dato una sola vez: el título con la fecha y la hora; el río en la estación de referencia, en negrita, con lo que
// esa estación es para el lugar; aguas arriba; el aviso de lluvias; la lluvia de ayer; las quebradas si hay zonas; los
// teléfonos, la advertencia y el enlace. El veredicto de la página ya no se copia: repetía el río y el aviso de lluvias
// (1 056 caracteres en Pedregal Grande).

// Dónde está la estación, para «Río Piura en …»: «la ciudad», «Chulucanas», «Las Lomas» (de «Río Chipillico (Las
// Lomas)») o «Salitral» (de «Salitral (Morropón)»).
function stationWhere(s) {
  if (s.code === CITY) return "la ciudad";
  const place = s.place || s.name;
  const m = /^Río [^(]+\((.+)\)$/.exec(place) || /^([^(]+?) \(/.exec(place);
  return m ? m[1].trim() : place;
}

// Qué es la estación para el lugar, en corto (placeRelation, la versión larga, va en el semáforo).
function relationShort(p, s) {
  if (s.code === CITY) return p.impacts_anchor === "impactos.html#ciudad" ? "la estación de la ciudad" : "la última estación antes del Bajo Piura";
  if (s.code === AMOTAPE && p.district !== "Amotape") return CHIRA_ABOVE.has(p.id) ? `aguas abajo de ${p.name}` : `junto a ${p.name} o aguas arriba`;
  return plain(stationWhere(s)) === plain(p.district) ? "en el distrito" : `la estación de referencia de ${p.name}`;
}

// «Río Piura en la ciudad (Puente Eguiguren, la última estación antes del Bajo Piura)»; con el nombre de la estación
// igual al lugar, sin repetirlo: «Río Piura en Tambogrande (la estación del distrito)».
function riverHead(p, s) {
  const rel = relationShort(p, s);
  const inside = plain(s.name) === plain(stationWhere(s)) ? (rel === "en el distrito" ? "la estación del distrito" : rel) : `${s.name}, ${rel}`;
  return `Río ${s.river} en ${stationWhere(s)} (${inside})`;
}

// La segunda línea, en negrita: el río en la estación de referencia, con su estado, caudal y tendencia, o qué falta.
function riverShareLine(p, data) {
  const ref = byCode(data)[p.river_station];
  if (!p.river_station) return `El observatorio no tiene una estación de río de referencia para ${p.name}.`;
  if (!ref) return `Esta actualización no trae el dato de la estación de río de referencia de ${p.name}.`;
  const now = isLive(ref, data)
    ? `${stateWords(ref, data)}, ${val(ref.value, ref.unit)}${ref.trend && ref.trend.label ? `, ${ref.trend.label}` : ""}${nextThresholdNote(ref, data)}`
    : `${oldShare(ref)}${offlineAside(ref, data)}`;
  return `${riverHead(p, ref)}: ${now}.`;
}

// Después de las estaciones de aguas arriba: « Sin subir.», « Sube en Tambogrande.» o, río abajo de la ciudad, lo que
// dice Bajo Piura de lo que viene (bajoSummary: si sube, cuándo llegaría esa agua a la ciudad). "" si no hay nada que
// agregar a la lista (una estación sin dato reciente ya lo dice en la lista).
function upstreamNote(p, ups, data) {
  const by = byCode(data);
  if (p.river_station === CITY) {
    if (upstreamQuiet(by, data)) return " Sin subir.";
    const up = UPSTREAM.map((c) => by[c]).filter(Boolean);
    const high = up.some((s) => toneOf(s, data) !== "none" && s.status !== "normal");
    const moving = up.some((s) => arrival(s, data).moving);
    const text = bajoSummary(by, data);
    // El estado ya va en la lista: «Tambogrande en amarillo.» sola no agrega nada.
    if (/^sin dato reciente de /.test(text) || (high && !moving)) return "";
    // Dos crecidas que ya pasaron, en una oración: «Esa agua puede estar en camino…» va una vez.
    const passed = up.filter((s) => isLive(s, data) && passedPeak(s) !== null);
    if (passed.length > 1 && / pasó una crecida hace /.test(text) && !moving) {
      const each = passed.map((s, i) => `${i ? `por ${s.name}, hace` : `Por ${s.name} pasó una crecida hace`} ${passedPeak(s)} h (máximo de ${val(s.peak_72h.value, s.unit)})`);
      return ` ${each.join("; ")}. Esa agua puede estar en camino a la ciudad (estimación del observatorio).`;
    }
    return ` ${capitalize(text)}`;
  }
  const live = ups.filter((s) => isLive(s, data));
  const now = live.filter((s) => s.trend && TREND_UP_NOW.includes(s.trend.label));
  if (now.length) return ` Sube en ${listJoin(now.map((s) => s.name))}.`;
  const rises = live.some((s) => s.trend && TREND_RISES.includes(s.trend.label));
  return live.length === ups.length && !rises ? " Sin subir." : "";
}

// Los días del aviso en el mensaje, agrupados si dicen lo mismo, y el lugar nombrado una sola vez: «hoy y 29 nov: nivel 4
// (extremo) en la mayor parte del distrito»; en un centro poblado, «hoy: nivel 3 (fuerte) en Narihualá» y después
// «29 nov: nivel 2 (moderado)», o «hoy: no incluye Pedregal Grande; sí una parte pequeña del distrito de Catacaos (nivel
// 2, moderado)» y después «29 nov: la mayor parte del distrito (nivel 3, fuerte)».
function rainShareGroups(p, days) {
  const cp = p.kind !== "distrito";
  const when = (d) => (d.date === todayLima() ? "hoy" : dateLabel(d.date));
  const part = (d) => (typeof d.share === "number" && d.share < 1 ? districtShareWords(d.share) : "todo el distrito");
  const key = (d) => (d.level >= 2 ? `${rainLevelText(d.level)}${cp ? "" : rainShareText(d)}` : `${d.district.level}|${part(d.district)}`);
  const groups = [];
  for (const d of days) {
    const last = groups[groups.length - 1];
    if (last && last.key === key(d) && d.date === nextDay(last.days[last.days.length - 1].date)) last.days.push(d);
    else groups.push({ key: key(d), days: [d] });
  }
  let named = false, district = false;
  return groups.map(({ days: ds }) => {
    const d = ds[0];
    let text;
    if (d.level >= 2) {
      text = `${rainLevelText(d.level)}${cp ? (named ? "" : ` en ${p.name}`) : rainShareText(d)}`;
      named = true;
    } else {
      const lvl = d.district.level;
      text = `${named ? "" : `no incluye ${p.name}; sí `}${part(d.district)}${district ? "" : ` de ${p.district}`}, de ${rainLevelText(lvl)}`;
      named = district = true;
    }
    return { when: listJoin(ds.map(when)), text };
  });
}

// La línea del aviso de lluvias: «• Aviso de lluvias de SENAMHI, hoy: …» con un grupo de días, o «• Aviso de lluvias de
// SENAMHI. Hoy: …. 22 dic: ….» con varios; los días que incluyen el lugar (en un centro poblado, también los que cubren
// parte de su distrito). Con un aviso vigente que no lo incluye: «…, hoy: no incluye Catacaos.». Lo que no se sabe va
// después, una vez (rainDoubt). "" sin nada que decir.
function rainShareLine(p, data) {
  const r = placeRain(p, data);
  const cp = p.kind !== "distrito";
  const days = r ? r.days.filter((d) => d.level >= 2 || (cp && d.district && d.district.level >= 2)) : [];
  const groups = rainShareGroups(p, days);
  const doubt = rainDoubt(p, data);
  let line = "";
  if (groups.length === 1) line = `Aviso de lluvias de SENAMHI, ${groups[0].when}: ${groups[0].text}.`;
  else if (groups.length) line = `Aviso de lluvias de SENAMHI. ${groups.map((g) => `${capitalize(g.when)}: ${g.text}.`).join(" ")}`;
  else if (!doubt && rainWarningsNow(data).length) line = `Aviso de lluvias de SENAMHI, hoy: no incluye ${rainWhere(p)}.`;
  const text = [line, doubt].filter(Boolean).join(" ");
  return text ? `• ${text}` : "";
}

// La estación sin dato reciente en el mensaje y en el semáforo: «sin dato reciente; el último, 689 m³/s (amarillo), es
// del 15 dic, 18:00». El color va una sola vez y en minúscula (lastData lo escribe en mayúsculas y stateWords lo
// repetía). D80: también «(normal)»: sin eso, el mensaje no decía si el río estaba bien.
function oldShare(s) {
  if (!s.time_local || s.value === null) return "sin dato en 72 horas";
  const color = s.status in LEVEL_RANK && hasThresholds(s) ? ` (${s.status})` : "";
  return `sin dato reciente; el último, ${val(s.value, s.unit)}${color}, es del ${dayHour(s.time_local)}`;
}

// El mensaje del lugar para WhatsApp, con el enlace mi-zona.html#lugar={id}. Las negritas van entre asteriscos, como las
// escribe WhatsApp.
function placeShareText(p, data) {
  const by = byCode(data);
  const lines = [`*🌊 ${uniqueName(p)}* · ${dayHour(data.generated_at_utc)}`, `*${riverShareLine(p, data)}*`];
  const ups = (p.upstream || []).map((c) => by[c]).filter(Boolean);
  if (ups.length) {
    const list = ups.map((s) => `${s.name} ${isLive(s, data) ? `${val(s.value, s.unit)} ` : ""}(${stateWords(s, data)})`).join("; ");
    lines.push(`• Aguas arriba: ${list}.${upstreamNote(p, ups, data)}`);
  }
  const rain = rainShareLine(p, data);
  if (rain) lines.push(rain);
  const later = laterMissing(p, data);
  if (later) lines.push(`• ${later}`);
  const d = dailyFor(p, data);
  if (d) lines.push(`• Lluvia ${relDay(d.date)}: ${num(d.row.value_mm, 1)} mm en ${d.st.name}`);
  const q = placeRavines(p, data);
  if (q.zones.length) lines.push(`• Quebradas: SENAMHI marca ${zonesText(q.zones.length)} en ${p.district} ${ravineWhen(q.st.rw)}.${placeRavineCcpp(p, data)}`);
  else if (q.st.kind === "lapsed") lines.push(`• Quebradas: ${ravineLapsedText(q.st, q.last, p.district).replace(/^E/, "e")}`);
  // Revisión de D89: sin poder leer (o consultar) el aviso, se dice: callarlo se leería como «sin aviso».
  else if (q.st.kind === "failed") lines.push(`• Quebradas: ${ravineStateText(q.st).replace(/^N/, "n")}.`);
  const base = ((data.project && data.project.public_url) || location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "")).replace(/\/?$/, "/");
  lines.push("", "☎️ 115 Defensa Civil · 116 Bomberos · 105 Policía · 106 SAMU", "Datos de SENAMHI, provisionales. No es una fuente de alerta oficial.",
    `${base}mi-zona.html#lugar=${p.id}`);
  return lines.join("\n").replace(/[\u00a0\u202f]/g, " ");
}

// El mensaje al momento de compartirlo: con el dato viejo (pasado el plazo del recuadro de datos desactualizados),
// empieza con «Dato de hace X horas.», como el boletín de la portada (bulletinShareText, D76). La hora del dato ya va en
// el título. Las horas se cuentan al tocar el botón o al abrir «Ver el mensaje».
function placeShareNow(p, data) {
  const text = placeShareText(p, data);
  const gen = data.generated_at_utc;
  if (!gen || !isStale(gen, data)) return text;
  const h = Math.floor((Date.now() - Date.parse(gen)) / HOUR_MS);
  return `Dato de hace ${h} ${h === 1 ? "hora" : "horas"}.\n\n${text}`;
}

// «Ver el mensaje»: el mismo texto, con las negritas de WhatsApp (*…*) como negritas. HTML.
function shareHtml(text) {
  return esc(text).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
}

// ---------- Mapas ----------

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
    // Los ocho lugares junto al punto y, si están ocupados, los mismos más lejos (D79: ningún nombre se pisa con otro).
    const around = (g, d) => [[x + g, y - h / 2], [x - g - w, y - h / 2], [x - w / 2, y - g - h], [x - w / 2, y + g],
      [x + d, y - d - h], [x + d, y + d], [x - d - w, y - d - h], [x - d - w, y + d]];
    const g = r + h * 0.2, d = r * 0.75;
    const tries = [...around(g, d), ...around(g + h * 1.2, d + h * 0.9)];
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

// Unidades del dibujo por kilómetro (la proyección de la portada: unas 2 por km).
const mzKm = () => MZ.frame.ky / 110.6;
// D79: un centro poblado se encuadra en el lugar, su estación de referencia y la capital del distrito, con al menos 8 km
// de margen alrededor del lugar y unos 20 km de ancho y de alto como mínimo. La capital no va si está a menos de 1 km del
// lugar (Cucungará es la capital de Cura Mori).
const MZ_CP = { margin: 8, min: 20, capNear: 1 };

// Encuadre del mapa chico antes de los nombres: [x0, y0, x1, y1]. En un distrito, el distrito, sus estaciones y el lugar
// (como hasta D78); en un centro poblado, MZ_CP.
function mzInner(p, own, sts, cap) {
  const at = mzXY(p.lon, p.lat);
  if (p.kind === "distrito") {
    const pts = [...(own ? mzPoints(own.geometry) : []), ...sts.map((s) => mzXY(s.lon, s.lat)), at];
    const [x0, y0, x1, y1] = frameOf(pts, 0);
    const pad = Math.max(4, 0.12 * Math.max(x1 - x0, y1 - y0));
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  }
  const km = mzKm(), m = MZ_CP.margin * km;
  const pts = [[at[0] - m, at[1] - m], [at[0] + m, at[1] + m], ...sts.map((s) => mzXY(s.lon, s.lat)), ...(cap ? [cap.xy] : [])];
  let [x0, y0, x1, y1] = frameOf(pts, 0);
  const min = MZ_CP.min * km;
  if (x1 - x0 < min) [x0, x1] = [(x0 + x1 - min) / 2, (x0 + x1 + min) / 2];
  if (y1 - y0 < min) [y0, y1] = [(y0 + y1 - min) / 2, (y0 + y1 + min) / 2];
  return [x0 - km, y0 - km, x1 + km, y1 + km];
}

// La capital del distrito de un centro poblado ({ name, xy }), o null en un distrito, sin dato o a menos de 1 km del lugar.
function mzCapital(p) {
  const c = p.kind !== "distrito" && (MZ.capitals || {})[p.ubigeo];
  if (!c) return null;
  const [name, lat, lon] = c;
  const xy = mzXY(lon, lat), at = mzXY(p.lon, p.lat);
  return Math.hypot(xy[0] - at[0], xy[1] - at[1]) < MZ_CP.capNear * mzKm() ? null : { name, xy };
}

// El mapa chico (D62; D79). Abajo, la tierra y los distritos de INEI; encima, los afluentes y el río principal de la
// portada, las estaciones (con el color de su estado), la capital del distrito en gris (en un centro poblado), el anillo
// del lugar, el lugar y los nombres. En un distrito, el distrito va pintado y encima de los demás, para que el borde
// tenga el mismo grosor en todo el contorno. En un centro poblado, solo su punto: INEI publica los centros poblados como
// puntos y no hay límites oficiales; el distrito no se pinta (parecía que Pedregal Grande era todo Catacaos). Sin la
// geometría, lo dice.
function mzMap(p, data, by) {
  const fig = $("mz-map");
  if (!fig || !MZ.frame) return;
  const cp = p.kind !== "distrito";
  const ref = by[p.river_station];
  const all = [p.river_station, ...(p.upstream || [])].map((c) => by[c]).filter((s) => s && typeof s.lat === "number");
  // En un centro poblado, la estación de referencia (las de aguas arriba, a 45 km o más, agrandaban el mapa otra vez; van en
  // el mensaje y en el semáforo); después se agregan las que caen dentro del encuadre.
  const cap = mzCapital(p);
  const credit = $("mz-credit");
  if (credit) {
    const river = ref && ref.basin ? `río ${ref.basin} y afluentes` : "ríos y afluentes";
    credit.textContent = `${cp ? `Queda en el distrito de ${p.district}. ` : ""}Línea azul: ${river}. Puntos de color: estaciones de río de SENAMHI, con su estado. El nombre en negrita es el lugar. Límites distritales referenciales de INEI (2023).`;
  }
  if (!mz.geo) {
    fig.setAttribute("aria-label", `Mapa: ${p.name}.`);
    fig.innerHTML = `<p class="mz-map-msg">${mz.geoFailed ? "No se pudo cargar el mapa de distritos." : "Cargando el mapa de distritos…"}</p>`;
    return;
  }
  const feats = mz.geo.features || [];
  const own = cp ? null : feats.find((f) => f.properties.ubigeo === p.ubigeo);
  const inner = mzInner(p, own, cp ? all.filter((s) => s.code === p.river_station) : all, cap);
  const inside = (x, y) => x >= inner[0] && x <= inner[2] && y >= inner[1] && y <= inner[3];
  const sts = cp ? all.filter((s) => inside(...mzXY(s.lon, s.lat))) : all;
  fig.setAttribute("aria-label", `Mapa: ${p.name}${cp ? `, en el distrito de ${p.district}` : ""}${sts.length ? `, y ${sts.length === 1 ? "la estación" : "las estaciones"} de río ${listJoin(sts.map((s) => s.name))}` : ""}.`);
  const short = (n) => n.replace(/^Puente /, "Pte. ");
  const [px, py] = mzXY(p.lon, p.lat);
  // Letra y puntos en unidades del dibujo: unos 13 px en un mapa de 380 px, es decir, 1/28 del ancho final. Los nombres
  // agrandan el encuadre, y con él achicaban la letra (en Sullana, con las estaciones lejos, quedaba en unos 9 px): se
  // repite el cálculo con el ancho que resulta hasta que la letra cambie menos de 2 %.
  let fs = (inner[2] - inner[0]) / 28, items, boxes, ringR, x0, y0, x1, y1;
  for (let k = 0; k < 6; k++) {
    const width = (text, bold) => text.length * fs * (bold ? 0.62 : 0.58);
    const rs = fs * 28 / 75, rme = fs * 28 / 85;
    ringR = rme * 2.6;
    // La capital no va si su punto cae dentro del anillo.
    const capShown = cap && Math.hypot(cap.xy[0] - px, cap.xy[1] - py) > ringR + rs;
    items = [{ x: px, y: py, r: ringR, w: width(p.name, true), h: fs * 1.3, text: p.name, cls: "b" },
      ...sts.map((s) => { const [x, y] = mzXY(s.lon, s.lat); return { x, y, r: rs * 1.4, w: width(short(s.name)), h: fs * 1.2, text: short(s.name) }; }),
      ...(capShown ? [{ x: cap.xy[0], y: cap.xy[1], r: rs * 0.9, w: width(cap.name), h: fs * 1.2, text: cap.name, cls: "g", cap: true }] : [])];
    boxes = placeLabels(items);
    [x0, y0, x1, y1] = inner;
    for (const b of boxes) [x0, y0, x1, y1] = [Math.min(x0, b[0] - fs * 0.4), Math.min(y0, b[1] - fs * 0.4), Math.max(x1, b[2] + fs * 0.4), Math.max(y1, b[3] + fs * 0.4)];
    const next = (x1 - x0) / 28;
    if (k === 5 || Math.abs(next - fs) < 0.02 * fs) break;
    fs = next;
  }
  const rs = fs * 28 / 75, rme = fs * 28 / 85;
  const n = (v) => v.toFixed(1);
  const base = MZ.base || { land: "", rivers: [], tribs: [] };
  const path = (cls, d) => `<path class="${cls}" d="${d}"/>`;
  const capItem = items.find((it) => it.cap);
  const dots = sts.map((s) => { const [x, y] = mzXY(s.lon, s.lat); return `<circle class="mz-st t-${toneOf(s, data)}" cx="${n(x)}" cy="${n(y)}" r="${n(rs)}"/>`; }).join("");
  const labels = items.map((it, i) => `<text class="mz-lbl${it.cls ? ` ${it.cls}` : ""}" x="${n(boxes[i][0])}" y="${n(boxes[i][1] + it.h * 0.76)}" font-size="${n(it.cls === "b" ? fs * 1.08 : fs)}">${esc(it.text)}</text>`).join("");
  fig.innerHTML = `<svg viewBox="${n(x0)} ${n(y0)} ${n(x1 - x0)} ${n(y1 - y0)}" aria-hidden="true" focusable="false">`
    + `<rect class="mz-sea" x="${n(x0)}" y="${n(y0)}" width="${n(x1 - x0)}" height="${n(y1 - y0)}"/>`
    + (base.land ? path("mz-land", base.land) : "")
    + feats.filter((f) => f !== own).map((f) => path("mz-d", mzPath(f.geometry))).join("")
    + (own ? path("mz-d on", mzPath(own.geometry)) : "")
    + base.tribs.map((d) => path("mz-trib", d)).join("")
    + base.rivers.map((d) => path("mz-river", d)).join("")
    + dots
    + (capItem ? `<circle class="mz-cap" cx="${n(capItem.x)}" cy="${n(capItem.y)}" r="${n(rs * 0.6)}"/>` : "")
    + `<circle class="mz-ring" cx="${n(px)}" cy="${n(py)}" r="${n(ringR)}"/>`
    + `<circle class="mz-me" cx="${n(px)}" cy="${n(py)}" r="${n(rme)}"/>${labels}</svg>`;
}

// D97: el nombre de un lugar con su provincia si otro lugar se llama igual (hay dos Salitral, en Sullana y en Morropón):
// «Salitral (Morropón)». Para el mensaje de WhatsApp y la línea de la ubicación, que no llevan la provincia.
function uniqueName(p) {
  return (MZ.places || []).some((x) => x !== p && x.id !== p.id && plain(x.name) === plain(p.name)) ? `${p.name} (${p.province})` : p.name;
}

// ---------- «Usar mi ubicación» (D97) ----------

// D97 (a pedido de Luis, 26-dic-2026): el botón pide la posición solo al tocarlo (nunca al cargar), con estas opciones; el
// distrito sale de geo/distritos.json (punto en polígono) en el teléfono. Si el margen de precisión toca más de un
// distrito, se muestran para elegir. Las coordenadas quedan en mz.here, en memoria: no se guardan (rememberZone guarda
// solo el lugar, como siempre), no se envían y no van en la dirección.
const MZ_LOCATE = { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 };
// Un centro poblado de places.json a menos de esto se ofrece; los del aviso de quebradas, a menos de MZ_NEAR_KM.
const MZ_CP_KM = 2;
const MZ_NEAR_KM = 5;
// Con más distritos dentro del margen, la ubicación es muy imprecisa para elegir: se pide buscar por nombre.
const MZ_PICK_MAX = 6;
// Revisión de D97: el borde de los polígonos es simplificado; en la costa (un muelle, una caleta) un punto puede caer
// unos cientos de metros fuera: hasta esta distancia se ofrecen los distritos más cercanos en vez de «fuera de Piura».
const MZ_COAST_KM = 2;
// timeout (10 s) no cuenta la espera del permiso: si el navegador no responde nunca (una app con su propio navegador, el
// permiso sin contestar), a los MZ_WAIT_MS se deja de esperar y se dice (revisión de D97).
const MZ_WAIT_MS = 15000;

// Kilómetros entre dos puntos [lon, lat] (plano con la longitud corregida por la latitud: sobra para unos km). No es
// kmBetween de comun.js, que toma [lat, lon] (revisión de D97).
function kmLonLat(a, b) {
  const k = Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((a[0] - b[0]) * k * 111.32, (a[1] - b[1]) * 110.57);
}

// Todos los anillos de un Polygon o MultiPolygon, agrupados por polígono (el primero, el borde; los demás, huecos).
function polygonsOf(g) {
  if (!g) return [];
  return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
}

// ¿Está [lon, lat] en el anillo? (par-impar)
function inRingLonLat(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ¿Está [lon, lat] en el distrito, contando sus huecos? Sullana tiene un hueco donde está Bellavista: con solo el borde
// (inDistrict de comun.js), un punto de Bellavista caía también en Sullana (revisión de D97).
function inDistrictLonLat(pt, g) {
  return polygonsOf(g).some((rings) => rings.filter((r) => inRingLonLat(r, pt)).length % 2 === 1);
}

// Kilómetros del punto [lon, lat] al borde de un anillo [[lon, lat], …].
function ringKm(ring, pt) {
  const k = Math.cos(pt[1] * Math.PI / 180) * 111.32, ky = 110.57;
  const xy = ([lon, lat]) => [(lon - pt[0]) * k, (lat - pt[1]) * ky];
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = xy(ring[j]), [x2, y2] = xy(ring[i]);
    const dx = x2 - x1, dy = y2 - y1, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return best;
}

// Los distritos que toca la posición [lon, lat] con su margen (km): el que la contiene y los que tienen el borde a menos
// del margen, primero el que la contiene y después por cercanía. [{ f, inside, km }].
function districtsNear(geo, pt, marginKm) {
  return (geo.features || []).map((f) => {
    const inside = inDistrictLonLat(pt, f.geometry);
    const km = inside ? 0 : Math.min(...polygonsOf(f.geometry).flat().map((r) => ringKm(r, pt)));
    return { f, inside, km };
  }).filter((d) => d.inside || d.km <= marginKm).sort((a, b) => b.inside - a.inside || a.km - b.km);
}

// Qué hacer con una posición: { kind: "outside" } fuera de Piura (más allá de MZ_COAST_KM); { kind: "vague" } si el
// margen toca más de MZ_PICK_MAX distritos; { kind: "pick", list } si toca más de uno, o uno solo sin estar dentro (el
// borde de Piura, la costa); si no, { kind: "place", place, cp }, con el centro poblado de places.json más cercano a
// menos de MZ_CP_KM, si lo hay.
function locateChoice(geo, places, pt, accuracyM) {
  const margin = Math.max(0, (accuracyM || 0) / 1000);
  let near = districtsNear(geo, pt, margin);
  if (!near.length) near = districtsNear(geo, pt, Math.max(margin, MZ_COAST_KM)).slice(0, 2);
  if (!near.length) return { kind: "outside" };
  if (near.length > MZ_PICK_MAX) return { kind: "vague" };
  const placeOf = (f) => places.find((p) => p.kind === "distrito" && p.ubigeo === f.properties.ubigeo) || null;
  if (near.length > 1 || !near[0].inside) return { kind: "pick", list: near.map((d) => ({ f: d.f, place: placeOf(d.f) })) };
  const place = placeOf(near[0].f);
  if (!place) return { kind: "pick", list: [{ f: near[0].f, place: null }] };
  const cp = places.filter((p) => p.kind !== "distrito" && typeof p.lat === "number")
    .map((p) => ({ p, km: kmLonLat(pt, [p.lon, p.lat]) })).filter((x) => x.km < MZ_CP_KM).sort((a, b) => a.km - b.km)[0];
  return { kind: "place", place, cp: cp ? cp.p : null };
}

// La línea de la ficha abierta con la ubicación: «Ubicación aproximada: Catacaos. Cambiar» y, con un centro poblado
// cerca, «¿Está en Narihualá?». HTML.
function locatedHtml(here) {
  const cp = here.cp && here.cp.id !== placeOfHash().id ? ` <a href="#lugar=${esc(here.cp.id)}">¿Está en ${esc(here.cp.name)}?</a>` : "";
  return `${icon("map-pin", "s")}<span>Ubicación aproximada: ${esc(here.name)}. <a href="#" data-mz-relocate>Cambiar</a>${cp}</span>`;
}

// «a menos de 100 m», «a 350 m», «a 1,2 km».
function nearKm(v) {
  const m = Math.round(v * 20) * 50;
  return v < 0.1 ? `menos de 100${NBSP}m` : m < 1000 ? `${num(m)}${NBSP}m` : `${num(v, 1)}${NBSP}km`;
}

// «Cerca de usted, en el aviso de quebradas de SENAMHI»: los tres centros poblados del aviso vigente (data/quebradas.json
// comprobado, ravinePlacesDoc) más cercanos a la posición, a menos de MZ_NEAR_KM, con su nivel y la distancia; con un
// margen de más de 1 km, se dice. "" si no hay ninguno o no hay aviso con centros poblados.
function nearHtml(here, data) {
  const doc = ravinePlacesDoc(mz.ravines, data);
  if (!doc || !Array.isArray(doc.places)) return "";
  const names = Object.fromEntries(((mz.geo && mz.geo.features) || []).map((f) => [f.properties.ubigeo, f.properties.name]));
  const near = doc.places.filter((c) => Array.isArray(c.at)).map((c) => ({ c, km: kmLonLat([here.lon, here.lat], c.at) }))
    .filter((x) => x.km < MZ_NEAR_KM).sort((a, b) => a.km - b.km).slice(0, 3);
  if (!near.length) return "";
  const vague = here.accuracy > 1000 ? ` Su ubicación tiene un margen de unos ${num(Math.round(here.accuracy / 1000))}${NBSP}km: las distancias son aproximadas.` : "";
  return `<h2 class="mz-near-h" id="mz-near-h">Cerca de usted, en el aviso de quebradas de SENAMHI</h2><ul>`
    + near.map(({ c, km }) => `<li><b>${esc(c.name)}</b>${names[c.ubigeo] ? ` <span class="muted">(${esc(names[c.ubigeo])})</span>` : ""}: nivel ${esc(c.level)}, a ${nearKm(km)}</li>`).join("")
    + `</ul><p class="t12 muted">Es la lista de SENAMHI por centro poblado, no una evaluación de su casa.${vague}</p>`;
}

// Abre la ficha de un lugar elegido por ubicación (con el centro poblado cercano, si lo hay). mzDraw conserva mz.here
// solo para ese lugar y su centro poblado; el tablero la olvida (drawFind).
function openLocated(place, pt, accuracy, cp = null) {
  mz.here = { ids: [place.id, ...(cp ? [cp.id] : [])], name: uniqueName(place), lat: pt[1], lon: pt[0], accuracy, cp };
  $("mz-locate-msg").textContent = "";
  $("mz-locate-pick").hidden = true;
  if (location.hash === `#lugar=${place.id}`) mzDraw(true);
  else location.hash = `lugar=${place.id}`;
}

// Lo que dice el botón según lo que pasó: el texto de una línea y, con el permiso bloqueado, cómo volver a activarlo
// (Chrome: el candado junto a la dirección; Safari: «aA»).
const MZ_UNBLOCK = "Para activarlo, toque el candado (en Safari, «aA») junto a la dirección y permita la ubicación para esta página.";
async function locateFailed(err) {
  const say = (t) => { $("mz-locate-msg").textContent = t; };
  const tail = " Busque su distrito por nombre.";
  if (err && err.code === 1) {
    let state = "";
    try { state = navigator.permissions ? (await navigator.permissions.query({ name: "geolocation" })).state : ""; } catch (_) { /* sin la API */ }
    say(state === "denied" ? `El permiso de ubicación está bloqueado para esta página. ${MZ_UNBLOCK}${tail}`
      : state === "prompt" ? `No se dio permiso para usar la ubicación.${tail}`
        // Sin la API de permisos (Safari antiguo) no se sabe si quedó bloqueado: se dice cómo activarlo por si acaso.
        : `No se dio permiso para usar la ubicación. Si lo bloqueó: ${MZ_UNBLOCK.replace(/^Para activarlo, t/, "t")}${tail}`);
    return;
  }
  say(err && err.code === 3 ? `La ubicación no llegó en 10 segundos.${tail}` : `No pudimos saber dónde está.${tail}`);
}

// El botón: pide la posición y, con ella, abre la ficha o muestra los distritos para elegir. Mientras espera, el botón
// queda con aria-disabled (no disabled: el foco no se pierde) y un segundo toque no hace nada. Una respuesta que llega
// tarde (después de MZ_WAIT_MS, de otro pedido o con la persona ya en otra ficha) se descarta.
function locateMe() {
  const btn = $("mz-locate"), say = (t) => { $("mz-locate-msg").textContent = t; };
  if (btn.getAttribute("aria-disabled") === "true") return;
  $("mz-locate-pick").hidden = true;
  if (!window.isSecureContext) { say("La ubicación solo funciona en la dirección segura del sitio (https). Busque su distrito por nombre."); return; }
  if (!navigator.geolocation) { say("Este navegador no da la ubicación. Busque su distrito por nombre."); return; }
  const req = (mz.locateReq = (mz.locateReq || 0) + 1);
  const live = () => req === mz.locateReq;
  const done = () => { clearTimeout(guard); btn.removeAttribute("aria-disabled"); };
  say("Buscando su ubicación…");
  btn.setAttribute("aria-disabled", "true");
  const guard = setTimeout(() => {
    if (!live()) return;
    mz.locateReq++;
    btn.removeAttribute("aria-disabled");
    say("La ubicación no llegó. Busque su distrito por nombre.");
  }, MZ_WAIT_MS);
  navigator.geolocation.getCurrentPosition(async (pos) => {
    if (!live()) return;
    done();
    // La persona ya abrió otra ficha mientras esperaba: no se la cambia.
    if ($("mz-find").hidden) { say(""); return; }
    const pt = [pos.coords.longitude, pos.coords.latitude];
    let geo = mz.geo;
    if (!geo) {
      try { const res = await fetch(MZ_GEO_URL); if (!res.ok) throw new Error("HTTP " + res.status); geo = mz.geo = await res.json(); } catch (_) { geo = null; }
    }
    if (!live() || $("mz-find").hidden) return;
    if (!geo) { say("No se pudo cargar el mapa de distritos. Busque su distrito por nombre."); return; }
    const acc = pos.coords.accuracy;
    const ch = locateChoice(geo, MZ.places, pt, acc);
    if (ch.kind === "outside") { say("Su ubicación queda fuera de Piura. Busque su distrito por nombre."); return; }
    if (ch.kind === "vague") { say(`La ubicación es muy imprecisa (unos ${num(Math.round(acc / 1000))}${NBSP}km de margen). Busque su distrito por nombre.`); return; }
    if (ch.kind === "place") { openLocated(ch.place, pt, acc, ch.cp); return; }
    // Más de un distrito en el margen (o el borde de Piura): se elige; los que no tienen ficha llevan a Lluvia.
    say(ch.list.length > 1 ? "Su ubicación aproximada toca estos distritos. Elija el suyo:" : "Su ubicación queda en el borde de Piura. ¿Es este su distrito?");
    const box = $("mz-locate-pick");
    box.innerHTML = ch.list.map(({ f, place }) => place
      ? `<button type="button" class="btn mz-pick" data-mz-pick="${esc(place.id)}">${esc(place.name)}</button>`
      : `<a class="btn" href="lluvia.html#distrito=${esc(f.properties.ubigeo)}">${esc(f.properties.name)}</a>`).join("");
    box.hidden = false;
    box.onclick = (e) => {
      const b = e.target.closest("[data-mz-pick]");
      const place = b && MZ.places.find((p) => p.id === b.dataset.mzPick);
      if (place) openLocated(place, pt, acc);
    };
    const first = box.querySelector("button, a");
    if (first) first.focus();
  }, (err) => {
    if (!live()) return;
    done();
    locateFailed(err);
  }, MZ_LOCATE);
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

// Los centros poblados del aviso de quebradas (D75), una sola vez y solo al abrir una ficha: la tarjeta de quebradas y el
// mensaje los nombran; el tablero no los usa (D77, auditoría D7).
async function mzLoadRavines() {
  mz.ravinesAsked = true;
  try {
    const res = await fetch(RAVINE_PLACES_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    mz.ravines = await res.json();
  } catch (err) {
    console.error(err);
    mz.ravines = null;
  }
  mzDraw(false);
}

// La lluvia de los últimos días, una sola vez y solo al abrir una ficha: el tablero no la usa.
async function mzLoadDays() {
  mz.daysAsked = true;
  try {
    const res = await fetch(MZ_DAYS_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    mz.days = await res.json();
  } catch (err) {
    console.error(err);
    mz.days = false;
  }
  const { place } = placeOfHash();
  if (place) $("mz-7d").innerHTML = weekHtml(place, mz.days, state.data);
}

// ---------- Armado ----------

function drawRiverChart(p, data) {
  $("mz-rio").innerHTML = riverChartHtml(p, data, byCode(data), $("mz-rio").clientWidth);
}

// D77 (auditoría, menores): cuántos lugares tiene Mi zona. «38 lugares de Piura: 32 distritos y 6 centros poblados». D96:
// solo en la lista vacía, mientras places.json no tenga los 65 distritos (allDistricts).
function coverageText() {
  const places = MZ.places || [];
  const towns = places.filter((p) => p.kind !== "distrito").length;
  const parts = [[places.length - towns, "distrito", "distritos"], [towns, "centro poblado", "centros poblados"]]
    .filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  return `${places.length} lugares de Piura: ${listJoin(parts)}`;
}

// Sin lugar o con un id que no existe: el tablero y, debajo del título, una oración (D96).
function drawFind(id) {
  // Revisión de D97: en el tablero se olvida la ubicación (si no, la línea volvía al abrir el mismo lugar desde la lista)
  // y, al volver de una ficha, se borran el mensaje y la lista del botón.
  mz.here = null;
  if (mz.wasPlace) {
    mz.wasPlace = false;
    if ($("mz-locate-msg")) $("mz-locate-msg").textContent = "";
    if ($("mz-locate-pick")) $("mz-locate-pick").hidden = true;
  }
  // D94: el grupo sale de la dirección (el botón la cambia con replaceState); al entrar a un grupo, sin provincia.
  const group = groupOfHash();
  if (group !== board.group) {
    board.group = group;
    if (group) board.prov = "";
  }
  document.title = "Mi zona · Observatorio Río Piura";
  $("mz-crumb").textContent = "Mi zona";
  $("mz-name").textContent = "Mi zona";
  for (const el of ["mz-sub", "mz-located", "mz-near", "mz-verdict", "mz-timing", "mz-sema", "mz-todo", "mz-actions", "mz-body"]) if ($(el)) $(el).hidden = true;
  $("mz-find").hidden = false;
  // Un lugar guardado que ya no existe (otro id) deja de guardarse: si no, Lluvia, Quebradas e Impactos lo seguirían buscando.
  try {
    const saved = JSON.parse(localStorage.getItem(MY_ZONE_KEY) || "null");
    if (id && saved && saved.lugar === id) localStorage.removeItem(MY_ZONE_KEY);
  } catch (_) { /* sin almacenamiento */ }
  // D96 (a pedido de Luis, 26-dic-2026): una sola oración, antes del buscador (antes, un párrafo debajo, con cuántos lugares
  // hay, cómo filtrar y adónde ir con los demás distritos).
  $("mz-lead").textContent = `${id ? `No encontramos «${id}». ` : ""}Elija su distrito o centro poblado y vea cómo están ahí el río, la lluvia y las quebradas.`;
  drawBoard(state.data);
}

// El último lugar que se abrió, su zona de «Qué pasó en cada zona» (D70) y su distrito (D74): impactos.html y lluvia.html
// abren esa zona y ese distrito si se llega sin hash. Queda solo en este teléfono. D85: los enlaces a Mi zona ya no llevan a
// este lugar (con D81 lo hacían); el nombre queda guardado, sin uso por ahora.
const MY_ZONE_KEY = "observatorio-piura:mi-zona";
function rememberZone(p) {
  const zona = /^impactos\.html#([\w-]+)$/.exec(p.impacts_anchor || "");
  try { localStorage.setItem(MY_ZONE_KEY, JSON.stringify({ lugar: p.id, nombre: p.name, zona: zona ? zona[1] : null, distrito: p.ubigeo || null })); } catch (_) { /* vale para esta visita */ }
}

// D101: cada ficha abierta cuenta en GoatCounter como «mi-zona/<id del lugar>» (un evento). Solo el id de places.json:
// nunca coordenadas ni si se abrió con «Usar mi ubicación». Una vez por apertura (mzDraw redibuja la misma ficha con cada
// dato); al volver al tablero, la siguiente cuenta otra vez. Si count.js todavía no cargó (llega con async), se espera
// hasta 10 s; cada apertura lleva su número y una espera vieja no cuenta. Bloqueado o sin red, no se cuenta y la página
// sigue igual.
function placeCountPath(p) {
  return `mi-zona/${p.id}`;
}
function countPlace(p) {
  if (mz.counted === p.id) return;
  mz.counted = p.id;
  const seq = ++mz.countSeq;
  const send = (tries) => {
    if (seq !== mz.countSeq) return;
    const gc = window.goatcounter;
    if (gc && typeof gc.count === "function") {
      try { gc.count({ path: placeCountPath(p), title: p.name, event: true }); } catch (_) { /* sin métricas, igual */ }
    } else if (tries > 0) {
      setTimeout(() => send(tries - 1), 500);
    }
  };
  send(20);
}

// Dibuja el lugar del hash, o el tablero, con los datos que hay (state.data, de startData). focus: se llegó con un
// enlace dentro de la página: el foco va al título.
function mzDraw(focus) {
  const { id, place: p } = placeOfHash();
  mzStaleScope(p, state.data);
  if (state.data) renderStaleStations(state.data);
  if (!p) {
    mz.counted = null;
    drawFind(id);
  } else {
    mz.wasPlace = true;
    countPlace(p);
    document.title = `${p.name} · Mi zona · Observatorio Río Piura`;
    $("mz-crumb").innerHTML = `<a href="#">Mi zona</a> <span aria-hidden="true">›</span> ${esc(p.name)}`;
    $("mz-name").textContent = p.name;
    $("mz-sub").textContent = placeDescription(p);
    $("mz-sub").hidden = false;
    // D97: abierta con «Usar mi ubicación» (mz.here, solo en memoria): la línea y, abajo, los centros poblados cercanos.
    const here = mz.here && mz.here.ids.includes(p.id) ? mz.here : null;
    if (!here) mz.here = null;
    $("mz-located").innerHTML = here ? locatedHtml(here) : "";
    $("mz-located").hidden = !here;
    const near = here && state.data ? nearHtml(here, state.data) : "";
    $("mz-near").innerHTML = near;
    $("mz-near").hidden = !near;
    rememberZone(p);
    $("mz-find").hidden = true;
    $("mz-body").hidden = false;
    $("mz-paso").innerHTML = historyHtml(p);
    // D94: el aviso de la página Bajo Piura, en la ficha de los lugares de su grupo; al cambiar de lugar, plegado otra vez
    // (la ficha es una sola plantilla: si no, quedaba abierto en el lugar siguiente).
    const timing = $("mz-timing");
    if (timing) {
      timing.hidden = !inGroup(p, "bajo-piura");
      const fold = timing.querySelector && timing.querySelector("details");
      if (fold && mz.timingFor !== p.id) fold.open = false;
      mz.timingFor = p.id;
    }
    if (!mz.daysAsked) mzLoadDays();
    if (!mz.ravinesAsked) mzLoadRavines();
    $("mz-7d").innerHTML = weekHtml(p, mz.days, state.data);
    // D96: sin estación de río de referencia (Paita, Pariñas…), sin la tarjeta del río: la fila del río ya lo dice.
    if ($("mz-rio-card")) $("mz-rio-card").hidden = !p.river_station;
    const data = state.data;
    if (data) {
      const by = byCode(data);
      $("mz-verdict").innerHTML = placeVerdict(p, data);
      $("mz-sema").innerHTML = semaphoreHtml(p, data, by);
      $("mz-sema").hidden = false;
      const todo = actionsNowHtml(placeActions(p, data, by), data);
      $("mz-todo").innerHTML = todo;
      $("mz-todo").hidden = !todo;
      drawRiverChart(p, data);
      $("mz-aviso").innerHTML = warningStripHtml(p, data);
      const rain = yesterdayHtml(p, data);
      $("h-mz-ayer").textContent = rain.title;
      $("mz-ayer").innerHTML = rain.html;
      // El mensaje se arma al tocar WhatsApp o «Copiar texto» y al abrir «Ver el mensaje» (placeShareNow): con el dato
      // viejo, las horas son las de ese momento. Los tres dan el mismo texto.
      const share = () => placeShareNow(p, state.data);
      $("mz-wa-text").innerHTML = shareHtml(share());
      $("mz-wa-fold").ontoggle = () => { if ($("mz-wa-fold").open && state.data) $("mz-wa-text").innerHTML = shareHtml(share()); };
      bindShare($("contenido"), share);
      $("mz-actions").hidden = false;
      mzMap(p, data, by);
    } else {
      $("mz-verdict").textContent = mz.failed ? "No se pudieron cargar los datos de la última hora." : "Cargando los datos de la última hora…";
      const wait = `<p class="muted">${mz.failed ? "Sin datos." : "Cargando…"}</p>`;
      $("mz-sema").innerHTML = "";
      $("mz-sema").hidden = true;
      $("mz-todo").hidden = true;
      for (const el of ["mz-rio", "mz-aviso", "mz-ayer"]) $(el).innerHTML = wait;
      $("mz-actions").hidden = true;
      mzMap(p, { stations: [] }, {});
    }
    $("mz-verdict").hidden = false;
  }
  if (focus) {
    $("mz-name").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

// D76 (auditoría C): el aviso de estaciones sin dato, debajo del veredicto, solo con la estación del lugar y las de aguas
// arriba. D80: en el tablero (sin lugar), ninguna: cada lugar de la lista ya dice la hora de su estación. D96 (a pedido de
// Luis, 26-dic-2026): sin las que SENAMHI retiró (isGone, D84: Tambogrande), que la fila del río ya dice con su motivo
// («Ahora:» o «Aguas arriba:»); en las demás páginas, el aviso no cambia.
function mzStaleScope(p, data = null) {
  const box = $("stale-st");
  if (!box) return;
  const by = data ? byCode(data) : {};
  const codes = p ? [p.river_station, ...(p.upstream || [])].filter((c) => c && !(by[c] && isGone(by[c], data))) : [];
  // Un lugar sin estación, el tablero o solo estaciones retiradas: ninguna («-» no es el código de ninguna).
  box.dataset.stations = codes.join(" ") || "-";
}

// Sin datos ni copia guardada: la línea de la hora queda vacía y el recuadro de arriba lo dice (como app.js).
function mzFailed() {
  mz.failed = true;
  document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = ""; });
  $("stale").hidden = false;
  $("stale").innerHTML = `${icon("circle-alert")}<span>No se pudieron cargar los datos. Revise su conexión y vuelva a intentar. Mientras tanto, consulte el <a href="${SENAMHI_URL}" rel="noopener">Observatorio SENAMHI</a>.</span>`;
  mzDraw(false);
}

// Botones de grupo y de provincia, una sola vez: al redibujar solo cambia aria-pressed y el foco se queda en el botón.
// D94: primero los grupos («Bajo Piura»), después «Todas» y las provincias. Un grupo y una provincia no van juntos. El
// grupo cambia la dirección sin hashchange (replaceState): el foco no salta al título y «Atrás», desde una ficha, vuelve
// al grupo.
$("mz-provs").innerHTML = Object.entries(MZ_GROUPS).map(([id, g]) => `<button type="button" class="mz-prov" data-group="${esc(id)}" aria-pressed="${id === board.group}">${esc(g.name)}</button>`).join("")
  + ["", ...provinces()].map((v) => `<button type="button" class="mz-prov" data-prov="${esc(v)}" aria-pressed="${!board.group && v === board.prov}">${v ? esc(v) : "Todas"}</button>`).join("");
$("mz-provs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-group], [data-prov]");
  if (!b) return;
  board.group = b.dataset.group || "";
  board.prov = b.dataset.prov || "";
  try { history.replaceState(null, "", `${location.pathname}${location.search}${board.group ? `#grupo=${board.group}` : ""}`); } catch (_) { /* la dirección queda igual */ }
  drawBoard(state.data);
});
$("mz-locate").addEventListener("click", locateMe);
// «Cambiar» (D97): se olvida la ubicación y vuelve el tablero, con el foco en el buscador.
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-mz-relocate]")) return;
  e.preventDefault();
  mz.here = null;
  location.hash = "";
  setTimeout(() => $("mz-q").focus(), 0);
});
$("mz-q").addEventListener("input", () => {
  board.text = $("mz-q").value;
  drawBoard(state.data);
});
// Enter (o «Ir» en el teclado del celular) abre el lugar más parecido a lo escrito en la provincia elegida (bestMatch).
$("mz-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const best = bestMatch();
  if (best) location.hash = `lugar=${best.id}`;
});
// El gráfico del río se dibuja al ancho de su recuadro: al cambiar el ancho, de nuevo.
let resizing = false;
addEventListener("resize", () => {
  if (resizing) return;
  resizing = true;
  requestAnimationFrame(() => {
    resizing = false;
    const { place } = placeOfHash();
    if (place && state.data) drawRiverChart(place, state.data);
  });
});

document.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = "Cargando datos…"; });
setupInfo($("contenido"));
mzDraw(false);
mzLoadGeo();
// En la computadora, la columna más corta (qué pasó aquí o el mapa con el mensaje) acompaña el desplazamiento.
stickShorter($("mz-cards"), $("mz-side"));
addEventListener("hashchange", () => mzDraw(true));
// tick: con los mismos datos, al pasar la medianoche o la hora de un aviso, «hoy» y lo vigente cambian.
startData({ render: (data, fromCache) => { renderHeader(data, fromCache); mzDraw(false); }, failed: mzFailed, tick: () => mzDraw(false) });
