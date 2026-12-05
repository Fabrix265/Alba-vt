import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, prepareEnv, readEnvKey } from '../../scripts/setup.mjs';
import {
  claudeHookCommand, installClaude, installOpencode, MARKER, opencodePluginSource, uninstallClaude, uninstallOpencode
} from '../../scripts/lib/integrations.mjs';
import { projectPluginActive } from '../../clients/opencode/global.mjs';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'alba-setup-'));
const root = path.resolve(import.meta.dirname, '..', '..');

test('setup: opciones validas y errores claros', () => {
  assert.deepEqual(parseArgs(['--mode', 'vtuber', '--claude', '--yes']).mode, 'vtuber');
  assert.equal(parseArgs(['--mode=pngtuber']).mode, 'pngtuber');
  assert.throws(() => parseArgs(['--mode', 'otro']), /--mode/);
  assert.throws(() => parseArgs(['--rm-rf']), /opcion desconocida/);
});

test('setup: crea .env, genera token una sola vez y cambia el modo', () => {
  const dir = temp();
  fs.writeFileSync(path.join(dir, '.env.example'), 'ALBA_ADAPTER=vtuber\nALBA_TOKEN=\n');
  const first = prepareEnv({ rootDir: dir, mode: 'pngtuber', random: () => 'tok1' });
  assert.equal(first.length, 3);
  assert.equal(readEnvKey(path.join(dir, '.env'), 'ALBA_TOKEN'), 'tok1');
  assert.equal(readEnvKey(path.join(dir, '.env'), 'ALBA_ADAPTER'), 'pngtuber');
  assert.deepEqual(prepareEnv({ rootDir: dir, mode: 'pngtuber', random: () => 'tok2' }), []);
  assert.equal(readEnvKey(path.join(dir, '.env'), 'ALBA_TOKEN'), 'tok1', 'nunca reemplaza un token existente');
  assert.equal(JSON.stringify(first).includes('tok1'), false, 'no muestra el token');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('setup: plugin y MCP globales de opencode, idempotentes y reversibles', () => {
  const dir = temp();
  fs.writeFileSync(path.join(dir, 'opencode.json'), JSON.stringify({ theme: 'x', mcp: { otro: { type: 'local' } } }));
  const result = installOpencode({ rootDir: root, configDir: dir });
  assert.equal(result.done.length, 2);
  const plugin = fs.readFileSync(path.join(dir, 'plugins', 'alba.js'), 'utf8');
  assert.equal(plugin, opencodePluginSource(root));
  assert.match(plugin, /file:\/\/.*clients\/opencode\/global\.mjs/);
  installOpencode({ rootDir: root, configDir: dir });
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8'));
  assert.equal(config.theme, 'x');
  assert.ok(config.mcp.otro);
  assert.match(config.mcp.alba.command.at(-1), /clients\/mcp\/server\.mjs$/);
  assert.ok(fs.existsSync(path.join(dir, 'opencode.json.alba-backup')));

  uninstallOpencode({ rootDir: root, configDir: dir });
  assert.equal(fs.existsSync(path.join(dir, 'plugins', 'alba.js')), false);
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8'));
  assert.equal(after.mcp.alba, undefined);
  assert.ok(after.mcp.otro);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('setup: no pisa un plugin ajeno ni una config jsonc', () => {
  const dir = temp();
  fs.mkdirSync(path.join(dir, 'plugins'));
  fs.writeFileSync(path.join(dir, 'plugins', 'alba.js'), 'mio');
  fs.writeFileSync(path.join(dir, 'opencode.jsonc'), '{ // comentario\n}');
  const result = installOpencode({ rootDir: root, configDir: dir });
  assert.deepEqual(result.done, []);
  assert.equal(result.notes.length, 2);
  assert.equal(fs.readFileSync(path.join(dir, 'plugins', 'alba.js'), 'utf8'), 'mio');
  assert.equal(MARKER.length > 0, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('setup: hooks globales de Claude Code conservan los ajenos y se quitan limpios', () => {
  const dir = temp();
  const own = { type: 'command', command: 'echo mio' };
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [own] }] } }));
  installClaude({ rootDir: root, configDir: dir });
  installClaude({ rootDir: root, configDir: dir });
  const settings = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.equal(settings.model, 'x');
  assert.equal(settings.hooks.Stop.length, 2, 'el hook ajeno y uno solo de Alba');
  assert.equal(settings.hooks.PreToolUse.length, 1);
  assert.equal(settings.hooks.PreToolUse[0].matcher, '*');
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].command, claudeHookCommand(root));
  assert.match(claudeHookCommand(root), /^node ".*\/clients\/claude-code\/hook\.mjs" --global$/);

  uninstallClaude({ configDir: dir });
  const after = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.deepEqual(after.hooks, { Stop: [{ hooks: [own] }] });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('opencode global: se calla en la carpeta de Alba para no duplicar eventos', () => {
  assert.equal(projectPluginActive(root, root), true);
  assert.equal(projectPluginActive(os.tmpdir(), root), false);
});
