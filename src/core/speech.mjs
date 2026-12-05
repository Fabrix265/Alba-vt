export function buildLipSync({ text = '', audio = null, minMs = 600, maxMs = 6000, stepMs = 80, charMs = 55 } = {}) {
  // Con audio real: la boca sigue el volumen (envelope) durante lo que dura.
  if (audio?.envelope?.length) {
    const frames = audio.envelope.map(({ at, value }) => ({ at, value }));
    const durationMs = audio.durationMs ?? frames.at(-1).at;
    if (frames.at(-1).value !== 0) frames.push({ at: durationMs, value: 0 });
    return { durationMs, frames, synthetic: false };
  }
  // Audio sin envolvente (MP3): boca sintetica, pero con la duracion real.
  if (audio?.durationMs) maxMs = Math.max(maxMs, audio.durationMs);
  const raw = audio?.durationMs ?? Math.round(String(text).length * charMs);
  const durationMs = Math.min(maxMs, Math.max(minMs, raw || minMs));
  let seed = 2166136261;
  for (const char of String(text)) {
    seed = Math.imul(seed ^ char.codePointAt(0), 16777619) >>> 0;
  }
  let state = seed || 1;
  const random = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  const frames = [];
  for (let at = 0; at < durationMs; at += stepMs) {
    frames.push({ at, value: 0.15 + random() * 0.75 });
  }
  frames.push({ at: durationMs, value: 0 });
  return { durationMs, frames, synthetic: audio === null || audio === undefined };
}

export function createSpeech({ onFrame, now = () => Date.now(), stepMs = 80 } = {}) {
  let timer = null;
  let current = null;
  let looping = false;

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    current = null;
    looping = false;
  }

  function speak({ text = '', audio = null } = {}) {
    stop();
    const result = buildLipSync({ text, audio, stepMs });
    const startedAt = now();
    let index = 0;
    current = result;
    const emitNext = () => {
      const elapsed = now() - startedAt;
      while (index < result.frames.length && result.frames[index].at <= elapsed) {
        const frame = result.frames[index];
        index += 1;
        onFrame?.(frame.value, frame);
      }
      if (elapsed >= result.durationMs) stop();
    };
    emitNext();
    if (current === result) {
      timer = setInterval(emitNext, stepMs);
      timer.unref?.();
    }
    return result;
  }

  function isSpeaking() {
    return timer !== null;
  }

  // Boca en movimiento continuo mientras el agente escribe su respuesta.
  // Sigue hasta stop() o hasta maxMs como red de seguridad.
  function loop({ maxMs = 120000 } = {}) {
    if (looping) return;
    stop();
    looping = true;
    const startedAt = now();
    let state = 2463534242;
    const random = () => {
      state ^= state << 13; state >>>= 0;
      state ^= state >>> 17;
      state ^= state << 5; state >>>= 0;
      return state / 4294967296;
    };
    timer = setInterval(() => {
      if (now() - startedAt >= maxMs) { stopLoop(); return; }
      onFrame?.(0.15 + random() * 0.75, { loop: true });
    }, stepMs);
    timer.unref?.();
    onFrame?.(0.5, { loop: true });
  }

  function stopLoop() {
    if (!looping) return;
    stop();
    onFrame?.(0, { loop: true });
  }

  return { speak, stop, isSpeaking, loop, stopLoop, isLooping: () => looping, buildLipSync };
}
