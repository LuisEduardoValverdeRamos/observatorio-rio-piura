// D104: en el celular, el mapa interactivo de la portada se mueve con un dedo después del toque en «Toque el mapa para
// moverlo y acercarlo» (antes pedía dos dedos). En la portada no compite con nada: la página no se desplaza, el mapa no
// deja gestos al navegador y la hoja inferior va encima, con su arrastre solo desde la barra.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const JS = readFileSync(new URL("../../site/js/principal.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../../site/css/style.css", import.meta.url), "utf8");

test("MapLibre se crea sin gestos cooperativos y nada los vuelve a encender", () => {
  assert.match(JS, /const cooperative = \(\) => false;/);
  assert.match(JS, /window\.ObsMapa\.create\(\$\("ml-box"\), \{[^}]*cooperative: cooperative\(\) \}/);
  assert.doesNotMatch(JS, /setCooperative\(/);
});

test("lo que evita que compita: la página fija, el mapa sin gestos del navegador y la hoja arrastrable solo desde la barra", () => {
  assert.match(CSS, /\.app-page \{ height: 100vh; height: 100dvh; overflow: hidden;/);
  assert.match(CSS, /\.map \{ position: absolute; inset: 0; overflow: hidden;[^}]*touch-action: none;/);
  assert.match(CSS, /\.panel-scroll \{[^}]*overflow-y: auto; overscroll-behavior: contain; \}/);
  assert.match(JS, /bar\.addEventListener\("pointerdown"/);
});
