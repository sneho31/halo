/*
  When HALO speaks, and where. Pure rules, no UI (UX principles M4, M6, M7, M13).
  chat   = a friendly note            → bubble (Chatty)
  change = explains a plan change     → bubble (Chatty and Quiet)
  system = a plain note ("Deleted …") → the bar at the bottom, no face
*/
import * as copy from "../copy";
import { freshStartDay } from "./review";
import type { Voice } from "../db/repo";
import { corrected, isActive } from "../engine/planner";
import { dayKey, planDay, minutesOfDay, sameDay, startOfDay, addDays, weekday, WD_LONG, fmtDur } from "../engine/time";
import type { Session, Task } from "../engine/types";
import type { HaloState } from "../mascot/types";
import type { Ask } from "./questions";
import type { Feel } from "../ui/feel";
import type { Snapshot } from "./taskActions";

export interface HaloMsg { text: string; state: HaloState; kind: "chat" | "change" | "system"; undo?: Snapshot; ask?: Ask; feel?: Feel }
/** shown = on screen now, unread = it went away by itself (a dot on the face), seen = the user closed it */
export type HaloView = "shown" | "unread" | "seen";
export type Place = "bubble" | "snack" | "none";

export const BUBBLE_MS = 6000, SNACK_MS = 5000, UNDO_MS = 8000;
/** An undo older than this is no longer offered when the message is opened again. */
export const UNDO_FRESH_MS = 10 * 60_000;

export function route(m: HaloMsg, voice: Voice): Place {
  if (voice === "off") return m.ask ? "none" : "snack";   // a question needs HALO; information is always given
  if (m.kind === "system") return "snack";
  if (voice === "quiet" && m.kind === "chat") return m.undo ? "snack" : "none";   // a message with Undo is never hidden
  return "bubble";
}

const MAIN = ["/today", "/week", "/tasks", "/you"];

/** Where the message shows on this page. Never over typing or a sheet: there it waits. */
export function placeOn(path: string, m: HaloMsg, voice: Voice): Place {
  const r = route(m, voice);
  if (MAIN.includes(path)) return r;
  if (path.startsWith("/task/")) return r === "snack" || (r === "bubble" && m.undo) ? "snack" : "none";
  return "none";
}

/** One message per visit to a screen: a second friendly note waits as the dot. Changes and Undo always show. */
export const firstView = (m: HaloMsg, spokeThisVisit: boolean): HaloView =>
  spokeThisVisit && m.kind === "chat" && !m.undo ? "unread" : "shown";

export const showFor = (m: HaloMsg, place: Place): number | null =>
  m.ask && place === "bubble" ? null : m.undo ? UNDO_MS : place === "snack" ? SNACK_MS : BUBBLE_MS;

/** A fresh start's question: Monday morning or the 1st of the month, once that day, only when there is something planned. */
export function newWeek(now: number, lastAsked: string | undefined, hasTasks: boolean): string | null {
  const monday = dayKey(planDay(now));
  // Monday mornings, and the 1st of the month: natural fresh starts (W10, R12)
  if (!hasTasks || !freshStartDay(now) || minutesOfDay(now) >= 12 * 60 || lastAsked === monday) return null;
  return monday;
}

export const quote = (title = "task") => `"${title.length > 34 ? `${title.slice(0, 32).trimEnd()}…` : title}"`;

/** What HALO says after "Plan it". Facts come from the plan itself (M5). */
export function addedMsg(t: Task, sessions: Session[], unplaced: number, moved: number, now: number, undo?: Snapshot): HaloMsg {
  const mine = sessions.filter((s) => s.taskId === t.id && isActive(s));
  const days = new Set(mine.map((s) => dayKey(planDay(s.start)))).size;
  const end = t.deadline - 1;
  const due = sameDay(end, now) ? copy.halo.tonight : sameDay(end, addDays(startOfDay(now), 1)) ? copy.halo.endOfTomorrow
    : end < addDays(startOfDay(now), 7) ? WD_LONG[weekday(end)] : copy.halo.theDeadline;
  const room = moved ? ` ${copy.halo.madeRoom(moved)}` : "";
  if (unplaced > 0 && !mine.length) return { text: copy.halo.noneFits(quote(t.title)) + room, state: "explaining", kind: "change", feel: "warn", undo };
  if (unplaced > 0) return { text: copy.halo.partPlanned(quote(t.title), fmtDur(unplaced)) + room, state: "explaining", kind: "change", feel: "warn", undo };
  return { text: copy.halo.planned(mine.length, quote(t.title), days, due) + room, state: moved ? "explaining" : "happy", kind: moved ? "change" : "chat", feel: "planned", undo };
}

/** What HALO says after a session is marked done. */
export function sessionDoneMsg(t: Task, undo: Snapshot): HaloMsg {
  const left = Math.max(0, corrected(t) - t.doneMin);
  return { text: left > 0 ? copy.halo.left(fmtDur(left), quote(t.title)) : copy.halo.nothingLeft(quote(t.title)), state: "happy", kind: "chat", feel: "done", undo };
}

/** The line on an empty Today: the first one teaches, the later one is calm. */
export const emptyToday = (hasTasks: boolean): string => (hasTasks ? copy.today.allPlanned : copy.empty.today.hero);
