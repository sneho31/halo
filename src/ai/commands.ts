/*
  Plan commands (task 4.13, Blueprint W13): a sentence that changes the plan instead of adding a task.
  "I can't work on Sunday", "Field trip on Monday", "Date on Sunday evening", "Can't work tomorrow, use my next
  free day" mark time as busy. "Move the report to Monday", "Do the reading tonight instead" move a session.
  Pure: it only reads the sentence. What happens is decided by the engine, after a preview.
*/
import { addDays, startOfDay } from "../engine/time";
import type { Task } from "../engine/types";
import { parseTask } from "./ruleParser";

export type Part = "day" | "morning" | "afternoon" | "evening";

export type Command =
  /** this time becomes busy; useNextFree: the next rest day becomes a working day once */
  | { kind: "block"; day: number | null; part: Part; title: string; useNextFree: boolean }
  /** move a session of the task the words point to */
  | { kind: "move"; query: string; matches: Task[]; day: number | null; part: Part | null };

const EVENTS = "date|field trip|school trip|trip|wedding|party|holiday|vacation|interview|doctor'?s appointment|dentist appointment|appointment|concert|funeral|festival|family dinner|dinner|birthday|match|game|exam|guests|visitors|flight";
const EVENT_TITLE = (w: string) => w.replace(/'s/, "'s").replace(/^./, (c) => c.toUpperCase());

/** Which day the words name (today, tonight, tomorrow, a weekday, a date), or null. */
function dayIn(text: string, now: number): number | null {
  const t = text.toLowerCase();
  if (/\b(today|tonight|this (evening|morning|afternoon))\b/.test(t)) return startOfDay(now);
  if (/\btomorrow\b/.test(t)) return addDays(startOfDay(now), 1);
  const p = parseTask(`x ${text}`, now);
  return p.deadline != null && p.deadlineState !== "missing" ? startOfDay(p.deadline - 1) : null;
}

function partIn(text: string): Part | null {
  const t = text.toLowerCase();
  if (/\b(tonight|evening|night)\b/.test(t)) return "evening";
  if (/\bmorning\b/.test(t)) return "morning";
  if (/\bafternoon\b/.test(t)) return "afternoon";
  return null;
}

const STOP = new Set(["the", "my", "a", "an", "of", "for", "on", "to", "and", "session", "sessions", "task", "work", "bit", "part", "rest", "that", "this"]);
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem);

/** The open tasks the words point to: the best word overlap, all of them if it's a tie. */
export function matchTasks(query: string, tasks: Task[]): Task[] {
  const q = new Set(words(query));
  if (!q.size) return [];
  const scored = tasks.filter((t) => !t.done).map((t) => ({ t, n: words(t.title).filter((w) => q.has(w)).length })).filter((x) => x.n > 0);
  const best = Math.max(0, ...scored.map((x) => x.n));
  return scored.filter((x) => x.n === best).map((x) => x.t);
}

export function parseCommand(text: string, now: number, tasks: Task[]): Command | null {
  const raw = text.trim();
  const t = raw.toLowerCase().replace(/[’]/g, "'");
  if (!t) return null;

  // ---- moves: "move the report to Monday", "push gym prep to tomorrow", "do the reading tonight instead"
  const mv = /^(?:please\s+|can you\s+|could you\s+)?(?:move|push|shift|reschedule|put)\s+(.+?)\s+(?:to|till|until|onto|for|on)\s+(.+?)\s*(?:instead)?[.!]?$/.exec(t)
    ?? /^(?:let'?s\s+|i'?ll\s+|i will\s+)?do\s+(.+?)\s+((?:today|tonight|tomorrow|this (?:morning|afternoon|evening)|on\s+\w+|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?:\s+(?:morning|afternoon|evening|night))?)\s+instead[.!]?$/.exec(t);
  if (mv) {
    const query = mv[1].replace(/^(?:the|my)\s+/, "");
    return { kind: "move", query, matches: matchTasks(query, tasks), day: dayIn(mv[2], now), part: partIn(mv[2]) };
  }

  // a sentence that says how long something takes is a task ("study for the exam by Monday, 3 hours")
  const asTask = parseTask(raw, now);
  if (asTask.effortState === "solid") return null;

  const useNextFree = /\b(next free day|next day off|next rest day|use (?:my )?(?:next )?(?:free|rest|off) day|work on my (?:rest|free|off) day instead|make (?:it|that) up)\b/.test(t);
  const part = partIn(t) ?? "day";

  // ---- "I can't work on Sunday", "no work tomorrow", "I'm busy Saturday evening", "I'm off on Friday"
  const cant = /\b(can'?t|cannot|won'?t|will not|unable to|not able to|no time to)\s+(?:do\s+)?(?:any\s+)?(work|study|do anything|do tasks?|focus)\b/.test(t)
    || /\bno (?:work|studying|tasks)\b/.test(t)
    || /^(?:i'?m|i am|i'?ll be|i will be)\s+(?:busy|away|out|off|travell?ing|sick|not available|unavailable)\b/.test(t)
    || /\bday off\b/.test(t);
  if (cant) return { kind: "block", day: dayIn(t, now), part, title: /\bsick\b/.test(t) ? "Sick day" : /\b(travell?ing|away)\b/.test(t) ? "Away" : "Day off", useNextFree };

  // ---- "Field trip on Monday", "I'm going on a date Sunday evening", "I have a wedding on Saturday"
  const ev = new RegExp(`^(?:i'?m |i am |i'?ll be |i will be |we'?re |we are )?(?:going (?:on|to) |have |got |there'?s |there is |i have |i've got )?(?:a |an |the |my |our )?(${EVENTS})\\b`).exec(t);
  if (ev) {
    const day = dayIn(t, now);
    // an event with no day is still a task ("plan the party"), unless it is clearly about being away
    if (day != null) return { kind: "block", day, part, title: EVENT_TITLE(ev[1]), useNextFree };
  }
  return null;
}
