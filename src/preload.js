const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gadgetApi', {
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (partial) => ipcRenderer.invoke('state:save', partial),
  setAlwaysOnTop: (enabled) => ipcRenderer.invoke('window:set-always-on-top', enabled),
  setCompactMode: (compact) => ipcRenderer.invoke('window:set-compact', compact),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  closeApp: () => ipcRenderer.invoke('window:close-app'),
  sendTimerSnapshot: (snapshot) => ipcRenderer.send('timer:snapshot', snapshot),
  onTrayToggleTimer: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:toggle-timer', handler);
    return () => ipcRenderer.removeListener('tray:toggle-timer', handler);
  },
  onSettingsUpdated: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('settings:updated', handler);
    return () => ipcRenderer.removeListener('settings:updated', handler);
  },
});
