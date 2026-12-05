# Primeros pasos

De cero a ver a Alba reaccionando a tu agente. Para el detalle de cada parte
hay enlaces en cada paso.

## 1. Prepara el proyecto

Necesitas **Node.js 24 o superior** (`node --version`).

### Instalación rápida

```powershell
npm run setup
```

Instala las dependencias, crea `.env` con un `ALBA_TOKEN` aleatorio, te pregunta
el modo y revisa la voz. Al final te ofrece (y solo si respondes que sí):

- conectar **opencode** y **Claude Code** en cualquier carpeta;
- instalar el comando `alba` en tu terminal.

Sin preguntas: `npm run setup -- --mode pngtuber --opencode --claude --yes`.
Todo lo que toca fuera de esta carpeta se deshace con
`npm run setup -- --uninstall`. Si usas la instalación rápida, salta al
[paso 3](#3-diagnóstico).

### Instalación manual

```powershell
npm install
Copy-Item .env.example .env
```

Abre `.env` y pon una clave larga e inventada en `ALBA_TOKEN`, por ejemplo
generada con:

```powershell
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

Esa clave es la que usan opencode, la CLI y la ventana para hablar con Alba.
`.env` nunca se sube a git.

## 2. Elige el modo

En `.env`, `ALBA_ADAPTER`:

| Modo | Qué necesitas | Guía |
|---|---|---|
| `pngtuber` | Tus imágenes o videos en `assets/pngtuber/` (con uno basta: `idle`) | [Modo PNGTuber](pngtuber.md) |
| `vtuber` | VTube Studio con un modelo y *Allow Plugin API access* | [Adapter de VTube Studio](vts-adapter.md) |
| `fake` | Nada; no se ve nada, sirve para probar | — |

Cambiar de modo = editar esa línea y reiniciar `npm start`.

## 3. Diagnóstico

```powershell
npm run doctor
```

Arregla los `[ERROR]`. Los `[AVISO]` son opcionales. En modo VTuber, la primera
vez acepta el popup «Alba» en VTube Studio.

## 4. Arranca

```powershell
npm start
```

Déjala abierta. En modo PNGTuber se abre la ventana de Alba. Para manejarla sin
comandos, abre el [panel](panel.md) con `npm run panel`. En otra terminal:

```powershell
npm run demo
npm run alba -- hello
npm run alba -- list
```

## 5. Conecta tu agente

Abre opencode o Claude Code **desde la carpeta de Alba** (o en cualquier
carpeta si lo conectaste con `npm run setup`), pídele algo y comprueba:

```powershell
npm run alba -- status
```

Debe aparecer una línea `opencode` o `claude-code`. Detalles en
[Conectar opencode](opencode.md) y [Conectar Claude Code](claude-code.md).

## 6. Dale voz (opcional)

Para que Alba hable en voz alta en español, instala edge-tts (`pip install
edge-tts`) o una voz de Windows en español. Detalles en [Voz de Alba](voice.md).

## 7. Hazla tuya

- [Crea tus propias cosas](customize.md): expresiones, reacciones, comandos y sonidos.
- [Paquetes de avatar](avatar-packages.md): instala la Alba de otra persona o comparte la tuya.
- [Cómo probar Alba](testing.md): la lista completa de comprobaciones.
- [Referencia de configuración](config-reference.md): todos los campos.
