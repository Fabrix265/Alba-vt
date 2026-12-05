import { findAssetFile } from '../core/paths.mjs';
import { SOUND_EXTENSIONS } from '../core/assets.mjs';
import { createAudioPlayer } from '../platform/audio-player.mjs';

// Efectos de sonido: recursos de tipo "sound" en config/assets.json que una
// escena nombra con "sound". Suenan al entrar en la escena. Si falta el
// archivo o no hay reproductor, Alba sigue igual y lo avisa una vez.
export { SOUND_EXTENSIONS };
const COOLDOWN_MS = 800;

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
}

export function readSoundSettings(env = {}) {
  return {
    enabled: String(env.ALBA_SOUNDS ?? 'true').trim().toLowerCase() !== 'false',
    volume: clamp(env.ALBA_SOUND_VOLUME, 0, 100, 70)
  };
}

export function createSoundBoard({ rootDir, env = {}, player = null, logger = { warn() {} }, now = Date.now } = {}) {
  const settings = readSoundSettings(env);
  let enabled = settings.enabled;
  let audio = player;
  const lastPlayed = new Map();
  const warned = new Set();
  const warnOnce = (key, message) => { if (!warned.has(key)) { warned.add(key); logger.warn(message); } };

  // Devuelve por que no sono (o null si empezo a sonar).
  async function play(id, assets = {}) {
    if (!enabled) return 'disabled';
    if (typeof id !== 'string' || !id) return 'no-sound';
    const resource = Object.hasOwn(assets, id) ? assets[id] : null;
    if (!resource || resource.type !== 'sound') {
      warnOnce(`sound-unknown:${id}`, `[alba] sonido desconocido: ${id} (declaralo con "type": "sound" en assets.json)`);
      return 'unknown';
    }
    const at = now();
    if (at - (lastPlayed.get(id) ?? -Infinity) < COOLDOWN_MS) return 'cooldown';
    const found = findAssetFile(rootDir, resource.file, [...SOUND_EXTENSIONS]);
    if (!found.path || !SOUND_EXTENSIONS.some((extension) => found.path.toLowerCase().endsWith(extension))) {
      warnOnce(`sound-missing:${id}`, `[alba] falta el sonido ${id}: ${resource.file}`);
      return 'missing';
    }
    lastPlayed.set(id, at);
    audio ??= createAudioPlayer();
    const scale = Number.isFinite(resource.volume) ? Math.min(1, Math.max(0, resource.volume)) : 1;
    const ok = await audio.play({ path: found.path, volume: Math.round(settings.volume * scale) });
    if (!ok) warnOnce('sound-player', '[alba] no se pudo reproducir sonidos en este equipo; Alba sigue sin ellos');
    return ok ? null : 'player';
  }

  return {
    play,
    setEnabled(value) { enabled = Boolean(value); if (!enabled) audio?.stop(); return this.status(); },
    status: () => ({ enabled, volume: settings.volume }),
    close: () => audio?.close()
  };
}
