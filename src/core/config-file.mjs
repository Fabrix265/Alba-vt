import fs from 'node:fs';
import path from 'node:path';

// Cambios puntuales en config/ que puede pedir el panel. Escriben el JSON
// completo de forma atomica; el config-loader lo valida y lo recarga en caliente
// (si quedara invalido, conserva la ultima version valida).

function writeJsonAtomic(file, data) {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

// Activa o desactiva una regla de rules.json por id ("enabled": false la apaga).
export function setRuleEnabled(configDir, id, enabled) {
  if (typeof id !== 'string' || !id) throw Object.assign(new Error('id de regla invalido'), { statusCode: 400 });
  if (typeof enabled !== 'boolean') throw Object.assign(new Error('enabled debe ser true o false'), { statusCode: 400 });
  const file = path.join(configDir, 'rules.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rule = data.rules?.find((entry) => entry.id === id);
  if (!rule) throw Object.assign(new Error(`regla desconocida: ${id}`), { statusCode: 400 });
  if (enabled) delete rule.enabled;
  else rule.enabled = false;
  writeJsonAtomic(file, data);
  return { id, enabled };
}
