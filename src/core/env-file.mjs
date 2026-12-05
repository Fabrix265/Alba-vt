import fs from 'node:fs';

// Ajustes de .env que el panel puede cambiar, con sus valores permitidos.
// Nunca tokens ni comandos: esos solo se editan a mano.
export const EDITABLE_SETTINGS = Object.freeze({
  ALBA_ADAPTER: ['vtuber', 'pngtuber', 'fake'],
  ALBA_VOICE: ['auto', 'edge-tts', 'sapi', 'off'],
  ALBA_SPEAK_RESPONSES: ['true', 'false'],
  ALBA_PET_BUBBLE: ['terminal', 'comic', 'subtitulo', 'tarjeta'],
  ALBA_LOG_EVENTS: ['true', 'false'],
  ALBA_SOUNDS: ['true', 'false']
});

export function validateSetting(key, value) {
  const allowed = EDITABLE_SETTINGS[key];
  if (!allowed) throw Object.assign(new Error(`${key} no se puede cambiar desde el panel`), { statusCode: 400 });
  const clean = String(value ?? '').trim().toLowerCase();
  if (!allowed.includes(clean)) {
    throw Object.assign(new Error(`${key} debe ser ${allowed.join(', ')}`), { statusCode: 400 });
  }
  return clean;
}

// Cambia (o agrega) una linea KEY=valor en .env conservando el resto intacto.
export function setEnvValue(file, key, value) {
  return writeEnvValue(file, key, validateSetting(key, value));
}

// Igual que setEnvValue pero sin la lista del panel: solo para el instalador
// (npm run setup), que tambien genera el token. Nunca se expone por HTTP.
export function writeEnvValue(file, key, value) {
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error(`clave de .env invalida: ${key}`);
  const clean = String(value ?? '');
  if (/[\r\n]/.test(clean)) throw new Error(`${key} no puede tener saltos de linea`);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.length ? text.split(/\r?\n/) : [];
  const pattern = new RegExp(`^\\s*${key}\\s*=`);
  const index = lines.findIndex((line) => pattern.test(line));
  if (index >= 0) lines[index] = `${key}=${clean}`;
  else {
    if (lines.length && lines.at(-1) === '') lines.pop();
    lines.push(`${key}=${clean}`, '');
  }
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, lines.join(eol), 'utf8');
  fs.renameSync(temporary, file);
  return clean;
}
