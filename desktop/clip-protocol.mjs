import fs from 'node:fs';
import path from 'node:path';
import { resolveAssetPath } from '../src/core/paths.mjs';

// Protocolo alba-clip://local/<ruta>: sirve solo archivos de assets/ con un tipo
// conocido. Lo usan la ventana PNGTuber (clips y props) y el panel (vistas previas).
export const CLIP_SCHEME = 'alba-clip';
export const MIME = Object.freeze({
  '.png': 'image/png', '.gif': 'image/gif', '.apng': 'image/apng', '.webp': 'image/webp',
  '.webm': 'video/webm', '.mp4': 'video/mp4'
});

export function registerClipScheme(protocol) {
  protocol.registerSchemesAsPrivileged([
    { scheme: CLIP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
  ]);
}

// Ruta absoluta y tipo para una URL alba-clip, o null si no se puede servir.
export function resolveClipRequest(root, url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== `${CLIP_SCHEME}:`) return null;
    const relative = parsed.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part)).join(path.sep);
    const absolute = resolveAssetPath(root, relative);
    const type = absolute ? MIME[path.extname(absolute).toLowerCase()] : null;
    return absolute && type ? { path: absolute, type } : null;
  } catch {
    return null;
  }
}

export function handleClipProtocol(protocol, root) {
  protocol.handle(CLIP_SCHEME, async (request) => {
    const target = resolveClipRequest(root, request.url);
    if (!target) return new Response('no encontrado', { status: 404 });
    try {
      const data = await fs.promises.readFile(target.path);
      return new Response(data, { headers: { 'content-type': target.type, 'cache-control': 'no-cache' } });
    } catch {
      return new Response('no encontrado', { status: 404 });
    }
  });
}
