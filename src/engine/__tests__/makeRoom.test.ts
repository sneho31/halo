import { fitOptions, makeRoom, planAll } from "../planner";
import { addDays, atMinutes } from "../time";
import type { PlanInput, Session, Task } from "../types";

const mon = new Date(2026, 10, 30).getTime();
const tue = addDays(mon, 1);
const task = (id: string, estimate: number, dueIn: number): Task => ({
  id, title: id, source: "", deadline: atMinutes(addDays(mon, dueIn), 1439), estimate, effortSource: "words",
  type: "routine", createdAt: mon, doneMin: 0,
});
const at = (taskId: string, start: number, len: number, pinned = false): Session =>
  ({ id: `${taskId}-1`, taskId, start: atMinutes(tue, start), end: atMinutes(tue, start + len), state: "planned", reason: "", more: [], ...(pinned ? { pinned } : {}) });

test("a session whose move turned out not to be needed goes back", () => {
  // Tuesday is full (2 h). "Small" is due last, so it is tried first, but 30 min is not enough room;
  // once "Big" gives way there is room without moving "Small" at all.
  const inp: PlanInput = {
    now: atMinutes(mon, 23 * 60), commitments: [], overrides: {},
    profile: { wake: 7 * 60, sleep: 23 * 60, workDays: [], workStart: 540, workEnd: 1020, dailyLimit: 120, restDays: [], reservePct: 0.2, chronotype: null, assumed: [] },
    tasks: [task("Fixed", 30, 4), task("Big", 60, 5), task("Small", 30, 6), task("New", 60, 1)],
    sessions: [at("Fixed", 10 * 60, 30, true), at("Big", 14 * 60, 60), at("Small", 21 * 60, 30)],
  };
  expect(planAll(inp, { keepExisting: true }).unplaced.New).toBe(60);
  const room = makeRoom(inp, "New")!;
  expect(room.unplaced).toBe(0);
  expect(room.moved.map((m) => m.oldId)).toEqual(["Big-1"]);
  expect(room.sessions).toContainEqual(inp.sessions[2]);
});

test("the way that moves other work says whose sessions, that they stay in time, and lists each move", () => {
  const inp: PlanInput = {
    now: atMinutes(mon, 23 * 60), commitments: [], overrides: {},
    profile: { wake: 7 * 60, sleep: 23 * 60, workDays: [], workStart: 540, workEnd: 1020, dailyLimit: 120, restDays: [], reservePct: 0.2, chronotype: null, assumed: [] },
    tasks: [task("Essay", 60, 5), task("Slides", 60, 6), task("New", 90, 1)],
    sessions: [at("Essay", 10 * 60, 60), at("Slides", 14 * 60, 60)],
  };
  const way = fitOptions(inp, inp.tasks[2], 90).find((o) => o.id === "room")!;
  expect(way.title).toBe("Move 2 sessions to make room");
  expect(way.cost).toBe("From Essay and Slides. Still before their deadlines.");
  expect(way.moves!.map((m) => [m.title, m.from])).toEqual([["Essay", inp.sessions[0].start], ["Slides", inp.sessions[1].start]]);
  expect(way.moves!.every((m) => m.to! >= addDays(tue, 1))).toBe(true);
});
