import path from 'node:path';
import { spawn } from 'node:child_process';
import { createWindowsVoiceHost } from './windows-voice.mjs';

// Reproduce un archivo de audio (voz de edge-tts o un sonido de assets/) con lo
// que ofrezca el sistema, sin dependencias:
//   Windows : voice-host.ps1 (SoundPlayer / Windows Media), en su propio proceso
//   macOS   : afplay
//   Linux   : paplay, aplay, mpg123 o ffplay (el primero que exista y sirva)
// Si no hay reproductor, play() devuelve false y quien llama degrada.

const LINUX_PLAYERS = [
  { command: 'paplay', formats: ['.wav', '.ogg', '.oga', '.flac'], args: (file, volume) => [`--volume=${Math.round(volume * 655.36)}`, file] },
  { command: 'aplay', formats: ['.wav'], args: (file) => ['-q', file] },
  { command: 'mpg123', formats: ['.mp3'], args: (file, volume) => ['-q', '-f', String(Math.round(volume * 327.68)), file] },
  { command: 'ffplay', formats: ['.wav', '.mp3', '.ogg', '.oga', '.flac'], args: (file, volume) => ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-volume', String(volume), file] }
];

export function playerCandidates(platform, file, volume = 90) {
  const extension = path.extname(file).toLowerCase();
  const level = Math.min(100, Math.max(0, Number(volume) || 0));
  if (platform === 'darwin') return [{ command: 'afplay', args: ['-v', String(level / 100), file] }];
  if (platform === 'win32') return [];
  return LINUX_PLAYERS.filter((player) => player.formats.includes(extension))
    .map((player) => ({ command: player.command, args: player.args(file, level) }));
}

export function createAudioPlayer({ platform = process.platform, spawnImpl = spawn, windowsHost = null } = {}) {
  let host = windowsHost;
  const children = new Set();
  const missing = new Set();

  function spawnPlayer({ command, args }) {
    return new Promise((resolve) => {
      let child;
      try { child = spawnImpl(command, args, { stdio: 'ignore', windowsHide: true }); }
      catch { missing.add(command); resolve(false); return; }
      let started = false;
      child.on('spawn', () => { started = true; children.add(child); resolve(true); });
      child.on('error', (error) => {
        children.delete(child);
        if (error.code === 'ENOENT') missing.add(command);
        if (!started) resolve(false);
      });
      child.on('exit', () => children.delete(child));
    });
  }

  // true si empezo a sonar; no espera a que termine.
  async function play({ path: file, volume = 90 } = {}) {
    if (!file) return false;
    if (platform === 'win32') {
      host ??= createWindowsVoiceHost({ platform, spawnImpl });
      try { await host.play({ path: file, volume }); return true; } catch { return false; }
    }
    for (const candidate of playerCandidates(platform, file, volume)) {
      if (missing.has(candidate.command)) continue;
      if (await spawnPlayer(candidate)) return true;
    }
    return false;
  }

  function stop() {
    if (platform === 'win32') { host?.stop(); return; }
    for (const child of children) { try { child.kill(); } catch { /* ya termino */ } }
    children.clear();
  }

  function close() {
    stop();
    host?.close();
  }

  return { play, stop, close };
}
