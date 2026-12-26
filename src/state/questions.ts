/*
  Questions HALO asks by itself, at the moment they first matter. Pure rules, no UI.
  Each is asked once. An answer confirms the value; a value nobody confirmed stays "assumed" in You.
*/
import * as copy from "../copy";
import { laterNight, type Booking } from "../engine/dayClash";
import { dayCapacity } from "../engine/planner";
import { dayKey, dayOf, fmtClock, fmtDur, MIN, WD_LONG, weekday } from "../engine/time";
import type { PlanInput, Profile, Session, Task } from "../engine/types";
import { STEP_PROMPT_MIN, suggestFirstStep } from "../ai/firstStep";
import { quote } from "./voice";

export type AskId = "week" | "dailyLimit" | "restDays" | "sleep" | "work" | "chronotype" | "reminders" | "firstStep";

export interface Option {
  label: string;
  /** what the answer changes; nothing = the assumed value is right */
  patch?: Partial<Profile>;
  /** the answer confirms the value, so it is no longer "assumed" */
  confirms?: boolean;
  /** where the button goes */
  open?: "/week" | "/you" | "/fixed?title=Work" | "/review?week=last" | `/task/${string}`;
  /** a first step the answer gives a task */
  step?: { taskId: string; text: string };
  /** reminder settings the answer changes */
  remind?: { scope?: "all" | "first"; off?: boolean };
}
export interface Ask { id: AskId; text: string; options: Option[] }

const MIN_LIMIT = 60, MAX_LIMIT = 600;
/** A day counts as full when less than this is left: sessions rarely add up to the limit exactly. */
const NEAR = 45;

/** What the plan for a task makes worth asking: the daily limit when a day first becomes full, rest days when work first lands on a weekend. */
export function askAboutPlan(inp: PlanInput, taskId: string, asked: ReadonlySet<AskId>): Ask | null {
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
  if (open("sleep")) return { id: "sleep", text: copy.ask.sleep(fmtClock(p.sleep), fmtClock(p.wake)), options: [{ label: copy.ask.keepIt, confirms: true }, { label: copy.ask.changeIt, open: "/you" }] };
  // work is never guessed, so this one really is a question
  if (open("work")) return { id: "work", text: copy.ask.work, options: [{ label: copy.ask.addWork, open: "/fixed?title=Work" }, { label: copy.ask.noWork, confirms: true }] };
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

/** "Move bedtime to 1:00 AM", or the whole night when HALO only guessed it. */
export const laterLabel = (p: Pick<Profile, "wake">, night: { sleep: number; wake: number }) =>
  copy.you.laterNight(fmtClock(night.sleep), night.wake === p.wake ? null : fmtClock(night.wake));

/** A fixed time was said that runs into the night: does bedtime move for it, or do both stay as they are? */
export function askLaterNight(p: Profile, all: Booking[], id: string): Ask | null {
  const x = all.find((b) => b.id === id), night = x ? laterNight(p, all, x) : null;
  return night && { id: "sleep", text: copy.ask.pastBed(x!.title, fmtClock(p.sleep)), options: [{ label: laterLabel(p, night), patch: night, confirms: true }, { label: copy.ask.leaveIt }] };
}

/**
 * The reminders aren't helping. About the reminders, never the person. With every session reminded, HALO
 * switches to the first of each day by itself and says so, with a way back; when even that goes unused, it asks
 * about turning them off.
 */
export const remindAsk = (scope: "all" | "first"): Ask => ({
  id: "reminders", text: scope === "all" ? copy.remind.switched : copy.remind.notHelping,
  options: scope === "all"
    ? [{ label: copy.add.ok }, { label: copy.remind.keepAll, remind: { scope: "all" } }]
    : [{ label: copy.remind.keepThem }, { label: copy.remind.turnOff, remind: { off: true } }],
});

/** How long after adding a task HALO may ask something about it: "Plan it" itself is only answered with where the task went. */
export const LATER = 60 * MIN;
/** For how many tasks he shows what a first step is. */
const STEP_LESSONS = 2;

/**
 * Some time after adding: the first small step for a bigger task that hasn't begun, the one that starts soonest, with a
 * ready-made step to take. It only teaches: for the first two tasks, and never once the user has written a step.
 */
export function askFirstStep(tasks: Task[], sessions: Session[], now: number, shown: readonly string[]): Ask | null {
  if (shown.length >= STEP_LESSONS || tasks.some((t) => t.firstStep)) return null;
  const next = sessions.filter((x) => x.state === "planned" && x.start > now).sort((x, y) => x.start - y.start);
  const fits = (t: Task) => !t.done && !t.doneMin && t.estimate >= STEP_PROMPT_MIN && now - t.createdAt >= LATER && !shown.includes(t.id);
  const t = next.map((x) => tasks.find((k) => k.id === x.taskId)).find((k) => k && fits(k));
  if (!t) return null;
  const step = suggestFirstStep(t.title, t.type);
  return { id: "firstStep", text: copy.add.stepAsk(quote(t.title)), options: [
    { label: step, step: { taskId: t.id, text: step } },
    { label: copy.add.ownStep, open: `/task/${t.id}` },
    { label: copy.add.notNow },
  ] };
}

/** What HALO says after an answer. */
export function answered(ask: Ask, o: Option): string | null {
  if (ask.id === "firstStep") return o.step ? copy.add.stepSet : null;
  if (ask.id === "week" || o.open) return null;
  if (ask.id === "sleep" && o.patch) return copy.ask.nightSet(fmtClock(o.patch.sleep!), fmtClock(o.patch.wake!));
  if (ask.id === "sleep" && !o.confirms) return null;
  if (ask.id === "reminders") return o.remind?.off ? copy.remind.offNow : o.remind?.scope ? copy.remind.allNow : null;
  if (ask.id === "dailyLimit") return o.patch?.dailyLimit ? copy.ask.limitSet(fmtDur(o.patch.dailyLimit)) : copy.ask.thanks;
  if (ask.id === "restDays" && o.patch) return copy.ask.restSet(WD_LONG[o.patch.restDays!.at(-1)!]);
  return copy.ask.thanks;
}
