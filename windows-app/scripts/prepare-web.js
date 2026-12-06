'use strict';

const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..', '..');
const srcDist = path.join(rootDir, 'dist');
const srcPublic = path.join(rootDir, 'public');
const targetWeb = path.join(__dirname, '..', 'web-dist');
const targetAssets = path.join(__dirname, '..', 'build-assets');

if (!fs.existsSync(path.join(srcDist, 'index.html'))) {
  throw new Error('Production web bundle not found at dist/index.html. Run `npm run build` from the repository root first.');
}

fs.rmSync(targetWeb, { recursive: true, force: true });
fs.cpSync(srcDist, targetWeb, {
  recursive: true,
  filter: (src) => path.basename(src) !== 'downloads',
});

fs.mkdirSync(targetAssets, { recursive: true });
for (const file of ['icon.ico', 'icon.png', 'icon-192.png', 'notification-logo.png', 'favicon-32.png']) {
  const from = path.join(srcPublic, file);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, path.join(targetAssets, file));
  }
}

console.log('[TYMVERA Windows] Bundled web assets into windows-app/web-dist and windows-app/build-assets.');
