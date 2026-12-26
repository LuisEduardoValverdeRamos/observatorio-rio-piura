// Relevo entre GitHub Actions y la API de SENAMHI (D99). La API de SENAMHI (servicios.senamhi.gob.pe) no responde a los
// servidores de GitHub (comprobado el 30-nov y el 26-dic-2026) y sí a Cloudflare: el flujo «Actualizar datos» le pide por
// aquí lo mismo que pediría directo. Solo GET, con la clave (secreto RELEVO_CLAVE) en la cabecera X-Relevo-Clave, y solo
// las rutas que usa el pipeline (RUTAS: pipeline/sources/senamhi_api.py y pipeline/geo_lluvia.py). Pide la misma ruta,
// con su consulta, a servicios.senamhi.gob.pe con TOPE_MS de tope y el User-Agent del pipeline, y devuelve el mismo
// código y el mismo cuerpo. No guarda ni registra nada (los registros de Cloudflare van apagados en wrangler.toml).

export const ORIGEN = "https://servicios.senamhi.gob.pe";
// 50 s: el cliente del pipeline espera hasta 60 s; con 25, una respuesta lenta de SENAMHI daba 504 y contaba para el
// corte por servidor caído (revisión de D99).
export const TOPE_MS = 50000;

// Las rutas de la API de SENAMHI que usa el pipeline. Una nueva en el pipeline necesita su línea aquí (y una prueba).
export const RUTAS = [
  /^\/api\/hydrology\/stations$/, // catálogo de estaciones hidrológicas (product=MONITORING)
  /^\/api\/hydrology\/stations\/[A-Za-z0-9]+\/hydrogram$/, // serie horaria o diaria de una estación
  /^\/api\/risks\/weather-warnings$/, // avisos meteorológicos nacionales
  /^\/api\/risks\/weather-warnings\/\d+$/, // detalle de un aviso
  /^\/api\/risks\/weather-warnings\/by-location$/, // avisos en un punto (lugares de Mi zona)
  /^\/api\/station\/variables\/LLUVIA\/stations$/, // lluvia de la última hora (todas las automáticas)
  /^\/api\/station\/stations\/actives$/, // catálogo de estaciones activas
  /^\/api\/station\/stations\/[A-Za-z0-9._-]+\/time-series$/, // serie de 48 h de una estación automática
  /^\/api\/meteorology\/observations$/, // lluvia diaria por departamento
];

export const permitida = (path) => RUTAS.some((r) => r.test(path));

// Comparación de la clave en tiempo constante.
function igual(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

const texto = (body, status, extra = {}) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...extra } });

export default {
  async fetch(request, env) {
    if (request.method !== "GET") return texto("Solo GET.\n", 405, { Allow: "GET" });
    if (!env.RELEVO_CLAVE || !igual(request.headers.get("X-Relevo-Clave") || "", env.RELEVO_CLAVE)) return texto("Sin permiso.\n", 403);
    const url = new URL(request.url);
    if (!permitida(url.pathname)) return texto("Ruta no permitida.\n", 404);
    try {
      const res = await fetch(ORIGEN + url.pathname + url.search, {
        method: "GET",
        headers: {
          Accept: request.headers.get("Accept") || "application/json",
          // El User-Agent del pipeline («ObservatorioPiura/…»), para que SENAMHI vea quién consulta.
          "User-Agent": request.headers.get("User-Agent") || "ObservatorioPiura (relevo)",
        },
        signal: AbortSignal.timeout(TOPE_MS),
      });
      return new Response(await res.arrayBuffer(), { status: res.status, headers: { "Content-Type": res.headers.get("Content-Type") || "application/octet-stream" } });
    } catch (err) {
      const tope = err && err.name === "TimeoutError";
      return texto(tope ? "SENAMHI no respondió a tiempo.\n" : "No se pudo llegar a SENAMHI.\n", tope ? 504 : 502);
    }
  },
};
