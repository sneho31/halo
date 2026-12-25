/*
  Applying plan commands. A day change becomes a one-off busy time (and, if asked, the
  next rest day becomes a working day once). A move puts the task's next session at a free time on the day asked
  for, pinned. Every function here has a preview that writes nothing, so the user sees what will happen first.
*/
import type { Part } from "../ai/commands";
import { getOverrides, loadPlanInput, setOverrides } from "../db/repo";
import type { HaloDb } from "../db/types";
import { busyIntervalsFor, dayCapacity, diffPlans, FREEZE_MIN, isActive, moveSlots, ownHoursFirst, ownShort, planAll, unpinInside, type Slot } from "../engine/planner";
import { addDays, dayKey, MIN, minutesOfDay, startOfDay, weekday } from "../engine/time";
import type { Commitment, Move, PlanInput, Session } from "../engine/types";
import { addCommitment, moveSessionTo, newCommitmentId, type AddResult } from "./service";

/** The hours a part of the day covers, as minutes of the day. */
export const PART_HOURS: Record<Part, [number, number]> = { day: [0, 1440], morning: [0, 12 * 60], afternoon: [12 * 60, 17 * 60], evening: [17 * 60, 1440] };

export function blockOf(title: string, day: number, part: Part): Commitment {
  const [start, end] = PART_HOURS[part];
  return { id: newCommitmentId(), title, days: [], date: dayKey(day), start, end };
}

/** The next rest day after `day` (within two weeks), to work on once instead. */
export function nextRestDay(input: PlanInput, day: number): number | null {
  for (let i = 1; i <= 14; i++) {
    const d = addDays(day, i);
    if (input.profile.restDays.includes(weekday(d)) && !(input.overrides[dayKey(d)] > 0)) return d;
  }
  return null;
}

export interface BlockPreview { moves: Move[]; restDay: number | null; unplaced: number }

/** What a busy time would move, before anything is saved. */
export function previewBlock(input: PlanInput, c: Commitment, useNextFree: boolean): BlockPreview {
  const day = startOfDay(new Date(c.date + "T12:00").getTime());
  const rest = useNextFree ? nextRestDay(input, day) : null;
  const overrides = rest != null ? { ...input.overrides, [dayKey(rest)]: input.profile.dailyLimit } : input.overrides;
  const busy = busyIntervalsFor(c, input.now);
  const next = { ...input, overrides, commitments: [...input.commitments, c], sessions: unpinInside(input.sessions, busy) };
  const r = ownHoursFirst(next, planAll(next, { keepExisting: true }));
  return { moves: diffPlans(input.sessions.filter((s) => !r.gone.has(s.id)), r.sessions, input.tasks, input.now, busy), restDay: rest, unplaced: input.tasks.reduce((a, t) => a + (t.done || t.open ? 0 : ownShort(t, r.sessions)), 0) };
}

/** Make the time busy (the user already saw the preview, so it's applied). */
export function applyBlock(db: HaloDb, c: Commitment, useNextFree: boolean, now: number): AddResult & { restDay: number | null } {
  const input = loadPlanInput(db, now);
  const rest = useNextFree ? nextRestDay(input, startOfDay(new Date(c.date + "T12:00").getTime())) : null;
  if (rest != null) setOverrides(db, { ...getOverrides(db), [dayKey(rest)]: input.profile.dailyLimit });
  return { ...addCommitment(db, c, now), restDay: rest };
}

/** The session a move command is about: the task's next one that hasn't started and isn't in the next hour. */
export function sessionToMove(input: PlanInput, taskId: string): Session | null {
  const soon = input.now + FREEZE_MIN * MIN;
  return input.sessions.filter((s) => s.taskId === taskId && s.state === "planned" && s.start >= soon).sort((a, b) => a.start - b.start)[0] ?? null;
}

export type MovePlan =
  | { ok: true; session: Session; to: Slot; longer?: number }
  | { ok: false; session: Session | null; /** the first day after with room */ other: Slot | null; /** a time that fits if that day is made longer */ longer: { slot: Slot; cap: number } | null; reason: "none" | "full" | "late" };

/** Where a move command would put the session: the first free time on that day (and in that part of it). */
export function planMove(input: PlanInput, taskId: string, day: number, part: Part | null): MovePlan {
  const s = sessionToMove(input, taskId);
  if (!s) return { ok: false, session: null, other: null, longer: null, reason: "none" };
  const days = moveSlots(input, s.id);
  const [h0, h1] = PART_HOURS[part ?? "day"];
  const inPart = (sl: Slot) => { const m = minutesOfDay(sl.start); return m >= h0 && m < h1; };
  const that = days.find((d) => d.day === day);
  if (!that) return { ok: false, session: s, other: null, longer: null, reason: "late" };   // after the deadline (or already over)
  const fit = that.slots.find((sl) => !sl.over && inPart(sl));
  if (fit) return { ok: true, session: s, to: fit };
  const over = that.slots.find((sl) => inPart(sl));
  const other = days.filter((d) => d.day > day).flatMap((d) => d.slots).find((sl) => !sl.over) ?? null;
  const len = (s.end - s.start) / MIN;
  return { ok: false, session: s, other, longer: over ? { slot: over, cap: that.load + len } : null, reason: "full" };
}

/** Do the move; `longer`: make that day hold this much first (the user chose "make it longer"). */
export function applyMove(db: HaloDb, sessionId: string, start: number, now: number, longer?: { day: number; cap: number }): Session | undefined {
  if (longer) {
    const o = getOverrides(db);
    setOverrides(db, { ...o, [dayKey(longer.day)]: Math.max(o[dayKey(longer.day)] ?? 0, longer.cap) });
  }
  return moveSessionTo(db, sessionId, start, now);
}

/** Planned minutes on a day, and what it can hold: for "Monday is full (4 h of 4 h)". */
export function dayLoad(input: PlanInput, day: number): { load: number; cap: number } {
  const load = input.sessions.filter((s) => isActive(s) && dayKey(s.start) === dayKey(day)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
  return { load, cap: dayCapacity(day, input).capacity };
}
