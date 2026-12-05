import { describe, it, expect, beforeEach } from "vitest";
import { emptyPlan, validatePlan, blocksForDay } from "../src/planner/model";
import {
  QUICK_ACTIVITIES,
  TOUR_STEPS,
  buildPersonalizedRoutines,
  suggestNextStartTime,
  isPlanEmpty,
  onboardingKey,
  shouldShowOnboarding,
} from "../src/planner/OnboardingGuide";

describe("Personalized onboarding and spotlight tour", () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
  });

  it("shows onboarding only for genuinely empty, non-dismissed plans", () => {
    const empty = emptyPlan();
    expect(isPlanEmpty(empty)).toBe(true);
    expect(shouldShowOnboarding(empty, "alice", false)).toBe(true);
    expect(shouldShowOnboarding(empty, "alice", true)).toBe(false);

    localStorage.setItem(onboardingKey("alice"), "true");
    expect(shouldShowOnboarding(empty, "alice", false)).toBe(false);
    expect(shouldShowOnboarding(empty, "bob", false)).toBe(true);

    const populated = buildPersonalizedRoutines(
      emptyPlan(),
      [{ name: "Math", start: "08:00", duration: 60, weight: 4 }],
      [1, 2, 3, 4, 5],
      "2026-12-04",
    );
    expect(isPlanEmpty(populated)).toBe(false);
    expect(shouldShowOnboarding(populated, "bob", false)).toBe(false);
  });

  it("auto-schedules personalized blocks sequentially and validates into a v3 plan", () => {
    const first = { name: QUICK_ACTIVITIES[0].name, start: suggestNextStartTime([]), duration: 90, weight: 4 };
    expect(first.start).toBe("07:00");

    const secondStart = suggestNextStartTime([first]);
    expect(secondStart).toBe("08:45");

    const second = { name: "Coding", start: secondStart, duration: 60, weight: 3 };
    const next = buildPersonalizedRoutines(emptyPlan(), [first, second], [0, 1, 2, 3, 4, 5, 6], "2026-12-04");
    expect(validatePlan(next)).toBe(next);

    const blocks = blocksForDay(next, "2026-12-04");
    expect(blocks.map((b) => [b.name, b.start, b.duration])).toEqual([
      ["Study", "07:00", 90],
      ["Coding", "08:45", 60],
    ]);
    expect(TOUR_STEPS.length).toBe(4);
  });
});
