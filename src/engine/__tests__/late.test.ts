import { awakeOf, dayCapacity, fitOptions, lateBy, planAll } from "../planner";
import { problems } from "../testing/invariants";
import { addDays, atMinutes, dayKey, dayOf } from "../time";
import type { PlanInput, Profile } from "../types";

/* A late night (the all-nighter option): one dated exception to bedtime. */

const mon = new Date(2026, 10, 30).getTime();
const at = (d: number, h: number, m = 0) => atMinutes(addDays(mon, d), h * 60 + m);
const early: Profile = { wake: 7 * 60, sleep: 23 * 60, workDays: [], workStart: 540, workEnd: 1020, dailyLimit: 240, restDays: [], reservePct: 0.3, chronotype: null, assumed: [] };
const late = { day: dayKey(mon), until: 1440 + 90 };   // Monday night, up until 1:30
const lp: Profile = { ...early, late };

test("the late day ends at the new bedtime, and the small hours still count to it", () => {
  expect(awakeOf(mon, lp)[1]).toBe(at(1, 1, 30));
  expect(dayOf(at(1, 1), lp)).toBe(mon);
  expect(dayOf(at(1, 1, 30), lp)).toBe(addDays(mon, 1));
  expect(dayOf(at(1, 1), early)).toBe(addDays(mon, 1));   // without it, 1:00 is Tuesday as usual
});

test("the next day starts later by as much and is planned lighter; the night after is normal", () => {
  expect(lateBy(mon, lp)).toBe(150);
  expect(awakeOf(addDays(mon, 1), lp)[0]).toBe(at(1, 8 + 2, 30));   // 7:00 + 1 h buffer + 2 h 30 m
  expect(awakeOf(addDays(mon, 1), lp)[1]).toBe(at(1, 23));
  expect(dayCapacity(addDays(mon, 1), { profile: lp, commitments: [], overrides: {} }).capacity).toBe(150);   // 2/3 of 4 h, in 15-min steps
  expect(awakeOf(addDays(mon, 2), lp)).toEqual(awakeOf(addDays(mon, 2), early));
  // the late night itself can hold as much more work as it adds (if the free time allows)
  expect(dayCapacity(mon, { profile: lp, commitments: [], overrides: {} }).capacity).toBeGreaterThan(dayCapacity(mon, { profile: early, commitments: [], overrides: {} }).capacity);
});

test("Make it fit offers staying up only when nothing else works, and only as late as needed", () => {
  // due Tuesday 9:00, 5 hours plus margin, asked Monday 18:00: the evening can't even hold the 5 hours
  const inp: PlanInput = { now: at(0, 18), profile: early, commitments: [], overrides: {}, sessions: [],
    tasks: [{ id: "t", title: "Essay", source: "", deadline: at(1, 9), estimate: 300, effortSource: "words", type: "focus", createdAt: mon, doneMin: 0 }] };
  const r = planAll(inp, { keepExisting: false });
  expect(r.unplaced.t).toBeGreaterThan(0);
  const opt = fitOptions(inp, inp.tasks[0], r.unplaced.t).find((o) => o.id === "late");
  expect(opt?.late?.day).toBe(dayKey(mon));
  expect(opt!.late!.until).toBeLessThanOrEqual(1440 + 240);
  // applying it plans the whole task, inside the new window
  const lin: PlanInput = { ...inp, profile: { ...early, late: opt!.late }, overrides: {} };
  const plan = planAll(lin, { keepExisting: false });
  expect(plan.unplaced.t ?? 0).toBe(0);
  expect(problems(lin, plan.sessions)).toEqual([]);
  // and 30 minutes earlier would not have been enough
  const tight = { day: late.day, until: opt!.late!.until - 30 };
  if (tight.until > 23 * 60) {
    const less = planAll({ ...inp, profile: { ...early, late: tight } }, { keepExisting: false });
    expect(less.unplaced.t).toBeGreaterThan(0);
  }
});

test("no late-night option when a longer day already fits it", () => {
  const inp: PlanInput = { now: at(0, 9), profile: early, commitments: [], overrides: {}, sessions: [],
    tasks: [{ id: "t", title: "Essay", source: "", deadline: at(2, 23), estimate: 600, effortSource: "words", type: "focus", createdAt: mon, doneMin: 0 }] };
  const r = planAll(inp, { keepExisting: false });
  const ids = fitOptions(inp, inp.tasks[0], r.unplaced.t ?? 0).map((o) => o.id);
  expect(ids).toContain("longer");
  expect(ids).not.toContain("late");
});


test("the late hours go only to work due by the end of the next day", () => {
  const essay = { id: "e", title: "Essay", source: "", deadline: at(1, 9), estimate: 240, effortSource: "words" as const, type: "focus" as const, createdAt: mon, doneMin: 0 };
  const later = { id: "l", title: "Groceries", source: "", deadline: at(5, 23), estimate: 600, effortSource: "words" as const, type: "routine" as const, createdAt: mon, doneMin: 0 };
  const inp: PlanInput = { now: at(0, 18), profile: { ...early, late: { day: dayKey(mon), until: 1440 + 180 } }, commitments: [], overrides: {}, sessions: [], tasks: [essay, later] };
  const plan = planAll(inp, { keepExisting: false }).sessions;
  expect(plan.some((s) => s.taskId === "e" && s.end > at(0, 23))).toBe(true);
  expect(plan.filter((s) => s.taskId === "l" && s.start < at(1, 12)).every((s) => s.end <= at(0, 23))).toBe(true);
});
