import { addDays, startOfDay, weekday } from "../../engine/time";
import type { Task } from "../../engine/types";
import { parseCommand } from "../commands";

const now = new Date(2026, 11, 1, 10).getTime();   // Tuesday
const today = startOfDay(now);
const next = (wd: number) => addDays(today, ((wd - weekday(today) + 7) % 7) || 7);
const task = (id: string, title: string): Task => ({ id, title, source: title, deadline: addDays(now, 5), estimate: 120, effortSource: "words", type: "focus", priority: "normal", createdAt: 0, doneMin: 0 });
const TASKS = [task("r", "Client report"), task("s", "Slides for the design review"), task("g", "Read chapter 4"), task("r2", "Lab report"), task("t", "Tax papers")];
const cmd = (s: string) => parseCommand(s, now, TASKS);

test("day changes: busy time, whole day or part of it", () => {
  const cases: [string, number, string, string, boolean][] = [
    ["I can't work on Sunday", next(0), "day", "Day off", false],
    ["can't work tomorrow, use my next free day", addDays(today, 1), "day", "Day off", true],
    ["I'm going on a date on Sunday evening", next(0), "evening", "Date", false],
    ["Field trip on Monday", next(1), "day", "Field trip", false],
    ["I have a wedding on Saturday", next(6), "day", "Wedding", false],
    ["I'm busy Friday afternoon", next(5), "afternoon", "Day off", false],
    ["no work tonight", today, "evening", "Day off", false],
    ["I'm sick today", today, "day", "Sick day", false],
    ["I'm travelling on Thursday", next(4), "day", "Away", false],
    ["family dinner tomorrow evening", addDays(today, 1), "evening", "Family dinner", false],
  ];
  for (const [s, day, part, title, free] of cases) expect([s, cmd(s)]).toEqual([s, { kind: "block", day, part, title, useNextFree: free }]);
});

test("moves: the task the words point to, and where to", () => {
  const m = cmd("Move the client report to Monday");
  expect(m).toMatchObject({ kind: "move", day: next(1), part: null });
  expect(m?.kind === "move" && m.matches.map((t) => t.id)).toEqual(["r"]);
  expect(cmd("do the reading tonight instead")).toMatchObject({ kind: "move", day: today, part: "evening" });
  expect(cmd("push the slides to tomorrow")).toMatchObject({ kind: "move", day: addDays(today, 1) });
  expect(cmd("reschedule tax papers for friday morning")).toMatchObject({ kind: "move", day: next(5), part: "morning" });
  // two reports: HALO asks which one
  const two = cmd("move the report to Monday");
  expect(two?.kind === "move" && two.matches.map((t) => t.id).sort()).toEqual(["r", "r2"]);
  // nothing matches: no task found
  const none = cmd("move the essay to Monday");
  expect(none?.kind === "move" && none.matches).toEqual([]);
});

test("normal tasks stay tasks", () => {
  for (const s of ["Study for the exam by Monday, 3 hours", "Plan the surprise party for Rafi by Friday", "Call the dentist on Monday",
    "Write the report by Friday about 5 hours", "Buy a birthday present by Saturday", "Pay the electricity bill tomorrow", "Gym every Tuesday 18:00 to 19:00"]) {
    expect([s, cmd(s)]).toEqual([s, null]);
  }
});
