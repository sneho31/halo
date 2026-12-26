/* What the Week tab lists for one day. Pure functions, no UI, so they are easy to test. */
import { MIN, planDay } from "../../engine/time";
import type { Session, Task } from "../../engine/types";

/** A task with time planned on that day, or one that is simply due then. */
export interface DayTask {
  task: Task;
  /** the first session of that day still to do (or the first one, when all are done); null = nothing planned, only due */
  at: number | null;
  minutes: number;
  sessions: number;
  /** every session of that day is done */
  done: boolean;
  /** its deadline is that day */
  due: boolean;
}

const over = (s: Session) => s.state === "done" || s.state === "part";

/** The tasks of one day in time order: what is planned then, and what is due then. */
export function dayTasks(tasks: Task[], sessions: Session[], day: number): DayTask[] {
  const out: DayTask[] = [];
  for (const task of tasks) {
    const list = sessions.filter((s) => s.taskId === task.id && s.state !== "moved" && planDay(s.start) === day).sort((a, b) => a.start - b.start);
    const due = !task.done && !task.open && planDay(task.deadline - 1) === day;
    if (!list.length && !due) continue;
    out.push({
      task, due, at: list.length ? (list.find((s) => !over(s)) ?? list[0]).start : null, sessions: list.length,
      minutes: list.reduce((n, s) => n + (s.end - s.start) / MIN, 0), done: list.length > 0 && list.every(over),
    });
  }
  return out.sort((a, b) => (a.at ?? a.task.deadline) - (b.at ?? b.task.deadline));
}
