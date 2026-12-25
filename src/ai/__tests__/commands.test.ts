import { addDays, startOfDay, weekday } from "../../engine/time";
import type { Task } from "../../engine/types";
import { parseCommand } from "../commands";

const now = new Date(2026, 11, 1, 10).getTime();   // Tuesday
const today = startOfDay(now);
const next = (wd: number) => addDays(today, ((wd - weekday(today) + 7) % 7) || 7);
const task = (id: string, title: string): Task => ({ id, title, source: title, deadline: addDays(now, 5), estimate: 120, effortSource: "words", type: "focus", createdAt: 0, doneMin: 0 });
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

test("'Move … to' is about the deadline; a part of the day, a session, or 'do' and 'put' are about when to work", () => {
  const m = cmd("Move the client report to Monday");
  expect(m).toMatchObject({ kind: "due", day: next(1), min: null });
  expect(m?.kind === "due" && m.matches.map((t) => t.id)).toEqual(["r"]);
  expect(cmd("do the reading tonight instead")).toMatchObject({ kind: "move", day: today, part: "evening" });
  expect(cmd("push the slides to tomorrow")).toMatchObject({ kind: "due", day: addDays(today, 1) });
  expect(cmd("Move tax papers to Friday 5pm")).toMatchObject({ kind: "due", day: next(5), min: 17 * 60 });
  expect(cmd("move the slides session to Monday")).toMatchObject({ kind: "move", day: next(1), part: null });
  expect(cmd("put tax papers on Monday")).toMatchObject({ kind: "move", day: next(1) });
  expect(cmd("reschedule tax papers for friday morning")).toMatchObject({ kind: "move", day: next(5), part: "morning" });
  // two reports: HALO asks which one
  const two = cmd("move the report to Monday");
  expect(two?.kind === "due" && two.matches.map((t) => t.id).sort()).toEqual(["r", "r2"]);
  // nothing matches: no task found
  const none = cmd("move the essay to Monday");
  expect(none?.kind === "due" && none.matches).toEqual([]);
});

test("normal tasks stay tasks", () => {
  for (const s of ["Study for the exam by Monday, 3 hours", "Plan the surprise party for Rafi by Friday", "Call the dentist on Monday",
    "Write the report by Friday about 5 hours", "Buy a birthday present by Saturday", "Pay the electricity bill tomorrow", "Gym every Tuesday 18:00 to 19:00"]) {
    expect([s, cmd(s)]).toEqual([s, null]);
  }
});

test("the deadline itself: the day, and the time when one is said", () => {
  const cases: [string, string, number, number | null][] = [
    ["Change the deadline of the client report to Monday", "r", next(1), null],
    ["move the deadline for tax papers to Friday 5pm", "t", next(5), 17 * 60],
    ["Extend the lab report's deadline to 10 dec", "r2", startOfDay(new Date(2026, 11, 10).getTime()), null],
    ["push chapter 4 due date to tomorrow", "g", addDays(today, 1), null],
    ["The client report is now due Saturday", "r", next(6), null],
  ];
  for (const [s, id, day, min] of cases) { const m = cmd(s); expect([s, m?.kind, m?.kind === "due" && [m.matches.map((x) => x.id), m.day, m.min]]).toEqual([s, "due", [[id], day, min]]); }
  // still a new task
  expect(cmd("Client report is due Friday")).toBeNull();
});

test("short names are found, and a name said in full beats a longer one", () => {
  const list = [task("a", "AI CT"), task("m", "AI MCQ CT"), task("b", "পরীক্ষা"), ...TASKS];
  const hits = (s: string) => { const c = parseCommand(s, now, list); return c && "matches" in c ? c.matches.map((t) => t.id) : null; };
  expect(hits("move AI CT to Saturday")).toEqual(["a"]);
  expect(hits("move the AI MCQ CT to Saturday")).toEqual(["m"]);
  expect(hits("move the CT to Saturday")).toEqual(["a", "m"]);
  expect(hits("move পরীক্ষা to Saturday")).toEqual(["b"]);
  expect(hits("move chapter 4 to Saturday")).toEqual(["g"]);
});
