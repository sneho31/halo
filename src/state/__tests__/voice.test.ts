import * as copy from "../../copy";
import { atMinutes, addDays } from "../../engine/time";
import type { Session, Task } from "../../engine/types";
import { weekAsk } from "../questions";
import { addedMsg, emptyToday, firstView, newWeek, placeOn, route, sessionDoneMsg, showFor, type HaloMsg } from "../voice";

const undo = { tasks: [], sessions: [] };
const m = (kind: HaloMsg["kind"], extra: Partial<HaloMsg> = {}): HaloMsg => ({ text: "x", state: "quiet", kind, ...extra });
const mon = new Date(2026, 10, 30).getTime();
const now = atMinutes(mon, 9 * 60);
const task = (days: number, extra: Partial<Task> = {}): Task => ({ id: "t", title: "Client proposal", source: "", deadline: atMinutes(addDays(mon, days), 1439), estimate: 60, effortSource: "words", type: "focus", priority: "normal", createdAt: now, doneMin: 0, ...extra });
const ses = (id: string, day: number, taskId = "t"): Session => ({ id, taskId, start: atMinutes(addDays(mon, day), 1080), end: atMinutes(addDays(mon, day), 1140), state: "planned", reason: "", more: [] });

test("Chatty: HALO speaks; plain notes use the bar", () => {
  expect(route(m("chat"), "chatty")).toBe("bubble");
  expect(route(m("change"), "chatty")).toBe("bubble");
  expect(route(m("system"), "chatty")).toBe("snack");
});

test("Quiet: only plan changes, but a message with Undo is never hidden", () => {
  expect(route(m("chat"), "quiet")).toBe("none");
  expect(route(m("chat", { undo }), "quiet")).toBe("snack");
  expect(route(m("change"), "quiet")).toBe("bubble");
});

test("Off: no mascot, the same information as plain text, no questions", () => {
  for (const kind of ["chat", "change", "system"] as const) expect(route(m(kind), "off")).toBe("snack");
  expect(route(m("chat", { ask: weekAsk() }), "off")).toBe("none");
});

test("never over typing or a sheet; on a task page only what is needed", () => {
  for (const path of ["/add", "/demo", "/gemma", "/welcome", "/"]) for (const kind of ["chat", "change", "system"] as const)
    expect(placeOn(path, m(kind, { undo }), "chatty")).toBe("none");
  expect(placeOn("/task/1", m("chat"), "chatty")).toBe("none");
  expect(placeOn("/task/1", m("chat", { undo }), "chatty")).toBe("snack");
  expect(placeOn("/task/1", m("system"), "chatty")).toBe("snack");
  for (const path of ["/today", "/week", "/tasks", "/you"]) expect(placeOn(path, m("chat"), "chatty")).toBe("bubble");
});

test("one message per visit: a second friendly note waits as the dot", () => {
  expect(firstView(m("chat"), false)).toBe("shown");
  expect(firstView(m("chat"), true)).toBe("unread");
  expect(firstView(m("chat", { undo }), true)).toBe("shown");
  expect(firstView(m("change"), true)).toBe("shown");
});

test("a message with Undo stays longer; a question stays until it is answered", () => {
  expect(showFor(m("chat", { undo }), "bubble")!).toBeGreaterThan(showFor(m("chat"), "bubble")!);
  expect(showFor(m("chat", { ask: weekAsk() }), "bubble")).toBeNull();
});

test("the new-week question: Monday morning, once, and only with something planned", () => {
  const key = newWeek(now, undefined, true)!;
  expect(key).not.toBeNull();
  expect(newWeek(now, key, true)).toBeNull();
  expect(newWeek(now, undefined, false)).toBeNull();
  expect(newWeek(atMinutes(mon, 12 * 60), undefined, true)).toBeNull();
  expect(newWeek(addDays(now, 8), undefined, true)).toBeNull();           // an ordinary Tuesday
  expect(newWeek(addDays(now, 1), undefined, true)).not.toBeNull();       // Tuesday 1 December: the 1st of the month is a fresh start too
  expect(newWeek(addDays(now, 7), key, true)).not.toBeNull();
});

test("after adding, HALO states what the plan really holds", () => {
  const list = [ses("a", 0), ses("b", 1), ses("c", 1), ses("z", 1, "other")];
  expect(addedMsg(task(4), list, 0, 0, now)).toMatchObject({ text: 'Done. I planned 3 sessions for "Client proposal" over 2 days before Friday.', kind: "chat", state: "happy" });
  expect(addedMsg(task(0), [ses("a", 0)], 0, 0, now).text).toBe('Done. I planned 1 session for "Client proposal" before tonight ends.');
  expect(addedMsg(task(9), [ses("a", 0)], 0, 0, now).text).toContain("before the deadline");   // "Wednesday" would be ambiguous
});

test("moves and shortfalls are plan changes, so Quiet still shows them", () => {
  const moved = addedMsg(task(1), [ses("a", 0)], 0, 2, now, undo);
  expect(moved).toMatchObject({ kind: "change", undo });
  expect(moved.text).toContain("I moved 2 later-due sessions");
  const part = addedMsg(task(1), [ses("a", 0)], 45, 0, now);
  expect(part).toMatchObject({ kind: "change", state: "explaining" });
  expect(part.text).toContain("45 m");
  // nothing planned at all: don't say "I planned what fits" (found on the phone, 9 Dec)
  const none = addedMsg(task(1), [], 45, 0, now);
  expect(none).toMatchObject({ kind: "change", state: "explaining" });
  expect(none.text).toContain("Nothing fits");
});

test("after a session: what is left, with Undo", () => {
  expect(sessionDoneMsg(task(1, { doneMin: 15 }), undo)).toMatchObject({ kind: "chat", undo });
  expect(sessionDoneMsg(task(1, { doneMin: 15 }), undo).text).toMatch(/^Nice\. .* left for/);
  expect(sessionDoneMsg(task(1, { doneMin: 500 }), undo).text).not.toContain("0 m");
});

test("empty Today shows the right message", () => {
  expect(emptyToday(false)).toBe(copy.empty.today.hero);
  expect(emptyToday(true)).toBe(copy.today.allPlanned);
});

test("no banned words in anything HALO builds, and no sentence longer than about 15 words", () => {
  const all = [addedMsg(task(4), [ses("a", 0), ses("b", 1)], 0, 2, now), addedMsg(task(4), [], 30, 1, now), sessionDoneMsg(task(1), undo), sessionDoneMsg(task(1, { doneMin: 500 }), undo)].map((x) => x.text);
  for (const t of all) {
    for (const w of copy.BANNED) expect(t.toLowerCase()).not.toMatch(new RegExp(`\\b${w}\\b`));
    for (const sentence of t.split(". ")) expect(sentence.split(" ").length).toBeLessThanOrEqual(16);
  }
});
