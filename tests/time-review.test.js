import { it, expect } from "vitest";
import { blocksForDay, emptyPlan, toggleCompletion, validatePlan } from "../src/planner/model";
import { addToTomorrow, conflictFor, nextSession, reviewActivities, weeklyChange } from "../src/planner/review";

const today = "2026-12-12";
const tomorrow = "2026-12-13";
const coding = { id: "c", name: "Coding", duration: 60, start: "17:00", updatedAt: 1 };
const gym = { ...coding, id: "g", name: "Gym", start: "18:00" };

it("keeps recorded minutes independent of checkmarks", () => {
  const plan = emptyPlan();
  plan.days[today] = { c: { ...coding, actualMinutes: 35 }, g: gym };
  const checked = toggleCompletion(plan, today, "c");
  const undone = toggleCompletion(checked, today, "c");
  expect(undone.days[today].c).toMatchObject({ completed: false, actualMinutes: 35 });
  expect(toggleCompletion(plan, today, "g").days[today].g.actualMinutes).toBe(0);
  expect(reviewActivities(undone, [today])[0].partial.id).toBe("c");
});

it("reports overnight time once and catches conflicts across midnight", () => {
  const plan = emptyPlan();
  plan.days[today] = { s: { ...coding, id: "s", name: "Sleep", start: "23:00", duration: 480, actualMinutes: 450 } };
  expect(reviewActivities(plan, [tomorrow])[0]).toMatchObject({ planned: 420, minutes: 390 });
  expect(reviewActivities(plan, [today, tomorrow])[0].minutes).toBe(450);
  expect(conflictFor(plan, tomorrow, "06:50", 15).name).toBe("Sleep");
  expect(conflictFor(plan, tomorrow, "07:00", 30)).toBeNull();
});

it("creates a single day exception beside an automatic timetable", () => {
  const plan = emptyPlan();
  plan.templates.weekend = { id: "weekend", name: "Weekend", updatedAt: 3, autoDays: [0], blocks: [gym] };
  expect(addToTomorrow(plan, tomorrow, { ...coding, start: "17:45" })).toBe(plan);
  const saved = addToTomorrow(plan, tomorrow, { ...coding, duration: 25, weight: 2 });
  expect(blocksForDay(validatePlan(saved), tomorrow).map(b => b.name)).toEqual(["Coding", "Gym"]);
  expect(blocksForDay(saved, "2026-12-20").map(b => b.name)).toEqual(["Gym"]);
  expect(plan.days).toEqual({});
});

it("uses two distinct weeks with sufficient logged days", () => {
  const plan = emptyPlan();
  for (const day of ["2026-12-04", "2026-12-05", "2026-12-11", today]) {
    plan.days[day] = { c: { ...coding, actualMinutes: day < "2026-12-06" ? 40 : 50 } };
  }
  const rows = reviewActivities(plan, ["2026-12-11", today]);
  expect(weeklyChange(plan, today, rows).difference).toBe(20);
  delete plan.days["2026-12-05"];
  expect(weeklyChange(plan, today, rows)).toBeUndefined();
});

it("shows the current block ahead of earlier unfinished tasks", () => {
  expect(nextSession([coding, gym], 18 * 60)).toEqual({ label: "Now", block: gym });
});
