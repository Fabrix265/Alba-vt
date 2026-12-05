// Panel de control en la terminal: lo mismo que el panel de escritorio, sin
// Electron. Teclas: numeros/letras para acciones, v voz, m modo, d doctor,
// r reiniciar, q salir. Habla con el bridge por HTTP como cualquier cliente.
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createBridgeClient } from '../http/client.mjs';
import { agentLines, avatarLine, sceneLabel, voiceLine } from '../../desktop/panel/format.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RESERVED = new Set(['v', 'm', 'd', 'r', 'q']);
const MODES = [['1', 'vtuber', 'VTuber (VTube Studio)'], ['2', 'pngtuber', 'PNGTuber (ventana)'], ['3', 'fake', 'Sin avatar (pruebas)']];
const color = (code) => (text) => `\x1b[${code}m${text}\x1b[0m`;
const dim = color('2');
const cyan = color('36');
const green = color('32');
const red = color('31');
const bold = color('1');

// Asigna una tecla a cada comando: 1-9 y luego letras libres.
export function assignKeys(names) {
  const keys = [...'123456789', ...'abcefghijklnopstuwxyz'].filter((key) => !RESERVED.has(key));
  return names.slice(0, keys.length).map((name, index) => ({ key: keys[index], name }));
}

export function renderPanel(state, { offline = null, message = '', prompt = null, elapsedMs = 0, width = 64 } = {}) {
  const line = dim('─'.repeat(Math.min(width, 72)));
  const out = [];
  const status = offline ? red('● sin conexión') : green('● conectada');
  out.push(`${bold(' Alba · panel')}${' '.repeat(Math.max(2, Math.min(width, 72) - 28))}${status}`, line);
  if (offline || !state) {
    out.push(` ${offline ?? 'Conectando…'}`, ` ${dim('Arranca')} ${cyan('npm start')} ${dim('en otra terminal; el panel se conecta solo.')}`);
  } else {
    const awake = state.asleep ? (state.deepSleep ? 'en sueño profundo' : 'dormida') : 'despierta';
    out.push(
      ` ${dim('Alba   ')} ${awake} · ${sceneLabel(state.effective)}`,
      ` ${dim('Modo   ')} ${cyan(state.adapter?.name ?? '—')}`,
      ` ${dim('Avatar ')} ${avatarLine(state.adapter)}`,
      ` ${dim('Voz    ')} ${voiceLine(state.voice)}`,
      '',
      ` ${bold('Agentes')}`
    );
    const agents = agentLines(state.events, elapsedMs);
    if (!agents.length) out.push(`   ${dim('Todavía no llegó ningún evento. Abre opencode desde la carpeta de Alba.')}`);
    for (const agent of agents) out.push(`   ${cyan(agent.source.padEnd(10))} ${dim(agent.detail)}`);
    out.push('', ` ${bold('Acciones')}`);
    const commands = state.commands ?? {};
    const items = assignKeys(Object.keys(commands)).map(({ key, name }) => {
      const risky = commands[name].confirm || commands[name].intent === 'deep_sleep';
      return `${cyan(`[${key}]`)} ${name}${risky ? red('*') : ''}`;
    });
    const pad = (item) => item + ' '.repeat(Math.max(1, 26 - item.replace(/\[[0-9;]*m/g, '').length));
    for (let i = 0; i < items.length; i += 3) out.push(`   ${items.slice(i, i + 3).map(pad).join('').trimEnd()}`);
  }
  out.push(line, ` ${dim('tecla = acción · v voz · m modo · d doctor · r reiniciar · q salir')}`);
  if (prompt) out.push(` ${bold(prompt)}`);
  else if (message) out.push(` ${message}`);
  return out.join('\n');
}

function runDoctor() {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts', 'doctor.mjs'), '--json'], { cwd: root, windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.on('error', () => resolve(null));
    child.on('exit', () => { try { resolve(JSON.parse(output)); } catch { resolve(null); } });
  });
}

export async function runTerminalPanel({ client = createBridgeClient(), input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY || !output.isTTY) {
    // Sin terminal interactiva: muestra el estado una vez.
    const { state } = await client.state();
    output.write(`${renderPanel(state, { width: 64 }).replace(/\x1b\[[0-9;]*m/g, '')}\n`);
    return 0;
  }
  let state = null;
  let receivedAt = Date.now();
  let offline = 'Conectando…';
  let message = '';
  let pendingConfirm = null;
  let choosingMode = false;
  let controller = null;
  let closed = false;

  const draw = () => {
    if (closed) return;
    const prompt = pendingConfirm ? `${pendingConfirm.question} [s/N]`
      : choosingMode ? `Modo: ${MODES.map(([key, , label]) => `[${key}] ${label}`).join('  ')}  (Esc cancela)` : null;
    output.write('\x1b[2J\x1b[H');
    output.write(`${renderPanel(state, { offline, message, prompt, elapsedMs: Date.now() - receivedAt, width: output.columns ?? 64 })}\n`);
  };

  function connect() {
    controller?.abort();
    controller = new AbortController();
    const current = controller;
    client.state()
      .then(({ state: next }) => { state = next; receivedAt = Date.now(); offline = null; draw(); })
      .then(() => client.stream((next) => { state = next; receivedAt = Date.now(); offline = null; draw(); }, { signal: current.signal }))
      .catch((error) => { if (!current.signal.aborted) offline = error.message; })
      .finally(() => {
        if (current.signal.aborted || closed) return;
        offline ??= 'Conexión con el bridge perdida';
        draw();
        setTimeout(connect, 2000).unref?.();
      });
  }

  const ask = (question, onYes) => { pendingConfirm = { question, onYes }; draw(); };
  const say = (text) => { message = text; draw(); };
  const failure = (error) => say(red(`No se pudo: ${error.message}`));

  async function runCommand(name) {
    const entry = state?.commands?.[name];
    if (!entry) return;
    const risky = entry.confirm || entry.intent === 'deep_sleep';
    const go = async () => {
      try {
        const result = await client.intent({ command: name, ...(risky ? { confirmed: true } : {}) });
        const reason = result.applied?.applied === false ? ` (${result.applied.reason})` : '';
        say(`${name} → ${sceneLabel(result.state.effective)}${reason}${result.notice ? `. ${result.notice}` : ''}`);
      } catch (error) { failure(error); }
    };
    if (risky) ask(`¿Ejecutar «${name}»? Puede pausar a Alba o cerrar VTube Studio.`, go);
    else await go();
  }

  async function onKey(text, key) {
    if (key?.ctrl && key.name === 'c') return quit();
    if (pendingConfirm) {
      const { onYes } = pendingConfirm;
      pendingConfirm = null;
      if (/^[sy]$/i.test(text ?? '')) await onYes(); else say('Cancelado.');
      return;
    }
    if (choosingMode) {
      choosingMode = false;
      const mode = MODES.find(([keyName]) => keyName === text);
      if (!mode) { say('Cancelado.'); return; }
      ask(`¿Cambiar a ${mode[2]} y reiniciar el bridge?`, async () => {
        try {
          const result = await client.control({ action: 'settings', settings: { ALBA_ADAPTER: mode[1] }, restart: true, confirmed: true });
          say(result.notice ?? 'Guardado.');
        } catch (error) { failure(error); }
      });
      return;
    }
    switch (text) {
      case 'q': return quit();
      case 'v':
        try {
          const result = await client.control({ action: 'voice', muted: !state?.voice?.muted });
          say(`Voz ${result.voice.muted ? 'silenciada' : 'activada'}.`);
        } catch (error) { failure(error); }
        return;
      case 'm': choosingMode = true; draw(); return;
      case 'r':
        ask('¿Reiniciar el bridge?', async () => {
          try { say((await client.control({ action: 'restart', confirmed: true })).notice ?? 'Reiniciando…'); }
          catch (error) { failure(error); }
        });
        return;
      case 'd': {
        say('Ejecutando doctor…');
        const report = await runDoctor();
        if (!report) { say(red('Doctor no devolvió un resultado.')); return; }
        const problems = report.checks.filter((check) => check.status !== 'ok');
        say(problems.length
          ? problems.map((check) => `${check.status === 'error' ? red('ERROR') : '\x1b[33mAVISO\x1b[0m'} ${check.name}: ${check.message}`).join('\n ')
          : green('Doctor OK: todo en verde.'));
        return;
      }
      default: {
        const match = assignKeys(Object.keys(state?.commands ?? {})).find((item) => item.key === text);
        if (match) await runCommand(match.name);
      }
    }
  }

  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  function quit() {
    closed = true;
    controller?.abort();
    clearInterval(ticker);
    input.setRawMode?.(false);
    input.off('keypress', handler);
    input.pause();
    output.write('\x1b[2J\x1b[H');
    resolveDone(0);
  }

  readline.emitKeypressEvents(input);
  input.setRawMode?.(true);
  input.resume();
  const handler = (text, key) => { void onKey(text, key); };
  input.on('keypress', handler);
  // Refresca cada 5 s: algunos eventos no cambian la escena y no llegan por /stream.
  const ticker = setInterval(() => {
    client.state().then(({ state: next }) => { state = next; receivedAt = Date.now(); offline = null; }).catch(() => {}).finally(draw);
  }, 5000);
  connect();
  draw();
  return done;
}
