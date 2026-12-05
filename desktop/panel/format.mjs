// Textos del panel. Funciones puras: las usan el panel de escritorio y el de
// terminal, y se prueban sin Electron.

const SCENES = {
  idle: 'reposo', thinking: 'pensando', reading: 'leyendo', coding: 'programando',
  answering: 'respondiendo', celebrate: 'celebrando', error: 'error', sad: 'triste',
  angry: 'enojada', sleep: 'durmiendo', deep_sleep: 'sueño profundo', shake: 'sacudida', reset: 'reset'
};

export function sceneLabel(scene) {
  if (!scene) return '—';
  return SCENES[scene] ? `${SCENES[scene]} (${scene})` : scene;
}

export function formatAgo(ms) {
  if (!Number.isFinite(ms)) return 'hace un momento';
  const seconds = Math.round(ms / 1000);
  if (seconds < 2) return 'ahora mismo';
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  return `hace ${Math.round(minutes / 60)} h`;
}

export function avatarLine(adapter = {}) {
  if (adapter.name === 'pngtuber') {
    if (!adapter.connected) return 'Ventana: el canal no arrancó (revisa ALBA_PET_PORT)';
    return adapter.clients > 0 ? 'Ventana PNGTuber conectada' : 'Ventana PNGTuber sin conectar';
  }
  if (adapter.name === 'vtuber') {
    if (!adapter.connected) return 'VTube Studio desconectado';
    return adapter.model?.modelLoaded ? `VTube Studio · ${adapter.model.modelName}` : 'VTube Studio sin modelo';
  }
  return adapter.name ? `${adapter.name} (sin avatar visible)` : '—';
}

export function voiceLine(voice) {
  if (!voice) return '—';
  if (!voice.available) return `Sin voz: ${voice.reason ?? 'no disponible'}`;
  const engine = voice.engine === 'edge-tts' ? 'Edge' : voice.engine === 'sapi' ? 'Windows' : voice.engine;
  return `${engine} · ${voice.voice ?? ''}${voice.muted ? ' · silenciada' : ''}`;
}

// `elapsedMs`: tiempo desde que llego el estado, para que "hace X" avance solo.
export function agentLines(events, elapsedMs = 0) {
  return Object.entries(events?.sources ?? {}).map(([source, entry]) => {
    const last = entry.last ?? {};
    const what = `${last.type ?? '?'}${last.tool ? ` (${last.tool})` : ''}`;
    return { source, detail: `${entry.count} ${entry.count === 1 ? 'evento' : 'eventos'} · ${what} · ${formatAgo((last.agoMs ?? 0) + elapsedMs)}` };
  });
}
