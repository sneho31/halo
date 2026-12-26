/*
  Adding a task, one question at a time: what is still missing from the sentence, the quick answers to tap, and how a
  tapped answer is written into the sentence. The words go into the field, so people see how to say it all in one go.
*/
import { addDays, startOfDay, WD, WD_LONG, weekday } from "../engine/time";
import type { Parsed } from "./ruleParser";

/** The three things a sentence says. */
export type Part = "what" | "due" | "length";

/** What to ask next, or null when nothing is missing. A guessed length is asked about, but never has to be answered. */
export function nextPart(p: Parsed | null, known: { due: boolean; length: boolean }): Part | null {
  if (!p || p.unnamed) return "what";
  return !known.due ? "due" : !known.length ? "length" : null;
}

/** A tapped answer: its label, the words written into the sentence, and what they mean (a day, or minutes). */
export interface Answer { label: string; words: string; value: number }

/** Today, tomorrow and the five days after. */
export function dayAnswers(now: number): Answer[] {
  const today = startOfDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const value = addDays(today, i), wd = weekday(value);
    return i === 0 ? { label: "Today", words: "today", value } : i === 1 ? { label: "Tomorrow", words: "tomorrow", value } : { label: WD[wd], words: `by ${WD_LONG[wd]}`, value };
  });
}

/** Lengths, shortest first. */
export const LENGTH_ANSWERS: Answer[] = [
  { label: "15 min", words: "about 15 minutes", value: 15 }, { label: "30 min", words: "about 30 minutes", value: 30 },
  ...[1, 2, 3, 5, 8].map((h) => ({ label: `${h} h`, words: `about ${h} hour${h > 1 ? "s" : ""}`, value: h * 60 })),
];

/** Room to type on after a written answer. */
const open = (t: string) => (t ? `${t} ` : "");
/** What is taken off the end before an answer goes there: a loose comma, and a "by" or "about" left waiting for one. */
const LOOSE = { day: /(?:[\s,.;:]+(?:by|before|on|due|until|for))?[\s,.;:]*$/i, length: /(?:[\s,.;:]+(?:about|around|roughly))?[\s,.;:]*$/i };

/** Writes a day or a length into the sentence: over the one that is there, otherwise at the end. */
export function writeIn(text: string, said: Parsed["said"], part: "day" | "length", words: string): string {
  const at = said[part];
  if (at) return text.slice(0, at[0]) + words + text.slice(at[1]);
  // "Call mum at 5pm" + Thursday: the day goes in front of its time
  if (part === "day" && said.time) return `${text.slice(0, said.time[0])}${words} ${text.slice(said.time[0])}`;
  const end = text.trim().replace(LOOSE[part], "");
  // "it takes" + about 2 hours reads on; anything else gets a comma
  const join = part === "day" || /\b(?:takes?|taking|needs?|for)$/i.test(end) ? " " : ", ";
  return open(end ? end + join + words : words);
}

/** The sentence without some of its parts: no day and time for "No deadline", no length for "Not sure". */
export function without(text: string, said: Parsed["said"], ...parts: (keyof Parsed["said"])[]): string {
  const cut = parts.map((k) => said[k]).filter((r) => r != null).sort((a, b) => b[0] - a[0]);
  const left = cut.reduce((t, [a, b]) => t.slice(0, a) + t.slice(b), text);
  return open(left.replace(/\s+([,.;:])/g, "$1").replace(/\s{2,}/g, " ").replace(/^[\s,.;:]+|[\s,.;:]+$/g, ""));
}

const EVENTS = "exam|quiz|viva|midterm|final|interview|presentation|meeting|party|wedding|trip|event|match|game|race|concert|test";
/** "Study for the maths exam", "Prepare for my interview" */
const FOR_EVENT = new RegExp(`\\bfor\\s+(?:\\w+\\s+){0,3}?(${EVENTS})s?$`, "i");
/** "Exam", "Maths exam" */
const IS_EVENT = new RegExp(`^(?:(\\w+)\\s+)?(?:\\w+\\s+)?(${EVENTS})$`, "i");
/** words that make it something to do, not the event itself: "Cancel the meeting" */
const DOING = /^(?:add|arrange|attend|book|build|buy|call|cancel|change|check|clean|confirm|create|decorate|design|do|draft|edit|find|finish|fix|get|give|grade|host|join|make|mark|move|organi[sz]e|pack|pay|pick|plan|play|prepare|print|record|rehearse|review|run|schedule|set|sort|start|take|test|update|watch|win|write)$/i;

/** The event a name is about ("exam" in "Study for the maths exam"): its date is the one HALO asks for. */
export function eventIn(title: string): string | null {
  const t = title.trim();
  const f = FOR_EVENT.exec(t);
  if (f) return f[1].toLowerCase();
  const e = IS_EVENT.exec(t);
  return e && !(e[1] && DOING.test(e[1])) ? e[2].toLowerCase() : null;
}

/** Things done for a while rather than finished ("Practice guitar"): HALO asks how long they want to do it. */
export function practiceIn(title: string): string | null {
  return /^(study|revise|practi[cs]e|learn|train|exercise)\b/i.exec(title.trim())?.[1].toLowerCase() ?? null;
}
