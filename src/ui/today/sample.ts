/*
  Sample day for building the Today screen (task 1.9). Replaced by the real database in task 2.3.
  The clock is fixed at 19:05 today so the screen always shows a session in progress.
*/
import { DEFAULT_PROFILE } from "../../db/repo";
import { atMinutes, MIN, startOfDay } from "../../engine/time";
import type { PlanInput, Session, Task } from "../../engine/types";

export function sampleDay(real = Date.now()): PlanInput {
  const day = startOfDay(real);
  const at = (h: number, m = 0) => atMinutes(day, h * 60 + m);
  const now = at(19, 5);
  const task = (id: string, title: string, type: Task["type"], estimate: number, dueInDays: number): Task => ({
    id, title, source: title, deadline: day + (dueInDays + 1) * 24 * 60 * MIN - MIN, estimate, effortSource: "words",
    type, priority: "normal", createdAt: day, doneMin: 0,
  });
  const tasks = [
    task("emails", "Reply to client emails", "routine", 30, 0),
    task("proposal", "Client proposal", "focus", 300, 4),
    task("reading", "Read chapter 4", "learning", 120, 3),
  ];
  const ses = (id: string, taskId: string, h1: number, m1: number, h2: number, m2: number, state: Session["state"], reason: string): Session =>
    ({ id, taskId, start: at(h1, m1), end: at(h2, m2), state, reason, more: [] });
  const sessions = [
    ses("s1", "emails", 17, 45, 18, 15, "done", "Your next free time after work."),
    ses("s2", "proposal", 18, 30, 19, 30, "started", "Spread over 4 days so no day goes over 4 h."),
    ses("s3", "proposal", 19, 45, 20, 30, "planned", "Session 2 today, after a 15-minute break."),
    ses("s4", "reading", 21, 0, 21, 40, "planned", "Learning works best in shorter sessions."),
  ];
  return {
    now,
    profile: { ...DEFAULT_PROFILE, workDays: [0, 1, 2, 3, 4, 5, 6] },
    commitments: [{ id: "run", title: "Morning run", days: [0, 1, 2, 3, 4, 5, 6], start: 7 * 60 + 30, end: 8 * 60 + 15 }],
    tasks, sessions, overrides: {},
  };
}
