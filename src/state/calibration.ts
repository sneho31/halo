/*
  Effort calibration (task 4.2, Blueprint S7). When a task timed with the focus timer is finished, the time it
  really took is compared with the estimate. After 5 such tasks of a type, their average replaces the default
  margin for new tasks of that type. Limited to 0.6–2.5, so one odd task can't distort it.
*/
import { getMeta, setMeta } from "../db/repo";
import type { HaloDb } from "../db/types";
import type { Session, Task, TaskType } from "../engine/types";

export const CAL_MIN_TASKS = 5;
export const CAL_KEEP = 10;
export const CAL_LO = 0.6, CAL_HI = 2.5;

export type CalBook = Partial<Record<TaskType, { id: string; r: number }[]>>;

/** Real time ÷ estimate for a finished task, or null when the timer didn't measure most of it. */
export function taskRatio(t: Task, sessions: Session[]): number | null {
  if (!t.done || t.estimate <= 0) return null;
  const mine = sessions.filter((s) => s.taskId === t.id && (s.state === "done" || s.state === "part"));
  const worked = mine.reduce((a, s) => a + (s.worked ?? 0), 0);
  const timed = mine.reduce((a, s) => a + (s.timed ?? 0), 0);
  if (worked <= 0 || timed < worked / 2) return null;
  return worked / t.estimate;
}

/** The learned factor for a type: the rolling average of its last tasks, once there are enough. */
export function learnedFactor(book: CalBook, type: TaskType): number | null {
  const list = book[type] ?? [];
  if (list.length < CAL_MIN_TASKS) return null;
  const last = list.slice(-CAL_KEEP);
  const avg = last.reduce((a, x) => a + x.r, 0) / last.length;
  return Math.round(Math.min(CAL_HI, Math.max(CAL_LO, avg)) * 100) / 100;
}

/** Add a finished task to the book (once per task). */
export function addToBook(book: CalBook, t: Task, ratio: number): CalBook {
  const list = (book[t.type] ?? []).filter((x) => x.id !== t.id);
  return { ...book, [t.type]: [...list, { id: t.id, r: ratio }].slice(-CAL_KEEP) };
}

/** How many finished tasks the timer measured, across all types. */
export const timedCount = (book: CalBook): number => Object.values(book).reduce((a, l) => a + (l?.length ?? 0), 0);

export const readBook = (db: HaloDb): CalBook => {
  try { return JSON.parse(getMeta(db, "calibration") ?? "{}") as CalBook; } catch { return {}; }
};

/** Called when a task is finished: learn from it if the timer measured it. */
export function learnFrom(db: HaloDb, t: Task, sessions: Session[]): void {
  const r = taskRatio(t, sessions);
  if (r == null) return;
  setMeta(db, "calibration", JSON.stringify(addToBook(readBook(db), t, r)));
}
