"use strict";

// Barra superior de todas las páginas: modo claro u oscuro, menú «Más», guía de uso y buscador de «Mi zona». No usa
// datos ni otras librerías. La elección del modo se guarda en el teléfono; head.html la aplica antes de pintar la página.

// ---------- Buscador de «Mi zona» (D62) ----------
// El índice va dentro de cada página (#lugares, build_site.py): nombre, alias, distrito, provincia y tipo de cada lugar
// de pipeline/config/places.json. Estas tres funciones no tocan la página (tests/js/buscar.test.mjs).

// Texto para comparar: sin tildes (la ñ cuenta como n), en minúsculas, sin signos y con un solo espacio.
function searchFold(text) {
  return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Lugares que coinciden con lo escrito, del más al menos parecido, como mucho max: primero los que empiezan así (el
// nombre antes que un alias), luego los que tienen una palabra que empieza así, luego los que lo contienen y, al final,
// los centros poblados de un distrito que empieza así (los de Catacaos al escribir «cata»). A igual parecido, los
// distritos antes que los centros poblados y en orden alfabético. Cada resultado: { place, alias }, con el alias que
// coincidió si no fue el nombre (Miguel Checa al escribir «sojo»).
function searchPlaces(index, query, max = 8) {
  const q = searchFold(query);
  if (!q) return [];
  const rank = (p) => {
    let best = null;
    for (const [text, alias] of [[p.name, null], ...(p.aliases || []).map((a) => [a, a])]) {
      const t = searchFold(text);
      const s = t.startsWith(q) ? 0 : ` ${t}`.includes(` ${q}`) ? 2 : t.includes(q) ? 4 : null;
      if (s !== null && (!best || s + (alias ? 1 : 0) < best.score)) best = { score: s + (alias ? 1 : 0), alias };
    }
    if (!best && p.kind !== "distrito" && searchFold(p.district).startsWith(q)) best = { score: 6, alias: null };
    return best;
  };
  const kind = (p) => (p.kind === "distrito" ? 0 : 1);
  return (index || []).map((p) => ({ p, r: rank(p) })).filter((x) => x.r)
    .sort((a, b) => a.r.score - b.r.score || kind(a.p) - kind(b.p) || a.p.name.localeCompare(b.p.name, "es"))
    .slice(0, max).map((x) => ({ place: x.p, alias: x.r.alias }));
}

// «distrito · provincia de Sullana» o «centro poblado · distrito de Catacaos»: lo que distingue a los dos Salitral y
// a los dos Bellavista.
function searchMeta(p) {
  return p.kind === "distrito" ? `distrito · provincia de ${p.province}` : `${p.kind} · distrito de ${p.district}`;
}

// Combobox con lista (WAI-ARIA 1.2): el primer resultado queda elegido; las flechas cambian de resultado, Enter abre el
// elegido, Escape cierra la lista y Tab sale. Lleva a mi-zona.html#lugar={id}; en Mi zona, solo cambia el hash
// (mi-zona.js redibuja con hashchange). Un aviso para lectores de pantalla dice cuántos lugares coinciden.
function setupPlaceSearch() {
  let index = null;
  try { index = JSON.parse(document.getElementById("lugares").textContent); } catch (_) { return; }
  if (!Array.isArray(index)) return;
  const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const districts = index.filter((p) => p.kind === "distrito").length;
  const none = `Sin coincidencias entre los ${index.length} lugares que tiene el observatorio por ahora (${districts} distritos y `
    + `${index.length - districts} centros poblados). Pruebe con el nombre de su distrito.`;
  const hs = document.getElementById("hs"), hsBtn = document.getElementById("hs-btn");
  const setPopup = (open) => {
    if (!hs || !hsBtn) return;
    hs.classList.toggle("open", open);
    hsBtn.setAttribute("aria-expanded", String(open));
  };

  for (const input of document.querySelectorAll("input[data-place-search]")) {
    const list = document.getElementById(input.getAttribute("aria-controls"));
    if (!list) continue;
    const status = document.createElement("p");
    status.className = "sr-only";
    status.setAttribute("role", "status");
    input.parentElement.appendChild(status);
    let items = [], active = -1;
    const optId = (i) => `${list.id}-${i}`;
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    };
    const go = (place) => {
      close();
      input.value = "";
      status.textContent = "";
      if (/(^|\/)mi-zona\.html$/.test(location.pathname)) {
        setPopup(false);
        location.hash = `lugar=${place.id}`;
      } else {
        location.href = `mi-zona.html#lugar=${encodeURIComponent(place.id)}`;
      }
    };
    const paint = () => {
      list.innerHTML = items.length
        ? items.map((x, i) => `<li role="option" id="${optId(i)}" data-i="${i}" aria-selected="${i === active}"><span class="pc-name">${escHtml(x.place.name)}</span>`
          + `<span class="pc-meta">${escHtml(searchMeta(x.place))}${x.alias ? ` · también «${escHtml(x.alias)}»` : ""}</span></li>`).join("")
        : `<li class="pc-none" role="option" aria-disabled="true" id="${optId(0)}">${escHtml(none)}</li>`;
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (active >= 0) {
        input.setAttribute("aria-activedescendant", optId(active));
        const li = document.getElementById(optId(active));
        if (li && li.scrollIntoView) li.scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    };
    const search = () => {
      items = searchPlaces(index, input.value);
      active = items.length ? 0 : -1;
      if (!input.value.trim()) { close(); status.textContent = ""; return; }
      paint();
      status.textContent = items.length ? `${items.length === 1 ? "1 lugar" : `${items.length} lugares`}. Elija con las flechas y Enter.` : "Sin coincidencias.";
    };
    input.addEventListener("input", search);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (list.hidden) { if (input.value.trim()) search(); return; }
        if (!items.length) return;
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        paint();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!items.length && input.value.trim()) items = searchPlaces(index, input.value);
        const x = items[active >= 0 ? active : 0];
        if (x) go(x.place);
      } else if (e.key === "Escape" && !list.hidden) {
        // Cierra solo la lista: no la ventana del buscador ni la estación abierta de la portada.
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Tab") {
        close();
      }
    });
    // El clic en un resultado no le quita el foco al campo antes de tiempo.
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => {
      const li = e.target.closest("li[data-i]");
      if (li && items[Number(li.dataset.i)]) go(items[Number(li.dataset.i)].place);
    });
    input.addEventListener("focus", () => { if (input.value.trim()) search(); });
    input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) close(); }, 100));
    // La tecla «Ir» de algunos teclados de Android envía el formulario sin un keydown de Enter: también lleva al lugar.
    const form = input.closest("form");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!input.value.trim()) return;
        if (!items.length) items = searchPlaces(index, input.value);
        const x = items[active >= 0 ? active : 0];
        if (x) go(x.place);
      });
    }
  }

  // En el celular y la tableta, la lupa abre el campo debajo de la barra; Escape (con la lista cerrada) o un toque fuera
  // lo cierran y el foco vuelve a la lupa.
  if (hs && hsBtn) {
    hsBtn.addEventListener("click", () => {
      const open = !hs.classList.contains("open");
      setPopup(open);
      if (open) document.getElementById("hs-q").focus();
    });
    hs.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !hs.classList.contains("open")) return;
      e.preventDefault();
      setPopup(false);
      hsBtn.focus();
    });
    document.addEventListener("click", (e) => {
      if (hs.classList.contains("open") && !hs.contains(e.target) && !hsBtn.contains(e.target)) setPopup(false);
    });
  }
}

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
  setupPlaceSearch();
  paint();
})();
