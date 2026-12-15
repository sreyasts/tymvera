import {useEffect,useState} from 'react';
import {blockEnd,blocksForDay,dateKey,shiftDate} from './model';
import {hasNativeHost} from './native';

export function dueWebReminders(plan, now = new Date(), includeStarts = false) {
  const today = dateKey(now);
  return [shiftDate(today, -1), today].flatMap((date) =>
    blocksForDay(plan, date).filter((block) => block.start && !block.completed).flatMap((block) => {
      const end = blockEnd(block);
      const endDate = end.nextDay ? shiftDate(date, 1) : date;
      const id = `${plan.resetAt || 0}:${date}:${block.id}:${block.start}`;
      const result = [{
        id: `${id}:end`, date, name: block.name, end: true,
        time: new Date(`${endDate}T${end.time}:00`).getTime(),
      }];
      if (includeStarts) result.push({
        id, date, name: block.name, end: false,
        time: new Date(`${date}T${block.start}:00`).getTime(),
      });
      return result;
    }),
  ).filter(({ time }) => now.getTime() >= time && now.getTime() - time <= 30 * 60000);
}
export function webNotificationOptions(row) {
  return {
    body: row.end ? 'Your planned block has ended. Open your plan to mark it done or log time.'
      : 'Your planned block starts now. Open your plan to log time.',
    icon:'/notification-logo.png?v=6',badge:'/notification-badge.png',tag:`tymvera:${row.id}`,
    renotify:false,data:{date:row.date},actions:[{action:'open',title:'Open plan'}],
  };
}
async function registration() {
  const result=await navigator.serviceWorker.getRegistration();
  if (!result?.active) throw new Error('Notifications are not ready. Reload the app and try again.');
  return result;
}
export const WEB_REMINDER_PROMPTED_KEY = 'tymvera_web_reminders_prompted_v1';

export function shouldPromptWebNotifications(supported, permission, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!supported || permission !== 'default') return false;
  try {
    return storage?.getItem(WEB_REMINDER_PROMPTED_KEY) !== 'true';
  } catch {
    return false;
  }
}

export function readReminderToggle(key, defaultValue = true, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const saved = storage?.getItem(key);
    if (saved === null || saved === undefined) return defaultValue;
    return saved === 'true';
  } catch {
    return defaultValue;
  }
}

export function useWebReminders(plan,uid) {
  const key=`tymvera_web_reminders_${uid||'guest'}`;
  const supported=!hasNativeHost() && typeof Notification!=='undefined' && 'serviceWorker' in navigator && window.isSecureContext;
  const [enabled,setEnabled]=useState(()=>readReminderToggle(key,true));
  const startsKey = `${key}:starts`;
  const [includeStarts, setStarts] = useState(() => readReminderToggle(startsKey, true));
  function setIncludeStarts(value) {
    try { localStorage.setItem(startsKey, String(value)); setStarts(value); }
    catch (e) { setError(e.message); }
  }
  const [permission,setPermission]=useState(supported?Notification.permission:'unsupported');
  const [error,setError]=useState(''),[testSent,setTestSent]=useState(false);
  useEffect(() => {
    if (!supported || typeof Notification === 'undefined') return;
    if (!shouldPromptWebNotifications(supported, Notification.permission)) return;
    try { localStorage.setItem(WEB_REMINDER_PROMPTED_KEY, 'true'); } catch {}
    Promise.resolve()
      .then(() => Notification.requestPermission())
      .then((value) => {
        const next = value || Notification.permission;
        setPermission(next);
        if (next === 'granted') {
          try {
            if (localStorage.getItem(key) === null) localStorage.setItem(key, 'true');
            if (localStorage.getItem(startsKey) === null) localStorage.setItem(startsKey, 'true');
          } catch {}
        }
      })
      .catch(() => {
        setPermission(Notification.permission);
      });
  }, [supported, key, startsKey]);
  useEffect(()=>{
    if (!supported || !plan || !enabled) return;
    let running=false;
    async function tick() {
      setPermission(Notification.permission);
      if (Notification.permission!=='granted' || running) return;
      running=true;
      try {
        const reg=await registration();
        for(const row of dueWebReminders(plan, new Date(), includeStarts)) {
          const receipt=`${key}:sent:${row.id}`;
          if(localStorage.getItem(receipt))continue;
          await reg.showNotification(row.name,webNotificationOptions(row));
          localStorage.setItem(receipt,String(Date.now()));
        }
      }catch(e){setError(e.message);}finally{running=false;}
    }
    tick();const timer=setInterval(tick,15000);
    window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);
    return()=>{clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick);};
  },[supported,plan,enabled,key,includeStarts]);
  async function requestPermission() {
    try {
      if (!supported) throw new Error('This browser does not support notifications. Use the Android app for reminders.');
      try { localStorage.setItem(WEB_REMINDER_PROMPTED_KEY, 'true'); } catch {}
      const value = await Notification.requestPermission();
      setPermission(value);
      if (value !== 'granted') throw new Error('Allow notifications for tymvera-app.web.app in your browser settings, then retry.');
      await registration();
      localStorage.setItem(key, 'true');
      setEnabled(true);
      setError('');
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }
  async function toggle() {
    try {
      if(!supported)throw new Error('This browser does not support notifications. Use the Android app for reminders.');
      if(!enabled) {
        const value=await Notification.requestPermission();setPermission(value);
        if(value!=='granted')throw new Error('Allow notifications for tymvera-app.web.app in your browser settings, then retry.');
        await registration();
      }
      localStorage.setItem(key,String(!enabled));setEnabled(!enabled);setError('');
    }catch(e){setError(e.message);}
  }
  async function test() {
    try {
      if(!supported || typeof Notification === 'undefined' || Notification.permission!=='granted')throw new Error('Enable web reminders first.');
      const reg=await registration();
      await reg.showNotification('TYMVERA · Test reminder',{...webNotificationOptions({id:'test',date:dateKey(),end:true}),body:'Your web notifications are working. The system controls their light or dark appearance.'});
      setTestSent(true);setError('');
    }catch(e){setError(e.message);}
  }
  return {supported,enabled,permission,error,testSent,toggle,requestPermission,test,includeStarts,setIncludeStarts};
}
