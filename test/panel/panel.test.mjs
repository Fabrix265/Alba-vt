import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentLines, avatarLine, sceneLabel, voiceLine } from '../../desktop/panel/format.mjs';
import { assignKeys, renderPanel } from '../../clients/panel/terminal.mjs';
import { setEnvValue, validateSetting } from '../../src/core/env-file.mjs';
import { createBridgeServer } from '../../src/api/server.mjs';
import { createBridgeClient } from '../../clients/http/client.mjs';

const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, '');

test('textos del panel: escena, avatar, voz y agentes con tiempo que avanza', () => {
  assert.equal(sceneLabel('coding'), 'programando (coding)');
  assert.equal(avatarLine({ name: 'pngtuber', connected: true, clients: 1 }), 'Ventana PNGTuber conectada');
  assert.equal(avatarLine({ name: 'vtuber', connected: false }), 'VTube Studio desconectado');
  assert.match(voiceLine({ available: false, reason: 'no hay voz' }), /Sin voz: no hay voz/);
  assert.equal(voiceLine({ available: true, engine: 'sapi', voice: 'Sabina', muted: true }), 'Windows · Sabina · silenciada');
  const events = { sources: { opencode: { count: 3, last: { type: 'tool.start', tool: 'bash', agoMs: 1000 } } } };
  assert.deepEqual(agentLines(events, 9000), [{ source: 'opencode', detail: '3 eventos · tool.start (bash) · hace 10 s' }]);
});

test('panel de terminal: teclas sin chocar con las reservadas y vista completa', () => {
  const keys = assignKeys(Array.from({ length: 25 }, (_, i) => `c${i}`));
  assert.equal(keys[0].key, '1');
  assert.ok(keys.every(({ key }) => !['v', 'm', 'd', 'r', 'q'].includes(key)));
  assert.equal(new Set(keys.map(({ key }) => key)).size, keys.length);
  const view = plain(renderPanel({
    asleep: false, effective: 'answering', adapter: { name: 'pngtuber', connected: true, clients: 1 },
    voice: { available: true, engine: 'sapi', voice: 'Sabina' },
    events: { sources: {} },
    commands: { hello: { intent: 'celebrate' }, 'lights out': { intent: 'deep_sleep', confirm: true } }
  }));
  assert.match(view, /respondiendo \(answering\)/);
  assert.match(view, /\[1\] hello/);
  assert.match(view, /\[2\] lights out\*/);
  assert.match(plain(renderPanel(null, { offline: 'Bridge no disponible' })), /sin conexión[\s\S]*npm start/);
});

test('el panel solo puede cambiar ajustes conocidos y conserva el resto de .env', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-env-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'ALBA_TOKEN=secreto\r\nALBA_ADAPTER=vtuber\r\n# comentario\r\n');
  setEnvValue(file, 'ALBA_ADAPTER', 'PNGTuber');
  setEnvValue(file, 'ALBA_VOICE', 'off');
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /ALBA_TOKEN=secreto\r\nALBA_ADAPTER=pngtuber\r\n# comentario\r\nALBA_VOICE=off\r\n/);
  assert.throws(() => validateSetting('ALBA_TOKEN', 'x'), /no se puede cambiar/);
  assert.throws(() => validateSetting('ALBA_ADAPTER', 'robot'), /debe ser/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('POST /control exige token y llega al manejador; /stream entrega estados', async (t) => {
  const received = [];
  let listener = null;
  const server = createBridgeServer({
    port: 0, token: 'panel-token', getState: () => ({ effective: 'idle' }),
    subscribe: (fn) => { listener = fn; return () => { listener = null; }; },
    onControl: (body) => { received.push(body); return { voice: { muted: body.muted } }; }
  });
  const { port } = await server.start();
  t.after(() => server.stop());
  const client = createBridgeClient({ env: { ALBA_BRIDGE_PORT: port, ALBA_TOKEN: 'panel-token' } });
  assert.equal((await client.control({ action: 'voice', muted: true })).voice.muted, true);
  assert.deepEqual(received, [{ action: 'voice', muted: true }]);
  const bad = createBridgeClient({ env: { ALBA_BRIDGE_PORT: port, ALBA_TOKEN: 'otro' } });
  await assert.rejects(bad.control({ action: 'restart' }), /401/);
  const states = [];
  const controller = new AbortController();
  const streaming = client.stream((state) => states.push(state.effective), { signal: controller.signal }).catch(() => {});
  for (let i = 0; i < 50 && !listener; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  listener({ effective: 'coding' });
  for (let i = 0; i < 50 && states.length < 2; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(states, ['idle', 'coding']);
  controller.abort();
  await streaming;
});
