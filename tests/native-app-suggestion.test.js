import { describe, it, expect } from 'vitest';
import {
  ANDROID_RELEASES_URL,
  WINDOWS_RELEASES_URL,
  detectInAppBrowser,
  detectWebDevice,
  nativeAppRecommendation,
} from '../src/planner/native';
import { APP_PACKAGE_INFO } from '../src/services/appDownloadEngine';

describe('Web device detection & native app suggestion', () => {
  it('detects Android, Windows, and other platforms from userAgent', () => {
    expect(detectWebDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36')).toBe('android');
    expect(detectWebDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')).toBe('windows');
    expect(detectWebDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36')).toBe('other');
    expect(detectWebDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('other');
    expect(detectWebDevice('')).toBe('other');
  });

  it('recommends the Android APK on Android devices and states notifications require the native app', () => {
    const rec = nativeAppRecommendation('android');
    expect(rec.device).toBe('android');
    expect(rec.title).toContain('Android');
    expect(rec.url).toBe(ANDROID_RELEASES_URL);
    expect(rec.reason.toLowerCase()).toContain('only the native android app');
    expect(rec.reason.toLowerCase()).toContain('notification');
    expect(rec.alternateUrl).toBe(WINDOWS_RELEASES_URL);
  });

  it('recommends the Windows native app on Windows devices and states notifications require the native app', () => {
    const rec = nativeAppRecommendation('windows');
    expect(rec.device).toBe('windows');
    expect(rec.title).toContain('Windows');
    expect(rec.url).toBe(WINDOWS_RELEASES_URL);
    expect(rec.reason.toLowerCase()).toContain('only the native windows app');
    expect(rec.reason.toLowerCase()).toContain('notification');
    expect(rec.alternateUrl).toBe(ANDROID_RELEASES_URL);
  });

  it('offers both Android and Windows apps on other devices and explains web cannot send notifications', () => {
    const rec = nativeAppRecommendation('other');
    expect(rec.device).toBe('other');
    expect(rec.url).toBe(ANDROID_RELEASES_URL);
    expect(rec.alternateUrl).toBe(WINDOWS_RELEASES_URL);
    expect(rec.reason.toLowerCase()).toContain('android and windows');
    expect(rec.reason.toLowerCase()).toContain('notification');
  });

  it('serves Android and Windows packages directly from same-origin /downloads/', () => {
    expect(APP_PACKAGE_INFO.android.primaryUrl).toBe('/downloads/TYMVERA-Android.bin');
    expect(APP_PACKAGE_INFO.android.filename).toBe('TYMVERA.apk');
    expect(APP_PACKAGE_INFO.windows.primaryUrl).toBe('/downloads/TYMVERA-Windows.bin');
    expect(APP_PACKAGE_INFO.windows.filename).toBe('TYMVERA-Windows-Setup.exe');
  });

  it('detects Instagram and social in-app browsers so Android users are guided to Chrome', () => {
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 14) Instagram 310.0.0')).toBe('Instagram');
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 14) FBAN/FBIOS')).toBe('Facebook');
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/125.0')).toBe('');
  });
});
