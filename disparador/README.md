# Disparador de los flujos de GitHub (D102)

Worker de Cloudflare con dos temporizadores. Cada hora, en el minuto 20, lanza «Actualizar datos»
(`.github/workflows/actualizar.yml`) y, en el minuto 50, «Vigilar el sitio» (`vigilancia.yml`), con `workflow_dispatch`
sobre `main`. Existe porque los horarios de GitHub Actions casi no corren en este repositorio, y los temporizadores de
Cloudflare sí son puntuales. Los horarios de GitHub y la tarea del laptop siguen como respaldo: «Actualizar datos» pone
sus corridas en fila y la segunda se salta por datos recientes.

- Sin dirección pública (`workers_dev = false`, `preview_urls = false`, sin rutas) y sin manejador HTTP: nadie de afuera
  puede lanzar un flujo por aquí.
- El token va solo como secreto del Worker, `GITHUB_TOKEN`. Nunca va en archivos, registros ni commits.
- Si GitHub no responde 2xx, el Worker lanza un error con el código de estado y el flujo, nunca el token. La corrida
  queda fallida en Cloudflare: Workers & Pages → disparador-observatorio → Logs, o Settings → Trigger events.

## El token

Fine-grained personal access token de la cuenta del autor, `observatorio-disparador-actions` (vence el 26-dic-2027):
- solo el repositorio `observatorio-rio-piura`;
- permiso «Actions» en «Read and write» (más «Metadata: Read», que GitHub pone solo);
- vence al año. La fecha queda en `docs/decisiones.md` (D102).

Si se filtrara, se podrían lanzar, cancelar o desactivar flujos de este repositorio, pero no tocar el código, los secretos
ni otros repositorios.

**Cuando vence**, GitHub responde 401. Cada corrida del disparador falla y los datos vuelven a depender del horario de
GitHub y del laptop. GitHub avisa por correo unos días antes. Para renovarlo:
1. Generar uno nuevo con los mismos permisos.
2. Correr `npx --yes wrangler@4 secret put GITHUB_TOKEN` desde esta carpeta y pegarlo cuando lo pida.
3. Anotar la nueva fecha en `docs/decisiones.md`.

## Desplegar y probar

```
cd disparador
npx --yes wrangler@4 deploy
npx --yes wrangler@4 secret put GITHUB_TOKEN   # solo la primera vez y al renovar
node --test
```
