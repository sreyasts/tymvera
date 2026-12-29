'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  Notification,
  ipcMain,
  dialog,
  shell,
  nativeTheme,
  powerMonitor,
} = require('electron');

const {
  dateKey,
  format12h,
  projectReminders,
  evaluateDueReminders,
  pruneDelivered,
} = require('./lib/scheduler');
const {
  APP_USER_MODEL_ID,
  registerWindowsToastIdentity,
  isWindowsToastEnabled,
  sendElectronToast,
  sendPowerShellWinRtToast,
} = require('./lib/winToast');
const { createWindowsUpdater } = require('./lib/updater');

const PREFERRED_PORT = 41835;
const STARTUP_HIDDEN_ARG = '--hidden';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

let mainWindow = null;
let tray = null;
let staticServer = null;
let serverUrl = null;
let isQuitting = false;
let schedulerInterval = null;
let nextExactTimer = null;
const activeNotifications = new Set();
const winUpdater = createWindowsUpdater({
  app,
  getInstalledVersion: () => app.getVersion(),
  onBeforeQuitForUpdate: () => {
    isQuitting = true;
    app.quit();
  },
});

function resolveWebDistDir() {
  const packaged = path.join(__dirname, 'web-dist');
  if (fs.existsSync(path.join(packaged, 'index.html'))) return packaged;
  return path.resolve(__dirname, '..', 'dist');
}

function resolveAssetPath(filename) {
  const unpacked = path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'build-assets', filename);
  if (fs.existsSync(unpacked)) return unpacked;
  const local = path.join(__dirname, 'build-assets', filename);
  if (fs.existsSync(local)) return local;
  return path.resolve(__dirname, '..', 'public', filename);
}

function stateFilePath() {
  return path.join(app.getPath('userData'), 'reminders-state.json');
}

function readState() {
  try {
    const raw = fs.readFileSync(stateFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed.enabled !== false,
      plan: parsed.plan && typeof parsed.plan === 'object' ? parsed.plan : null,
      updatedAt: Number(parsed.updatedAt) || 0,
      delivered: parsed.delivered && typeof parsed.delivered === 'object' ? parsed.delivered : {},
      error: '',
    };
  } catch (_) {
    return {
      enabled: true,
      plan: null,
      updatedAt: 0,
      delivered: {},
      error: '',
    };
  }
}

function writeState(next) {
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${stateFilePath()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, stateFilePath());
}

let state = null;
function getState() {
  if (!state) state = readState();
  return state;
}

function saveState(patch) {
  const current = getState();
  const next = { ...current, ...patch };
  state = next;
  writeState(next);
  return next;
}

function cleanChromeUserAgent() {
  return app.userAgentFallback
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*tymvera-windows\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function startLocalWebServer(webDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let filePath = path.resolve(webDir, safeRel);
      if (!filePath.startsWith(path.resolve(webDir))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(webDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        server.listen(0, 'localhost', () => {
          const addr = server.address();
          resolve({ server, url: `http://localhost:${addr.port}` });
        });
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, 'localhost', () => {
      const addr = server.address();
      resolve({ server, url: `http://localhost:${addr.port}` });
    });
  });
}

function focusWindow(targetDate) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(false, targetDate);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  if (targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    mainWindow.webContents
      .executeJavaScript(`window.dispatchEvent(new CustomEvent('native-navigate', { detail: ${JSON.stringify({ date: targetDate })} }))`)
      .catch(() => {});
  }
}

async function dispatchDesktopToast({ title, body, date }) {
  const iconPath = resolveAssetPath('notification-logo.png');
  const onClick = () => focusWindow(date);
  try {
    const res = sendElectronToast(Notification, { title, body, iconPath, onClick });
    if (res.sent && res.notification) {
      activeNotifications.add(res.notification);
      res.notification.on('close', () => activeNotifications.delete(res.notification));
      return true;
    }
  } catch (err) {
    console.warn('[TYMVERA Windows] Electron Notification failed, trying WinRT fallback:', err);
  }
  return sendPowerShellWinRtToast({ title, body, iconPath });
}

function getStartupEnabled() {
  try {
    return !!app.getLoginItemSettings({ args: [STARTUP_HIDDEN_ARG] }).openAtLogin;
  } catch (_) {
    return false;
  }
}

function setStartupEnabled(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: !!enabled,
      args: enabled ? [STARTUP_HIDDEN_ARG] : [],
    });
    return true;
  } catch (_) {
    return false;
  }
}

async function getStatus() {
  const current = getState();
  const rows = current.enabled && current.plan ? projectReminders(current.plan, new Date()) : [];
  const nowMs = Date.now();
  const upcomingCount = rows.filter((r) => r.time > nowMs).length;
  const notificationsGranted = await isWindowsToastEnabled();
  return {
    enabled: !!current.enabled,
    notificationsGranted,
    exactAlarmAllowed: true,
    launchAtStartup: getStartupEnabled(),
    scheduled: upcomingCount,
    updatedAt: current.updatedAt || 0,
    error: current.error || '',
    platform: 'windows',
  };
}

async function processDueReminders() {
  const current = getState();
  if (!current.enabled || !current.plan) return;
  const now = new Date();
  const nowMs = now.getTime();
  const rows = projectReminders(current.plan, now);
  const { dueNow, missedCatchUp, upcoming } = evaluateDueReminders(rows, current, nowMs);

  const nextDelivered = pruneDelivered(current.delivered, nowMs);
  let changed = Object.keys(nextDelivered).length !== Object.keys(current.delivered || {}).length;

  for (const row of dueNow) {
    nextDelivered[row.id] = nowMs;
    changed = true;
    await dispatchDesktopToast({
      title: row.name,
      body: `${format12h(row.start)} · ${row.duration} planned minutes. Open your plan to log time.`,
      date: row.date,
    });
  }

  if (missedCatchUp.length > 0) {
    for (const row of missedCatchUp) {
      nextDelivered[row.id] = nowMs;
    }
    changed = true;
    const summaryNames = missedCatchUp.slice(0, 5).map((r) => r.name).join(', ');
    await dispatchDesktopToast({
      title: `${missedCatchUp.length} recent reminder${missedCatchUp.length === 1 ? '' : 's'} missed`,
      body: `${summaryNames}. Open your plan to review and log time.`,
      date: missedCatchUp[missedCatchUp.length - 1].date,
    });
  }

  if (changed) {
    saveState({ delivered: nextDelivered, error: '' });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.executeJavaScript("window.dispatchEvent(new Event('native-resume'))").catch(() => {});
    }
  }

  if (nextExactTimer) {
    clearTimeout(nextExactTimer);
    nextExactTimer = null;
  }
  if (upcoming.length > 0) {
    const delay = upcoming[0].time - Date.now();
    if (delay > 0 && delay <= 5 * 60 * 1000) {
      nextExactTimer = setTimeout(() => {
        processDueReminders().catch(() => {});
      }, delay + 250);
    }
  }
  refreshTrayMenu().catch(() => {});
}

function replyToRenderer(id, value, error) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const response = error == null ? { ok: true, value: value ?? null } : { ok: false, error: String(error) };
  mainWindow.webContents
    .executeJavaScript(
      `window.__tymveraNativeResult && window.__tymveraNativeResult(${JSON.stringify(String(id))}, ${JSON.stringify(response)})`,
    )
    .catch(() => {});
}

async function handleNativeRequest(id, method, json) {
  if (typeof json === 'string' && json.length > 4 * 1024 * 1024) {
    replyToRenderer(id, null, 'The plan is too large.');
    return;
  }
  const data = json ? JSON.parse(json) : {};
  switch (method) {
    case 'checkUpdates': {
      replyToRenderer(id, await winUpdater.check(!!data.force), null);
      break;
    }
    case 'updateStatus': {
      replyToRenderer(id, winUpdater.status(), null);
      break;
    }
    case 'startUpdate': {
      replyToRenderer(id, await winUpdater.start(), null);
      break;
    }
    case 'installUpdate': {
      replyToRenderer(id, await winUpdater.install(), null);
      break;
    }
    case 'status': {
      replyToRenderer(id, await getStatus(), null);
      break;
    }
    case 'saveReminders': {
      saveState({
        plan: data.plan || null,
        updatedAt: Date.now(),
        error: '',
      });
      await processDueReminders();
      replyToRenderer(id, await getStatus(), null);
      break;
    }
    case 'enableReminders': {
      saveState({ enabled: true, error: '' });
      await processDueReminders();
      replyToRenderer(id, await getStatus(), null);
      break;
    }
    case 'disableReminders': {
      saveState({ enabled: false, error: '' });
      if (nextExactTimer) {
        clearTimeout(nextExactTimer);
        nextExactTimer = null;
      }
      await refreshTrayMenu();
      replyToRenderer(id, await getStatus(), null);
      break;
    }
    case 'enableStartup': {
      setStartupEnabled(true);
      await refreshTrayMenu();
      replyToRenderer(id, await getStatus(), null);
      break;
    }
    case 'disableStartup': {
      setStartupEnabled(false);
      await refreshTrayMenu();
      replyToRenderer(id, await getStatus(), null);
      break;
    }
    case 'testReminder': {
      const sent = await dispatchDesktopToast({
        title: 'TYMVERA · Test reminder',
        body: 'Windows notifications are working. Your scheduled blocks will alert here even when minimized to the tray.',
        date: dateKey(),
      });
      if (!sent) {
        throw new Error('Windows could not display the notification. Check System > Notifications.');
      }
      replyToRenderer(id, true, null);
      break;
    }
    case 'notificationSettings': {
      await shell.openExternal('ms-settings:notifications');
      replyToRenderer(id, true, null);
      break;
    }
    case 'signOut': {
      saveState({ enabled: false, plan: null });
      await refreshTrayMenu();
      replyToRenderer(id, true, null);
      break;
    }
    case 'appearance': {
      const dark = !!data.dark;
      nativeTheme.themeSource = dark ? 'dark' : 'light';
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBackgroundColor(dark ? '#0b1530' : '#ddeaff');
      }
      replyToRenderer(id, true, null);
      break;
    }
    case 'export': {
      const text = String(data.text || '');
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Export TYMVERA Backup',
        defaultPath: `TYMVERA-backup-${dateKey()}.json`,
        filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      });
      if (!result.canceled && result.filePath) {
        fs.writeFileSync(result.filePath, text, 'utf8');
      }
      replyToRenderer(id, true, null);
      break;
    }
    default:
      replyToRenderer(id, null, `Unknown Windows action: ${method}`);
  }
}

function createMainWindow(startHidden = false, targetDate = '') {
  const iconPath = resolveAssetPath('icon.ico');
  mainWindow = new BrowserWindow({
    width: 480,
    height: 860,
    minWidth: 360,
    minHeight: 600,
    show: !startHidden,
    title: 'TYMVERA',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b1530' : '#ddeaff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setUserAgent(cleanChromeUserAgent());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('https://accounts.google.com/') ||
      url.startsWith('https://project-ea669f75-72dd-4adf-a08.firebaseapp.com/') ||
      url.startsWith(serverUrl || 'http://localhost')
    ) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 500,
          height: 680,
          autoHideMenuBar: true,
          parent: mainWindow,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('focus', () => {
    mainWindow.webContents.executeJavaScript("window.dispatchEvent(new Event('native-resume'))").catch(() => {});
  });

  const suffix = targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? `/?date=${targetDate}` : '/';
  mainWindow.loadURL(`${serverUrl}${suffix}`);
}

async function refreshTrayMenu() {
  if (!tray) return;
  const current = getState();
  const startup = getStartupEnabled();
  const status = await getStatus();
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open TYMVERA',
      click: () => focusWindow(),
    },
    {
      label: status.enabled ? `Reminders on (${status.scheduled} upcoming)` : 'Reminders off',
      type: 'checkbox',
      checked: !!current.enabled,
      click: async () => {
        saveState({ enabled: !current.enabled });
        await processDueReminders();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.executeJavaScript("window.dispatchEvent(new Event('native-resume'))").catch(() => {});
        }
        await refreshTrayMenu();
      },
    },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: startup,
      click: async () => {
        setStartupEnabled(!startup);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.executeJavaScript("window.dispatchEvent(new Event('native-resume'))").catch(() => {});
        }
        await refreshTrayMenu();
      },
    },
    {
      label: 'Send test notification',
      click: () => {
        dispatchDesktopToast({
          title: 'TYMVERA · Test reminder',
          body: 'Windows notifications are working.',
          date: dateKey(),
        }).catch(() => {});
      },
    },
    { type: 'separator' },
    {
      label: 'Quit TYMVERA',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
  tray.setToolTip(
    status.enabled
      ? `TYMVERA · ${status.scheduled} upcoming reminder${status.scheduled === 1 ? '' : 's'}`
      : 'TYMVERA · Reminders paused',
  );
}

function setupTray() {
  const iconPath = resolveAssetPath('icon.ico');
  const fallbackPng = resolveAssetPath('favicon-32.png');
  const chosenIcon = fs.existsSync(iconPath) ? iconPath : fallbackPng;
  tray = new Tray(chosenIcon);
  tray.on('double-click', () => focusWindow());
  tray.on('click', () => focusWindow());
  refreshTrayMenu().catch(() => {});
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    focusWindow();
  });

  app.whenReady().then(async () => {
    await registerWindowsToastIdentity(resolveAssetPath('notification-logo.png'));
    const started = await startLocalWebServer(resolveWebDistDir());
    staticServer = started.server;
    serverUrl = started.url;

    ipcMain.on('tymvera-native-request', (_event, payload) => {
      if (!payload || !payload.id) return;
      handleNativeRequest(payload.id, payload.method, payload.json).catch((err) => {
        replyToRenderer(payload.id, null, err?.message || 'Windows could not complete this action.');
      });
    });

    const startHidden = process.argv.includes(STARTUP_HIDDEN_ARG);
    createMainWindow(startHidden);
    setupTray();

    await processDueReminders();
    schedulerInterval = setInterval(() => {
      processDueReminders().catch(() => {});
    }, 10000);

    powerMonitor.on('resume', () => {
      processDueReminders().catch(() => {});
    });
  });

  app.on('window-all-closed', (event) => {
    // Keep background tray & reminder scheduler alive on Windows unless quitting explicitly
    if (!isQuitting) {
      event?.preventDefault?.();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (schedulerInterval) clearInterval(schedulerInterval);
    if (nextExactTimer) clearTimeout(nextExactTimer);
    if (staticServer) {
      try { staticServer.close(); } catch (_) {}
    }
  });
}
