/*
  What we ask Gemma and how we read its answer. Pure (no llama.rn), so it can be tested on a computer.
  Gemma never does arithmetic: it points at the words that give the duration, and the rules turn them into minutes.
*/
import type { TaskType } from "../engine/types";
import { parseTask } from "./ruleParser";

export interface GemmaAnswer { title: string; type: TaskType; minutes: number | null; /** the duration as Gemma wrote it (may be reworded) */ said?: string | null }

export const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    type: { type: "string", enum: ["focus", "routine", "learning"] },
    duration: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
  required: ["title", "type", "duration"],
  additionalProperties: false,
};

// the examples are deliberately not sentences from the test screen
const RULES = `Read the task and answer in JSON.
title: a short task name that starts with the action. Leave out the date, the duration and filler like "gotta", "need to", "remind me to", "pls".
type:
- "focus" = making or fixing something: writing, reports, presentations, slides, applications, code, bugs, design, planning.
- "learning" = taking knowledge in: studying, reading, revising, lectures, courses, memorising, practising a skill or instrument.
- "routine" = chores and errands: calls, emails, bills, shopping, cleaning, appointments, deliveries.
duration: copy the words that say how long it takes exactly as written, letter for letter, or null if the text does not say.

Task: Design the poster by Monday, 2 hours
{"title":"Design the poster","type":"focus","duration":"2 hours"}

Task: pls remind me to water the plants tomorrow
{"title":"Water the plants","type":"routine","duration":null}

Task: gotta revise biology notes before the test, an hour or so
{"title":"Revise biology notes","type":"learning","duration":"an hour or so"}

Task: write the cover letter for the internship, maybe forty minutes
{"title":"Write the cover letter for the internship","type":"focus","duration":"forty minutes"}

Task: `;

/**
 * The whole prompt in Gemma's own chat format. We build it ourselves because llama.rn's chat mode (0.12.9) makes a
 * grammar that forces the model to write "<start_of_turn>model" first and allows code fences around the JSON.
 */
/** The part of every prompt that never changes (up to "Task:"), read once when the model loads. */
export const PREFIX = `<start_of_turn>user\n${RULES}`.replace(/ $/, "");

export const buildPrompt = (text: string): string =>
  `<start_of_turn>user\n${RULES}${text.replace(/<(start|end)_of_turn>/g, "").trim()}<end_of_turn>\n<start_of_turn>model\n`;

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

const NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty five": 45, "forty-five": 45, fifty: 50, sixty: 60, ninety: 90, couple: 2, "a couple of": 2, "a couple": 2,
};
/** "two hours" → "2 hours", "forty five minutes" → "45 minutes": the rules read digits, people say words. */
export function digitsFor(d: string): string {
  return d.replace(/\b(a couple of|a couple|forty[- ]five|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety|couple)\b/g, (w) => String(NUM[w.replace("-", " ")] ?? NUM[w]));
}

/** Minutes in a duration that really is in the text. Anything invented or not understood is null. */
export function minutesOf(duration: string | null, text: string): number | null {
  const d = duration == null ? "" : squash(duration);
  if (!d || !squash(text).includes(d)) return null;
  const p = parseTask(`task, ${digitsFor(d)}`, 0);
  return p.effortState === "solid" && p.estimate != null ? p.estimate : null;
}

/** Read Gemma's answer. Output that is not in our format gives null, never a guess. */
export function readAnswer(raw: string, text: string): GemmaAnswer | null {
  try {
    const a = JSON.parse(raw) as { title?: unknown; type?: unknown; duration?: unknown } | null;
    if (!a || typeof a.title !== "string" || !a.title.trim()) return null;
    if (a.type !== "focus" && a.type !== "routine" && a.type !== "learning") return null;
    if (a.duration !== null && typeof a.duration !== "string") return null;
    const said = typeof a.duration === "string" && a.duration.trim() && a.duration.trim().toLowerCase() !== "null" ? a.duration.trim() : null;
    return { title: a.title.trim(), type: a.type, minutes: minutesOf(a.duration, text), said };
  } catch {
    return null;
  }
}
