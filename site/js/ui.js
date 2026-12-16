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

  // Guía de uso: tres pantallas en un <dialog> (header.html). Se abre sola solo en la primera visita a la
  // portada, y no si se llega a una estación con un enlace (#estacion=…): esa persona vino a ver un dato. El
  // botón «?» la abre en cualquier página. Al cerrarla (Listo, Saltar, Escape, tocar fuera o seguir uno de sus
  // enlaces) no vuelve a abrirse sola. Se recuerda en el teléfono (localStorage); si no se puede, en la
  // sesión (sessionStorage); sin ninguno de los dos no se abre sola, para no aparecer en cada carga.
  const guide = document.getElementById("guide");
  if (guide && guide.showModal) {
    const GUIDE_KEY = "observatorio-piura:guia";
    const pages = [...guide.querySelectorAll(".guide-page")];
    const dots = [...guide.querySelectorAll(".guide-dots span")];
    const back = guide.querySelector("[data-guide-back]");
    const next = guide.querySelector("[data-guide-next]");
    const done = guide.querySelector("[data-guide-done]");
    const skip = guide.querySelector(".guide-skip");
    let step = 0;
    let opener = null;

    const memory = () => {
      for (const name of ["localStorage", "sessionStorage"]) {
        try {
          const store = window[name];
          if (store.getItem(GUIDE_KEY)) return { store, seen: true };
          store.setItem(GUIDE_KEY + ":prueba", "1");
          store.removeItem(GUIDE_KEY + ":prueba");
          return { store, seen: false };
        } catch (_) { /* este almacenamiento no está disponible: se prueba el siguiente */ }
      }
      return null;
    };
    const remember = () => {
      const m = memory();
      try { if (m) m.store.setItem(GUIDE_KEY, "vista"); } catch (_) { /* no se pudo guardar: vale para esta visita */ }
    };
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
      remember();
      // El navegador devuelve el foco al botón «?»; se asegura por si no lo hace. Si la guía se abrió sola,
      // el foco va al comienzo del contenido (el titular en la portada).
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
      else if (ev.target.closest("a")) remember();
    });
    document.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-guide-open]");
      if (btn) open(btn);
    });

    const stationLink = /^#(estacion=|e-)/.test(location.hash);
    if (document.getElementById("app") && !stationLink) {
      const m = memory();
      if (m && !m.seen) open(null);
    }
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
