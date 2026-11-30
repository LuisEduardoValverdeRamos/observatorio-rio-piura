# Cómo publicar el observatorio (GitHub Pages)

Estado al 30-nov-2026: publicado en https://luiseduardovalverderamos.github.io/observatorio-rio-piura/ (repositorio público `LuisEduardoValverdeRamos/observatorio-rio-piura`). SENAMHI no responde desde los servidores de GitHub, así que rige el plan B descrito abajo: los datos se suben desde un equipo en el Perú con `pipeline/actualizar_local.ps1` y Actions solo publica (D43). Los pasos que siguen quedan como registro de cómo se hizo.

## Antes de publicar, decidir

1. **Nombre del repositorio.** Propuesta: `observatorio-rio-piura`. Define la URL: `https://luiseduardovalverderamos.github.io/observatorio-rio-piura/`. Si se elige otro nombre, cambiar también `REPO_URL` en `pipeline/settings.py` (o definir la variable `OBSERVATORIO_REPO_URL`) y el enlace del pie en `site/index.html`.
2. **Público o privado.** GitHub Pages gratis exige un repositorio público. Con un repositorio privado, el cron de Actions igual puede archivar datos, pero sin sitio público.
3. **Contacto del User-Agent** (§12 de CLAUDE.md). Si se define un correo, se guarda como variable del repositorio `OBSERVATORIO_CONTACT`; si no, se usa la URL del repositorio.

## Pasos (desde la raíz del proyecto, en Git Bash)

```bash
cd /c/60_Observatorio_Rio_Piura

# 1. Crear el repositorio y subir main
gh repo create LuisEduardoValverdeRamos/observatorio-rio-piura --public \
  --description "Caudal de los ríos Piura y Chira en tiempo casi real, con los umbrales oficiales de SENAMHI y lo que significa para el Bajo Piura. No es fuente de alerta oficial." \
  --source . --remote origin --push

# 2. Activar GitHub Pages con despliegue desde Actions
gh api -X POST repos/LuisEduardoValverdeRamos/observatorio-rio-piura/pages -f build_type=workflow

# 3. Variables del repositorio (la URL pública aparece en el boletín y en la vista previa de WhatsApp)
gh variable set OBSERVATORIO_PUBLIC_URL --body "https://luiseduardovalverderamos.github.io/observatorio-rio-piura/" \
  --repo LuisEduardoValverdeRamos/observatorio-rio-piura
# opcional: gh variable set OBSERVATORIO_CONTACT --body "correo@ejemplo.pe" --repo ...

# 4. Primera corrida manual, sin esperar al cron del minuto 20
gh workflow run fetch.yml --repo LuisEduardoValverdeRamos/observatorio-rio-piura
gh run watch --repo LuisEduardoValverdeRamos/observatorio-rio-piura
```

## Qué verificar después de la primera corrida

- **Que SENAMHI responda desde los servidores de GitHub.** Es el riesgo principal y no se probó. En el log del paso "Consultar fuentes y generar data/" deben aparecer las líneas `senamhi_api_hydrogram: OK 14/14`. Si todas las fuentes dicen `FALLO`, es probable que SENAMHI bloquee las IP de fuera del Perú. En ese caso, el plan B es correr el pipeline desde un equipo en el Perú (el laptop o un VPS), con el mismo código:
  ```bash
  python pipeline/run.py && git add data && git commit -m "Actualizar datos" && git push
  ```
  y dejar en Actions solo el despliegue. El script `pipeline/actualizar_local.ps1` hace esos pasos y trae, en sus comentarios, cómo programarlo cada hora con el Programador de tareas de Windows. En ese caso, quitar el `schedule` de `fetch.yml` y dejar solo el despliegue, para que el laptop y Actions no escriban `data/` a la vez.
- Que el sitio cargue en la URL pública y que el boletín (`data/boletin.txt`) diga "Más: {URL pública}".
- Que el commit horario del bot no choque con commits hechos desde el laptop. Regla de CLAUDE.md §11: después de publicar, no commitear `data/` desde el laptop. Para traer los datos del bot: `git pull --rebase`.

## Migración futura (§7)

El sitio es estático: `python pipeline/build_site.py --out dist` arma la carpeta completa. Cualquier hosting estático (Cloudflare Pages, Netlify, Vercel o un VPS con nginx) sirve `dist/` sin cambios de código.
