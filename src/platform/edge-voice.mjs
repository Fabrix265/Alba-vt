import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJsonProcess } from './json-process.mjs';

const HOST_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'edge-host.py');

// edge-tts a traves de un Python persistente (edge-host.py): importar el
// paquete tarda segundos, asi que se hace una sola vez y luego cada frase
// tarda lo que tarda la red (~1 s).
export function createEdgeVoiceHost({ python, spawnImpl, timeoutMs = 20000 } = {}) {
  const host = createJsonProcess({
    command: python, args: ['-u', HOST_SCRIPT], spawnImpl, timeoutMs,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
  });
  return {
    // Arranca el proceso ya (la primera respuesta incluye la carga del paquete).
    warmUp: () => host.request('ping', {}, { timeout: 30000 }),
    synth: (payload) => host.request('synth', payload),
    close: () => host.close()
  };
}
