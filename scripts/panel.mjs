// npm run panel: abre el panel de escritorio (Electron). Si Electron no esta
// disponible, o con --terminal, abre el panel de terminal.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const terminal = process.argv.includes('--terminal');

function electronBinary() {
  try {
    const entry = require.resolve('electron');
    if (!fs.existsSync(path.join(path.dirname(entry), 'path.txt'))) return null;
    const binary = require('electron');
    return typeof binary === 'string' ? binary : null;
  } catch {
    return null;
  }
}

async function openTerminal() {
  const { runTerminalPanel } = await import('../clients/panel/terminal.mjs');
  process.exitCode = await runTerminalPanel();
}

const binary = terminal ? null : electronBinary();
if (!binary) {
  if (!terminal) console.log('[alba] Electron no esta disponible; abro el panel de terminal.');
  try { await openTerminal(); } catch (error) { console.error(`Alba: ${error.message}`); process.exitCode = 1; }
} else {
  const child = spawn(binary, [path.join(root, 'desktop', 'panel', 'main.mjs')], {
    cwd: root, stdio: 'ignore', detached: true, env: { ...process.env, ALBA_ROOT: root }
  });
  child.unref();
  console.log('[alba] Panel abierto. Usa npm run panel:terminal para la versión de terminal.');
}
