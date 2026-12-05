// Paquetes de avatar compartibles: una carpeta con alba-avatar.json y sus
// archivos (clips, props, sonidos). Se instalan en assets/avatars/<id>/
// (ignorado por git) y "usar" un avatar solo reescribe las rutas de
// config/assets.json y los campos de arte de config/scenes.json.
// Nada de esto se ejecuta: un paquete solo trae datos.
import fs from 'node:fs';
import path from 'node:path';
import { validate, assertValid } from '../../src/core/validate.mjs';
import { findAssetFile, isInside } from '../../src/core/paths.mjs';
import { SOUND_EXTENSIONS } from '../../src/core/assets.mjs';
import { supportedClipExtensions, supportedPropExtensions } from '../../src/adapters/pngtuber/formats.mjs';

export const MANIFEST = 'alba-avatar.json';
export const AVATARS_DIR = path.join('assets', 'avatars');
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_PACKAGE_BYTES = 200 * 1024 * 1024;
const EXTRA_FILES = /^(license|licence|readme|credits)(\.(md|txt))?$/i;
const SCENE_ART_FIELDS = ['clip', 'talkingClip', 'props', 'sound'];

export const EXTENSIONS = Object.freeze({
  clip: supportedClipExtensions(),
  item: supportedPropExtensions(),
  sound: [...SOUND_EXTENSIONS]
});

const fail = (message) => { throw Object.assign(new Error(message), { avatar: true }); };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const posix = (value) => value.split(path.sep).join('/');

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

function schema(rootDir, name) {
  return readJson(path.join(rootDir, 'config', 'schemas', `${name}.schema.json`));
}

// Lee y valida el manifiesto y cada archivo que declara. Devuelve la lista de
// archivos a copiar (rutas relativas al paquete).
export function inspectPackage(packageDir, { rootDir }) {
  const manifestFile = path.join(packageDir, MANIFEST);
  if (!fs.existsSync(manifestFile)) fail(`no encuentro ${MANIFEST} en ${packageDir}`);
  let manifest;
  try { manifest = readJson(manifestFile); } catch { fail(`${MANIFEST} no es JSON valido`); }
  const errors = validate(schema(rootDir, 'avatar'), manifest);
  if (errors.length) fail(`${MANIFEST} invalido: ${errors.slice(0, 3).map((e) => `${e.path || '/'} ${e.message}`).join('; ')}`);

  const files = new Set();
  let total = 0;
  for (const [id, asset] of Object.entries(manifest.assets)) {
    const relative = asset.file.replace(/\\/g, '/');
    const absolute = path.resolve(packageDir, relative);
    if (path.isAbsolute(relative) || relative.split('/').includes('..') || !isInside(packageDir, absolute) || absolute === path.resolve(packageDir)) {
      fail(`el recurso ${id} apunta fuera del paquete: ${asset.file}`);
    }
    if (!EXTENSIONS[asset.type].includes(path.extname(relative).toLowerCase())) {
      fail(`el recurso ${id} (${asset.type}) no tiene un formato admitido: ${asset.file}`);
    }
    let stat;
    try { stat = fs.lstatSync(absolute); } catch { fail(`falta el archivo del recurso ${id}: ${asset.file}`); }
    if (!stat.isFile()) fail(`el recurso ${id} no es un archivo normal: ${asset.file}`);
    if (stat.size > MAX_FILE_BYTES) fail(`el recurso ${id} pesa mas de 30 MiB`);
    if (!files.has(relative)) total += stat.size;
    files.add(relative);
  }
  if (total > MAX_PACKAGE_BYTES) fail('el paquete pesa mas de 200 MiB');
  for (const [sceneId, scene] of Object.entries(manifest.scenes ?? {})) {
    for (const ref of [scene.clip, scene.talkingClip, scene.sound, ...(scene.props ?? [])].filter(Boolean)) {
      if (!Object.hasOwn(manifest.assets, ref)) fail(`la escena ${sceneId} usa ${ref}, que no esta en "assets"`);
    }
  }
  for (const name of fs.readdirSync(packageDir)) {
    if (EXTRA_FILES.test(name) && fs.lstatSync(path.join(packageDir, name)).isFile()) files.add(name);
  }
  return { manifest, files: [...files] };
}

export function avatarDir(rootDir, id) {
  return path.join(rootDir, AVATARS_DIR, id);
}

export function installPackage(packageDir, { rootDir, force = false }) {
  const { manifest, files } = inspectPackage(path.resolve(packageDir), { rootDir });
  const target = avatarDir(rootDir, manifest.id);
  if (path.resolve(packageDir) === target) fail('ese paquete ya esta instalado en esa carpeta');
  if (fs.existsSync(target)) {
    if (!force) fail(`ya hay un avatar ${manifest.id}; usa --force para reemplazarlo`);
    fs.rmSync(target, { recursive: true, force: true });
  }
  for (const relative of [MANIFEST, ...files]) {
    const destination = path.join(target, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(packageDir, relative), destination);
  }
  return { manifest, target, files: files.length };
}

export function listInstalled(rootDir) {
  const base = path.join(rootDir, AVATARS_DIR);
  let names = [];
  try { names = fs.readdirSync(base); } catch { return []; }
  let assets = {};
  try { assets = readJson(path.join(rootDir, 'config', 'assets.json')); } catch { /* sin config */ }
  const used = new Set(Object.values(assets).map((asset) => (typeof asset?.file === 'string' ? asset.file : '')));
  return names.filter((name) => fs.existsSync(path.join(base, name, MANIFEST))).map((name) => {
    const manifest = readJson(path.join(base, name, MANIFEST));
    const prefix = `${posix(AVATARS_DIR)}/${name}/`;
    return { id: name, name: manifest.name, author: manifest.author, license: manifest.license,
      active: [...used].some((file) => file.startsWith(prefix)) };
  });
}

function backupConfig(rootDir, now) {
  const dir = path.join(rootDir, AVATARS_DIR, '.backup', new Date(now()).toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['assets', 'scenes', 'bindings']) {
    fs.copyFileSync(path.join(rootDir, 'config', `${name}.json`), path.join(dir, `${name}.json`));
  }
  return dir;
}

// Aplica un avatar instalado: rutas en assets.json, arte de las escenas y, si
// trae, los bindings de su modelo de VTS. Valida todo antes de escribir.
export function useAvatar(id, { rootDir, now = Date.now }) {
  const dir = avatarDir(rootDir, id);
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id) || !fs.existsSync(path.join(dir, MANIFEST))) fail(`no hay un avatar instalado con id ${id} (npm run avatar -- list)`);
  const { manifest } = inspectPackage(dir, { rootDir });
  const configDir = path.join(rootDir, 'config');
  const assets = readJson(path.join(configDir, 'assets.json'));
  const scenesFile = readJson(path.join(configDir, 'scenes.json'));
  const bindings = readJson(path.join(configDir, 'bindings.json'));
  const notes = [];

  for (const [assetId, asset] of Object.entries(manifest.assets)) {
    assets[assetId] = { ...asset, file: `${posix(AVATARS_DIR)}/${id}/${asset.file.replace(/\\/g, '/')}` };
  }
  for (const [sceneId, scene] of Object.entries(manifest.scenes ?? {})) {
    const current = scenesFile.scenes[sceneId];
    if (!current) {
      if (!scene.layer) { notes.push(`escena ${sceneId} no existe y el paquete no dice su "layer": la omito`); continue; }
      scenesFile.scenes[sceneId] = { ...scene };
      notes.push(`escena nueva: ${sceneId}`);
      continue;
    }
    for (const field of SCENE_ART_FIELDS) if (scene[field] !== undefined) current[field] = scene[field];
  }
  if (manifest.model) bindings.models = { ...(bindings.models ?? {}), [id]: manifest.model };

  assertValid(schema(rootDir, 'assets'), assets, 'assets.json');
  assertValid(schema(rootDir, 'scenes'), scenesFile, 'scenes.json');
  assertValid(schema(rootDir, 'bindings'), bindings, 'bindings.json');
  const backup = backupConfig(rootDir, now);
  writeJsonAtomic(path.join(configDir, 'assets.json'), assets);
  writeJsonAtomic(path.join(configDir, 'scenes.json'), scenesFile);
  if (manifest.model) writeJsonAtomic(path.join(configDir, 'bindings.json'), bindings);
  return { manifest, backup, notes };
}

export function removeAvatar(id, { rootDir }) {
  const entry = listInstalled(rootDir).find((avatar) => avatar.id === id);
  if (!entry) fail(`no hay un avatar instalado con id ${id}`);
  if (entry.active) fail(`${id} esta en uso: cambia a otro avatar antes de borrarlo`);
  fs.rmSync(avatarDir(rootDir, id), { recursive: true, force: true });
  return entry;
}

// Crea un paquete con el arte que usa la configuracion actual.
export function packCurrent(outDir, { rootDir, id, name, author, license, link, version = '1.0.0', model = null }) {
  const out = path.resolve(outDir);
  if (fs.existsSync(out) && fs.readdirSync(out).length) fail(`${out} ya existe y no esta vacia`);
  const configDir = path.join(rootDir, 'config');
  const assets = readJson(path.join(configDir, 'assets.json'));
  const { scenes } = readJson(path.join(configDir, 'scenes.json'));
  const manifest = { $schema: 'https://raw.githubusercontent.com/Fabrix265/Alba-vt/main/config/schemas/avatar.schema.json',
    id, name, version, author, license, ...(link ? { link } : {}), mode: 'pngtuber', assets: {}, scenes: {} };
  const copies = [];
  const used = new Set();
  for (const [assetId, asset] of Object.entries(assets)) {
    if (assetId.startsWith('$') || !EXTENSIONS[asset?.type]) continue;
    const found = findAssetFile(rootDir, asset.file, EXTENSIONS[asset.type]);
    if (!found.path) continue;
    const folder = { clip: 'clips', item: 'props', sound: 'sounds' }[asset.type];
    let file = `${folder}/${path.basename(found.path)}`;
    for (let n = 2; used.has(file); n++) file = `${folder}/${n}-${path.basename(found.path)}`;
    used.add(file);
    const { file: _old, ...rest } = asset;
    manifest.assets[assetId] = { ...rest, file };
    copies.push([found.path, path.join(out, file)]);
  }
  if (!copies.length) fail('no hay archivos de arte en assets/ que empaquetar');
  for (const [sceneId, scene] of Object.entries(scenes)) {
    const art = {};
    for (const field of SCENE_ART_FIELDS) {
      const value = scene[field];
      if (Array.isArray(value)) { const kept = value.filter((ref) => manifest.assets[ref]); if (kept.length) art[field] = kept; }
      else if (value && manifest.assets[value]) art[field] = value;
    }
    if (Object.keys(art).length) manifest.scenes[sceneId] = art;
  }
  if (model) {
    const bindings = readJson(path.join(configDir, 'bindings.json'));
    if (!bindings.models?.[model]) fail(`no hay bindings.models.${model}`);
    manifest.model = bindings.models[model];
    manifest.mode = 'both';
  }
  const errors = validate(schema(rootDir, 'avatar'), manifest);
  if (errors.length) fail(`datos invalidos: ${errors.slice(0, 3).map((e) => `${e.path || '/'} ${e.message}`).join('; ')}`);
  for (const [from, to] of copies) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  writeJsonAtomic(path.join(out, MANIFEST), manifest);
  return { manifest, out, files: copies.length };
}

export function creditsRow(manifest) {
  return `| ${manifest.name} (${manifest.id}) | ${manifest.author} | ${manifest.link ?? ''} | ${manifest.license} |`;
}
