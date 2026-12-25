const { contextBridge, ipcRenderer } = require('electron');

// The only things the screen may ask of the desktop window
contextBridge.exposeInMainWorld('lazydj', {
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  openExternal: (url) => ipcRenderer.send('open:external', url),
  spotifyLogin: (url) => ipcRenderer.invoke('spotify:login', url),
  separateStems: (id, left, right, playing) => ipcRenderer.invoke('stems:separate', id, left, right, playing),
  stemsPlaying: (value) => ipcRenderer.send('stems:playing', value),
  keepAwake: (on) => ipcRenderer.send('awake:set', on),
  cancelStems: () => ipcRenderer.send('stems:cancel'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdateProgress: (listener) => {
    const forward = (event, percent) => listener(percent);
    ipcRenderer.on('update:progress', forward);
    return () => ipcRenderer.removeListener('update:progress', forward);
  },
  onStemsProgress: (listener) => ipcRenderer.on('stems:progress', (event, id, value) => listener(id, value)),
});
