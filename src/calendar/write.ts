/*
  What HALO puts in its own "HALO" calendar, and the smallest set of changes that brings that calendar in step
  with the plan. Pure. HALO owns these events: if the user moves or deletes one in Google, the next sync puts it
  back where the plan has it (the plan is changed in HALO).

  Each event carries its key in a private property: "d:<task>" for a deadline, "s:<session>" for a session.
*/
import { addDays, dayKey, minutesOfDay, MIN, startOfDay } from "../engine/time";
import type { Session, Task } from "../engine/types";
import { localDate, type GEvent } from "./normalize";
import type { ShowMode } from "./types";

/** How far ahead HALO writes: sessions for the next 60 days, deadlines for the next 90. */
export const WRITE_SESSION_DAYS = 60;
export const WRITE_DEADLINE_DAYS = 90;
/** At most this many changes in one sync, so a big re-plan never hits Google's limits; the rest go next time. */
export const MAX_OPS = 120;

type When = { date: string } | { dateTime: string };

/** One event HALO wants in its calendar. */
export interface Wanted { key: string; summary: string; start: When; end: When }

/** What HALO's calendar holds now (read back from Google). */
export interface Have { id: string; key?: string; summary: string; start: When; end: When }

export interface Ops { insert: Wanted[]; patch: { id: string; want: Wanted }[]; remove: string[] }

const iso = (ms: number) => new Date(ms).toISOString();

/** Deadline text, so the calendar reads "Due: Read chapter 4". */
export interface WriteText { due: (title: string) => string; done: (title: string) => string }

/** The events the plan should have in HALO's calendar, from the start of today. */
export function wanted(tasks: Task[], sessions: Session[], show: ShowMode, now: number, text: WriteText): Wanted[] {
  if (show === "off") return [];
  const today = startOfDay(now);
  const out: Wanted[] = [];
  const open = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) {
    // tasks with no deadline have only a planning window: nothing is due
    if (t.done || t.open || t.deadline < today || t.deadline > addDays(now, WRITE_DEADLINE_DAYS)) continue;
    // a deadline at the end of the day ("by Friday") is an all-day event; a time ("by 5 pm") is a short event at that time
    if (minutesOfDay(t.deadline) >= 23 * 60) {
      const day = startOfDay(t.deadline);
      out.push({ key: `d:${t.id}`, summary: text.due(t.title), start: { date: dayKey(day) }, end: { date: dayKey(addDays(day, 1)) } });
    } else {
      out.push({ key: `d:${t.id}`, summary: text.due(t.title), start: { dateTime: iso(t.deadline) }, end: { dateTime: iso(t.deadline + 15 * MIN) } });
    }
  }
  if (show === "sessions") {
    for (const s of sessions) {
      const t = open.get(s.taskId);
      if (!t || s.state === "moved" || s.start < today || s.start > addDays(now, WRITE_SESSION_DAYS)) continue;
      const done = s.state === "done" || s.state === "part";
      out.push({ key: `s:${s.id}`, summary: done ? text.done(t.title) : t.title, start: { dateTime: iso(s.start) }, end: { dateTime: iso(s.end) } });
    }
  }
  return out;
}

/** A time as one comparable value: the date for all-day events, the instant for timed ones (formats differ between apps). */
function norm(w: When | undefined): string {
  if (!w) return "";
  if ("date" in w) return `d${w.date}`;
  const t = Date.parse(w.dateTime);
  return Number.isFinite(t) ? `t${t}` : `?${w.dateTime}`;
}
const same = (a: { summary: string; start: When; end: When }, b: { summary: string; start: When; end: When }) =>
  a.summary === b.summary && norm(a.start) === norm(b.start) && norm(a.end) === norm(b.end);

/** HALO's calendar as read back from Google. Events the user added there by hand (no key) are left alone. */
export function haveFrom(list: GEvent[]): Have[] {
  return list
    .filter((g) => g.id && g.status !== "cancelled")
    .map((g) => ({
      id: g.id!, key: g.extendedProperties?.private?.halo, summary: g.summary ?? "",
      start: (g.start?.date ? { date: g.start.date } : { dateTime: g.start?.dateTime ?? "" }) as When,
      end: (g.end?.date ? { date: g.end.date } : { dateTime: g.end?.dateTime ?? "" }) as When,
    }));
}

/**
 * The changes that make `have` match `want`: new events added, changed ones updated (also ones the user moved in
 * Google), and ones the plan no longer has removed, duplicates too. Capped at MAX_OPS; the rest wait for the next sync.
 */
export function diffEvents(have: Have[], want: Wanted[], max = MAX_OPS): Ops {
  const wantBy = new Map(want.map((w) => [w.key, w]));
  const matched = new Set<string>();
  const ops: Ops = { insert: [], patch: [], remove: [] };
  for (const h of have) {
    if (!h.key) continue;
    const w = wantBy.get(h.key);
    if (!w || matched.has(h.key)) { ops.remove.push(h.id); continue; }
    matched.add(h.key);
    if (!same(h, w)) ops.patch.push({ id: h.id, want: w });
  }
  for (const w of want) if (!matched.has(w.key)) ops.insert.push(w);
  // removals first (they free the calendar), then what is soonest
  const soon = (w: Wanted) => ("date" in w.start ? localDate(w.start.date) : Date.parse(w.start.dateTime));
  ops.insert.sort((a, b) => soon(a) - soon(b));
  ops.patch.sort((a, b) => soon(a.want) - soon(b.want));
  let left = max;
  const take = <T,>(xs: T[]) => { const out = xs.slice(0, Math.max(0, left)); left -= out.length; return out; };
  return { remove: take(ops.remove), patch: take(ops.patch), insert: take(ops.insert) };
}

export const opCount = (o: Ops) => o.insert.length + o.patch.length + o.remove.length;
