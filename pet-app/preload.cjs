const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('hajimiDesktop', {
  feedFiles: (files, source) => ipcRenderer.invoke('hajimi:feed-files', files.map(file => webUtils.getPathForFile(file)), source),
  getBootstrap: () => ipcRenderer.invoke('hajimi:get-bootstrap'),
  saveState: (patch) => ipcRenderer.invoke('hajimi:save-state', patch),
  setTopmost: (flag) => ipcRenderer.invoke('hajimi:set-topmost', flag),
  setMini: (flag) => ipcRenderer.invoke('hajimi:set-mini', flag),
  setMiniScale: (scale) => ipcRenderer.invoke('hajimi:set-mini-scale', scale),
  showMiniMenu: () => ipcRenderer.invoke('hajimi:show-mini-menu'),
  dragMini: (phase, offset) => ipcRenderer.send('hajimi:drag-mini', phase, offset),
  setModal: (open) => ipcRenderer.invoke('hajimi:set-modal', open),
  setZeroG: (active) => ipcRenderer.invoke('hajimi:set-zerog', active),
  setClickThrough: (ignore) => ipcRenderer.send('hajimi:set-click-through', ignore),
  setMiniHitRegion: (payload) => ipcRenderer.send('hajimi:set-mini-hit-region', payload),
  setSourceMode: (mode) => ipcRenderer.invoke('hajimi:set-source-mode', mode),
  reloadForms: () => ipcRenderer.invoke('hajimi:reload-forms'),
  refreshQuota: () => ipcRenderer.invoke('hajimi:refresh-quota'),
  saveFormSprite: (formId, slot, dataUrl) => ipcRenderer.invoke('hajimi:save-form-sprite', { formId, slot, dataUrl }),
  resetPos: () => ipcRenderer.invoke('hajimi:reset-pos'),
  hide: () => ipcRenderer.invoke('hajimi:hide'),
  quit: () => ipcRenderer.invoke('hajimi:quit'),
  onLiveState: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('hajimi:live-state', (_event, data) => cb(data));
  },
  onQuotaState: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('hajimi:quota-state', (_event, data) => cb(data));
  },
  onFormsUpdated: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('hajimi:forms-updated', (_event, forms) => cb(forms));
  },
  onCommand: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('hajimi:command', (_event, cmd) => cb(cmd));
  },
});
