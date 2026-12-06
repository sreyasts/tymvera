import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  compareVersions,
  selectLatestWindowsRelease,
} = require('../windows-app/lib/updater.js');

describe('Windows native updater', () => {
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
          },
        ],
      },
    ];

    expect(selectLatestWindowsRelease(releases, '3.4.1', true)).toEqual({
      version: '3.4.2',
      name: 'TYMVERA-Windows-Portable-3.4.2-x64.exe',
      url: 'https://github.com/sreyasts/tymvera/releases/download/v3.4.2/TYMVERA-Windows-Portable-3.4.2-x64.exe',
      size: 80_000_000,
      sha256: '',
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
