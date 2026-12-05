// Cola de lo que Alba dice. Reparte las frases al ritmo en que el globo las
// escribe y se leen (o al ritmo del audio, si hay voz), para que ninguna se
// corte ni se salte, y avisa cuando termino de hablar (el director espera eso
// para volver a reposo).

export const TYPE_MS_PER_CHAR = 28;
const READ_MS_PER_CHAR = 45;
const MIN_READ_MS = 1500;
const MAX_READ_MS = 9000;
const GAP_MS = 250;
// Con voz, la siguiente frase empieza justo al terminar de hablar.
const VOICE_GAP_MS = 120;
const PREPARE_TIMEOUT_MS = 8000;

// Tiempo que tarda una frase: escribirla letra por letra y dejarla leer.
export function speechDurationMs(text) {
  const chars = [...String(text ?? '')].length;
  const read = Math.min(MAX_READ_MS, Math.max(MIN_READ_MS, chars * READ_MS_PER_CHAR));
  return chars * TYPE_MS_PER_CHAR + read;
}

function withTimeout(promise, ms, setTimer, clearTimer) {
  return new Promise((resolve) => {
    const timer = setTimer(() => resolve(null), ms);
    timer?.unref?.();
    Promise.resolve(promise).then(
      (value) => { clearTimer(timer); resolve(value ?? null); },
      () => { clearTimer(timer); resolve(null); }
    );
  });
}

// `prepare(text)` (opcional) sintetiza el audio de antemano; se llama al
// encolar, asi la siguiente frase ya esta lista cuando termina la actual.
export function createSpeechQueue({ onSay, onDone, prepare = null, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const queue = [];
  let timer = null;
  let playing = false;
  let generation = 0;

  async function playNext() {
    timer = null;
    const item = queue.shift();
    if (item === undefined) {
      playing = false;
      onDone?.();
      return;
    }
    playing = true;
    const current = generation;
    const audio = item.audio ? await withTimeout(item.audio, PREPARE_TIMEOUT_MS, setTimer, clearTimer) : null;
    if (current !== generation) return;
    onSay?.(item.text, audio);
    // Con audio manda la voz (hasta la ultima palabra, sin el silencio final);
    // sin audio, lo que tarda el globo en escribirse y leerse.
    const duration = audio
      ? (audio.speechMs ?? audio.durationMs) + VOICE_GAP_MS
      : speechDurationMs(item.text) + GAP_MS;
    timer = setTimer(playNext, duration);
    timer?.unref?.();
  }

  function enqueue(text) {
    const clean = String(text ?? '').trim();
    if (!clean) return;
    queue.push({ text: clean, audio: prepare ? prepare(clean) : null });
    if (!playing) void playNext();
  }

  // Descarta lo pendiente (p. ej. llega un mensaje nuevo o se duerme).
  function clear() {
    generation += 1;
    queue.length = 0;
    if (timer !== null) clearTimer(timer);
    timer = null;
    playing = false;
  }

  return {
    enqueue,
    clear,
    get busy() { return playing || queue.length > 0; },
    get pending() { return queue.length; }
  };
}
