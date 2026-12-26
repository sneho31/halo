import { useEffect, useRef, useState } from "react";
import { askGemma, loadModel, type GemmaRun } from "./gemma";
import { hasModel } from "./model";
import { applyFixes, hold, merge, tidy, typoFixes, worthAsking, type AiField, type LastLook } from "./refine";
import type { Parsed } from "./ruleParser";

/** One question at a time: the model can't answer two at once. */
let line: Promise<unknown> = Promise.resolve();
const queued = <T,>(job: () => Promise<T>): Promise<T> => { const r = line.then(job, job); line = r.catch(() => {}); return r; };

const asked = new Map<string, Promise<GemmaRun>>();
/** The sentence in the Add sheet right now: a question about an older, half-typed one is skipped when its turn comes. */
let latest = "";
/** Ask Gemma about a sentence, once: the Add sheet and the tidy after "Plan it" share the same answer. `keep`: never skipped. */
export function askQueued(text: string, keep = false): Promise<GemmaRun> {
  const hit = asked.get(text);
  if (hit) return hit;
  const r = queued(async () => {
    if (!keep && text !== latest) throw new Error("stale");
    await loadModel();
    return askGemma(text);
  });
  asked.set(text, r);
  if (asked.size > 20) asked.delete(asked.keys().next().value!);
  r.catch(() => asked.delete(text));
  return r;
}

/** Load Gemma ahead of time (when the Add sheet opens), so the first answer doesn't wait for it. */
export function warmGemma(on: boolean): void {
  if (on && hasModel()) void queued(() => loadModel()).catch(() => {});
}

/**
 * Gemma's second look at the sentence. The rule parser's chips show at once; when the typing pauses, Gemma
 * reads the same text and its answer is merged in (see refine.ts). Whatever the user changed by hand is locked.
 */
export function useGemma(text: string, rules: Parsed | null, on: boolean, locked: Partial<Record<AiField, boolean>>): { parsed: Parsed | null; ai: AiField[]; thinking: boolean; answered: boolean } {
  const [got, setGot] = useState<{ text: string; parsed: Parsed; ai: AiField[] } | null>(null);
  const [thinking, setThinking] = useState(false);
  // Gemma's last answer and every spelling fix it made in this sheet: kept while the user types on, so a fixed typo
  // never flips back, and a later answer that misses it can't undo it. A fix is dropped once its typo leaves the text.
  const [last, setLast] = useState<LastLook | null>(null);
  const [fixes, setFixes] = useState<Map<string, string>>(() => new Map());
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  const live = new Map([...fixes].filter(([typo]) => words.has(typo)));
  const lock = useRef(locked);
  useEffect(() => { lock.current = locked; });
  const ask = !!rules && on && hasModel() && worthAsking(rules, text);

  useEffect(() => {
    latest = text;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- there is nothing to read any more, so the bars stop
    if (!ask || !rules) { setThinking(false); return; }
    let current = true;
    // wait for a pause in the typing (voice sends whole phrases, so it rarely waits)
    const t = setTimeout(() => {
      setThinking(true);
      askQueued(text)
        .then((r) => {
          if (!current || !r.answer) return;
          const m = merge(rules, r.answer, lock.current);
          setLast({ rules, parsed: m.parsed, ai: m.ai });
          setFixes((old) => new Map([...old, ...typoFixes(rules.title, m.parsed.title)]));
          setGot({ text, ...m });
        })
        .catch(() => {})   // no answer: the rules' chips simply stay
        .finally(() => { if (current) setThinking(false); });
    }, 400);
    return () => { current = false; clearTimeout(t); };
  }, [text, ask]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (got && got.text === text && rules) {
    // the user may have changed a field since Gemma answered: re-merge so their change wins. Fixes from earlier
    // answers go on top, so this answer can't bring back a typo an earlier one fixed.
    const parsed = locked.title ? got.parsed : { ...got.parsed, title: tidy(applyFixes(got.parsed.title, live)) };
    const ai = [...new Set([...got.ai, ...(parsed.title !== rules.title ? ["title" as const] : [])])];
    return { parsed, ai: ai.filter((f) => !locked[f]), thinking: false, answered: true };
  }
  if (rules && on && (last || live.size)) {
    const h = hold(rules, last, live, locked);
    return { parsed: h.parsed, ai: h.ai, thinking, answered: false };
  }
  return { parsed: rules, ai: [], thinking, answered: false };
}
