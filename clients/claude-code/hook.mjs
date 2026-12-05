#!/usr/bin/env node
// Hook de Claude Code: lee el evento JSON de stdin, lo traduce al esquema
// canonico y lo reenvia al bridge local. Es "tonto": ninguna logica de
// comportamiento vive aqui. Nunca escribe en stdout (Claude Code lo usaria
// como contexto) y siempre termina con codigo 0: Alba no puede frenar al agente.
import fs from 'node:fs';
import path from 'node:path';
import { createBridgeClient } from '../http/client.mjs';
import { isMain, projectRoot, readEnvironment } from '../../src/environment.mjs';
import { createTranslator } from './translate.mjs';

const MAX_INPUT_BYTES = 1024 * 1024;

export function readStdin(stream = process.stdin, { maxBytes = MAX_INPUT_BYTES } = {}) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    stream.on('data', (chunk) => {
      size += chunk.length;
      if (size <= maxBytes) chunks.push(chunk);
    });
    stream.on('end', () => resolve(size <= maxBytes ? Buffer.concat(chunks).toString('utf8') : ''));
    stream.on('error', () => resolve(''));
  });
}

function samePath(a, b) {
  if (!a || !b) return false;
  const normalize = (value) => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return normalize(a) === normalize(b);
}

// El hook global (instalado con npm run setup) se calla en la carpeta de Alba
// cuando el proyecto ya trae sus propios hooks, para no duplicar eventos.
export function shouldSkip({ global, cwd, rootDir = projectRoot }) {
  if (!global || !samePath(cwd, rootDir)) return false;
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(rootDir, '.claude', 'settings.json'), 'utf8'));
    return Boolean(settings?.hooks && Object.keys(settings.hooks).length);
  } catch {
    return false;
  }
}

export async function runHook({ raw, args = [], env, client, rootDir = projectRoot } = {}) {
  let input;
  try { input = JSON.parse(raw); } catch { return { sent: 0, reason: 'invalid-input' }; }
  if (!input || typeof input !== 'object') return { sent: 0, reason: 'invalid-input' };
  if (shouldSkip({ global: args.includes('--global'), cwd: input.cwd, rootDir })) return { sent: 0, reason: 'project-hooks' };
  let settings;
  try { settings = env ?? readEnvironment({ rootDir }); } catch { return { sent: 0, reason: 'env' }; }
  const translate = createTranslator({ speakResponses: settings.ALBA_SPEAK_RESPONSES === 'true' });
  const events = translate(input);
  if (!events.length) return { sent: 0, reason: 'no-events' };
  let bridge;
  try { bridge = client ?? createBridgeClient({ env: settings, timeoutMs: 1000 }); } catch { return { sent: 0, reason: 'env' }; }
  let sent = 0;
  for (const event of events) {
    try { await bridge.event(event); sent++; } catch { return { sent, reason: 'bridge' }; }
  }
  return { sent, reason: null };
}

if (isMain(import.meta.url)) {
  try { await runHook({ raw: await readStdin(), args: process.argv.slice(2) }); } catch { /* nunca molesta al agente */ }
  process.exitCode = 0;
}
