// preload.cjs - Direct Mode Version
const { ipcRenderer } = require('electron');

// We attach directly to the window because contextIsolation is FALSE
window.electron = {
  minimize: () => ipcRenderer.send('minimize-window')
};