/* What the task page shows, worked out from the plan. Pure functions, no UI. */
import { isActive } from "../../engine/planner";
import { addDays, MIN, planDay, weekday } from "../../engine/time";
import type { Session, Task } from "../../engine/types";

export const lenMin = (x: Session) => (x.end - x.start) / MIN;
export const isDone = (x: Session) => x.state === "done" || x.state === "part";

/** A task's sessions in time order. */
export const sessionsOf = (sessions: Session[], id: string) =>
  sessions.filter((x) => x.taskId === id && x.state !== "moved").sort((a, b) => a.start - b.start);

export interface Col { day: number; done: number; planned: number; spare: boolean; rest: boolean; due: boolean }

/** One column per day up to the deadline (at most the last 10 days before it). */
export function columns(t: Task, all: Session[], now: number, restDays: number[]): Col[] {
  const today = planDay(now);
  const first = Math.min(today, ...all.map((x) => planDay(x.start)));
  const last = planDay(t.deadline - 1);
  const lastWork = Math.max(today, ...all.filter(isActive).map((x) => planDay(x.start)));
  const out: Col[] = [];
  for (let d = Math.max(first, addDays(last, -9)); d <= last; d = addDays(d, 1)) {
    const mine = all.filter((x) => planDay(x.start) === d);
    const done = mine.filter(isDone).reduce((n, x) => n + lenMin(x), 0);
    const planned = mine.filter(isActive).reduce((n, x) => n + lenMin(x), 0);
    const rest = restDays.includes(weekday(d));
    out.push({ day: d, done, planned, rest, due: d === last, spare: !t.done && d > lastWork && !rest && done + planned === 0 });
  }
  return out;
}

export function byDay(all: Session[]): { day: number; list: Session[] }[] {
  const out: { day: number; list: Session[] }[] = [];
  for (const x of all) {
    const day = planDay(x.start);
    const g = out.find((y) => y.day === day);
    if (g) g.list.push(x); else out.push({ day, list: [x] });
  }
  return out;
}
