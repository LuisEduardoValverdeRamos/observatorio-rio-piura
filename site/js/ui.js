"use strict";

// Barra superior de todas las páginas: modo claro u oscuro y menú «Más». No usa datos ni otras librerías.
// La elección del modo se guarda en el teléfono; head.html la aplica antes de pintar la página.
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
  paint();
})();
