// Panel de control de Alba (Electron). Habla con el bridge como cualquier
// cliente: 127.0.0.1, token de .env y sin Origin. No tiene logica propia:
// muestra /state, envia /intent y /control, y abre el diagnostico.
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, protocol, shell } from 'electron';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridgeClient } from '../../clients/http/client.mjs';
import { readEnvironment } from '../../src/environment.mjs';
import { EDITABLE_SETTINGS } from '../../src/core/env-file.mjs';
import { registerSleepShortcut, sleepShortcut, toggleSleep } from '../sleep-shortcut.mjs';
import { handleClipProtocol, registerClipScheme } from '../clip-protocol.mjs';
import { readScenePreviews } from './scenes.mjs';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.ALBA_ROOT || path.join(dirname, '..', '..'));

// Datos propios: no comparte el candado de instancia unica con la ventana PNGTuber.
app.setPath('userData', path.join(app.getPath('appData'), 'alba-panel'));
if (!app.requestSingleInstanceLock()) app.quit();
// Vistas previas de los clips (solo archivos de assets/).
registerClipScheme(protocol);

let window = null;
let stream = null;
let reconnectTimer = null;
// Algunos eventos (p. ej. lo que dice Alba) no cambian la escena: se refresca cada 5 s.
setInterval(() => {
  if (!window || window.isDestroyed()) return;
  try { client().state().then(({ state }) => send('panel:state', state)).catch(() => {}); } catch { /* sin .env */ }
}, 5000).unref?.();

function env() {
  return readEnvironment({ rootDir: root });
}

function client() {
  return createBridgeClient({ env: env(), timeoutMs: 3000 });
}

function send(channel, value) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, value);
}

function settingsSnapshot() {
  const current = env();
  return Object.fromEntries(Object.keys(EDITABLE_SETTINGS).map((key) => [key, {
    value: String(current[key] ?? '').toLowerCase(), options: EDITABLE_SETTINGS[key]
  }]));
}

// Suscripcion en vivo al bridge; si se cae, reintenta.
function subscribe() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  stream?.abort();
  stream = new AbortController();
  const controller = stream;
  let bridge;
  try { bridge = client(); } catch (error) {
    send('panel:offline', { reason: error.message });
    reconnectTimer = setTimeout(subscribe, 3000);
    return;
  }
  bridge.state()
    .then(({ state }) => send('panel:state', state))
    .then(() => bridge.stream((state) => send('panel:state', state), { signal: controller.signal }))
    .catch((error) => { if (!controller.signal.aborted) send('panel:offline', { reason: error.message }); })
    .finally(() => {
      if (controller.signal.aborted) return;
      send('panel:offline', { reason: 'Conexion con el bridge perdida' });
      reconnectTimer = setTimeout(subscribe, 2000);
    });
}

async function confirm(message, detail) {
  const { response } = await dialog.showMessageBox(window, {
    type: 'question', buttons: ['Cancelar', 'Continuar'], defaultId: 1, cancelId: 0,
    title: 'Alba', message, detail
  });
  return response === 1;
}

function runDoctor() {
  return new Promise((resolve) => {
    const { ELECTRON_RUN_AS_NODE: _ignored, ...childEnv } = process.env;
    const child = spawn(process.platform === 'win32' ? 'node.exe' : 'node', [path.join(root, 'scripts', 'doctor.mjs'), '--json'], {
      cwd: root, windowsHide: true, env: childEnv
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.on('error', (error) => resolve({ ok: false, error: `No se pudo ejecutar doctor: ${error.message}` }));
    child.on('exit', () => {
      try { resolve(JSON.parse(output)); }
      catch { resolve({ ok: false, error: 'Doctor no devolvio un resultado valido' }); }
    });
  });
}

function createWindow() {
  window = new BrowserWindow({
    width: 440, height: 720, minWidth: 380, minHeight: 520,
    title: 'Alba · Panel', backgroundColor: '#0d1220', autoHideMenuBar: true,
    webPreferences: { preload: path.join(dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  window.loadFile(path.join(dirname, 'index.html'));
  window.webContents.on('did-finish-load', subscribe);
  window.on('closed', () => { window = null; stream?.abort(); });
}

ipcMain.handle('panel:settings', () => settingsSnapshot());
ipcMain.handle('panel:info', () => ({ shortcut: sleepShortcut(env()) }));

ipcMain.handle('panel:command', async (_event, name) => {
  const bridge = client();
  const { state } = await bridge.state();
  const entry = state.commands?.[name];
  if (!entry) throw new Error('Comando desconocido');
  const risky = entry.confirm || entry.intent === 'deep_sleep';
  if (risky && !await confirm(`¿Ejecutar «${name}»?`, 'Esta orden puede pausar a Alba o cerrar VTube Studio si lo tienes configurado.')) {
    return { cancelled: true };
  }
  const result = await bridge.intent({ command: name, confirmed: risky ? true : undefined });
  return { effective: result.state.effective, notice: result.notice ?? null, applied: result.applied ?? null };
});

ipcMain.handle('panel:voice', async (_event, muted) => {
  const result = await client().control({ action: 'voice', muted: Boolean(muted) });
  return result.voice;
});

ipcMain.handle('panel:apply', async (_event, settings) => {
  const keys = Object.keys(settings ?? {});
  if (!keys.length) return { saved: [] };
  const detail = keys.map((key) => `${key} = ${settings[key]}`).join('\n');
  if (!await confirm('¿Guardar y reiniciar el bridge?', `${detail}\n\nAlba se desconecta 1–2 segundos y vuelve con los cambios.`)) {
    return { cancelled: true };
  }
  return client().control({ action: 'settings', settings, restart: true, confirmed: true });
});

ipcMain.handle('panel:sounds', async (_event, enabled) => {
  const result = await client().control({ action: 'sounds', enabled: Boolean(enabled) });
  return result.sounds;
});

ipcMain.handle('panel:rule', async (_event, id, enabled) => {
  const result = await client().control({ action: 'rule', id: String(id), enabled: Boolean(enabled) });
  return result.rule;
});

ipcMain.handle('panel:scenes', () => readScenePreviews(root));

// Probar una escena sin esperar a que el agente la provoque.
ipcMain.handle('panel:try-scene', async (_event, id) => {
  const result = await client().intent({ intent: String(id) });
  return { effective: result.state.effective, applied: result.applied ?? null };
});

ipcMain.handle('panel:toggle-sleep', () => toggleSleep(client()));

ipcMain.handle('panel:doctor', () => runDoctor());
ipcMain.handle('panel:open-config', () => shell.openPath(path.join(root, 'config')));
ipcMain.handle('panel:open-docs', () => shell.openPath(path.join(root, 'docs', 'panel.md')));

app.on('second-instance', () => { if (window) { window.show(); window.focus(); } });
app.whenReady().then(() => {
  handleClipProtocol(protocol, root);
  createWindow();
  // Si la ventana PNGTuber ya tiene el atajo, este registro falla sin molestar.
  registerSleepShortcut({ globalShortcut, accelerator: sleepShortcut(env()), onPress: () => toggleSleep(client()).catch(() => {}) });
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
