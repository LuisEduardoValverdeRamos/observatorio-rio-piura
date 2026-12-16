"use strict";

// Mapa interactivo de la portada (D51): MapLibre GL JS 4.7.1, autoalojado en vendor/. Lo carga principal.js
// después del primer dibujo y solo si la conexión lo permite o si el usuario lo pide. La capa base es la
// geometría propia (geo/cuencas.json, de OpenStreetMap), sin servidor de teselas. Las teselas de
// OpenStreetMap son una capa opcional, apagada por defecto («Mapa detallado»). Los puntos y rótulos
// siguen en HTML (principal.js): este archivo solo dibuja el fondo y dice dónde cae cada coordenada.
(function () {
  const BASE = "vendor/maplibre-gl-4.7.1/";
  const GEO = "geo/cuencas.json";
  // Política de uso de teselas de OpenStreetMap: https://operations.osmfoundation.org/policies/tiles/
  // (atribución visible, sin descargas masivas, User-Agent del navegador). Se puede cambiar por un
  // archivo PMTiles de Protomaps servido desde el mismo sitio (D51).
  const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = src;
      el.async = true;
      el.onload = resolve;
      el.onerror = () => reject(new Error("No se pudo cargar " + src));
      document.head.appendChild(el);
    });
  }

  function loadCss(href) {
    if (document.querySelector(`link[href="${href}"]`)) return;
    const el = document.createElement("link");
    el.rel = "stylesheet";
    el.href = href;
    document.head.appendChild(el);
  }

  const kind = (k) => ["==", ["get", "k"], k];
  // Color por nivel (propiedad level: 2, 3 o 4) para las capas de distritos y de quebradas: relleno (l2…l4) o borde (e2…e4).
  const byLevel = (c, p) => ["match", ["get", "level"], 2, c[`${p}2`], 3, c[`${p}3`], 4, c[`${p}4`], "rgba(0, 0, 0, 0)"];

  // Una fuente GeoJSON con sus capas, debajo de los lagos y los ríos (before): se crea la primera vez, después solo
  // cambian los datos; null la quita.
  function setOverlay(map, id, geo, layers, before) {
    if (!geo) {
      for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(id)) map.removeSource(id);
      return;
    }
    if (map.getSource(id)) { map.getSource(id).setData(geo); return; }
    map.addSource(id, { type: "geojson", data: geo });
    for (const l of layers) map.addLayer({ ...l, source: id }, map.getLayer(before) ? before : "lake");
  }

  function style(geo, c, detail) {
    return {
      version: 8,
      sources: {
        base: { type: "geojson", data: geo },
        osm: { type: "raster", tiles: [OSM_TILES], tileSize: 256, maxzoom: 19 },
      },
      layers: [
        { id: "sea", type: "background", paint: { "background-color": c.sea } },
        { id: "land", type: "fill", source: "base", filter: kind("land"), paint: { "fill-color": c.land } },
        { id: "osm", type: "raster", source: "osm", layout: { visibility: detail ? "visible" : "none" }, paint: { "raster-opacity": 0.9 } },
        { id: "lake", type: "fill", source: "base", filter: kind("lake"), paint: { "fill-color": c.lake, "fill-outline-color": c["lake-edge"] } },
        { id: "border", type: "line", source: "base", filter: kind("border"), paint: { "line-color": c.border, "line-width": 1.2, "line-dasharray": [4, 2.5] } },
        { id: "trib", type: "line", source: "base", filter: kind("trib"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.trib, "line-width": 1.3 } },
        { id: "canal", type: "line", source: "base", filter: kind("canal"), paint: { "line-color": c.canal, "line-width": 1, "line-dasharray": [3, 2] } },
        // Bajo Piura, sin estación de medición: franja de 26 px rayada de través (rayas de 2 px cada 7 px).
        { id: "band", type: "line", source: "base", filter: kind("gap"), layout: { "line-join": "round" }, paint: { "line-color": c.river, "line-opacity": 0.45, "line-width": 26, "line-dasharray": [0.08, 0.2] } },
        { id: "river", type: "line", source: "base", filter: kind("river"), layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.river, "line-width": 2.6 } },
        { id: "gap", type: "line", source: "base", filter: kind("gap"), layout: { "line-cap": "round" }, paint: { "line-color": c.river, "line-width": 2.2, "line-dasharray": [2.3, 1.8] } },
      ],
    };
  }

  async function create(container, opts) {
    loadCss(BASE + "maplibre-gl.css");
    const [geo] = await Promise.all([
      fetch(GEO).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }),
      window.maplibregl ? null : loadScript(BASE + "maplibre-gl.js"),
    ]);
    const ml = window.maplibregl;
    const [w, s, e, n] = geo.bounds;
    // Empieza con el mismo centro y zoom que tenía el mapa liviano. Los límites dejan mover el mapa hasta
    // un poco más allá de la geometría, también en pantallas altas de celular.
    const map = new ml.Map({
      container,
      style: style(geo, opts.colors, opts.detail),
      center: opts.center,
      zoom: opts.zoom,
      maxBounds: [[w - 3, s - 3], [e + 3, n + 3]],
      minZoom: 5,
      maxZoom: 16,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 0,
      // En el celular el mapa se mueve con dos dedos: un dedo solo no lo arrastra sin querer. Los avisos de
      // MapLibre, en español.
      cooperativeGestures: !!opts.cooperative,
      locale: {
        "CooperativeGesturesHandler.WindowsHelpText": "Use Ctrl + rueda del ratón para acercar el mapa",
        "CooperativeGesturesHandler.MacHelpText": "Use ⌘ + rueda del ratón para acercar el mapa",
        "CooperativeGesturesHandler.MobileHelpText": "Use dos dedos para mover el mapa",
      },
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    // El lienzo está dentro de un contenedor aria-hidden: no debe recibir el foco. Los puntos son botones aparte.
    map.getCanvas().setAttribute("tabindex", "-1");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("El mapa interactivo no terminó de cargar")), 20000);
      map.once("load", () => { clearTimeout(timer); resolve(); });
      map.once("error", (ev) => { if (!map.loaded()) { clearTimeout(timer); reject(ev.error || new Error("Error del mapa")); } });
    });
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    return {
      kind: "maplibre",
      project(lon, lat) {
        const p = map.project([lon, lat]);
        return [p.x, p.y];
      },
      zoom() { return map.getZoom(); },
      // Alrededor del centro de lo visible: en el celular, la franja de mapa sobre la hoja inferior.
      zoomIn(box) { map.zoomIn({ duration: reduced ? 0 : 250, offset: [0, -(box.h - box.vh) / 2] }); },
      zoomOut(box) { map.zoomOut({ duration: reduced ? 0 : 250, offset: [0, -(box.h - box.vh) / 2] }); },
      // Lleva el punto al centro de lo visible; en el celular, la franja de mapa sobre la hoja inferior.
      centerOn(lon, lat, box) {
        const offset = box ? [0, -(box.h - box.vh) / 2] : [0, 0];
        map.easeTo({ center: [lon, lat], offset, duration: reduced ? 0 : 500 });
      },
      // Longitud y latitud de un punto de la pantalla (para el toque en un distrito, D62).
      unproject(x, y) {
        const p = map.unproject([x, y]);
        return [p.lng, p.lat];
      },
      bounds() {
        const b = map.getBounds();
        return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      },
      // Capa «Lluvia: aviso por distrito» (D62): relleno semitransparente del color del nivel de hoy (propiedad level) y
      // el borde fino de todos los distritos, debajo de los contornos de quebradas. null la quita.
      setDistricts(geo, c) {
        setOverlay(map, "dist", geo, [
          { id: "dist-fill", type: "fill", filter: [">=", ["get", "level"], 2], paint: { "fill-color": byLevel(c || {}, "l"), "fill-opacity": ["match", ["get", "level"], 4, 0.3, 0.35] } },
          { id: "dist-line", type: "line", paint: { "line-color": (c || {}).border || "#a3adb6", "line-width": 0.8, "line-opacity": 0.8 } },
        ], "rv-fill");
      },
      // Contornos de las zonas grandes del aviso de quebradas (D60): relleno tenue y borde del color del nivel. null los
      // quita.
      setRavineOutlines(geo, c) {
        setOverlay(map, "rv", geo, [
          { id: "rv-fill", type: "fill", paint: { "fill-color": byLevel(c || {}, "l"), "fill-opacity": 0.3 } },
          { id: "rv-line", type: "line", layout: { "line-join": "round" }, paint: { "line-color": byLevel(c || {}, "e"), "line-width": 1.2 } },
        ], "lake");
      },
      jumpTo(view) { map.jumpTo(view); },
      onMove(fn) { map.on("move", fn); },
      resize() { map.resize(); },
      setCooperative(on) { if (on) map.cooperativeGestures.enable(); else map.cooperativeGestures.disable(); },
      setDetail(on) { map.setLayoutProperty("osm", "visibility", on ? "visible" : "none"); },
      setColors(c) {
        map.setPaintProperty("sea", "background-color", c.sea);
        map.setPaintProperty("land", "fill-color", c.land);
        map.setPaintProperty("lake", "fill-color", c.lake);
        map.setPaintProperty("lake", "fill-outline-color", c["lake-edge"]);
        map.setPaintProperty("border", "line-color", c.border);
        map.setPaintProperty("trib", "line-color", c.trib);
        map.setPaintProperty("canal", "line-color", c.canal);
        map.setPaintProperty("river", "line-color", c.river);
        map.setPaintProperty("gap", "line-color", c.river);
        map.setPaintProperty("band", "line-color", c.river);
        if (map.getLayer("dist-fill")) {
          map.setPaintProperty("dist-fill", "fill-color", byLevel(c, "l"));
          map.setPaintProperty("dist-line", "line-color", c.border);
        }
        if (map.getLayer("rv-fill")) {
          map.setPaintProperty("rv-fill", "fill-color", byLevel(c, "l"));
          map.setPaintProperty("rv-line", "line-color", byLevel(c, "e"));
        }
      },
    };
  }

  window.ObsMapa = { create };
})();
