import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  compareVersions,
  createWindowsUpdater,
  selectLatestWindowsRelease,
} = require('../windows-app/lib/updater.js');

describe('Windows native updater', () => {
  it('auto-downloads once, reuses verified files and refuses changes before install', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tymvera-update-'));
    const file = Buffer.from('test installer');
    const name = 'TYMVERA-Windows-3.4.7-x64.exe';
    const url = 'https://github.com/sreyasts/tymvera/releases/download/v3.4.7/' + name;
    const release = { tag_name: 'v3.4.7', assets: [{
      state: 'uploaded', name, browser_download_url: url, size: file.length,
      digest: 'sha256:' + createHash('sha256').update(file).digest('hex'),
    }] };
    const get = vi.spyOn(require('node:https'), 'get').mockImplementation((address, options, callback) => {
      const body = address === url ? file : Buffer.from(JSON.stringify([release]));
      const response = Object.assign(Readable.from([body]), { statusCode: 200, headers: {} });
      queueMicrotask(() => callback(response));
      return new EventEmitter();
    });
    vi.stubEnv('PORTABLE_EXECUTABLE_FILE', '');
    const make = () => createWindowsUpdater({ app:{getPath:()=>dir}, getInstalledVersion:()=> '3.4.6' });
    try {
      const updater = make();
      expect((await updater.check()).state).toBe('downloading');
      await vi.waitFor(() => expect(updater.status().state).toBe('ready'));
      const restarted = make();
      expect((await restarted.check()).state).toBe('ready');
      expect(get.mock.calls.filter(([address]) => address === url)).toHaveLength(1);
      writeFileSync(join(dir, 'updates', name), Buffer.alloc(file.length));
      await expect(restarted.install()).rejects.toThrow('verification failed');
      expect(restarted.status().state).toBe('error');
    } finally {
      get.mockRestore();
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('requires a stable release and a valid digest for automatic downloads', () => {
    const name = 'TYMVERA-Windows-3.4.7-x64.exe';
    const asset = { name, state: 'uploaded', size: 5400000,
      browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.7/' + name };
    const release = { tag_name: 'v3.4.7', assets: [asset] };
    expect(selectLatestWindowsRelease([release], '3.4.6')).toBeNull();
    asset.digest = 'sha256:' + 'c'.repeat(64);
    expect(selectLatestWindowsRelease([{...release, prerelease:true}], '3.4.6')).toBeNull();
    expect(selectLatestWindowsRelease([release], '3.4.6').version).toBe('3.4.7');
  });
  it('compares semantic versions accurately and rejects malformed inputs', () => {
    expect(compareVersions('3.4.2', '3.4.1')).toBe(1);
    expect(compareVersions('3.5.0', '3.4.9')).toBe(1);
    expect(compareVersions('4.0.0', '3.9.9')).toBe(1);
    expect(compareVersions('3.4.1', '3.4.1')).toBe(0);
    expect(compareVersions('3.4.0', '3.4.1')).toBe(-1);
    expect(compareVersions('3.4', '3.4.1')).toBe(0);
    expect(compareVersions('', '3.4.1')).toBe(0);
  });

  it('selects the newest valid Windows NSIS installer release and parses sha256', () => {
    const hash = 'a'.repeat(64);
    const releases = [
      {
        tag_name: 'v3.4.1',
        draft: false,
        assets: [
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.4.1-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.1/TYMVERA-Windows-3.4.1-x64.exe',
            size: 82_000_000,
          },
        ],
      },
      {
        tag_name: 'v3.4.2',
        draft: false,
        assets: [
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-Portable-3.4.2-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-Portable-3.4.2-x64.exe',
            size: 80_000_000,
          },
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.4.2-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-3.4.2-x64.exe',
            size: 85_000_000,
            digest: `sha256:${hash.toUpperCase()}`,
          },
        ],
      },
    ];

    expect(selectLatestWindowsRelease(releases, '3.4.1', false)).toEqual({
      version: '3.4.2',
      name: 'TYMVERA-Windows-3.4.2-x64.exe',
      url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-3.4.2-x64.exe',
      size: 85_000_000,
      sha256: hash,
    });
  });

  it('selects the portable executable when running in portable mode', () => {
    const releases = [
      {
        tag_name: 'v3.4.2',
        draft: false,
        assets: [
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.4.2-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-3.4.2-x64.exe',
            size: 85_000_000,
          },
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-Portable-3.4.2-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-Portable-3.4.2-x64.exe',
            size: 80_000_000,
            digest: 'sha256:' + 'b'.repeat(64),
          },
        ],
      },
    ];

    expect(selectLatestWindowsRelease(releases, '3.4.1', true)).toEqual({
      version: '3.4.2',
      name: 'TYMVERA-Windows-Portable-3.4.2-x64.exe',
      url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-Portable-3.4.2-x64.exe',
      size: 80_000_000,
      sha256: 'b'.repeat(64),
    });
  });

  it('ignores drafts, untrusted URLs, invalid sizes, mismatched tags, and older or equal versions', () => {
    const releases = [
      {
        tag_name: 'v3.5.0',
        draft: true,
        assets: [
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.5.0-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.5.0/TYMVERA-Windows-3.5.0-x64.exe',
            size: 85_000_000,
          },
        ],
      },
      {
        tag_name: 'v3.5.1',
        draft: false,
        assets: [
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.5.1-x64.exe',
            browser_download_url: 'https://evil.example/TYMVERA-Windows-3.5.1-x64.exe',
            size: 85_000_000,
          },
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.5.2-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.5.1/TYMVERA-Windows-3.5.2-x64.exe',
            size: 85_000_000,
          },
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.5.1-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.5.1/TYMVERA-Windows-3.5.1-x64.exe',
            size: 0,
          },
          {
            state: 'starter',
            name: 'TYMVERA-Windows-3.5.1-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.5.1/TYMVERA-Windows-3.5.1-x64.exe',
            size: 85_000_000,
          },
        ],
      },
      {
        tag_name: 'v3.4.2',
        draft: false,
        assets: [
          {
            state: 'uploaded',
            name: 'TYMVERA-Windows-3.4.2-x64.exe',
            browser_download_url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-3.4.2-x64.exe',
            size: 85_000_000,
          },
        ],
      },
    ];

    expect(selectLatestWindowsRelease(releases, '3.4.2', false)).toBeNull();
    expect(selectLatestWindowsRelease(releases, '3.4.3', false)).toBeNull();
    expect(selectLatestWindowsRelease(null, '3.4.1', false)).toBeNull();
  });
});
