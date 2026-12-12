/*
  Remembered corrections (task 3.6, Blueprint S7, UX principle I9). When the user changes the length HALO guessed or
  understood, it is remembered for tasks like it: the next "report" starts at the user's own number, marked "learned".
  Only used when the sentence itself gives no length. Pure, so it is easy to test.
*/

export interface Learned { words: string[]; minutes: number; at: number }

// words that say nothing about what kind of task it is
const SKIP = new Set([
  "the", "my", "a", "an", "of", "for", "on", "to", "and", "with", "at", "in", "by", "about", "some", "new", "next", "this", "that",
  "write", "writ", "do", "finish", "make", "prepare", "work", "start", "get", "go", "over", "up", "out", "draft", "plan", "task",
  "gotta", "need", "have", "must", "should", "please", "pls", "really", "finally", "still",
]);
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");
export const keyWords = (title: string) => [...new Set(title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 3).map(stem).filter((w) => !SKIP.has(w)))];

/** The remembered length for a task like this one: the most words in common, then the most recent. */
export function recall(book: Learned[], title: string): Learned | null {
  const mine = new Set(keyWords(title));
  if (!mine.size) return null;
  let best: { e: Learned; n: number } | null = null;
  for (const e of book) {
    const n = e.words.filter((w) => mine.has(w)).length;
    if (n > 0 && (!best || n > best.n || (n === best.n && e.at > best.e.at))) best = { e, n };
  }
  return best?.e ?? null;
}

/** Remember a correction (the newest wins for the same kind of task; at most 40 kept). */
export function remember(book: Learned[], title: string, minutes: number, now: number): Learned[] {
  const words = keyWords(title);
  if (!words.length || minutes <= 0) return book;
  const same = (e: Learned) => e.words.length === words.length && e.words.every((w) => words.includes(w));
  return [...book.filter((e) => !same(e)), { words, minutes, at: now }].slice(-40);
}
