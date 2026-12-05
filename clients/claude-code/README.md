# Cliente de Claude Code

Para activarlo y comprobar que funciona, sigue [Conectar Claude Code](../../docs/claude-code.md).

- `hook.mjs`: el comando que Claude Code ejecuta en cada hook. Lee el JSON del
  hook por stdin, lo traduce y lo envía al bridge (`POST /event`). Es tonto:
  ninguna lógica de comportamiento vive aquí. Nunca escribe en stdout (Claude
  Code lo usaría como contexto) y siempre termina con código 0; cada envío
  espera como máximo 1 s. Con `--global` (el que instala `npm run setup --
  --claude`) se calla en la carpeta de Alba si el proyecto ya trae sus hooks.
- `translate.mjs`: traductor puro de hooks a eventos canónicos (`source:
  "claude-code"`). Normaliza los nombres de herramientas (`Write` → `write`,
  `LS` → `list`…) para reutilizar las reglas de opencode. En `Stop`, con
  `ALBA_SPEAK_RESPONSES=true`, toma la última respuesta del agente (campo
  `last_assistant_message` si existe, o el final del transcript local) y la
  corta en frases sin código con `../opencode/sentences.mjs`.

Configuración incluida en el repositorio:

- `.claude/settings.json`: hooks `SessionStart`, `UserPromptSubmit`,
  `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `Stop` y `SessionEnd`.
- `.mcp.json`: el servidor MCP `alba` (`clients/mcp/server.mjs`).

No reenvía tus mensajes, argumentos de herramientas, salidas ni contenido de
archivos. Lee `.env` del repositorio de Alba (puerto y token), esté donde esté
el proyecto en el que trabajas.
