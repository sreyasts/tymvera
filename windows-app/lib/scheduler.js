'use strict';

const ACTIVE_DELIVERY_WINDOW_MS = 30 * 60 * 1000;
const CATCH_UP_WINDOW_MS = 12 * 60 * 60 * 1000;
const DELIVERED_RETENTION_MS = 48 * 60 * 60 * 1000;
const MAX_SCHEDULED_ROWS = 200;

function dateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDate(key, amount) {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + amount);
  return dateKey(d);
}

function templateRevision(template, date) {
  if (!template) return null;
  if (!Array.isArray(template.versions)) return template;
  return [...template.versions]
    .filter((v) => v && v.effectiveFrom <= date)
    .sort((a, b) => String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)))[0] || null;
}

function automaticTemplate(plan, date) {
  const weekday = new Date(`${date}T12:00:00`).getDay();
  return Object.values(plan?.templates || {})
    .filter((t) => {
      const rev = templateRevision(t, date);
      return rev && !rev.deleted && Array.isArray(rev.autoDays) && rev.autoDays.includes(weekday) && (!rev.from || rev.from <= date);
    })
    .sort((a, b) => (templateRevision(b, date)?.updatedAt || 0) - (templateRevision(a, date)?.updatedAt || 0))[0] || null;
}

function blocksForDay(plan, date) {
  if (!plan || date < (plan.trackingStart || '0000-00-00')) return [];
  const records = { ...(plan.days?.[date] || {}) };
  const mode = plan.dayModes?.[date];
  const chosenId = mode?.templateId || automaticTemplate(plan, date)?.id;
  const template = chosenId && plan.templates?.[chosenId];

  if (chosenId && (mode?.blocks || template)) {
    const definitions = mode?.blocks || templateRevision(template, date)?.blocks || [];
    const visible = {};
    for (const definition of definitions) {
      if (!definition || !definition.id) continue;
      const existing = records[definition.id];
      if (existing?.deleted) continue;
      visible[definition.id] =
        existing?.completed || existing?.actualMinutes > 0 || (existing?.customized && existing.planVersionId === chosenId)
          ? existing
          : { ...definition, completed: false, planVersionId: chosenId };
    }
    for (const r of Object.values(records)) {
      if (r && !r.deleted && (r.completed || r.actualMinutes > 0 || r.dayOnly)) {
        visible[r.id] = r;
      }
    }
    return Object.values(visible).sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99'));
  }

  const weekday = new Date(`${date}T12:00:00`).getDay();
  for (const routine of Object.values(plan.routines || {})) {
    if (!routine || !routine.id) continue;
    const id = `r-${routine.id}`;
    if (records[id]?.planVersionId && !records[id].completed && !records[id].dayOnly) {
      delete records[id];
    }
    const versions = Array.isArray(routine.versions) ? routine.versions : [{ ...routine, effectiveFrom: routine.from }];
    const r = [...versions]
      .filter((v) => v && v.effectiveFrom <= date)
      .sort((a, b) => String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)) || (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    const scheduled = r && !r.deleted && (!routine.from || date >= routine.from) && Array.isArray(r.days) && r.days.includes(weekday);
    const existing = records[id];
    if (
      existing?.deleted ||
      existing?.customized ||
      existing?.completed ||
      existing?.actualMinutes > 0 ||
      (existing && date <= dateKey())
    ) {
      continue;
    }
    if (scheduled) {
      const { versions: _unused, ...fields } = r;
      records[id] = { ...fields, id, routineId: routine.id, completed: false };
    } else if (existing) {
      delete records[id];
    }
  }

  return Object.values(records)
    .filter((r) => r && !r.deleted && (!r.planVersionId || r.completed || r.actualMinutes > 0 || r.dayOnly))
    .sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99') || (a.updatedAt || 0) - (b.updatedAt || 0));
}

function parseLocalTime(date, hhmm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm || '')) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = hhmm.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

function format12h(hhmm) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm || '')) return hhmm || '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function projectReminders(plan, now = new Date(), daysAhead = 7) {
  if (!plan || typeof plan !== 'object') return [];
  const startDate = dateKey(now);
  const rows = [];
  for (let offset = 0; offset <= daysAhead; offset++) {
    const date = shiftDate(startDate, offset);
    const blocks = blocksForDay(plan, date);
    for (const block of blocks) {
      if (!block || block.deleted || block.completed) continue;
      const time = parseLocalTime(date, block.start);
      if (!Number.isFinite(time)) continue;
      rows.push({
        id: `${date}:${block.id}`,
        date,
        name: String(block.name || 'Your block').trim() || 'Your block',
        start: block.start,
        duration: Number(block.duration) || 30,
        time,
      });
    }
  }
  rows.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  return rows.slice(0, MAX_SCHEDULED_ROWS);
}

function evaluateDueReminders(rows = [], state = {}, nowMs = Date.now()) {
  const delivered = state.delivered || {};
  const updatedAt = Number(state.updatedAt) || 0;
  const dueNow = [];
  const missedCatchUp = [];
  const upcoming = [];

  for (const row of rows) {
    if (!row || !Number.isFinite(row.time)) continue;
    if (row.time > nowMs) {
      upcoming.push(row);
      continue;
    }
    if (delivered[row.id]) continue;
    if (updatedAt > row.time) continue;
    const elapsed = nowMs - row.time;
    if (elapsed <= ACTIVE_DELIVERY_WINDOW_MS) {
      dueNow.push(row);
    } else if (elapsed <= CATCH_UP_WINDOW_MS) {
      missedCatchUp.push(row);
    }
  }

  return { dueNow, missedCatchUp, upcoming };
}

function pruneDelivered(delivered = {}, nowMs = Date.now()) {
  const pruned = {};
  for (const [id, timestamp] of Object.entries(delivered)) {
    if (Number.isFinite(timestamp) && nowMs - timestamp <= DELIVERED_RETENTION_MS) {
      pruned[id] = timestamp;
    }
  }
  return pruned;
}

module.exports = {
  ACTIVE_DELIVERY_WINDOW_MS,
  CATCH_UP_WINDOW_MS,
  dateKey,
  shiftDate,
  blocksForDay,
  parseLocalTime,
  format12h,
  projectReminders,
  evaluateDueReminders,
  pruneDelivered,
};
