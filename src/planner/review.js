import { automaticTemplate, blocksForDay, minutesOnDate, newId, shiftDate, stamp, taskKey } from "./model";

export function durationLabel(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return [hours && hours + "h", rest && rest + "m"].filter(Boolean).join(" ") || "0m";
}

export function reviewActivities(plan, dates) {
  const activities = new Map();
  const included = new Set(dates);
  const starts = new Set(dates.flatMap(day => [shiftDate(day, -1), day]));
  for (const day of starts) {
    for (const block of blocksForDay(plan, day)) {
      const planned = { ...block, actualMinutes: block.duration };
      const key = taskKey(block.name);
      for (const date of [day, shiftDate(day, 1)]) {
        if (!included.has(date)) continue;
        const minutes = minutesOnDate(block, day, date);
        const target = minutesOnDate(planned, day, date);
        if (!minutes && !target) continue;
        const row = activities.get(key) || {
          key, name: block.name, minutes: 0, planned: 0, days: new Set(), done: 0, partial: null,
        };
        row.minutes += minutes;
        row.planned += target;
        if (minutes) row.days.add(date);
        if (day === date && block.completed) row.done++;
        if (day === dates.at(-1) && day === date && minutes && !block.completed && block.actualMinutes < block.duration) {
          row.partial = block;
        }
        activities.set(key, row);
      }
    }
  }
  return [...activities.values()].sort((a,b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}

export function weeklyChange(plan, today, rows) {
  const previous = reviewActivities(plan, Array.from({ length: 7 }, (_, index) => shiftDate(today, index - 13)));
  const baseline = new Map(previous.map(row => [row.key, row]));
  return rows.flatMap(row => {
    const prior = baseline.get(row.key);
    if (!prior || prior.days.size < 2 || row.days.size < 2) return [];
    const difference = row.minutes - prior.minutes;
    return difference ? [{ row, difference }] : [];
  }).sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))[0];
}

function startMinutes(start) {
  const [hours, minutes] = start.split(":").map(Number);
  return hours * 60 + minutes;
}

export function nextSession(blocks, now) {
  const remaining = blocks.filter(block => !block.completed);
  const timed = remaining.filter(block => block.start);
  const active = timed.find(block => {
    const start = startMinutes(block.start);
    return start <= now && start + block.duration > now;
  });
  if (active) return { label: "Now", block: active };
  const next = timed.find(block => startMinutes(block.start) > now);
  if (next) return { label: "Up next", block: next };
  const flexible = remaining.find(block => !block.start);
  if (flexible) return { label: "Anytime", block: flexible };
  return { label: "Earlier today", block: remaining[0] };
}

export function conflictFor(plan, date, start, duration) {
  if (!start) return null;
  const from = startMinutes(start);
  for (const offset of [-1, 0, 1]) {
    for (const block of blocksForDay(plan, shiftDate(date, offset))) {
      if (!block.start) continue;
      const other = startMinutes(block.start) + offset * 1440;
      if (other < from + duration && other + block.duration > from) return block;
    }
  }
  return null;
}

export function addToTomorrow(plan, date, { name, start, duration, weight, continuedFrom, continuedOn, id = newId() }) {
  if (!Number.isInteger(duration) || duration < 1 || duration > 1440 ||
      conflictFor(plan, date, start, duration)) return plan;
  const planVersionId = plan.dayModes?.[date]?.templateId || automaticTemplate(plan, date)?.id || null;
  const row = {
    ...(continuedFrom ? { continuedFrom, continuedOn } : {}),
    id, name, start, duration, weight, dayOnly: true, customized: true,
    planVersionId, completed: false, actualMinutes: 0, timeSource: "planned", updatedAt: stamp(),
  };
  return { ...plan, days: { ...plan.days, [date]: { ...plan.days[date], [id]: row } } };
}
