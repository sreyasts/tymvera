import {describe,it,expect} from 'vitest';
import {
  WEB_REMINDER_PROMPTED_KEY,
  dueWebReminders,
  readReminderToggle,
  shouldPromptWebNotifications,
  webNotificationOptions,
} from '../src/planner/webReminders';
import {emptyPlan} from '../src/planner/model';
const plan=()=>({...emptyPlan(),days:{'2026-11-01':{a:{id:'a',name:'Study',start:'09:00',duration:120,weight:4,updatedAt:1}}}});
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}
describe('Web reminder projection',()=>{
 it('reminds only due timed tasks within the recent window',()=>{
  expect(dueWebReminders(plan(),new Date('2026-11-01T08:59:00'))).toHaveLength(0);
  expect(dueWebReminders(plan(),new Date('2026-11-01T09:00:00'))).toHaveLength(0);
  expect(dueWebReminders(plan(),new Date('2026-11-01T09:00:00'),true)[0]).toMatchObject({end:false});
  expect(dueWebReminders(plan(),new Date('2026-11-01T11:00:00'))[0]).toMatchObject({end:true});
  expect(dueWebReminders(plan(),new Date('2026-11-01T11:31:00'))).toHaveLength(0);
 });
 it('skips completed and untimed work',()=>{
  const p=plan();p.days['2026-11-01'].a.completed=true;
  expect(dueWebReminders(p,new Date('2026-11-01T11:00:00'))).toHaveLength(0);
  p.days['2026-11-01'].a.completed=false;p.days['2026-11-01'].a.start='';
  expect(dueWebReminders(p,new Date('2026-11-01T11:00:00'))).toHaveLength(0);
 });
 it('delivers an overnight end against its original agenda date',()=>{
  const p=plan();p.days['2026-11-01'].a.start='23:00';
  expect(dueWebReminders(p,new Date('2026-11-02T01:00:00'))[0]).toMatchObject({date:'2026-11-01',end:true});
 });
 it('uses the app logo, monochrome badge, date route and a stable deduplication tag',()=>{
  const row=dueWebReminders(plan(),new Date('2026-11-01T11:00:00'))[0], options=webNotificationOptions(row);
  expect(options.icon).toContain('notification-logo.png?v=5');expect(options.badge).toBe('/notification-badge.png');
  expect(options.data.date).toBe('2026-11-01');expect(options.renotify).toBe(false);
  expect(options.tag).toBe(webNotificationOptions(row).tag);
 });
 it('defaults reminders and start alerts on and prompts for permission once on first open',()=>{
  const storage = memoryStorage();
  expect(readReminderToggle('tymvera_web_reminders_guest', true, storage)).toBe(true);
  expect(readReminderToggle('tymvera_web_reminders_guest:starts', true, storage)).toBe(true);
  storage.setItem('tymvera_web_reminders_guest:starts', 'false');
  expect(readReminderToggle('tymvera_web_reminders_guest:starts', true, storage)).toBe(false);

  expect(shouldPromptWebNotifications(true, 'default', storage)).toBe(true);
  expect(shouldPromptWebNotifications(true, 'granted', storage)).toBe(false);
  expect(shouldPromptWebNotifications(true, 'denied', storage)).toBe(false);
  expect(shouldPromptWebNotifications(false, 'default', storage)).toBe(false);

  storage.setItem(WEB_REMINDER_PROMPTED_KEY, 'true');
  expect(shouldPromptWebNotifications(true, 'default', storage)).toBe(false);
 });
});
