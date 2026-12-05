import React, { useEffect, useLayoutEffect, useState } from "react";
import { dateKey, newId, reviseRoutine, stamp, WEIGHTS } from "./model";
import { hasNativeAndroid, hasNativeWindows } from "./native";
import { useBackLayer } from "./navigation";

export const onboardingKey = (uid) => `tymvera_onboarded_v1_${uid || "guest"}`;

export function isPlanEmpty(plan) {
  if (!plan || typeof plan !== "object") return false;
  const hasDays = Object.keys(plan.days || {}).length > 0;
  const hasRoutines = Object.values(plan.routines || {}).some((r) => r && !r.deleted);
  const hasTemplates = Object.values(plan.templates || {}).some((t) => t && !t.deleted);
  return !hasDays && !hasRoutines && !hasTemplates;
}

export function shouldShowOnboarding(plan, uid, dismissed = false) {
  if (!plan || dismissed) return false;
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

export function buildPersonalizedRoutines(plan, blocks = [], repeatDays = [0, 1, 2, 3, 4, 5, 6], today = dateKey()) {
  const valid = blocks.filter((b) => b && String(b.name || "").trim());
  if (!valid.length) return plan;
  const days = Array.isArray(repeatDays) && repeatDays.length ? [...repeatDays].sort() : [0, 1, 2, 3, 4, 5, 6];
  const routines = { ...(plan.routines || {}) };
  for (const b of valid) {
    const id = newId();
    routines[id] = reviseRoutine(
      null,
      {
        id,
        name: String(b.name).trim().slice(0, 120),
        start: /^([01]\d|2[0-3]):[0-5]\d$/.test(b.start || "") ? b.start : "",
        duration: Math.max(1, Math.min(1440, Number(b.duration) || 30)),
        weight: [1, 2, 3, 4].includes(Number(b.weight)) ? Number(b.weight) : 2,
        days,
        from: today,
        updatedAt: stamp(),
        deleted: false,
      },
      today,
    );
  }
  return { ...plan, routines };
}

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];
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
    target: '[data-tour="progress-tab"]',
    title: "Track your momentum",
    body: "Open Progress to see 7–365 day charts, and open Account for Day presets (like Weekdays or Monk) and Google sync.",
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
  user,
  login,
  busy,
  authError,
  change,
  nativeReminders,
  onComplete,
  onStartTour,
}) {
  const [step, setStep] = useState(user ? 1 : 0);
  const [blocks, setBlocks] = useState([]);
  const [customName, setCustomName] = useState("");
  const [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [builderError, setBuilderError] = useState("");

  useBackLayer(true, () => {
    if (step > 0) setStep((s) => s - 1);
    else onComplete();
  });

  useEffect(() => {
    if (user && step === 0) {
      setStep(1);
    }
  }, [user, step]);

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

  function savePersonalRoutine() {
    const valid = blocks.filter((b) => b.name.trim());
    if (!valid.length) {
      setBuilderError("Tap a quick activity above or type your first block to continue.");
      return;
    }
    if (!days.length) {
      setBuilderError("Choose at least one day to repeat.");
      return;
    }
    change((p) => buildPersonalizedRoutines(p, valid, days, dateKey()));
    setBuilderError("");
    setStep(2);
  }

  const { status, action, web, testSent, error: reminderError } = nativeReminders;
  const isAndroid = hasNativeAndroid();
  const isWindows = hasNativeWindows();

  return (
    <section className="onboarding-card" aria-label="Personalized setup">
      <div className="onboarding-header">
        <div>
          <span className="onboarding-kicker">Step {step + 1} of 3</span>
          <h1>
            {step === 0
              ? "Welcome to TYMVERA"
              : step === 1
                ? "Build your personal day"
                : "Enable reminders & quick tour"}
          </h1>
        </div>
        <button type="button" className="text-button" onClick={onComplete}>
          Skip
        </button>
      </div>

      <div className="onboarding-steps three" aria-hidden="true">
        {[0, 1, 2].map((idx) => (
          <span key={idx} className={idx <= step ? "active" : ""} />
        ))}
      </div>

      {step === 0 && (
        <div className="onboarding-body">
          <p>
            Your plan stays strictly private to your account and syncs across your phone, Windows PC, and the web.
          </p>
          {user ? (
            <div className="onboarding-callout">
              <strong>Signed in as {user.displayName || user.email}</strong>
              <p>Connected to Google Cloud Firestore.</p>
            </div>
          ) : (
            <div className="onboarding-actions">
              <button type="button" className="primary" disabled={busy} onClick={login}>
                {busy ? "Opening Google…" : "Sign up / Continue with Google"}
              </button>
              <button type="button" className="secondary" onClick={() => setStep(1)}>
                Try on this device first
              </button>
            </div>
          )}
          {authError && (
            <p className="error-text" role="alert">
              {authError}
            </p>
          )}
          {user && (
            <div className="onboarding-footer">
              <span className="fine-print">Takes ~30 seconds to build your day.</span>
              <button type="button" className="primary" onClick={() => setStep(1)}>
                Next: Build my day
              </button>
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="onboarding-body">
          <p>
            Tap activities you actually do — times auto-fill in order and you can tweak any block in one tap.
          </p>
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

          {blocks.length > 0 && (
            <div className="personal-builder-list">
              {blocks.map((b) => (
                <div className="personal-block-row" key={b.id}>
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
                          {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                        </button>
                      ))}
                    </div>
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
                </div>
              ))}
            </div>
          )}

          <fieldset>
            <legend>Repeat on</legend>
            <div className="repeat-days">
              {WEEKDAY_SHORT.map((label, i) => (
                <button
                  key={`${label}-${i}`}
                  type="button"
                  aria-pressed={days.includes(i)}
                  className={days.includes(i) ? "active" : ""}
                  onClick={() =>
                    setDays((prev) =>
                      prev.includes(i) ? prev.filter((d) => d !== i) : [...prev, i].sort(),
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>

          {builderError && (
            <p className="error-text" role="alert">
              {builderError}
            </p>
          )}

          <div className="onboarding-footer">
            <button type="button" className="text-button" onClick={() => setStep(0)}>
              Back
            </button>
            <button type="button" className="primary" onClick={savePersonalRoutine}>
              Save my plan ({blocks.length})
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="onboarding-body">
          <div className="onboarding-callout">
            <strong>Your personal plan is live</strong>
            <p>Turn on reminders so TYMVERA alerts you when each timed block begins, then take a 20-second interactive click tour.</p>
          </div>
          {!isAndroid && !isWindows ? (
            <div className="button-row">
              <button type="button" className="secondary" disabled={!web.supported} onClick={web.toggle}>
                {web.enabled ? "Web reminders enabled ✓" : "Enable web reminders"}
              </button>
              {web.enabled && web.permission === "granted" && (
                <button type="button" className="secondary" onClick={web.test}>
                  Send test notification
                </button>
              )}
            </div>
          ) : (
            <div className="button-row">
              <button
                type="button"
                className="secondary"
                onClick={() => action(status?.enabled ? "disableReminders" : "enableReminders")}
              >
                {status?.enabled ? "Reminders enabled ✓" : "Enable reminders"}
              </button>
              {isWindows && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => action(status?.launchAtStartup ? "disableStartup" : "enableStartup")}
                >
                  {status?.launchAtStartup ? "Starts with Windows ✓" : "Start with Windows"}
                </button>
              )}
              <button type="button" className="secondary" onClick={() => action("testReminder")}>
                Send test notification
              </button>
            </div>
          )}
          {(testSent || web.testSent) && <p role="status">Test notification sent!</p>}
          {(reminderError || status?.error || web.error) && (
            <p className="error-text" role="alert">
              {reminderError || status?.error || web.error}
            </p>
          )}
          <div className="onboarding-footer">
            <button type="button" className="text-button" onClick={onComplete}>
              Done without tour
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                onComplete();
                onStartTour?.();
              }}
            >
              Show me how it works →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
