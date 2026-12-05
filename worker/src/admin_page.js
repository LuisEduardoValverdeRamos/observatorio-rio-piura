// Página de moderación (/admin): HTML, CSS y JavaScript sin dependencias. La página no trae datos;
// los pide a la API con la clave que Luis escribe una vez por sesión. Todo lo que escribió la persona
// se muestra como texto (textContent), nunca como HTML.

import { DISTRITOS, PROFUNDIDADES, TENDENCIAS, TIPOS } from "./listas.js";

export const ADMIN_HTML = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Moderación de reportes · Observatorio Río Piura</title>
<link rel="stylesheet" href="/admin/admin.css">
<script src="/admin/admin.js" defer></script>
</head>
<body>
<header class="top"><div class="wrap"><strong>Observatorio Río Piura</strong> · Moderación de reportes</div></header>
<main class="wrap">
  <section id="login">
    <h1>Entrar</h1>
    <form id="login-form">
      <label for="token">Clave de administración</label>
      <input id="token" type="password" autocomplete="current-password" required>
      <button type="submit" class="principal">Entrar</button>
      <p id="login-msg" class="msg err" role="alert"></p>
      <p class="small">Es la clave que guardó como ADMIN_TOKEN. Se pide una vez por pestaña y queda guardada mientras la pestaña esté abierta. Al terminar, use «Salir»: en Android, cerrar el navegador no siempre cierra la pestaña.</p>
    </form>
  </section>

  <section id="app" hidden>
    <nav class="tabs" aria-label="Listas">
      <button type="button" data-ver="recibido" aria-pressed="true">Por revisar (<span id="n-pendientes">0</span>)</button>
      <button type="button" data-ver="publicos" aria-pressed="false">Publicados</button>
      <button type="button" data-ver="descartado" aria-pressed="false">Descartados</button>
      <button type="button" data-ver="borrar" aria-pressed="false">Borrar</button>
    </nav>
    <p id="mensaje" class="msg" role="status" aria-live="polite"></p>

    <details id="ayuda" class="ayuda" open>
      <summary>Antes de publicar, revise</summary>
      <ol>
        <li>Que se entienda qué pasó.</li>
        <li>Que el lugar exista (abra el mapa si hay ubicación).</li>
        <li>Que coincida con la lluvia, el caudal o con otros reportes cercanos.</li>
        <li>Que no tenga datos personales: nombres, teléfonos, números de casa, placas. Corrija el lugar y el texto que se publican.</li>
        <li>Que no repita otro reporte.</li>
      </ol>
      <p class="small">Si en la celda de 550 m hay una sola casa, desmarque «Publicar la ubicación aproximada» y deje solo el caserío. La foto se aprueba o se rechaza aparte: si se ve una cara, un niño o una placa, rechácela; el reporte puede salir sin ella.</p>
    </details>

    <div id="lista"></div>

    <section id="borrar" hidden>
      <h2>Borrar un reporte</h2>
      <p>Si alguien pide que se borre su reporte, pídale el código que recibió al enviarlo (por ejemplo, R-7K2Q4M). Se borran el reporte y su foto; si estaba publicado, sale del sitio y del archivo abierto en la siguiente actualización.</p>
      <form id="borrar-uno">
        <label for="codigo">Código del reporte</label>
        <input id="codigo" autocomplete="off" autocapitalize="characters" required>
        <button type="submit">Borrar este reporte</button>
      </form>
      <h2>Borrar todos los datos crudos</h2>
      <p>Borra todos los reportes, todas las fotos guardadas aquí y los registros de envíos. Lo ya publicado queda en el archivo abierto del repositorio. Se hace en la fecha anunciada en el consentimiento (FECHA_BORRADO); ese día el Worker lo hace solo. No se puede deshacer.</p>
      <form id="borrar-todo">
        <label for="frase">Para confirmar, escriba BORRAR TODO</label>
        <input id="frase" autocomplete="off" required>
        <button type="submit">Borrar todo</button>
      </form>
    </section>

    <p class="pie"><button type="button" id="recargar">Volver a cargar</button> <button type="button" id="salir">Salir</button></p>
  </section>
</main>
</body>
</html>
`;

export const ADMIN_CSS = `:root { --bg: #fff; --band: #f2f5f7; --ink: #13202b; --muted: #5a6772; --line: #c6cfd7; --action: #0f2e44; --action-ink: #fff; --link: #0f5fa6; --focus: #ffdd00; color-scheme: light; }
@media (prefers-color-scheme: dark) { :root { --bg: #0f1519; --band: #151d23; --ink: #e9eef2; --muted: #97a3ad; --line: #36434d; --action: #b6dafa; --action-ink: #0b2233; --link: #86bff0; color-scheme: dark; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 Roboto, "Helvetica Neue", Arial, sans-serif; }
.wrap { max-width: 760px; margin: 0 auto; padding: 0 16px; }
.top { background: #0f2e44; color: #fff; padding: 12px 0; }
h1 { font-size: 1.5rem; margin: 20px 0 12px; }
h2 { font-size: 1.2rem; margin: 28px 0 10px; }
h3 { font-size: 1.05rem; margin: 0 0 8px; }
a { color: var(--link); }
label { display: block; font-weight: 700; margin: 12px 0 4px; }
input[type=text], input[type=password], input:not([type]), textarea { width: 100%; font: inherit; padding: 8px; border: 2px solid var(--ink); border-radius: 0; background: var(--bg); color: var(--ink); }
input[type=checkbox] { width: 22px; height: 22px; vertical-align: middle; margin-right: 8px; }
.check { display: flex; align-items: center; font-weight: 400; }
button { font: inherit; min-height: 44px; padding: 8px 14px; margin: 8px 8px 0 0; border: 2px solid var(--ink); border-radius: 0; background: var(--bg); color: var(--ink); cursor: pointer; }
button.principal { background: var(--action); border-color: var(--action); color: var(--action-ink); font-weight: 700; }
button:disabled { opacity: .5; cursor: wait; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 0; box-shadow: 0 4px 0 var(--ink); }
.tabs { display: flex; flex-wrap: wrap; gap: 0; margin: 16px 0 8px; }
.tabs button { margin: 0 -2px 0 0; }
.tabs button[aria-pressed=true] { background: var(--action); border-color: var(--action); color: var(--action-ink); font-weight: 700; }
.msg { min-height: 1.5em; margin: 8px 0; }
.msg.err { font-weight: 700; border-left: 6px solid var(--ink); padding-left: 10px; }
.msg:empty { border: 0; }
.ayuda { background: var(--band); padding: 4px 14px; margin: 8px 0 16px; }
.ayuda summary { font-weight: 700; cursor: pointer; padding: 8px 0; }
.card { border: 1px solid var(--line); border-left: 6px solid var(--line); padding: 14px; margin: 0 0 16px; }
.card.publicado, .card.confirmado { border-left-color: var(--action); }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 0 0 10px; }
dt { color: var(--muted); }
dd { margin: 0; overflow-wrap: anywhere; }
@media (max-width: 520px) { dl { grid-template-columns: 1fr; } dd { margin-bottom: 6px; } }
.foto { background: var(--band); padding: 10px; margin: 10px 0; }
.foto img { display: block; max-width: 100%; max-height: 60vh; margin: 8px 0; }
.publico { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 4px; }
.small { font-size: .88rem; color: var(--muted); }
.strong { font-weight: 700; }
.muted { color: var(--muted); }
.pie { margin: 28px 0; }
[hidden] { display: none !important; }
`;

// Se sirve como texto: la función no usa nada de fuera, solo las listas que recibe.
function adminApp(L) {
  "use strict";
  const KEY = "obs-admin-token";
  const ESTADO = { recibido: "Por revisar", publicado: "Publicado", confirmado: "Publicado y confirmado por una autoridad", descartado: "Descartado" };
  const $ = (sel) => document.querySelector(sel);
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
    return el;
  };
  const fmt = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const when = (iso) => (iso ? fmt.format(new Date(iso)).replace(/\./g, "") : "—");
  const ago = (iso) => {
    const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (minutes < 60) return `hace ${minutes} min`;
    if (minutes < 2880) return `hace ${Math.round(minutes / 60)} h`;
    return `hace ${Math.round(minutes / 1440)} días`;
  };
  const coord = (v) => v.toFixed(3).replace(".", ",");

  let token = null;
  let view = "recibido";
  try { token = sessionStorage.getItem(KEY); } catch (e) { token = null; }

  function say(text, isError) {
    const el = $("#mensaje");
    el.textContent = text || "";
    el.className = isError ? "msg err" : "msg";
  }

  function logout(message) {
    token = null;
    try { sessionStorage.removeItem(KEY); } catch (e) { /* sin almacenamiento: no hay nada que borrar */ }
    $("#app").hidden = true;
    $("#login").hidden = false;
    $("#login-msg").textContent = message || "";
    $("#token").value = "";
    $("#token").focus();
  }

  async function api(path, options) {
    const opts = options || {};
    const headers = { authorization: `Bearer ${token}` };
    if (opts.body) headers["content-type"] = "application/json";
    const res = await fetch(`/admin/api${path}`, { ...opts, headers });
    if (res.status === 401) {
      logout("La clave no es correcta.");
      throw new Error("Clave incorrecta.");
    }
    return res;
  }

  async function apiJson(path, options) {
    const res = await api(path, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.mensaje || `Error ${res.status}.`);
    return data;
  }

  async function load() {
    const borrar = view === "borrar";
    $("#borrar").hidden = !borrar;
    $("#lista").hidden = borrar;
    $("#ayuda").hidden = view !== "recibido";
    for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-pressed", String(b.dataset.ver === view));
    say("Cargando…");
    try {
      const data = await apiJson(`/reportes?ver=${borrar ? "recibido" : view}`);
      $("#n-pendientes").textContent = data.por_revisar;
      if (!borrar) {
        const list = $("#lista");
        releasePhotos();
        list.replaceChildren();
        if (!data.reportes.length) list.append(h("p", { class: "muted" }, view === "recibido" ? "No hay reportes por revisar." : "No hay reportes en esta lista."));
        for (const r of data.reportes) list.append(card(r));
      }
      say(borrar ? "" : `Lista cargada a las ${when(new Date().toISOString()).split(" ").pop()}.`);
    } catch (err) {
      if (token) say(`No se pudo cargar: ${err.message}`, true);
    }
  }

  // Antes de dejar algo publicado: si el lugar o el texto tienen números de 3 cifras o más o una
  // arroba, se pregunta. Puede ser un número de casa, un teléfono o un correo.
  function looksPersonal(body) {
    const checks = [["lugar", body.lugar_publico], ["texto", body.nota_publica]];
    for (const [name, value] of checks) {
      const text = String(value || "");
      if (/\d{3,}/.test(text)) return `El ${name} tiene números: ¿es un número de casa o un teléfono?`;
      if (text.includes("@")) return `El ${name} tiene una arroba: ¿es un correo?`;
    }
    return "";
  }

  async function act(r, body, done) {
    const doubt = ["publicar", "guardar", "confirmar"].includes(body.accion) ? looksPersonal(body) : "";
    if (doubt && !confirm(`${doubt}\n\nSi es así, corríjalo antes de publicar. ¿Publicar igual?`)) return;
    try {
      await apiJson(`/reportes/${encodeURIComponent(r.codigo)}`, { method: "POST", body: JSON.stringify(body) });
      await load();
      say(done);
    } catch (err) {
      say(`${r.codigo}: ${err.message}`, true);
    }
  }

  async function photo(r, accion) {
    try {
      await apiJson(`/reportes/${encodeURIComponent(r.codigo)}/foto`, { method: "POST", body: JSON.stringify({ accion }) });
      await load();
      say(accion === "aprobar" ? `Foto de ${r.codigo} aprobada.` : `Foto de ${r.codigo} rechazada y borrada.`);
    } catch (err) {
      say(`${r.codigo}: ${err.message}`, true);
    }
  }

  const button = (text, onclick, principal) => h("button", { type: "button", class: principal ? "principal" : null, onclick }, text);

  // Las fotos se piden con la clave, así que se muestran como blob. Se piden solo cuando la tarjeta
  // aparece en pantalla (no las 200 de una vez) y se liberan al volver a cargar la lista.
  let blobUrls = [];
  const observer = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.loadPhoto();
      }
    }, { rootMargin: "600px" }) // una pantalla antes de llegar, para que en 3G ya esté cargando
    : null;

  function releasePhotos() {
    if (observer) observer.disconnect();
    for (const url of blobUrls) URL.revokeObjectURL(url);
    blobUrls = [];
  }

  function photoBlock(r) {
    const labels = { pendiente: "Foto por revisar", aprobada: "Foto aprobada: se publica con el reporte", rechazada: "Foto rechazada y borrada" };
    const box = h("div", { class: "foto" }, h("p", { class: "strong" }, labels[r.foto_estado]));
    if (r.foto_estado === "pendiente" || r.foto_estado === "aprobada") {
      const img = h("img", { alt: `Foto enviada con el reporte ${r.codigo}` });
      box.append(img);
      img.loadPhoto = () => api(`/reportes/${encodeURIComponent(r.codigo)}/foto`)
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          blobUrls.push(url);
          img.src = url;
        })
        .catch(() => { img.alt = "No se pudo cargar la foto."; });
      if (observer) observer.observe(img);
      else img.loadPhoto();
      box.append(h("p", { class: "small" }, "Rechácela si se ve una cara, un niño, una placa o algo que identifique una casa. Al rechazarla se borra."));
      if (r.foto_estado === "pendiente") box.append(button("Aprobar foto", () => photo(r, "aprobar"), true));
      box.append(button("Rechazar foto", () => {
        if (confirm("La foto se borra y no se puede recuperar. ¿Rechazarla?")) photo(r, "rechazar");
      }));
    }
    return box;
  }

  function card(r) {
    const art = h("article", { class: `card ${r.estado}` });
    art.append(h("h3", null, `${r.codigo} · ${L.TIPOS[r.tipo] || r.tipo}`));
    const dl = h("dl");
    const row = (term, value) => { if (value) dl.append(h("dt", null, term), h("dd", null, value)); };
    row("Estado", ESTADO[r.estado]);
    row("Recibido", `${when(r.recibido_en)} (${ago(r.recibido_en)})`);
    row("Lo vio", when(r.visto_en));
    row("Agua", [L.PROFUNDIDADES[r.profundidad], L.TENDENCIAS[r.tendencia]].filter(Boolean).join(" · "));
    row("Distrito", L.DISTRITOS[r.distrito] || r.distrito);
    row("Lugar, como lo escribió", r.lugar);
    row("Texto, como lo escribió", r.detalle);
    if (r.lat !== null && r.lon !== null) {
      const map = `https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=16/${r.lat}/${r.lon}`;
      row("Ubicación aproximada", h("span", null, `${coord(r.lat)}; ${coord(r.lon)} · `, h("a", { href: map, target: "_blank", rel: "noopener noreferrer" }, "ver en el mapa")));
    }
    if (r.fuente_oficial_url) row("Fuente oficial", h("a", { href: r.fuente_oficial_url, target: "_blank", rel: "noopener noreferrer" }, r.fuente_oficial_url));
    if (r.publicado_en && r.estado !== "recibido") row("Publicado", when(r.publicado_en));
    art.append(dl);
    if (r.foto_estado !== "ninguna") art.append(photoBlock(r));

    if (r.estado === "descartado") {
      art.append(button("Volver a «Por revisar»", () => act(r, { accion: "volver" }, `${r.codigo} volvió a «Por revisar».`)));
      return art;
    }

    const id = `r${r.id}`;
    const lugar = h("input", { type: "text", id: `${id}-lugar`, maxlength: "120", value: r.lugar_publico || r.lugar });
    const nota = h("textarea", { id: `${id}-nota`, maxlength: "280", rows: "3" });
    nota.value = r.nota_publica || "";
    const ubic = r.lat !== null ? h("input", { type: "checkbox", id: `${id}-ubic`, checked: r.mostrar_ubicacion }) : null;
    const fields = () => ({ lugar_publico: lugar.value, nota_publica: nota.value, mostrar_ubicacion: ubic ? ubic.checked : false });
    const pub = h("div", { class: "publico" },
      h("h3", null, "Lo que se publica"),
      h("label", { for: lugar.id }, "Lugar de referencia"),
      h("p", { class: "small" }, "Quite números de casa, nombres y teléfonos."),
      lugar,
      h("label", { for: nota.id }, "Texto (opcional)"),
      nota,
      r.detalle ? button("Copiar el texto de la persona para corregirlo", () => { nota.value = r.detalle.slice(0, 280); nota.focus(); }) : null,
      ubic ? h("label", { class: "check", for: ubic.id }, ubic, "Publicar la ubicación aproximada (celda de unos 550 m)") : null,
    );
    art.append(pub);

    if (r.estado === "recibido") {
      pub.append(button("Publicar", () => act(r, { accion: "publicar", ...fields() }, `${r.codigo} publicado. Saldrá en el sitio en la siguiente actualización.`), true));
      pub.append(button("Descartar", () => act(r, { accion: "descartar" }, `${r.codigo} descartado.`)));
      return art;
    }

    pub.append(button("Guardar cambios", () => act(r, { accion: "guardar", ...fields() }, `Cambios de ${r.codigo} guardados.`), true));
    if (r.estado === "publicado") {
      const link = h("input", { type: "text", id: `${id}-fuente`, inputmode: "url", placeholder: "https://" });
      const box = h("div", { hidden: true },
        h("label", { for: link.id }, "Enlace a la fuente oficial (INDECI, municipalidad, COER, SENAMHI…)"),
        link,
        button("Guardar confirmación", () => act(r, { accion: "confirmar", fuente_oficial_url: link.value, ...fields() }, `${r.codigo} marcado como confirmado por una autoridad.`), true),
      );
      pub.append(button("Marcar «confirmado por una autoridad»", () => { box.hidden = false; link.focus(); }), box);
    } else {
      pub.append(button("Quitar la confirmación", () => act(r, { accion: "quitar_confirmacion", ...fields() }, `Se quitó la confirmación de ${r.codigo}.`)));
    }
    pub.append(button("Retirar del sitio", () => {
      if (confirm("El reporte deja de verse en el sitio y sale del archivo abierto. ¿Retirarlo?")) act(r, { accion: "descartar" }, `${r.codigo} retirado del sitio.`);
    }));
    return art;
  }

  $("#login-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    token = $("#token").value.trim();
    try { sessionStorage.setItem(KEY, token); } catch (e) { /* sin almacenamiento: se pedirá de nuevo al recargar */ }
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#login-msg").textContent = "";
    load();
  });
  for (const b of document.querySelectorAll(".tabs button")) {
    b.addEventListener("click", () => { view = b.dataset.ver; load(); });
  }
  $("#recargar").addEventListener("click", load);
  $("#salir").addEventListener("click", () => logout("Sesión cerrada."));
  $("#borrar-uno").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const code = $("#codigo").value.trim().toUpperCase();
    if (!confirm(`Se borran el reporte ${code} y su foto. No se puede deshacer. ¿Borrar?`)) return;
    try {
      const data = await apiJson(`/reportes/${encodeURIComponent(code)}`, { method: "DELETE" });
      $("#codigo").value = "";
      say(data.estaba_publicado ? `${code} borrado. Estaba publicado: sale del sitio en la siguiente actualización.` : `${code} borrado.`);
    } catch (err) {
      say(err.message, true);
    }
  });
  $("#borrar-todo").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!confirm("Se borran TODOS los reportes y fotos guardados aquí. No se puede deshacer. ¿Seguir?")) return;
    try {
      const data = await apiJson("/borrar-todo", { method: "POST", body: JSON.stringify({ confirmacion: $("#frase").value.trim() }) });
      $("#frase").value = "";
      say(`Borrados: ${data.reportes} reportes y ${data.fotos} fotos.`);
    } catch (err) {
      say(err.message, true);
    }
  });

  if (token) {
    $("#login").hidden = true;
    $("#app").hidden = false;
    load();
  }
}

export function adminScript() {
  const lists = { TIPOS, PROFUNDIDADES, TENDENCIAS, DISTRITOS };
  return `(${adminApp.toString()})(${JSON.stringify(lists)});\n`;
}
