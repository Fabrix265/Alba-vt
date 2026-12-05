import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { readWav, wavEnvelope } from '../../src/voice/wav.mjs';
import { createVoice, readVoiceSettings } from '../../src/voice/index.mjs';
import { createSpeechQueue } from '../../src/core/speech-queue.mjs';
import { buildLipSync } from '../../src/core/speech.mjs';

function makeWav(samples, sampleRate = 16000) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((value, index) => data.writeInt16LE(Math.round(value * 32767), index * 2));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test('la boca sigue el volumen real del WAV: cerrada en silencio, abierta con voz', () => {
  const silence = new Array(1600).fill(0);
  const voice = Array.from({ length: 3200 }, (_, i) => Math.sin(i / 3) * 0.6);
  const wav = makeWav([...silence, ...voice, ...silence]);
  assert.equal(readWav(wav).sampleRate, 16000);
  const { durationMs, frames } = wavEnvelope(wav, { stepMs: 50 });
  assert.equal(durationMs, 400);
  assert.equal(frames[0].value, 0, 'silencio inicial: boca cerrada');
  assert.ok(frames.find((frame) => frame.at === 150).value > 0.5, 'voz: boca abierta');
  assert.equal(frames.at(-1).value, 0);
  const lip = buildLipSync({ text: 'hola', audio: { envelope: frames, durationMs } });
  assert.equal(lip.synthetic, false);
  assert.equal(lip.durationMs, 400);
  assert.throws(() => readWav(Buffer.from('no soy un wav')), /no es un WAV/);
});

test('ajustes de voz: valores por defecto, limites y motor invalido', () => {
  assert.deepEqual(readVoiceSettings({}), { engine: 'auto', invalidEngine: null, lang: 'es', name: '', rate: 0, volume: 90 });
  const custom = readVoiceSettings({ ALBA_VOICE: 'SAPI', ALBA_VOICE_RATE: '25', ALBA_VOICE_VOLUME: '-4', ALBA_VOICE_LANG: 'en' });
  assert.equal(custom.engine, 'sapi');
  assert.equal(custom.rate, 10);
  assert.equal(custom.volume, 0);
  assert.equal(readVoiceSettings({ ALBA_VOICE: 'robot' }).invalidEngine, 'robot');
});

// Edge no instalado: el proceso persistente no llega a arrancar.
const noEdge = () => ({ warmUp: async () => { throw new Error('sin edge_tts'); }, close() {} });

function fakeSpawn(okCommands) {
  return (command, args) => {
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    const key = [command, ...args].join(' ');
    setImmediate(() => child.emit('exit', okCommands.includes(key) ? 0 : 1));
    return child;
  };
}

test('auto: sin edge-tts ni voz en el idioma, Alba queda muda y avisa una vez', async () => {
  const warnings = [];
  const host = { voices: async () => [{ name: 'Microsoft Zira Desktop', culture: 'en-US' }], stop() {}, close() {} };
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-voice-test-'));
  const voice = createVoice({ env: {}, platform: 'win32', host, edgeHostFactory: noEdge, spawnImpl: fakeSpawn([]), tempDir, logger: { warn: (m) => warnings.push(m), log() {} } });
  const status = await voice.init();
  assert.equal(status.available, false);
  assert.match(status.reason, /no hay voz de Windows en "es"/);
  assert.equal(await voice.synthesize('hola'), null);
  assert.equal(warnings.length, 1);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('auto elige edge-tts si esta instalado, y la voz de Windows si hay una del idioma', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-voice-test-'));
  const host = { voices: async () => [{ name: 'Microsoft Sabina Desktop', culture: 'es-MX' }], stop() {}, close() {} };
  // Solo el Python "py" tiene edge-tts: el primer candidato falla al arrancar.
  const edgeHostFactory = ({ python }) => ({ python, warmUp: async () => { if (python !== 'py') throw new Error('sin edge_tts'); }, synth: async () => ({ words: [] }), close() {} });
  const edge = createVoice({ env: {}, platform: 'win32', host, edgeHostFactory, spawnImpl: fakeSpawn([]), tempDir });
  const edgeStatus = await edge.init();
  assert.equal(edgeStatus.engine, 'edge-tts');
  assert.equal(edgeStatus.voice, 'es-MX-DaliaNeural');
  const sapi = createVoice({ env: {}, platform: 'win32', host, edgeHostFactory: noEdge, spawnImpl: fakeSpawn([]), tempDir });
  const status = await sapi.init();
  assert.equal(status.engine, 'sapi');
  assert.equal(status.voice, 'Microsoft Sabina Desktop');
  assert.equal(sapi.setMuted(true).muted, true);
  assert.equal(await sapi.synthesize('hola'), null, 'silenciada no sintetiza');
  const off = createVoice({ env: { ALBA_VOICE: 'off' }, platform: 'win32', host, tempDir });
  assert.equal((await off.init()).available, false);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('la cola espera el audio preparado y dura lo que dura el audio', async () => {
  const said = [];
  const delays = [];
  const pending = [];
  const queue = createSpeechQueue({
    prepare: async (text) => ({ durationMs: text.length * 1000 }),
    onSay: (text, audio) => said.push([text, audio?.durationMs]),
    setTimer: (fn, ms) => { const timer = { fn }; if (ms > 7000 && ms < 9000) return timer; delays.push(ms); pending.push(timer); return timer; },
    clearTimer: () => {}
  });
  queue.enqueue('abcdefghij');
  await new Promise(setImmediate);
  assert.deepEqual(said, [['abcdefghij', 10000]]);
  assert.equal(delays.at(-1), 10120, 'espera lo que dura el audio, sin pausas extra');
  // Con speechMs (sin el silencio final) espera solo hasta la ultima palabra.
  const quick = [];
  const short = createSpeechQueue({
    prepare: async () => ({ durationMs: 3000, speechMs: 2400 }),
    onSay() {},
    setTimer: (fn, ms) => { if (ms < 7000) quick.push(ms); return { fn }; },
    clearTimer: () => {}
  });
  short.enqueue('Una frase bastante larga para que el calculo por texto fuera mayor que el audio real.');
  await new Promise(setImmediate);
  assert.equal(quick.at(-1), 2520, 'no espera el calculo por texto cuando hay voz');
});

test('la boca de Edge se abre en cada palabra y se cierra entre palabras', async () => {
  const { wordsEnvelope } = await import('../../src/voice/index.mjs');
  const frames = wordsEnvelope([[100, 300], [600, 200]]);
  assert.equal(frames[0].value, 0);
  assert.ok(frames.find((frame) => frame.at === 100).value > 0.5, 'abre al empezar la palabra');
  assert.equal(frames.find((frame) => frame.at === 400).value, 0, 'cierra al terminarla');
  assert.ok(frames.find((frame) => frame.at === 600).value > 0.5);
});
