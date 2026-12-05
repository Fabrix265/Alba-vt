#!/usr/bin/env node
// npm run avatar -- <comando>: instala, usa, crea y borra paquetes de avatar.
// Ver docs/avatar-packages.md.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  creditsRow, installPackage, listInstalled, packCurrent, removeAvatar, useAvatar
} from './lib/avatar-package.mjs';

const HELP = `npm run avatar -- <comando>

  list                          avatares instalados (* = en uso)
  install <carpeta> [--use] [--force]
                                copia un paquete a assets/avatars/<id>/ (y lo usa con --use)
  use <id>                      cambia a ese avatar (respalda la config en assets/avatars/.backup/)
  pack <carpeta> --id <id> --name <nombre> --author <autor> --license <licencia> [--link <url>] [--model <clave>]
                                crea un paquete con el arte que usas ahora
  remove <id>                   borra un avatar instalado que no este en uso`;

export function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--use' || arg === '--force') flags[arg.slice(2)] = true;
    else if (arg.startsWith('--')) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`falta el valor de ${arg}`);
      flags[arg.slice(2)] = value;
      index++;
    } else rest.push(arg);
  }
  return { flags, rest };
}

export function runAvatar(args, { rootDir, write = console.log }) {
  const [command, ...tail] = args;
  const { flags, rest } = parseFlags(tail);
  switch (command) {
    case 'list': {
      const avatars = listInstalled(rootDir);
      if (!avatars.length) write('No hay avatares instalados. Instala uno con: npm run avatar -- install <carpeta>');
      for (const avatar of avatars) write(`${avatar.active ? '*' : ' '} ${avatar.id} | ${avatar.name} | ${avatar.author} | ${avatar.license}`);
      return 0;
    }
    case 'install': {
      if (!rest[0]) throw new Error('indica la carpeta del paquete');
      const result = installPackage(rest[0], { rootDir, force: flags.force === true });
      write(`✔ ${result.manifest.name} (${result.manifest.id}) instalado en ${path.relative(rootDir, result.target)} (${result.files} archivos)`);
      write(`  Licencia: ${result.manifest.license} — respétala. Fila para CREDITS.md:\n  ${creditsRow(result.manifest)}`);
      if (flags.use) return runAvatar(['use', result.manifest.id], { rootDir, write });
      write(`  Para usarlo: npm run avatar -- use ${result.manifest.id}`);
      return 0;
    }
    case 'use': {
      if (!rest[0]) throw new Error('indica el id del avatar (npm run avatar -- list)');
      const result = useAvatar(rest[0], { rootDir });
      write(`✔ Alba usa ahora ${result.manifest.name}. La config anterior quedo en ${path.relative(rootDir, result.backup)}`);
      for (const note of result.notes) write(`  · ${note}`);
      write('  El bridge recarga los JSON solo; si la ventana PNGTuber no cambia, usa "Reconectar" en su bandeja.');
      return 0;
    }
    case 'pack': {
      if (!rest[0]) throw new Error('indica la carpeta de salida');
      for (const key of ['id', 'name', 'author', 'license']) if (!flags[key]) throw new Error(`falta --${key}`);
      const result = packCurrent(rest[0], { rootDir, id: flags.id, name: flags.name, author: flags.author,
        license: flags.license, link: flags.link, model: flags.model ?? null });
      write(`✔ paquete ${result.manifest.id} creado en ${result.out} (${result.files} archivos)`);
      write('  Antes de compartirlo: comprueba que la licencia del arte permite redistribuirlo y agrega un LICENSE.');
      return 0;
    }
    case 'remove': {
      if (!rest[0]) throw new Error('indica el id del avatar');
      const entry = removeAvatar(rest[0], { rootDir });
      write(`✔ ${entry.id} borrado`);
      return 0;
    }
    case undefined:
    case 'help':
    case '--help':
      write(HELP);
      return 0;
    default:
      throw new Error(`comando desconocido: ${command} (usa npm run avatar -- help)`);
  }
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try { process.exitCode = runAvatar(process.argv.slice(2), { rootDir }); }
  catch (error) { console.error(`Alba avatar: ${error.message}`); process.exitCode = 1; }
}
