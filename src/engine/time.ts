/* Time helpers. All times are epoch milliseconds in the phone's local time zone. */

export const MIN = 60_000;
export const HOUR = 60 * MIN;

export const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WD_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const pad = (n: number) => String(n).padStart(2, "0");

export function startOfDay(ms: number): number { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function addDays(ms: number, n: number): number { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); }
export function atMinutes(dayMs: number, minutes: number): number { const d = new Date(startOfDay(dayMs)); d.setMinutes(minutes); return d.getTime(); }
export function minutesOfDay(ms: number): number { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); }
export function weekday(ms: number): number { return new Date(ms).getDay(); }
/** The day this weekday comes next: today when it is that weekday. */
export function nextWeekday(now: number, wd: number): number { return addDays(startOfDay(now), (wd - weekday(now) + 7) % 7); }
export function dayKey(ms: number): string { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function sameDay(a: number, b: number): boolean { return dayKey(a) === dayKey(b); }
export function daysBetween(a: number, b: number): number { return Math.round((startOfDay(b) - startOfDay(a)) / (24 * HOUR)); }
export function ceilTo(ms: number, stepMin = 15): number { const step = stepMin * MIN; return Math.ceil(ms / step) * step; }
export function round15(min: number): number { return Math.round(min / 15) * 15; }
export function floor15(min: number): number { return Math.floor(min / 15) * 15; }
export function mondayOf(ms: number): number { const d = startOfDay(ms); const wd = weekday(d); return addDays(d, wd === 0 ? -6 : 1 - wd); }

/** The user's clock: 12-hour ("5:30 PM") unless they picked 24-hour ("17:30"). Set once from the saved setting. */
let clock12 = true;
export function setClock12(on: boolean): void { clock12 = on; }
export function isClock12(): boolean { return clock12; }

export function fmtClock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  if (!clock12) return `${h}:${pad(m % 60)}`;
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m % 60)}\u00a0${h < 12 ? "AM" : "PM"}`;   // no line ends between the two
}
/** For tight spots: "6 PM" for 6:00 PM. The 24-hour clock stays "18:00". */
export function fmtShort(minutes: number): string { return clock12 ? fmtClock(minutes).replace(":00", "") : fmtClock(minutes); }
/** An end time: the end of the day is "24:00" (or "Midnight"), not "0:00". Past it, it is the next day's time. */
export function fmtEnd(minutes: number): string { return minutes === 1440 ? (clock12 ? "Midnight" : "24:00") : fmtClock(minutes); }
/** Two times side by side. AM or PM is said once when they share it: "5:30 – 6:30 PM", but "11:00 AM – 1:00 PM". */
export function fromTo(a: string, b: string): string { return `${clock12 && a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} – ${b}`; }
/** A fixed time's hours: "18:00 – 19:30", or "All day". */
export function fmtSpan(start: number, end: number): string { return start === 0 && end === 1440 ? "All day" : fromTo(fmtClock(start), fmtEnd(end)); }
export function fmtTime(ms: number): string { return fmtClock(minutesOfDay(ms)); }
export function fmtRange(a: number, b: number): string { return fromTo(fmtTime(a), fmtTime(b)); }
/** Words that stay on one line together: "24 h", "18:00 – 19:00", "Sun 3 Jan" (a dash needs its own mark, or a line may end after it). */
export const whole = (t: string) => t.replace(/ /g, "\u00a0").replace(/–/g, "–\ufeff");

export function fmtDur(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r} m`;
  return r ? `${h} h ${r} m` : `${h} h`;
}
export function fmtDay(ms: number): string { return WD[weekday(ms)]; }
export function fmtDate(ms: number): string { const d = new Date(ms); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; }
export function fmtDayDate(ms: number): string { return `${fmtDay(ms)} ${fmtDate(ms)}`; }
export function fmtLong(ms: number): string { const d = new Date(ms); return `${WD_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`; }
/** "today" / "tomorrow" in lower case for use mid-sentence; dates keep their capitals. */
export function relDayLower(ms: number, now: number): string {
  const r = relDay(ms, now);
  return r === "Today" || r === "Tomorrow" || r === "Yesterday" ? r.toLowerCase() : r;
}
export function relDay(ms: number, now: number): string {
  const n = daysBetween(now, ms);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return fmtDayDate(ms);
}
export function partOfDay(ms: number): "Morning" | "Afternoon" | "Evening" {
  const m = minutesOfDay(ms);
  return m < 12 * 60 ? "Morning" : m < 17 * 60 ? "Afternoon" : "Evening";
}

/**
 * The day a moment belongs to. A day ends at bedtime, not at 0:00: for someone who sleeps at 2:30,
 * 1:00 on Wednesday is still Tuesday. With a bedtime before midnight this is simply the calendar day.
 */
export function dayOf(ms: number, p: { sleep: number; wake: number; late?: { day: string; until: number } }): number {
  const day = startOfDay(ms);
  // a late night: until its new bedtime, the small hours still belong to the evening before
  const prev = addDays(day, -1);
  if (p.late && p.late.day === dayKey(prev) && ms < atMinutes(prev, p.late.until)) return prev;
  return p.sleep <= p.wake && minutesOfDay(ms) < p.sleep ? addDays(day, -1) : day;
}

/** The same for the screens, with the user's own sleep times (set when the plan is loaded). */
let night: { sleep: number; wake: number; late?: { day: string; until: number } } = { sleep: 1440, wake: 0 };
export function setNight(p: { sleep: number; wake: number; late?: { day: string; until: number } }): void { night = { sleep: p.sleep, wake: p.wake, late: p.late }; }
export function planDay(ms: number): number { return dayOf(ms, night); }
export const samePlanDay = (a: number, b: number): boolean => planDay(a) === planDay(b);
/** "Today", "Thu 3 Dec" and so on for a session; after midnight "Tonight" or "Thu 3 Dec night", so 0:30 is never read as the wrong day. */
export function relSession(ms: number, now: number): string {
  const day = planDay(ms);
  const r = relDay(day, planDay(now));
  if (startOfDay(ms) === day) return r;
  return r === "Today" ? "Tonight" : r === "Yesterday" ? "Last night" : `${r} night`;
}
export function relSessionLower(ms: number, now: number): string {
  const r = relSession(ms, now);
  return /^(Today|Tonight|Tomorrow|Yesterday|Last)/.test(r) ? r[0].toLowerCase() + r.slice(1) : r;
}
