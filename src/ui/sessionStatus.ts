/* What is said about a session in the session list, and which one to read out first. Pure, so it is easy to test. */
import * as copy from "../copy";
import { fmtDur, MIN } from "../engine/time";
import type { Session } from "../engine/types";

export const isRunning = (s: Session, now: number) => s.state === "started" || (s.state === "planned" && s.start <= now && s.end > now);

/** The session to read out first: the one running, else the next one, else the last. */
export function focusOf(list: Session[], now: number): number {
  const run = list.findIndex((s) => isRunning(s, now));
  if (run >= 0) return run;
  const next = list.findIndex((s) => s.state === "planned" && s.start > now);
  return next >= 0 ? next : list.length - 1;
}

export function status(s: Session, now: number): { text: string; tone: "done" | "now" | "plan" } {
  if (s.state === "done") return { text: copy.strip.done, tone: "done" };
  if (s.state === "part") return { text: copy.strip.part, tone: "done" };
  if (isRunning(s, now)) return { text: s.end > now ? copy.strip.left(fmtDur(Math.ceil((s.end - now) / MIN))) : copy.strip.running, tone: "now" };
  if (s.end <= now) return { text: copy.strip.unmarked, tone: "plan" };
  const mins = Math.ceil((s.start - now) / MIN);
  return { text: mins <= 180 ? copy.strip.in(fmtDur(mins)) : copy.strip.planned, tone: "plan" };
}
