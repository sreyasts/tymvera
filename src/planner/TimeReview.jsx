import React, { useState } from "react";
import { durationLabel, reviewActivities, weeklyChange } from "./review";

export default function TimeReview({ plan, dates, today, selectedTask, onToday }) {
  const [expanded, setExpanded] = useState(false);
  const rows = reviewActivities(plan, dates).filter(row => !selectedTask || row.key === selectedTask);
  if (!rows.some(row => row.minutes > 0)) return (
    <section className="review-empty">
      <h2>No time logged for this period</h2>
      <p>Choose Log time on a block to compare the minutes you spent with the time you planned.</p>
      <button className="primary" onClick={onToday}>Go to today</button>
    </section>
  );
  const comparison = dates.length === 7 && dates.at(-1) === today ? weeklyChange(plan, today, rows) : null;
  const scale = Math.max(...rows.map(row => Math.max(row.planned, row.minutes)));
  const visible = expanded ? rows : rows.slice(0, 4);
  return (
    <section className="time-review" aria-label="Planned and logged time">
      <h2>Time by activity</h2>
      {visible.map(row => <ActivityRow key={row.key} row={row} scale={scale} />)}
      {rows.length > 4 && <button className="text-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Show fewer" : `All ${rows.length} activities`}
      </button>}
      {comparison && <p className="fine-print">
        <strong>{comparison.row.name}</strong> · {durationLabel(Math.abs(comparison.difference))} {comparison.difference > 0 ? "more" : "less"} than in the previous 7 days.
      </p>}
      <p className="fine-print">Solid bars show logged time, thin lines show planned time. Earlier checkmarks may include planned minutes.</p>
    </section>
  );
}

function ActivityRow({ row, scale }) {
  return (
    <div role="group" className="activity-row" aria-label={`${row.name}, ${durationLabel(row.minutes)} logged, ${durationLabel(row.planned)} planned, ${row.done} complete`}>
      <span>{row.name}</span>
      <span><strong>{row.minutes ? durationLabel(row.minutes) : "Unlogged"}</strong> · {durationLabel(row.planned)} planned</span>
      <span className="activity-lines" aria-hidden="true">
        <i style={{ width: row.minutes / scale * 100 + "%" }} />
        <i style={{ width: row.planned / scale * 100 + "%" }} />
      </span>
    </div>
  );
}
