import Icon from "./Icon";
import React,{useEffect,useState} from 'react';
import {dateKey, shiftDate} from './model';
import {detectWebDevice,hasNativeHost,hasNativeWindows,nativeAppRecommendation,nativeRequest} from './native';
import {useWebReminders} from './webReminders';
export function useNativeReminders(plan,uid){
 const web=useWebReminders(plan,uid);
 const [status,setStatus]=useState(null),[error,setError]=useState('');
 async function refresh(){if(hasNativeHost())try{setStatus(await nativeRequest('status'));}catch(e){setError(e.message);}}
 useEffect(()=>{refresh();window.addEventListener('native-resume',refresh);return()=>window.removeEventListener('native-resume',refresh);},[]);
 useEffect(() => {
  if (!plan || !hasNativeHost()) return;
  let current = true;
  const since = shiftDate(dateKey(), -1);
  const recent = (records) => Object.fromEntries(
    Object.entries(records || {}).filter(([date]) => date >= since),
  );
  nativeRequest('saveReminders', {
    plan: { ...plan, days: recent(plan.days), dayModes: recent(plan.dayModes) },
    uid: uid || '',
  }).then((value) => { if (current) setStatus(value); })
    .catch((e) => { if (current) setError(e.message); });
  return () => { current = false; };
 }, [plan, uid]);

 async function action(method, payload) {
  setError('');
  try {
   const result = await nativeRequest(method, payload);
   if (result && typeof result === 'object') setStatus(result);
   else await refresh();
   return true;
  } catch (e) {
   setError(e.message);
   return false;
  }
 }
 return { status, error, action, web };
}

export default function NativeReminders({ controller, inline = false, onDownloadApp }) {
 const { status, error, action, web } = controller;
 const native = hasNativeHost();
 const supported = native ? !!status : web.supported;
 const enabled = native ? !!status?.enabled : web.enabled;
 const granted = native ? status?.notificationsGranted : web.permission === 'granted';
 const includeStarts = native ? !!status?.includeStarts : web.includeStarts;
 const notice = native ? error || status?.error : web.error;
 const [testSent, setTestSent] = useState(false);
 if(hasNativeWindows())return inline ? null : <section className="settings-section"><h2>Windows reminders</h2><p>Native Windows toast notifications remind you when a timed block starts, even while the window is closed to the system tray. Anytime blocks have no reminder.</p><p>{!status?'Checking Windows…':!status.enabled?'Reminders are off.':!status.notificationsGranted?'Windows notifications appear muted or blocked in System > Notifications.':`${status.scheduled} upcoming reminders scheduled.${status.launchAtStartup?' Starts automatically with Windows.':''}`}</p><div className="button-row"><button className="secondary" onClick={()=>action(status?.enabled?'disableReminders':'enableReminders')}>{status?.enabled?'Turn off reminders':'Enable reminders'}</button><button className="secondary" onClick={()=>action(status?.launchAtStartup?'disableStartup':'enableStartup')}>{status?.launchAtStartup?'Disable startup launch':'Start with Windows'}</button>{status?.enabled&&!status?.notificationsGranted&&<button className="secondary" onClick={()=>action('notificationSettings')}>Windows notification settings</button>}<button className="secondary" onClick={() => action('testReminder').then(setTestSent)}>Send test notification</button></div><p className="fine-print">Closing the window keeps TYMVERA running in the Windows system tray so scheduled reminders still fire. Windows controls notification banner layout, Focus Assist, and light/dark appearance. Recent missed reminders up to 12 hours are summarized on reopen or wake. Nothing can display while the PC is powered off.</p>{testSent&&<p role="status">Test notification sent. Check Windows Action Center.</p>}{status?.error&&<p className="error-text" role="alert">{status.error}</p>}{error&&<p className="error-text" role="alert">{error}</p>}</section>;
 if (!native) {
  const recommendation = nativeAppRecommendation(detectWebDevice());
  if (inline) {
   return (
    <aside className="reminder-inline" aria-label="Task notifications">
     <p>{recommendation.inlineReason}</p>
     {onDownloadApp ? (
      <button type="button" className="secondary" onClick={() => onDownloadApp(recommendation.targetPlatform)}>
       {recommendation.cta}
      </button>
     ) : (
      <a className="secondary inline-link" href={recommendation.url} target="_blank" rel="noreferrer">
       {recommendation.cta}
      </a>
     )}
    </aside>
   );
  }
  return (
   <section className="settings-section">
    <h2><Icon name="bell" />Task notifications</h2>
    <p>{recommendation.reason}</p>
    <div className="button-row">
     {onDownloadApp ? (
      <button type="button" className="primary compact" onClick={() => onDownloadApp(recommendation.targetPlatform)}>
       {recommendation.cta}
      </button>
     ) : (
      <a className="primary compact inline-link" href={recommendation.url} target="_blank" rel="noreferrer">
       {recommendation.cta}
      </a>
     )}
     {recommendation.alternateUrl && (
      onDownloadApp ? (
       <button type="button" className="secondary" onClick={() => onDownloadApp(recommendation.alternatePlatform)}>
        {recommendation.alternateLabel}
       </button>
      ) : (
       <a className="secondary inline-link" href={recommendation.alternateUrl} target="_blank" rel="noreferrer">
        {recommendation.alternateLabel}
       </a>
      )
     )}
    </div>
    <p className="fine-print">
     Your plan and Google account sync stay the same across web, Android, and Windows. Only the native Android and Windows apps can send notifications.
    </p>
   </section>
  );
 }
 const toggle = () => native ? action(enabled ? 'disableReminders' : 'enableReminders') : web.toggle();
 const setStarts = (value) => native ? action('setReminderStarts', { enabled: value }) : web.setIncludeStarts(value);
 const statusText = !supported
  ? native ? 'Checking Android…' : 'Notifications are unavailable in this browser.'
  : !enabled ? 'Get reminders when timed blocks start and end.'
  : !granted
   ? native
    ? 'Allow notifications in device settings.'
    : web.permission === 'default'
     ? 'Allow notifications to get reminders when timed blocks start and end.'
     : 'Allow notifications for tymvera-app.web.app in your browser settings.'
  : native
   ? `${status.scheduled} upcoming reminders${status.exactAlarmAllowed ? ' scheduled.' : ' scheduled. Timing may vary.'}`
   : 'Reminders run while this page is open.';

 if (inline) {
  const precise = native && enabled && granted && !status.exactAlarmAllowed;
  if (!supported || (enabled && granted && !precise)) return null;
  return (
   <aside className="reminder-inline" aria-label="Task reminders">
    <p>{statusText}</p>
    {precise
     ? <button className="secondary" onClick={() => action('alarmSettings')}>Allow precise reminders</button>
     : !enabled
      ? <button className="secondary" onClick={toggle}>Enable reminders</button>
      : native
       ? <button className="secondary" onClick={() => action('notificationSettings')}>Notification settings</button>
       : web.permission === 'default' && <button className="secondary" onClick={web.requestPermission}>Allow notifications</button>}
    {notice && <p className="error-text" role="alert">{notice}</p>}
   </aside>
  );
 }

 return (
  <section className="settings-section">
   <h2><Icon name="bell" />Task reminders</h2>
   <p>{statusText}</p>
   <p>{native ? 'Android can notify you with the screen off or the app closed.' : 'Use the Android app for reminders when the app is closed.'} Anytime blocks have no reminder.</p>
   <div className="button-row">
    <button className="secondary" disabled={!supported} onClick={toggle}>
     {enabled ? 'Turn off reminders' : 'Enable reminders'}
    </button>
    {enabled && !granted && (native
     ? <button className="secondary" onClick={() => action('notificationSettings')}>Notification settings</button>
     : web.permission === 'default' && <button className="secondary" onClick={web.requestPermission}>Allow notifications</button>)}
    {native && enabled && granted && !status.exactAlarmAllowed && <button className="secondary" onClick={() => action('alarmSettings')}>Allow precise reminders</button>}
    {native && enabled && status?.batteryOptimizationIgnored === false && <button className="secondary" onClick={() => action('batterySettings')}>Allow background battery</button>}
    {enabled && granted && <button className="text-button" onClick={async () => {
     if (native) setTestSent(await action('testReminder'));
     else await web.test();
    }}>Send test notification</button>}
   </div>
   {enabled && <label className="reminder-option">
    <input type="checkbox" checked={includeStarts} onChange={(event) => setStarts(event.target.checked)} />
    Also remind me when a block starts
   </label>}
   {(testSent || web.testSent) && <p role="status">Check your notification tray for the test reminder.</p>}
   {notice && <p className="error-text" role="alert">{notice}</p>}
  </section>
 );
}
