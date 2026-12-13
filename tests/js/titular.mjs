// Ayudante de tests/test_paridad_js.py (no es un test de node): devuelve por la salida estándar el titular de la
// portada (headline en site/js/principal.js) de cada escenario de escenarios-titular.mjs, con su latest.json y la
// hora del reloj, para compararlo con el veredicto del boletín (pipeline/bulletin/text.py). Si recibe casos por la
// entrada estándar ({ "casos": [{ "data": {...}, "ahora": ms }] }), devuelve también el titular de cada uno.
import { readFileSync } from "node:fs";
import { cargarPortada } from "./dom-juguete.mjs";
import { BASE_LLEGADA, ESCENARIOS, T } from "./escenarios-titular.mjs";

const H = 3600e3;
const titular = (data, ahora) => ({ ...cargarPortada({ ahora }).with({ data }, "headline(data)") });

const escenarios = ESCENARIOS.map(([nombre, armar, , horasDespues]) => {
  const data = armar();
  const ahora = horasDespues ? Date.parse(data.generated_at_utc) + horasDespues * H : T;
  return { nombre, data, ahora, titular: titular(data, ahora) };
});
const entrada = process.stdin.isTTY ? "" : readFileSync(0, "utf8");
const casos = entrada.trim() ? JSON.parse(entrada).casos.map(({ data, ahora }) => titular(data, ahora)) : [];
process.stdout.write(JSON.stringify({ escenarios, casos, base: BASE_LLEGADA }));
