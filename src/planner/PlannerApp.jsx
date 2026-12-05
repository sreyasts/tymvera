import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  blocksForDay,
  dateKey,
  dayStats,
  mergePlans,
  newId,
  shiftDate,
  stamp,
  updateDay,
  validatePlan,
  reviseRoutine,
  selectDayVersion,
  visibleRoutineVersions,
  TRACKING_START,
  renameTask,
  taskKey,
  WEIGHTS, taskWeight, blockEnd, automaticTemplate, recordTaskTime, completionFraction,
} from "./model";
import {
  authMessage,
  finishRedirect,
  logIn,
  logOut,
  observeUser,
} from "./cloud";
import { storageKey, usePlanner } from "./usePlanner";
import { parsePlannerBackup } from "./backups";
const RoutineVersions = lazy(() => import("./RoutineVersions"));
import {useAppBack,useBackLayer} from './navigation';
import {detectWebDevice,hasNativeHost,nativeAppRecommendation,nativeRequest} from './native';
import NativeReminders,{useNativeReminders} from './NativeReminders';
import PlannerDownloadModal from './PlannerDownloadModal';
import NativeUpdates,{useNativeUpdates,UpdateNotice} from './NativeUpdates';
import OnboardingGuide, { isPlanEmpty, onboardingKey, shouldShowOnboarding, SpotlightTour, STARTER_BLOCKS, TOUR_STEPS } from './OnboardingGuide';
import {
  PERIODS,
  progressSeries,
  groupProgress,
  taskNames,
  taskTotals,
} from "./progress";
import "./planner.css";

function Icon({ name, size = 20 }) {
  const paths = {
    plus: "M12 5v14M5 12h14",
    check: "m5 12 4 4L19 6",
    left: "m14 6-6 6 6 6",
    right: "m10 6 6 6-6 6",
    calendar: "M8 3v4m8-4v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z",
    chart: "M4 4v16h16M8 16v-4m5 4V7m5 9v-6",
    user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2",
    edit: "m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z",
    close: "m6 6 12 12M6 18 18 6",
    repeat:
      "m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3",
    download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
    cloud: "M7 18a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1-1 8H7Z",
    moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.calendar} />
    </svg>
  );
}
function Brand() {
  return <><img className="brand-logo" src={`${import.meta.env.BASE_URL}logo-96.png?v=5`} width="40" height="40" alt="" aria-hidden="true" /><span className="brand-name">tymvera<span>.</span></span></>;
}
const formatDate = (key, options = { month: "short", day: "numeric" }) =>
  new Date(`${key}T12:00:00`).toLocaleDateString(undefined, options);
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const timeLabel = (start) =>
  start
    ? new Date(`2000-01-01T${start}`).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : "Anytime";
function GoogleButton({ busy, onClick }) {
  return (
    <button className="google-button" disabled={busy} onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M21.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.2h5.4a4.6 4.6 0 0 1-2 3v2.5h3.3c2-1.8 2.9-4.4 2.9-7.5Z"
        />
        <path
          fill="#34A853"
          d="M12 22c2.7 0 5-.9 6.7-2.3l-3.3-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.2H3v2.6A10 10 0 0 0 12 22Z"
        />
        <path
          fill="#FBBC05"
          d="M6.4 14a6 6 0 0 1 0-4V7.4H3a10 10 0 0 0 0 9.2L6.4 14Z"
        />
        <path
          fill="#EA4335"
          d="M12 5.8c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.7 9.7 0 0 0 12 2a10 10 0 0 0-9 5.4L6.4 10A6 6 0 0 1 12 5.8Z"
        />
      </svg>
      {busy ? "Opening Google…" : "Continue with Google"}
    </button>
  );
}

const LAST_UID_KEY = "tymvera_last_uid";
function readLastUid() {
  try {
    return localStorage.getItem(LAST_UID_KEY) || "";
  } catch {
    return "";
  }
}

export default function PlannerApp() {
  const [cachedUid] = useState(readLastUid);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const unsub = observeUser(
      (next) => {
        try {
          if (next?.uid) localStorage.setItem(LAST_UID_KEY, next.uid);
          else localStorage.removeItem(LAST_UID_KEY);
        } catch {}
        setUser(next);
        setAuthReady(true);
        setBusy(false);
      },
      (err) => {
        setAuthError(authMessage(err));
        setAuthReady(true);
      },
    );
    finishRedirect().catch((err) => {
      setAuthError(authMessage(err));
      setBusy(false);
    });
    return unsub;
  }, []);
  async function login() {
    setBusy(true);
    setAuthError("");
    try {
      await logIn();
    } catch (err) {
      setAuthError(authMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const effectiveUid = authReady ? (user?.uid || "") : cachedUid;
  const cloudEnabled = authReady && !!user?.uid;
  return (
    <Workspace
      key={effectiveUid || "guest"}
      uid={effectiveUid}
      cloudEnabled={cloudEnabled}
      user={user}
      login={login}
      busy={busy}
      authError={authError}
      setAuthError={setAuthError}
    />
  );
}

function Workspace({ uid, cloudEnabled, user, login, busy, authError, setAuthError }) {
  const {
    plan,
    change,
    localStatus,
    cloudStatus,
    error,
    clearError,
    retry,
    online,
  } = usePlanner(uid, cloudEnabled);
  const nativeReminders = useNativeReminders(plan,user?.uid);
  const nativeUpdates=useNativeUpdates();
  const [tab, setTab] = useState("today");
  const [date, setDate] = useState(() => {const value=new URLSearchParams(location.search).get("date"); return /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : dateKey();});
  const [editor, setEditor] = useState(null);
  const [message, setMessage] = useState(null);
  useEffect(() => {
    if (editor) setMessage(null);
  }, [editor]);
  const [range, setRange] = useState(90);
  const [selectedTask, setSelectedTask] = useState("");
  const [progressMetric, setProgressMetric] = useState("completion");
  const [historyLimit, setHistoryLimit] = useState(31);
  const [manageVersions, setManageVersions] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [spotlightStep, setSpotlightStep] = useState(-1);
  const [downloadPlatform, setDownloadPlatform] = useState(null);
  const [appBannerDismissed, setAppBannerDismissed] = useState(() => {
    try { return localStorage.getItem('tymvera_hide_app_banner') === 'true'; } catch { return false; }
  });
  const webAppRecommendation = useMemo(
    () => (hasNativeHost() ? null : nativeAppRecommendation(detectWebDevice())),
    [],
  );
  function dismissAppBanner() {
    try { localStorage.setItem('tymvera_hide_app_banner', 'true'); } catch {}
    setAppBannerDismissed(true);
  }
  function finishOnboarding() {
    try {
      localStorage.setItem(onboardingKey(uid), "true");
    } catch {}
    if (plan && !plan.onboarded) change((p) => ({ ...p, onboarded: true }));
    setOnboardingDismissed(true);
    setTourOpen(false);
    setTab("today");
  }
  const backToPreviousPage=useAppBack({tab,date,manageVersions},previous=>{
    setTab(previous.tab);setDate(previous.date);setManageVersions(previous.manageVersions);setEditor(null);
  });
  useBackLayer(!!editor,()=>setEditor(null));
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("tymvera_appearance") || "system";
    } catch {
      return "system";
    }
  });
  const [showLoadingText, setShowLoadingText] = useState(false);
  useEffect(() => {
    if (plan || localStatus === "error") {
      setShowLoadingText(false);
      return;
    }
    const timer = setTimeout(() => setShowLoadingText(true), 150);
    return () => clearTimeout(timer);
  }, [!!plan, localStatus]);
  const [importError, setImportError] = useState("");
  const fileRef = useRef(null);
  const today = dateKey();
  const blocks = useMemo(() => (plan ? blocksForDay(plan, date) : []), [plan, date]);
  const versions = useMemo(() => (plan ? visibleRoutineVersions(plan) : []), [plan]);
  const automatic = useMemo(() => (plan ? automaticTemplate(plan, date) : null), [plan, date]);
  const selectedVersion = plan?.dayModes?.[date]?.templateId || "";
  const activeVersion = selectedVersion ? plan.templates?.[selectedVersion] : automatic;
  const cloudLoading = !!(uid && online && cloudStatus === "connecting");
  const showSetup = date === today && shouldShowOnboarding(plan, uid, onboardingDismissed, cloudLoading);
  useEffect(() => {
    if (!plan) return;
    if (plan.onboarded || !isPlanEmpty(plan)) {
      try {
        localStorage.setItem(onboardingKey(uid), "true");
      } catch {}
    }
  }, [plan, uid]);
  const nextBlock = date >= today && blocks.find((block) => !block.completed);
  const stats = useMemo(
    () => ({ ...dayStats(blocks), minutes: plan ? (progressSeries(plan, 1, "", date)[0]?.minutes || 0) : 0 }),
    [blocks, plan, date],
  );
  const overnight = useMemo(
    () => (plan ? blocksForDay(plan, shiftDate(date, -1)).filter((b) => blockEnd(b)?.nextDay) : []),
    [plan, date],
  );
  const [guestAvailable, setGuestAvailable] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey()));
      return !!(
        Object.keys(saved?.plan?.days || {}).length ||
        Object.keys(saved?.plan?.routines || {}).length
      );
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      if (hasNativeHost()) nativeRequest("appearance", {
        dark: document.documentElement.dataset.theme === "dark",
      }).catch(() => {});
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute(
          "content",
          document.documentElement.dataset.theme === "dark"
            ? "#181b19"
            : "#f8f9f5",
        );
    };
    apply();
    media.addEventListener("change", apply);
    try {
      localStorage.setItem("tymvera_appearance", theme);
    } catch {}
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    const onNavigate = (event) => {
      const target = event?.detail?.date;
      setTab("today");
      setEditor(null);
      setManageVersions(false);
      if (/^\d{4}-\d{2}-\d{2}$/.test(target || "")) setDate(target);
    };
    window.addEventListener("native-navigate", onNavigate);
    return () => window.removeEventListener("native-navigate", onNavigate);
  }, []);
  useEffect(() => {
    const timer = setInterval(() => {
      if (date === today && dateKey() !== today) setDate(dateKey());
    }, 30000);
    return () => clearInterval(timer);
  }, [date, today]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 9000);
    return () => clearTimeout(timer);
  }, [message]);
  function openVersions() {
    setEditor(null);
    setTab("account");
    setManageVersions(true);
  }
  function openGuide() {
    setEditor(null);
    setDate(today);
    setTab("today");
    setTourOpen(true);
  }
  function showSelectedDay() {
    setManageVersions(false);
    setTab("today");
    setEditor(null);
  }
  function notify(text, undo) {
    setMessage({ text, undo });
  }
  function logTime(block, minutes, targetDate = date) {
    change(p=>recordTaskTime(p,targetDate,block.id,minutes));
  }
  function toggle(block, targetDate = date) {
    logTime(block,block.completed ? 0 : block.duration,targetDate);
  }
  function saveBlock(values) {
    const existing = editor?.block;
    change((p) => {
      let next = existing ? renameTask(p, existing.name, values.name) : p;
      const id = existing?.id || newId();
      let routineId = existing?.routineId;
      if (values.days.length) {
        routineId ||= newId();
        next = {
          ...next,
          routines: {
            ...next.routines,
            [routineId]: reviseRoutine(
              next.routines[routineId],
              {
                id: routineId,
                name: values.name,
                start: values.start,
                duration: values.duration,
                weight: values.weight,
                days: values.days,
                from: next.routines[routineId]?.from || date,
                updatedAt: stamp(),
                deleted: false,
              },
              existing ? (date > today ? date : today) : date,
            ),
          },
        };
      }
      // Existing repeating blocks can be edited just for this date, or update the routine.
      const row = {
        id,
        name: values.name,
        start: values.start,
        duration: values.duration,
                weight: values.weight,
        completed: values.actualMinutes !== null ? values.actualMinutes >= values.duration : existing?.completed || false,
        updatedAt: stamp(),
        deleted: false,
        customized: !values.days.length,
        actualMinutes: values.actualMinutes ?? existing?.actualMinutes ?? 0,
        timeSource:
          values.actualMinutes !== null
            ? "logged"
            : existing?.timeSource || "planned",
        dayOnly: existing?.dayOnly || !existing,
        planVersionId: plan.dayModes?.[date]?.templateId || automaticTemplate(plan,date)?.id || null,
        ...(routineId ? { routineId } : {}),
      };
      const rowId = !existing && routineId ? `r-${routineId}` : id;
      row.id = rowId;
      const records = { ...(next.days[date] || {}) };
      for (const b of blocksForDay(next, date))
        if (!records[b.id]) records[b.id] = b;
      records[rowId] = row;
      return { ...next, days: { ...next.days, [date]: records } };
    });
    if (existing && selectedTask === taskKey(existing.name)) setSelectedTask(taskKey(values.name));
    setEditor(null);
    notify(existing ? "Block updated" : "Block added");
  }
  function removeBlock(block, stopRepeating = false) {
    const selected = date;
    const oldRoutine = plan.routines[block.routineId];
    change((p) => {
      const rows = { ...(p.days[selected] || {}) };
      blocksForDay(p, selected).forEach((b) => {
        rows[b.id] ||= b;
      });
      rows[block.id] = { ...block, deleted: true, updatedAt: stamp() };
      return {
        ...p,
        days: { ...p.days, [selected]: rows },
        routines:
          stopRepeating && oldRoutine
            ? {
                ...p.routines,
                [oldRoutine.id]: reviseRoutine(
                  oldRoutine,
                  { deleted: true },
                  selected > today ? selected : today,
                ),
              }
            : p.routines,
      };
    });
    setEditor(null);
    notify(
      stopRepeating
        ? "Repeating block removed. Past records kept."
        : "Block removed from this day",
      () =>
        change((p) => ({
          ...p,
          days: {
            ...p.days,
            [selected]: {
              ...p.days[selected],
              [block.id]: { ...block, deleted: false, updatedAt: stamp() },
            },
          },
          routines:
            stopRepeating && oldRoutine
              ? {
                  ...p.routines,
                  [oldRoutine.id]: {
                    ...oldRoutine,
                    deleted: false,
                    updatedAt: stamp(),
                  },
                }
              : p.routines,
        })),
    );
  }
  function copyYesterday() {
    const source = blocksForDay(plan, shiftDate(date, -1));
    if (!source.length) {
      notify("No blocks recorded for the previous day");
      return;
    }
    change((p) => {
      const records = { ...(p.days[date] || {}) };
      source.forEach((b) => {
        const id = newId();
        records[id] = {
          id,
            name: b.name,
            start: b.start,
            duration: b.duration,
            weight: taskWeight(b),
          routineId: null,
            planVersionId: null,
            dayOnly: true,
            customized: true,
          completed: false,
            actualMinutes: 0,
            timeSource: "planned",
          updatedAt: stamp(),
        };
      });
      return { ...p, days: { ...p.days, [date]: records } };
    });
    notify("Previous day copied. Completions reset.");
  }
  function exportPlan() {
    if(hasNativeHost()){nativeRequest('export',{text:JSON.stringify(plan,null,2)}).catch(e=>setImportError(e.message));return;}
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `tymvera-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importPlan(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error("Choose a backup smaller than 10 MB.");
      const imported = await parsePlannerBackup(await file.text());
      change((p) => mergePlans(p, imported));
      setImportError("");
      notify("Backup merged. Existing records kept.");
    } catch (err) {
      setImportError(err.message);
    }
  }
  const status =
    localStatus === "error"
      ? "Not saved — export a backup"
      : localStatus === "saving"
        ? "Saving on this device…"
        : !user
          ? online
            ? "Saved on this device"
            : "Offline · saved on this device"
          : {
              synced: "Saved to Google",
              connecting: "Checking Google backup…",
              syncing: "Saving to Google…",
              offline: "Offline · saved on this device",
              error: "Google sync needs attention",
            }[cloudStatus];
  const series = plan ? progressSeries(plan, range, selectedTask, today) : [];
  const dates = series.map((d) => d.date);
  const chartSeries = groupProgress(series);
  const completionScale = Math.max(100,...chartSeries.map(d=>d.percent));
  const names = plan ? taskNames(plan) : [];
  const totals = plan ? taskTotals(plan, dates) : [];
  const totalDone = series.reduce((sum, d) => sum + d.done, 0),
    totalPlanned = series.reduce((sum, d) => sum + d.total, 0);
  const totalMinutes = series.reduce((sum, d) => sum + d.minutes, 0);
  const maxMinutes = Math.max(1, ...chartSeries.map((d) => d.minutes));
  const currentRoutineCount = plan
    ? Object.values(plan.routines).filter((r) => !r.deleted).length
    : 0;

  return (
    <div className="app-shell">
      <header className="app-header">
        <a
          className="wordmark"
          aria-label="TYMVERA — Today"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setTab("today");
            setDate(today);
          }}
        >
          <Brand />
        </a>
        <button className="save-status" onClick={() => setTab("account")}>
          <span
            className={`status-dot ${cloudStatus === "error" || localStatus === "error" ? "warning" : ""}`}
          />
          {plan ? status : "Loading saved blocks…"}
        </button>
      </header>
      <nav className="navigation" aria-label="Main navigation">
        {[
          ["today", "calendar", "Today"],
          ["progress", "chart", "Progress"],
          ["account", "user", "Account"],
        ].map(([id, icon, label]) => (
          <button
            key={id}
            data-tour={id === "progress" ? "progress-tab" : id === "account" ? "account-tab" : undefined}
            aria-current={tab === id ? "page" : undefined}
            className={tab === id ? "active" : ""}
            onClick={() => {
              setTab(id);
              setManageVersions(false);
              setEditor(null);
            }}
          >
            <Icon name={icon} />
            {label}
          </button>
        ))}
      </nav>
      <main id="main-content">
        {tab!=="account"&&<UpdateNotice controller={nativeUpdates}/>}
        {tab === "today" && !tourOpen && webAppRecommendation && !appBannerDismissed && (
          <aside className="update-notice" aria-label="Native app recommendation">
            <div>
              <strong>{webAppRecommendation.title}</strong>
              <p>{webAppRecommendation.reason}</p>
            </div>
            <div className="app-suggest-actions">
              <button
                type="button"
                className="primary compact"
                onClick={() => setDownloadPlatform(webAppRecommendation.targetPlatform)}
              >
                {webAppRecommendation.cta}
              </button>
              <button type="button" className="text-button" onClick={dismissAppBanner}>
                Not now
              </button>
            </div>
          </aside>
        )}
        {(error || authError) && (
          <div className="error-banner" role="alert">
            <p>{error || authError}</p>
            <div>
              <button
                onClick={() => {
                  clearError();
                  setAuthError("");
                  retry();
                }}
              >
                Try again
              </button>
              <button
                aria-label="Dismiss error"
                onClick={() => {
                  clearError();
                  setAuthError("");
                }}
              >
                <Icon name="close" />
              </button>
            </div>
          </div>
        )}
        {!plan ? (
          localStatus === "error" ? (
            <section className="empty-state">
              <h1>Your plan needs attention</h1>
              <p>Your existing data has been left untouched. Reload to try again.</p>
              <button onClick={() => location.reload()}>Reload</button>
            </section>
          ) : (
            <section className="empty-state" aria-busy="true">
              {showLoadingText && (
                <>
                  <h1>Opening your plan…</h1>
                  <p>Reading the blocks saved on this device.</p>
                </>
              )}
            </section>
          )
        ) : (
          <>
            {tab === "today" && (
              <>
                {tourOpen ? (
                  <OnboardingGuide
                    change={change}
                    nativeReminders={nativeReminders}
                    onDownloadApp={setDownloadPlatform}
                    onComplete={finishOnboarding}
                    onStartTour={() => {
                      setTab("today");
                      setSpotlightStep(0);
                    }}
                  />
                ) : (
                <>
                <div className="page-heading">
                  <div>
                    <h1>
                      {date === today
                        ? "Today"
                        : formatDate(date, { weekday: "long" })}
                    </h1>
                    <p>
                      {formatDate(date, {
                        weekday: date === today ? "long" : undefined,
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="date-controls">
                    <button
                      aria-label="Previous day"
                      onClick={() => {
                        setDate(shiftDate(date, -1));
                        setEditor(null);
                      }}
                    >
                      <Icon name="left" />
                    </button>
                    <label className="date-picker">
                      <Icon name="calendar" />
                      <input
                        aria-label="Choose date"
                        type="date"
                        value={date}
                        onChange={(e) => {
                          if (e.target.value) {
                            setDate(e.target.value);
                            setEditor(null);
                          }
                        }}
                      />
                    </label>
                    <button
                      aria-label="Next day"
                      onClick={() => {
                        setDate(shiftDate(date, 1));
                        setEditor(null);
                      }}
                    >
                      <Icon name="right" />
                    </button>
                  </div>
                </div>
                {date !== today && (
                  <button
                    className="text-button return-today"
                    onClick={() => {
                      setDate(today);
                      setEditor(null);
                    }}
                  >
                    Back to today
                  </button>
                )}
                {blocks.length > 0 && (
                  <section
                    className="day-summary"
                    aria-label="Daily completion"
                  >
                    <div>
                      <strong>
                        {stats.done} of {stats.total} blocks complete
                      </strong>
                      <span>{stats.percent}%</span>
                    </div>
                    <div
                      className="completion-track"
                      role="progressbar"
                      aria-label="Blocks completed"
                      aria-valuenow={stats.percent}
                      aria-valuemin={0}
                      aria-valuemax={Math.max(100,stats.percent)}
                      aria-valuetext={`${stats.percent}% of weighted plan`}
                    >
                      <span style={{ width: `${Math.min(100,stats.percent)}%` }} />
                    </div>
                    {nextBlock && (
                      <p className="next-block">
                        <span>First unfinished</span>
                        <strong>{nextBlock.name}</strong>
                        <span>{nextBlock.start && blockEnd(nextBlock) ? `${timeLabel(nextBlock.start)} to ${timeLabel(blockEnd(nextBlock).time)}${blockEnd(nextBlock).nextDay ? " next day" : ""}` : "Anytime"}</span>
                      </p>
                    )}
                  </section>
                )}
                <section className="agenda" aria-label="Daily blocks">
                  <div className="section-heading">
                    <h2>Your plan</h2>
                    <button
                      className="primary compact"
                      onClick={() => setEditor({ block: null })}
                    >
                      <Icon name="plus" />
                      Add block
                    </button>
                  </div>
                  <div className="plan-switcher">
                    <div>
                      <span className="plan-label">Timetable</span>
                      <strong>{activeVersion?.name || "Weekly routine"}</strong>
                    </div>
                    <div className="plan-switcher-actions">
                      {(versions.length > 0 || selectedVersion) && (
                        <select
                          aria-label="Day plan version"
                          value={selectedVersion}
                          onChange={(event) => {
                            const id = event.target.value || null;
                            change((p) => selectDayVersion(p, date, id));
                            setEditor(null);
                          }}
                        >
                          <option value="">Automatic · {automatic?.name || "Weekly routine"}</option>
                          {selectedVersion && !versions.some((version) => version.id === selectedVersion) &&
                            <option value={selectedVersion} disabled>{activeVersion?.name || "Saved timetable"} · archived</option>}
                          {versions.map((version) => (
                            <option key={version.id} value={version.id}>{version.name}</option>
                          ))}
                        </select>
                      )}
                      <button className="text-button" data-tour="versions" onClick={() => {
                        setSpotlightStep(-1);
                        openVersions();
                      }}>Versions</button>
                    </div>
                  </div>
                  {overnight.length > 0 && <section className="overnight-section" aria-label="From last night"><h3>From last night</h3>{overnight.map(block=><PlanTask key={block.id} block={block} overnight onToggle={()=>toggle(block,shiftDate(date,-1))} onLog={minutes=>logTime(block,minutes,shiftDate(date,-1))}/>)}<p className="fine-print">Completion counts toward yesterday. This morning’s minutes appear in today’s logged time.</p></section>}
                  {editor && (
                    <BlockEditor
                      key={editor.block?.id || "new"}
                      block={editor.block}
                      taskNames={names.map(([, name]) => name)}
                      routine={plan.routines[editor.block?.routineId]}
                      date={date}
                      onSave={saveBlock}
                      onCancel={() => setEditor(null)}
                      onDelete={removeBlock}
                    />
                  )}
                  {showSetup && !editor && blocks.length < 3 && (
                    <section className="setup-guide" aria-labelledby="setup-title">
                      <h3 id="setup-title">Give your whole day a shape</h3>
                      <p>Use an editable example with time for commitments, breaks, and yourself.</p>
                      <ul className="setup-preview">
                        {[STARTER_BLOCKS[0], STARTER_BLOCKS[2], STARTER_BLOCKS[5]].map(([time, name]) => (
                          <li key={time}><time>{time}</time><span>{name}</span></li>
                        ))}
                      </ul>
                      <div className="button-row">
                        <button className="primary" onClick={openGuide}>Customize starter timetable</button>
                        <button className="text-button" onClick={finishOnboarding}>Skip setup</button>
                      </div>
                    </section>
                  )}
                  {!blocks.length && !editor && (!showSetup || date !== today) && (
                    <div className="empty-state">
                      <h3>No blocks planned</h3>
                      <p>Start with a commitment, a break, and something for yourself.</p>
                      <button className="text-button" onClick={copyYesterday}>Copy the previous day</button>
                    </div>
                  )}
                  {date === today && (hasNativeHost() || appBannerDismissed) && blocks.some((block) => block.start && !block.completed) &&
                    <NativeReminders controller={nativeReminders} inline onDownloadApp={setDownloadPlatform} />}
                  <div className="block-list">
                    {blocks.map((block, index)=><PlanTask key={`${date}:${block.id}`} block={block} tourAnchor={index===0} onToggle={()=>{toggle(block); if(index===0 && spotlightStep===0) setSpotlightStep(1);}} onEdit={()=>setEditor({block})} onLog={minutes=>logTime(block,minutes)}/>)}
                  </div>
                  {blocks.length > 0 && (
                    <button
                      className="add-row"
                      onClick={() => setEditor({ block: null })}
                    >
                      <Icon name="plus" />
                      Add another block
                    </button>
                  )}
                </section>
                </>
                )}
              </>
            )}
            {tab === "progress" && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>{range === 'recovered' ? 'Recovered history' : 'Your progress'}</h1>
                    <p>
                      {range === "lifetime"
                        ? `Your lifetime record starts ${formatDate(plan.trackingStart || TRACKING_START, { month: "long", day: "numeric", year: "numeric" })}. `
                        : range === 'recovered' ? 'Your earlier recorded days, preserved separately from the new lifetime record.' : "Your time, across the things that matter to you."}
                    </p>
                  </div>
                </div>
                <div
                  className="period-picker"
                  role="group"
                  aria-label="Progress period"
                >
                  {PERIODS.map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={range === value}
                      className={range === value ? "active" : ""}
                      onClick={() => {
                        setRange(value);
                        setHistoryLimit(31);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {Object.keys(plan.days).some(day=>day<TRACKING_START)&&range!=='recovered'&&<p className="fine-print">Your earlier progress is preserved. <button className="text-button" onClick={()=>{setRange('recovered');setHistoryLimit(31);}}>View recovered history</button></p>}
                <div className="progress-filters">
                  <label className="filter-label">
                    Task
                    <select
                      aria-label="Progress task"
                      value={selectedTask}
                      onChange={(e) => setSelectedTask(e.target.value)}
                    >
                      <option value="">All tasks</option>
                      {names.map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div
                    className="period-picker"
                    role="group"
                    aria-label="Progress metric"
                  >
                    <button
                      aria-pressed={progressMetric === "completion"}
                      className={
                        progressMetric === "completion" ? "active" : ""
                      }
                      onClick={() => setProgressMetric("completion")}
                    >
                      Completion
                    </button>
                    <button
                      aria-pressed={progressMetric === "time"}
                      className={progressMetric === "time" ? "active" : ""}
                      onClick={() => setProgressMetric("time")}
                    >
                      Logged time
                    </button>
                  </div>
                </div>
                <section className="progress-section">
                  <h2>
                    {progressMetric === "completion"
                      ? `${totalDone} of ${totalPlanned} planned blocks completed`
                      : `${Math.floor(totalMinutes / 60)}h ${Math.round(totalMinutes % 60)}m logged`}
                  </h2>
                  <p>
                    {progressMetric === "completion"
                      ? "Partial time earns the same fraction of a task’s points. Completion uses priority points: Low 1, Medium 2, High 3, Very high 4. Extra time earns extra points above 100%. A full-completion tap gives the task its planned points."
                      : "Completing a block logs its planned minutes. Edit the block to enter the actual time you spent."}
                  </p>
                  <div
                    className={`bar-chart ${chartSeries.length > 7 ? "days-28" : ""}`}
                    role="img"
                    aria-label={`${progressMetric === "time" ? "Logged minutes" : "Completion rate"} over the selected period. Exact values are in the daily table.`}
                  >
                    {chartSeries.map((d, i) => (
                      <div className="chart-column" key={d.date}>
                        <span className="chart-value">
                          {chartSeries.length <= 14
                            ? progressMetric === "time"
                              ? `${Math.round(d.minutes)}m`
                              : `${d.percent}%`
                            : ""}
                        </span>
                        <div className={`bar-space ${progressMetric === "completion" ? "performance-space" : ""}`} style={{"--target-height":`${10000/completionScale}%`}}>
                          <div
                            className={`chart-bar ${d.end === today ? "today" : ""} ${!d.total && !d.minutes ? "no-plan" : ""}`}
                            style={{
                              height: (progressMetric === "time" ? d.minutes > 0 : d.total > 0)
                                ? `${Math.max(2, progressMetric === "time" ? (d.minutes / maxMinutes) * 100 : (d.percent / completionScale) * 100)}%`
                                : "3px",
                            }}
                          />
                        </div>
                        <span className="chart-label">
                          {chartSeries.length <= 7 ||
                          (chartSeries.length <= 14 ? i % 2 === 0 : i % 4 === 0)
                            ? d.label
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="chart-note">
                    {series.length > 90
                      ? "Bars group days by month."
                      : series.length > 28
                        ? "Bars group days by week."
                        : "One bar per day."}{" "}
                    {progressMetric === "completion"
                      ? "Height = weighted points earned ÷ planned points. The dotted line marks 100%; extra work rises above it."
                      : "Height = logged minutes."}
                  </p>
                </section>
                {!selectedTask && totals.length > 0 && (
                  <section className="history-section">
                    <h2>Time by task</h2>
                    <table>
                      <thead>
                        <tr>
                          <th>Task</th>
                          <th>Time logged</th>
                          <th>Done</th>
                        </tr>
                      </thead>
                      <tbody>
                        {totals.map((t) => (
                          <tr key={t.key}>
                            <th>
                              <button
                                className="text-button"
                                onClick={() => {
                                  setSelectedTask(t.key);
                                  setProgressMetric("time");
                                }}
                              >
                                {t.name}
                              </button>
                            </th>
                            <td>
                              {Math.floor(t.minutes / 60)}h{" "}
                              {Math.round(t.minutes % 60)}m
                            </td>
                            <td>{t.done}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                )}
                <section className="history-section">
                  <h2>Daily record</h2>
                  <table>
                    <caption className="sr-only">
                      Exact daily completion and logged minutes
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Day</th>
                        <th scope="col">Completed</th>
                        <th scope="col">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...series]
                        .reverse()
                        .slice(0, historyLimit)
                        .map((d) => (
                          <tr key={d.date}>
                            <th scope="row">
                              <button
                                className="text-button"
                                onClick={() => {
                                  setDate(d.date);
                                  setTab("today");
                                }}
                              >
                                {d.date === today
                                  ? "Today"
                                  : formatDate(d.date, {
                                      month: "short",
                                      day: "numeric",
                                      year: "2-digit",
                                    })}
                                <Icon name="right" size={14} />
                              </button>
                            </th>
                            <td>
                              {d.total ? `${d.done} / ${d.total} · ${d.percent}%` : "No plan"}
                            </td>
                            <td>
                              {d.minutes
                                ? `${Math.floor(d.minutes / 60)}h ${Math.round(d.minutes % 60)}m`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {historyLimit < series.length && (
                    <button
                      className="text-button"
                      onClick={() => setHistoryLimit((n) => n + 31)}
                    >
                      Show earlier days
                    </button>
                  )}
                </section>
              </>
            )}
            {tab === "account" && manageVersions && (
              <Suspense fallback={null}>
                <RoutineVersions
                  plan={plan}
                  change={change}
                  date={date}
                  onBack={() => {if(!backToPreviousPage())setManageVersions(false);}}
                  onApply={(id) => {
                    change((p) => selectDayVersion(p, date, id));
                    showSelectedDay();
                    notify("Timetable switched. Completed work kept.");
                  }}
                  onCreated={(name, targetDate) => {
                    setDate(targetDate);
                    showSelectedDay();
                    notify(`${name} saved and in use.`);
                  }}
                />
              </Suspense>
            )}
            {tab === "account" && !manageVersions && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>Your space</h1>
                    <p>A safe home for your plan.</p>
                  </div>
                </div>
                <section className="settings-section">
                  <h2>Timetables</h2>
                  <div className="button-row">
                    <button className="secondary" onClick={() => openVersions()}>Manage versions</button>
                    <button className="text-button" onClick={openGuide}>Open timetable guide</button>
                    {blocksForDay(plan, today).length > 0 && (
                      <button className="text-button" onClick={() => {
                        setTourOpen(false);
                        setDate(today);
                        setTab("today");
                        setSpotlightStep(0);
                      }}>Start click tour</button>
                    )}
                  </div>
                </section>
                <NativeReminders controller={nativeReminders} onDownloadApp={setDownloadPlatform} />
                <section className="settings-section">
                  <h2>
                    {user ? "Google account" : "Connect your Google account"}
                  </h2>
                  {user ? (
                    <>
                      <div className="account-identity">
                        <div className="avatar">
                          {(user.displayName || user.email || "G").slice(0, 1)}
                        </div>
                        <div>
                          <strong>
                            {user.displayName || "Google account"}
                          </strong>
                          <p>{user.email}</p>
                        </div>
                      </div>
                      <div className="sync-detail">
                        <Icon name="cloud" />
                        <div>
                          <strong>{status}</strong>
                          <p>
                            {cloudStatus === "synced"
                              ? "The latest sync was acknowledged by Google Cloud Firestore."
                              : cloudStatus === "offline"
                                ? "Changes will sync when you reconnect."
                                : "Your account uses Google Cloud Firestore. Changes stay on this device until sync is confirmed."}
                          </p>
                        </div>
                      </div>
                      <button className="secondary" onClick={retry}>
                        Sync now
                      </button>
                      {guestAvailable && (
                        <div className="guest-import">
                          <p>
                            A separate plan exists on this device from before
                            sign-in.
                          </p>
                          <button
                            className="secondary"
                            onClick={() => {
                              try {
                                const guest = JSON.parse(
                                  localStorage.getItem(storageKey()),
                                );
                                change((p) =>
                                  mergePlans(p, validatePlan(guest.plan)),
                                );
                                setGuestAvailable(false);
                                notify("Device plan added to this account");
                              } catch {
                                setImportError(
                                  "The device plan could not be read.",
                                );
                              }
                            }}
                          >
                            Add device plan to this account
                          </button>
                        </div>
                      )}
                      <button
                        className="text-button signout"
                        onClick={async () => {
                          try {
                            await logOut();
                          } catch (err) {
                            setAuthError(authMessage(err));
                          }
                        }}
                      >
                        Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        Your plan works without an account. Connect Google to
                        back it up and use it on another device.
                      </p>
                      <GoogleButton busy={busy} onClick={login} />
                      <p className="fine-print">
                        Uses your Google account and Google Cloud Firestore. No
                        access to your Gmail messages, Drive files, or calendar
                        is requested.
                      </p>
                      {window.NativeAndroid && !hasNativeHost() && (
                        <p className="notice">
                          Using the old Android app? Open{" "}
                          <a
                            href="https://tymvera.web.app"
                            target="_blank"
                            rel="noreferrer"
                          >
                            tymvera.web.app in Chrome
                          </a>{" "}
                          for Google sign-in.
                        </p>
                      )}
                    </>
                  )}
                </section>
                <details className="settings-section utility-settings"><summary>Progress rules</summary><p>Priority points determine completion, independently of task length. Low = 1, Medium = 2, High = 3, Very high = 4.</p><p>Overnight blocks stay on their start date for completion. Logged minutes are divided at midnight in your device’s local time. The next morning’s share appears in that day’s time graph.</p><p>Preset changes apply from today forward. Past dates retain their schedule and weight. Task renames update labels everywhere without losing completed work or minutes.</p></details>
                <NativeUpdates controller={nativeUpdates}/>
                <section className="settings-section">
                  <h2>Appearance</h2>
                  <p>Choose what feels comfortable on your screen.</p>
                  <div
                    className="theme-options"
                    role="group"
                    aria-label="Theme"
                  >
                    {["light", "dark", "system"].map((value) => (
                      <button
                        key={value}
                        className={theme === value ? "active" : ""}
                        aria-pressed={theme === value}
                        onClick={() => setTheme(value)}
                      >
                        {value[0].toUpperCase() + value.slice(1)}
                      </button>
                    ))}
                  </div>
                </section>
                <details className="settings-section utility-settings">
                  <summary>Repeating blocks</summary>
                  <p>
                    {currentRoutineCount
                      ? "Changes here affect upcoming days. Past records stay as they were."
                      : "Choose repeat days when adding a block to build a routine."}
                  </p>
                  {Object.values(plan.routines || {})
                    .filter((r) => r && !r.deleted)
                    .map((r) => (
                      <div className="routine-row" key={r.id}>
                        <div>
                          <strong>{r.name}</strong>
                          <p>
                            {(Array.isArray(r.days) ? r.days : []).map((d) => WEEKDAYS[d]).join(", ")} ·{" "}
                            {r.duration} min
                          </p>
                        </div>
                        <button
                          className="secondary"
                          onClick={() => {
                            const saved = r;
                            change((p) => ({
                              ...p,
                              routines: {
                                ...p.routines,
                                [r.id]: reviseRoutine(
                                  r,
                                  { deleted: true },
                                  shiftDate(today, 1),
                                ),
                              },
                            }));
                            notify(
                              "Repeating block stopped. Recorded days kept.",
                              () =>
                                change((p) => ({
                                  ...p,
                                  routines: {
                                    ...p.routines,
                                    [r.id]: {
                                      ...saved,
                                      deleted: false,
                                      updatedAt: stamp(),
                                    },
                                  },
                                })),
                            );
                          }}
                        >
                          Stop repeating
                        </button>
                      </div>
                    ))}
                </details>
                <details className="settings-section utility-settings" open={importError ? true : undefined}>
                  <summary>Backup &amp; restore</summary>
                  <p>
                    Keep an independent backup. Import merges records and
                    preserves newer edits.
                  </p>
                  <div className="button-row">
                    <button className="secondary" onClick={exportPlan}>
                      <Icon name="download" size={17} />
                      Export backup
                    </button>
                    <button
                      className="secondary"
                      onClick={() => fileRef.current.click()}
                    >
                      Import backup
                    </button>
                    <input
                      className="sr-only"
                      ref={fileRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={importPlan}
                    />
                  </div>
                  {importError && (
                    <p role="alert" className="error-text">
                      {importError}
                    </p>
                  )}
                  <p className="fine-print">
                    Device storage can be cleared by your browser. Google sync
                    and exported backups offer separate copies. Older TYMVERA
                    history is migrated without deleting the originals.
                  </p>
                  {/Android/i.test(navigator.userAgent) && (
                    <details className="fine-print">
                      <summary>Moving from the old Android app?</summary>
                      <p>
                        Install the update over the old app. Save the old-plan
                        backup when prompted, then import that JSON file here.
                        Sign in with the same Google account to sync it. Keep
                        the old app installed until your data is recovered.
                      </p>
                      <a href="tymvera://recover">Open Android data recovery</a>
                    </details>
                  )}
                </details>
              </>
            )}
          </>
        )}
      </main>
      {downloadPlatform && (
        <PlannerDownloadModal
          platform={downloadPlatform}
          onClose={() => setDownloadPlatform(null)}
        />
      )}
      {spotlightStep >= 0 && (
        <SpotlightTour
          stepIndex={spotlightStep}
          onNext={() =>
            setSpotlightStep((s) => (s + 1 >= TOUR_STEPS.length ? -1 : s + 1))
          }
          onClose={() => setSpotlightStep(-1)}
        />
      )}
      {message && (
        <div className="toast" role="status">
          <span>{message.text}</span>
          {message.undo && (
            <button
              onClick={() => {
                message.undo();
                setMessage(null);
              }}
            >
              Undo
            </button>
          )}
          <button aria-label="Dismiss message" onClick={() => setMessage(null)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

const durationLabel = minutes => `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h` : ''}${minutes % 60 ? ` ${minutes % 60}m` : ''}`.trim() || '0m';
function PlanTask({block, overnight=false, tourAnchor=false, onToggle, onEdit, onLog}) {
  const [open,setOpen]=useState(false);
  useBackLayer(open,()=>setOpen(false));
  const [hours,setHours]=useState(0),[minutes,setMinutes]=useState(0),[error,setError]=useState('');
  const logged=block.actualMinutes || 0;
  const end=blockEnd(block);
  function begin() {
    setHours(Math.floor(logged/60)); setMinutes(logged%60); setError(''); setOpen(!open);
  }
  function save(value) {
    if (!Number.isInteger(value) || value<0 || value>1440) {setError('Choose a time between 0 and 24 hours.');return;}
    onLog(value);setOpen(false);setError('');
  }
  const status=completionFraction(block)>1 ? `${Math.round(completionFraction(block)*100)}% of planned time` : block.completed ? 'Fully completed' : logged ? `${Math.round(completionFraction(block)*100)}% of planned time` : '';
  return <div className="block-entry">
    <article className={`block-row ${block.completed ? 'is-complete' : ''}`}>
      <button data-tour={tourAnchor ? 'first-complete' : undefined} className="completion-button" role="checkbox" aria-checked={!!block.completed} aria-label={`${block.completed ? 'Undo completion of' : 'Complete'} ${block.name}${overnight?' from last night':''}`} onClick={onToggle}>{block.completed && <Icon name="check" size={23}/>}</button>
      <div className="task-details">
        <button className="block-content" onClick={onToggle} aria-pressed={!!block.completed} aria-label={`${block.completed ? 'Undo completion of task' : 'Fully complete task'} ${block.name}${overnight?' from last night':''}`}>
          <span className="block-name">{block.name}</span>
          <span className="block-meta">{timeLabel(block.start)}{end ? ` – ${timeLabel(end.time)}${overnight?' · started yesterday':end.nextDay?' next day':''}` : ` · ${durationLabel(block.duration)}`} · {WEIGHTS.find(([value])=>value===taskWeight(block))?.[1]} priority</span>
        </button>
        {status && <p className="task-status">{durationLabel(logged)} / {durationLabel(block.duration)} · {status}</p>}
        <div className="task-actions"><button data-tour={tourAnchor ? 'first-log-time' : undefined} className="text-button" aria-label={`Log time for ${block.name}${overnight?' from last night':''}`} aria-expanded={open} onClick={begin}>{logged?'Edit time':'Log time'}</button></div>
      </div>
      {onEdit && <button data-tour={tourAnchor ? 'first-edit' : undefined} className="edit-button" aria-label={`Edit block ${block.name}`} onClick={onEdit}><Icon name="edit" size={18}/></button>}
    </article>
    {open && <form className="time-entry" aria-label={`Time for ${block.name}`} onSubmit={e=>{e.preventDefault();save(Number(hours)*60+Number(minutes));}}>
      <p>How much time did you spend? <span className="fine-print">Planned: {durationLabel(block.duration)}</span></p>
      <div className="form-columns"><label>Hours<input autoFocus type="number" inputMode="numeric" required min="0" max="24" step="1" value={hours} onChange={e=>setHours(e.target.value)}/></label><label>Minutes<input type="number" inputMode="numeric" required min="0" max="59" step="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label></div>
      <div className="button-row">{[...new Set([30,60,120].filter(n=>n<block.duration))].map(n=><button type="button" className="secondary compact" key={n} onClick={()=>save(n)}>{durationLabel(n)}</button>)}<button type="button" className="secondary compact" onClick={()=>save(block.duration)}>Full {durationLabel(block.duration)}</button></div>
      <p className="fine-print">Saving replaces the recorded time. Time earns proportional progress, including extra credit above 100%.</p>
      {error && <p role="alert" className="error-text">{error}</p>}
      <div className="button-row"><button className="primary compact" type="submit">Save time</button><button type="button" className="text-button" onClick={()=>setOpen(false)}>Cancel</button></div>
    </form>}
  </div>;
}
function BlockEditor({
  block,
  routine,
  date,
  onSave,
  onCancel,
  onDelete,
  taskNames = [],
}) {
  const [name, setName] = useState(block?.name || "");
  const [start, setStart] = useState(block?.start || "");
  const [duration, setDuration] = useState(block?.duration || 30);
  const [weight, setWeight] = useState(taskWeight(block || {}));
  const [repeat, setRepeat] = useState(!block);
  const [days, setDays] = useState(
    routine?.days || [new Date(date + "T12:00:00").getDay()],
  );
  const [actualMinutes, setActualMinutes] = useState(
    block?.actualMinutes ?? (block?.completed ? block.duration : ""),
  );
  const [error, setError] = useState("");
  const form = useRef(null);
  useEffect(() => {
    form.current?.querySelector("input")?.focus();
    form.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  function submit(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Give this block a name.");
      return;
    }
    if (repeat && !days.length) {
      setError("Choose at least one repeat day.");
      return;
    }
    onSave({
      name: name.trim(),
      start,
      duration: Number(duration),
      weight,
      days: repeat ? days : [],
      actualMinutes: actualMinutes === "" ? null : Number(actualMinutes),
    });
  }
  return (
    <form
      className="block-editor"
      onSubmit={submit}
      ref={form}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <div className="section-heading">
        <h3>{block ? "Edit block" : "A little time for…"}</h3>
        <button
          type="button"
          aria-label="Close block editor"
          onClick={onCancel}
        >
          <Icon name="close" />
        </button>
      </div>
      <label>
        Block name
        <input
          list="saved-task-names"
          name="name"
          maxLength={120}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Read a chapter, go for a walk…"
        />
      </label>
      <datalist id="saved-task-names">
        {taskNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {block && <p className="fine-print">Renaming updates this task everywhere, including past progress. Logged time and completions stay unchanged.</p>}
      <div className="form-columns">
        <label>
          <span className="field-caption">
            Start time <span>(optional)</span>
          </span>
          <input
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Minutes
          <input
            type="number"
            min="1"
            max="1440"
            required
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
      </div>
      <label>Priority<select value={weight} onChange={e=>setWeight(Number(e.target.value))}>{WEIGHTS.map(([value,label])=><option key={value} value={value}>{label} · {value} point{value>1 ? "s" : ""}</option>)}</select></label>
      {start && <p className="fine-print">Ends {timeLabel(blockEnd({start,duration:Number(duration)}).time)}{blockEnd({start,duration:Number(duration)}).nextDay ? " the next day" : ""}. Completion belongs to the start date; logged time is split at midnight.</p>}
      {block && (
        <label>
          Time logged (minutes)
          <input
            type="number"
            min="0"
            max="1440"
            value={actualMinutes}
            onChange={(e) => setActualMinutes(e.target.value)}
          />
          <span>
            Use the time you actually spent. Planned minutes are used when
            marking complete without editing.
          </span>
        </label>
      )}
      <label className="repeat-toggle">
        <input
          type="checkbox"
          checked={repeat}
          onChange={(e) => setRepeat(e.target.checked)}
        />
        {routine ? "Update repeating routine too" : "Repeat on selected days"}
      </label>
      {repeat && (
        <fieldset>
          <legend>Repeat days</legend>
          <div className="repeat-days">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(i)}
                className={days.includes(i) ? "active" : ""}
                onClick={() =>
                  setDays((prev) =>
                    prev.includes(i)
                      ? prev.filter((n) => n !== i)
                      : [...prev, i].sort(),
                  )
                }
              >
                {d}
              </button>
            ))}
          </div>
          <p className="fine-print">
            Starts {formatDate(date)}. Past records stay unchanged.
          </p>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <div className="editor-actions">
        <button className="primary" type="submit">
          {block ? "Save changes" : "Add block"}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {block && (
        <div className="delete-actions">
          <button
            type="button"
            className="danger-text"
            onClick={() => onDelete(block)}
          >
            Remove from this day
          </button>
          {routine && (
            <button
              type="button"
              className="danger-text"
              onClick={() => onDelete(block, true)}
            >
              Remove and stop repeating
            </button>
          )}
        </div>
      )}
    </form>
  );
}
