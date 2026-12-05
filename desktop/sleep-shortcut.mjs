// Atajo global para dormir/despertar a Alba (ALBA_SLEEP_SHORTCUT). Lo registran
// la ventana PNGTuber y el panel; si los dos estan abiertos, el segundo no
// consigue el atajo y no pasa nada: basta con uno. Habla con el bridge como
// cualquier cliente (POST /intent), sin logica propia.

export const DEFAULT_SLEEP_SHORTCUT = 'Control+Alt+D';

// Vacio o "off" = sin atajo. Si la variable no existe se usa el de por defecto.
export function sleepShortcut(env = {}) {
  if (env.ALBA_SLEEP_SHORTCUT === undefined) return DEFAULT_SLEEP_SHORTCUT;
  const value = String(env.ALBA_SLEEP_SHORTCUT).trim();
  return value && value.toLowerCase() !== 'off' ? value : null;
}

// Duerme si esta despierta; despierta si esta dormida. Despertar de un sueno
// profundo que tenga que abrir VTS pide confirmacion: eso queda para el panel.
export async function toggleSleep(client) {
  const { state } = await client.state();
  const intent = state.asleep ? 'wake' : 'sleep';
  try {
    const result = await client.intent({ intent });
    return { intent, effective: result.state?.effective ?? null };
  } catch (error) {
    if (error.statusCode === 409) return { intent, effective: state.effective, needsConfirmation: true };
    throw error;
  }
}

export function registerSleepShortcut({ globalShortcut, accelerator, onPress, warn = () => {} }) {
  if (!accelerator) return false;
  let ok = false;
  try { ok = globalShortcut.register(accelerator, onPress); } catch { ok = false; }
  if (!ok) warn(`[alba] no se pudo registrar el atajo ${accelerator} (quiza ya lo usa otra ventana de Alba u otro programa)`);
  return ok;
}
