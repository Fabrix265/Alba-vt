// npm start: arranca el bridge y lo vuelve a arrancar cuando el panel lo pide
// (por ejemplo, al cambiar de VTuber a PNGTuber). Ctrl+C cierra todo.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RESTART_EXIT_CODE = 75;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'src', 'index.mjs');
let child = null;
let stopping = false;

function launch() {
  child = spawn(process.execPath, [entry, ...process.argv.slice(2)], {
    cwd: root, stdio: 'inherit', env: { ...process.env, ALBA_SUPERVISED: '1' }
  });
  child.on('exit', (code, signal) => {
    child = null;
    if (!stopping && code === RESTART_EXIT_CODE) {
      console.log('[alba] reiniciando el bridge con la nueva configuracion…');
      setTimeout(launch, 300);
      return;
    }
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    // En Windows Ctrl+C ya llega al hijo por la consola compartida.
    if (child && process.platform !== 'win32') child.kill(signal);
  });
}

launch();
