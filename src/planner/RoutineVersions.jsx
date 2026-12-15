import Icon from "./Icon";
import React, { useState } from "react";
import { blocksForDay, newId, stamp, saveRoutineVersion, WEIGHTS, taskWeight, renameTask, blockEnd, selectDayVersion, visibleRoutineVersions, automaticTemplate, dateKey } from "./model";
import { taskNames } from "./progress";
import {useBackLayer} from './navigation';

export default function RoutineVersions({
  plan,
  change,
  date,
  onBack,
  onApply,
  onCreated,
}) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [openBlocks, setOpenBlocks] = useState({});
  const names = taskNames(plan);
  const versions = visibleRoutineVersions(plan);
  const activeId = plan.dayModes?.[date]?.templateId || automaticTemplate(plan, date)?.id;
  const creating = draft && !plan.templates?.[draft.id];
  const targetDate = date < dateKey() ? dateKey() : date;
  useBackLayer(!!draft, () => setDraft(null));

  function start(source) {
    setDraft(createDraft(source, plan, date));
    setError("");
  }

  function save(event) {
    event.preventDefault();
    if (!draft.name.trim() || draft.blocks.some((block) => !block.name.trim())) {
      setError("Enter a name for the version and each block.");
      return;
    }
    const record = {
      ...draft,
      name: draft.name.trim(),
      blocks: draft.blocks.map((b) => ({
        ...b,
        name: b.name.trim(),
        duration: Number(b.duration),
        updatedAt: stamp(),
      })),
      updatedAt: stamp(),
    };
    change((p) => {
      let next=p;
      const old=p.templates?.[record.id];
      let saved=record;
      for (const b of record.blocks) {
        const previous=old?.blocks.find(row=>row.id===b.id);
        if (previous && previous.name !== b.name) {
          next=renameTask(next,previous.name,b.name);
          saved={...saved,blocks:saved.blocks.map(row=>row.name.trim().toLowerCase()===previous.name.trim().toLowerCase()?{...row,name:b.name}:row)};
        }
      }
      next = saveRoutineVersion(next, saved);
      return creating ? selectDayVersion(next, targetDate, saved.id) : next;
    });
    setDraft(null);
    if (creating) onCreated(record.name, targetDate);
  }
  function editBlock(id, values) {
    setDraft((d) => ({
      ...d,
      blocks: d.blocks.map((b) => (b.id === id ? { ...b, ...values } : b)),
    }));
  }
  return (
    <>
      <button className="text-button" onClick={onBack}>
        Back
      </button>
      <div className="page-heading">
        <div>
          <h1>Version controls</h1>
          <p>Save alternate timetables and switch between them from Your plan.</p>
        </div>
      </div>
      {!draft && (
        <>
          <div className="button-row">
            <button className="primary" onClick={() => start("copy")}>
              <Icon name="layers" />Copy this timetable
            </button>
            <button className="text-button" onClick={() => start("blank")}>
              <Icon name="plus" />Start blank
            </button>
          </div>
          <div className="version-list">
            {versions.map((t) => (
                <section className="settings-section" key={t.id}>
                  <div className="version-title"><h2>{t.name}</h2>{activeId === t.id && <span>In use</span>}</div>
                  <p>
                    {(t.autoDays || []).map(d=>["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d]).join(", ") || "Manual only"} · {t.blocks.length} blocks ·{" "}
                    {t.blocks.reduce((sum, b) => sum + b.duration, 0)} planned
                    minutes
                  </p>
                  <div className="button-row">
                    {activeId !== t.id && <button className="secondary" onClick={() => onApply(t.id)}>
                      Use for selected day
                    </button>}
                    <button
                      className="secondary"
                      onClick={() => {
                        setDraft({
                          ...t,
                          blocks: t.blocks.map((b) => ({ ...b })),
                        });
                        setError("");
                      }}
                    >
                      Edit version
                    </button>
                    <button
                      className="danger-text"
                      onClick={() =>
                        change((p) => saveRoutineVersion(p,{...t,deleted:true,autoDays:[],updatedAt:stamp()}))
                      }
                    >
                      Archive version
                    </button>
                  </div>
                </section>
              ))}
          </div>
        </>
      )}
      {draft && (
        <form className="block-editor version-editor" onSubmit={save}>
          {creating && date !== targetDate && <p className="fine-print">This version uses the day you were viewing and applies to today.</p>}
          <label>
            Version name
            <input
              required
              maxLength={80}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Class day, half-day class…"
            />
          </label>
          <fieldset><legend>Use automatically on</legend><div className="repeat-days">{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((day,i)=><button key={day} type="button" aria-pressed={(draft.autoDays||[]).includes(i)} className={(draft.autoDays||[]).includes(i)?"active":""} onClick={()=>setDraft({...draft,autoDays:(draft.autoDays||[]).includes(i)?draft.autoDays.filter(d=>d!==i):[...(draft.autoDays||[]),i]})}>{day}</button>)}</div><p className="fine-print">Choose days to reuse this timetable. Leave them clear to switch manually. If versions share a day, the last saved version runs.</p></fieldset>
          {draft.blocks.map((b, i) => (
            <details className="version-block" key={b.id} open={!!openBlocks[b.id]}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setOpenBlocks((previous) => !!previous[b.id] === open ? previous : { ...previous, [b.id]: open });
              }}
              onInvalid={(event) => { event.currentTarget.open = true; }}>
              <summary><strong>{b.name || "New block"}</strong><span>{b.start || "Anytime"} · {b.duration || 0} min</span></summary>
              <label>
                Task
                <input
                  required
                  list="version-task-names"
                  maxLength={120}
                  value={b.name}
                  onChange={(e) => editBlock(b.id, { name: e.target.value })}
                />
              </label>
              <div className="form-columns">
                <label>
                  Start time
                  <input
                    type="time"
                    value={b.start}
                    onChange={(e) => editBlock(b.id, { start: e.target.value })}
                  />
                </label>
                <label>
                  Minutes
                  <input
                    required
                    type="number"
                    min="1"
                    max="1440"
                    value={b.duration}
                    onChange={(e) =>
                      editBlock(b.id, { duration: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>Priority<select value={taskWeight(b)} onChange={e=>editBlock(b.id,{weight:Number(e.target.value)})}>{WEIGHTS.map(([value,label])=><option key={value} value={value}>{label} · {value} point{value>1?"s":""}</option>)}</select></label>
              {b.start && <p className="fine-print">Ends {blockEnd(b).time}{blockEnd(b).nextDay ? " next day" : ""}.</p>}
              <button
                className="danger-text"
                type="button"
                aria-label={`Remove version block ${i + 1}`}
                onClick={() =>
                  setDraft({
                    ...draft,
                    blocks: draft.blocks.filter((row) => row.id !== b.id),
                  })
                }
              >
                Remove block
              </button>
            </details>
          ))}
          <datalist id="version-task-names">
            {names.map(([key, name]) => (
              <option key={key} value={name} />
            ))}
          </datalist>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              const block = { id: newId(), name: "", start: "", duration: 30, weight: 2, updatedAt: stamp() };
              setOpenBlocks((previous) => ({ ...previous, [block.id]: true }));
              setDraft((previous) => ({ ...previous, blocks: [...previous.blocks, block] }));
            }}
          >
            Add block to version
          </button>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <div className="editor-actions">
            <button className="primary" type="submit">
              {creating ? "Save and use version" : "Save changes"}
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </>
  );
}


function createDraft(source, plan, date) {
  const updatedAt = stamp();
  const blocks = source === "copy"
    ? blocksForDay(plan, date).map((block) => ({
        // Keep the ID of logged work so the active copy shows the existing record once.
        id: block.completed || block.actualMinutes > 0 ? block.id : newId(),
        name: block.name, start: block.start, duration: block.duration,
        weight: taskWeight(block), updatedAt,
      }))
    : [];
  return {
    id: newId(),
    name: "",
    autoDays: [],
    blocks,
    updatedAt,
    deleted: false,
  };
}
