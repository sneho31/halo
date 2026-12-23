/*
  The weekly review (task 4.11, Blueprint W10, UX principle R8): running totals a bad day can't reset. Time focused,
  tasks finished, how estimates went, the busiest days, and what's coming. Never a count of missed tasks, never streaks.
  Pure, so it is easy to test.
*/
import { isActive } from "../engine/planner";
import { addDays, MIN, mondayOf, planDay } from "../engine/time";
import type { Session, Task } from "../engine/types";

export interface WeekReview {
  from: number;
  /** minutes worked: done sessions count fully, part done ones by what was worked */
  focused: number;
  sessionsDone: number;
  finished: Task[];
  /** real time ÷ estimate over the tasks the focus timer measured this week; null when too few */
  accuracy: { ratio: number; tasks: number } | null;
  days: { day: number; minutes: number }[];
  busiest: number | null;
  /** the 7 days after this week */
  next: { sessions: number; minutes: number; due: Task[] };
}

const worked = (s: Session) => s.worked ?? (s.end - s.start) / MIN;

export function weekReview(tasks: Task[], sessions: Session[], weekStart: number): WeekReview {
  const from = mondayOf(planDay(weekStart));
  const to = addDays(from, 7);
  const inWeek = (ms: number) => planDay(ms) >= from && planDay(ms) < to;
  const done = sessions.filter((s) => (s.state === "done" || s.state === "part") && inWeek(s.start));
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => ({
    day, minutes: done.filter((s) => planDay(s.start) === day).reduce((a, s) => a + worked(s), 0),
  }));
  const top = [...days].sort((a, b) => b.minutes - a.minutes)[0];
  // a task counts as finished this week when its last worked session was this week
  const finished = tasks.filter((t) => t.done && done.some((s) => s.taskId === t.id));
  const measured = finished.map((t) => {
    const mine = sessions.filter((s) => s.taskId === t.id && (s.state === "done" || s.state === "part"));
    const timed = mine.reduce((a, s) => a + (s.timed ?? 0), 0);
    const all = mine.reduce((a, s) => a + worked(s), 0);
    return timed > 0 && timed >= all / 2 && t.estimate > 0 ? all / t.estimate : null;
  }).filter((r): r is number => r != null);
  const coming = sessions.filter((s) => isActive(s) && planDay(s.start) >= to && planDay(s.start) < addDays(to, 7));
  return {
    from,
    focused: done.reduce((a, s) => a + worked(s), 0),
    sessionsDone: done.length,
    finished,
    accuracy: measured.length >= 2 ? { ratio: measured.reduce((a, b) => a + b, 0) / measured.length, tasks: measured.length } : null,
    days,
    busiest: top && top.minutes > 0 ? top.day : null,
    next: {
      sessions: coming.length,
      minutes: coming.reduce((a, s) => a + (s.end - s.start) / MIN, 0),
      due: tasks.filter((t) => !t.done && !t.open && t.deadline > to && t.deadline <= addDays(to, 7)).sort((a, b) => a.deadline - b.deadline),
    },
  };
}

/** How the estimates went, in words about the tasks, never the person (R14). */
export function accuracyWords(ratio: number): "about" | "longer" | "shorter" {
  return ratio > 1.15 ? "longer" : ratio < 0.85 ? "shorter" : "about";
}

/** A fresh start: Monday morning, and also the 1st of the month (W10 step 1). */
export function freshStartDay(now: number): boolean {
  const d = new Date(planDay(now));
  return d.getDay() === 1 || d.getDate() === 1;
}
