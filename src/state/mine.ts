/*
  The user's own reminders ("Remind me to call the bank at 5 PM"). A reminder is not a task: it has a name and a time,
  takes no planned hours, never moves a session and is never at risk. Pure, so it is easy to test.
*/
import { fmtShort, MIN, minutesOfDay, relSession, relSessionLower, startOfDay, whole } from "../engine/time";
import type { Mine } from "../engine/types";

/** When it rings: a snooze first, otherwise its time minus how long before the user wants it. */
export const ringsAt = (r: Mine) => r.snoozed ?? r.at - r.lead * MIN;

/** How long before to offer, in minutes. */
export const LEADS = [0, 15, 60, 1440];
/** The ones that are still to come for this time. */
export const leadsFor = (at: number, now: number) => LEADS.filter((l) => at - l * MIN > now);

/** Somewhere to be ("Attend the seminar", "Maths exam"): a reminder at its start comes too late, so an hour before is offered first. */
const TO_BE_THERE = /^(?:attend|go to|join|meet|be at|catch|leave for)\b|\b(?:exam|quiz|viva|midterm|final|interview|presentation|meeting|appointment|party|wedding|class|lecture|seminar|flight|train|bus|match|concert|test)$/i;
export const usualLead = (title: string, at: number, now: number) => (TO_BE_THERE.test(title.trim()) && at - 60 * MIN > now ? 60 : 0);

/** "10 AM", "10:30 AM", "10:00" */
export const clockText = (ms: number) => whole(fmtShort(minutesOfDay(ms)));
/** "Tomorrow, 10 AM"; a line may break between the day and the time, nowhere else */
export const whenText = (ms: number, now: number) => `${whole(relSession(ms, now))}, ${clockText(ms)}`;
/** "tomorrow at 10 AM", for the middle of a sentence */
export const whenLower = (ms: number, now: number) => `${whole(relSessionLower(ms, now))} at ${clockText(ms)}`;

/** Open ones first, by time. A finished one stays until its day is over. */
export function kept(list: Mine[], now: number): Mine[] {
  return list.filter((r) => !r.done || r.at >= startOfDay(now)).sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.at - b.at);
}
