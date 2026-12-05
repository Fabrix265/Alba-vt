import { agentLines, avatarLine, voiceLine, sceneLabel } from './format.mjs';

const $ = (id) => document.getElementById(id);
const LABELS = {
  ALBA_ADAPTER: { vtuber: 'VTuber (VTube Studio)', pngtuber: 'PNGTuber (ventana)', fake: 'Sin avatar (pruebas)' },
  ALBA_VOICE: { auto: 'Automática', 'edge-tts': 'Edge (natural, internet)', sapi: 'Windows (sin internet)', off: 'Apagada' },
  ALBA_SPEAK_RESPONSES: { true: 'Sí', false: 'No' },
  ALBA_PET_BUBBLE: { terminal: 'Terminal', comic: 'Cómic', subtitulo: 'Subtítulo', tarjeta: 'Tarjeta' },
  ALBA_LOG_EVENTS: { true: 'Sí', false: 'No' },
  ALBA_SOUNDS: { true: 'Sí', false: 'No' }
};
let original = {};
let lastState = null;
let receivedAt = 0;
let lastCommands = '';
let lastRules = '';

function setText(id, text) { $(id).textContent = text; }

function onState(state) {
  lastState = state;
  receivedAt = Date.now();
  renderState(state);
}

function renderState(state) {
  $('offline').hidden = true;
  $('dot').classList.add('on');
  setText('mode', state.adapter?.name ?? '—');
  setText('awake', state.asleep ? (state.deepSleep ? 'En sueño profundo' : 'Dormida') : 'Despierta');
  setText('scene', sceneLabel(state.effective));
  setText('avatar', avatarLine(state.adapter));
  setText('voice', voiceLine(state.voice));
  $('mute').checked = Boolean(state.voice?.muted);
  $('mute').disabled = !state.voice?.available;
  $('sounds').checked = Boolean(state.sounds?.enabled);
  $('toggle-sleep').textContent = state.asleep ? 'Despertar' : 'Dormir';
  for (const card of document.querySelectorAll('.scene')) card.classList.toggle('current', card.dataset.scene === state.effective);
  renderRules(state.rules ?? []);

  const agents = $('agents');
  agents.replaceChildren();
  const lines = agentLines(state.events, Date.now() - receivedAt);
  if (!lines.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = 'Todavía no llegó ningún evento. Usa opencode o Claude Code (ver docs/claude-code.md).';
    agents.append(li);
  }
  for (const line of lines) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = line.source;
    const detail = document.createElement('span');
    detail.className = 'muted';
    detail.textContent = line.detail;
    li.append(name, detail);
    agents.append(li);
  }

  const commands = state.commands ?? {};
  const signature = JSON.stringify(commands);
  if (signature !== lastCommands) {
    lastCommands = signature;
    const box = $('actions');
    box.replaceChildren();
    for (const [name, entry] of Object.entries(commands)) {
      const button = document.createElement('button');
      button.textContent = name;
      button.title = entry.description ?? entry.intent;
      if (entry.confirm || entry.intent === 'deep_sleep') button.classList.add('risky');
      button.addEventListener('click', () => runCommand(name));
      box.append(button);
    }
  }
}

function renderRules(rules) {
  const signature = JSON.stringify(rules);
  if (signature === lastRules) return;
  lastRules = signature;
  const list = $('rules');
  list.replaceChildren();
  if (!rules.length) list.append(Object.assign(document.createElement('li'), { className: 'muted', textContent: 'Sin reglas en config/rules.json' }));
  for (const rule of rules) {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: rule.enabled });
    box.addEventListener('change', async () => {
      box.disabled = true;
      try { await window.panel.rule(rule.id, box.checked); }
      catch (error) { box.checked = !box.checked; setText('action-result', `No se pudo cambiar la regla: ${cleanError(error)}`); }
      finally { box.disabled = false; }
    });
    const name = Object.assign(document.createElement('span'), { textContent: `${rule.id} → ${rule.intent}` });
    const on = Object.assign(document.createElement('span'), { className: 'on', textContent: rule.on.join(', ') });
    label.append(box, name, on);
    li.append(label);
    list.append(li);
  }
}

function clipUrl(file) {
  return `alba-clip://local/${file.split(/[\\/]/).map(encodeURIComponent).join('/')}`;
}

async function loadScenes() {
  const box = $('scenes');
  let scenes;
  try { scenes = await window.panel.scenes(); } catch (error) {
    box.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: `No se pudo leer config: ${cleanError(error)}` }));
    return;
  }
  box.replaceChildren();
  for (const scene of scenes) {
    const card = Object.assign(document.createElement('div'), { className: 'scene' });
    card.dataset.scene = scene.id;
    card.title = scene.description ?? scene.layer;
    const thumb = Object.assign(document.createElement('div'), { className: 'thumb' });
    if (scene.clip) {
      const media = document.createElement(scene.clip.kind === 'video' ? 'video' : 'img');
      if (scene.clip.kind === 'video') Object.assign(media, { muted: true, loop: true, autoplay: true });
      media.src = clipUrl(scene.clip.file);
      thumb.append(media);
    } else {
      thumb.textContent = scene.hotkey ? `hotkey: ${scene.hotkey}` : `sin clip (${scene.clipMissing})`;
    }
    const name = Object.assign(document.createElement('span'), { className: 'name', textContent: scene.id });
    const button = Object.assign(document.createElement('button'), { textContent: 'Probar' });
    button.addEventListener('click', async () => {
      try {
        const result = await window.panel.trySceneIntent(scene.id);
        const reason = result.applied?.applied === false ? ` (${result.applied.reason})` : '';
        setText('scene-result', `${scene.id} → ${sceneLabel(result.effective)}${reason}`);
      } catch (error) { setText('scene-result', `No se pudo: ${cleanError(error)}`); }
    });
    card.append(thumb, name, button);
    box.append(card);
  }
  if (lastState) renderState(lastState);
}

function cleanError(error) {
  return String(error?.message ?? error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

function renderOffline({ reason } = {}) {
  $('offline').hidden = false;
  $('dot').classList.remove('on');
  setText('offline-reason', reason || 'El bridge no responde.');
}

async function runCommand(name) {
  setText('action-result', `Enviando «${name}»…`);
  try {
    const result = await window.panel.command(name);
    if (result.cancelled) { setText('action-result', 'Cancelado.'); return; }
    const reason = result.applied?.applied === false ? ` (${result.applied.reason})` : '';
    setText('action-result', `${name} → ${sceneLabel(result.effective)}${reason}${result.notice ? `. ${result.notice}` : ''}`);
  } catch (error) {
    setText('action-result', `No se pudo: ${error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`);
  }
}

async function loadSettings() {
  const settings = await window.panel.settings();
  original = {};
  for (const select of document.querySelectorAll('[data-setting]')) {
    const entry = settings[select.id];
    if (!entry) continue;
    select.replaceChildren(...entry.options.map((option) => {
      const element = document.createElement('option');
      element.value = option;
      element.textContent = LABELS[select.id]?.[option] ?? option;
      return element;
    }));
    select.value = entry.options.includes(entry.value) ? entry.value : entry.options[0];
    original[select.id] = select.value;
  }
  updateApply();
}

function changedSettings() {
  const changes = {};
  for (const select of document.querySelectorAll('[data-setting]')) {
    if (select.value !== original[select.id]) changes[select.id] = select.value;
  }
  return changes;
}

function updateApply() {
  $('apply').disabled = Object.keys(changedSettings()).length === 0;
}

for (const select of document.querySelectorAll('[data-setting]')) select.addEventListener('change', updateApply);

$('apply').addEventListener('click', async () => {
  try {
    const result = await window.panel.apply(changedSettings());
    if (result.cancelled) return;
    setText('action-result', result.notice ?? 'Ajustes guardados.');
    await loadSettings();
loadScenes();
  } catch (error) {
    setText('action-result', `No se pudo guardar: ${error.message}`);
  }
});

$('mute').addEventListener('change', async (event) => {
  try { setText('voice', voiceLine(await window.panel.voice(event.target.checked))); }
  catch (error) { setText('voice', `Error: ${error.message}`); }
});

$('doctor').addEventListener('click', async () => {
  const list = $('doctor-result');
  list.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'Ejecutando…', className: 'muted' }));
  const report = await window.panel.doctor();
  list.replaceChildren();
  if (report.error) { list.append(Object.assign(document.createElement('li'), { textContent: report.error })); return; }
  const labels = { ok: 'OK', warning: 'AVISO', error: 'ERROR' };
  for (const check of report.checks ?? []) {
    const li = document.createElement('li');
    const status = Object.assign(document.createElement('span'), { className: check.status, textContent: labels[check.status] });
    const text = Object.assign(document.createElement('span'), { textContent: `${check.name}: ${check.message}` });
    li.append(status, text);
    list.append(li);
  }
});

$('sounds').addEventListener('change', async (event) => {
  try { await window.panel.sounds(event.target.checked); }
  catch (error) { event.target.checked = !event.target.checked; setText('action-result', `No se pudo: ${cleanError(error)}`); }
});
$('toggle-sleep').addEventListener('click', async () => {
  try {
    const result = await window.panel.toggleSleep();
    setText('action-result', result.needsConfirmation
      ? 'Para despertar del sueño profundo usa el comando «ring ring» (pide confirmación).'
      : `${result.intent === 'sleep' ? 'Alba se durmió' : 'Alba despertó'}.`);
  } catch (error) { setText('action-result', `No se pudo: ${cleanError(error)}`); }
});
$('reload-scenes').addEventListener('click', loadScenes);
window.panel.info().then(({ shortcut }) => {
  setText('shortcut-hint', shortcut ? `Atajo global: ${shortcut} (ALBA_SLEEP_SHORTCUT en .env)` : 'Sin atajo global (ALBA_SLEEP_SHORTCUT vacío).');
}).catch(() => {});

$('open-config').addEventListener('click', () => window.panel.openConfig());
$('open-docs').addEventListener('click', () => window.panel.openDocs());

window.panel.onState(onState);
window.panel.onOffline(renderOffline);
loadSettings();
// "hace X s" avanza solo aunque no lleguen estados nuevos.
setInterval(() => { if (lastState && $('offline').hidden) renderState(lastState); }, 5000);
