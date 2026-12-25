// One-click updates from the GitHub releases page (installed copies only)
const { app, BrowserWindow, ipcMain } = require('electron');

let updater = null;
function getUpdater() {
  if (updater) return updater;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = false; // nothing downloads until the button is pressed
  updater.on('error', (error) => console.error('Update:', error.message));
  updater.on('download-progress', (progress) => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('update:progress', progress.percent);
  });
  return updater;
}

const explain = (error) => (/404|no published versions|latest\.yml|Unable to find latest/i.test(String(error?.message))
  ? { state: 'none' }
  : { state: 'error' });

ipcMain.handle('update:check', async () => {
  if (!app.isPackaged) return { state: 'dev' };
  try {
    const result = await getUpdater().checkForUpdates();
    if (!result?.isUpdateAvailable) return { state: 'latest' };
    return { state: 'available', version: result.updateInfo.version };
  } catch (error) {
    return explain(error);
  }
});

ipcMain.handle('update:download', async () => {
  try {
    await getUpdater().downloadUpdate();
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.on('update:install', () => updater?.quitAndInstall());
