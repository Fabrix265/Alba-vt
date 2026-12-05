import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canonicalTool, createTranslator, lastResponseFromTranscript, readTranscriptTail } from '../../clients/claude-code/translate.mjs';
import { runHook, shouldSkip } from '../../clients/claude-code/hook.mjs';
import { createBridgeClient } from '../../clients/http/client.mjs';
import { createBridgeServer } from '../../src/api/server.mjs';
import { normalizeEvent } from '../../src/core/events.mjs';

const types = (events) => events.map((event) => event.type);

test('claude-code: traduce hooks a eventos canonicos sin argumentos ni salidas', () => {
  const t = createTranslator();
  assert.deepEqual(types(t({ hook_event_name: 'SessionStart', source: 'startup' })), ['session.start']);
  assert.deepEqual(types(t({ hook_event_name: 'UserPromptSubmit', prompt: 'mi pregunta privada' })), ['session.busy']);
  const start = t({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'secreto' } });
  assert.deepEqual(start, [normalizeEvent({ source: 'claude-code', type: 'tool.start', tool: 'bash' })]);
  assert.deepEqual(types(t({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_response: { filePath: 'x' } })), ['tool.end', 'reasoning']);
  const failed = t({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', error: 'privado' });
  assert.deepEqual(types(failed), ['error']);
  assert.equal(JSON.stringify(failed).includes('privado'), false);
  assert.deepEqual(t({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', is_interrupt: true }), []);
  assert.deepEqual(types(t({ hook_event_name: 'Stop' })), ['session.idle']);
  assert.deepEqual(types(t({ hook_event_name: 'SessionEnd' })), ['session.idle']);
  assert.deepEqual(t({ hook_event_name: 'Notification', message: 'x' }), []);
  for (const event of [...start, ...failed]) assert.doesNotThrow(() => normalizeEvent(event));
});

test('claude-code: nombres de herramientas coinciden con las reglas existentes', () => {
  assert.equal(canonicalTool('Write'), 'write');
  assert.equal(canonicalTool('MultiEdit'), 'multiedit');
  assert.equal(canonicalTool('LS'), 'list');
  assert.equal(canonicalTool('WebFetch'), 'webfetch');
  assert.equal(canonicalTool('mcp__alba__avatar_say'), 'mcp__alba__avatar_say');
  assert.equal(canonicalTool(undefined), null);
});

test('claude-code: con speakResponses dice la ultima respuesta, sin codigo ni mensajes del usuario', () => {
  const transcript = [
    { type: 'user', message: { role: 'user', content: 'pregunta vieja' } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Respuesta vieja.' }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'pregunta nueva privada' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Voy a mirar.' }, { type: 'tool_use', name: 'Read', input: { file: 'secreto' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'contenido secreto' }] } },
    { type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'Subagente.' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Listo, **ya** quedo.\n```js\nconst clave = 1;\n```\nRevisa el panel.' }] } }
  ].map((entry) => JSON.stringify(entry)).join('\n');
  assert.equal(lastResponseFromTranscript(transcript), 'Voy a mirar.\n\nListo, **ya** quedo.\n```js\nconst clave = 1;\n```\nRevisa el panel.');

  const t = createTranslator({ speakResponses: true, readTranscript: (file) => (file === 't.jsonl' ? transcript : '') });
  const events = t({ hook_event_name: 'Stop', transcript_path: 't.jsonl' });
  assert.deepEqual(types(events), ['response.start', 'say', 'say', 'say', 'response.end', 'session.idle']);
  const said = events.filter((event) => event.type === 'say').map((event) => event.text);
  assert.deepEqual(said, ['Voy a mirar.', 'Listo, ya quedo.', 'Revisa el panel.']);
  assert.equal(JSON.stringify(events).includes('secreto'), false);
  assert.equal(JSON.stringify(events).includes('clave'), false);
  assert.deepEqual(types(t({ hook_event_name: 'Stop', last_assistant_message: 'Hecho.' })),
    ['response.start', 'say', 'response.end', 'session.idle']);
});

test('claude-code: lee solo el final del transcript y tolera archivos ausentes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-cc-'));
  const file = path.join(dir, 't.jsonl');
  fs.writeFileSync(file, `${'x'.repeat(100)}\n{"a":1}\n`);
  assert.equal(readTranscriptTail(file, { maxBytes: 12 }), '{"a":1}\n');
  assert.equal(readTranscriptTail(path.join(dir, 'no.jsonl')), '');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('claude-code: el hook reenvia en orden, autenticado, y nunca falla', async (t) => {
  const received = [];
  const server = createBridgeServer({ port: 0, token: 'test-token', getState: () => ({}),
    onEvent: (event) => { received.push(normalizeEvent(event)); } });
  const { port } = await server.start();
  t.after(() => server.stop());
  const env = { ALBA_BRIDGE_PORT: String(port), ALBA_TOKEN: 'test-token', ALBA_SPEAK_RESPONSES: 'false' };
  const result = await runHook({ raw: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write' }), env });
  assert.deepEqual(result, { sent: 2, reason: null });
  assert.deepEqual(received.map((event) => `${event.source}:${event.type}`), ['claude-code:tool.end', 'claude-code:reasoning']);

  assert.equal((await runHook({ raw: 'no es json', env })).reason, 'invalid-input');
  const down = createBridgeClient({ env: { ALBA_BRIDGE_PORT: '1', ALBA_TOKEN: 'x' }, fetchImpl: async () => { throw new Error('secret'); } });
  assert.deepEqual(await runHook({ raw: JSON.stringify({ hook_event_name: 'Stop' }), env, client: down }), { sent: 0, reason: 'bridge' });
});

test('claude-code: el hook global se calla en la carpeta de Alba si el proyecto trae hooks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alba-cc-'));
  assert.equal(shouldSkip({ global: true, cwd: dir, rootDir: dir }), false);
  fs.mkdirSync(path.join(dir, '.claude'));
  fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify({ hooks: { Stop: [] } }));
  assert.equal(shouldSkip({ global: true, cwd: dir, rootDir: dir }), true);
  assert.equal(shouldSkip({ global: false, cwd: dir, rootDir: dir }), false);
  assert.equal(shouldSkip({ global: true, cwd: os.tmpdir(), rootDir: dir }), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('claude-code: la configuracion del proyecto apunta al hook y al MCP', () => {
  const root = path.resolve(import.meta.dirname, '..', '..');
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8'));
  for (const event of ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop']) {
    assert.match(settings.hooks[event][0].hooks[0].command, /clients\/claude-code\/hook\.mjs/);
  }
  const mcp = JSON.parse(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8'));
  assert.deepEqual(mcp.mcpServers.alba.args, ['clients/mcp/server.mjs']);
});
