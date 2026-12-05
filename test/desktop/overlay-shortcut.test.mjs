import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SLEEP_SHORTCUT, registerSleepShortcut, sleepShortcut, toggleSleep } from '../../desktop/sleep-shortcut.mjs';
import { resolveClipRequest } from '../../desktop/clip-protocol.mjs';
import { scenePreviews } from '../../desktop/panel/scenes.mjs';
import { resolveProps } from '../../src/adapters/pngtuber/resolve.mjs';
import { createPngtuberAdapter } from '../../src/adapters/pngtuber/index.mjs';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-overlay-'));
  fs.mkdirSync(path.join(dir, 'assets', 'props'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets', 'pngtuber'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'props', 'mug.png'), 'png');
  fs.writeFileSync(path.join(dir, 'assets', 'pngtuber', 'idle.gif'), 'gif');
  return dir;
}

test('atajo de dormir: valor por defecto, desactivable y registro que no rompe', () => {
  assert.equal(sleepShortcut({}), DEFAULT_SLEEP_SHORTCUT);
  assert.equal(sleepShortcut({ ALBA_SLEEP_SHORTCUT: '' }), null);
  assert.equal(sleepShortcut({ ALBA_SLEEP_SHORTCUT: 'off' }), null);
  assert.equal(sleepShortcut({ ALBA_SLEEP_SHORTCUT: ' Alt+F9 ' }), 'Alt+F9');
  const warnings = [];
  assert.equal(registerSleepShortcut({ globalShortcut: { register: () => false }, accelerator: 'Alt+F9', onPress() {}, warn: (m) => warnings.push(m) }), false);
  assert.equal(warnings.length, 1);
  assert.equal(registerSleepShortcut({ globalShortcut: { register: () => { throw new Error('x'); } }, accelerator: 'mal' }), false);
  assert.equal(registerSleepShortcut({ globalShortcut: { register: () => true }, accelerator: null }), false);
});

test('atajo de dormir: alterna sleep/wake y no fuerza confirmaciones', async () => {
  const sent = [];
  const client = (asleep, fail) => ({
    state: async () => ({ state: { asleep, effective: asleep ? 'sleep' : 'idle' } }),
    intent: async (body) => { sent.push(body); if (fail) throw Object.assign(new Error('x'), { statusCode: 409 }); return { state: { effective: 'ok' } }; }
  });
  assert.deepEqual(await toggleSleep(client(false)), { intent: 'sleep', effective: 'ok' });
  assert.deepEqual(await toggleSleep(client(true)), { intent: 'wake', effective: 'ok' });
  assert.equal((await toggleSleep(client(true, true))).needsConfirmation, true);
  assert.deepEqual(sent, [{ intent: 'sleep' }, { intent: 'wake' }, { intent: 'wake' }]);
});

test('overlay de props: solo imagenes de tipo item dentro de assets/', () => {
  const rootDir = fixture();
  const assets = {
    mug: { type: 'item', file: 'assets/props/mug.png', position: { x: 0.35, y: -0.15 }, size: 0.2 },
    keyboard: { type: 'item', file: 'assets/props/keyboard.png' },
    escape: { type: 'item', file: '../secreto.png' },
    idle: { type: 'clip', file: 'assets/pngtuber/idle.gif' }
  };
  assert.deepEqual(resolveProps(['mug', 'keyboard', 'escape', 'idle', 'nada'], { assets, rootDir }),
    [{ id: 'mug', file: 'assets/props/mug.png', x: 0.35, y: -0.15, size: 0.2 }]);
  fs.rmSync(rootDir, { recursive: true, force: true });
});

test('el adapter PNGTuber envia los props a la ventana y los quita al dormir', () => {
  const rootDir = fixture();
  const messages = [];
  const hub = { start: async () => {}, stop: async () => {}, broadcast: (message) => messages.push(message), clients: 1, port: 0 };
  const adapter = createPngtuberAdapter({ rootDir, hub, launcher: { start() {}, stop() {}, running: false }, logger: { warn() {} } });
  const context = {
    scenes: { scenes: { idle: { layer: 'base', clip: 'idle' } } },
    assets: { idle: { type: 'clip', file: 'assets/pngtuber/idle.gif' }, mug: { type: 'item', file: 'assets/props/mug.png' } }
  };
  assert.equal(adapter.capabilities.has('items'), true);
  adapter.applyState({ effective: 'idle', props: ['mug'], asleep: false }, context);
  assert.deepEqual(messages.at(-1).props.map((prop) => prop.id), ['mug']);
  adapter.applyState({ effective: 'idle', props: ['mug'], asleep: true }, context);
  assert.deepEqual(messages.at(-1).props, []);
  fs.rmSync(rootDir, { recursive: true, force: true });
});

test('protocolo alba-clip: solo sirve assets/ con tipos conocidos', () => {
  const root = path.resolve('/proyecto');
  assert.equal(resolveClipRequest(root, 'alba-clip://local/assets/props/mug.png').type, 'image/png');
  assert.equal(resolveClipRequest(root, 'alba-clip://local/assets/..%2F.env'), null);
  assert.equal(resolveClipRequest(root, 'alba-clip://local/config/rules.json'), null);
  assert.equal(resolveClipRequest(root, 'alba-clip://local/assets/notas.txt'), null);
  assert.equal(resolveClipRequest(root, 'https://local/assets/a.png'), null);
});

test('vista previa de escenas del panel: clip, hotkey y escenas de sueno fuera', () => {
  const rootDir = fixture();
  const previews = scenePreviews({ rootDir,
    scenes: { idle: { layer: 'base', clip: 'idle', description: 'reposo' }, coding: { layer: 'activity', hotkey: 'k1', props: ['mug'] }, sleep: { layer: 'base' } },
    assets: { idle: { type: 'clip', file: 'assets/pngtuber/idle.gif' } } });
  assert.deepEqual(previews.map((scene) => scene.id), ['idle', 'coding']);
  assert.deepEqual(previews[0].clip, { file: 'assets/pngtuber/idle.gif', kind: 'image' });
  assert.equal(previews[1].clip, null);
  assert.equal(previews[1].hotkey, 'k1');
  assert.equal(previews[1].clipMissing, 'sin clip declarado');
  fs.rmSync(rootDir, { recursive: true, force: true });
});
