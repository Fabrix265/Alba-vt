import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from '../../src/environment.mjs';
import { AlbaPlugin } from './plugin.mjs';

function samePath(a, b) {
  if (!a || !b) return false;
  const normalize = (value) => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return normalize(a) === normalize(b);
}

// En la carpeta de Alba ya carga el plugin del proyecto (.opencode/plugins/alba.js):
// el global se calla ahi para no duplicar cada evento.
export function projectPluginActive(directory, rootDir = projectRoot) {
  return samePath(directory, rootDir) && fs.existsSync(path.join(rootDir, '.opencode', 'plugins', 'alba.js'));
}

// Plugin global de opencode: lo carga ~/.config/opencode/plugins/alba.js,
// que escribe npm run setup -- --opencode. Igual de tonto que el del proyecto.
export const AlbaGlobalPlugin = async (context = {}) => {
  if (projectPluginActive(context.directory ?? context.worktree)) return {};
  return AlbaPlugin(context);
};
