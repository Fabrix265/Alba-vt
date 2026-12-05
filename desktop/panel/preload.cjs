const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = (_event, value) => callback(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('panel', {
  onState: (callback) => subscribe('panel:state', callback),
  onOffline: (callback) => subscribe('panel:offline', callback),
  settings: () => ipcRenderer.invoke('panel:settings'),
  info: () => ipcRenderer.invoke('panel:info'),
  command: (name) => ipcRenderer.invoke('panel:command', String(name)),
  voice: (muted) => ipcRenderer.invoke('panel:voice', Boolean(muted)),
  apply: (settings) => ipcRenderer.invoke('panel:apply', settings),
  doctor: () => ipcRenderer.invoke('panel:doctor'),
  sounds: (enabled) => ipcRenderer.invoke('panel:sounds', Boolean(enabled)),
  rule: (id, enabled) => ipcRenderer.invoke('panel:rule', String(id), Boolean(enabled)),
  scenes: () => ipcRenderer.invoke('panel:scenes'),
  trySceneIntent: (id) => ipcRenderer.invoke('panel:try-scene', String(id)),
  toggleSleep: () => ipcRenderer.invoke('panel:toggle-sleep'),
  openConfig: () => ipcRenderer.invoke('panel:open-config'),
  openDocs: () => ipcRenderer.invoke('panel:open-docs')
});
