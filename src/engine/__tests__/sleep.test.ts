import { awakeOf, blocksOfDay, dayCapacity, fitOptions, isActive, moveSlots, planAll, startNowSession } from "../planner";
import { problems } from "../testing/invariants";
import { addDays, atMinutes, dayOf, MIN, planDay, relSession, setNight } from "../time";
import type { PlanInput, Profile } from "../types";

const mon = new Date(2026, 10, 30).getTime();

test("every bedtime and wake-up the app allows gives a valid day and plan", () => {
  for (let wake = 0; wake < 1440; wake += 30) for (let len = 180; len <= 840; len += 30) {
    const profile: Profile = { wake, sleep: (wake - len + 1440) % 1440, workDays: [], workStart: 540, workEnd: 1020, dailyLimit: 240, restDays: [], reservePct: 0.3, chronotype: null, assumed: [] };
    const [a, b] = awakeOf(mon, profile);
    expect(b).toBeGreaterThanOrEqual(a);
    expect(b).toBe(atMinutes(mon, profile.sleep <= wake ? 1440 + profile.sleep : profile.sleep));   // up to bedtime, whenever that is
    expect(dayCapacity(mon, { profile, commitments: [], overrides: {} }).capacity).toBeGreaterThanOrEqual(0);
    const inp: PlanInput = { now: mon + MIN, profile, commitments: [], overrides: {}, sessions: [],
      tasks: [{ id: "t", title: "t", source: "", deadline: atMinutes(mon, 3 * 1440), estimate: 120, effortSource: "words", type: "focus", priority: "normal", createdAt: mon, doneMin: 0 }] };
    expect(problems(inp, planAll(inp, { keepExisting: false }).sessions)).toEqual([]);
  }
});

/* ---------------- days that run past midnight (bedtime 2:30, up at 11:30) ---------------- */

const owl: Profile = { wake: 11 * 60 + 30, sleep: 150, workDays: [1, 2, 3, 4, 5], workStart: 14 * 60, workEnd: 20 * 60 + 15, dailyLimit: 240, restDays: [], reservePct: 0.2, chronotype: "evening", assumed: [] };
const at = (d: number, h: number, m = 0) => atMinutes(addDays(mon, d), h * 60 + m);
const input = (now: number, extra: Partial<PlanInput> = {}): PlanInput => ({ now, profile: owl, commitments: [], overrides: {}, sessions: [],
  tasks: [{ id: "t", title: "t", source: "", deadline: at(3, 23, 59), estimate: 400, effortSource: "words", type: "focus", priority: "normal", createdAt: mon, doneMin: 0 }], ...extra });

test("a day ends at bedtime: 1:00 is still the evening before, 2:30 is the new day", () => {
  expect(dayOf(at(1, 1), owl)).toBe(mon);
  expect(dayOf(at(1, 2, 29), owl)).toBe(mon);
  expect(dayOf(at(1, 2, 30), owl)).toBe(addDays(mon, 1));
  expect(dayOf(at(1, 1), { sleep: 23 * 60, wake: 420 })).toBe(addDays(mon, 1));   // early sleepers: the calendar day
});

test("HALO uses the time after midnight, and counts it to the day before", () => {
  const inp = input(at(0, 21));
  const plan = planAll(inp, { keepExisting: false }).sessions;
  expect(plan.some((s) => new Date(s.start).getHours() < 3)).toBe(true);
  expect(problems(inp, plan)).toEqual([]);
  const monday = plan.filter((s) => dayOf(s.start, owl) === mon).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
  expect(monday).toBeLessThanOrEqual(240);
});

test("at 0:30 the evening goes on: work can still be planned before bedtime, never after it", () => {
  const inp = input(at(1, 0, 30));
  const tonight = planAll(inp, { keepExisting: false }).sessions.filter((s) => s.start < at(1, 11));
  expect(tonight.length).toBeGreaterThan(0);
  for (const s of tonight) expect(s.end).toBeLessThanOrEqual(at(1, 2, 30));
});

test("a fixed time after midnight blocks the evening before it", () => {
  const commitments = [{ id: "c", title: "Night call", days: [2], start: 30, end: 90 }];   // Tuesday 0:30
  const inp = input(at(0, 21), { commitments });
  const plan = planAll(inp, { keepExisting: false }).sessions;
  expect(problems(inp, plan)).toEqual([]);
  expect(plan.every((s) => s.end <= at(1, 0, 30) || s.start >= at(1, 1, 30))).toBe(true);
  expect(blocksOfDay(mon, owl, commitments).map((b) => b.title)).toEqual(["Work", "Night call"]);
  expect(blocksOfDay(addDays(mon, 1), owl, commitments).map((b) => b.title)).toEqual(["Work"]);
});

test("a deadline at 1:00 allows the evening before it and nothing later", () => {
  const inp = input(at(0, 21));
  inp.tasks[0] = { ...inp.tasks[0], deadline: at(1, 1), estimate: 60 };
  const plan = planAll(inp, { keepExisting: false });
  expect(plan.unplaced.t).toBeUndefined();
  for (const s of plan.sessions) expect(s.end).toBeLessThanOrEqual(at(1, 1));
});

test("planned again after midnight, what still fits stays where it is", () => {
  const first = planAll(input(at(0, 21)), { keepExisting: false }).sessions;
  const again = planAll(input(at(0, 21), { sessions: first }), { keepExisting: true }).sessions;
  expect(again.map((s) => s.id)).toEqual(first.map((s) => s.id));
});

test("moving by hand, do it now and the fit options know about the night too", () => {
  const inp = input(at(0, 21));
  inp.sessions = planAll(inp, { keepExisting: false }).sessions;
  const x = inp.sessions.find((s) => isActive(s))!;
  const slots = moveSlots(inp, x.id).flatMap((d) => d.slots);
  expect(slots.some((s) => new Date(s.start).getHours() < 2)).toBe(true);
  for (const s of slots) { const m = new Date(s.end).getHours() * 60 + new Date(s.end).getMinutes(); expect(m <= 150 || m > 12 * 60).toBe(true); }
  const small = { ...inp.tasks[0], estimate: 30 };
  expect(startNowSession(input(at(1, 1)), small)).not.toBeNull();
  expect(startNowSession(input(at(1, 2, 20)), small)).toBeNull();   // would run past bedtime
  expect(() => fitOptions(inp, inp.tasks[0], 60)).not.toThrow();
});

test("a session after midnight is named so it can't be read as the wrong day", () => {
  setNight(owl);
  expect(planDay(at(1, 0, 30))).toBe(mon);
  expect(relSession(at(0, 22), at(0, 21))).toBe("Today");
  expect(relSession(at(1, 0, 30), at(0, 21))).toBe("Tonight");
  expect(relSession(at(1, 1), at(1, 0, 30))).toBe("Tonight");
  expect(relSession(at(2, 0, 30), at(0, 21))).toBe("Tomorrow night");
  expect(relSession(at(1, 13), at(1, 0, 30))).toBe("Tomorrow");
  setNight({ sleep: 1380, wake: 420 });
  expect(relSession(at(1, 0, 30), at(0, 21))).toBe("Tomorrow");
  setNight({ sleep: 1440, wake: 0 });
});

test("a 1:00 deadline belongs to the evening before: no work is kept for a day that is already too late", () => {
  const inp = input(at(0, 20, 30));
  inp.tasks[0] = { ...inp.tasks[0], deadline: at(1, 1), estimate: 120 };
  expect(planAll(inp, { keepExisting: false }).unplaced.t).toBeUndefined();
});

test("moving by hand counts work after midnight toward the day before", () => {
  const ses = (id: string, start: number, min: number) => ({ id, taskId: "t", start, end: start + min * MIN, state: "planned" as const, reason: "", more: [] });
  const inp = input(at(0, 20), { sessions: [ses("a", at(0, 21), 90), ses("b", at(1, 0, 15), 120), ses("x", at(2, 12, 30), 60)] });
  const days = moveSlots(inp, "x");
  expect(days[0]).toMatchObject({ day: mon, load: 210 });
  expect(days[1].load).toBe(0);
});
