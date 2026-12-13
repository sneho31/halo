import { addDays, atMinutes, MIN } from "../../engine/time";
import type { Session, Task } from "../../engine/types";
import { accuracyWords, freshStartDay, weekReview } from "../review";

const mon = new Date(2026, 10, 30).getTime();
const at = (d: number, h: number) => atMinutes(addDays(mon, d), h * 60);
const task = (id: string, estimate: number, done = false, deadline = at(4, 23)): Task => ({ id, title: id, source: id, deadline, estimate, effortSource: "words", type: "focus", priority: "normal", createdAt: 0, doneMin: 0, done });
const ses = (id: string, taskId: string, d: number, h: number, len: number, state: Session["state"], extra: Partial<Session> = {}): Session => ({ id, taskId, start: at(d, h), end: at(d, h) + len * MIN, state, reason: "", more: [], ...extra });

test("running totals only: what was done, never what was missed", () => {
  const tasks = [task("a", 60, true), task("b", 60, true), task("c", 120), task("d", 60, false, at(9, 23))];
  const sessions = [
    ses("1", "a", 0, 9, 60, "done", { worked: 75, timed: 75 }),
    ses("2", "b", 2, 9, 60, "done", { worked: 90, timed: 90 }),
    ses("3", "c", 2, 14, 60, "part", { worked: 30 }),
    ses("4", "c", 3, 9, 60, "moved"),            // missed: not counted, not mentioned
    ses("5", "d", 8, 9, 60, "planned"),          // next week
  ];
  const r = weekReview(tasks, sessions, at(3, 12));
  expect(r.focused).toBe(75 + 90 + 30);
  expect(r.sessionsDone).toBe(3);
  expect(r.finished.map((t) => t.id)).toEqual(["a", "b"]);
  expect(r.busiest).toBe(addDays(mon, 2));
  expect(r.accuracy?.tasks).toBe(2);
  expect(r.accuracy!.ratio).toBeCloseTo((75 / 60 + 90 / 60) / 2);
  expect(accuracyWords(r.accuracy!.ratio)).toBe("longer");
  expect(r.next).toMatchObject({ sessions: 1, minutes: 60 });
  expect(r.next.due.map((t) => t.id)).toEqual(["d"]);
  expect(Object.keys(r)).not.toContain("missed");
});

test("fresh start on Mondays and on the 1st of a month", () => {
  expect(freshStartDay(at(0, 9))).toBe(true);                       // Monday 30 Nov
  expect(freshStartDay(at(1, 9))).toBe(true);                       // Tuesday 1 Dec
  expect(freshStartDay(at(2, 9))).toBe(false);
});
