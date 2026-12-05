"use strict";

// Pestaña «Reportar» (D50): formulario anónimo y lista de reportes revisados. Sin librerías.
// La configuración (dirección del Worker, clave de Turnstile, listas) la escribe build_site.py
// desde pipeline/config/reportes.yml en el bloque #reportar-config.
(function () {
  const $ = (id) => document.getElementById(id);
  const cfg = (() => {
    try {
      return JSON.parse($("reportar-config").textContent) || {};
    } catch (e) {
      return {};
    }
  })();
  const form = $("reporte");
  const DRAFTS_KEY = "obs-reportes-pendientes";
  const MAX_DRAFTS = 3;
  const CELL = 0.005;
  const BBOX = { latMin: -6.6, latMax: -3.9, lonMin: -81.5, lonMax: -79.0 };
  const MAX_SIDE = 1280;
  const JPEG_QUALITY = 0.7;
  // Límites de pipeline/config/reportes.yml, los mismos que aplica el Worker.
  const limits = cfg.limites || {};
  const MAX_LUGAR = limits.lugar || 120;
  const MAX_DETALLE = limits.detalle || 280;
  const MAX_DAYS = limits.dias_atras || 7;
  const NBSP = String.fromCharCode(160); // espacio que no se corta entre el número y la unidad
  // Fotos publicadas: las sirve el Worker en /fotos/N.jpg (127.0.0.1 solo para probar en el equipo).
  const PHOTO_URL = /^(https:\/\/[a-z0-9.-]+|http:\/\/127\.0\.0\.1(:\d+)?)\/fotos\/\d+\.jpg$/i;
  const label = (list, id) => ((cfg[list] || []).find((x) => x.id === id) || {}).texto || "";

  const limaParts = (date) => {
    const parts = {};
    for (const p of new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date)) parts[p.type] = p.value;
    return parts;
  };
  const limaInput = (date) => {
    const p = limaParts(date);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  };
  const whenFmt = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const when = (date) => whenFmt.format(date).replace(/\./g, "");
  const toCell = (v) => Number((Math.round(v / CELL) * CELL).toFixed(3));
  const coord = (v) => v.toFixed(3).replace(".", ",");
  const num = (v) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const chars = (text) => [...text].length;

  // ---------- Estado del formulario ----------
  let photoBlob = null;
  let sending = false;
  // Mientras la persona no toque «¿Cuándo lo vio?», vale la hora actual: se pone al enfocar el campo
  // y al enviar, no solo al cargar la página (que pudo quedar abierta horas).
  let seenTouched = false;
  const refreshSeen = () => {
    if (!seenTouched) $("visto").value = limaInput(new Date());
  };

  function setStatus(text) {
    $("estado-envio").textContent = text || "";
  }

  function fieldIds(name) {
    const first = form.querySelector(`[name="${name}"]`);
    return {
      error: $(`${name}-error`),
      box: $(`campo-${name}`),
      inputs: name === "ubicacion" ? [$("ubicar")] : name === "foto" ? [$("foto")] : [...form.querySelectorAll(`[name="${name}"]`)],
      focus: name === "ubicacion" ? $("ubicar") : name === "foto" ? $("foto") : first,
    };
  }

  function clearErrors() {
    for (const el of form.querySelectorAll(".field-error")) {
      el.hidden = true;
      el.textContent = "";
    }
    for (const el of form.querySelectorAll("[aria-invalid]")) el.removeAttribute("aria-invalid");
    for (const el of form.querySelectorAll(".has-error")) el.classList.remove("has-error");
    $("errores").hidden = true;
  }

  function showErrors(errors) {
    clearErrors();
    const list = $("errores").querySelector("ul");
    list.replaceChildren();
    for (const [name, message] of Object.entries(errors)) {
      const f = fieldIds(name);
      if (!f.error) continue;
      f.error.textContent = message;
      f.error.hidden = false;
      if (f.box) f.box.classList.add("has-error");
      for (const input of f.inputs) input.setAttribute("aria-invalid", "true");
      const link = document.createElement("a");
      link.href = `#campo-${name}`;
      link.textContent = message;
      link.addEventListener("click", (ev) => {
        ev.preventDefault();
        f.box.scrollIntoView({ block: "start" });
        if (f.focus) f.focus.focus({ preventScroll: true });
      });
      const li = document.createElement("li");
      li.append(link);
      list.append(li);
    }
    if (list.children.length) {
      $("errores").hidden = false;
      $("errores").focus();
    }
  }

  function validate() {
    const errors = {};
    const data = new FormData(form);
    const tipo = data.get("tipo");
    if (!tipo) errors.tipo = "Elija qué vio.";
    if (tipo !== "sin_agua" && !data.get("profundidad")) errors.profundidad = "Elija hasta dónde llega el agua, o «No sé».";
    if (!data.get("distrito")) errors.distrito = "Elija su distrito, u «Otro distrito».";
    const lugar = String(data.get("lugar") || "").trim();
    if (chars(lugar) < 3) errors.lugar = "Escriba un lugar de referencia.";
    else if (chars(lugar) > MAX_LUGAR) errors.lugar = `El lugar de referencia es muy largo (máximo ${MAX_LUGAR} caracteres).`;
    if (chars(String(data.get("detalle") || "").trim()) > MAX_DETALLE) errors.detalle = `El texto es muy largo (máximo ${MAX_DETALLE} caracteres).`;
    const visto = String(data.get("visto") || "");
    const seen = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(visto) ? new Date(`${visto.slice(0, 16)}:00-05:00`) : null;
    if (!seen || Number.isNaN(seen.getTime())) errors.visto = "Escriba la fecha y la hora en que lo vio.";
    else if (seen.getTime() > Date.now() + 15 * 60000) errors.visto = "La fecha y la hora no pueden ser posteriores a este momento.";
    else if (seen.getTime() < Date.now() - MAX_DAYS * 86400000) errors.visto = `Solo se reciben reportes de los últimos ${MAX_DAYS} días.`;
    if (!$("consentimiento").checked) errors.consentimiento = "Para enviar, marque la casilla de consentimiento.";
    return errors;
  }

  // Lo que se envía. El archivo original de la foto nunca se envía: solo la copia reducida.
  function collect() {
    const data = new FormData(form);
    const sinAgua = data.get("tipo") === "sin_agua";
    const campos = {
      tipo: data.get("tipo") || "",
      profundidad: sinAgua ? "" : data.get("profundidad") || "",
      tendencia: sinAgua ? "" : data.get("tendencia") || "",
      distrito: data.get("distrito") || "",
      lugar: String(data.get("lugar") || "").trim(),
      detalle: String(data.get("detalle") || "").trim(),
      lat: data.get("lat") || "",
      lon: data.get("lon") || "",
      visto: `${String(data.get("visto")).slice(0, 16)}-05:00`,
      consentimiento: $("consentimiento").checked ? $("consentimiento").value : "",
      sitio_web: data.get("sitio_web") || "",
      // Un identificador por reporte: si se pierde la respuesta y se reintenta, el Worker no lo guarda dos veces.
      envio_id: uuid(),
    };
    return { id: campos.envio_id, creado: Date.now(), campos, foto: photoBlob };
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // Lo que la persona va escribiendo queda en esta pestaña (sessionStorage) por si la página se recarga
  // o se toca «atrás» sin querer. Se borra al enviar, al guardar el borrador y al cerrar la pestaña.
  // No se guardan la ubicación, la foto ni la casilla.
  const PROGRESS_KEY = "obs-reporte-en-curso";
  const PROGRESS_FIELDS = ["tipo", "profundidad", "tendencia", "distrito", "lugar", "detalle"];

  function saveProgress() {
    const data = new FormData(form);
    const values = Object.fromEntries(PROGRESS_FIELDS.map((name) => [name, String(data.get(name) || "")]));
    try {
      sessionStorage.setItem(PROGRESS_KEY, JSON.stringify(values));
    } catch (e) {
      /* sin almacenamiento: no se guarda */
    }
  }

  function restoreProgress() {
    let values = null;
    try {
      values = JSON.parse(sessionStorage.getItem(PROGRESS_KEY) || "null");
    } catch (e) {
      values = null;
    }
    if (!values || typeof values !== "object") return;
    for (const name of PROGRESS_FIELDS) {
      const value = String(values[name] || "");
      if (!value) continue;
      const fields = form.querySelectorAll(`[name="${name}"]`);
      for (const el of fields) {
        if (el.type === "radio") el.checked = el.value === value;
        else el.value = value;
      }
    }
  }

  function clearProgress() {
    try {
      sessionStorage.removeItem(PROGRESS_KEY);
    } catch (e) {
      /* nada que borrar */
    }
  }

  function resetForm() {
    clearProgress();
    form.reset();
    clearErrors();
    clearLocation();
    clearPhoto();
    seenTouched = false;
    refreshSeen();
    toggleDepth();
    updateCounter();
  }

  // ---------- «En mi zona no hay inundación» no pide profundidad ----------
  function toggleDepth() {
    const sinAgua = (form.querySelector('[name="tipo"]:checked') || {}).value === "sin_agua";
    for (const id of ["campo-profundidad", "campo-tendencia"]) {
      $(id).hidden = sinAgua;
      if (sinAgua) for (const input of $(id).querySelectorAll("input")) input.checked = false;
    }
  }

  function updateCounter() {
    const left = MAX_DETALLE - chars($("detalle").value);
    $("detalle-cuenta").textContent = left >= 0 ? `Quedan ${left} caracteres.` : `Sobran ${-left} caracteres.`;
  }

  // ---------- Ubicación: se redondea aquí, antes de salir del teléfono ----------
  function clearLocation() {
    $("lat").value = "";
    $("lon").value = "";
    $("quitar-ubicacion").hidden = true;
    $("ubicacion-estado").textContent = "";
  }

  function locate() {
    const say = (text) => { $("ubicacion-estado").textContent = text; };
    if (!navigator.geolocation) {
      say("Este navegador no permite obtener la ubicación. Puede enviar el reporte sin ella.");
      return;
    }
    say("Buscando su ubicación…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Solo se conserva la celda de 0,005°; la posición exacta no se guarda en ninguna parte.
        const lat = toCell(pos.coords.latitude);
        const lon = toCell(pos.coords.longitude);
        if (lat < BBOX.latMin || lat > BBOX.latMax || lon < BBOX.lonMin || lon > BBOX.lonMax) {
          clearLocation();
          say("Su ubicación está fuera de la región Piura: no se agregó.");
          return;
        }
        $("lat").value = lat.toFixed(3);
        $("lon").value = lon.toFixed(3);
        $("quitar-ubicacion").hidden = false;
        say(`Ubicación aproximada agregada: ${coord(lat)}; ${coord(lon)}, en una cuadrícula de unos 550 metros.`);
      },
      (err) => {
        say(err && err.code === 1
          ? "No dio permiso para usar la ubicación. Puede enviar el reporte sin ella."
          : "No se pudo obtener la ubicación. Puede enviar el reporte sin ella.");
      },
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 300000 },
    );
  }

  // ---------- Foto: se reduce con canvas, lo que además borra los metadatos ----------
  function clearPhoto() {
    photoBlob = null;
    $("foto").value = "";
    const img = $("foto-img");
    if (img.src) URL.revokeObjectURL(img.src);
    img.removeAttribute("src");
    $("foto-vista").hidden = true;
  }

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))), "image/jpeg", JPEG_QUALITY);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("decode"));
      };
      img.src = url;
    });
  }

  async function pickPhoto() {
    const file = $("foto").files[0];
    const error = $("foto-error");
    error.hidden = true;
    photoBlob = null;
    $("foto-vista").hidden = true;
    if (!file) return;
    try {
      photoBlob = await shrink(file);
    } catch (e) {
      clearPhoto();
      error.textContent = "No se pudo leer esa foto. Pruebe con otra.";
      error.hidden = false;
      return;
    }
    $("foto-img").src = URL.createObjectURL(photoBlob);
    $("foto-texto").textContent = `Foto lista para enviar: ${Math.max(1, Math.round(photoBlob.size / 1024))} KB, sin datos ocultos.`;
    $("foto-vista").hidden = false;
  }

  // ---------- Turnstile: se carga cuando la persona empieza a llenar ----------
  let tsWidget = null;
  let tsToken = "";
  let tsLoading = null;
  let tsWaiters = [];

  function loadTurnstile() {
    if (!cfg.turnstile_site_key) return Promise.resolve();
    if (tsLoading) return tsLoading;
    tsLoading = new Promise((resolve, reject) => {
      window.obsTurnstileListo = () => {
        try {
          tsWidget = window.turnstile.render("#turnstile", {
            sitekey: cfg.turnstile_site_key,
            language: "es",
            appearance: "interaction-only",
            size: "flexible",
            callback: (token) => {
              tsToken = token;
              tsWaiters.splice(0).forEach((w) => w.resolve(token));
            },
            "expired-callback": () => { tsToken = ""; },
            "error-callback": () => { tsToken = ""; },
          });
          resolve();
        } catch (e) {
          reject(e);
        }
      };
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=obsTurnstileListo";
      script.async = true;
      script.onerror = () => {
        script.remove();
        tsLoading = null;
        reject(new Error("turnstile"));
      };
      document.head.append(script);
    });
    return tsLoading;
  }

  async function turnstileToken() {
    if (!cfg.turnstile_site_key) return "";
    await loadTurnstile();
    if (tsToken) return tsToken;
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject };
      tsWaiters.push(waiter);
      setTimeout(() => {
        tsWaiters = tsWaiters.filter((w) => w !== waiter);
        reject(new Error("turnstile-timeout"));
      }, 60000);
    });
  }

  function spendToken() {
    tsToken = "";
    if (tsWidget !== null && window.turnstile) {
      try {
        window.turnstile.reset(tsWidget);
      } catch (e) {
        /* se volverá a pedir al reintentar */
      }
    }
  }

  // ---------- Borradores guardados en el teléfono ----------
  function readDrafts() {
    try {
      const list = JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function writeDrafts(list) {
    try {
      if (list.length) localStorage.setItem(DRAFTS_KEY, JSON.stringify(list));
      else localStorage.removeItem(DRAFTS_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  // Devuelve "ok", "sin-foto" (la foto no cupo) o "no" (no se pudo guardar nada).
  async function saveDraft(draft) {
    const list = readDrafts().filter((d) => d.id !== draft.id);
    if (list.length >= MAX_DRAFTS) return "lleno";
    const entry = { id: draft.id, creado: draft.creado, campos: draft.campos, foto: null, sinFoto: false };
    if (draft.foto) {
      try {
        entry.foto = draft.foto instanceof Blob ? await blobToDataUrl(draft.foto) : draft.foto;
      } catch (e) {
        entry.foto = null;
      }
    }
    list.push(entry);
    if (writeDrafts(list)) return "ok";
    if (!draft.foto) return "no";
    entry.foto = null;
    entry.sinFoto = true;
    return writeDrafts(list) ? "sin-foto" : "no";
  }

  function dropDraft(id) {
    writeDrafts(readDrafts().filter((d) => d.id !== id));
  }

  // Un borrador visto hace más días de los que acepta el Worker ya no se puede enviar: se borra.
  function pruneDrafts() {
    const list = readDrafts();
    const fresh = list.filter((d) => {
      const seen = Date.parse(d && d.campos && d.campos.visto);
      return Number.isFinite(seen) && Date.now() - seen <= MAX_DAYS * 86400000;
    });
    if (fresh.length !== list.length) writeDrafts(fresh);
    return list.length - fresh.length;
  }

  function showDrafts() {
    const list = readDrafts();
    $("borradores").hidden = !list.length;
    if (!list.length) return;
    const lost = list.filter((d) => d.sinFoto).length;
    const one = list.length === 1;
    $("borradores-texto").textContent =
      (one ? "Hay 1 reporte guardado que todavía no se envió." : `Hay ${list.length} reportes guardados que todavía no se enviaron.`) +
      " Se intentará de nuevo cuando vuelva la señal o cuando vuelva a abrir esta página." +
      (lost ? " La foto no cupo en la memoria del navegador: se enviará sin foto." : "");
  }

  // Qué decir cuando el reporte queda guardado, según por qué no se envió.
  function savedMessage(kind) {
    if (kind === "limite") return "Su reporte quedó guardado en este teléfono. Use «Enviar ahora» dentro de una hora.";
    if (kind === "servidor") return "Su reporte quedó guardado en este teléfono. Se intentará de nuevo al volver a abrir esta página, o use «Enviar ahora» más tarde.";
    return "Su reporte quedó guardado en este teléfono. Se enviará cuando vuelva la señal, o puede usar «Enviar ahora».";
  }

  // ---------- Envío ----------
  function setBusy(busy) {
    sending = busy;
    $("enviar").disabled = busy;
    $("reintentar").disabled = busy;
  }

  // Resultado: "ok", "guardar" (reintentar; kind dice por qué: "red", "limite" o "servidor"),
  // "campos", "verificacion" o "rechazado".
  async function transmit(draft) {
    let token = "";
    try {
      token = await turnstileToken();
    } catch (e) {
      return { result: "guardar", kind: "red", message: "No se pudo completar la verificación contra robots." };
    }
    const body = new FormData();
    for (const [key, value] of Object.entries(draft.campos)) if (value) body.append(key, value);
    if (draft.foto) {
      try {
        const blob = typeof draft.foto === "string" ? await (await fetch(draft.foto)).blob() : draft.foto;
        body.append("foto", blob, "foto.jpg");
      } catch (e) {
        // La foto guardada no se pudo recuperar: el reporte sale sin ella antes que no salir.
      }
    }
    if (token) body.append("cf-turnstile-response", token);
    let res;
    let data = {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      res = await fetch(cfg.endpoint, { method: "POST", body, mode: "cors", credentials: "omit", signal: controller.signal });
      data = await res.json().catch(() => ({}));
    } catch (e) {
      return { result: "guardar", kind: "red", message: "No hay conexión o el servidor no respondió." };
    } finally {
      clearTimeout(timer);
      spendToken();
    }
    if (res.ok && data.ok) return { result: "ok", code: data.codigo };
    if (data.campos) return { result: "campos", fields: data.campos, message: data.mensaje };
    if (res.status === 429) return { result: "guardar", kind: "limite", message: data.mensaje || "Se enviaron muchos reportes desde su conexión." };
    if (res.status >= 500) return { result: "guardar", kind: "servidor", message: data.mensaje || "El servidor no pudo recibir el reporte." };
    if (data.error === "verificacion") return { result: "verificacion", message: data.mensaje };
    return { result: "rechazado", message: data.mensaje || "El reporte no se pudo enviar." };
  }

  function showSent(codes) {
    const box = $("enviado");
    const p = $("enviado-codigo");
    p.replaceChildren();
    p.append(codes.length === 1 ? "Su código es " : "Sus códigos son ");
    codes.forEach((code, i) => {
      if (i) p.append(i === codes.length - 1 ? " y " : ", ");
      const strong = document.createElement("strong");
      strong.className = "code";
      strong.textContent = code;
      p.append(strong);
    });
    p.append(". Anótelo: sirve para pedir que se borre su reporte.");
    box.hidden = false;
    box.focus();
  }

  async function submitForm(ev) {
    ev.preventDefault();
    if (sending) return;
    refreshSeen();
    const errors = validate();
    if (Object.keys(errors).length) {
      showErrors(errors);
      return;
    }
    clearErrors();
    if (!cfg.endpoint) {
      setStatus("La recepción de reportes todavía no está activa. Su reporte no se envió.");
      return;
    }
    const draft = collect();
    setBusy(true);
    setStatus("Enviando…");
    const out = await transmit(draft);
    setBusy(false);
    if (out.result === "ok") {
      setStatus("");
      resetForm();
      form.hidden = true;
      showSent([out.code]);
      return;
    }
    if (out.result === "campos") {
      setStatus(out.message || "");
      showErrors(out.fields);
      return;
    }
    if (out.result === "rechazado" || out.result === "verificacion") {
      setStatus(out.message);
      return;
    }
    const saved = await saveDraft(draft);
    if (saved === "ok" || saved === "sin-foto") {
      resetForm();
      const photoNote = saved === "sin-foto" ? " La foto no cupo en la memoria del navegador: se enviará sin foto." : "";
      setStatus(`${out.message} ${savedMessage(out.kind)}${photoNote}`);
      showDrafts();
    } else if (saved === "lleno") {
      setStatus(`${out.message} Ya hay ${MAX_DRAFTS} reportes guardados sin enviar en este teléfono: envíelos antes de guardar otro.`);
      showDrafts();
    } else {
      setStatus(`${out.message} Tampoco se pudo guardar en este teléfono. Intente de nuevo más tarde; lo que escribió sigue en el formulario.`);
    }
  }

  async function retryDrafts() {
    if (sending || !cfg.endpoint) return;
    const list = readDrafts();
    if (!list.length) return;
    setBusy(true);
    $("borradores-texto").textContent = "Enviando los reportes guardados…";
    const codes = [];
    const problems = [];
    try {
      for (const draft of list) {
        const out = await transmit(draft);
        if (out.result === "ok") {
          dropDraft(draft.id);
          codes.push(out.code);
        } else if (out.result === "guardar" || out.result === "verificacion") {
          problems.push(out.kind ? `${out.message} ${savedMessage(out.kind)}` : out.message);
          break;
        } else {
          // El servidor lo rechazó (por ejemplo, es de hace más días de los que se aceptan): no tiene sentido reintentarlo.
          dropDraft(draft.id);
          problems.push(`Un reporte guardado no se pudo enviar: ${Object.values(out.fields || {})[0] || out.message}`);
        }
      }
    } catch (e) {
      problems.push("No se pudieron enviar los reportes guardados. Siguen en este teléfono.");
    } finally {
      setBusy(false);
    }
    showDrafts();
    if (problems.length && $("borradores").hidden) setStatus(problems.join(" "));
    else if (problems.length) $("borradores-texto").textContent = `${problems.join(" ")} ${$("borradores-texto").textContent}`;
    if (codes.length) showSent(codes);
  }

  // ---------- Reportes revisados ----------
  function renderRecent(data) {
    const hours = Number(cfg.ventana_horas) || 48;
    const now = Date.now();
    const items = ((data && data.reportes) || [])
      .filter((r) => r.visto_utc && now - Date.parse(r.visto_utc) <= hours * 3600000 && Date.parse(r.visto_utc) <= now + 3600000)
      .sort((a, b) => Date.parse(b.visto_utc) - Date.parse(a.visto_utc));
    const list = $("revisados-lista");
    list.replaceChildren();
    // La lista la escribe la corrida horaria: si el equipo que la corre se apagó, se dice.
    const generated = data && Date.parse(data.generado_utc);
    const stale = Number.isFinite(generated) && now - generated > 3 * 3600000;
    const stamp = Number.isFinite(generated)
      ? ` Lista actualizada el ${when(new Date(generated))}.${stale ? " Hace más de 3 horas que no se actualiza: puede faltar lo último." : ""}`
      : "";
    const status = $("revisados-estado");
    status.classList.toggle("stale", stale);
    status.textContent = ((items.length ? "" : `No hay reportes revisados de las últimas ${hours} horas.`) + stamp).trim();
    for (const r of items) list.append(reportItem(r, now));
  }

  function line(className, ...parts) {
    const p = document.createElement("p");
    p.className = className;
    p.append(...parts);
    return p;
  }

  function reportItem(r, now) {
    const li = document.createElement("li");
    li.className = "report";
    const kind = document.createElement("strong");
    kind.textContent = label("tipos", r.tipo) || r.tipo;
    const depth = (cfg.profundidades || []).find((x) => x.id === r.profundidad);
    const water = [depth ? depth.texto + (depth.cm ? ` (${depth.cm})` : "") : "", label("tendencias", r.tendencia).toLowerCase()].filter(Boolean).join(", ");
    li.append(line("report-kind", kind, water ? ` · ${water}` : ""));
    li.append(line("report-place", [r.distrito_nombre, r.lugar].filter(Boolean).join(" · ")));
    if (r.nota) li.append(line("report-note", r.nota));
    const seen = new Date(r.visto_utc);
    const minutes = Math.max(0, Math.round((now - seen.getTime()) / 60000));
    const ago = minutes < 60 ? `hace ${minutes} min` : `hace ${Math.round(minutes / 60)} h`;
    li.append(line("report-when", `Visto ${ago} (${when(seen)})`));
    if (r.estacion_nombre) {
      const has = (v) => v !== null && v !== undefined;
      const river = r.rio ? `río ${r.rio}` : "río";
      const parts = [has(r.caudal_hora)
        ? `Caudal del ${river} en ${r.estacion_nombre} a esa hora: ${num(r.caudal_hora)}${NBSP}m³/s.`
        : `Todavía no hay dato de caudal en ${r.estacion_nombre} para esa hora.`];
      if (has(r.caudal_max_48h)) parts.push(`Máximo de las 48 horas anteriores: ${num(r.caudal_max_48h)}${NBSP}m³/s.`);
      if (has(r.caudal_hora) || has(r.caudal_max_48h)) parts.push("Fuente: SENAMHI.");
      li.append(line("report-flow", parts.join(" ")));
    }
    // La foto se pide al Worker (no está en el repositorio). Si ya no está o no carga, se dice.
    if (r.foto && PHOTO_URL.test(r.foto)) {
      const img = document.createElement("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      if (r.foto_ancho && r.foto_alto) {
        img.width = r.foto_ancho;
        img.height = r.foto_alto;
      }
      img.alt = `Foto enviada con el reporte: ${kind.textContent.toLowerCase()}, en ${[r.lugar, r.distrito_nombre].filter(Boolean).join(", ")}.`;
      const fig = document.createElement("figure");
      fig.className = "report-photo";
      img.addEventListener("error", () => fig.replaceWith(line("report-photo-missing", "Foto no disponible.")), { once: true });
      img.src = r.foto;
      fig.append(img);
      li.append(fig);
    }
    if (r.estado === "confirmado" && /^https:\/\//i.test(r.fuente_oficial_url || "")) {
      const a = document.createElement("a");
      a.href = r.fuente_oficial_url;
      a.rel = "noopener";
      a.textContent = "ver la fuente";
      li.append(line("report-confirmed", "Confirmado por una autoridad: ", a, "."));
    }
    li.append(line("report-label", "Reporte ciudadano revisado por el observatorio. No es información oficial."));
    return li;
  }

  function loadRecent() {
    fetch("data/reportes/recientes.json", { cache: "no-cache" })
      .then((res) => {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(String(res.status));
        return res.json();
      })
      .then(renderRecent)
      .catch(() => {
        $("revisados-estado").textContent = "No se pudo cargar la lista de reportes revisados. Revise su conexión y vuelva a cargar la página.";
      });
  }

  // ---------- Arranque ----------
  $("consentimiento").value = cfg.version_condiciones || "v1";
  $("lugar").maxLength = MAX_LUGAR;
  $("detalle").maxLength = MAX_DETALLE;
  refreshSeen();
  $("visto").addEventListener("focus", refreshSeen);
  for (const type of ["input", "change"]) $("visto").addEventListener(type, () => { seenTouched = true; });
  form.addEventListener("submit", submitForm);
  form.addEventListener("change", (ev) => {
    if (ev.target.name === "tipo") toggleDepth();
    saveProgress();
  });
  form.addEventListener("input", saveProgress);
  restoreProgress();
  toggleDepth();
  $("detalle").addEventListener("input", updateCounter);
  $("ubicar").addEventListener("click", locate);
  $("quitar-ubicacion").addEventListener("click", () => {
    clearLocation();
    $("ubicar").focus();
  });
  $("foto").addEventListener("change", pickPhoto);
  $("quitar-foto").addEventListener("click", () => {
    clearPhoto();
    $("foto").focus();
  });
  // «Cómo usamos sus datos» va plegado: el enlace de la casilla lo abre.
  $("ver-datos").addEventListener("click", () => { $("datos").open = true; });
  if (location.hash === "#datos") $("datos").open = true;
  $("reintentar").addEventListener("click", retryDrafts);
  $("borrar-borradores").addEventListener("click", () => {
    if (window.confirm("¿Borrar los reportes guardados sin enviar?")) {
      writeDrafts([]);
      showDrafts();
    }
  });
  $("otro").addEventListener("click", () => {
    $("enviado").hidden = true;
    form.hidden = false;
    form.querySelector('[name="tipo"]').focus();
  });
  window.addEventListener("online", retryDrafts);
  const startTurnstile = () => {
    loadTurnstile().catch(() => { /* sin señal: se vuelve a intentar al enviar */ });
    form.removeEventListener("focusin", startTurnstile);
    form.removeEventListener("input", startTurnstile);
  };
  form.addEventListener("focusin", startTurnstile);
  form.addEventListener("input", startTurnstile);
  $("enviar").disabled = false;
  $("cargando").hidden = true;
  updateCounter();
  if (pruneDrafts()) setStatus(`Se borraron reportes guardados de hace más de ${MAX_DAYS} días: ya no se pueden enviar.`);
  showDrafts();
  // Si la persona vuelve a la página con señal, lo guardado se envía sin esperar al botón.
  if (navigator.onLine && readDrafts().length) retryDrafts();
  loadRecent();
})();
