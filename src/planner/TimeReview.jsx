import React, { useState } from "react";
import { blocksForDay, shiftDate, taskKey, taskWeight } from "./model";
import { conflictFor, durationLabel, reviewActivities, weeklyChange } from "./review";

function TomorrowForm({ plan, today, activity, onCancel, onSave }) {
  const tomorrow = shiftDate(today, 1);
  const schedule = blocksForDay(plan, tomorrow);
  const partial = activity.partial;
  const [duration, setDuration] = useState(partial ? partial.duration - partial.actualMinutes : 30);
  const [start, setStart] = useState("");
  const conflict = conflictFor(plan, tomorrow, start, Number(duration));
  const already = schedule.filter(block => taskKey(block.name) === activity.key);
  const label = new Date(tomorrow + "T12:00:00").toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric",
  });
  return (
    <form className="tomorrow-form" onSubmit={event => {
      event.preventDefault();
      if (!conflict) onSave(tomorrow, {
        ...(partial ? { continuedFrom: partial.id, continuedOn: today } : {}),
        name: activity.name, duration: Number(duration), start, weight: taskWeight(partial || {}),
      });
    }}>
      <h3>{activity.name} · {label}</h3>
      {partial && <p>{durationLabel(partial.duration - partial.actualMinutes)} left in today’s session.</p>}
      {already.length > 0 && <p>Already planned tomorrow · {already.map(block =>
        (block.start || "Anytime") + " (" + durationLabel(block.duration) + ")").join(", ")}</p>}
      <div className="form-columns">
        <label>Minutes<input required type="number" min="1" max="1440" step="1" value={duration}
          onChange={event => setDuration(event.target.value)} /></label>
        <label>Start (optional)<input type="time" value={start} onChange={event => setStart(event.target.value)} /></label>
      </div>
      {conflict && <p role="alert">Overlaps {conflict.name} at {conflict.start}. Pick another time or leave it open.</p>}
      <div className="button-row">
        <button className="primary" disabled={!!conflict}>{already.length ? "Add another session" : "Add to tomorrow"}</button>
        <button type="button" className="text-button" onClick={onCancel}>Cancel</button>
      </div>
      <small>Only tomorrow’s plan will change.</small>
    </form>
  );
}

export default function TimeReview({ plan, dates, today, selectedTask, onSave, onToday }) {
  const [editing, setEditing] = useState("");
  const [expanded, setExpanded] = useState(false);
  const rows = reviewActivities(plan, dates).filter(row => !selectedTask || row.key === selectedTask);
  const tomorrow = blocksForDay(plan, shiftDate(today, 1));
  for (const row of rows) {
    if (dates.at(-1) !== today || (row.partial && tomorrow.some(block =>
      block.continuedFrom === row.partial.id && block.continuedOn === today
    ))) {
      row.partial = null;
    }
  }
  const logged = rows.filter(row => row.minutes > 0);
  if (!logged.length) return (
    <section className="review-empty">
      <h2>No time logged for this period</h2>
      <p>Choose Log time on a block to compare the minutes you spent with the time you planned.</p>
      <button className="primary" onClick={onToday}>Go to today</button>
    </section>
  );
  const comparison = dates.length === 7 && dates.at(-1) === today ? weeklyChange(plan, today, rows) : null;
  const focus = rows.find(row => row.partial) || comparison?.row || logged[0];
  const session = focus.partial;
  const difference = comparison?.difference;
  const heading = session ? "Today’s unfinished session" : difference ? "Change over 7 days" :
    selectedTask ? "Time logged" : "Most time logged";
  const scale = Math.max(...rows.map(row => Math.max(row.planned, row.minutes)));
  const ordered = [focus, ...rows.filter(row => row !== focus)];
  const visible = expanded ? ordered : ordered.slice(0, 4);
  return (
    <section className="time-review" aria-label="Planned and logged time">
      <div className="review-highlight">
        <span>{heading}</span>
        <h2>{focus.name} <strong>{durationLabel(session ? session.actualMinutes : focus.minutes)}</strong></h2>
        <p>{session
          ? `You logged ${durationLabel(session.actualMinutes)} of ${durationLabel(session.duration)}. Want to fit the remaining ${durationLabel(session.duration - session.actualMinutes)} into tomorrow?`
          : difference ? `You logged ${durationLabel(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than in the previous 7 days. ${durationLabel(focus.planned)} planned in the last 7 days.`
          : `Across ${focus.days.size} ${focus.days.size === 1 ? "day" : "days"} · ${durationLabel(focus.planned)} planned${focus.minutes > focus.planned ? " · " + durationLabel(focus.minutes - focus.planned) + " over plan" : ""}`}</p>
        {editing !== focus.key && <button onClick={() => setEditing(focus.key)}>Plan for tomorrow <span aria-hidden="true">→</span></button>}
      </div>
      {visible.map(row => (
        <React.Fragment key={row.key}>
          <ActivityRow row={row} scale={scale} open={editing === row.key} onClick={() => setEditing(editing === row.key ? "" : row.key)} />
          {editing === row.key && <TomorrowForm activity={row} plan={plan} today={today}
            onCancel={() => setEditing("")} onSave={onSave} />}
        </React.Fragment>
      ))}
      {rows.length > 4 && <button className="text-button" onClick={() => {
        setEditing(""); setExpanded(!expanded);
      }}>{expanded ? "Show fewer" : `All ${rows.length} activities`}</button>}
      <p className="fine-print">Tap an activity to plan tomorrow. Solid bars show logged time, thin lines show planned time. Earlier checkmarks may include planned minutes.</p>
    </section>
  );
}

function ActivityRow({ row, scale, open, onClick }) {
  return (
    <button className="activity-row" aria-label={`${row.name}, ${durationLabel(row.minutes)} logged, ${durationLabel(row.planned)} planned, ${row.done} complete. Plan for tomorrow`} aria-expanded={open} onClick={onClick}>
      <span>{row.name}</span>
      <span><strong>{row.minutes ? durationLabel(row.minutes) : "Unlogged"}</strong> · {durationLabel(row.planned)} planned</span>
      <span className="activity-lines" aria-hidden="true">
        <i style={{ width: row.minutes / scale * 100 + "%" }} />
        <i style={{ width: row.planned / scale * 100 + "%" }} />
      </span>
    </button>
  );
}
