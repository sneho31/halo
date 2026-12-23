/*
  Property tests: instead of a few hand-picked weeks, fast-check builds hundreds of random ones
  (sleep times, work hours, rest days, fixed plans, tasks) and checks that every plan keeps the engine's promises.
  When a property fails, fast-check shrinks the input to the smallest week that still breaks it.
*/
import fc from "fast-check";
import { corrected, diffPlans, isActive, makeRoom, planAll } from "../planner";
import { problems } from "../testing/invariants";
import { addDays, atMinutes, daysBetween, MIN, startOfDay } from "../time";
import type { Commitment, PlanInput, Profile, Task } from "../types";

const DAY0 = new Date(2026, 10, 30).getTime();   // Mon 30 Nov 2026
const RUNS = Number(process.env.PROPERTY_RUNS ?? 300);
const q = (lo: number, hi: number) => fc.integer({ min: lo / 15, max: hi / 15 }).map((n) => n * 15);   // minutes on the 15-min grid
const weekdays = fc.subarray([0, 1, 2, 3, 4, 5, 6]);

const profileArb: fc.Arbitrary<Profile> = fc.record({
  wake: q(5 * 60, 9 * 60),
  awakeFor: q(14 * 60, 21 * 60),   // some bedtimes are after midnight
  workDays: weekdays,
  workStart: fc.oneof({ weight: 3, arbitrary: q(7 * 60, 10 * 60) }, { weight: 1, arbitrary: q(18 * 60, 23 * 60) }),   // some work past midnight
  workLen: q(4 * 60, 9 * 60),
  dailyLimit: fc.integer({ min: 1, max: 16 }).map((n) => n * 30),
  restDays: fc.subarray([0, 1, 2, 3, 4, 5, 6], { maxLength: 2 }),
  reservePct: fc.constantFrom(0.1, 0.2, 0.3, 0.4),
  chronotype: fc.constantFrom(null, "morning" as const, "intermediate" as const, "evening" as const),
}).map((r) => ({
  wake: r.wake, sleep: r.wake + r.awakeFor > 1440 ? r.wake + r.awakeFor - 1440 : r.wake + r.awakeFor, workDays: r.workDays,
  workStart: r.workStart, workEnd: r.workStart + r.workLen, dailyLimit: r.dailyLimit,
  restDays: r.restDays, reservePct: r.reservePct, chronotype: r.chronotype, assumed: [],
}));

const commitmentArb = (i: number): fc.Arbitrary<Commitment> => fc.record({
  days: weekdays, start: q(6 * 60, 23 * 60), len: q(30, 300),
}).map((r) => ({ id: `c${i}`, title: `Fixed ${i}`, days: r.days, start: r.start, end: r.start + r.len }));

const taskArb = (i: number): fc.Arbitrary<Task> => fc.record({
  days: fc.integer({ min: 0, max: 20 }),
  dueMin: fc.constantFrom(23 * 60 + 59, 12 * 60, 18 * 60),
  estimate: q(15, 1500),
  type: fc.constantFrom("focus" as const, "routine" as const, "learning" as const),
  urgent: fc.integer({ min: 0, max: 9 }).map((n) => n === 0),
  sessions: fc.option(fc.integer({ min: 1, max: 6 }), { nil: undefined }),
  margin: fc.option(q(0, 240), { nil: undefined, freq: 3 }),   // now and then the user trimmed the margin
}).map((r) => ({
  id: `t${i}`, title: `Task ${i}`, source: "", deadline: atMinutes(addDays(DAY0, r.days), r.dueMin),
  estimate: r.estimate, effortSource: "words" as const, type: r.type,
  createdAt: DAY0, doneMin: 0, ...(r.urgent ? { urgent: true } : {}), ...(r.sessions ? { sessions: r.sessions } : {}), ...(r.margin != null ? { margin: r.margin } : {}),
}));

const indexed = <T>(make: (i: number) => fc.Arbitrary<T>, max: number) =>
  fc.integer({ min: 0, max }).chain((n) => (n ? fc.tuple(...Array.from({ length: n }, (_, i) => make(i))) : fc.constant([] as T[])));

const weekArb: fc.Arbitrary<PlanInput> = fc.record({
  nowMin: fc.integer({ min: 0, max: 1439 }),
  profile: profileArb,
  commitments: indexed(commitmentArb, 3),
  tasks: indexed(taskArb, 8),
}).map((r) => ({ now: DAY0 + r.nowMin * MIN, profile: r.profile, commitments: r.commitments, tasks: r.tasks, sessions: [], overrides: {} }));

const placedMin = (sessions: { taskId: string; start: number; end: number; state: string }[], id: string) =>
  sessions.filter((s) => s.taskId === id && isActive(s as never)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);

describe("planner properties (random weeks)", () => {
  test("every plan keeps the rules: no overlaps, nothing in sleep, work or fixed time, before deadlines, within daily limits", () => {
    fc.assert(fc.property(weekArb, fc.boolean(), (input, keepExisting) => {
      const r = planAll(input, { keepExisting });
      expect(problems(input, r.sessions)).toEqual([]);
    }), { numRuns: RUNS });
  });

  test("the same input always gives the same plan (deterministic)", () => {
    fc.assert(fc.property(weekArb, (input) => {
      const shape = (ss: { taskId: string; start: number; end: number }[]) => ss.map((s) => `${s.taskId}@${s.start}-${s.end}`).sort();
      expect(shape(planAll(input, { keepExisting: true }).sessions)).toEqual(shape(planAll(input, { keepExisting: true }).sessions));
    }), { numRuns: RUNS });
  });

  test("re-planning a saved plan with nothing changed moves no session (stability)", () => {
    fc.assert(fc.property(weekArb, (input) => {
      const first = planAll(input, { keepExisting: true });
      const again = planAll({ ...input, sessions: first.sessions }, { keepExisting: true });
      expect(diffPlans(first.sessions, again.sessions, input.tasks, input.now)).toEqual([]);
    }), { numRuns: RUNS });
  });

  test("the numbers add up: a task reported as fitting has all its time planned, and the shortfall is never more than the task", () => {
    fc.assert(fc.property(weekArb, (input) => {
      const r = planAll(input, { keepExisting: true });
      for (const t of input.tasks) {
        const need = corrected(t);
        const short = r.unplaced[t.id] ?? 0;
        expect(short).toBeGreaterThanOrEqual(0);
        expect(short).toBeLessThanOrEqual(need);
        if (short === 0 && t.deadline > input.now + 30 * MIN) expect(placedMin(r.sessions, t.id)).toBeGreaterThanOrEqual(need - 14);
      }
    }), { numRuns: RUNS });
  });

  test("every planned session explains itself", () => {
    fc.assert(fc.property(weekArb, (input) => {
      for (const s of planAll(input, { keepExisting: true }).sessions.filter(isActive)) expect(s.reason.length).toBeGreaterThan(0);
    }), { numRuns: RUNS });
  });

  test("no missed deadline when there is plenty of room: a task alone in an open week always fits", () => {
    // open days (no work, no fixed plans, no rest days), 4 h a day: the task needs less than 3 h per full day before its deadline
    const open: Profile = { wake: 7 * 60, sleep: 23 * 60, workDays: [], workStart: 0, workEnd: 0, dailyLimit: 240, restDays: [], reservePct: 0.3, chronotype: null, assumed: [] };
    fc.assert(fc.property(fc.integer({ min: 0, max: 1439 }), taskArb(0), (nowMin, task) => {
      const now = DAY0 + nowMin * MIN;
      const fullDays = daysBetween(now, task.deadline) - (task.deadline - startOfDay(task.deadline) < 23 * 60 * MIN ? 1 : 0);
      fc.pre(fullDays >= 1 && corrected(task) <= 180 * fullDays);
      const r = planAll({ now, profile: open, commitments: [], tasks: [task], sessions: [], overrides: {} }, { keepExisting: true });
      expect(r.unplaced[task.id] ?? 0).toBe(0);
    }), { numRuns: RUNS });
  });
});

test("making room: rules hold, no other task loses time, and only later-due free sessions move", () => {
  let hits = 0;
  fc.assert(fc.property(weekArb, taskArb(99), fc.integer({ min: 0, max: 99 }), (w, t, pinSeed) => {
    const first = planAll(w, { keepExisting: false });
    const pinnedPlan = first.sessions.map((s, i) => ((i + pinSeed) % 5 === 0 ? { ...s, pinned: true } : s));
    const withNew: PlanInput = { ...w, tasks: [...w.tasks, t] };
    const base = planAll({ ...withNew, sessions: pinnedPlan }, { keepExisting: true });
    const inp: PlanInput = { ...withNew, sessions: base.sessions };
    const room = makeRoom(inp, t.id);
    if (!room) return;
    hits++;
    expect(problems(inp, room.sessions)).toEqual([]);
    expect(room.unplaced).toBeLessThan(base.unplaced[t.id] ?? 0);
    const mins = (list: typeof room.sessions, id: string) => list.filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
    for (const o of w.tasks) {
      const need = Math.min(mins(inp.sessions, o.id), Math.ceil(corrected(o) / 15) * 15);
      expect(mins(room.sessions, o.id)).toBeGreaterThanOrEqual(need);
    }
    for (const s of inp.sessions) {
      const o = withNew.tasks.find((x) => x.id === s.taskId)!;
      if (o.id === t.id) continue;
      const mayGo = !s.pinned && !o.urgent && o.deadline > t.deadline && s.start >= w.now + 60 * MIN;
      if (!mayGo) expect(room.sessions).toContainEqual(s);
    }
  }), { numRuns: RUNS });
  expect(hits).toBeGreaterThan(0);   // the property must not pass by never making room
});
