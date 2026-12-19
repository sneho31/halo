/*
  Questions HALO asks by itself, at the moment they first matter (UX principles O2 and O4). Pure rules, no UI.
  Each is asked once. An answer confirms the value; a value nobody confirmed stays "assumed" in You.
*/
import * as copy from "../copy";
import { dayCapacity } from "../engine/planner";
import { dayKey, dayOf, fmtClock, fmtDur, MIN, WD_LONG, weekday } from "../engine/time";
import type { PlanInput, Profile } from "../engine/types";

export type AskId = "week" | "dailyLimit" | "restDays" | "sleep" | "work" | "chronotype" | "reminders";

export interface Option {
  label: string;
  /** what the answer changes; nothing = the assumed value is right */
  patch?: Partial<Profile>;
  /** the answer confirms the value, so it is no longer "assumed" */
  confirms?: boolean;
  /** where the button goes */
  open?: "/week" | "/you" | "/review?week=last";
  /** reminder settings the answer changes */
  remind?: { lead?: number; scope?: "all" | "first"; off?: boolean };
}
export interface Ask { id: AskId; text: string; options: Option[] }

const MIN_LIMIT = 60, MAX_LIMIT = 600;
/** A day counts as full when less than this is left: sessions rarely add up to the limit exactly. */
const NEAR = 45;

/** After "Plan it": the daily limit when a day first becomes full, rest days when work first lands on a weekend. */
export function askAfterAdd(inp: PlanInput, taskId: string, asked: ReadonlySet<AskId>): Ask | null {
  const p = inp.profile;
  const mine = inp.sessions.filter((s) => s.taskId === taskId && s.state === "planned" && s.start >= inp.now).sort((a, b) => a.start - b.start);
  const days = [...new Set(mine.map((s) => dayOf(s.start, p)))];

  if (p.assumed.includes("dailyLimit") && !asked.has("dailyLimit")) {
    const load = (day: number) => inp.sessions.filter((s) => s.state !== "moved" && dayOf(s.start, p) === day).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
    // full because of the limit itself, not because the day has no more free time
    const full = days.find((d) => dayCapacity(d, inp).capacity === p.dailyLimit && load(d) > p.dailyLimit - NEAR);
    if (full != null) {
      const less = Math.max(MIN_LIMIT, p.dailyLimit - 60), more = Math.min(MAX_LIMIT, p.dailyLimit + 60);
      const options: Option[] = [{ label: copy.ask.keep(fmtDur(p.dailyLimit)), confirms: true }];
      if (less < p.dailyLimit) options.push({ label: copy.ask.makeIt(fmtDur(less)), patch: { dailyLimit: less }, confirms: true });
      if (more > p.dailyLimit) options.push({ label: copy.ask.makeIt(fmtDur(more)), patch: { dailyLimit: more }, confirms: true });
      return { id: "dailyLimit", text: copy.ask.limit(fmtDur(load(full)), WD_LONG[weekday(full)]), options };
    }
  }

  if (p.assumed.includes("restDays") && !asked.has("restDays")) {
    const d = days.find((x) => [0, 6].includes(weekday(x)) && !p.restDays.includes(weekday(x)));
    if (d != null) {
      const name = WD_LONG[weekday(d)];
      return { id: "restDays", text: copy.ask.rest(name), options: [
        { label: copy.ask.planOn(name), confirms: true },
        { label: copy.ask.restOn(name), patch: { restDays: [...p.restDays, weekday(d)] }, confirms: true },
      ] };
    }
  }
  return null;
}

/** At the start of a later day: confirm one guess in passing. Never on the first day, and never more than one a day. */
export function askOnNewDay(p: Profile, now: number, lastDay: string | undefined, hasTasks: boolean, asked: ReadonlySet<AskId>): Ask | null {
  if (!hasTasks || !lastDay || lastDay === dayKey(dayOf(now, p))) return null;
  const open = (id: AskId) => p.assumed.includes(id) && !asked.has(id);
  const right: Option[] = [{ label: copy.ask.keepIt, confirms: true }, { label: copy.ask.changeIt, open: "/you" }];
  if (open("sleep")) return { id: "sleep", text: copy.ask.sleep(fmtClock(p.sleep), fmtClock(p.wake)), options: right };
  if (open("work")) return { id: "work", text: p.workDays.length ? copy.ask.work(fmtClock(p.workStart), fmtClock(p.workEnd)) : copy.ask.noWork, options: right };
  if (open("chronotype")) {
    return { id: "chronotype", text: copy.ask.best, options: [
      { label: copy.ask.morning, patch: { chronotype: "morning" }, confirms: true },
      { label: copy.ask.between, patch: { chronotype: "intermediate" }, confirms: true },
      { label: copy.ask.evening, patch: { chronotype: "evening" }, confirms: true },
    ] };
  }
  return null;
}

export const weekAsk = (): Ask => ({ id: "week", text: copy.halo.newWeek, options: [{ label: copy.halo.lookAtWeek, open: "/week" }, { label: copy.review.seeLast, open: "/review?week=last" }, { label: copy.halo.notNow }] });

/** What HALO says after an answer. */
/** The reminders aren't helping (4.12): earlier, fewer, or off. Asked kindly, about the reminders, never the person. */
export const remindAsk = (): Ask => ({
  id: "reminders", text: copy.remind.notHelping,
  options: [
    { label: copy.remind.earlier, remind: { lead: 15 } },
    { label: copy.remind.fewer, remind: { scope: "first" } },
    { label: copy.remind.keepThem },
    { label: copy.remind.turnOff, remind: { off: true } },
  ],
});

export function answered(ask: Ask, o: Option): string | null {
  if (ask.id === "week" || o.open) return null;
  if (ask.id === "reminders") return o.remind?.off ? copy.remind.offNow : o.remind?.lead ? copy.remind.earlierNow : o.remind?.scope ? copy.remind.fewerNow : copy.ask.thanks;
  if (ask.id === "dailyLimit") return o.patch?.dailyLimit ? copy.ask.limitSet(fmtDur(o.patch.dailyLimit)) : copy.ask.thanks;
  if (ask.id === "restDays" && o.patch) return copy.ask.restSet(WD_LONG[o.patch.restDays!.at(-1)!]);
  return copy.ask.thanks;
}
