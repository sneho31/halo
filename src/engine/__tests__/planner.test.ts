import { awakeOf, bestMove, blocksOn, corrected, dayCapacity, fitOptions, isActive, moveSlots, planAll, splitUnits, startNowSession } from "../planner";
import { dayKey, MIN, startOfDay } from "../time";
import type { Commitment, PlanInput, Profile, Session, Task } from "../types";

const now = new Date(2026, 10, 30, 19, 20).getTime(); // Mon 30 Nov 2026, 19:20
const D = (d: number, h = 23, m = 59) => new Date(2026, 10, 30 + d, h, m).getTime();
const base: Profile = {
  wake: 420, sleep: 1380, workDays: [1, 2, 3, 4, 5], workStart: 540, workEnd: 1020,
  dailyLimit: 240, restDays: [0], reservePct: 0.3, chronotype: null, assumed: [],
};
let n = 0;
const T = (o: Partial<Task> = {}): Task => ({
  id: `t${++n}`, title: `Task ${n}`, source: "", deadline: D(4), estimate: 120, effortSource: "words",
  type: "focus", priority: "normal", createdAt: now, doneMin: 0, ...o,
});
const inp = (tasks: Task[], profile: Profile = base, commitments: Commitment[] = [], sessions: Session[] = []): PlanInput =>
  ({ now, profile, commitments, tasks, sessions, overrides: {} });

/** Every plan must keep these promises, whatever the input. Returns the broken ones. */
function problems(input: PlanInput, sessions: Session[]): string[] {
  const act = sessions.filter(isActive);
  const bad: string[] = [];
  const sorted = [...act].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].start < sorted[i - 1].end) bad.push("overlap");
  const load = new Map<string, number>();
  for (const s of act) {
    const t = input.tasks.find((x) => x.id === s.taskId)!;
    const day = startOfDay(s.start);
    const [a0, a1] = awakeOf(day, input.profile);
    if (s.start < a0 || s.end > a1) bad.push("outside awake hours");
    if (s.end > t.deadline) bad.push("after deadline");
    if (s.start < now) bad.push("in the past");
    if (s.end <= s.start) bad.push("empty session");
    for (const b of blocksOn(day, input.profile, input.commitments))
      if (s.start < b.end && b.start < s.end) bad.push(`over ${b.title}`);
    load.set(dayKey(day), (load.get(dayKey(day)) ?? 0) + (s.end - s.start) / MIN);
  }
  for (const [k, v] of load) {
    const cap = dayCapacity(new Date(k + "T12:00").getTime(), input).capacity;
    if (v > cap + 0.1) bad.push(`day ${k} over its limit`);
  }
  return [...new Set(bad)];
}

const many = Array.from({ length: 20 }, (_, i) => T({
  deadline: D(2 + (i % 12)), estimate: 60 + (i % 5) * 60,
  type: (["focus", "routine", "learning"] as const)[i % 3], priority: i % 4 === 0 ? "high" : "normal",
}));

describe("planner invariants (edge cases from the prototype QA pass)", () => {
  const cases: [string, PlanInput, boolean?][] = [
    ["deadline already passed", inp([T({ deadline: D(0, 10, 0) })])],
    ["due in 45 min, 30 min task", inp([T({ deadline: now + 45 * MIN, estimate: 30, type: "routine" })])],
    ["100 h in 2 days", inp([T({ deadline: D(2), estimate: 6000 })])],
    ["every day a rest day", inp([T()], { ...base, restDays: [0, 1, 2, 3, 4, 5, 6] })],
    ["daily limit 0", inp([T()], { ...base, dailyLimit: 0 })],
    ["20 tasks over 2 weeks", inp(many)],
    ["due in 60 days, 40 h", inp([T({ deadline: D(60), estimate: 2400 })])],
    ["night owl: wake 22:00, sleep 06:00", inp([T()], { ...base, wake: 1320, sleep: 360, workDays: [] })],
    ["18 chosen sessions of a 5 h task", inp([T({ estimate: 300, sessions: 18, deadline: D(6) })])],
    ["class over every evening", inp([T()], base, [{ id: "c1", title: "Evening class", days: [0, 1, 2, 3, 4, 5, 6], start: 1020, end: 1380 }])],
    ["no work days", inp([T({ estimate: 600, deadline: D(5) })], { ...base, workDays: [], restDays: [] })],
    ["estimate 5 min", inp([T({ estimate: 5, type: "routine", deadline: D(1) })])],
    ["replan from scratch", inp(many), false],
  ];
  test.each(cases)("%s", (_name, input, keepExisting = true) => {
    const r = planAll(input, { keepExisting });
    expect(problems(input, r.sessions)).toEqual([]);
  });
});

describe("splitUnits", () => {
  test("shares are whole 15-min units and add up exactly", () => {
    for (const total of [450, 435, 15, 1800]) {
      const out = splitUnits(total, [1.2, 1.1, 1.0, 0.9, 0.8]);
      expect(out.reduce((a, b) => a + b, 0)).toBe(total);
      for (const x of out) expect(x % 15).toBe(0);
    }
  });
});

describe("planner behaviour", () => {
  test("a 5 h task due Friday fits and is spread over several days", () => {
    const t = T({ estimate: 300, deadline: D(4) });
    const r = planAll(inp([t]), { keepExisting: true });
    expect(r.unplaced[t.id] ?? 0).toBe(0);
    const days = new Set(r.sessions.filter(isActive).map((s) => dayKey(s.start)));
    expect(days.size).toBeGreaterThan(1);
    const planned = r.sessions.filter(isActive).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
    expect(planned).toBeGreaterThanOrEqual(corrected(t));
  });

  test("every session has a reason", () => {
    const r = planAll(inp(many), { keepExisting: true });
    for (const s of r.sessions.filter(isActive)) expect(s.reason.length).toBeGreaterThan(0);
  });

  test("tasks of 90 min or less are never split", () => {
    const t = T({ estimate: 60, type: "routine", deadline: D(3) });
    const r = planAll(inp([t]), { keepExisting: true });
    expect(r.sessions.filter((s) => s.taskId === t.id && isActive(s))).toHaveLength(1);
  });

  test("a task that cannot fit reports the shortfall and offers 2 to 4 options", () => {
    const t = T({ deadline: D(2), estimate: 600 });
    const input = inp([t]);
    const r = planAll(input, { keepExisting: true });
    expect(r.unplaced[t.id]).toBeGreaterThan(0);
    const opts = fitOptions(input, t, r.unplaced[t.id]);
    expect(opts.length).toBeGreaterThanOrEqual(2);
    expect(opts.length).toBeLessThanOrEqual(4);
    expect(opts.filter((o) => o.recommended)).toHaveLength(1);
    expect(opts.map((o) => o.id)).toContain("risk");
  });

  test("'Move the deadline' names a day on which the task really fits", () => {
    const t = T({ deadline: D(2), estimate: 600 });
    const input = inp([t]);
    const opt = fitOptions(input, t, planAll(input, { keepExisting: true }).unplaced[t.id]).find((o) => o.id === "deadline");
    expect(opt?.deadline).toBeGreaterThan(t.deadline);
    const moved = { ...t, deadline: opt!.deadline! };
    expect(planAll(inp([moved]), { keepExisting: true }).unplaced[t.id] ?? 0).toBe(0);
  });

  test("'Do it now' for a short task due very soon (QA decision 4)", () => {
    const t = T({ deadline: now + 45 * MIN, estimate: 30, type: "routine" });
    const input = inp([t]);
    const r = planAll(input, { keepExisting: true });
    expect(r.unplaced[t.id]).toBeGreaterThan(0);
    const opts = fitOptions(input, t, r.unplaced[t.id]);
    expect(opts[0]).toMatchObject({ id: "now", startNow: true, recommended: true });
    const s = startNowSession(input, t)!;
    expect(s.state).toBe("started");
    expect(s.end).toBeLessThanOrEqual(t.deadline);
  });

  test("no 'Do it now' when the time is blocked", () => {
    const late = new Date(2026, 10, 30, 22, 50).getTime();   // sleep at 23:00
    const t = T({ deadline: late + 120 * MIN, estimate: 30, type: "routine" });
    expect(startNowSession({ ...inp([t]), now: late }, t)).toBeNull();
  });

  test("re-planning the same input moves nothing (stability)", () => {
    const r1 = planAll(inp(many), { keepExisting: true });
    const r2 = planAll({ ...inp(many), sessions: r1.sessions }, { keepExisting: true });
    const moved = r2.sessions.filter((x) => isActive(x) && !r1.sessions.some((o) => o.start === x.start && o.taskId === x.taskId));
    expect(moved).toHaveLength(0);
  });

  test("the best Move never suggests the session's current time", () => {
    const r = planAll(inp(many), { keepExisting: true });
    const input = { ...inp(many), sessions: r.sessions };
    const s = r.sessions.filter(isActive)[0];
    expect(moveSlots(input, s.id).length).toBeGreaterThan(0);
    const best = bestMove(input, s.id);
    if (best) expect(best.start).not.toBe(s.start);
  });
});
