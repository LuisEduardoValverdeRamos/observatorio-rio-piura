"use strict";

// Barra superior de todas las páginas: modo claro u oscuro, menú «Más» y guía de uso. No usa datos ni otras
// librerías. La elección del modo se guarda en el teléfono; head.html la aplica antes de pintar la página.
(function () {
  const KEY = "observatorio-piura:tema";
  const root = document.documentElement;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const current = () => root.getAttribute("data-theme") || (dark.matches ? "dark" : "light");

  function paint() {
    const isDark = current() === "dark";
    document.querySelectorAll("[data-theme-toggle]").forEach((b) => {
      b.setAttribute("aria-label", isDark ? "Usar modo claro" : "Usar modo oscuro");
      const text = b.querySelector("[data-theme-text]");
      if (text) text.textContent = isDark ? "Usar modo claro" : "Usar modo oscuro";
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = isDark ? "#131b21" : "#ffffff";
  }

  document.addEventListener("click", (ev) => {
    if (!ev.target.closest("[data-theme-toggle]")) return;
    const next = current() === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem(KEY, next); } catch (_) { /* sin almacenamiento: vale para esta visita */ }
    paint();
    document.dispatchEvent(new CustomEvent("obs:tema"));
  });
  const onSystem = () => { paint(); document.dispatchEvent(new CustomEvent("obs:tema")); };
  if (dark.addEventListener) dark.addEventListener("change", onSystem);

  // Menú «Más»: es un <details>, así que funciona sin JavaScript. Aquí se cierra con Escape, al tocar
  // fuera y al elegir una sección.
  const menu = document.getElementById("menu");
  if (menu) {
    window.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape" || !menu.open) return;
      menu.open = false;
      menu.querySelector("summary").focus();
      ev.stopPropagation();
    }, true);
    document.addEventListener("click", (ev) => {
      if (menu.open && !menu.contains(ev.target)) menu.open = false;
    });
    menu.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) menu.open = false;
    });
  }

  // D81: «Mi zona» recuerda el lugar. Con uno guardado (rememberZone, mi-zona.js), los enlaces a Mi zona (la barra, el
  // menú, la portada, el pie) llevan a su ficha (mi-zona.html#lugar=…) y no a la lista de los 38 lugares, que queda a un
  // toque («Todos los lugares»). Al tocarlos se vuelven a armar: el lugar pudo cambiar en esta misma página o en otra
  // pestaña. En la portada, el acceso dice el nombre del lugar.
  const savedZone = () => {
    try {
      const z = JSON.parse(localStorage.getItem("observatorio-piura:mi-zona") || "null");
      return z && /^[\w-]+$/.test(z.lugar || "") ? z : null;
    } catch (_) { return null; /* sin almacenamiento */ }
  };
  const zoneLinks = [...document.querySelectorAll('a[href="mi-zona.html"]')];
  const pointZone = () => {
    const z = savedZone();
    zoneLinks.forEach((a) => { a.href = z ? `mi-zona.html#lugar=${z.lugar}` : "mi-zona.html"; });
    return z;
  };
  const saved = pointZone();
  zoneLinks.forEach((a) => a.addEventListener("click", pointZone));
  const title = document.querySelector(".hl-mz-title");
  if (title && saved && typeof saved.nombre === "string" && saved.nombre) title.textContent = `¿Cómo está ${saved.nombre}?`;

  // Portada: la línea de la hora bajo la barra guarda su alto desde el principio (style.css), pero puede
  // crecer (una fuente que no respondió, la copia del teléfono). Entonces el mapa y la hoja inferior se
  // vuelven a medir con el evento resize, como al girar el teléfono.
  const bar = document.querySelector(".app-page .topbar");
  if (bar && window.ResizeObserver) {
    let height = 0;
    new ResizeObserver(() => {
      const now = bar.offsetHeight;
      if (height && now !== height) window.dispatchEvent(new Event("resize"));
      height = now;
    }).observe(bar);
  }

  // Guía de uso: tres pantallas en un <dialog> (header.html). Solo la abre el botón «?», en cualquier página; no se
  // abre sola, tampoco en la primera visita (D76, auditoría del 20-dic). Se cierra con Listo, Saltar, Escape o tocando
  // fuera.
  const guide = document.getElementById("guide");
  if (guide && guide.showModal) {
    const pages = [...guide.querySelectorAll(".guide-page")];
    const dots = [...guide.querySelectorAll(".guide-dots span")];
    const back = guide.querySelector("[data-guide-back]");
    const next = guide.querySelector("[data-guide-next]");
    const done = guide.querySelector("[data-guide-done]");
    const skip = guide.querySelector(".guide-skip");
    let step = 0;
    let opener = null;

    const show = (i) => {
      step = i;
      const last = i === pages.length - 1;
      pages.forEach((p, k) => { p.hidden = k !== i; });
      dots.forEach((d, k) => d.classList.toggle("on", k === i));
      document.getElementById("guide-count").textContent = `${i + 1} de ${pages.length}`;
      back.hidden = i === 0;
      next.hidden = last;
      done.hidden = !last;
      skip.hidden = last;
      // El foco va al título de la pantalla: el lector de pantalla la lee desde el principio.
      pages[i].querySelector("h2").focus();
    };
    const open = (from) => {
      opener = from;
      guide.showModal();
      show(0);
    };
    const close = () => { if (guide.open) guide.close(); };

    guide.addEventListener("close", () => {
      // El navegador devuelve el foco al botón «?»; se asegura por si no lo hace. Si el botón ya no está, el foco va
      // al comienzo del contenido.
      const to = opener && document.contains(opener) ? opener : document.getElementById("contenido");
      if (to) to.focus();
      opener = null;
    });
    // Escape cierra solo la guía: no llega a la portada, que con Escape cierra la estación abierta.
    guide.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      close();
    });
    guide.addEventListener("click", (ev) => {
      if (ev.target === guide) close();  // toque fuera del recuadro, sobre el fondo oscuro
      else if (ev.target.closest("[data-guide-close]")) close();
      else if (ev.target.closest("[data-guide-next]")) show(Math.min(step + 1, pages.length - 1));
      else if (ev.target.closest("[data-guide-back]")) show(Math.max(step - 1, 0));
    });
    document.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-guide-open]");
      if (!btn) return;
      // Desde el menú «Más» (D81): el menú se cierra y, al cerrar la guía, el foco vuelve a su botón.
      const inMenu = btn.closest("details.menu");
      if (inMenu) inMenu.open = false;
      const focusTo = inMenu ? inMenu.querySelector("summary") : btn;
      open(focusTo);
    });
  } else {
    // Un navegador sin <dialog> no puede mostrar la guía: el botón no aparece.
    document.querySelectorAll("[data-guide-open]").forEach((b) => { b.hidden = true; });
  }

  // Copia para abrir el sitio sin conexión (sw.js, red primero; cómo desactivarlo está en sw.js). Se registra al
  // terminar de cargar la página, para no competir con ella. Al service worker que controla la página se le pasa
  // lo que la página ya bajó, y otra vez cuando lo reemplaza uno nuevo (primera visita o versión nueva del sitio,
  // que empieza con sus copias vacías): así la página que se está viendo queda guardada. Sin service worker
  // (navegador viejo, http) el sitio funciona igual.
  if ("serviceWorker" in navigator) {
    const save = () => {
      const sw = navigator.serviceWorker.controller;
      const urls = [location.href.split("#")[0], ...performance.getEntriesByType("resource").map((e) => e.name)];
      if (sw) sw.postMessage({ type: "guardar", urls });
    };
    navigator.serviceWorker.addEventListener("controllerchange", save);
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").then(save).catch(() => { /* sin copia: la página sigue igual */ });
    });
  }
  paint();
})();
