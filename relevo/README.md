# Relevo hacia la API de SENAMHI

La API de SENAMHI (`servicios.senamhi.gob.pe`) no responde a los servidores de GitHub y sí a Cloudflare. Este Worker,
`relevo-senamhi`, le pide a SENAMHI lo mismo que pediría el pipeline y devuelve el mismo código y el mismo cuerpo. Lo usa
el flujo «Actualizar datos» (`.github/workflows/actualizar.yml`). Decisión: D99 en `docs/decisiones.md`; cómo se
actualiza el sitio, en `docs/publicar.md`. No es el Worker de reportes (`worker/`).

- Solo GET, con la clave en la cabecera `X-Relevo-Clave` (secreto `RELEVO_CLAVE` del Worker). Sin clave o con otra: 403.
- Solo las rutas de la API que usa el pipeline (`RUTAS` en `src/index.js`, sacadas de `pipeline/sources/senamhi_api.py` y
  `pipeline/geo_lluvia.py`): `/api/hydrology/…`, `/api/station/…`, `/api/risks/…` y `/api/meteorology/…`. Otra ruta: 404.
  Si el pipeline usa una ruta nueva, hay que agregarla aquí (una prueba lo comprueba).
- Reenvía el User-Agent del pipeline y espera a SENAMHI hasta 25 s (504 si no responde; 502 si no se puede llegar).
- No guarda ni registra respuestas: los registros de Cloudflare (Workers Logs) van apagados en `wrangler.toml`.

## Desplegar o cambiar la clave

En PowerShell, en esta carpeta, con la sesión de Cloudflare iniciada (`npx wrangler login`):

```
npx wrangler deploy
npx wrangler secret put RELEVO_CLAVE
```

La dirección es `https://relevo-senamhi.<subdominio>.workers.dev`. En el repositorio de GitHub, la dirección y la misma
clave van como secretos (`gh secret set RELEVO_URL`, `gh secret set RELEVO_CLAVE`): nunca en el código.

## Pruebas

```
node --test
```

Sin dependencias: `fetch` se reemplaza en las pruebas. Corren también en «Tests» (job `relevo`).
