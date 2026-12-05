import fs from 'node:fs';
import { config as loadEnv, parse } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createConfigLoader } from './core/config-loader.mjs';
import { createApp } from './app.mjs';
import { createVtsProcess } from './platform/vts-process.mjs';
import { createAssetRegistry } from './core/assets.mjs';
import { createAdapter, isAdapterName, normalizeAdapterName } from './adapters/registry.mjs';
import { createBridgeServer } from './api/server.mjs';
import { log, warn, error } from './core/log.mjs';
import { describeApplied, describeEvent } from './core/describe.mjs';
import { createVoice } from './voice/index.mjs';
import { createSoundBoard } from './voice/sounds.mjs';
import { setRuleEnabled } from './core/config-file.mjs';
import { setEnvValue, validateSetting } from './core/env-file.mjs';
import { EventError } from './core/events.mjs';

const RESTART_EXIT_CODE = 75;
const supervised = process.env.ALBA_SUPERVISED === '1';

const root = fileURLToPath(new URL('..', import.meta.url));
loadEnv({ path: path.join(root, '.env'), quiet: true });
const defaults = parse(fs.readFileSync(path.join(root, '.env.example'), 'utf8'));
const configDir = path.join(root, 'config');
const bridgePort = Number(process.env.ALBA_BRIDGE_PORT ?? defaults.ALBA_BRIDGE_PORT);
const token = process.env.ALBA_TOKEN ?? '';

const loader = createConfigLoader({ configDir });
let config;
try {
  config = loader.load({ initial: true });
} catch (err) {
  error(err.message);
  process.exit(1);
}

const env = { ...defaults, ...process.env };
const adapterName = env.ALBA_ADAPTER ?? defaults.ALBA_ADAPTER;
if (!isAdapterName(adapterName)) {
  error('ALBA_ADAPTER debe ser vtuber, pngtuber o fake');
  process.exit(1);
}
const adapter = createAdapter(normalizeAdapterName(adapterName), { rootDir: root, env });
const registryOptions = { rootDir: root, assetTypes: adapter.assetTypes, assetExtensions: adapter.assetExtensions };
let assets = createAssetRegistry({ assets: config.assets, ...registryOptions });
assets.report();

const processControl = adapter.name === 'vtuber' ? createVtsProcess({ env }) : undefined;
// Voz (Fase 2): se elige motor en segundo plano; mientras tanto Alba habla con el globo.
const voice = createVoice({ env, logger: { warn, log } });
// Efectos de sonido de las escenas ("sound" en scenes.json); ALBA_SOUNDS=false los apaga.
const sounds = createSoundBoard({ rootDir: root, env, logger: { warn } });
const app = createApp({ config, adapter, processControl, voice, sounds });
loader.onChange((next) => {
  config = next;
  app.updateConfig(next);
  assets = createAssetRegistry({ assets: next.assets, ...registryOptions });
  assets.report();
  log('config recargada');
});
loader.startWatching();

// ALBA_LOG_EVENTS=true muestra en esta terminal que evento llego, que regla
// disparo y que escena resulto. Util para ajustar reglas y probar clips.
const logEvents = env.ALBA_LOG_EVENTS === 'true';
const onEvent = !logEvents ? app.handleEvent : async (raw) => {
  const result = await app.handleEvent(raw);
  log(describeEvent(result));
  return result;
};
const onIntent = !logEvents ? app.handleIntent : async (raw) => {
  const result = await app.handleIntent(raw);
  const origin = raw?.command ? `comando "${raw.command}"` : `intencion ${raw?.intent}`;
  log(`${origin} -> ${describeApplied(result.applied, result.intent)}`);
  return result;
};

// Panel de control: silenciar la voz, guardar ajustes de .env y reiniciar.
let restarting = false;
async function onControl(body) {
  const action = body?.action;
  if (action === 'voice') {
    if (typeof body.muted !== 'boolean') throw new EventError('muted debe ser true o false');
    app.setVoiceMuted(body.muted);
    return { voice: app.voiceStatus() };
  }
  if (action === 'sounds') {
    if (typeof body.enabled !== 'boolean') throw new EventError('enabled debe ser true o false');
    return { sounds: app.setSoundsEnabled(body.enabled) };
  }
  if (action === 'rule') {
    // Escribe config/rules.json; el loader lo recarga en caliente.
    const result = setRuleEnabled(configDir, body.id, body.enabled);
    log(`regla ${result.id} ${result.enabled ? 'activada' : 'desactivada'} desde el panel`);
    return { rule: result };
  }
  if (action === 'settings' || action === 'restart') {
    const changes = action === 'settings' ? Object.entries(body.settings ?? {}) : [];
    if (action === 'settings' && !changes.length) throw new EventError('no hay ajustes que guardar');
    // Validar todo antes de escribir nada.
    for (const [key, value] of changes) validateSetting(key, value);
    const restart = action === 'restart' || body.restart === true;
    if (restart && body.confirmed !== true) {
      throw Object.assign(new Error('Reiniciar el bridge requiere confirmacion explicita'), { statusCode: 409 });
    }
    const envPath = path.join(root, '.env');
    for (const [key, value] of changes) setEnvValue(envPath, key, value);
    if (changes.length) log(`ajustes guardados en .env: ${changes.map(([key]) => key).join(', ')}`);
    if (!restart) return { saved: changes.map(([key]) => key), restart: false };
    if (!supervised) {
      return { saved: changes.map(([key]) => key), restart: false,
        notice: 'Este bridge no se arranco con npm start: reinicialo a mano para aplicar los cambios' };
    }
    if (!restarting) {
      restarting = true;
      setTimeout(() => void shutdown('reinicio pedido por el panel', RESTART_EXIT_CODE), 300).unref?.();
    }
    return { saved: changes.map(([key]) => key), restart: true, notice: 'Reiniciando el bridge…' };
  }
  throw new EventError('accion desconocida; usa voice, sounds, rule, settings o restart');
}

const server = createBridgeServer({
  port: bridgePort, token,
  getState: () => ({ ...app.getState(), bridge: { supervised, pid: process.pid } }),
  subscribe: app.onChange,
  onEvent, onIntent, onControl
});

const ticker = setInterval(() => app.tick(), 250);
ticker.unref?.();

try {
  const address = await server.start();
  log(`bridge escuchando en http://${address.address}:${address.port}`);
  log(`adapter: ${adapter.name} | intenciones: ${app.getState().intents.join(', ')}`);
} catch (err) {
  error(`no se pudo arrancar el bridge: ${err.message}`);
  process.exit(1);
}

// HTTP remains available while VTS is closed or awaiting user authorization.
void adapter.connect();
void voice.init().then((status) => {
  if (status.engine) log(`voz: ${status.engine} (${status.voice})${status.muted ? ', silenciada' : ''}`);
});

if (!token) {
  warn('ALBA_TOKEN esta vacio: el bridge rechazara todas las peticiones hasta configurarlo.');
}

async function shutdown(signal, exitCode = 0) {
  log(`${signal}: cerrando`);
  clearInterval(ticker);
  loader.stopWatching();
  app.stop();
  voice.close();
  sounds.close();
  await server.stop();
  await adapter.disconnect();
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
