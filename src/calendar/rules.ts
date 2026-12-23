/*
  Which calendar events take the user's time, and how they become fixed blocks for the planner. Pure functions.

  Clear events (a normal timed meeting) are busy: no question. HALO asks only when an event is unclear:
  all day, "show as free", maybe, focus time, or 4 hours and longer. Until the user answers, all-day, free and
  focus-time events leave the time open and the others keep it free. Out of office is always busy.
*/
import { addDays, dayKey, MIN, minutesOfDay, startOfDay } from "../engine/time";
import type { Commitment } from "../engine/types";
import type { CalEvent, CalSettings, Choices, Later, Unclear } from "./types";

/** How long a timed event has to be before HALO checks it is really all busy. */
export const LONG_MIN = 4 * 60;
/** HALO asks about unclear events in the next two weeks only; later ones are asked about when they come closer. */
export const ASK_DAYS = 14;

/** Answers are remembered for the whole series of a repeating event. */
export const keyOf = (e: CalEvent) => e.seriesId ?? e.id;

export function unclearWhy(e: CalEvent): Unclear | null {
  if (e.kind === "outOfOffice" || e.kind === "birthday") return null;
  if (e.allDay) return "allDay";
  if (e.kind === "focusTime") return "focus";
  if (e.free) return "free";
  if (e.maybe) return "maybe";
  if ((e.end - e.start) / MIN >= LONG_MIN) return "long";
  return null;
}

/** What HALO does before the user answers: true = keep the time free. */
export function busyByDefault(e: CalEvent): boolean {
  if (e.kind === "outOfOffice") return true;
  if (e.kind === "birthday" || e.allDay || e.kind === "focusTime" || e.free) return false;
  return true;
}

/** Does this event keep its time free from HALO's plan? */
export function isBusy(e: CalEvent, choices: Choices): boolean {
  const ch = choices[keyOf(e)];
  return ch ? ch === "busy" : busyByDefault(e);
}

const used = (s: CalSettings) => new Set(s.calendars.filter((c) => c.use).map((c) => c.id));

/** Events on the calendars HALO plans around. */
export function eventsInUse(events: CalEvent[], s: CalSettings): CalEvent[] {
  if (!s.connected) return [];
  const on = used(s);
  return events.filter((e) => on.has(e.calId));
}

/**
 * The parts of an event on each day it touches, in minutes of that day (0–1440).
 * A meeting from 22:00 to 1:00 is 22:00–24:00 on one day and 0:00–1:00 on the next.
 */
export function daySlices(start: number, end: number): { date: string; start: number; end: number }[] {
  const out: { date: string; start: number; end: number }[] = [];
  for (let d = startOfDay(start); d < end; d = addDays(d, 1)) {
    const next = addDays(d, 1);
    const a = Math.max(start, d), b = Math.min(end, next);
    if (b <= a) continue;
    out.push({ date: dayKey(d), start: a === d ? 0 : minutesOfDay(a), end: b === next ? 1440 : minutesOfDay(b) });
  }
  return out.filter((x) => x.end > x.start);
}

/** The busy events as fixed blocks, one per day each event touches. */
export function calCommitments(events: CalEvent[], s: CalSettings, choices: Choices): Commitment[] {
  const out: Commitment[] = [];
  for (const e of eventsInUse(events, s)) {
    if (!isBusy(e, choices)) continue;
    for (const x of daySlices(e.start, e.end)) {
      out.push({ id: `cal:${e.id}:${x.date}`, title: e.title || "Busy", days: [], date: x.date, start: x.start, end: x.end, cal: e.id, ...(e.allDay ? { allDay: true } : {}) });
    }
  }
  return out;
}

/** Unclear events still waiting for the user's answer: one per series, soonest first, never ones already over. */
export function pendingEvents(events: CalEvent[], s: CalSettings, choices: Choices, later: Later, now: number): CalEvent[] {
  const until = addDays(now, ASK_DAYS);
  const seen = new Set<string>();
  return eventsInUse(events, s)
    .filter((e) => unclearWhy(e) && !choices[keyOf(e)] && e.end > now && e.start < until && !((later[keyOf(e)] ?? 0) > now))
    .sort((a, b) => a.start - b.start)
    .filter((e) => (seen.has(keyOf(e)) ? false : (seen.add(keyOf(e)), true)));
}

/**
 * Events shown above a day's timeline rather than on it: all-day events, and events HALO may plan over
 * (so the user still sees them and can change their mind). The day runs from `from` to `to` (its waking hours).
 */
export function stripEvents(events: CalEvent[], s: CalSettings, choices: Choices, from: number, to: number): { event: CalEvent; busy: boolean }[] {
  return eventsInUse(events, s)
    .filter((e) => e.start < to && e.end > from && (e.allDay || !isBusy(e, choices)))
    .sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.start - b.start)
    .map((event) => ({ event, busy: isBusy(event, choices) }));
}
