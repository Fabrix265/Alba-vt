import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../src/app.mjs';
import { createFakeAdapter } from '../../src/adapters/fake/index.mjs';
import { createRulesEngine } from '../../src/core/rules-engine.mjs';
import { setRuleEnabled } from '../../src/core/config-file.mjs';
import { createConfigLoader } from '../../src/core/config-loader.mjs';
import { createAssetRegistry } from '../../src/core/assets.mjs';
import { createSoundBoard, readSoundSettings } from '../../src/voice/sounds.mjs';
import { playerCandidates, createAudioPlayer } from '../../src/platform/audio-player.mjs';
import { projectRoot } from '../../src/environment.mjs';

function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-sound-'));
  fs.mkdirSync(path.join(dir, 'assets', 'sounds'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'sounds', 'ding.wav'), 'RIFF');
  return dir;
}

test('reglas con "enabled": false no disparan', () => {
  const rules = createRulesEngine({ rules: [
    { id: 'apagada', enabled: false, when: { type: 'error' }, intent: 'sad', priority: 10 },
    { id: 'encendida', when: { type: 'error' }, intent: 'error' }
  ] });
  assert.equal(rules.evaluate({ type: 'error' }, 0).rule, 'encendida');
});

test('setRuleEnabled cambia solo esa regla y el resultado sigue siendo valido', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-rules-'));
  fs.cpSync(path.join(projectRoot, 'config'), dir, { recursive: true });
  setRuleEnabled(dir, 'pensando', false);
  let data = JSON.parse(fs.readFileSync(path.join(dir, 'rules.json'), 'utf8'));
  assert.equal(data.rules.find((rule) => rule.id === 'pensando').enabled, false);
  assert.doesNotThrow(() => createConfigLoader({ configDir: dir }).load({ initial: true }));
  setRuleEnabled(dir, 'pensando', true);
  data = JSON.parse(fs.readFileSync(path.join(dir, 'rules.json'), 'utf8'));
  assert.equal('enabled' in data.rules.find((rule) => rule.id === 'pensando'), false);
  assert.throws(() => setRuleEnabled(dir, 'no-existe', false), /regla desconocida/);
  assert.throws(() => setRuleEnabled(dir, 'pensando', 'no'), /enabled/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sonidos: ajustes, recurso desconocido, falta de archivo y cooldown', async () => {
  assert.deepEqual(readSoundSettings({}), { enabled: true, volume: 70 });
  assert.deepEqual(readSoundSettings({ ALBA_SOUNDS: 'false', ALBA_SOUND_VOLUME: '500' }), { enabled: false, volume: 100 });
  const rootDir = tempRoot();
  const played = [];
  const warnings = [];
  let at = 0;
  const board = createSoundBoard({ rootDir, env: { ALBA_SOUND_VOLUME: '80' }, now: () => at,
    player: { play: async (options) => { played.push(options); return true; }, stop() {}, close() {} },
    logger: { warn: (message) => warnings.push(message) } });
  const assets = { ding: { type: 'sound', file: 'assets/sounds/ding.wav', volume: 0.5 }, gone: { type: 'sound', file: 'assets/sounds/gone.mp3' }, clip: { type: 'clip', file: 'x.gif' } };
  assert.equal(await board.play('ding', assets), null);
  assert.equal(played[0].volume, 40);
  assert.equal(await board.play('ding', assets), 'cooldown');
  at = 1000;
  assert.equal(await board.play('ding', assets), null);
  assert.equal(await board.play('gone', assets), 'missing');
  assert.equal(await board.play('gone', assets), 'missing');
  assert.equal(await board.play('clip', assets), 'unknown');
  assert.equal(warnings.length, 2, 'un aviso por causa');
  board.setEnabled(false);
  at = 5000;
  assert.equal(await board.play('ding', assets), 'disabled');
  fs.rmSync(rootDir, { recursive: true, force: true });
});

test('la escena suena al entrar, no al arrancar ni al repetir', async () => {
  const played = [];
  const sounds = { play: async (id) => { played.push(id); return null; }, status: () => ({ enabled: true, volume: 70 }) };
  const config = {
    rules: { rules: [] },
    scenes: { scenes: { idle: { layer: 'base', sound: 'base' }, celebrate: { layer: 'activity', sound: 'yay' } } },
    persona: { name: 'Alba', limits: { minStateDurationMs: 0, maxTransientsPerMinute: 6 } },
    bindings: {}, assets: {}, commands: { commands: {} }
  };
  const app = createApp({ config, adapter: createFakeAdapter(), sounds });
  await app.handleIntent({ intent: 'celebrate' });
  await app.handleIntent({ intent: 'celebrate' });
  assert.deepEqual(played, ['yay']);
  assert.equal(app.getState().sounds.enabled, true);
  assert.deepEqual(app.getState().rules, []);
});

test('el registro acepta sonidos en cualquier modo y busca otras extensiones', () => {
  const rootDir = tempRoot();
  const registry = createAssetRegistry({ rootDir, assetTypes: ['clip'], logger: { warnOnce() {} },
    assets: { ding: { type: 'sound', file: 'assets/sounds/ding.mp3' } } });
  assert.equal(registry.resolve('ding').file, 'assets/sounds/ding.wav');
  fs.rmSync(rootDir, { recursive: true, force: true });
});

test('reproductor: comandos por sistema y degradacion sin reproductor', async () => {
  assert.deepEqual(playerCandidates('darwin', '/a/b.mp3', 50), [{ command: 'afplay', args: ['-v', '0.5', '/a/b.mp3'] }]);
  assert.deepEqual(playerCandidates('linux', '/a/b.mp3').map((c) => c.command), ['mpg123', 'ffplay']);
  assert.deepEqual(playerCandidates('linux', '/a/b.wav').map((c) => c.command), ['paplay', 'aplay', 'ffplay']);
  const attempts = [];
  const spawnImpl = (command) => {
    attempts.push(command);
    const handlers = {};
    const child = { on: (event, handler) => { handlers[event] = handler; return child; }, kill() {} };
    setImmediate(() => handlers.error?.(Object.assign(new Error('nope'), { code: 'ENOENT' })));
    return child;
  };
  const player = createAudioPlayer({ platform: 'linux', spawnImpl });
  assert.equal(await player.play({ path: '/a/b.wav' }), false);
  assert.deepEqual(attempts, ['paplay', 'aplay', 'ffplay']);
  assert.equal(await player.play({ path: '/a/b.wav' }), false);
  assert.equal(attempts.length, 3, 'no reintenta comandos que no existen');
});
