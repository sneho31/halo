/*
  The second look (task 3.4): the rule parser answers at once; when Gemma is on the phone, it reads the same
  sentence and its answer is merged in. Measured on the S22 (20 messy sentences): Gemma is better at titles and
  types, the rules are better at durations. So the rules keep every duration they understood, and Gemma fills in
  the title, the type, and a duration only where the rules had to guess. Anything the user already changed stays.
*/
import type { TaskType } from "../engine/types";
import { digitsFor, type GemmaAnswer } from "./gemmaFormat";
import { parseTask, type Parsed } from "./ruleParser";

export type AiField = "title" | "type" | "effort";

/** Worth asking Gemma: a task (not a fixed time) of a few words. */
export const worthAsking = (p: Parsed, text: string) => p.kind === "task" && text.trim().split(/\s+/).length >= 3;

/** Minutes in a duration Gemma reworded ("an hour or so" → "1 hour"), read by the same rules. Never a date or a count of pages. */
function reworded(said: string | null | undefined): number | null {
  if (!said) return null;
  const p = parseTask(`task, ${digitsFor(said.toLowerCase())}`, 0);
  return p.effortState === "solid" && p.estimate != null && p.estimate >= 5 && p.estimate <= 16 * 60 ? p.estimate : null;
}

export const tidy = (t: string) => t.replace(/\s+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

export function merge(p: Parsed, g: GemmaAnswer, locked: Partial<Record<AiField, boolean>> = {}): { parsed: Parsed; ai: AiField[] } {
  const out: Parsed = { ...p };
  const ai: AiField[] = [];
  const title = tidy(g.title);
  if (!locked.title && title.length >= 2 && title.toLowerCase() !== p.title.toLowerCase()) { out.title = title; ai.push("title"); }
  if (!locked.type && g.type !== p.type) { out.type = g.type as TaskType; ai.push("type"); }
  if (!locked.effort && p.effortState !== "solid") {
    const m = g.minutes ?? reworded(g.said);
    if (m != null) { out.estimate = m; out.effortState = "check"; ai.push("effort"); }
  }
  return { parsed: out, ai };
}
