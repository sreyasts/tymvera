const pending = new Map();
let sequence = 0;
export const hasNativeAndroid = () => typeof window !== 'undefined' && typeof window.NativeAndroid?.request === 'function';
export const hasNativeWindows = () => typeof window !== 'undefined' && typeof window.NativeWindows?.request === 'function';
export const hasNativeHost = () => hasNativeAndroid() || hasNativeWindows();
export const nativePlatform = () => (hasNativeWindows() ? 'windows' : hasNativeAndroid() ? 'android' : 'web');

export const ANDROID_RELEASES_URL = 'https://github.com/sreyasts/tymvera/releases/latest';
export const WINDOWS_RELEASES_URL = 'https://github.com/sreyasts/tymvera/releases';

export function detectWebDevice(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  if (/Android/i.test(userAgent)) return 'android';
  if (/Windows/i.test(userAgent)) return 'windows';
  return 'other';
}

export function detectInAppBrowser(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  if (/Instagram/i.test(userAgent)) return 'Instagram';
  if (/FBAN|FBAV/i.test(userAgent)) return 'Facebook';
  if (/Snapchat/i.test(userAgent)) return 'Snapchat';
  if (/Line\//i.test(userAgent)) return 'Line';
  return '';
}

export function nativeAppRecommendation(device = detectWebDevice()) {
  if (device === 'android') {
    return {
      device: 'android',
      targetPlatform: 'android',
      alternatePlatform: 'windows',
      title: 'Get TYMVERA for Android',
      cta: 'Download Android app (.apk)',
      url: ANDROID_RELEASES_URL,
      reason: 'Only the native Android app can send task notifications — even when the app is closed or your screen is off.',
      inlineReason: 'Only the Android app can send task notifications.',
      alternateLabel: 'Also available for Windows',
      alternateUrl: WINDOWS_RELEASES_URL,
    };
  }
  if (device === 'windows') {
    return {
      device: 'windows',
      targetPlatform: 'windows',
      alternatePlatform: 'android',
      title: 'Get TYMVERA for Windows',
      cta: 'Download Windows app (.exe)',
      url: WINDOWS_RELEASES_URL,
      reason: 'Only the native Windows app can send task notifications via Windows Toast and System Tray.',
      inlineReason: 'Only the Windows native app can send task notifications.',
      alternateLabel: 'Also available for Android',
      alternateUrl: ANDROID_RELEASES_URL,
    };
  }
  return {
    device: 'other',
    targetPlatform: 'android',
    alternatePlatform: 'windows',
    title: 'Get TYMVERA for Android or Windows',
    cta: 'Download Android app (.apk)',
    url: ANDROID_RELEASES_URL,
    reason: 'Task notifications are only sent by our native Android and Windows apps. Web browsers cannot send TYMVERA notifications.',
    inlineReason: 'Only the Android and Windows native apps can send task notifications.',
    alternateLabel: 'Download Windows app (.exe)',
    alternateUrl: WINDOWS_RELEASES_URL,
  };
}
function activeBridge() {
  if (hasNativeWindows()) return { bridge: window.NativeWindows, label: 'Windows' };
  if (hasNativeAndroid()) return { bridge: window.NativeAndroid, label: 'Android' };
  return null;
}
if (typeof window !== 'undefined') window.__tymveraNativeResult = (id, response) => {
  const request = pending.get(id); if (!request) return;
  pending.delete(id); clearTimeout(request.timer);
  if (response.ok) request.resolve(response.value); else request.reject(new Error(response.error || 'The app could not complete this action.'));
};
export function nativeRequest(method, payload={}) {
  const active = activeBridge();
  if (!active) return Promise.reject(new Error('This action is available in the installed app.'));
  return new Promise((resolve,reject)=>{
    const id=String(++sequence);
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`${active.label} did not respond. Reopen the app and try again.`));},method==='signIn'?120000:['checkUpdates','startUpdate'].includes(method)?30000:20000);
    pending.set(id,{resolve,reject,timer});
    try{active.bridge.request(id,method,JSON.stringify(payload));}catch(error){clearTimeout(timer);pending.delete(id);reject(error);}
  });
}
