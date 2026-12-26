// Disparador de los flujos de GitHub (D102). Los horarios de GitHub Actions casi no corren en este repositorio («Vigilar el
// sitio», cada hora en el minuto 50, corrió 52 veces en 15,5 días; «Actualizar datos» no corrió ninguna vez en su primera
// tarde): los temporizadores de Cloudflare sí son puntuales. Cada hora, en el minuto 20, lanza «Actualizar datos» y, en el
// 50, «Vigilar el sitio», con workflow_dispatch sobre main. El token (secreto GITHUB_TOKEN, de permisos finos: solo este
// repositorio, «Actions» en lectura y escritura) va solo como secreto del Worker. Sin dirección pública (workers_dev =
// false) y sin manejador HTTP: nada de afuera puede lanzar un flujo por aquí. Si GitHub no responde 2xx, lanza un error con
// el código de estado (nunca el token) y la corrida queda fallida en Cloudflare.

export const REPO = "LuisEduardoValverdeRamos/observatorio-rio-piura";
export const RAMA = "main";
// Temporizador (como en wrangler.toml) → flujo.
export const FLUJOS = {
  "20 * * * *": "actualizar.yml",
  "50 * * * *": "vigilancia.yml",
};

export async function lanzar(flujo, token, pedir = fetch) {
  const url = `https://api.github.com/repos/${REPO}/actions/workflows/${flujo}/dispatches`;
  const res = await pedir(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "observatorio-rio-piura-disparador",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ ref: RAMA }),
  });
  if (res.status < 200 || res.status > 299) {
    await res.body?.cancel();
    throw new Error(`GitHub respondió ${res.status} al lanzar ${flujo}`);
  }
  return res.status;
}

export default {
  async scheduled(controller, env) {
    const flujo = FLUJOS[controller.cron];
    if (!flujo) throw new Error(`Temporizador sin flujo: ${controller.cron}`);
    if (!env.GITHUB_TOKEN) throw new Error("Falta el secreto GITHUB_TOKEN");
    await lanzar(flujo, env.GITHUB_TOKEN);
  },
};
