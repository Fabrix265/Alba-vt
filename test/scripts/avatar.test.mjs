import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { projectRoot } from '../../src/environment.mjs';
import { createConfigLoader } from '../../src/core/config-loader.mjs';
import {
  inspectPackage, installPackage, listInstalled, MANIFEST, packCurrent, removeAvatar, useAvatar
} from '../../scripts/lib/avatar-package.mjs';
import { runAvatar } from '../../scripts/avatar.mjs';

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-avatar-'));
  fs.cpSync(path.join(projectRoot, 'config'), path.join(dir, 'config'), { recursive: true });
  return dir;
}

function pkg(manifest = {}, files = { 'clips/idle.gif': 'gif', 'props/mug.png': 'png', 'sounds/ding.wav': 'RIFF' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-pkg-'));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  fs.writeFileSync(path.join(dir, 'LICENSE.txt'), 'CC-BY-4.0');
  fs.writeFileSync(path.join(dir, 'script.js'), 'malicioso()');
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify({
    id: 'chibi', name: 'Alba chibi', author: 'Autora', license: 'CC-BY-4.0', link: 'https://example.com',
    assets: {
      idle: { type: 'clip', file: 'clips/idle.gif', fit: 'contain', loop: true },
      mug: { type: 'item', file: 'props/mug.png', position: { x: 0.3, y: -0.2 }, size: 0.2 },
      ding: { type: 'sound', file: 'sounds/ding.wav', volume: 0.6 }
    },
    scenes: { idle: { clip: 'idle', talkingClip: 'idle' }, celebrate: { sound: 'ding', props: ['mug'] }, wave: { layer: 'transient', clip: 'idle', durationMs: 1500 } },
    model: { match: ['chibi'], hotkeys: { sad: 'abc' } },
    ...manifest
  }));
  return dir;
}

test('avatar: instala solo los archivos declarados y la licencia, nunca codigo', () => {
  const rootDir = project();
  const source = pkg();
  const result = installPackage(source, { rootDir });
  const target = path.join(rootDir, 'assets', 'avatars', 'chibi');
  assert.equal(result.target, target);
  assert.ok(fs.existsSync(path.join(target, 'clips', 'idle.gif')));
  assert.ok(fs.existsSync(path.join(target, 'LICENSE.txt')));
  assert.equal(fs.existsSync(path.join(target, 'script.js')), false);
  assert.throws(() => installPackage(source, { rootDir }), /--force/);
  assert.doesNotThrow(() => installPackage(source, { rootDir, force: true }));
});

test('avatar: usar reescribe rutas y arte de escenas, valida y respalda', () => {
  const rootDir = project();
  installPackage(pkg(), { rootDir });
  const result = useAvatar('chibi', { rootDir, now: () => 0 });
  const config = createConfigLoader({ configDir: path.join(rootDir, 'config') }).load({ initial: true });
  assert.equal(config.assets.idle.file, 'assets/avatars/chibi/clips/idle.gif');
  assert.equal(config.assets.ding.type, 'sound');
  assert.equal(config.assets.keyboard.file, 'assets/props/keyboard.png', 'lo que el paquete no trae no cambia');
  assert.equal(config.scenes.scenes.idle.talkingClip, 'idle');
  assert.deepEqual(config.scenes.scenes.celebrate.props, ['mug']);
  assert.equal(config.scenes.scenes.celebrate.sound, 'ding');
  assert.equal(config.scenes.scenes.celebrate.layer, 'transient', 'no toca lo que no es arte');
  assert.equal(config.scenes.scenes.wave.layer, 'transient');
  assert.deepEqual(config.bindings.models.chibi.hotkeys, { sad: 'abc' });
  assert.ok(fs.existsSync(path.join(result.backup, 'scenes.json')));
  assert.deepEqual(listInstalled(rootDir).map((a) => [a.id, a.active]), [['chibi', true]]);
  assert.throws(() => removeAvatar('chibi', { rootDir }), /en uso/);
});

test('avatar: rechaza paquetes que se salen de su carpeta o traen formatos raros', () => {
  const rootDir = project();
  const escape = pkg({ assets: { idle: { type: 'clip', file: '../fuera.gif' } }, scenes: {} });
  assert.throws(() => inspectPackage(escape, { rootDir }), /fuera del paquete/);
  const format = pkg({ assets: { idle: { type: 'clip', file: 'script.js' } }, scenes: {} });
  assert.throws(() => inspectPackage(format, { rootDir }), /formato/);
  const badRef = pkg({ scenes: { idle: { clip: 'otro' } } });
  assert.throws(() => inspectPackage(badRef, { rootDir }), /no esta en "assets"/);
  const badId = pkg({ id: '../x' });
  assert.throws(() => inspectPackage(badId, { rootDir }), /invalido/);
  assert.throws(() => useAvatar('../etc', { rootDir }), /no hay un avatar/);
});

test('avatar: pack empaqueta el arte actual y se puede reinstalar', () => {
  const rootDir = project();
  fs.mkdirSync(path.join(rootDir, 'assets', 'pngtuber'), { recursive: true });
  fs.writeFileSync(path.join(rootDir, 'assets', 'pngtuber', 'idle.gif'), 'gif');
  fs.writeFileSync(path.join(rootDir, 'assets', 'pngtuber', 'coding.webm'), 'webm');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alba-out-')), 'paquete');
  const result = packCurrent(out, { rootDir, id: 'mia', name: 'Mi Alba', author: 'Yo', license: 'CC0-1.0', model: 'akari' });
  assert.equal(result.files, 2);
  assert.equal(result.manifest.assets.coding.file, 'clips/coding.webm');
  assert.equal(result.manifest.scenes.idle.clip, 'idle');
  assert.equal(result.manifest.scenes.idle.talkingClip, undefined, 'idle_talk no existe: no se empaqueta');
  assert.ok(result.manifest.model.hotkeys.sad);
  assert.doesNotThrow(() => inspectPackage(out, { rootDir }));
  assert.throws(() => packCurrent(out, { rootDir, id: 'mia', name: 'x', author: 'y', license: 'z' }), /no esta vacia/);
});

test('avatar: la CLI pide los datos obligatorios', () => {
  const rootDir = project();
  const lines = [];
  assert.equal(runAvatar(['list'], { rootDir, write: (line) => lines.push(line) }), 0);
  assert.match(lines[0], /No hay avatares/);
  assert.throws(() => runAvatar(['pack', 'x', '--id', 'a'], { rootDir }), /falta --name/);
  assert.throws(() => runAvatar(['otra'], { rootDir }), /comando desconocido/);
});
