# Alba-vt

**Una presencia VTuber o PNGTuber para tu agente de código.**

Alba es un personaje 2D que reacciona en tiempo real a lo que hace tu agente: piensa cuando el agente piensa, lee cuando lee, se pone a teclear cuando programa, dice la respuesta del agente en su globo, se enoja o se pone triste cuando hay errores, y se va a dormir cuando se lo pides. Puede ser un modelo Live2D en [VTube Studio](https://denchisoft.com/) o una ventana PNGTuber transparente en tu escritorio. No es un chatbot aparte: es la cara del agente que ya usas.

> **Estado:** Fase 0, modo PNGTuber, voz (Fase 2) y panel de control terminados. Incluye bridge, adapters VTube Studio y PNGTuber, doctor por modo, clientes para opencode y Claude Code, CLI, HTTP, MCP por stdio sin SDK, demo, instalador de un comando y paquetes de avatar compartibles (ver [Roadmap](#roadmap)). ¿Primera vez? Empieza por [Primeros pasos](docs/getting-started.md). Proyecto no oficial: no está afiliado a VTube Studio, Live2D, opencode ni Anthropic.

## Qué hace

- **Reacciona a tu agente.** Eventos como "ejecutando un comando", "editando un archivo" o "error" se convierten en expresiones, movimientos y objetos en pantalla.
- **Dos modos, el mismo motor.** `vtuber` usa Live2D y VTube Studio; `pngtuber` usa clips y una ventana de escritorio. El modo `fake` sirve para demos y tests sin abrir nada.
- **Tranquila por diseño.** Cooldowns, duraciones mínimas y *debounce* evitan que parpadee con cada evento.
- **Dormir y despertar.** `sleep` la pausa; `deep_sleep` puede cerrar VTube Studio si habilitas el control de procesos y confirmas esa operación. Por defecto se degrada a `sleep`.
- **Todo es configuración.** Comportamientos, comandos, props, clips y modelos se agregan editando JSON, con recarga en caliente. No hay que tocar código.
- **Cambia de avatar.** Cada modelo Live2D tiene sus propios *bindings*; si le falta una expresión, Alba degrada con parámetros estándar en vez de romperse. En PNGTuber, cada escena elige un clip.
- **Agnóstico al agente.** El núcleo no sabe quién le habla. Hoy: opencode y Claude Code, en esta carpeta o en cualquier proyecto. Cualquier cosa que pueda hacer un POST también sirve.
- **Sonidos, props y atajo para dormir.** Cada escena puede sonar al empezar y mostrar objetos (también en la ventana PNGTuber); `Ctrl+Alt+D` la duerme o despierta desde cualquier programa.
- **Avatares para compartir.** Empaqueta tu arte con autor y licencia y otra persona lo instala con un comando.

## Cómo funciona

```
 opencode / Claude Code / Codex / curl / CLI
                 │  (eventos nativos)
                 ▼
        clients/*  ── traducen a ──►  evento canónico
                                          │
                                          ▼
                     Bridge local (127.0.0.1:8790)
        rules.json ► director de escena (base · activity · transient · props)
                                          │  (intenciones: "coding", "error"…)
                                          ▼
                        adapter vtuber  ──►  VTube Studio (WebSocket, puerto 8001)
                        adapter pngtuber ──►  ventana Electron (WebSocket, puerto 8791)
                        adapter fake    ──►  registro para demo y tests
```

- El **plugin del agente es tonto**: solo reenvía eventos por HTTP. La lógica vive en el bridge, así que cambias el comportamiento sin reiniciar el agente.
- El bridge envía **intenciones**, no comandos de VTube Studio. Cada adapter las traduce a su propio medio.

## Documentación

| Quiero… | Guía |
|---|---|
| Ponerla en marcha desde cero | [Primeros pasos](docs/getting-started.md) |
| Usar el modo PNGTuber | [Modo PNGTuber](docs/pngtuber.md) |
| Usar el modo VTuber | [Adapter de VTube Studio](docs/vts-adapter.md) |
| Instalarla en un paso | [Primeros pasos → Instalación rápida](docs/getting-started.md) |
| Saber si está conectada a opencode | [Conectar opencode](docs/opencode.md) |
| Usarla con Claude Code | [Conectar Claude Code](docs/claude-code.md) |
| Compartir o instalar un avatar | [Paquetes de avatar](docs/avatar-packages.md) |
| Crear expresiones, reacciones, comandos y frases propias | [Crea tus propias cosas](docs/customize.md) |
| Conectar otro modelo Live2D | [Añadir un modelo](docs/adding-a-model.md) |
| Añadir clips o props | [Añadir un recurso](docs/adding-an-asset.md) |
| Crear o renombrar comandos `alba …` | [Añadir y personalizar comandos](docs/adding-a-command.md) |
| Conectar otro agente | [Añadir un cliente](docs/adding-a-client.md) |
| Probar que todo funciona | [Cómo probar Alba](docs/testing.md) |
| Consultar todos los campos de config | [Referencia de configuración](docs/config-reference.md) |
| Ver la demo | [Demo](docs/demo.md) |
| Darle voz | [Voz de Alba](docs/voice.md) |
| Manejarla sin comandos | [Panel de control](docs/panel.md) |
| Notas de etapas anteriores | [Historial](docs/history/README.md) |

## Requisitos

- Node.js 24 o superior
- Un agente compatible (opencode o Claude Code) o cualquier cliente HTTP
- Windows, macOS o Linux (la voz de Windows y VTube Studio dependen de cada sistema; ver [Voz](docs/voice.md))
- **Modo VTuber:** [VTube Studio](https://store.steampowered.com/app/1325860/VTube_Studio/) instalado, con un modelo cargado
- **Modo PNGTuber:** clips propios en `assets/pngtuber/` y Electron (se instala como dependencia opcional con `npm install`)
- Opcional en VTuber: imágenes PNG para los props (teclado, taza…)

## Instalación

```bash
git clone https://github.com/Fabrix265/Alba-vt.git alba-vt
cd alba-vt
npm run setup
```

`npm run setup` instala las dependencias, crea `.env` con un `ALBA_TOKEN` aleatorio, te pregunta el modo (PNGTuber o VTuber), revisa la voz y, **solo si dices que sí**, conecta Alba con opencode y Claude Code en cualquier carpeta y deja el comando `alba` en tu terminal. Sin preguntas: `npm run setup -- --mode pngtuber --claude --yes`. Para deshacer lo que instaló fuera de la carpeta: `npm run setup -- --uninstall`. Todas las opciones: `npm run setup -- --help`.

<details>
<summary>Instalación manual</summary>

```bash
npm install
cp .env.example .env      # en Windows (cmd): copy .env.example .env
```

Abre `.env` y escribe una clave larga e inventada en `ALBA_TOKEN` (los clientes la usan para hablar con el bridge). [Primeros pasos](docs/getting-started.md) muestra cómo generarla.
</details>

### 1. Elegir modo

En `.env`, `ALBA_ADAPTER` acepta `vtuber` (VTube Studio), `pngtuber` (ventana de escritorio con clips) o `fake` (sin ventanas ni conexiones). Los alias antiguos `vts` y `pet` siguen funcionando. El modo PNGTuber se explica en su [guía](docs/pngtuber.md), que incluye la [puesta en marcha paso a paso](docs/pngtuber.md#puesta-en-marcha-paso-a-paso): qué líneas agregar al `.env`, qué clips poner en `assets/pngtuber/`, cómo levantar el bridge y cómo comprobar que se ve a Alba.

### 2. Habilitar la Plugin API de VTube Studio

Solo para `ALBA_ADAPTER=vtuber`.

1. Abre VTube Studio y carga un modelo.
2. Ve a ⚙ → página principal de configuración.
3. Activa **Allow Plugin API access** (puerto 8001 por defecto).

### 3. Verificar y autorizar

Ejecuta `npm run doctor` para verificar la instalacion y autorizar Alba. Usa `npm run doctor -- --json` si necesitas el informe estructurado. Los avisos sobre PNG o permisos opcionales no impiden usarla; los errores devuelven un codigo de salida distinto de cero.

```bash
npm run doctor
```

La primera vez, VTube Studio mostrará un popup pidiendo aprobar el plugin: acéptalo. El token resultante se guarda en tu `.env` local (nunca se sube al repo).

`doctor` adapta sus comprobaciones al modo elegido. En VTuber revisa Node, VTube Studio, la autenticación, el modelo, sus hotkeys reales, los parámetros de entrada y los permisos. En PNGTuber revisa el puerto, el token, Electron y los clips declarados. En ambos modos valida la configuración y qué recursos están presentes o faltan, y te dice cómo arreglar cada problema.

### 4. Arrancar

```bash
npm start      # arranca el bridge (y la ventana si ALBA_ADAPTER=pngtuber); se reinicia solo desde el panel
npm run panel  # panel de control (npm run panel:terminal para la versión de terminal)
npm run pet    # abre solo la ventana PNGTuber
npm run demo   # en otra terminal: idle → thinking → coding → answering → idle
npm run demo -- --fake   # sin bridge, VTS ni conexiones; reloj acelerado
```

La [demo](docs/demo.md) envía eventos, respeta los tiempos del director y funciona sin PNG ni clips. Si VTS está desconectado, muestra los estados del bridge; para comprobar la animación debes tener VTube Studio conectado. En PNGTuber, el bridge abre la ventana automáticamente salvo que `ALBA_PET_LAUNCH=false`.

## Configuración

### Variables de entorno (`.env`)

| Variable | Para qué sirve | Valor por defecto |
|---|---|---|
| `ALBA_ADAPTER` | Modo de avatar: `vtuber`, `pngtuber` o `fake`; alias `vts` y `pet` | `vtuber` |
| `VTS_REQUEST_ITEM_PERMISSION` | Solicitar permiso de PNG externos al arrancar | `false` |
| `VTS_PORT` | Puerto de la Plugin API de VTube Studio | `8001` |
| `VTS_AUTH_TOKEN` | Token de plugin (se rellena solo tras aprobar el popup) | vacío |
| `ALBA_PET_PORT` | Puerto WebSocket local de la ventana PNGTuber | `8791` |
| `ALBA_PET_LAUNCH` | Abrir la ventana PNGTuber al arrancar el bridge | `true` |
| `ALBA_PET_TOKEN` | Token del WebSocket del pet; si está vacío usa `ALBA_TOKEN` | vacío |
| `ALBA_PET_WINDOW` | Tamaño fijo de la ventana PNGTuber (`anchoxalto`); vacío = se ajusta al clip y recuerda el tamaño arrastrado | vacío |
| `ALBA_PET_TRANSITION_MS` | Fundido entre clips PNGTuber en ms (`0` = corte seco) | `250` |
| `ALBA_SPEAK_RESPONSES` | `true` = Alba dice la respuesta del agente frase a frase (solo viaja al bridge local) | `true` |
| `ALBA_PET_BUBBLE` | Estilo del globo PNGTuber: `terminal`, `comic`, `subtitulo` o `tarjeta` | `terminal` |
| `ALBA_VOICE` | Voz: `auto`, `edge-tts`, `sapi` u `off` ([guía](docs/voice.md)) | `auto` |
| `ALBA_VOICE_LANG` / `ALBA_VOICE_NAME` | Idioma y nombre de la voz | `es` / vacío |
| `ALBA_VOICE_RATE` / `ALBA_VOICE_VOLUME` | Velocidad (-10 a 10) y volumen (0 a 100) | `0` / `90` |
| `ALBA_LOG_EVENTS` | `true` = la terminal del bridge muestra evento → regla → escena | `false` |
| `ALBA_SOUNDS` / `ALBA_SOUND_VOLUME` | Efectos de sonido de las escenas y su volumen (0 a 100) | `true` / `70` |
| `ALBA_SLEEP_SHORTCUT` | Atajo global para dormir/despertar (ventana PNGTuber o panel abiertos); vacío = sin atajo | `Control+Alt+D` |
| `ALBA_BRIDGE_PORT` | Puerto del bridge (solo loopback) | `8790` |
| `ALBA_TOKEN` | Token que deben enviar los clientes en `X-Alba-Token` | generado por ti |
| `VTS_PROCESS_CONTROL` | Habilitar cierre/lanzamiento, siempre con confirmación por operación | `false` |
| `VTS_CLOSE_COMMAND` | Array JSON de ejecutable y argumentos para cerrar exclusivamente VTS, sin shell | vacío |
| `VTS_LAUNCH_COMMAND` | Array JSON de ejecutable y argumentos de un launcher que regresa al abrir VTS | vacío |

### Archivos de `config/` (recarga en caliente)

Si un JSON queda inválido, se conserva la última configuración válida y se registra el error.

| Archivo | Qué define |
|---|---|
| `persona.json` | Nombre y carácter de Alba, umbrales de "tranquilidad" |
| `scenes.json` | Escenas: qué intención activa qué expresión, movimiento, props y clips |
| `rules.json` | Reglas evento → intención, con cooldown, debounce, contadores y condiciones `when.state`; `"enabled": false` apaga una |
| `bindings.json` | Mapa intención → hotkeys/parámetros, **por modelo** (con entrada `default`) |
| `assets.json` | Registro de recursos por id: props (`item`), clips PNGTuber (`clip`) y sonidos (`sound`) |
| `commands.json` | Comandos del CLI `alba`: frase → intención |
| `phrases.json` | Frases propias de Alba por escena (sin repetirse, con pausas) |
| `schemas/` | JSON Schemas para validar y autocompletar los archivos anteriores |

Los schemas describen los campos admitidos; la [referencia de configuración](docs/config-reference.md) explica cada uno y las reglas iniciales se explican en la [demo](docs/demo.md).

## Uso

### Comandos de terminal

```bash
alba good night    # sleep: Alba duerme y deja de reaccionar
alba ring ring     # wake: la despierta
alba lights out    # deep_sleep: pide confirmación; en VTS puede cerrarlo, en PNGTuber solo pausa
alba focus         # modo programar, con teclado
alba tea time      # modo descanso, con taza
alba oops          # reacción de error
alba cheer         # celebración
alba hello         # saludo
alba llorar        # Eyes Cry; alias: drama
alba enojo         # Angry Sign; alias: grrr
alba amor          # Heart Eyes; alias: flechazo
alba susto         # Shock Sign; alias: buu
alba sacudida      # Anim Shake; alias: gelatina
alba pensar        # thinking: como al empezar una sesión
alba leer          # reading: como cuando el agente lee archivos
alba reset         # Remove Expressions; respeta sleep y las duraciones mínimas
alba list          # muestra todos los comandos disponibles
alba status        # modo, escena y qué agentes enviaron eventos (¿está conectada?)
alba panel         # panel de control en la terminal
alba hotkeys       # nombre e ID de los hotkeys del modelo cargado (solo vtuber)
```

Los comandos funcionan igual en ambos modos: el bridge traduce la intención al clip o al hotkey que corresponda. `alba hotkeys` solo aplica a `vtuber`; en PNGTuber los clips se asignan en `config/scenes.json`.

Los nombres son tuyos: edita `config/commands.json` y listo. Sin instalación global, usa `npm run alba -- good night` o `node clients/cli/alba.mjs good night`; sustituye la frase por cualquiera de la tabla. Para tener `alba` globalmente usa `npm run setup -- --cli` (ejecuta `npm link`, que modifica el entorno fuera del proyecto). Consulta [`clients/cli/README.md`](clients/cli/README.md).

El [catálogo completo y la guía para añadir comandos](docs/adding-a-command.md) explican cómo crear alias, elegir un hotkey y configurar la duración. Las escenas temporales vuelven a la actividad anterior; para que terminen en idle y limpien la expresión, comienza con `alba ring ring`. `reset` limpia expresiones; `ring ring` además cancela actividades y props y despierta a Alba.

### Dormir y despertar

| Nivel | Qué hace | Cuándo usarlo |
|---|---|---|
| `sleep` | Mantiene la pose de dormir a baja frecuencia; ignora eventos y voz; VTube Studio y bridge siguen abiertos | Quieres usar el agente sin Alba reaccionando |
| `deep_sleep` | En VTS, cierra si el control está habilitado y confirmas; en PNGTuber solo pausa. Sin control configurado, pausa y avisa | Necesitas los recursos de la PC |
| `wake` | Vuelve a `idle` desde cualquiera de los dos | — |

El control de procesos está desactivado por defecto. Para habilitarlo configura `VTS_PROCESS_CONTROL=true` y `VTS_CLOSE_COMMAND`. Los comandos son arrays JSON de ejecutable y argumentos en `.env`, sin interpretación de shell. `VTS_LAUNCH_COMMAND` es opcional: al despertar desde `deep_sleep`, lanzar VTS también exige confirmación. Sin launcher, `alba ring ring` avisa que abras VTS a mano y Alba reconecta cuando aparezca. No se aceptan rutas o URLs sueltas como comandos; una URL debe ser argumento de un launcher configurado por el usuario.

### Conectar tu agente

El proyecto trae lo necesario para **opencode** (`.opencode/plugins/alba.js` y `opencode.json`) y para **Claude Code** (`.claude/settings.json` con hooks y `.mcp.json`). Funcionan al abrir el agente **desde la raíz de este proyecto**. Para que Alba reaccione en **cualquier carpeta**, ejecuta `npm run setup -- --opencode --claude` (escribe en tu configuración de usuario de cada agente y se deshace con `--uninstall`). Reinicia el bridge después de actualizar código; los JSON sí se recargan en caliente.

Para comprobar que está conectado, usa el agente y ejecuta `npm run alba -- status`: debe aparecer una línea `opencode` o `claude-code`. Paso a paso en [Conectar opencode](docs/opencode.md) y [Conectar Claude Code](docs/claude-code.md).

- **opencode:** el [plugin](clients/opencode/README.md) reenvía `tool.execute.before/after` y `session.idle` al bridge sin argumentos ni salidas privadas.
- **Claude Code:** los [hooks](clients/claude-code/README.md) reenvían el inicio de cada mensaje, cada herramienta, los fallos y el final de la respuesta, sin argumentos ni salidas.
- **MCP:** el [servidor por stdio](clients/mcp/README.md) expone `avatar_status`, `avatar_say`, `avatar_scene`, `avatar_sleep` y `avatar_wake`, más `avatar_hotkey` solo en modo `vtuber`, sin dependencias nuevas. Son voluntarias: el agente solo las usa si se lo indicas. Para probarlas, sigue [Conectar opencode → MCP](docs/opencode.md#5-comprueba-el-mcp-opcional).
- **HTTP:** cualquier cosa que haga POST. Ejemplos en [`clients/http/examples.md`](clients/http/examples.md).

```bash
curl -X POST http://127.0.0.1:8790/intent \
  -H "Content-Type: application/json" \
  -H "X-Alba-Token: $ALBA_TOKEN" \
  -d '{"intent":"celebrate"}'
```

Endpoints: `POST /event`, `POST /intent`, `GET /state`, `GET /stream` (SSE).

## Personalizar

Todo se hace editando JSON de `config/`, sin tocar código. La guía [Crea tus propias cosas](docs/customize.md) recorre un ejemplo completo (una expresión nueva con su comando y su reacción automática) en los dos modos.

- **Nueva expresión o reacción:** escena en `scenes.json` + hotkey en `bindings.json` (VTuber) o clip en `assets.json` (PNGTuber) + regla o comando. Ver [Crea tus propias cosas](docs/customize.md).
- **Cambiar de modelo:** [Añadir un modelo Live2D](docs/adding-a-model.md).
- **Cambiar los clips PNGTuber:** [guía PNGTuber](docs/pngtuber.md#2-agrega-tus-clips).
- **Agregar un comando:** [Añadir y personalizar comandos](docs/adding-a-command.md).
- **Agregar un prop o recurso:** [Añadir un recurso](docs/adding-an-asset.md). Si falta, se omite con un aviso por causa.
- **Agregar un cliente nuevo:** [Añadir un cliente](docs/adding-a-client.md).
- **Sonido al entrar en una escena:** recurso `sound` en `assets.json` + `"sound"` en la escena. Ver [Crea tus propias cosas → Sonidos](docs/customize.md#sonidos).
- **Compartir tu avatar o instalar el de otra persona:** [Paquetes de avatar](docs/avatar-packages.md).

## Solución de problemas

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| `doctor` no conecta con VTube Studio | Plugin API desactivada | Actívala en ⚙ → página principal → *Allow Plugin API access* |
| No aparece el popup de autorización | VTube Studio sin foco o popup oculto | Reintenta `npm run doctor` con VTube Studio en primer plano |
| Una intención no hace nada | El modelo no tiene ese hotkey | Revisa `doctor` y añade el binding de ese modelo |
| El teclado o la taza no aparecen | Falta el PNG o el permiso de items | `doctor` lista qué falta; sin ellos todo lo demás funciona |
| Alba parpadea con cada comando | Reglas sin cooldown | Sube `cooldownMs` o `debounceMs` en `rules.json` |
| Alba no reacciona a opencode o Claude Code | Agente abierto desde otra carpeta sin integración global, o bridge apagado | `npm run alba -- status`, `npm run setup -- --opencode --claude` y las guías de [opencode](docs/opencode.md) y [Claude Code](docs/claude-code.md) |
| `Ctrl+Alt+D` no hace nada | Ni la ventana PNGTuber ni el panel están abiertos, u otro programa usa ese atajo | Abre `npm run panel` o cambia `ALBA_SLEEP_SHORTCUT` |
| VTube Studio cerrado | — | El bridge sigue vivo y registra la degradación; Alba vuelve al reabrirlo |
| La ventana PNGTuber muestra un marcador | Falta el clip o el archivo no es compatible | Revisa `npm run doctor`, el nombre en `assets.json` y el formato |
| La ventana PNGTuber no abre | Electron no está instalado o el puerto está ocupado | `npm install`, revisa `ALBA_PET_PORT` y ejecuta `npm run pet` |
| No puedo arrastrar la ventana | El cursor está fuera del clip | Arrastra desde la figura o usa `Ctrl+Alt+A` |

## Estructura del proyecto

```
config/     configuración JSON (+ schemas/)
src/core/   bus, director de escena, reglas, config, assets, speech, frases, cola de habla
src/voice/  voz (edge-tts y voz de Windows) y efectos de sonido
src/platform/   lo específico del sistema: cerrar/lanzar VTS, reproducir audio
src/api/    bridge HTTP
src/adapters/   vts/ (VTube Studio), pngtuber/ (ventana Electron) y fake/
desktop/    ventana Electron, renderer, atajo de dormir; panel/ panel de control
clients/    opencode/ · claude-code/ · mcp/ · http/ · cli/ · panel/
scripts/    setup, doctor, demo y avatar (paquetes de avatar)
.github/    CI (Windows, macOS, Linux) y plantillas de issues
test/       pruebas
docs/       guías (history/: notas de etapas anteriores; ideas/: diseños pendientes)
assets/     modelos, PNG y clips (ignorados por git)
```

## Seguridad

- El bridge escucha **solo en 127.0.0.1**.
- Exige `Content-Type: application/json`, un token en el header `X-Alba-Token` y rechaza peticiones con `Origin` de navegador, para que ninguna página web pueda controlarlo.
- Los tokens viven únicamente en `.env`, que está ignorado por git.

## Arte y licencias

El **código** es [MIT](LICENSE). El **arte no se distribuye con este repositorio**: los modelos Live2D y las imágenes de terceros viven en `assets/`, que git ignora. Cada modelo tiene su propia licencia: respétala y anótala en [`CREDITS.md`](CREDITS.md) (autor, enlace y licencia).

## Roadmap

- ✅ **Fase 0:** núcleo, adapter de VTube Studio, doctor, integración con opencode y MCP, demo, dormir/despertar.
- ✅ **Modo PNGTuber:** registro de adapters, clips en assets, recarga en caliente, adapter PNGTuber, ventana Electron, diagnóstico por modo, `alba status` y guías de uso. (En el historial de commits aparece como "Fase 1–3".)
- ✅ **Fase 2 (voz):** edge-tts o voz de Windows, frases a ritmo de audio y boca por volumen real. Ver [docs/voice.md](docs/voice.md).
- ✅ **Panel de control:** de escritorio y de terminal, con cambio de modo y reinicio guiado. Ver [docs/panel.md](docs/panel.md).
- ✅ **Claude Code:** hooks y MCP, en esta carpeta o en cualquiera.
- ✅ **Extras:** props en la ventana PNGTuber, sonidos por escena, atajo global para dormir, vista previa de escenas y reglas activables en el panel.
- ✅ **Usable por otros:** instalación con un comando (`npm run setup`, con integraciones globales opcionales y reversibles), reproducción de audio en macOS y Linux, CI en los tres sistemas, guía de contribución y paquetes de avatar compartibles.
- **Más adelante:** cliente para Codex; verificación manual pendiente con VTube Studio (ver [historial](docs/history/phase-0-review.md)).

## Contribuir

Lee la [guía de contribución](CONTRIBUTING.md). Si encuentras un problema, abre un issue con la salida de `npm run doctor` (ya oculta los tokens).
