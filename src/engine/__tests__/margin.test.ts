/* The margin gives way first (2026-12-22): it is trimmed only as much as needed, and never the user's own hours. */
import fc from "fast-check";
import { corrected, fitOptions, isActive, makeRoom, marginSteps, ownShort, ownTime, planAll, planMargin, trimMargins } from "../planner";
import { problems } from "../testing/invariants";
import { addDays, atMinutes, MIN } from "../time";
import type { PlanInput, Profile, Session, Task } from "../types";

const tue = new Date(2026, 11, 22).getTime();
const now = atMinutes(tue, 14 * 60);
const due = (d: number) => atMinutes(addDays(tue, d), 1439);
const profile: Profile = { wake: 420, sleep: 1380, workDays: [1, 2, 3, 4, 5], workStart: 540, workEnd: 1020, dailyLimit: 240, restDays: [0], reservePct: 0.3, chronotype: null, assumed: [] };
const T = (id: string, estimate: number, o: Partial<Task> = {}): Task => ({ id, title: id, source: "", deadline: due(2), estimate, effortSource: "words", type: "focus", createdAt: now, doneMin: 0, ...o });
const mins = (ss: Session[], id: string) => ss.filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);

/** The example the user saw: 6 h for a report due Thursday, next to 3 h of slides. With its margin it needs 9 h; 8 h fit. */
function report(): { inp: PlanInput; t: Task; short: number } {
  const slides = T("slides", 180), t = T("report", 360);
  const input: PlanInput = { now, profile, commitments: [], tasks: [slides, t], sessions: [], overrides: {} };
  const r = planAll({ ...input, sessions: planAll({ ...input, tasks: [slides] }, { keepExisting: true }).sessions }, { keepExisting: true });
  return { inp: { ...input, sessions: r.sessions }, t, short: r.unplaced[t.id] };
}

describe("how much a task needs", () => {
  test("a chosen margin replaces the usual one; none leaves the user's own hours", () => {
    expect(corrected(T("a", 360))).toBe(540);
    expect(corrected(T("a", 360, { margin: 120 }))).toBe(480);
    expect(corrected(T("a", 360, { margin: 0 }))).toBe(360);
    expect(corrected(T("a", 360, { margin: 0, factor: 1.8 }))).toBe(360);
    expect(corrected(T("a", 50, { margin: 0 }))).toBe(60);   // the planner works in quarter hours: never less than was asked for
  });
  test("a length between two quarter hours is never cut: 20 minutes get 30, not 15", () => {
    expect([10, 15, 20, 30, 32, 45, 50, 60].map((m) => corrected(T("a", m)))).toEqual([15, 15, 30, 30, 45, 45, 60, 60]);
    expect(corrected(T("a", 20, { factor: 1 }))).toBe(30);
    expect(corrected(T("a", 60, { factor: 0.7 }))).toBe(45);   // this user is quicker than they think: then less is right
    const inp: PlanInput = { now, profile, commitments: [], tasks: [T("milk", 20)], sessions: [], overrides: {} };
    expect(planAll(inp, { keepExisting: true }).sessions.map((s) => (s.end - s.start) / MIN)).toEqual([30]);
  });
  test("a few minutes short is no risk: 20 minutes that an older HALO planned as 15", () => {
    const old: Session = { id: "s1", taskId: "milk", start: now + 120 * MIN, end: now + 135 * MIN, state: "planned", pinned: false } as Session;
    expect(ownShort(T("milk", 20), [old])).toBe(0);
    expect(ownShort(T("milk", 20, { doneMin: 15 }), [])).toBe(0);
    expect([ownShort(T("milk", 10), []), ownShort(T("milk", 20), [])]).toEqual([15, 30]);   // no place at all: that is one
    expect(ownShort(T("milk", 45), [old])).toBe(30);
  });
  test("the user's own hours are never more than the whole", () => {
    expect(ownTime(T("a", 360))).toBe(360);
    expect(ownTime(T("a", 360, { factor: 0.7 }))).toBe(corrected(T("a", 360, { factor: 0.7 })));
    expect(ownTime(T("a", 100, { effortSource: "learned" }))).toBe(105);
  });
  test("margins to choose from: none to the usual one, plus the one already chosen", () => {
    expect(marginSteps(T("a", 360))).toEqual([0, 60, 120, 180]);
    expect(marginSteps(T("a", 360, { margin: 90 }))).toEqual([0, 60, 90, 120, 180]);
    expect(marginSteps(T("a", 120))).toEqual([0, 15, 30]);
    expect(marginSteps(T("a", 60))).toEqual([]);
    expect(marginSteps(T("a", 100, { effortSource: "learned" }))).toEqual([]);
  });
});

test("the report example: trim the margin to what fits, with nothing moving, or leave it out", () => {
  const { inp, t, short } = report();
  expect([corrected(t), short]).toEqual([540, 60]);
  expect(ownShort(t, inp.sessions)).toBe(0);   // the user's 6 hours have a place, so it is not "At risk"
  const opts = fitOptions(inp, t, short);
  expect(opts.slice(0, 2).map((o) => [o.id, o.title, o.margin, !!o.recommended])).toEqual([["trim", "Trim the margin to 2 h", 120, true], ["bare", "Leave the margin out", 0, false]]);
  expect(opts.map((o) => o.id)).toContain("longer");
  expect(opts.map((o) => o.id)).not.toContain("risk");
  const trimmed = planMargin(inp, t, 120);
  expect(trimmed.plan.sessions).toEqual(inp.sessions);
  expect(trimmed.plan.unplaced[t.id] ?? 0).toBe(0);
  const bare = planMargin(inp, t, 0);
  expect(mins(bare.plan.sessions, t.id)).toBe(360);
  expect(mins(bare.plan.sessions, "slides")).toBe(mins(inp.sessions, "slides"));
  expect(problems({ ...inp, tasks: [inp.tasks[0], bare.task] }, bare.plan.sessions)).toEqual([]);
});

test("own hours that don't fit: no margin to offer, and it is at risk", () => {
  const t = T("huge", 1200);
  const inp: PlanInput = { now, profile, commitments: [], tasks: [t], sessions: [], overrides: {} };
  const r = planAll(inp, { keepExisting: true });
  expect(ownShort(t, r.sessions)).toBeGreaterThan(0);
  const ids = fitOptions({ ...inp, sessions: r.sessions }, t, r.unplaced[t.id]).map((o) => o.id);
  expect(ids).not.toContain("trim");
  expect(ids).not.toContain("bare");
  expect(ids).toContain("risk");
});

test("putting the margin back only adds what is missing", () => {
  const t = T("essay", 240, { deadline: due(9), margin: 0 });
  const base: PlanInput = { now, profile, commitments: [], tasks: [t], sessions: [], overrides: {} };
  const sessions = planAll(base, { keepExisting: true }).sessions;
  const back = planMargin({ ...base, sessions }, t);
  expect(back.task.margin).toBeUndefined();
  for (const s of sessions) expect(back.plan.sessions).toContainEqual(s);
  expect(mins(back.plan.sessions, t.id)).toBeGreaterThanOrEqual(corrected(back.task));
});

test("a margin never takes time from a task due later, not even when own hours may", () => {
  // two hours a day: Tuesday and Wednesday are full with "later"; "soon" already has its own hour, only its margin is missing
  const small: Profile = { ...profile, workDays: [], dailyLimit: 120 };
  const later = T("later", 240, { deadline: due(6), margin: 0 }), soon = T("soon", 120, { deadline: due(1) });
  const s = (id: string, day: number, at: number, len: number): Session => ({ id: `${id}${day}${at}`, taskId: id, start: atMinutes(addDays(tue, day), at), end: atMinutes(addDays(tue, day), at + len), state: "planned", reason: "", more: [] });
  const inp: PlanInput = { now, profile: small, commitments: [], tasks: [later, soon], overrides: {},
    sessions: [s("soon", 0, 16 * 60, 60), s("soon", 1, 9 * 60, 60), s("later", 0, 18 * 60, 60), s("later", 1, 11 * 60, 60), s("later", 2, 9 * 60, 60), s("later", 2, 11 * 60, 60), s("later", 3, 9 * 60, 120), s("later", 4, 9 * 60, 120)] };
  expect(ownShort(soon, inp.sessions)).toBe(0);
  expect(makeRoom(inp, "soon", { yieldLater: true })).toBeNull();
});

test("in random weeks, every trim that is offered really fits, keeps the rules and leaves other tasks alone", () => {
  const q = (lo: number, hi: number) => fc.integer({ min: lo / 15, max: hi / 15 }).map((n) => n * 15);
  const taskArb = (i: number) => fc.record({ days: fc.integer({ min: 0, max: 6 }), estimate: q(30, 900), type: fc.constantFrom("focus" as const, "routine" as const, "learning" as const), done: fc.constantFrom(0, 0, 0, 30, 47) })
    .map((r) => T(`t${i}`, r.estimate, { deadline: due(r.days), type: r.type, doneMin: Math.min(r.done, r.estimate) }));
  const week = fc.record({ nowMin: fc.integer({ min: 6 * 60, max: 20 * 60 }), limit: q(60, 480), tasks: fc.tuple(taskArb(0), taskArb(1), taskArb(2)) });
  let offered = 0;
  fc.assert(fc.property(week, ({ nowMin, limit, tasks }) => {
    const base: PlanInput = { now: atMinutes(tue, nowMin), profile: { ...profile, dailyLimit: limit }, commitments: [], tasks, sessions: [], overrides: {} };
    const first = planAll(base, { keepExisting: true });
    const inp = { ...base, sessions: first.sessions };
    for (const t of tasks) {
      const short = first.unplaced[t.id] ?? 0;
      if (!short) continue;
      const opts = fitOptions(inp, t, short);
      const ways = opts.filter((o) => o.margin != null);
      // either the own hours fit and the margin gives way, or the task is at risk and can go on as it is
      expect(opts.some((o) => o.id === "risk")).toBe(!ways.length);
      for (const o of ways) {
        offered++;
        const { task, plan } = planMargin(inp, t, o.margin!);
        expect(corrected(task)).toBeLessThan(corrected(t));
        expect(corrected(task)).toBeGreaterThanOrEqual(ownTime(t));
        expect(plan.unplaced[t.id] ?? 0).toBe(0);
        expect(ownShort(t, plan.sessions)).toBe(0);
        expect(problems({ ...inp, tasks: inp.tasks.map((x) => (x.id === t.id ? task : x)) }, plan.sessions)).toEqual([]);
        for (const s of inp.sessions) if (s.taskId !== t.id) expect(plan.sessions).toContainEqual(s);
      }
    }
  }), { numRuns: Number(process.env.PROPERTY_RUNS ?? 200) });
  expect(offered).toBeGreaterThan(20);   // the property must not pass by never offering one
});

test("in random weeks, trimming other margins only shortens, never below anyone's own hours, and only when it helps", () => {
  const q = (lo: number, hi: number) => fc.integer({ min: lo / 15, max: hi / 15 }).map((n) => n * 15);
  const taskArb = (i: number) => fc.record({ days: fc.integer({ min: 1, max: 6 }), estimate: q(60, 720), type: fc.constantFrom("focus" as const, "routine" as const, "learning" as const) })
    .map((r) => T(`t${i}`, r.estimate, { deadline: due(r.days), type: r.type }));
  let helped = 0;
  fc.assert(fc.property(fc.record({ limit: q(120, 480), tasks: fc.tuple(taskArb(0), taskArb(1), taskArb(2)), last: taskArb(3) }), ({ limit, tasks, last }) => {
    const base: PlanInput = { now, profile: { ...profile, dailyLimit: limit }, commitments: [], tasks, sessions: [], overrides: {} };
    const sessions = planAll(base, { keepExisting: true }).sessions;
    const inp = { ...base, sessions, tasks: [...tasks, last] };
    const r = trimMargins(inp, last.id);
    if (!r) return;
    if (r.from.length) helped++;
    expect(problems({ ...inp, tasks: [...tasks, { ...last, margin: 0 }] }, r.sessions)).toEqual([]);
    for (const t of tasks) {
      if (ownShort(t, sessions)) continue;
      expect(ownShort(t, r.sessions)).toBe(0);
      expect(mins(r.sessions, t.id)).toBeLessThanOrEqual(mins(sessions, t.id));
      for (const s of r.sessions.filter((x) => x.taskId === t.id)) expect(sessions.some((b) => b.id === s.id && b.start === s.start && b.end >= s.end)).toBe(true);
    }
  }), { numRuns: Number(process.env.PROPERTY_RUNS ?? 100) });
  expect(helped).toBeGreaterThan(5);
});
