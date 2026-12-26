/*
  Which reminders to schedule. Pure, so it is easy to test: the plan goes in, a list of
  notifications comes out. notify.ts hands the list to the phone.
*/
import * as copy from "../copy";
import { boundaries, type FocusRun } from "../engine/focusRun";
import { isActive } from "../engine/planner";
import { addDays, dayKey, dayOf, fmtDur, fmtTime, MIN, minutesOfDay } from "../engine/time";
import type { Mine, PlanInput, Profile } from "../engine/types";
import { ringsAt, whenText } from "./mine";

/** Minutes before a session that its reminder comes. */
export const LEAD_MIN = 10;
/** Only the next few days are scheduled; every change schedules them again, so they never go stale. */
export const WINDOW_DAYS = 3;
/** Never more than this many at once (iOS keeps at most 64). */
export const MAX_REMINDERS = 50;

export interface Reminder {
  id: string;
  at: number;
  kind: "session" | "checkin" | "focus" | "mine";
  title: string;
  body: string;
  sessionId?: string;
  taskId?: string;
  mineId?: string;
}

export interface ReminderPrefs {
  sessions: boolean;
  checkin: boolean;
  /** minutes of the day */
  checkinAt: number;
  /** the day the check-in was last done or skipped */
  checkedIn: string | null;
  /** "In 15 min": one session reminded again later */
  snooze?: { sessionId: string; at: number } | null;
  /** minutes before a session (default LEAD_MIN) */
  lead?: number;
  /** "first": only the first session of each day */
  scope?: "all" | "first";
  /** a running focus timer: its breaks and end are announced, and session reminders wait until it ends */
  focus?: { run: FocusRun; title: string } | null;
  /** the reminders the user set */
  mine?: Mine[];
}

/** Quiet hours are the user's own night: nothing arrives between bedtime and waking up. */
export function asleep(ms: number, p: Pick<Profile, "sleep" | "wake">): boolean {
  const m = minutesOfDay(ms);
  return p.sleep > p.wake ? m >= p.sleep || m < p.wake : m >= p.sleep && m < p.wake;
}

export function planReminders(input: PlanInput, now: number, prefs: ReminderPrefs): Reminder[] {
  const { profile } = input;
  const until = now + WINDOW_DAYS * 1440 * MIN;
  const tasks = new Map(input.tasks.map((t) => [t.id, t]));
  const out: Reminder[] = [];

  if (prefs.sessions) {
    // "first of the day": only the earliest planned session each day gets a reminder
    const firsts = new Set<string>();
    if (prefs.scope === "first") {
      const seen = new Set<number>();
      for (const s of [...input.sessions].filter((x) => x.state === "planned").sort((a, b) => a.start - b.start)) {
        const d = dayOf(s.start, profile);
        if (!seen.has(d)) { seen.add(d); firsts.add(s.id); }
      }
    }
    for (const s of input.sessions) {
      const t = tasks.get(s.taskId);
      if (!t || t.done || s.state !== "planned") continue;
      if (prefs.scope === "first" && !firsts.has(s.id) && prefs.snooze?.sessionId !== s.id) continue;
      const snoozed = prefs.snooze?.sessionId === s.id && prefs.snooze.at > now;
      const at = snoozed ? prefs.snooze!.at : s.start - (prefs.lead ?? LEAD_MIN) * MIN;
      if (at <= now || at > until || asleep(at, profile)) continue;
      out.push({
        id: `s-${s.id}`, at, kind: "session", sessionId: s.id, taskId: t.id,
        title: copy.remind.sessionTitle(fmtTime(s.start), t.title, fmtDur((s.end - s.start) / MIN)),
        body: t.firstStep ? copy.remind.firstStep(t.firstStep) : copy.remind.tapStart,
      });
    }
  }

  if (prefs.checkin) {
    const today = dayOf(now, profile);
    for (let i = 0; i <= WINDOW_DAYS; i++) {
      const day = addDays(today, i);
      if (prefs.checkedIn === dayKey(day)) continue;
      // a check-in time before waking up belongs to the end of this day, after midnight
      const at = day + (prefs.checkinAt + (prefs.checkinAt < profile.wake ? 1440 : 0)) * MIN;
      if (at <= now || at > until || asleep(at, profile)) continue;
      // only on days with sessions to ask about
      const has = input.sessions.some((s) => (isActive(s) || s.state === "done" || s.state === "part") && s.start < at && dayOf(s.start, profile) === day);
      if (!has) continue;
      out.push({ id: `c-${dayKey(day)}`, at, kind: "checkin", title: copy.checkIn.title, body: copy.checkIn.card });
    }
  }

  if (prefs.focus) {
    const marks = boundaries(prefs.focus.run, now);
    const end = marks.find((b) => b.kind === "end")?.at ?? now;
    // "Reminders are paused while you focus"
    for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === "session" && out[i].at < end) out.splice(i, 1);
    const { title } = prefs.focus;
    for (const b of marks) {
      const n = b.kind === "end" ? copy.focus.noteEnd(title) : b.kind === "focus" ? copy.focus.noteFocus(b.round, title) : copy.focus.noteBreak(b.min, title);
      out.push({ id: `f-${Math.round(b.at)}`, at: Math.round(b.at), kind: "focus", sessionId: prefs.focus.run.sessionId, ...n });
    }
  }

  // the user's own come at the time they picked: at night too, during focus too, and weeks ahead, as HALO may not be opened before
  const mine = (prefs.mine ?? []).filter((r) => !r.done && ringsAt(r) > now).sort((a, b) => ringsAt(a) - ringsAt(b)).slice(0, MAX_REMINDERS)
    .map((r): Reminder => ({ id: `m-${r.id}`, at: ringsAt(r), kind: "mine", mineId: r.id, title: r.title, body: r.at > ringsAt(r) ? whenText(r.at, ringsAt(r)) : copy.mine.note }));
  return [...mine, ...out.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS - mine.length)].sort((a, b) => a.at - b.at);
}
