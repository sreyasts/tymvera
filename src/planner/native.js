const pending = new Map();
let sequence = 0;
export const hasNativeAndroid = () => typeof window !== 'undefined' && typeof window.NativeAndroid?.request === 'function';
export const hasNativeWindows = () => typeof window !== 'undefined' && typeof window.NativeWindows?.request === 'function';
export const hasNativeHost = () => hasNativeAndroid() || hasNativeWindows();
export const nativePlatform = () => (hasNativeWindows() ? 'windows' : hasNativeAndroid() ? 'android' : 'web');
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
