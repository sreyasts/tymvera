import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { emptyPlan } from '../src/planner/model';

const require = createRequire(import.meta.url);
const {
  projectReminders,
  evaluateDueReminders,
  pruneDelivered,
  format12h,
} = require('../windows-app/lib/scheduler.js');

describe('Windows native reminder scheduler', () => {
  it('projects timed blocks across days, routines, and presets while skipping completed or untimed work', () => {
    const plan = {
      ...emptyPlan(),
      routines: {
        walk: {
          id: 'walk',
          name: 'Morning Walk',
          start: '07:30',
          duration: 30,
          days: [0, 1, 2, 3, 4, 5, 6],
          from: '2026-11-27',
          updatedAt: 1,
          deleted: false,
        },
      },
      days: {
        '2026-11-27': {
          focus: { id: 'focus', name: 'Deep Work', start: '09:00', duration: 90, completed: false, updatedAt: 1 },
          done: { id: 'done', name: 'Already Done', start: '08:00', duration: 20, completed: true, updatedAt: 1 },
          anytime: { id: 'anytime', name: 'Inbox Zero', start: '', duration: 15, completed: false, updatedAt: 1 },
        },
      },
    };

    const rows = projectReminders(plan, new Date('2026-11-27T06:00:00'), 1);
    expect(rows.map((r) => r.id)).toEqual([
      '2026-11-27:r-walk',
      '2026-11-27:focus',
      '2026-11-28:r-walk',
    ]);
    expect(rows[1].name).toBe('Deep Work');
    expect(format12h(rows[1].start)).toBe('9:00 AM');
  });

  it('distinguishes due-now notifications, recent 12h catch-up summaries, and already-delivered items', () => {
    const plan = {
      ...emptyPlan(),
      days: {
        '2026-11-27': {
          missed: { id: 'missed', name: 'Breakfast', start: '08:00', duration: 30, completed: false, updatedAt: 1 },
          due: { id: 'due', name: 'Standup', start: '10:15', duration: 15, completed: false, updatedAt: 1 },
          future: { id: 'future', name: 'Lunch', start: '12:30', duration: 45, completed: false, updatedAt: 1 },
        },
      },
    };
    const now = new Date('2026-11-27T10:20:00');
    const rows = projectReminders(plan, now, 0);
    const savedAt = new Date('2026-11-27T07:00:00').getTime();

    const firstPass = evaluateDueReminders(rows, { updatedAt: savedAt, delivered: {} }, now.getTime());
    expect(firstPass.dueNow.map((r) => r.name)).toEqual(['Standup']);
    expect(firstPass.missedCatchUp.map((r) => r.name)).toEqual(['Breakfast']);
    expect(firstPass.upcoming.map((r) => r.name)).toEqual(['Lunch']);

    const secondPass = evaluateDueReminders(
      rows,
      {
        updatedAt: savedAt,
        delivered: {
          '2026-11-27:due': now.getTime(),
          '2026-11-27:missed': now.getTime(),
        },
      },
      now.getTime(),
    );
    expect(secondPass.dueNow).toEqual([]);
    expect(secondPass.missedCatchUp).toEqual([]);
  });

  it('does not trigger retroactive missed alerts when a block was saved after its start time', () => {
    const plan = {
      ...emptyPlan(),
      days: {
        '2026-11-27': {
          earlier: { id: 'earlier', name: 'Earlier Task', start: '08:00', duration: 30, completed: false, updatedAt: 1 },
        },
      },
    };
    const now = new Date('2026-11-27T10:00:00');
    const rows = projectReminders(plan, now, 0);
    const savedLater = new Date('2026-11-27T09:00:00').getTime();
    const res = evaluateDueReminders(rows, { updatedAt: savedLater, delivered: {} }, now.getTime());
    expect(res.dueNow).toEqual([]);
    expect(res.missedCatchUp).toEqual([]);
  });

  it('prunes delivered receipts older than 48 hours', () => {
    const now = Date.now();
    const kept = pruneDelivered({
      fresh: now - 60 * 60 * 1000,
      stale: now - 49 * 60 * 60 * 1000,
    }, now);
    expect(Object.keys(kept)).toEqual(['fresh']);
  });
});

describe('Windows native bridge detection', () => {
  const originalWindow = globalThis.window;
  beforeEach(() => {
    globalThis.window = {};
    window.NativeAndroid = undefined;
    window.NativeWindows = undefined;
  });
  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it('routes nativeRequest through window.NativeWindows when hosted on Windows', async () => {
    vi.resetModules();
    const { hasNativeAndroid, hasNativeHost, hasNativeWindows, nativePlatform, nativeRequest } = await import('../src/planner/native');
    const calls = [];
    window.NativeWindows = {
      request(id, method, json) {
        calls.push({ id, method, json });
        window.__tymveraNativeResult(id, { ok: true, value: { platform: 'windows', scheduled: 3 } });
      },
    };

    expect(hasNativeWindows()).toBe(true);
    expect(hasNativeAndroid()).toBe(false);
    expect(hasNativeHost()).toBe(true);
    expect(nativePlatform()).toBe('windows');

    const res = await nativeRequest('status', { ping: 1 });
    expect(res).toEqual({ platform: 'windows', scheduled: 3 });
    expect(calls[0].method).toBe('status');
    expect(JSON.parse(calls[0].json)).toEqual({ ping: 1 });
  });
});
