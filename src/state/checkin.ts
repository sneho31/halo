/* When the evening check-in card shows on Today. Pure, so it is easy to test. */
import { corrected, isActive } from "../engine/planner";
import { addDays, dayKey, dayOf, minutesOfDay, MIN } from "../engine/time";
import type { PlanInput, Session, Task } from "../engine/types";
import { toCheck } from "./service";

/** From 90 minutes before the check-in time, once a day, and only when there is something to ask about. */
export function checkInDue(input: PlanInput, now: number, checkinAt: number, checkedIn: string | null): boolean {
  const today = dayOf(now, input.profile);
  if (checkedIn === dayKey(today)) return false;
  // minutes since this day began; after midnight a late sleeper's evening goes on
  const since = (now - today) / MIN;
  const from = checkinAt - 90 + (checkinAt < input.profile.wake ? 1440 : 0);
  return since >= from && since < 1440 + input.profile.sleep && toCheck(input, now).length > 0 && minutesOfDay(now) >= 0;
}

/** One task in the check-in: today's sessions of it, and which part of the task they were. */
export interface CheckCard {
  task: Task;
  sessions: Session[];
  /** minutes planned today */
  planned: number;
  start: number;
  end: number;
  /** today's sessions are numbers from–to of all the task's sessions; of = 1 when the task is all today */
  from: number;
  to: number;
  of: number;
  /** the task's total time, with its margin */
  total: number;
  /** percent done before today, and where the plan expected it to be tonight */
  before: number;
  expected: number;
  /** minutes still planned apart from the sessions asked about (later tonight and after) */
  later: number;
}

export function checkInCards(input: PlanInput, now: number): CheckCard[] {
  const today = toCheck(input, now);
  const out: CheckCard[] = [];
  for (const task of input.tasks) {
    const mine = today.filter((s) => s.taskId === task.id);
    if (!mine.length) continue;
    const all = input.sessions.filter((s) => s.taskId === task.id && s.state !== "moved").sort((a, b) => a.start - b.start);
    const idx = mine.map((s) => all.findIndex((x) => x.id === s.id) + 1);
    out.push({
      task, sessions: mine, planned: mine.reduce((a, s) => a + (s.end - s.start) / MIN, 0),
      start: mine[0].start, end: mine[mine.length - 1].end,
      from: Math.min(...idx), to: Math.max(...idx), of: all.length,
      ...progressOf(task, mine, input.sessions, now, input),
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

const pctOf = (m: number, total: number) => Math.min(100, Math.max(0, Math.round(((m / total) * 100) / 5) * 5));

function progressOf(task: Task, today: Session[], all: Session[], now: number, input: PlanInput) {
  const total = corrected(task);
  const planned = today.reduce((a, s) => a + (s.end - s.start) / MIN, 0);
  // everything still planned that this check-in isn't about: later tonight (maybe running now) and the days after
  const asked = new Set(today.map((s) => s.id));
  const later = all.filter((s) => s.taskId === task.id && isActive(s) && !asked.has(s.id)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
  return { total, later, before: pctOf(task.doneMin, total), expected: pctOf(task.doneMin + planned, total) };
}

/** What an answer changes, in minutes: more (+) or less (−) to plan after today than is planned now. */
/**
 * The last stretch: "90 % done" usually isn't (research/reports/HALO margins and progress check-in.md, R3). An answer
 * from 75 % up to 95 % is planned as if it were 10 points lower. A design default; the next check-in gives time back.
 */
export const planAs = (pct: number) => (pct >= 75 && pct < 100 ? pct - 10 : pct);

export function checkChange(k: CheckCard, pct: number): number {
  if (pct >= 100) return -k.later;
  const owed = k.total - Math.round((k.total * planAs(pct)) / 100);
  return Math.round((owed - k.later) / 15) * 15;
}
