import { spawn } from 'node:child_process';

// Proceso auxiliar persistente que recibe ordenes JSON por stdin (una por
// linea) y responde una linea JSON por orden con el mismo `id`. Lo usan la voz
// de Windows (PowerShell) y edge-tts (Python): arrancarlos cuesta segundos,
// reutilizarlos es casi instantaneo.
export function createJsonProcess({ command, args = [], spawnImpl = spawn, timeoutMs = 20000, env } = {}) {
  let child = null;
  let nextId = 1;
  let buffer = '';
  const waiting = new Map();

  function fail(error) {
    for (const { reject, timer } of waiting.values()) { clearTimeout(timer); reject(error); }
    waiting.clear();
  }

  function ensure() {
    if (child) return child;
    child = spawnImpl(command, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, ...(env ? { env } : {}) });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        let reply;
        try { reply = JSON.parse(line); } catch { continue; }
        const entry = waiting.get(reply.id);
        if (!entry) continue;
        waiting.delete(reply.id);
        clearTimeout(entry.timer);
        if (reply.ok) entry.resolve(reply);
        else entry.reject(Object.assign(new Error(reply.error ?? 'error del proceso auxiliar'), { code: reply.error }));
      }
    });
    const lost = () => { child = null; buffer = ''; fail(new Error(`${command} se cerro`)); };
    child.on('exit', lost);
    child.on('error', lost);
    return child;
  }

  function request(op, payload = {}, { timeout = timeoutMs } = {}) {
    return new Promise((resolve, reject) => {
      let host;
      try { host = ensure(); } catch (error) { reject(error); return; }
      const id = nextId++;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`${command} no respondio a ${op}`));
      }, timeout);
      timer.unref?.();
      waiting.set(id, { resolve, reject, timer });
      host.stdin.write(`${JSON.stringify({ id, op, ...payload })}\n`, 'utf8');
    });
  }

  return {
    request,
    get running() { return child !== null; },
    close() {
      fail(new Error(`${command} cerrado`));
      if (child) { child.stdin.end(); child.kill(); child = null; }
    }
  };
}
