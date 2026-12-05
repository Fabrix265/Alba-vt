// Integraciones globales de Alba con agentes de codigo (fuera de la carpeta del
// proyecto). Solo las usa npm run setup, y solo cuando el usuario lo pide con
// una opcion explicita o respondiendo "si". Cada escritura deja un respaldo
// .alba-backup y se puede deshacer con npm run setup -- --uninstall.
// Solo modulos de Node: funciona antes de npm install.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MARKER = 'Generado por Alba-vt';
export const CLAUDE_HOOK_EVENTS = Object.freeze([
  'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'SessionEnd'
]);
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure']);

const posix = (value) => value.split(path.sep).join('/');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.alba-backup`);
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

// ---------- opencode ----------

export function opencodeConfigDir({ env = process.env, home = os.homedir() } = {}) {
  return env.OPENCODE_CONFIG_DIR || path.join(home, '.config', 'opencode');
}

export function opencodePluginSource(rootDir) {
  const target = pathToFileURL(path.join(rootDir, 'clients', 'opencode', 'global.mjs')).href;
  return `// ${MARKER} (npm run setup). Borra este archivo para desinstalar,\n` +
    `// o usa npm run setup -- --uninstall desde la carpeta de Alba.\n` +
    `export { AlbaGlobalPlugin } from '${target}';\n`;
}

function opencodeMcpEntry(rootDir) {
  return { type: 'local', command: ['node', posix(path.join(rootDir, 'clients', 'mcp', 'server.mjs'))], enabled: true };
}

export function installOpencode({ rootDir, configDir }) {
  const done = [];
  const notes = [];
  const plugin = path.join(configDir, 'plugins', 'alba.js');
  if (fs.existsSync(plugin) && !fs.readFileSync(plugin, 'utf8').includes(MARKER)) {
    notes.push(`${plugin} ya existe y no lo creo Alba: no lo toco`);
  } else {
    fs.mkdirSync(path.dirname(plugin), { recursive: true });
    fs.writeFileSync(plugin, opencodePluginSource(rootDir), 'utf8');
    done.push(`plugin global: ${plugin}`);
  }
  const jsonFile = path.join(configDir, 'opencode.json');
  const jsoncFile = path.join(configDir, 'opencode.jsonc');
  const entry = opencodeMcpEntry(rootDir);
  if (!fs.existsSync(jsonFile) && fs.existsSync(jsoncFile)) {
    notes.push(`tu config es ${jsoncFile} (con comentarios): agrega a mano en "mcp": "alba": ${JSON.stringify(entry)}`);
    return { done, notes };
  }
  let config = { $schema: 'https://opencode.ai/config.json' };
  if (fs.existsSync(jsonFile)) {
    try { config = readJson(jsonFile); } catch {
      notes.push(`${jsonFile} no es JSON valido: agrega a mano en "mcp": "alba": ${JSON.stringify(entry)}`);
      return { done, notes };
    }
  }
  config.mcp = { ...(config.mcp ?? {}), alba: entry };
  writeJson(jsonFile, config);
  done.push(`MCP global: ${jsonFile} (mcp.alba)`);
  return { done, notes };
}

export function uninstallOpencode({ rootDir, configDir }) {
  const done = [];
  const plugin = path.join(configDir, 'plugins', 'alba.js');
  if (fs.existsSync(plugin) && fs.readFileSync(plugin, 'utf8').includes(MARKER)) {
    fs.rmSync(plugin);
    done.push(`borrado ${plugin}`);
  }
  const jsonFile = path.join(configDir, 'opencode.json');
  try {
    const config = readJson(jsonFile);
    const command = config.mcp?.alba?.command;
    if (Array.isArray(command) && command.join(' ').includes(posix(path.join(rootDir, 'clients', 'mcp')))) {
      delete config.mcp.alba;
      writeJson(jsonFile, config);
      done.push(`quitado mcp.alba de ${jsonFile}`);
    }
  } catch { /* sin config global */ }
  return { done, notes: [] };
}

// ---------- Claude Code ----------

export function claudeConfigDir({ env = process.env, home = os.homedir() } = {}) {
  return env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
}

export function claudeHookCommand(rootDir) {
  // Barras normales: el mismo comando sirve en bash (Git Bash en Windows) y en cmd.
  return `node "${posix(path.join(rootDir, 'clients', 'claude-code', 'hook.mjs'))}" --global`;
}

export function claudeMcpCommand(rootDir) {
  return ['mcp', 'add', '--scope', 'user', 'alba', '--', 'node', posix(path.join(rootDir, 'clients', 'mcp', 'server.mjs'))];
}

const isAlbaHook = (hook) => typeof hook?.command === 'string' && hook.command.includes('clients/claude-code/hook.mjs') &&
  hook.command.includes('--global');

// Quita los hooks de Alba de una seccion "hooks" sin tocar los demas.
function withoutAlba(hooks = {}) {
  const next = {};
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) { next[event] = groups; continue; }
    const kept = groups
      .map((group) => ({ ...group, hooks: (group.hooks ?? []).filter((hook) => !isAlbaHook(hook)) }))
      .filter((group) => group.hooks.length);
    if (kept.length) next[event] = kept;
  }
  return next;
}

export function installClaude({ rootDir, configDir }) {
  const file = path.join(configDir, 'settings.json');
  let settings = {};
  if (fs.existsSync(file)) {
    try { settings = readJson(file); } catch {
      return { done: [], notes: [`${file} no es JSON valido: no lo toco. Copia los hooks de .claude/settings.json de Alba a mano.`] };
    }
  }
  const hooks = withoutAlba(settings.hooks);
  const command = claudeHookCommand(rootDir);
  for (const event of CLAUDE_HOOK_EVENTS) {
    const group = { ...(TOOL_EVENTS.has(event) ? { matcher: '*' } : {}), hooks: [{ type: 'command', command, timeout: 5 }] };
    hooks[event] = [...(hooks[event] ?? []), group];
  }
  writeJson(file, { ...settings, hooks });
  return { done: [`hooks globales: ${file}`], notes: [] };
}

export function uninstallClaude({ configDir }) {
  const file = path.join(configDir, 'settings.json');
  let settings;
  try { settings = readJson(file); } catch { return { done: [], notes: [] }; }
  const before = JSON.stringify(settings.hooks ?? {});
  const hooks = withoutAlba(settings.hooks);
  if (JSON.stringify(hooks) === before) return { done: [], notes: [] };
  const next = { ...settings, hooks };
  if (!Object.keys(hooks).length) delete next.hooks;
  writeJson(file, next);
  return { done: [`quitados los hooks de Alba de ${file}`], notes: [] };
}
