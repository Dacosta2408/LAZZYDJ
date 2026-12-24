const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');

const isDev = !app.isPackaged;
const allowed = ['midi', 'midiSysex', 'media', 'audioCapture', 'fullscreen', 'speaker-selection'];

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    title: 'LazyDJ',
    frame: false, // the app's own top bar has the window buttons
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  });
  if (isDev) win.loadURL('http://localhost:3000');
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
}

const windowOf = (event) => BrowserWindow.fromWebContents(event.sender);
ipcMain.on('window:minimize', (event) => windowOf(event)?.minimize());
ipcMain.on('window:maximize', (event) => {
  const win = windowOf(event);
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});
ipcMain.on('window:close', (event) => windowOf(event)?.close());

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allowed.includes(perm));
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
