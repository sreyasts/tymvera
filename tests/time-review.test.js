import { it, expect } from "vitest";
import { emptyPlan, toggleCompletion } from "../src/planner/model";
import { nextSession, reviewActivities, weeklyChange } from "../src/planner/review";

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
  expect(reviewActivities(undone, [today])[0]).toMatchObject({ name: "Coding", minutes: 35, planned: 60 });
});

it("reports overnight time once across midnight", () => {
  const plan = emptyPlan();
  plan.days[today] = { s: { ...coding, id: "s", name: "Sleep", start: "23:00", duration: 480, actualMinutes: 450 } };
  expect(reviewActivities(plan, [tomorrow])[0]).toMatchObject({ planned: 420, minutes: 390 });
  expect(reviewActivities(plan, [today, tomorrow])[0].minutes).toBe(450);
});

it("orders activities by recorded time and keeps unlogged plans visible", () => {
  const plan = emptyPlan();
  plan.days[today] = { c: { ...coding, actualMinutes: 15 }, g: { ...gym, actualMinutes: 45 } };
  plan.days[tomorrow] = { c: coding, s: { ...gym, id: "s", name: "Study" } };
  expect(reviewActivities(plan, [today, tomorrow])).toMatchObject([
    { name: "Gym", minutes: 45, planned: 60 },
    { name: "Coding", minutes: 15, planned: 120 },
    { name: "Study", minutes: 0, planned: 60 },
  ]);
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
