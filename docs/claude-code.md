# Conectar Claude Code

Alba se entera de lo que hace [Claude Code](https://claude.com/claude-code) por
dos caminos independientes, igual que con opencode:

| Camino | Qué hace | Automático |
|---|---|---|
| **Hooks** (`.claude/settings.json`) | Avisan a Alba de cada mensaje tuyo, cada herramienta, los fallos y el final de la respuesta. Es lo que la hace **reaccionar sola**. | Sí |
| **MCP** (`.mcp.json`) | Le da al agente herramientas como `avatar_say` o `avatar_scene` para que **él** decida hablar o poner una cara. | Solo si se lo pides |

## Usarla en esta carpeta

Los dos vienen en el repositorio. Abre Claude Code **desde la carpeta de Alba**:

```powershell
cd ruta\a\Alba-vt
claude
```

La primera vez, Claude Code te pedirá confiar en la carpeta y aprobar el
servidor MCP `alba` del proyecto. Los hooks del proyecto se revisan con
`/hooks`.

## Usarla en cualquier proyecto

```powershell
npm run setup -- --claude
```

Esto agrega los hooks de Alba a tu configuración de usuario
(`~/.claude/settings.json`, con un respaldo `settings.json.alba-backup`) y, si
tienes el comando `claude`, registra el MCP con
`claude mcp add --scope user alba …`. Conserva tus otros hooks. Cuando abras
Claude Code en la carpeta de Alba, el hook global se calla para no duplicar
eventos con los del proyecto.

Para deshacerlo:

```powershell
npm run setup -- --uninstall
claude mcp remove --scope user alba
```

Reinicia Claude Code después de instalar o quitar los hooks.

## Comprobación

1. `npm start` en una terminal (déjala abierta).
2. Abre Claude Code y pídele algo que use herramientas, por ejemplo «lista los
   archivos de docs».
3. En otra terminal:

   ```powershell
   npm run alba -- status
   ```

   Debe aparecer una línea `claude-code: N | ultimo …`.

Con `ALBA_LOG_EVENTS=true` en `.env`, la terminal del bridge muestra cada
evento y la escena que provocó.

## Qué eventos envía

El hook envía el tipo de evento y el nombre de la herramienta. **Nunca** envía
tus mensajes, los argumentos ni las salidas de las herramientas, ni el
contenido de los archivos. Con `ALBA_SPEAK_RESPONSES=true` (por defecto) envía
además las frases de la **respuesta final** del agente, sin bloques de código,
para que Alba las diga; ese texto solo viaja al bridge en `127.0.0.1`.

| Lo que hace Claude Code | Hook | Evento que llega a Alba | Alba |
|---|---|---|---|
| Abres una sesión | `SessionStart` | `session.start` | `thinking` |
| Le mandas un mensaje | `UserPromptSubmit` | `session.busy` | `thinking` |
| Lee o busca | `PreToolUse` + `Read`, `Grep`, `Glob`, `LS`, `WebFetch`… | `tool.start` (`read`, `grep`…) | `reading` |
| Edita o ejecuta | `PreToolUse` + `Edit`, `Write`, `MultiEdit`, `Bash`… | `tool.start` (`edit`, `bash`…) | `coding` |
| Termina una herramienta | `PostToolUse` | `tool.end` + `reasoning` | vuelve a `thinking` |
| Una herramienta falla | `PostToolUseFailure` | `error` | `error`; si se repite, `angry` y `sad` |
| Termina de responder | `Stop` | `response.start`, `say` por frase, `response.end`, `session.idle` | dice la respuesta y vuelve a `idle` |
| Cierras la sesión | `SessionEnd` | `session.idle` | `idle` |

Los nombres de herramientas se pasan a los mismos que usa opencode (`Write` →
`write`, `LS` → `list`…), así que las reglas de `config/rules.json` sirven para
los dos agentes. Las herramientas MCP llegan con su nombre completo
(`mcp__servidor__herramienta`). Para que una regla solo valga con Claude Code,
usa `"when": { "source": "claude-code" }`.

Claude Code no avisa mientras escribe la respuesta (solo al terminar), así que
Alba la dice **después** de que aparece en pantalla.

## Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| No aparece `claude-code` en `alba status` | Claude Code se abrió en otra carpeta sin `--claude`, o no aprobaste los hooks | `npm run setup -- --claude`, o revisa `/hooks` en Claude Code |
| Aparece pero Alba no cambia | Dormida o la ventana/VTS desconectados | Lee las otras líneas de `alba status` |
| Los eventos llegan dos veces | Hooks del proyecto y globales a la vez fuera de la carpeta de Alba (por ejemplo, copiaste `.claude/settings.json` a otro proyecto) | Deja solo los globales |
| Alba no dice la respuesta | `ALBA_SPEAK_RESPONSES=false` | Cámbialo a `true`; no hace falta reiniciar Claude Code |
| Claude Code se siente más lento | El bridge tarda en responder | Cada hook espera como máximo 1 s; si el bridge está apagado, el hook termina al instante |

Detalles técnicos: [`clients/claude-code/README.md`](../clients/claude-code/README.md).
