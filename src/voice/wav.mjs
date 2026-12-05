// Lectura minima de WAV PCM para mover la boca con el volumen real del audio.

export function readWav(buffer) {
  if (buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('no es un WAV');
  }
  let offset = 12;
  let format = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ') {
      format = {
        audioFormat: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bitsPerSample: buffer.readUInt16LE(start + 14)
      };
    } else if (id === 'data') {
      data = buffer.subarray(start, Math.min(buffer.length, start + size));
    }
    offset = start + size + (size % 2);
  }
  if (!format || !data) throw new Error('WAV incompleto');
  if (format.audioFormat !== 1 || format.bitsPerSample !== 16) throw new Error('solo WAV PCM de 16 bits');
  return { ...format, data };
}

// Envolvente de volumen: un valor 0..1 cada `stepMs`, normalizado al pico.
export function wavEnvelope(buffer, { stepMs = 50 } = {}) {
  const { channels, sampleRate, data } = readWav(buffer);
  const frameBytes = 2 * channels;
  const totalFrames = Math.floor(data.length / frameBytes);
  const durationMs = Math.round((totalFrames / sampleRate) * 1000);
  const perStep = Math.max(1, Math.round((sampleRate * stepMs) / 1000));
  const levels = [];
  for (let first = 0; first < totalFrames; first += perStep) {
    const last = Math.min(totalFrames, first + perStep);
    let sum = 0;
    for (let frame = first; frame < last; frame += 1) {
      const sample = data.readInt16LE(frame * frameBytes) / 32768;
      sum += sample * sample;
    }
    levels.push(Math.sqrt(sum / (last - first)));
  }
  const peak = Math.max(...levels, 1e-6);
  const frames = levels.map((level, index) => {
    const normalized = level / peak;
    // Silencios con la boca cerrada; voz entre 0.2 y 1.
    return { at: index * stepMs, value: normalized < 0.08 ? 0 : Math.min(1, 0.2 + normalized * 0.8) };
  });
  frames.push({ at: durationMs, value: 0 });
  return { durationMs, frames };
}
