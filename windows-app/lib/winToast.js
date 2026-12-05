'use strict';

const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const APP_USER_MODEL_ID = 'app.web.tymvera.desktop';

function execFileAsync(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, (error, stdout, stderr) => {
      resolve({ error, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/**
 * Registers the AppUserModelId under HKCU so Windows 10/11 Action Center displays
 * toast notifications with the TYMVERA brand name and icon even when unpackaged.
 */
async function registerWindowsToastIdentity(iconPath) {
  if (process.platform !== 'win32') return false;
  const keyPath = `HKCU\\Software\\Classes\\AppUserModelId\\${APP_USER_MODEL_ID}`;
  await execFileAsync('reg.exe', ['add', keyPath, '/v', 'DisplayName', '/t', 'REG_SZ', '/d', 'TYMVERA', '/f']);
  if (iconPath && fs.existsSync(iconPath)) {
    await execFileAsync('reg.exe', ['add', keyPath, '/v', 'IconUri', '/t', 'REG_SZ', '/d', iconPath, '/f']);
  }
  await execFileAsync('reg.exe', ['add', keyPath, '/v', 'IconBackgroundColor', '/t', 'REG_SZ', '/d', 'FF181B19', '/f']);
  return true;
}

async function isWindowsToastEnabled() {
  if (process.platform !== 'win32') return true;
  const globalRes = await execFileAsync('reg.exe', [
    'query',
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications',
    '/v',
    'ToastEnabled',
  ]);
  if (!globalRes.error && /ToastEnabled\s+REG_DWORD\s+0x0\b/i.test(globalRes.stdout)) {
    return false;
  }

  const appRes = await execFileAsync('reg.exe', [
    'query',
    `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\${APP_USER_MODEL_ID}`,
    '/v',
    'Enabled',
  ]);
  if (!appRes.error && /Enabled\s+REG_DWORD\s+0x0\b/i.test(appRes.stdout)) {
    return false;
  }
  return true;
}

function sendElectronToast(NotificationCtor, { title, body, iconPath, onClick }) {
  if (!NotificationCtor || !NotificationCtor.isSupported()) {
    return { sent: false, reason: 'Electron Notification API is not supported on this host.' };
  }
  const notification = new NotificationCtor({
    title: String(title || 'TYMVERA'),
    body: String(body || ''),
    icon: iconPath && fs.existsSync(iconPath) ? iconPath : undefined,
    silent: false,
  });
  if (typeof onClick === 'function') {
    notification.on('click', () => {
      try { onClick(); } catch (_) {}
    });
  }
  notification.show();
  return { sent: true, notification };
}

async function sendPowerShellWinRtToast({ title, body, iconPath }) {
  if (process.platform !== 'win32') return false;
  const escapeXml = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const safeTitle = escapeXml(title || 'TYMVERA');
  const safeBody = escapeXml(body || '');
  const logoTag =
    iconPath && fs.existsSync(iconPath)
      ? `<image placement="appLogoOverride" hint-crop="circle" src="file:///${escapeXml(path.resolve(iconPath).replace(/\\/g, '/'))}"/>`
      : '';

  const xml = `<toast><visual><binding template="ToastGeneric"><text>${safeTitle}</text><text>${safeBody}</text>${logoTag}</binding></visual></toast>`;
  const script = `
$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('${xml.replace(/'/g, "''")}')
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${APP_USER_MODEL_ID}').Show($toast)
`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const res = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded]);
  return !res.error;
}

module.exports = {
  APP_USER_MODEL_ID,
  registerWindowsToastIdentity,
  isWindowsToastEnabled,
  sendElectronToast,
  sendPowerShellWinRtToast,
};
