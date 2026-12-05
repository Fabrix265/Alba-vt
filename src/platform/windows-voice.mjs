import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonProcess } from './json-process.mjs';

const HOST_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'voice-host.ps1');

// Voz de Windows (SAPI) y reproduccion de audio con voice-host.ps1.
export function createWindowsVoiceHost({ spawnImpl, platform = process.platform, timeoutMs = 20000 } = {}) {
  if (platform !== 'win32') {
    const unsupported = () => Promise.reject(new Error('la voz de Windows solo existe en Windows'));
    return { voices: unsupported, synth: unsupported, play: unsupported, stop: async () => {}, close() {} };
  }
  const host = createJsonProcess({
    command: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', HOST_SCRIPT],
    spawnImpl, timeoutMs
  });
  return {
    voices: async () => (await host.request('voices')).voices ?? [],
    synth: (payload) => host.request('synth', payload),
    play: (payload) => host.request('play', payload),
    stop: () => (host.running ? host.request('stop').catch(() => {}) : Promise.resolve()),
    close: () => host.close()
  };
}
