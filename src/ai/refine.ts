/*
  The second look: the rule parser answers at once; when Gemma is on the phone, it reads the same
  sentence and its answer is merged in. Measured on the S22 (20 messy sentences): Gemma is better at titles and
  types, the rules are better at durations. So the rules keep every duration they understood, and Gemma fills in
  the title, the type, and a duration only where the rules had to guess. Anything the user already changed stays.
*/
import type { TaskType } from "../engine/types";
import { digitsFor, type GemmaAnswer } from "./gemmaFormat";
import { parseTask, withoutRemind, type Parsed } from "./ruleParser";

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

/** Edit distance with swapped neighbours counting as one edit ("reprot" → "report" is 1). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** A typo and its fix, not a different word: same first letter, at most 1 edit (2 for long words). */
const looksLikeTypo = (typed: string, fixed: string) =>
  typed.length >= 3 && typed[0] === fixed[0] && typed !== fixed && editDistance(typed, fixed) <= (typed.length >= 7 ? 2 : 1);

/**
 * The spelling fixes Gemma made, word by word: "Finsh hsitory reprot" vs "Finish history report" gives
 * finsh → finish, hsitory → history, reprot → report. Rewordings ("do" → "complete") are not fixes and are left out.
 */
export function typoFixes(typed: string, answered: string): Map<string, string> {
  const fixes = new Map<string, string>();
  const theirs: string[] = answered.toLowerCase().match(/[a-z]+/g) ?? [];
  for (const w of typed.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (theirs.includes(w)) continue;
    const best = theirs.filter((t) => looksLikeTypo(w, t)).sort((x, y) => editDistance(w, x) - editDistance(w, y))[0];
    if (best) fixes.set(w, best);
  }
  return fixes;
}

/** Re-apply known fixes to a title, keeping a capital letter where there was one. */
export function applyFixes(title: string, fixes: Map<string, string>): string {
  if (!fixes.size) return title;
  return title.replace(/[A-Za-z]+/g, (w) => {
    const fix = fixes.get(w.toLowerCase());
    if (!fix) return w;
    return w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
  });
}

/** Gemma's last answer, kept while the user types on: what it read, what the rules said then, and what it changed. */
export type LastLook = { rules: Parsed; parsed: Parsed; ai: AiField[] };

/**
 * What to show while the user keeps typing after Gemma answered (and until it answers the longer sentence):
 * the rules' reading of the new text, with Gemma's spelling fixes re-applied, and its type and length kept while
 * the rules still say the same as when it answered. Nothing jumps back to the typo in between.
 */
export function hold(p: Parsed, last: LastLook | null, fixes: Map<string, string>, locked: Partial<Record<AiField, boolean>> = {}): { parsed: Parsed; ai: AiField[] } {
  const out: Parsed = { ...p };
  const ai: AiField[] = [];
  if (p.kind !== "task") return { parsed: out, ai };
  if (!locked.title) {
    const t = tidy(applyFixes(p.title, fixes));
    if (t !== p.title) { out.title = t; ai.push("title"); }
  }
  if (last) {
    if (!locked.type && last.ai.includes("type") && last.rules.type === p.type) { out.type = last.parsed.type; ai.push("type"); }
    if (!locked.effort && last.ai.includes("effort") && p.effortState !== "solid" && last.rules.effortState !== "solid") {
      out.estimate = last.parsed.estimate; out.effortState = last.parsed.effortState; ai.push("effort");
    }
  }
  return { parsed: out, ai };
}

/**
 * Gemma sometimes leaves the day or the length on the end of a name ("Econ CT Saturday", with Saturday already read as the
 * date). They have boxes of their own, so they come off, with the "by" or "for" in front. Only what the rules read too.
 */
export function nameOnly(title: string, p: Parsed): string {
  let t = tidy(withoutRemind(title));
  for (let cut = true; cut;) {
    const said = parseTask(t, 0).said;
    const at = (Object.keys(p.said) as (keyof Parsed["said"])[]).map((k) => said[k]).find((r) => r && r[0] > 0 && !/\w/.test(t.slice(r[1])));
    const left = at ? t.slice(0, at[0]).replace(/(?:[\s,.;:]+(?:by|before|on|due|until|for|at|about|around))*[\s,.;:]*$/i, "") : "";
    cut = left.length >= 2;
    if (cut) t = left;
  }
  return t;
}

export function merge(p: Parsed, g: GemmaAnswer, locked: Partial<Record<AiField, boolean>> = {}): { parsed: Parsed; ai: AiField[] } {
  const out: Parsed = { ...p };
  const ai: AiField[] = [];
  const title = nameOnly(g.title, p);
  if (!locked.title && title.length >= 2 && title.toLowerCase() !== p.title.toLowerCase()) { out.title = title; ai.push("title"); }
  if (!locked.type && g.type !== p.type) { out.type = g.type as TaskType; ai.push("type"); }
  if (!locked.effort && p.effortState !== "solid") {
    const m = g.minutes ?? reworded(g.said);
    if (m != null) { out.estimate = m; out.effortState = "check"; ai.push("effort"); }
  }
  return { parsed: out, ai };
}
