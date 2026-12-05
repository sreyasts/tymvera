import React, { useEffect, useLayoutEffect, useState } from "react";
import { dateKey, newId, saveRoutineVersion, selectDayVersion, stamp, taskWeight, WEIGHTS } from "./model";
import NativeReminders from "./NativeReminders";
import { useBackLayer } from "./navigation";

export const onboardingKey = (uid) => `tymvera_onboarded_v1_${uid || "guest"}`;

export function isPlanEmpty(plan) {
  if (!plan || typeof plan !== "object") return false;
  const hasDays = Object.keys(plan.days || {}).length > 0;
  const hasRoutines = Object.values(plan.routines || {}).some((r) => r && !r.deleted);
  const hasTemplates = Object.values(plan.templates || {}).some((t) => t && !t.deleted);
  return !hasDays && !hasRoutines && !hasTemplates;
}

export function shouldShowOnboarding(plan, uid, dismissed = false, cloudLoading = false) {
  if (!plan || dismissed || cloudLoading || plan.onboarded) return false;
  try {
    if (localStorage.getItem(onboardingKey(uid)) === "true") return false;
  } catch {}
  return isPlanEmpty(plan);
}

export const QUICK_ACTIVITIES = [
  { name: "Study", duration: 90, weight: 4 },
  { name: "Deep Work", duration: 90, weight: 4 },
  { name: "Exercise", duration: 45, weight: 3 },
  { name: "Class / Work", duration: 120, weight: 3 },
  { name: "Reading", duration: 30, weight: 2 },
  { name: "Break / Meal", duration: 30, weight: 1 },
  { name: "Sleep", duration: 480, weight: 1, defaultStart: "22:30" },
];

export function suggestNextStartTime(blocks = []) {
  if (!blocks.length) return "07:00";
  const timed = blocks.filter((b) => /^([01]\d|2[0-3]):[0-5]\d$/.test(b.start || ""));
  if (!timed.length) return "07:00";
  const last = timed[timed.length - 1];
  const [h, m] = last.start.split(":").map(Number);
  const total = Math.min(23 * 60 + 45, h * 60 + m + (Number(last.duration) || 30) + 15);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export const STARTER_BLOCKS = [
  ["07:30", "Morning routine", 45, 2],
  ["09:00", "School or work", 180, 3],
  ["12:00", "Lunch break", 60, 1],
  ["14:00", "Focus time", 90, 3],
  ["17:00", "Move or unwind", 45, 2],
  ["19:00", "Dinner and personal time", 120, 1],
];

export function buildStarterVersion(plan, blocks, repeatDays, today = dateKey(), name = "Weekday") {
  const updatedAt = stamp();
  const valid = blocks.filter((block) => block.name.trim()).map((block) => ({
    id: block.id || newId(),
    name: block.name.trim().slice(0, 120),
    start: /^([01]\d|2[0-3]):[0-5]\d$/.test(block.start || "") ? block.start : "",
    duration: Math.max(1, Math.min(1440, Math.round(Number(block.duration) || 30))),
    weight: taskWeight(block),
    updatedAt,
  }));
  if (!valid.length || !name.trim()) return plan;
  const version = { id: newId(), name: name.trim(), blocks: valid, autoDays: repeatDays, updatedAt };
  return selectDayVersion(saveRoutineVersion(plan, version, today), today, version.id);
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DURATION_PRESETS = [30, 45, 60, 90, 120];

export const TOUR_STEPS = [
  {
    target: '[data-tour="first-complete"]',
    title: "Tap to complete",
    body: "Tap any block's circle or name to mark it 100% done. Your daily score updates instantly.",
    actionHint: "Tap the circle or press Next",
  },
  {
    target: '[data-tour="first-log-time"]',
    title: "Log partial or extra time",
    body: "Did half a session or went overtime? Tap Log time — extra minutes earn bonus points above 100%.",
  },
  {
    target: '[data-tour="first-edit"]',
    title: "Adjust anytime",
    body: "Tap the pencil icon to change a block's time, priority weight (1–4 pts), or repeat days.",
  },
  {
    target: '[data-tour="versions"]',
    title: "Switch timetables with Versions",
    body: "Use Versions to copy this timetable for a different kind of day. Pick repeat days or switch from Today whenever you need.",
  },
];

export function SpotlightTour({ stepIndex, onNext, onClose }) {
  const [rect, setRect] = useState(null);
  const step = TOUR_STEPS[stepIndex];

  useBackLayer(!!step, onClose);

  useLayoutEffect(() => {
    if (!step) return;
    let frame = 0;
    const measure = () => {
      const el = document.querySelector(step.target);
      if (!el) {
        setRect(null);
        return;
      }
      const box = el.getBoundingClientRect();
      setRect({
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
        bottom: box.bottom,
        right: box.right,
      });
    };

    const el = document.querySelector(step.target);
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    frame = requestAnimationFrame(() => setTimeout(measure, 180));
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [stepIndex, step]);

  if (!step) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 400;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const placeAbove = rect ? rect.bottom + 200 > vh && rect.top > 210 : false;
  const popoverTop = rect
    ? placeAbove
      ? Math.max(12, rect.top - 188)
      : Math.min(vh - 196, rect.bottom + 14)
    : Math.max(24, vh / 2 - 90);
  const popoverLeft = Math.max(12, Math.min(vw - 332, rect ? rect.left : vw / 2 - 160));

  return (
    <div className="tour-overlay" role="dialog" aria-modal="false" aria-label={step.title}>
      {rect && (
        <div
          className="tour-spotlight"
          style={{
            top: Math.max(4, rect.top - 6),
            left: Math.max(4, rect.left - 6),
            width: Math.max(36, rect.width + 12),
            height: Math.max(36, rect.height + 12),
          }}
        />
      )}
      <div className="tour-popover" style={{ top: popoverTop, left: popoverLeft }}>
        <div className="tour-popover-head">
          <span className="onboarding-kicker">
            Tip {stepIndex + 1} of {TOUR_STEPS.length}
          </span>
          <button type="button" className="text-button" onClick={onClose}>
            Skip
          </button>
        </div>
        <strong>{step.title}</strong>
        <p>{step.body}</p>
        <div className="tour-popover-actions">
          {step.actionHint && <span className="fine-print">{step.actionHint}</span>}
          <button type="button" className="primary compact" onClick={onNext}>
            {stepIndex + 1 >= TOUR_STEPS.length ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function OnboardingGuide({
  change,
  nativeReminders,
  onDownloadApp,
  onComplete,
  onStartTour,
}) {
  const [saved, setSaved] = useState(false);
  const [versionName, setVersionName] = useState("Weekday");
  const [blocks, setBlocks] = useState(() => STARTER_BLOCKS.map(([start, name, duration, weight]) => ({
    id: newId(), start, name, duration, weight,
  })));
  const [customName, setCustomName] = useState("");
  const [days, setDays] = useState([1, 2, 3, 4, 5]);
  const [builderError, setBuilderError] = useState("");

  useBackLayer(true, onComplete);

  function addBlockItem(item) {
    const trimmed = String(item.name || "").trim();
    if (!trimmed) return;
    setBlocks((prev) => [
      ...prev,
      {
        id: newId(),
        name: trimmed,
        start: item.defaultStart || suggestNextStartTime(prev),
        duration: item.duration || 60,
        weight: item.weight || 3,
      },
    ]);
    setBuilderError("");
  }

  function updateBlockItem(id, patch) {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function removeBlockItem(id) {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  }

  function saveTimetable() {
    if (!versionName.trim() || !blocks.length || blocks.some((block) => !block.name.trim())) {
      setBuilderError("Name your timetable and each block you want to keep.");
      return;
    }
    if (blocks.some((block) => !Number.isInteger(Number(block.duration)) || Number(block.duration) < 1 || Number(block.duration) > 1440)) {
      setBuilderError("Enter a duration between 1 and 1,440 minutes for each block.");
      return;
    }
    change((plan) => buildStarterVersion(plan, blocks, days, dateKey(), versionName));
    setBuilderError("");
    setSaved(true);
  }

  return (
    <section className="onboarding-card" aria-label="Timetable setup">
      <div className="onboarding-header">
        <h1>{saved ? "Your timetable is ready" : "Set up your timetable"}</h1>
        <button type="button" className="text-button" onClick={onComplete}>
          {saved ? "Go to Today" : "Skip setup"}
        </button>
      </div>

      {!saved && (
        <div className="onboarding-body">
          <p>Open a block to adjust it. This timetable becomes a version you can copy for different days.</p>
          <label className="starter-version-name">
            Timetable name
            <input maxLength={80} value={versionName} onChange={(event) => setVersionName(event.target.value)} />
          </label>
          <fieldset>
            <legend>Use automatically on</legend>
            <div className="repeat-days">
              {WEEKDAY_SHORT.map((label, index) => (
                <button key={label} type="button" aria-pressed={days.includes(index)}
                  className={days.includes(index) ? "active" : ""}
                  onClick={() => setDays((previous) => previous.includes(index)
                    ? previous.filter((day) => day !== index) : [...previous, index].sort())}>
                  {label}
                </button>
              ))}
            </div>
            <p className="fine-print">Leave the days clear to switch to this version manually.</p>
          </fieldset>
          <details className="starter-add">
          <summary>Add more activities</summary>
          <div className="quick-chip-row" aria-label="Quick add activities">
            {QUICK_ACTIVITIES.map((act) => (
              <button
                key={act.name}
                type="button"
                className="quick-chip"
                onClick={() => addBlockItem(act)}
              >
                + {act.name}
              </button>
            ))}
          </div>

          <div className="custom-add-row">
            <input
              type="text"
              maxLength={120}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && customName.trim()) {
                  e.preventDefault();
                  addBlockItem({ name: customName, duration: 60, weight: 3 });
                  setCustomName("");
                }
              }}
              placeholder="Or type your own block (e.g. Coding, Math)…"
              aria-label="Custom block name"
            />
            <button
              type="button"
              className="secondary compact"
              onClick={() => {
                if (!customName.trim()) return;
                addBlockItem({ name: customName, duration: 60, weight: 3 });
                setCustomName("");
              }}
            >
              Add
            </button>
          </div>
          </details>

          {blocks.length > 0 && (
            <div className="personal-builder-list">
              {blocks.map((b) => (
                <details className="personal-block-row" key={b.id}>
                  <summary><strong>{b.name || "Unnamed block"}</strong><span>{b.start || "Anytime"} · {b.duration || 0} min</span></summary>
                  <div className="personal-block-top">
                    <input
                      type="text"
                      maxLength={120}
                      value={b.name}
                      aria-label="Block name"
                      onChange={(e) => updateBlockItem(b.id, { name: e.target.value })}
                    />
                    <input
                      type="time"
                      value={b.start}
                      aria-label={`Start time for ${b.name}`}
                      onChange={(e) => updateBlockItem(b.id, { start: e.target.value })}
                    />
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Remove ${b.name}`}
                      onClick={() => removeBlockItem(b.id)}
                    >
                      ×
                    </button>
                  </div>
                  <div className="personal-block-controls">
                    <div className="mini-pills" role="group" aria-label={`Duration for ${b.name}`}>
                      {DURATION_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          className={Number(b.duration) === mins ? "active" : ""}
                          onClick={() => updateBlockItem(b.id, { duration: mins })}
                        >
                          {mins % 60 === 0 ? `${mins / 60}h` : `${mins}m`}
                        </button>
                      ))}
                    </div>
                    <label className="starter-duration">
                      Minutes
                      <input type="number" min="1" max="1440" value={b.duration}
                        onChange={(event) => updateBlockItem(b.id, { duration: event.target.value })} />
                    </label>
                    <select
                      aria-label={`Priority for ${b.name}`}
                      value={b.weight}
                      onChange={(e) => updateBlockItem(b.id, { weight: Number(e.target.value) })}
                    >
                      {WEIGHTS.map(([val, label]) => (
                        <option key={val} value={val}>
                          {label} ({val}pt)
                        </option>
                      ))}
                    </select>
                  </div>
                </details>
              ))}
            </div>
          )}

          {builderError && (
            <p className="error-text" role="alert">
              {builderError}
            </p>
          )}

          <div className="onboarding-footer">
            <button type="button" className="primary" onClick={saveTimetable}>
              Save and use timetable
            </button>
          </div>
        </div>
      )}

      {saved && (
        <div className="onboarding-body">
          <p>Start using this timetable today. Open Versions whenever you want to reuse or copy it.</p>
          <NativeReminders controller={nativeReminders} inline onDownloadApp={onDownloadApp} />
          <button type="button" className="primary" onClick={() => {
            onComplete();
            onStartTour();
          }}>Take a quick tour</button>
        </div>
      )}
    </section>
  );
}
