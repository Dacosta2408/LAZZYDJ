const { contextBridge, ipcRenderer } = require('electron');

// The only things the screen may ask of the desktop window
contextBridge.exposeInMainWorld('lazydj', {
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  openExternal: (url) => ipcRenderer.send('open:external', url),
  spotifyLogin: (url) => ipcRenderer.invoke('spotify:login', url),
});
