const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  showOverlay: () => ipcRenderer.send('overlay:show'),
  hideOverlay: () => ipcRenderer.send('overlay:hide'),
  sendCommand: (cmd) => ipcRenderer.send('overlay:command', cmd),
  sendState: (state) => ipcRenderer.send('recorder:state', state),
  onCommand: (cb) => ipcRenderer.on('recorder:command', (_e, data) => cb(data)),
  onStateUpdate: (cb) => ipcRenderer.on('overlay:update', (_e, data) => cb(data)),
  getSources: () => ipcRenderer.invoke('desktop:get-sources'),
  saveFile: (payload) => ipcRenderer.invoke('storage:save-file', payload),
  getHistory: () => ipcRenderer.invoke('storage:get-history'),
  getStorageDir: () => ipcRenderer.invoke('storage:get-dir'),
  openFolder: (filePath) => ipcRenderer.invoke('storage:open-folder', filePath),
  deleteItem: (id) => ipcRenderer.invoke('storage:delete-item', id),
  appendRecoveryChunk: (payload) => ipcRenderer.invoke('recovery:append-chunk', payload),
  clearRecovery: (sessionId) => ipcRenderer.invoke('recovery:clear', sessionId),
  checkRecovery: () => ipcRenderer.invoke('recovery:check'),
  recoverFile: (filePath) => ipcRenderer.invoke('recovery:recover-to-history', filePath),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  onUpdaterStatus: (cb) => ipcRenderer.on('updater:status', (_e, msg) => cb(msg)),
  getAppVersion: () => ipcRenderer.invoke('app:get-version')
});
