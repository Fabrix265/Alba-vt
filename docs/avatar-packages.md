# Paquetes de avatar

Un **paquete de avatar** es una carpeta con el arte de Alba (clips PNGTuber,
props y sonidos) y un archivo `alba-avatar.json` que dice qué es cada cosa,
quién lo hizo y con qué licencia. Sirve para compartir tu Alba o probar la de
otra persona sin editar la configuración a mano.

Un paquete **solo trae datos**: Alba copia los archivos declarados (y un
`LICENSE`/`README` si hay) y nunca ejecuta nada de él.

## Instalar y usar un avatar

```powershell
npm run avatar -- install C:\Descargas\alba-chibi --use
```

- `install` revisa el paquete y lo copia a `assets/avatars/<id>/` (ignorado por
  git). Muestra la licencia y una fila lista para pegar en `CREDITS.md`.
- `--use` (o después `npm run avatar -- use <id>`) hace que Alba lo use:
  cambia las rutas de esos recursos en `config/assets.json` y el arte de las
  escenas (`clip`, `talkingClip`, `props`, `sound`) en `config/scenes.json`.
  No toca capas, duraciones, reglas ni comandos.
- Antes de cambiar nada guarda tu configuración en
  `assets/avatars/.backup/<fecha>/`. Para volver atrás, copia esos tres JSON a
  `config/`.
- El bridge recarga los JSON solo. Si la ventana PNGTuber no cambia de clip,
  usa «Reconectar» en su icono de la bandeja.

Si el paquete viene comprimido (`.zip`), descomprímelo primero.

Otros comandos:

```powershell
npm run avatar -- list          # instalados; * = el que se usa ahora
npm run avatar -- remove <id>   # borra uno que no esté en uso
```

## Compartir tu Alba

```powershell
npm run avatar -- pack ..\mi-alba --id mi-alba --name "Mi Alba" --author "Tu nombre" --license CC-BY-4.0 --link https://tu-pagina
```

`pack` toma todos los clips, props y sonidos de `config/assets.json` cuyos
archivos existen, los copia a la carpeta de salida (`clips/`, `props/`,
`sounds/`) y escribe `alba-avatar.json` con el arte de cada escena. Con
`--model <clave>` incluye también los bindings de ese modelo de VTube Studio
(`config/bindings.json` → `models.<clave>`).

**Antes de compartirlo:** comprueba que **tienes derecho a redistribuir** ese
arte (si es tuyo, elige una licencia; si es de otra persona, su licencia debe
permitirlo) y agrega un archivo `LICENSE` a la carpeta.

## El formato: `alba-avatar.json`

```json
{
  "id": "alba-chibi",
  "name": "Alba chibi",
  "version": "1.0.0",
  "author": "Autora",
  "license": "CC-BY-4.0",
  "link": "https://example.com/alba-chibi",
  "mode": "pngtuber",
  "assets": {
    "idle": { "type": "clip", "file": "clips/idle.gif", "fit": "contain", "loop": true },
    "idle_talk": { "type": "clip", "file": "clips/idle_talk.gif" },
    "mug": { "type": "item", "file": "props/mug.png", "position": { "x": 0.35, "y": -0.15 }, "size": 0.2 },
    "tada": { "type": "sound", "file": "sounds/tada.mp3", "volume": 0.6 }
  },
  "scenes": {
    "idle": { "clip": "idle", "talkingClip": "idle_talk" },
    "celebrate": { "sound": "tada" },
    "saludo": { "layer": "transient", "clip": "idle", "durationMs": 1500 }
  },
  "model": { "match": ["alba chibi"], "hotkeys": { "sad": "…id del hotkey…" } }
}
```

| Campo | Obligatorio | Qué es |
|---|---|---|
| `id` | sí | Minúsculas, números, `-` y `_` (máx. 40). Nombre de la carpeta en `assets/avatars/` |
| `name`, `author`, `license` | sí | Para `npm run avatar -- list` y `CREDITS.md` |
| `version`, `link`, `description` | no | Información para quien lo instala |
| `mode` | no | `pngtuber`, `vtuber` o `both` (solo informativo) |
| `assets` | sí | Recursos por id, igual que en `config/assets.json`, con `file` **relativo al paquete** |
| `scenes` | no | Arte por escena: `clip`, `talkingClip`, `props`, `sound`. Una escena que no existe se crea solo si trae `layer` |
| `model` | no | Bindings de un modelo de VTube Studio; se guardan en `bindings.json` → `models.<id>` |

Reglas que revisa `install`:

- Cada `file` debe estar dentro de la carpeta del paquete (sin `..` ni rutas
  absolutas) y existir.
- Formatos: clips `.png .gif .apng .webp .webm .mp4`; props `.png .gif .apng
  .webp`; sonidos `.wav .mp3 .ogg .oga .flac`.
- Hasta 30 MiB por archivo y 200 MiB por paquete.
- Las escenas solo pueden usar ids declarados en `assets`.

El schema completo está en
[`config/schemas/avatar.schema.json`](../config/schemas/avatar.schema.json);
ponlo en `"$schema"` para tener autocompletado en tu editor.

## Modelos Live2D

Los modelos de VTube Studio se importan en VTube Studio (cada uno con su
licencia). Un paquete puede traer los **bindings** de ese modelo (`model`)
para que las expresiones de Alba usen sus hotkeys; los IDs de hotkey salen de
`npm run alba -- hotkeys`. Ver [Añadir un modelo](adding-a-model.md).
