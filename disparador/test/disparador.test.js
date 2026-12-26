// D102: el disparador lanza el flujo de cada temporizador con workflow_dispatch sobre main; cualquier 2xx vale; otro código
// es un error con el código y sin el token; sin manejador HTTP ni dirección pública.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { FLUJOS, REPO, lanzar } from "../src/index.js";

const TOKEN = "github_pat_PRUEBA_no_es_real_123";

function falso(status) {
  const pedidos = [];
  const pedir = async (url, init) => {
    pedidos.push({ url, init });
    return new Response(status === 204 ? null : "{}", { status });
  };
  return { pedidos, pedir };
}

test("cada temporizador lanza su flujo sobre main, con el token en la cabecera", async () => {
  assert.deepEqual(FLUJOS, { "20 * * * *": "actualizar.yml", "50 * * * *": "vigilancia.yml" });
  for (const [cron, flujo] of Object.entries(FLUJOS)) {
    const { pedidos, pedir } = falso(204);
    assert.equal(await lanzar(flujo, TOKEN, pedir), 204);
    assert.equal(pedidos.length, 1, cron);
    const { url, init } = pedidos[0];
    assert.equal(url, `https://api.github.com/repos/${REPO}/actions/workflows/${flujo}/dispatches`);
    assert.equal(init.method, "POST");
    assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.ok(init.headers["User-Agent"]);
    assert.deepEqual(JSON.parse(init.body), { ref: "main" });
  }
});

test("cualquier 2xx vale; otro código es un error con el código y sin el token", async () => {
  for (const status of [200, 201, 204]) assert.equal(await lanzar("actualizar.yml", TOKEN, falso(status).pedir), status);
  for (const status of [401, 403, 404, 422, 500]) {
    await assert.rejects(lanzar("actualizar.yml", TOKEN, falso(status).pedir), (err) => {
      assert.match(err.message, new RegExp(`GitHub respondió ${status} al lanzar actualizar\\.yml`));
      assert.ok(!err.message.includes(TOKEN) && !err.message.includes("github_pat"));
      return true;
    });
  }
});

test("scheduled: el temporizador elige el flujo; sin token o sin flujo, error", async () => {
  const original = globalThis.fetch;
  const pedidos = [];
  globalThis.fetch = async (url, init) => { pedidos.push(url); return new Response(null, { status: 204 }); };
  try {
    await worker.scheduled({ cron: "50 * * * *" }, { GITHUB_TOKEN: TOKEN });
    assert.deepEqual(pedidos, [`https://api.github.com/repos/${REPO}/actions/workflows/vigilancia.yml/dispatches`]);
    await assert.rejects(worker.scheduled({ cron: "21 * * * *" }, { GITHUB_TOKEN: TOKEN }), /Temporizador sin flujo/);
    await assert.rejects(worker.scheduled({ cron: "20 * * * *" }, {}), /Falta el secreto GITHUB_TOKEN/);
    assert.equal(pedidos.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test("sin manejador HTTP ni dirección pública; los temporizadores de wrangler.toml son los de FLUJOS", () => {
  assert.equal(typeof worker.fetch, "undefined");
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^name = "disparador-observatorio"$/m);
  assert.match(toml, /^workers_dev = false$/m);
  assert.match(toml, /^preview_urls = false$/m);
  assert.doesNotMatch(toml, /^\s*(route|routes)\s*=/m);
  const crons = JSON.parse(toml.match(/^crons = (\[.*\])$/m)[1]);
  assert.deepEqual(crons, Object.keys(FLUJOS));
  // El token, nunca en el código ni en la configuración.
  for (const text of [toml, readFileSync(new URL("../src/index.js", import.meta.url), "utf8")]) {
    assert.doesNotMatch(text, /github_pat_|ghp_[A-Za-z0-9]/);
  }
});
