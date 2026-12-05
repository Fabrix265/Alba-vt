import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createWindowsVoiceHost } from '../platform/windows-voice.mjs';
import { createEdgeVoiceHost } from '../platform/edge-voice.mjs';
import { createAudioPlayer } from '../platform/audio-player.mjs';
import { wavEnvelope } from './wav.mjs';

// Voz de Alba (Fase 2). Motores, en orden de preferencia con ALBA_VOICE=auto:
//   edge-tts : voz neuronal natural (necesita el paquete de Python edge-tts e
//              internet; el texto viaja a Microsoft para sintetizarlo).
//   sapi     : voz de Windows, sin internet, solo si hay una en el idioma.
//   off      : sin voz; el globo y la boca siguen funcionando.
// Degrada sin romper: si un motor falla, avisa una vez y Alba sigue muda.

export const VOICE_ENGINES = Object.freeze(['auto', 'edge-tts', 'sapi', 'off']);
export const DEFAULT_EDGE_VOICE = 'es-MX-DaliaNeural';
const MP3_BYTES_PER_MS = 6; // edge-tts entrega MP3 de 48 kbit/s
const FILE_TTL_MS = 60000;

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
}

export function readVoiceSettings(env = {}) {
  const engine = String(env.ALBA_VOICE ?? 'auto').trim().toLowerCase() || 'auto';
  return {
    engine: VOICE_ENGINES.includes(engine) ? engine : 'auto',
    invalidEngine: VOICE_ENGINES.includes(engine) ? null : engine,
    lang: String(env.ALBA_VOICE_LANG ?? 'es').trim() || 'es',
    name: String(env.ALBA_VOICE_NAME ?? '').trim(),
    rate: clamp(env.ALBA_VOICE_RATE, -10, 10, 0),
    volume: clamp(env.ALBA_VOICE_VOLUME, 0, 100, 90)
  };
}

function run(command, args, { spawnImpl = spawn, timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawnImpl(command, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }); }
    catch (error) { reject(error); return; }
    let stderr = '';
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${command} tardo demasiado`)); }, timeoutMs);
    timer.unref?.();
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${command} termino con codigo ${code}${stderr ? `: ${stderr.trim().split('\n').at(-1)}` : ''}`));
    });
  });
}

// Boca para un MP3 de Edge: abierta durante cada palabra, cerrada entre palabras.
export function wordsEnvelope(words = []) {
  const frames = [{ at: 0, value: 0 }];
  const shapes = [[0.85, 0.5, 0.75], [0.7, 0.9, 0.45], [0.6, 0.8, 0.55]];
  words.forEach(([at, duration], index) => {
    const shape = shapes[index % shapes.length];
    const length = Math.max(60, duration);
    frames.push({ at, value: shape[0] }, { at: at + length * 0.35, value: shape[1] },
      { at: at + length * 0.7, value: shape[2] }, { at: at + length, value: 0 });
  });
  return frames.sort((a, b) => a.at - b.at).map((frame) => ({ at: Math.round(frame.at), value: frame.value }));
}

export function createVoice({
  env = {}, platform = process.platform, logger = { warn() {}, log() {} },
  host = null, edgeHostFactory = createEdgeVoiceHost, spawnImpl = spawn, tempDir = path.join(os.tmpdir(), 'alba-voice'),
  audioPlayer = null
} = {}) {
  const settings = readVoiceSettings(env);
  let windowsHost = host;
  let engine = null;
  let reason = 'sin iniciar';
  let edgeHost = null;
  // Fuera de Windows el audio de edge-tts suena con el reproductor del sistema.
  let player = audioPlayer;
  let muted = env.ALBA_VOICE_MUTED === 'true';
  const warned = new Set();
  const warnOnce = (key, message) => { if (!warned.has(key)) { warned.add(key); logger.warn(message); } };

  function hostOrNull() {
    if (platform !== 'win32') return null;
    windowsHost ??= createWindowsVoiceHost({ platform });
    return windowsHost;
  }

  function edgeCandidates() {
    const custom = String(env.ALBA_EDGE_TTS_PYTHON ?? '').trim();
    return custom ? [custom] : ['python', 'py', 'python3'];
  }

  async function startEdgeHost() {
    for (const python of edgeCandidates()) {
      const candidate = edgeHostFactory({ python, spawnImpl });
      try {
        await candidate.warmUp();
        edgeHost = candidate;
        return python;
      } catch {
        candidate.close();
      }
    }
    return null;
  }

  // Busca un Python que tenga instalado el paquete edge-tts (sin dejarlo abierto).
  async function findEdgePython() {
    for (const python of edgeCandidates()) {
      try {
        await run(python, ['-c', 'import edge_tts'], { spawnImpl, timeoutMs: 30000 });
        return python;
      } catch { /* siguiente candidato */ }
    }
    return null;
  }

  async function findSapiVoice() {
    const current = hostOrNull();
    if (!current) return null;
    const voices = await current.voices();
    if (settings.name) return voices.find((voice) => voice.name === settings.name) ?? null;
    return voices.find((voice) => voice.culture.toLowerCase().startsWith(settings.lang.toLowerCase())) ?? null;
  }

  // `warm`: arranca ya el proceso de edge-tts (el bridge si; doctor no).
  async function init({ warm = true } = {}) {
    try { fs.mkdirSync(tempDir, { recursive: true }); } catch { /* sin carpeta temporal no hay voz */ }
    for (const file of safeList(tempDir)) { try { fs.rmSync(path.join(tempDir, file), { force: true }); } catch { /* en uso */ } }
    if (settings.invalidEngine) logger.warn(`[alba] ALBA_VOICE="${settings.invalidEngine}" no existe; usa ${VOICE_ENGINES.join(', ')}. Uso auto.`);
    const wanted = settings.engine;
    if (wanted === 'off') { engine = null; reason = 'apagada con ALBA_VOICE=off'; return status(); }
    if (wanted === 'auto' || wanted === 'edge-tts') {
      // Con `warm`, arrancar el proceso persistente ya sirve de deteccion
      // (cargar edge-tts tarda unos segundos; asi se hace una sola vez).
      const python = warm ? await startEdgeHost() : await findEdgePython();
      if (python) {
        edgeHost ??= edgeHostFactory({ python, spawnImpl });
        engine = 'edge-tts';
        reason = null;
        // El reproductor de Windows tambien tarda en arrancar: que este listo.
        if (warm) hostOrNull()?.voices().catch(() => {});
        return status();
      }
      if (wanted === 'edge-tts') {
        reason = 'no encontre edge-tts (instala con: pip install edge-tts)';
        warnOnce('edge-missing', `[alba] Voz: ${reason}; Alba sigue sin voz`);
        return status();
      }
    }
    try {
      const voice = await findSapiVoice();
      if (voice) {
        settings.sapiVoice = voice.name;
        engine = 'sapi';
        reason = null;
        return status();
      }
      reason = platform === 'win32'
        ? `no hay voz de Windows en "${settings.lang}" ni edge-tts instalado`
        : 'la voz de Windows solo existe en Windows y edge-tts no esta instalado';
    } catch (error) {
      reason = `voz de Windows no disponible (${error.message})`;
    }
    warnOnce('voice-none', `[alba] Voz: ${reason}. Alba habla solo con el globo; ver docs/voice.md`);
    return status();
  }

  function newFile(extension) {
    return path.join(tempDir, `${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`);
  }

  function scheduleCleanup(file, afterMs) {
    const timer = setTimeout(() => fs.rm(file, { force: true }, () => {}), afterMs + FILE_TTL_MS);
    timer.unref?.();
  }

  async function synthesize(text) {
    if (!engine || muted) return null;
    const clean = String(text ?? '').trim();
    if (!clean) return null;
    try {
      if (engine === 'sapi') {
        const out = newFile('wav');
        await hostOrNull().synth({ text: clean, out, voice: settings.sapiVoice, culture: settings.lang, rate: settings.rate, volume: settings.volume });
        const { durationMs, frames } = wavEnvelope(fs.readFileSync(out));
        // Ultimo momento con voz (sin el silencio final de SAPI).
        const lastVoiced = [...frames].reverse().find((frame) => frame.value > 0);
        const speechMs = lastVoiced ? Math.min(durationMs, lastVoiced.at + 100) : durationMs;
        scheduleCleanup(out, durationMs);
        return { path: out, mime: 'audio/wav', durationMs, speechMs, envelope: frames };
      }
      const out = newFile('mp3');
      const { words = [] } = await edgeHost.synth({
        text: clean, out, voice: settings.name || DEFAULT_EDGE_VOICE,
        rate: `${settings.rate >= 0 ? '+' : ''}${settings.rate * 10}%`,
        volume: `${settings.volume - 100 >= 0 ? '+' : ''}${settings.volume - 100}%`
      });
      const size = fs.statSync(out).size;
      if (!size) throw new Error('edge-tts no devolvio audio');
      const last = words.at(-1);
      const durationMs = Math.max(Math.round(size / MP3_BYTES_PER_MS), last ? last[0] + last[1] : 0);
      // Hasta el final de la ultima palabra: el silencio que Edge agrega al
      // final no hace falta esperarlo.
      const speechMs = last ? Math.min(durationMs, last[0] + last[1] + 80) : durationMs;
      scheduleCleanup(out, durationMs);
      return { path: out, mime: 'audio/mpeg', durationMs, speechMs,
        envelope: words.length ? [...wordsEnvelope(words), { at: speechMs, value: 0 }] : null };
    } catch (error) {
      warnOnce(`voice-fail:${engine}`, `[alba] Voz (${engine}) fallo: ${error.message}. Alba sigue con el globo.`);
      return null;
    }
  }

  async function play(audio) {
    if (!audio?.path || muted) return false;
    const current = hostOrNull();
    if (!current) {
      player ??= createAudioPlayer({ platform, spawnImpl });
      const ok = await player.play({ path: audio.path, volume: settings.volume });
      if (!ok) warnOnce('voice-player', '[alba] Voz: no encontre un reproductor de audio (afplay, paplay, mpg123 o ffplay); Alba sigue con el globo');
      return ok;
    }
    try {
      await current.play({ path: audio.path, volume: settings.volume });
      return true;
    } catch (error) {
      warnOnce('voice-play', `[alba] Voz: no se pudo reproducir el audio (${error.message})`);
      return false;
    }
  }

  function stop() {
    windowsHost?.stop();
    player?.stop();
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (muted) stop();
    return status();
  }

  function status() {
    return {
      engine, available: Boolean(engine), muted, reason,
      voice: engine === 'sapi' ? settings.sapiVoice : engine === 'edge-tts' ? (settings.name || DEFAULT_EDGE_VOICE) : null
    };
  }

  function close() {
    windowsHost?.close();
    edgeHost?.close();
    player?.close();
  }

  return { init, synthesize, play, stop, setMuted, status, close, settings };
}

function safeList(dir) {
  try { return fs.readdirSync(dir); } catch { return []; }
}
