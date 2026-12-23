/*
  HALO's log (5.13): everything HALO said about the plan in the last 7 days, newest last. Saved in app_meta "haloLog"
  as JSON. Questions are left out (they ask, they don't change anything); the moves behind a message come from the
  change sets recorded at the same moment.
*/
import type { ChangeSet } from "../db/repo";
import type { HaloMsg } from "./voice";

export interface LogEntry { at: number; text: string; kind: HaloMsg["kind"] }

export const LOG_DAYS = 7;
export const LOG_MAX = 200;
const DAY = 86_400_000;
/** a change set belongs to the message said within this long of it */
const SAME_MOMENT = 5_000;

export function readLog(raw: string | undefined): LogEntry[] {
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? v.filter((e): e is LogEntry => !!e && typeof e.at === "number" && typeof e.text === "string") : [];
  } catch { return []; }
}

/** The log with `m` added at `now`: questions skipped, older than 7 days dropped, at most 200 kept. */
export function addToLog(log: LogEntry[], m: HaloMsg, now: number): LogEntry[] {
  if (m.ask || !m.text.trim()) return log;
  return [...log, { at: now, text: m.text, kind: m.kind }].filter((e) => e.at > now - LOG_DAYS * DAY).slice(-LOG_MAX);
}

export interface LogItem { at: number; text: string; kind: LogEntry["kind"]; moves: ChangeSet["moves"] }

/**
 * The log to show, newest first: each message with the sessions moved at the same moment. Change sets with no
 * message (saved before the log existed) show on their own, under their trigger.
 */
export function logItems(log: LogEntry[], sets: ChangeSet[]): LogItem[] {
  const used = new Set<string>();
  const items: LogItem[] = log.map((e) => {
    const cs = sets.find((x) => !used.has(x.id) && x.applied && Math.abs(x.createdAt - e.at) <= SAME_MOMENT);
    if (cs) used.add(cs.id);
    return { at: e.at, text: e.text, kind: e.kind, moves: cs?.moves ?? [] };
  });
  for (const cs of sets) if (!used.has(cs.id) && cs.applied && cs.moves.length) items.push({ at: cs.createdAt, text: cs.trigger, kind: "change", moves: cs.moves });
  return items.sort((a, b) => b.at - a.at);
}
