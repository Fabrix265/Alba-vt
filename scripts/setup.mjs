#!/usr/bin/env node
// npm run setup: deja a Alba lista en un solo paso.
//   1. comprueba Node, 2. instala dependencias, 3. crea .env con un token
//   aleatorio y el modo elegido, 4. revisa la voz y 5. (solo si lo pides)
//   conecta Alba con opencode / Claude Code en cualquier carpeta y deja el
//   comando `alba` disponible en la terminal.
// Lo que toca fuera de esta carpeta se pide siempre de forma explicita.
// Solo usa modulos de Node: funciona antes de npm install.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { writeEnvValue } from '../src/core/env-file.mjs';
import {
  claudeConfigDir, claudeMcpCommand, installClaude, installOpencode, opencodeConfigDir,
  uninstallClaude, uninstallOpencode
} from './lib/integrations.mjs';

const MODES = ['pngtuber', 'vtuber', 'fake'];
const HELP = `npm run setup [-- opciones]

  --mode <pngtuber|vtuber|fake>  modo de Alba (por defecto pregunta, o pngtuber)
  --opencode     Alba reacciona a opencode en cualquier carpeta (plugin + MCP globales)
  --claude       Alba reacciona a Claude Code en cualquier carpeta (hooks + MCP globales)
  --cli          deja el comando "alba" en la terminal (npm link)
  --yes          no pregunta nada: usa las opciones dadas y los valores por defecto
  --skip-install no ejecuta npm install
  --uninstall    quita lo que setup instalo fuera de esta carpeta
  --help         esta ayuda`;

export function parseArgs(argv) {
  const options = { mode: null, opencode: false, claude: false, cli: false, yes: false, skipInstall: false, uninstall: false, help: false };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--mode') options.mode = String(argv[++index] ?? '').toLowerCase();
    else if (arg.startsWith('--mode=')) options.mode = arg.slice(7).toLowerCase();
    else if (arg === '--opencode') options.opencode = true;
    else if (arg === '--claude') options.claude = true;
    else if (arg === '--cli') options.cli = true;
    else if (arg === '--yes' || arg === '-y') options.yes = true;
    else if (arg === '--skip-install') options.skipInstall = true;
    else if (arg === '--uninstall') options.uninstall = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`opcion desconocida: ${arg} (usa --help)`);
  }
  if (options.mode !== null && !MODES.includes(options.mode)) throw new Error(`--mode debe ser ${MODES.join(', ')}`);
  return options;
}

// Lee una clave del .env sin dotenv (puede que aun no este instalado).
export function readEnvKey(file, key) {
  try {
    const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((entry) => new RegExp(`^\\s*${key}\\s*=`).test(entry));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2') : '';
  } catch {
    return '';
  }
}

// Crea .env desde .env.example si falta y genera ALBA_TOKEN si esta vacio.
export function prepareEnv({ rootDir, mode = null, random = () => randomBytes(24).toString('hex') }) {
  const envFile = path.join(rootDir, '.env');
  const done = [];
  if (!fs.existsSync(envFile)) {
    fs.copyFileSync(path.join(rootDir, '.env.example'), envFile);
    done.push('.env creado desde .env.example');
  }
  if (!readEnvKey(envFile, 'ALBA_TOKEN')) {
    writeEnvValue(envFile, 'ALBA_TOKEN', random());
    done.push('ALBA_TOKEN generado (valor oculto)');
  }
  if (mode && readEnvKey(envFile, 'ALBA_ADAPTER') !== mode) {
    writeEnvValue(envFile, 'ALBA_ADAPTER', mode);
    done.push(`modo: ${mode}`);
  }
  return done;
}

function npmInvocation(args) {
  // Dentro de "npm run", npm_execpath apunta al npm que se esta usando.
  const execPath = process.env.npm_execpath;
  if (execPath && fs.existsSync(execPath) && execPath.endsWith('.js')) return [process.execPath, [execPath, ...args], {}];
  return ['npm', args, { shell: process.platform === 'win32' }];
}

function run(command, args, options = {}) {
  // Con shell (npm/claude en Windows) los argumentos con espacios van entre comillas.
  const finalArgs = options.shell ? args.map((arg) => (/[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg)) : args;
  const result = spawnSync(command, finalArgs, { stdio: 'inherit', ...options });
  return result.status === 0;
}

function hasCommand(command, args = ['--version']) {
  const result = spawnSync(command, args, { stdio: 'ignore', shell: process.platform === 'win32', timeout: 15000 });
  return result.status === 0;
}

function findEdgeTts() {
  for (const python of ['python', 'py', 'python3']) {
    const result = spawnSync(python, ['-c', 'import edge_tts'], { stdio: 'ignore', timeout: 30000, windowsHide: true });
    if (result.status === 0) return python;
  }
  return null;
}

async function ask(rl, question, fallback) {
  if (!rl) return fallback;
  const answer = (await rl.question(question)).trim();
  return answer || fallback;
}

async function askYes(rl, question) {
  if (!rl) return false;
  return /^(s|si|sí|y|yes)$/i.test((await rl.question(`${question} [s/N] `)).trim());
}

function report(result, write) {
  for (const line of result.done) write(`  ✔ ${line}`);
  for (const line of result.notes) write(`  ! ${line}`);
}

export async function runSetup(argv, { rootDir, write = console.log, interactive = process.stdin.isTTY && process.stdout.isTTY } = {}) {
  const options = parseArgs(argv);
  if (options.help) { write(HELP); return 0; }
  const homes = { opencode: opencodeConfigDir(), claude: claudeConfigDir() };

  if (options.uninstall) {
    write('Quitando las integraciones globales de Alba…');
    report(uninstallOpencode({ rootDir, configDir: homes.opencode }), write);
    report(uninstallClaude({ configDir: homes.claude }), write);
    write('  Si agregaste el MCP de Claude Code: claude mcp remove --scope user alba');
    write('  Si instalaste el comando alba: npm unlink -g alba-vt');
    return 0;
  }

  const major = Number(process.versions.node.split('.')[0]);
  if (major < 24) { write(`✘ Node ${process.versions.node}: Alba necesita Node 24 o superior (https://nodejs.org)`); return 1; }
  write(`✔ Node ${process.versions.node}`);

  const rl = interactive && !options.yes ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  try {
    if (!options.skipInstall) {
      const installed = ['ws', 'dotenv'].every((name) => fs.existsSync(path.join(rootDir, 'node_modules', name)));
      if (installed) write('✔ dependencias ya instaladas');
      else {
        write('… instalando dependencias (npm install)');
        const [command, args, extra] = npmInvocation(['install']);
        if (!run(command, args, { cwd: rootDir, ...extra })) { write('✘ npm install fallo; revisa el mensaje de arriba'); return 1; }
        write('✔ dependencias instaladas');
      }
    }

    const current = readEnvKey(path.join(rootDir, '.env'), 'ALBA_ADAPTER');
    let mode = options.mode;
    if (!mode && rl) {
      const fallback = MODES.includes(current) ? current : 'pngtuber';
      write('\nModos: pngtuber = ventana propia con clips (sin programas extra)');
      write('       vtuber   = modelo Live2D en VTube Studio');
      mode = (await ask(rl, `¿Que modo quieres? (pngtuber/vtuber) [${fallback}] `, fallback)).toLowerCase();
      if (!MODES.includes(mode)) { write(`  modo "${mode}" desconocido; uso ${fallback}`); mode = fallback; }
    }
    if (!mode && !current) mode = 'pngtuber';
    for (const line of prepareEnv({ rootDir, mode })) write(`✔ ${line}`);

    const python = findEdgeTts();
    write(python
      ? `✔ voz natural: edge-tts encontrado (${python})`
      : process.platform === 'win32'
        ? '· voz: se usara la voz de Windows. Para una voz natural: pip install edge-tts (ver docs/voice.md)'
        : '· voz: sin edge-tts Alba habla solo con el globo. Para voz: pip install edge-tts (ver docs/voice.md)');

    const wants = { ...options };
    if (rl) {
      write('\nIntegraciones fuera de esta carpeta (opcionales; se deshacen con npm run setup -- --uninstall):');
      if (!wants.opencode) wants.opencode = await askYes(rl, `¿Conectar opencode en cualquier carpeta? (escribe en ${homes.opencode})`);
      if (!wants.claude) wants.claude = await askYes(rl, `¿Conectar Claude Code en cualquier carpeta? (escribe en ${path.join(homes.claude, 'settings.json')})`);
      if (!wants.cli) wants.cli = await askYes(rl, '¿Instalar el comando "alba" en la terminal? (npm link)');
    }

    if (wants.opencode) {
      write('opencode:');
      report(installOpencode({ rootDir, configDir: homes.opencode }), write);
    }
    if (wants.claude) {
      write('Claude Code:');
      report(installClaude({ rootDir, configDir: homes.claude }), write);
      const mcp = claudeMcpCommand(rootDir);
      if (hasCommand('claude')) {
        if (run('claude', mcp, { shell: process.platform === 'win32' })) write('  ✔ MCP global: alba');
        else write('  ! no se pudo agregar el MCP (quiza ya existe): claude mcp list');
      } else {
        write(`  · para las herramientas MCP ejecuta: claude ${mcp.map((part) => (part.includes(' ') ? `"${part}"` : part)).join(' ')}`);
      }
    }
    if (wants.cli) {
      const [command, args, extra] = npmInvocation(['link']);
      write(run(command, args, { cwd: rootDir, ...extra }) ? '✔ comando alba instalado (prueba: alba status)' : '! npm link fallo; usa npm run alba -- <frase>');
    }
  } finally {
    rl?.close();
  }

  write('\nListo. Siguientes pasos:');
  write('  npm start         arranca a Alba (deja esa terminal abierta)');
  write('  npm run doctor    revisa que todo este bien');
  write('  npm run panel     panel de control');
  write('Guia: docs/getting-started.md');
  return 0;
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try { process.exitCode = await runSetup(process.argv.slice(2), { rootDir }); }
  catch (error) { console.error(`Alba setup: ${error.message}`); process.exitCode = 1; }
}
