/*
  The grey words behind the sentence: how it could go on ("Project report" … "by Saturday"). Always the part HALO is
  asking about, and only words he reads back as exactly that, so a tap can never add something he doesn't understand.
  A word that is half typed is finished instead ("by Fr" … "iday").
*/
import { fmtClock, fmtShort, isClock12, WD_LONG, weekday } from "../engine/time";
import { parseTask, type Parsed } from "./ruleParser";
import { dayAnswers, eventIn, type Answer, type Part } from "./sentence";

/** By when, if they have no better idea: quick things tomorrow, longer ones get more days. */
export function likelyDay(now: number, minutes: number): Answer {
  return dayAnswers(now)[minutes <= 45 ? 1 : minutes <= 120 ? 3 : 4];
}

/** A length in words: "about 45 minutes", "about 4 hours". */
export function lengthInWords(minutes: number): string {
  const h = minutes / 60;
  return minutes < 60 || minutes % 30 !== 0 ? `about ${minutes} minutes` : `about ${h} hour${h === 1 ? "" : "s"}`;
}

const starts = (whole: string, typed: string) => whole.toLowerCase().startsWith(typed.toLowerCase());
/** While they type the same letters themselves: what is left of the whole sentence, or null once it says something else. */
export function ahead(whole: string | null, text: string): string | null {
  return whole && whole.length > text.length && starts(whole, text) ? whole.slice(text.length) : null;
}
/** The letters still missing from a half-typed word, or null when it is none of these. */
function finish(typed: string, words: string[]): string | null {
  const w = words.find((x) => x.length > typed.length && starts(x, typed));
  return w ? w.slice(typed.length) : null;
}

/** The sentence is still going somewhere, and only they know where: "Report for", "by 5", a single letter, or "tom". */
const UNFINISHED = [
  /(?:^|[\s,;:])(?:on|for|at|in|within|about|around|to|from|the|an?|and|or|with|of|my|our|your|his|her|their|every|next|this|coming)\s*$/i,
  /(?:^|[\s,;:])(?:by|before|until|due|on|at|in|for|from|to|about|around|every|next)\s+\d+$/i,
  /(?:^|\s)[a-z]$/i, /\s(?:to[dm]|mo|tu|we|th|fr|sa|su)$/,
];
const unfinished = (text: string) => UNFINISHED.some((re) => re.test(text));

function dueWords(text: string, p: Parsed, now: number): string | null {
  const all = dayAnswers(now), likely = likelyDay(now, p.estimate ?? 120), event = eventIn(p.title.replace(/\s+on(?:\s+[a-z]*)?$/i, ""));
  // the likely day first, then the others in order
  const days = [...[likely, ...all.slice(1), all[0]].map((a) => a.words.replace(/^by /, "")), ...all.map((a) => WD_LONG[weekday(a.value)])];

  const every = /(?:^|[\s,;:])every(\s+([a-z]*))?$/i.exec(text);
  if (every) { const r = finish(every[2] ?? "", ["day", ...WD_LONG.slice(1), WD_LONG[0]]); return r && (every[1] ? "" : " ") + r; }

  const lead = /(?:^|[\s,;:])(by|before|until|due(?:\s+(?:by|on))?|on)(\s+([a-z]*))?$/i.exec(text);
  // "on" alone belongs to a date only when it is about an event: "Exam on …", but "Work on …"
  if (lead && (lead[1].toLowerCase() !== "on" || event)) {
    const r = finish(lead[3] ?? "", /on$/i.test(lead[1]) ? days.filter((d) => WD_LONG.includes(d)) : days);
    if (r) return (lead[2] ? "" : " ") + r;
  }
  if (/\sb$/i.test(text)) return `y ${days[0]}`;
  // the day on its own, once it can't be much else: "satur", "tomor"
  const bare = /(?:^|[\s,;:])([a-z]{4,})$/i.exec(text), rest = bare && finish(bare[1], [...WD_LONG, "tomorrow", "today"]);
  if (rest) return rest;

  if (unfinished(text)) return null;
  return (/\s$/.test(text) ? "" : " ") + (event ? likely.words.replace(/^by /, "on ") : likely.words);
}

function lengthWords(text: string, p: Parsed): string | null {
  const guess = p.estimate ?? 120, words = lengthInWords(guess), gap = /\s$/.test(text) ? "" : " ";
  // only right behind the day is a number a length ("read chapter 4" is a name)
  const at = Math.max(p.said.day?.[1] ?? 0, p.said.time?.[1] ?? 0), tail = at ? text.slice(at) : "";
  const m = /^[\s,;:.]*(?:it\s+)?(?:(?:about|around|roughly|takes?|needs?|for)\s+)*(\d+(?:\.\d+)?)(\s*)([a-z]*)$/i.exec(tail);
  if (m) {
    const n = Number(m[1]), minutes = n >= 15 || (n >= 5 && guess <= 45);
    const r = n ? finish(m[3], [minutes ? "minutes" : n === 1 ? "hour" : "hours", "minutes"]) : null;
    return r && (m[2] || m[3] ? "" : " ") + r;
  }
  if (/^[\s,;:.]*(?:it\s+)?(?:about|around|roughly|takes?|taking|needs?|for)\s*$/i.test(tail)) return gap + words.slice("about ".length);
  const half = /^[\s,;:.]+(a|ab|abo|abou)$/i.exec(tail);
  if (half) return words.slice(half[1].length);
  if (unfinished(text)) return null;
  return !gap ? words : /[,;:]$/.test(text) ? ` ${words}` : `, ${words}`;
}

/** The hours he guessed for a fixed time, the way the user's clock says them: "18:00 to 19:00", "6pm to 7pm". */
function hourWords(text: string, { start, end }: { start: number; end: number }): string {
  const say = (m: number) => (isClock12() ? fmtShort(m).replace(/\s/, "").toLowerCase() : fmtClock(m));
  return `${/\s$/.test(text) ? "" : " "}${say(start)} to ${say(end)}`;
}

/** What he would write next, behind the text as it is typed so far; null when nothing sensible follows. */
export function nextWords(text: string, p: Parsed | null, part: Part | null, now: number): string | null {
  if (!p || p.unnamed || !part || part === "what") return null;
  const cm = p.commitment;
  // a date he only wants to check is there already
  if (part === "due" && (cm || p.said.day)) return null;
  const words = part === "due" ? dueWords(text, p, now) : cm ? hourWords(text, cm) : lengthWords(text, p);
  if (!words) return null;
  const q = parseTask(text + words, now);
  const same = part === "due" ? !!q.commitment || q.deadlineState === "solid"
    : cm ? !!q.commitment && !q.commitment.timeAssumed && q.commitment.start === cm.start && q.commitment.end === cm.end
    : q.effortState === "solid" && q.deadline === p.deadline;
  return same && !q.unnamed && starts(p.title, q.title) ? words : null;
}
