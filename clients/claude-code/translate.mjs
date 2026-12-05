import fs from 'node:fs';
import { createSentenceStream } from '../opencode/sentences.mjs';

// Traduce los hooks de Claude Code al esquema canonico. Cruzan el tipo de
// evento y el nombre de la herramienta; nunca argumentos, salidas, tus
// mensajes ni errores. Con speakResponses, ademas, las frases de la ultima
// respuesta del agente (sin codigo) para que Alba las diga: solo viajan al
// bridge local. No decide que hace Alba: eso lo deciden config/rules.json.
//
// Cada hook es un proceso nuevo (Claude Code lanza el comando por evento), asi
// que el traductor no guarda estado entre llamadas.

const SOURCE = 'claude-code';
// Lectura maxima del final del transcript para encontrar la ultima respuesta.
const TRANSCRIPT_TAIL_BYTES = 512 * 1024;

// Nombres de Claude Code -> nombres canonicos que ya usan las reglas.
const TOOL_NAMES = Object.freeze({
  Bash: 'bash', BashOutput: 'bash', KillShell: 'bash',
  Edit: 'edit', MultiEdit: 'multiedit', Write: 'write', NotebookEdit: 'edit',
  Read: 'read', Grep: 'grep', Glob: 'glob', LS: 'list',
  WebFetch: 'webfetch', WebSearch: 'websearch',
  Task: 'task', Agent: 'task', TodoWrite: 'todowrite'
});

export function canonicalTool(name) {
  if (typeof name !== 'string' || !name) return null;
  return TOOL_NAMES[name] ?? name.toLowerCase();
}

function canonical(type, tool = null, ok = null, text = null) {
  return { source: SOURCE, type, tool, ok, text, meta: {} };
}

// Texto de un mensaje del asistente (solo bloques de texto, nunca tool_use).
function assistantText(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text).join('\n');
}

// Un mensaje "user" que solo trae resultados de herramientas no es un turno nuevo.
function isRealPrompt(entry) {
  if (entry?.type !== 'user' || entry.isMeta) return false;
  const content = entry.message?.content;
  if (typeof content === 'string') return true;
  return Array.isArray(content) && content.some((block) => block?.type !== 'tool_result');
}

// Ultima respuesta del agente en el transcript JSONL: el texto de los mensajes
// del asistente posteriores al ultimo mensaje real del usuario.
export function lastResponseFromTranscript(raw) {
  const lines = String(raw ?? '').split('\n');
  const parts = [];
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index].trim();
    if (!line) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (isRealPrompt(entry)) break;
    if (entry?.type === 'assistant' && !entry.isSidechain) {
      const text = assistantText(entry.message);
      if (text.trim()) parts.unshift(text);
    }
  }
  return parts.join('\n\n');
}

export function readTranscriptTail(file, { maxBytes = TRANSCRIPT_TAIL_BYTES } = {}) {
  if (typeof file !== 'string' || !file) return '';
  let handle;
  try {
    handle = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(handle);
    const start = Math.max(0, size - maxBytes);
    const buffer = Buffer.alloc(size - start);
    fs.readSync(handle, buffer, 0, buffer.length, start);
    const text = buffer.toString('utf8');
    // Si se corto a la mitad, la primera linea esta incompleta.
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } catch {
    return '';
  } finally {
    if (handle !== undefined) try { fs.closeSync(handle); } catch { /* ya cerrado */ }
  }
}

function sentencesOf(text) {
  return createSentenceStream()(text, { final: true });
}

export function createTranslator({ speakResponses = false, readTranscript = readTranscriptTail } = {}) {
  function finalResponse(input) {
    if (!speakResponses) return [];
    const text = typeof input.last_assistant_message === 'string'
      ? input.last_assistant_message
      : lastResponseFromTranscript(readTranscript(input.transcript_path));
    return sentencesOf(text);
  }

  // Devuelve la lista de eventos canonicos para un hook (puede estar vacia).
  return function translate(input = {}) {
    const tool = canonicalTool(input.tool_name);
    switch (input.hook_event_name) {
      case 'SessionStart':
        return [canonical('session.start')];
      case 'UserPromptSubmit':
        return [canonical('session.busy')];
      case 'PreToolUse':
        return [canonical('tool.start', tool)];
      case 'PostToolUse': {
        // Al terminar una herramienta el modelo vuelve a pensar el siguiente paso.
        const failed = input.tool_response?.is_error === true || input.tool_response?.success === false;
        return failed ? [canonical('error', tool, false)] : [canonical('tool.end', tool, true), canonical('reasoning')];
      }
      case 'PostToolUseFailure':
        // Una herramienta que el usuario interrumpe no es un error de Alba.
        return input.is_interrupt === true ? [] : [canonical('error', tool, false)];
      case 'Stop': {
        const sentences = finalResponse(input);
        if (!sentences.length) return [canonical('session.idle')];
        return [canonical('response.start'), ...sentences.map((text) => canonical('say', null, null, text)),
          canonical('response.end'), canonical('session.idle')];
      }
      case 'SessionEnd':
        return [canonical('session.idle')];
      default:
        return [];
    }
  };
}
