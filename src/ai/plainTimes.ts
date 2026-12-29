/*
  Days and times come in many spellings: voice typing writes "9:00 a.m.", people write "half past five" or "at nine".
  Here they become the few forms the rule parser reads ("9:00 am", "at 5:30", "at 9"), before it looks at the sentence.
  The words on screen stay as typed: `back` turns a place in the plain sentence into the place in the typed one.
*/
import { addDays, MONTHS, nextWeekday, startOfDay } from "../engine/time";
import { MON_RE, REL, REL_RE, WD_RE, WEEKDAYS } from "./dateWords";

type Range = [number, number];
/** What to look for, and what to write instead (null leaves it as it is). */
type Rule = [RegExp, (m: string[], now: number) => string | null];

const HOURS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const H = `(${HOURS.join("|")}|1[0-2]|0?[1-9])`;
const HW = `(${HOURS.join("|")})`;
const hour = (w: string) => HOURS.indexOf(w.toLowerCase()) + 1 || Number(w);
const MINUTES: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20, "twenty five": 25, thirty: 30, forty: 40, "forty five": 45, fifty: 50 };
const M = `(${Object.keys(MINUTES).sort((a, b) => b.length - a.length).map((w) => w.replace(" ", "[- ]")).join("|")})`;
const minute = (w: string) => MINUTES[w.toLowerCase().replace("-", " ")];
const DAY = `(?:${REL_RE}|${WD_RE})`;
/** A day or a date just in front, so the number after it is a time. */
const DATED = `(?:\\b${DAY}|\\d(?:st|nd|rd|th)|\\d/\\d{1,2}|\\b(?:${MON_RE})(?:\\s+\\d{1,2})?|\\d\\s+(?:${MON_RE}))[\\s,]+`;
/** The time ends here: the end, a comma, am or pm, or a small word. "At one of the desks" is not a time. */
export const TIME_ENDS = `(?=\\s*(?:$|[,;!?)]|\\.(?!\\d))|\\s+(?:to(?!\\s+\\d)|about|on|by|for|and|that|this|next|every|urgent|asap|[ap]m|in the|at night|${DAY})\\b)`;
const NOT_LOOK = "(?<!\\blook(?:ing)?\\s+)";
const clock = (h: number, m: number) => `${h}:${String(m).padStart(2, "0")}`;
const re = (s: string) => new RegExp(s, "gi");
const weeks = (w: string) => (/^an?$/i.test(w) ? 1 : hour(w));

const RULES: Rule[] = [
  // "9:00 a.m.", "9 A M", "nine p.m."
  [re(`(\\d|\\b${HW})\\s*([ap])(?:\\s*\\.\\s*m\\b\\.?|\\s+m\\b)`), (m) => `${m[1]} ${m[3]}m`],
  [re(`\\b${HW}(?=\\s*[ap]m\\b)`), (m) => String(hour(m[1]))],
  [re(`\\b${HW}(?=\\s*(?:to|until|-|–)\\s*\\d{1,2}(?::\\d{2})?\\s*[ap]m\\b)`), (m) => String(hour(m[1]))],
  // "9.30 am", "at 9.30 tomorrow" ("Sell shares at 5.50" is a price)
  [re("\\b(\\d{1,2})\\.([0-5]\\d)(?=\\s*[ap]m\\b)"), (m) => `${m[1]}:${m[2]}`],
  [re(`(${DATED}(?:at|by|before)\\s+)([01]?\\d|2[0-3])\\.([0-5]\\d)${TIME_ENDS}`), (m) => `${m[1]}${m[2]}:${m[3]}`],
  [re(`(\\bat\\s+)([01]?\\d|2[0-3])\\.([0-5]\\d)(?=\\s+(?:on\\s+)?${DAY}\\b)`), (m) => `${m[1]}${m[2]}:${m[3]}`],
  // "half past five", "quarter to six", "at ten past nine"
  [re(`(?:\\b(?:at|by|before)\\s+)?\\b(half|(?:a\\s+)?quarter)\\s+(past|to)\\s+${H}${TIME_ENDS}`), (m) => {
    const half = /half/i.test(m[1]), to = /to/i.test(m[2]);
    return half && to ? null : past(hour(m[3]), half ? 30 : 15, to);
  }],
  [re(`\\b(?:at|by|before)\\s+${M}\\s+(past|to)\\s+${H}${TIME_ENDS}`), (m) => past(hour(m[3]), minute(m[1]), /to/i.test(m[2]))],
  // "at nine thirty", "at nine"
  [re(`${NOT_LOOK}\\bat\\s+${HW}[- ]${M}${TIME_ENDS}`), (m) => `at ${clock(hour(m[1]), minute(m[2]))}`],
  [re(`${NOT_LOOK}\\bat\\s+${HW}(?=\\s+o['’]?\\s?clock\\b)`), (m) => `at ${hour(m[1])}`],
  [re(`${NOT_LOOK}\\bat\\s+${HW}${TIME_ENDS}`), (m) => `at ${hour(m[1])}`],
  // "by 5 o'clock", "Monday nine o'clock"
  [re(`(?<!\\bat\\s+)(?:\\b(?:by|before)\\s+)?\\b${H}\\s*o['’]?\\s?clock\\b`), (m) => `at ${hour(m[1])}`],
  // noon, and midnight as the last minute of its day, so "Friday at midnight" is never the night before
  [re(`(?:\\b(?:at|by|before)\\s+(?:12\\s+)?|(?<=${DATED}))(noon|midday|midnight)\\b`), (m) => (/midnight/i.test(m[1]) ? "at 11:59 pm" : "at 12 pm")],
  // "at 9 in the morning", "Monday 9:30 in the evening" ("Read chapter 9 in the morning" is not a time)
  [re(`((?:\\b(?:at|by|before)\\s+)|${DATED})(1[0-2]|0?[1-9])(:[0-5]\\d)?\\s+(?:in the\\s+(morning|afternoon|evening)|at\\s+(night))\\b`), (m) => {
    if (m[5] && (Number(m[2]) < 6 || Number(m[2]) === 12)) return null;   // "at 1 at night" is after midnight: the parser knows
    return `${m[1]}${m[2]}${m[3] ?? ""} ${/morning/i.test(m[4] ?? "") ? "am" : "pm"}`;
  }],
  // "Monday 9:30", "9:30 tomorrow"
  [re(`(${DATED})((?:[01]?\\d|2[0-3]):[0-5]\\d)\\b(?!\\s*(?:[ap]m\\b|-|–|to\\s+\\d|until\\b))`), (m) => `${m[1]}at ${m[2]}`],
  [re(`(?<!\\b(?:at|by|before|from|to|until)\\s+|[-–]\\s*|\\d)\\b((?:[01]?\\d|2[0-3]):[0-5]\\d)(?=\\s+(?:on\\s+)?${DAY}\\b)`), (m) => `at ${m[1]}`],
  // "the day after tomorrow", "in five days", "three days from now", "a week from Monday"
  [re(`(?:\\b(?:by|before|on|due|until)\\s+)?\\b(?:the\\s+)?day\\s+after\\s+(${REL_RE})\\b`), (m) => (REL[m[1].toLowerCase()] === "tomorrow" ? "in 2 days" : null)],
  [re(`\\bin\\s+${HW}(?=\\s+(?:days?|weeks?)\\b)`), (m) => `in ${hour(m[1])}`],
  [re(`(?:\\bin\\s+)?\\b(an?|${H})\\s+(days?|weeks?)\\s+from\\s+(?:now|today)\\b`), (m) => `in ${weeks(m[1])} ${m[3]}`],
  [re(`(?:\\b(?:by|before|on|due|until)\\s+)?\\b(an?|${H})\\s+weeks?\\s+(?:from|after)\\s+(${DAY})\\b`), (m, now) => {
    const word = m[3].toLowerCase(), rel = REL[word];
    if (word === "yesterday") return null;
    const from = rel ? addDays(startOfDay(now), rel === "tomorrow" ? 1 : 0) : nextWeekday(now, WEEKDAYS[word]);
    const d = new Date(addDays(from, 7 * weeks(m[1])));
    return `on ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  }],
  // "the 28th of December", "on 28th"
  [re(`\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON_RE})\\b`), (m) => `${m[1]} ${m[2]}`],
  [re(`\\b(on|by|before|due|until)\\s+(\\d{1,2})(st|nd|rd|th)(?=\\s*(?:$|[,;!?)]|\\.(?!\\d))|\\s+(?:at|to|about|and|for|\\d{1,2}(?::\\d{2})?\\s*[ap]m)\\b)`), (m) => `${m[1]} the ${m[2]}${m[3]}`],
];

/** Every rule needs one of these; most sentences being typed have none. */
const WORTH = new RegExp(`\\d|\\b(?:${HOURS.join("|")}|noon|midday|midnight|after|from)\\b`, "i");

/** "quarter to six" is 5:45, "ten past nine" is 9:10. */
function past(h: number, min: number, to: boolean): string {
  return `at ${to ? clock(h === 1 ? 12 : h - 1, 60 - min) : clock(h, min)}`;
}

/** The sentence with its days and times in plain forms, and the way back to the places in the sentence as typed. */
export function plainTimes(typed: string, now: number): { text: string; back: (r: Range) => Range } {
  if (!WORTH.test(typed)) return { text: typed, back: (r) => r };
  let text = typed;
  /** For every letter of the plain sentence: where it began and ended in the typed one. Only made once something changes. */
  let from: Range[] | null = null;
  for (const [find, put] of RULES) {
    let out = "", at = 0;
    const map: Range[] = [];
    for (const m of text.matchAll(find)) {
      const words = put(m, now);
      if (words == null || words === m[0]) continue;
      from ??= Array.from({ length: text.length }, (_, i): Range => [i, i + 1]);
      // what stays the same at both ends keeps its own place
      let a = 0, z = 0;
      while (a < words.length && a < m[0].length && words[a] === m[0][a]) a++;
      while (z < words.length - a && z < m[0].length - a && words[words.length - 1 - z] === m[0][m[0].length - 1 - z]) z++;
      const s = m.index + a, e = m.index + m[0].length - z, mid = words.slice(a, words.length - z);
      const whole: Range = e > s ? [from[s][0], from[e - 1][1]] : [from[s]?.[0] ?? typed.length, from[s]?.[0] ?? typed.length];
      out += text.slice(at, s) + mid;
      map.push(...from.slice(at, s), ...Array.from({ length: mid.length }, () => whole));
      at = e;
    }
    if (from && at) { map.push(...from.slice(at)); text = out + text.slice(at); from = map; }
  }
  const places = from;
  return { text, back: places ? ([s, e]) => (e > s && places[s] ? [places[s][0], places[e - 1][1]] : [s, e]) : (r) => r };
}
