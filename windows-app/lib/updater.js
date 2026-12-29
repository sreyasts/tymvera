'use strict';

const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const RELEASES_API = 'https://api.github.com/repos/sreyasts/tymvera/releases?per_page=20';
const SEMVER_RE = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const TAG_RE = /^v(\d{1,6}\.\d{1,6}\.\d{1,6})$/;

function compareVersions(a, b) {
  if (!SEMVER_RE.test(String(a || '')) || !SEMVER_RE.test(String(b || ''))) {
    return 0;
  }
  const left = String(a).split('.').map(Number);
  const right = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

function selectLatestWindowsRelease(releases, installedVersion, isPortable = false) {
  if (!Array.isArray(releases)) return null;
  let best = null;
  for (const release of releases) {
    if (!release || release.draft || release.prerelease) continue;
    const tag = String(release.tag_name || '');
    const tagMatch = TAG_RE.exec(tag);
    if (!tagMatch) continue;
    const tagVersion = tagMatch[1];
    const assets = Array.isArray(release.assets) ? release.assets : [];
    for (const asset of assets) {
      if (!asset || asset.state !== 'uploaded') continue;
      const name = String(asset.name || '');
      const match = isPortable
        ? /^TYMVERA-Windows-Portable-(\d{1,6}\.\d{1,6}\.\d{1,6})-x64\.exe$/.exec(name)
        : /^TYMVERA-Windows-(\d{1,6}\.\d{1,6}\.\d{1,6})-x64\.exe$/.exec(name);
      if (!match) continue;
      const version = match[1];
      if (version !== tagVersion) continue;
      const url = String(asset.browser_download_url || '');
      if (url !== `https://github.com/sreyasts/tymvera/releases/download/${tag}/${name}`) continue;
      const size = Number(asset.size) || 0;
      if (size <= 0 || size > 300 * 1024 * 1024) continue;
      const digest = String(asset.digest || '');
      const sha256 = /^sha256:([0-9a-fA-F]{64})$/.test(digest) ? digest.slice(7).toLowerCase() : '';
      if (!sha256) continue;
      if (compareVersions(version, installedVersion) <= 0) continue;
      if (best && compareVersions(version, best.version) <= 0) continue;
      best = { version, name, url, size, sha256 };
    }
  }
  return best;
}

function fetchJson(url, userAgent) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': userAgent,
        },
        timeout: 10000,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('Updates are temporarily unavailable. Try again later.'));
          return;
        }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > 2 * 1024 * 1024) {
            req.destroy();
            reject(new Error('Update response was too large.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Update check timed out.'));
    });
  });
}

function downloadWithRedirects(url, destPath, userAgent, onProgress, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': userAgent }, timeout: 30000 },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            reject(new Error('Too many redirects while downloading update.'));
            return;
          }
          downloadWithRedirects(res.headers.location, destPath, userAgent, onProgress, redirectsLeft - 1)
            .then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Download failed (HTTP ${res.statusCode}).`));
          return;
        }
        const total = Number(res.headers['content-length']) || 0;
        let received = 0;
        const hash = crypto.createHash('sha256');
        const out = fs.createWriteStream(destPath);
        res.on('data', (chunk) => {
          received += chunk.length;
          hash.update(chunk);
          if (typeof onProgress === 'function') onProgress(received, total);
        });
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => resolve({ size: received, sha256: hash.digest('hex') }));
        });
        out.on('error', (err) => {
          fs.rmSync(destPath, { force: true });
          reject(err);
        });
        res.on('error', (err) => {
          out.destroy();
          fs.rmSync(destPath, { force: true });
          reject(err);
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Update download timed out.'));
    });
  });
}

async function verifiedInstaller(file, selected) {
  try {
    if ((await fs.promises.stat(file)).size !== selected.size) return false;
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex') === selected.sha256;
  } catch {
    return false;
  }
}

function createWindowsUpdater({ app, getInstalledVersion, onBeforeQuitForUpdate }) {
  const isPortable = !!process.env.PORTABLE_EXECUTABLE_FILE;
  let candidate = null;
  let checkedAt = 0;
  let state = 'idle';
  let progress = 0;
  let bytesDownloaded = 0;
  let totalBytes = 0;
  let readyPath = '';
  let error = '';

  function status() {
    const installedVersion = getInstalledVersion();
    const available = !!(candidate && compareVersions(candidate.version, installedVersion) > 0);
    return {
      installedVersion,
      available,
      version: candidate ? candidate.version : '',
      state,
      progress,
      bytesDownloaded,
      totalBytes: totalBytes || (candidate ? candidate.size : 0),
      canInstall: state === 'ready' && !!readyPath && fs.existsSync(readyPath),
      error,
      checkedAt,
    };
  }

  async function check(force = false) {
    const elapsed = Date.now() - checkedAt;
    if (!force && checkedAt > 0 && elapsed >= 0 && elapsed < 15 * 60 * 1000) {
      return status();
    }
    try {
      const releases = await fetchJson(RELEASES_API, `TYMVERA-Windows/${getInstalledVersion()}`);
      const latest = selectLatestWindowsRelease(releases, getInstalledVersion(), isPortable);
      checkedAt = Date.now();
      if (state === 'downloading' || state === 'verifying') return status();
      if (latest?.sha256 !== candidate?.sha256 || latest?.version !== candidate?.version ||
          (state === 'ready' && !fs.existsSync(readyPath))) {
        candidate = latest;
        state = 'idle';
        readyPath = '';
        progress = bytesDownloaded = totalBytes = 0;
      }
      if (state !== 'error') error = '';
      if (candidate && state === 'idle') return await start();
      return status();
    } catch (err) {
      error = err?.message || 'Could not check for updates.';
      throw new Error(error);
    }
  }

  async function start() {
    if (!candidate || compareVersions(candidate.version, getInstalledVersion()) <= 0) {
      throw new Error('No newer update is available.');
    }
    if (state === 'downloading' || state === 'verifying' || state === 'ready') {
      return status();
    }
    const updatesDir = path.join(app.getPath('userData'), 'updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const targetPath = path.join(updatesDir, candidate.name);
    const partPath = `${targetPath}.part`;
    fs.rmSync(partPath, { force: true });

    state = 'downloading';
    progress = 0;
    bytesDownloaded = 0;
    totalBytes = candidate.size;
    error = '';
    readyPath = '';

    const selected = candidate;
    if (fs.existsSync(targetPath)) {
      state = 'verifying';
      if (await verifiedInstaller(targetPath, selected)) {
        readyPath = targetPath;
        state = 'ready';
        progress = 100;
        bytesDownloaded = selected.size;
        return status();
      }
      state = 'downloading';
    }
    downloadWithRedirects(
      selected.url,
      partPath,
      `TYMVERA-Windows/${getInstalledVersion()}`,
      (done, total) => {
        bytesDownloaded = done;
        if (total > 0) totalBytes = total;
        const denom = totalBytes || selected.size;
        progress = denom > 0 ? Math.min(99, Math.round((done * 100) / denom)) : 0;
      },
    )
      .then(({ size, sha256 }) => {
        state = 'verifying';
        progress = 100;
        if (selected.size > 0 && size !== selected.size) {
          throw new Error('Downloaded installer size mismatch.');
        }
        if (sha256 !== selected.sha256) {
          throw new Error('Downloaded installer SHA-256 verification failed.');
        }
        fs.rmSync(targetPath, { force: true });
        fs.renameSync(partPath, targetPath);
        readyPath = targetPath;
        state = 'ready';
        error = '';
      })
      .catch((err) => {
        fs.rmSync(partPath, { force: true });
        state = 'error';
        error = err?.message || 'Update download failed.';
      });

    return status();
  }

  async function install() {
    if (state !== 'ready' || !readyPath || !candidate) {
      throw new Error('The update installer is not ready yet.');
    }
    state = 'verifying';
    if (!await verifiedInstaller(readyPath, candidate)) {
      readyPath = '';
      state = 'error';
      error = 'Installer verification failed. Tap Update to download again.';
      throw new Error(error);
    }
    state = 'ready';
    const child = spawn(readyPath, [], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    if (typeof onBeforeQuitForUpdate === 'function') {
      setTimeout(() => onBeforeQuitForUpdate(), 300);
    }
    return true;
  }

  return { status, check, start, install };
}

module.exports = {
  compareVersions,
  selectLatestWindowsRelease,
  createWindowsUpdater,
};
