import { addDays, atMinutes } from "../../../engine/time";
import type { Session, Task } from "../../../engine/types";
import { dayTasks } from "../model";

const tue = new Date(2026, 11, 22).getTime(), wed = addDays(tue, 1);
const task = (id: string, dueDay: number, o: Partial<Task> = {}): Task => ({ id, title: id, source: "", deadline: atMinutes(dueDay, 1439), estimate: 60, effortSource: "words", type: "focus", createdAt: tue, doneMin: 0, ...o });
const ses = (taskId: string, day: number, at: number, len: number, state: Session["state"] = "planned"): Session => ({ id: `${taskId}${at}`, taskId, start: atMinutes(day, at), end: atMinutes(day, at + len), state, reason: "", more: [] });

test("a day lists its tasks once each, in time order, with their time and sessions added up", () => {
  const rows = dayTasks([task("slides", wed), task("call", addDays(tue, 3))], [ses("slides", tue, 1080, 45), ses("call", tue, 1020, 30), ses("slides", tue, 1140, 45), ses("slides", wed, 600, 60)], tue);
  expect(rows.map((r) => [r.task.id, r.at, r.minutes, r.sessions, r.done, r.due])).toEqual([
    ["call", atMinutes(tue, 1020), 30, 1, false, false], ["slides", atMinutes(tue, 1080), 90, 2, false, false],
  ]);
});

test("the time shown is the next session still to do; a task is done when all its sessions of that day are", () => {
  const t = task("slides", wed);
  expect(dayTasks([t], [ses("slides", tue, 540, 45, "done"), ses("slides", tue, 1080, 45)], tue)[0]).toMatchObject({ at: atMinutes(tue, 1080), done: false, minutes: 90 });
  expect(dayTasks([t], [ses("slides", tue, 540, 45, "done"), ses("slides", tue, 1080, 45, "part")], tue)[0]).toMatchObject({ at: atMinutes(tue, 540), done: true });
});

test("a task due that day is listed even with nothing planned then; moved sessions, finished tasks and tasks with no deadline are not", () => {
  const rows = dayTasks([task("due", tue), task("finished", tue, { done: true }), task("open", tue, { open: true }), task("moved", wed)], [ses("moved", tue, 600, 45, "moved")], tue);
  expect(rows.map((r) => [r.task.id, r.at, r.due])).toEqual([["due", null, true]]);
});
