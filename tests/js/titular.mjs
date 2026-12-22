// Ayudante de tests/test_paridad_js.py (no es un test de node): devuelve por la salida estándar el titular de la
// portada (headline en site/js/comun.js) de cada escenario de escenarios-titular.mjs, con su latest.json y la
// hora del reloj, para compararlo con el veredicto del boletín (pipeline/bulletin/text.py). Si recibe la ruta de un
// archivo con casos ({ "casos": [{ "data": {...}, "ahora": ms }] }), devuelve también el titular de cada uno y, desde
// D81, lo que recomiendan ahora. No se lee la entrada estándar: readFileSync(0) falla en Linux (EAGAIN) cuando la
// entrada es grande.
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
const archivo = process.argv[2];
const entrada = archivo ? JSON.parse(readFileSync(archivo, "utf8")).casos : [];
const casos = entrada.map(({ data, ahora }) => titular(data, ahora));
// D81: lo que recomiendan ahora SENAMHI e INDECI (actionsNow), para compararlo con actions_now del boletín.
const acciones = entrada.map(({ data, ahora }) => JSON.parse(cargarPortada({ ahora }).with({ data }, "JSON.stringify(actionsNow(data))")));
process.stdout.write(JSON.stringify({ escenarios, casos, acciones, base: BASE_LLEGADA }));
