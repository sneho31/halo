/*
  Demo data: a busy, realistic week, added through the same "Plan it" path a user takes.
  Fixed times, tasks of every type and size, and a little history (yesterday's work and a finished
  task), so every screen has something to show. Used for screenshots and the live demo.
*/
import { parseTask } from "../ai/ruleParser";
import { listSessions, listTasks, savePlan, saveTask, setMeta } from "../db/repo";
import type { HaloDb } from "../db/types";
import { addDays, atMinutes, MIN, startOfDay } from "../engine/time";
import type { Session, Task } from "../engine/types";
import { addCommitment, addTask, commitmentFromParsed, taskFromParsed } from "./service";

/** Demo tools open from a long press on Today's mascot: in development, and in preview builds made with EXPO_PUBLIC_DEMO=1
    (eas.json "preview"), so a demo phone can show any situation. Production builds hide them. */
export const DEMO_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_DEMO === "1";

export const DEMO_LINES = [
  "Gym every Tuesday and Thursday 7:00 to 8:00",
  "Spanish class every Monday and Wednesday 18:00 to 19:30",
  "Team meeting tomorrow 14:00 to 15:00",
  "Pay the electricity bill today, 15 minutes",
  "Call the bank tomorrow, 30 minutes",
  "Slides for the design review by Thursday, 3 hours",
  "Client proposal by Friday, about 5 hours",
  "Read chapter 4 by Saturday, 2 hours",
  "Practice guitar by Sunday, 2 hours",
  "Weekly groceries by Sunday, 45 minutes",
  "Tax documents by Monday, 4 hours",
  "Plan mom's birthday dinner by Tuesday, 1 hour",
];

/** Work already done before today: one finished task, and an hour on the proposal. */
function history(db: HaloDb, now: number): void {
  const y = addDays(startOfDay(now), -1);
  const at = (h: number, m = 0) => atMinutes(y, h * 60 + m);
  const done = (id: string, taskId: string, from: number, min: number): Session =>
    ({ id, taskId, start: from, end: from + min * MIN, state: "done", worked: min, reason: "Done yesterday.", more: [] });
  const books: Task = { id: "demo-books", title: "Return library books", source: "Return library books yesterday, 30 minutes", deadline: at(23, 59),
    estimate: 30, effortSource: "words", type: "routine", createdAt: addDays(y, -1), doneMin: 30, done: true };
  saveTask(db, books, now);
  const proposal = listTasks(db).find((t) => t.title === "Client proposal");
  const past = [done("demo-s1", books.id, at(17, 30), 30)];
  if (proposal) {
    past.push(done("demo-s2", proposal.id, at(20), 60));
  }
  savePlan(db, { sessions: [...listSessions(db), ...past] }, now);
}

/** Plan these sentences through "Plan it", as a user would. Tests use this with their own fixed lines. */
export function seedLines(db: HaloDb, now: number, lines: readonly string[], adjust: (t: Task) => Task = (t) => t): void {
  for (const text of lines) {
    const p = parseTask(text, now);
    const t = taskFromParsed(p, text, now);
    if (t) addTask(db, adjust(t), now);
    else {
      const c = commitmentFromParsed(p);
      if (c) addCommitment(db, c, now);
    }
  }
}

/** Add the demo week once (skipped if there are tasks already). */
export function seedDemo(db: HaloDb, now: number): void {
  if (listTasks(db).length) return;
  // an hour of the proposal was done yesterday, so only the rest is planned
  seedLines(db, now, DEMO_LINES, (t) => (t.title === "Client proposal" ? { ...t, doneMin: 60 } : t));
  history(db, now);
  setMeta(db, "demoData", "1");   // made-up data is never backed up
}
