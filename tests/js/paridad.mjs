// Ayudante de tests/test_paridad_js.py (no es un test de node): lee por la entrada estándar casos con un latest.json
// y una hora del reloj, y devuelve por la salida estándar lo que el sitio (site/js/comun.js) dice de cada estación.
// Entrada: { "casos": [{ "data": {...}, "ahora": ms }], "tendencias": [{ "unit": "m", "series_72h": [...] }] }.
import { readFileSync } from "node:fs";
import { cargar } from "./cargar.mjs";

const entrada = JSON.parse(readFileSync(0, "utf8"));
const casos = entrada.casos.map(({ data, ahora }) => {
  const c = cargar({ ahora });
  return JSON.parse(c.with({ data }, `JSON.stringify(data.stations.map((s) => {
    const win = travelWindow(s);
    return {
      code: s.code,
      label: stateOf(s, data).label,
      tone: toneOf(s, data),
      old: isOldAlert(s, data),
      expired: isExpiredAlert(s, data),
      window: win ? [win.from, win.to] : null,
      trend: lastTrend(s),
      arrival: !isLive(s, data) && arrival(s, data).moving,
    };
  }))`));
});
const c = cargar();
const tendencias = (entrada.tendencias || []).map((s) => c.with({ s }, "lastTrend(s)"));
process.stdout.write(JSON.stringify({ casos, tendencias }));
