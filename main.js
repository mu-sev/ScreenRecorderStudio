const { app, BrowserWindow, ipcMain, screen, globalShortcut, dialog, shell, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');

let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch (e) {
  autoUpdater = null;
}

let mainWindow = null;
let overlayWindow = null;

function getStorageDir() {
  const dir = path.join(app.getPath('videos'), 'ScreenRecorderStudio');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getRecoveryDir() {
  const dir = path.join(app.getPath('userData'), 'recovery');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getHistoryFile() {
  return path.join(app.getPath('userData'), 'recordings-history.json');
}

function readHistory() {
  try {
    const f = getHistoryFile();
    if (!fs.existsSync(f)) return [];
    const arr = JSON.parse(fs.readFileSync(f, 'utf8'));
    return arr.filter(item => item.filePath && fs.existsSync(item.filePath));
  } catch (e) {
    return [];
  }
}

function writeHistory(list) {
  try {
    fs.writeFileSync(getHistoryFile(), JSON.stringify(list, null, 2), 'utf8');
  } catch (e) {}
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1260,
    height: 850,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
  });
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.show();
    return;
  }
  const { width } = screen.getPrimaryDisplay().workAreaSize;
  overlayWindow = new BrowserWindow({
    width: 470,
    height: 64,
    x: Math.round((width - 470) / 2),
    y: 24,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // 5. استثناء القائمة العائمة من التقاط الشاشة على Windows (WDA_EXCLUDEFROMCAPTURE)
  if (typeof overlayWindow.setContentProtection === 'function') {
    overlayWindow.setContentProtection(true);
  }
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.loadFile('overlay.html');
  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

// اختصارات لوحة المفاتيح العالمية
function registerShortcuts() {
  try {
    globalShortcut.register('CommandOrControl+Shift+R', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:command', { action: 'toggle-start-stop' });
    });
    globalShortcut.register('CommandOrControl+Shift+P', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:command', { action: 'toggle-pause' });
    });
    globalShortcut.register('CommandOrControl+Shift+M', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:command', { action: 'toggle-mic' });
    });
    globalShortcut.register('CommandOrControl+Shift+S', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:command', { action: 'screenshot' });
    });
  } catch (e) {}
}

// IPC للقائمة العائمة
ipcMain.on('overlay:show', () => createOverlayWindow());
ipcMain.on('overlay:hide', () => {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.hide();
});
ipcMain.on('overlay:command', (_e, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('recorder:command', payload);
});
ipcMain.on('recorder:state', (_e, state) => {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.webContents.send('overlay:update', state);
});

// IPC مصادر الشاشة (لضمان العمل في Electron بدون قيود)
ipcMain.handle('desktop:get-sources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
  return sources.map(s => ({ id: s.id, name: s.name, thumbnail: s.thumbnail.toDataURL() }));
});

// 1. الحفظ الدائم في مجلد الفيديوهات + سجل دائم
ipcMain.handle('storage:save-file', async (_e, { buffer, filename, type, duration, fps }) => {
  const dir = getStorageDir();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fullPath = path.join(dir, safeName);
  fs.writeFileSync(fullPath, Buffer.from(buffer));

  const item = {
    id: Date.now().toString(),
    name: safeName,
    filePath: fullPath,
    type,
    duration,
    fps: fps || 30,
    createdAt: new Date().toLocaleString('ar-EG')
  };
  const list = readHistory();
  list.unshift(item);
  writeHistory(list);
  return item;
});

ipcMain.handle('storage:get-history', async () => readHistory());
ipcMain.handle('storage:get-dir', async () => getStorageDir());
ipcMain.handle('storage:open-folder', async (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath);
  else shell.openPath(getStorageDir());
});
ipcMain.handle('storage:delete-item', async (_e, id) => {
  const list = readHistory();
  const target = list.find(x => x.id === id);
  if (target && target.filePath && fs.existsSync(target.filePath)) {
    try { fs.unlinkSync(target.filePath); } catch (e) {}
  }
  const updated = list.filter(x => x.id !== id);
  writeHistory(updated);
  return updated;
});

// الحفظ التلقائي للطوارئ والاستعادة
ipcMain.handle('recovery:append-chunk', async (_e, { sessionId, buffer }) => {
  const recFile = path.join(getRecoveryDir(), `${sessionId}.webm`);
  fs.appendFileSync(recFile, Buffer.from(buffer));
  return recFile;
});
ipcMain.handle('recovery:clear', async (_e, sessionId) => {
  const recFile = path.join(getRecoveryDir(), `${sessionId}.webm`);
  if (fs.existsSync(recFile)) fs.unlinkSync(recFile);
});
ipcMain.handle('recovery:check', async () => {
  const dir = getRecoveryDir();
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.webm'));
  return files.map(f => ({ name: f, filePath: path.join(dir, f), size: fs.statSync(path.join(dir, f)).size }));
});
ipcMain.handle('recovery:recover-to-history', async (_e, recFilePath) => {
  if (!fs.existsSync(recFilePath)) return null;
  const destName = `recovered-${Date.now()}.webm`;
  const destPath = path.join(getStorageDir(), destName);
  fs.renameSync(recFilePath, destPath);
  const item = {
    id: Date.now().toString(),
    name: destName,
    filePath: destPath,
    type: 'video',
    duration: 'مستعاد',
    fps: 30,
    createdAt: new Date().toLocaleString('ar-EG')
  };
  const list = readHistory();
  list.unshift(item);
  writeHistory(list);
  return item;
});

// نظام التحديثات التلقائي
ipcMain.handle('updater:check', async () => {
  if (!autoUpdater) return { status: 'unavailable', message: 'نظام التحديث يعمل في النسخة المثبتة (.exe)' };
  try {
    const res = await autoUpdater.checkForUpdates();
    return { status: 'checked', version: res && res.updateInfo ? res.updateInfo.version : app.getVersion() };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
});

ipcMain.handle('app:get-version', async () => app.getVersion());

app.whenReady().then(() => {
  createMainWindow();
  registerShortcuts();

  if (autoUpdater) {
    autoUpdater.autoDownload = true;
    autoUpdater.on('update-available', (info) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updater:status', `يوجد تحديث جديد (${info.version}) جاري التحميل...`);
    });
    autoUpdater.on('update-downloaded', (info) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updater:status', `تم تحميل التحديث (${info.version}) — أعد تشغيل البرنامج للتثبيت`);
    });
    setTimeout(() => { autoUpdater.checkForUpdatesAndNotify().catch(() => {}); }, 4000);
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
