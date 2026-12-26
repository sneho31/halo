import { BANNED } from "../../copy";
import { planAll } from "../../engine/planner";
import { addDays, atMinutes, dayKey } from "../../engine/time";
import type { PlanInput, Profile, Task } from "../../engine/types";
import { answered, askAboutPlan, askFirstStep, askOnNewDay, weekAsk, type AskId } from "../questions";

const mon = new Date(2026, 10, 30).getTime();
const now = atMinutes(mon, 9 * 60);
const ALL = ["sleep", "work", "chronotype", "dailyLimit", "restDays"];
const prof = (x: Partial<Profile> = {}): Profile => ({ wake: 420, sleep: 1380, workDays: [], workStart: 540, workEnd: 1020, dailyLimit: 240, restDays: [0], reservePct: 0.3, chronotype: null, assumed: ALL, ...x });
function plan(days: number, estimate: number, profile = prof(), startAt = now): PlanInput {
  const t: Task = { id: "t", title: "t", source: "", deadline: atMinutes(addDays(mon, days), 1439), estimate, effortSource: "words", type: "focus", createdAt: now, doneMin: 0 };
  const inp: PlanInput = { now: startAt, profile, commitments: [], overrides: {}, tasks: [t], sessions: [] };
  return { ...inp, sessions: planAll(inp, { keepExisting: false }).sessions };
}
const none = new Set<AskId>();

test("the daily limit is asked when a day first becomes full, and names the real day", () => {
  expect(askAboutPlan(plan(4, 60), "t", none)).toBeNull();
  const q = askAboutPlan(plan(1, 480), "t", none)!;
  expect(q).toMatchObject({ id: "dailyLimit", text: "Monday has 4 h planned. Is that too much?" });
  expect(q.options.map((o) => [o.label, o.patch?.dailyLimit])).toEqual([["Keep 4 h", undefined], ["Make it 3 h", 180], ["Make it 5 h", 300]]);
});

test("a day with 30 min left counts as full, and HALO states the real amount", () => {
  const t = plan(1, 60).tasks[0];
  const day = (min: number): PlanInput => ({ ...plan(1, 60), tasks: [t], sessions: [{ id: "a", taskId: "t", start: atMinutes(mon, 600), end: atMinutes(mon, 600 + min), state: "planned", reason: "", more: [] }] });
  expect(askAboutPlan(day(210), "t", none)!.text).toContain("Monday has 3 h 30 m");
  expect(askAboutPlan(day(195), "t", none)).toBeNull();
});

test("a day that is full only because it has no more free time is not about the limit", () => {
  const busy = prof({ workDays: [1, 2, 3, 4, 5], workStart: 480, workEnd: 1290 });
  expect(askAboutPlan(plan(1, 480, busy), "t", none)).toBeNull();
});

test("rest days are asked when work first lands on a weekend", () => {
  const sat = plan(5, 60, prof({ assumed: ["restDays"] }), atMinutes(addDays(mon, 5), 480));
  const q = askAboutPlan(sat, "t", none)!;
  expect(q.id).toBe("restDays");
  expect(q.options[1].patch).toEqual({ restDays: [0, 6] });
  expect(answered(q, q.options[1])).toContain("Saturday");
});

test("each question is asked once, and never about something already confirmed", () => {
  expect(askAboutPlan(plan(1, 480), "t", new Set<AskId>(["dailyLimit"]))).toBeNull();
  expect(askAboutPlan(plan(1, 480, prof({ assumed: [] })), "t", none)).toBeNull();
  expect(askOnNewDay(prof({ assumed: [] }), now, "2026-11-29", true, none)).toBeNull();
});

test("a new day confirms one guess, most important first; never on the first day", () => {
  expect(askOnNewDay(prof(), now, undefined, true, none)).toBeNull();
  expect(askOnNewDay(prof(), now, dayKey(mon), true, none)).toBeNull();      // same day
  expect(askOnNewDay(prof(), now, "2026-11-29", false, none)).toBeNull();    // nothing planned
  expect(askOnNewDay(prof(), now, "2026-11-29", true, none)).toMatchObject({ id: "sleep", text: "I guessed you sleep from 11:00\u00a0PM to 7:00\u00a0AM. Is that right?" });
  expect(askOnNewDay(prof(), now, "2026-11-29", true, new Set<AskId>(["sleep"]))!.id).toBe("work");
  expect(askOnNewDay(prof(), now, "2026-11-29", true, new Set<AskId>(["sleep", "work"]))!.id).toBe("chronotype");
  expect(askOnNewDay(prof(), now, "2026-11-29", true, new Set<AskId>(["sleep", "work", "chronotype"]))).toBeNull();
});

test("work is a real question, because it is never guessed: add the hours, or say there are none", () => {
  const q = askOnNewDay(prof(), now, "2026-11-29", true, new Set<AskId>(["sleep"]))!;
  expect(q).toMatchObject({ id: "work", text: "Do you have fixed work or study hours? I'll plan around them." });
  expect(q.options).toEqual([{ label: "Add my hours", open: "/fixed?title=Work" }, { label: "No fixed hours", confirms: true }]);
});

test("a late sleeper's day has not started yet at 1:00", () => {
  const owl = prof({ sleep: 150, wake: 690 });
  expect(askOnNewDay(owl, atMinutes(addDays(mon, 1), 60), dayKey(mon), true, none)).toBeNull();
  expect(askOnNewDay(owl, atMinutes(addDays(mon, 1), 700), dayKey(mon), true, none)).not.toBeNull();
});

test("\"Change it\" does not confirm anything; every other answer does", () => {
  const q = askOnNewDay(prof(), now, "2026-11-29", true, none)!;
  expect(q.options.map((o) => !!o.confirms)).toEqual([true, false]);
  expect(answered(q, q.options[1])).toBeNull();
  expect(answered(weekAsk(), weekAsk().options[0])).toBeNull();
});

test("the limit stays between 1 h and 10 h", () => {
  const q = askAboutPlan(plan(1, 480, prof({ dailyLimit: 60 })), "t", none)!;
  expect(q.options.map((o) => o.patch?.dailyLimit)).toEqual([undefined, 120]);
});

test("short, and no banned words", () => {
  const qs = [askAboutPlan(plan(1, 480), "t", none)!, ...(["sleep", "work", "chronotype"] as AskId[]).map((_, i, a) => askOnNewDay(prof(), now, "2026-11-29", true, new Set(a.slice(0, i)))!), weekAsk()];
  for (const q of qs) for (const s of [q.text, ...q.options.map((o) => o.label), ...q.options.map((o) => answered(q, o) ?? "")]) {
    for (const w of BANNED) expect(s.toLowerCase()).not.toMatch(new RegExp(`\\b${w}\\b`));
    for (const part of s.split(/[.?] /)) expect(part.split(" ").length).toBeLessThanOrEqual(15);
  }
});

describe("the first small step is a lesson, some time after adding", () => {
  const hour = 3_600_000;
  const task = (id: string, x: Partial<Task> = {}): Task => ({ id, title: `Task ${id}`, source: "", deadline: atMinutes(addDays(mon, 4), 1439), estimate: 120, effortSource: "words", type: "focus", createdAt: now - 2 * hour, doneMin: 0, ...x });
  const at = (taskId: string, h: number) => ({ id: `s${taskId}`, taskId, start: now + h * hour, end: now + (h + 1) * hour, state: "planned" as const, reason: "", more: [] });
  const about = (tasks: Task[], shown: string[] = []) => askFirstStep(tasks, tasks.map((t, i) => at(t.id, 5 - i)), now, shown)?.options[0].step?.taskId ?? null;

  test("for the task that starts soonest", () => {
    expect(about([task("a"), task("b")])).toBe("b");
    expect(askFirstStep([task("a")], [at("a", 1)], now, [])!.text).toBe('What\'s the first small step for "Task a"? It makes starting easier.');
  });
  test("not right after adding, not for a small job, one that has begun, or one that is done", () => {
    expect(about([task("a", { createdAt: now - 60_000 })])).toBeNull();
    expect(about([task("a", { estimate: 30 })])).toBeNull();
    expect(about([task("a", { doneMin: 25 })])).toBeNull();
    expect(about([task("a", { done: true })])).toBeNull();
  });
  test("two tasks at most, each once, and never after they wrote a step themselves", () => {
    expect(about([task("a"), task("b")], ["b"])).toBe("a");
    expect(about([task("a")], ["x", "y"])).toBeNull();
    expect(about([task("a"), task("b", { firstStep: "Open the file" })])).toBeNull();
  });
});
