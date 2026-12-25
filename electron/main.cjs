const { app, BrowserWindow, ipcMain, session, shell, utilityProcess, powerSaveBlocker } = require('electron');

// ONNX Runtime reports usage to Microsoft unless this is set before it loads
process.env.ORT_DISABLE_TELEMETRY = '1';
const http = require('http');
const path = require('path');

const isDev = !app.isPackaged;
require('./updates.cjs');
const allowed = ['midi', 'midiSysex', 'media', 'audioCapture', 'fullscreen', 'speaker-selection'];

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    title: 'LazzyDJ',
    icon: path.join(__dirname, 'icon.ico'),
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

// Stems are split by SCNet in a separate process, using the model that comes with the app
let stemsHost = null;
let stemsJob = null; // { id, sender, resolve }
const endStemsJob = (result) => { stemsJob?.resolve(result); stemsJob = null; };
const stopStems = () => { const host = stemsHost; stemsHost = null; host?.kill(); endStemsJob({ error: 'Stopped.' }); };

function startStemsHost() {
  const model = app.isPackaged ? path.join(process.resourcesPath, 'models', 'scnet.onnx') : path.join(__dirname, '../models/scnet.onnx');
  const host = utilityProcess.fork(path.join(__dirname, 'stemsHost.cjs'), [model]);
  host.on('message', (message) => {
    if (message.id !== stemsJob?.id) return;
    if (message.type === 'progress') stemsJob.sender.send('stems:progress', message.id, message.value);
    else endStemsJob(message.type === 'done' ? { channels: message.channels } : { error: message.message });
  });
  host.on('exit', () => {
    if (stemsHost !== host) return;
    stemsHost = null;
    endStemsJob({ error: 'The stem engine stopped. Try again.' });
  });
  return host;
}

ipcMain.handle('stems:separate', (event, id, left, right, playing) => new Promise((resolve) => {
  endStemsJob({ error: 'Replaced by another song.' });
  stemsHost = stemsHost || startStemsHost();
  stemsJob = { id, sender: event.sender, resolve };
  stemsHost.postMessage({ type: 'playing', value: playing });
  stemsHost.postMessage({ type: 'job', id, left, right });
}));
ipcMain.on('stems:playing', (event, value) => stemsHost?.postMessage({ type: 'playing', value }));
ipcMain.on('stems:cancel', stopStems);

// Stops Windows from going to sleep in the middle of a set
let awake = null;
ipcMain.on('awake:set', (event, on) => {
  if (on && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awake !== null) {
    powerSaveBlocker.stop(awake);
    awake = null;
  }
});

// Links that may be opened in the normal web browser
const isSpotifyUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['open.spotify.com', 'developer.spotify.com', 'accounts.spotify.com'].includes(url.hostname);
  } catch {
    return false;
  }
};
const isProjectUrl = (value) => typeof value === 'string' && /^https:\/\/github\.com\/Dacosta2408\/LAZZYDJ(\/releases(\/latest)?)?$/.test(value);
ipcMain.on('open:external', (event, url) => { if (isSpotifyUrl(url) || isProjectUrl(url)) shell.openExternal(url); });

// Spotify sends the sign-in answer back to this computer only
let waiting = null;
ipcMain.handle('spotify:login', (event, url) => {
  if (!isSpotifyUrl(url)) return { error: 'That is not a Spotify address.' };
  waiting?.('Sign-in was started again.');
  return new Promise((resolve) => {
    let timer = null;
    const server = http.createServer((req, res) => {
      const answer = new URL(req.url, 'http://127.0.0.1');
      if (answer.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
      res.end('<p>You can close this tab and go back to LazzyDJ.</p>');
      const code = answer.searchParams.get('code');
      finish(code ? { code, state: answer.searchParams.get('state') } : { error: 'Spotify sign-in was cancelled.' });
    });
    const finish = (result) => {
      clearTimeout(timer);
      waiting = null;
      server.close();
      resolve(result);
    };
    waiting = (error) => finish({ error });
    server.on('error', () => finish({ error: 'LazzyDJ could not listen for the Spotify answer. Close other copies and try again.' }));
    server.listen(43821, '127.0.0.1', () => shell.openExternal(url));
    timer = setTimeout(() => finish({ error: 'Sign-in took too long. Try again.' }), 180000);
  });
});

// Windows uses this to show the LazzyDJ icon on the taskbar
app.setAppUserModelId('com.lazzydj.app');

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allowed.includes(perm));
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
