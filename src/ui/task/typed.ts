/* A due date typed by hand, read by the same rules as a sentence. */
import { parseTask } from "../../ai/ruleParser";
import { addDays, minutesOfDay, startOfDay } from "../../engine/time";

export interface TypedDate { day: number; /** minutes of the day, when a time was typed too ("28 dec 5pm") */ min?: number }

/** "28 dec", "28/12", "28", "sat", "tomorrow", "in 3 days". `past`: a day that is over; null: not a date. */
export function readDate(text: string, now: number): TypedDate | "past" | null {
  const t = text.trim();
  const today = startOfDay(now);
  // only a number: the next day of the month with that number
  if (/^\d{1,2}(?:st|nd|rd|th)?$/i.test(t)) {
    for (let i = 0; i < 62; i++) { const d = addDays(today, i); if (new Date(d).getDate() === parseInt(t, 10)) return { day: d }; }
    return null;
  }
  const p = parseTask(`task by ${t.replace(/(\d)[.\- ](?=\d)/g, "$1/")}`, now);
  if (p.past) return "past";
  if (p.deadline == null) return null;
  const day = startOfDay(p.deadline);
  // "31 feb" would roll over into March
  const said = /^(\d{1,2})[/.\- ](\d{1,2}\b|[a-z]{3})/i.exec(t);
  if (said && !/^\d+\s*(?:day|week|month)/i.test(t) && ![said[1], said[2]].some((n) => Number(n) === new Date(day).getDate())) return null;
  // without a year, a day that is over is read as next year's
  if (day < today || (!/\b\d{4}\b/.test(t) && day > addDays(today, 330))) return "past";
  return { day, ...(p.said.time && { min: minutesOfDay(p.deadline) }) };
}
