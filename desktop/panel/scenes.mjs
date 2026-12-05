import fs from 'node:fs';
import path from 'node:path';
import { resolveClip } from '../../src/adapters/pngtuber/resolve.mjs';

// Escenas que no se "prueban" desde la vista previa: cambian el estado de sueno.
const NOT_PREVIEWABLE = new Set(['sleep', 'deep_sleep', 'wake']);

// Lista para la vista previa del panel: cada escena con su clip (si existe),
// su hotkey (VTuber) y su descripcion. Solo lee config/; no cambia nada.
export function scenePreviews({ scenes = {}, assets = {}, rootDir } = {}) {
  return Object.entries(scenes)
    .filter(([id]) => !NOT_PREVIEWABLE.has(id))
    .map(([id, scene]) => {
      const clipId = scene.clip ?? id;
      const resource = Object.hasOwn(assets, clipId) ? { ...assets[clipId], id: clipId } : null;
      const { clip, reason } = resolveClip(resource, { rootDir });
      return {
        id, layer: scene.layer, description: scene.description ?? null,
        clip: clip ? { file: clip.file, kind: clip.kind } : null,
        clipMissing: clip ? null : (resource ? reason : 'sin clip declarado'),
        hotkey: scene.hotkey ?? null, sound: scene.sound ?? null, props: scene.props ?? []
      };
    });
}

export function readScenePreviews(rootDir) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(rootDir, 'config', `${name}.json`), 'utf8'));
  return scenePreviews({ scenes: read('scenes').scenes, assets: read('assets'), rootDir });
}
