/* Rule-based task parser (step 1 of parseTask). The on-device and cloud models
   fill the gaps later; until then a small keyword list guesses, and its answers are marked "my guess". */

import type { Priority, TaskType } from "../engine/types";
import { addDays, atMinutes, dayKey, minutesOfDay, mondayOf, sameDay, startOfDay, weekday } from "../engine/time";

export type ChipState = "solid" | "assumed" | "check";

export interface Parsed {
  kind: "task" | "commitment";
  title: string;
  deadline?: number;
  deadlineState: ChipState | "missing";
  estimate?: number;
  effortState: ChipState;
  priority: Priority;
  priorityState: ChipState;
  urgent: boolean;
  type: TaskType;
  highlights: [number, number][];
  /** The words named a time that has already passed ("by yesterday"): the deadline is set to today and HALO asks. */
  past?: boolean;
  commitment?: { days: number[]; start: number; end: number; date?: string; timeAssumed?: boolean };
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};
const WD_RE = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|tues|thurs|thur|mon|tue|wed|thu|fri|sat|sun";
const MONTH: Record<string, number> = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5, july: 6, jul: 6,
  august: 7, aug: 7, september: 8, sept: 8, sep: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
};
const MON_RE = "january|february|march|april|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";

const endOfDay = (day: number) => atMinutes(day, 23 * 60 + 59);

const WORD_NUM: Record<string, number> = {
  "a couple of": 2, "a couple": 2, "a few": 3, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, "forty five": 45, forty: 40, fifty: 50, ninety: 90,
};
const NUM_RE = "a couple of|a couple|a few|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty[- ]five|forty|fifty|ninety";
/** Before this time it is still "last night": "Friday" said at 1:30 on a Friday means the coming day, not next week. */
const DAY_TURNS = 5 * 60;

function nextWeekday(now: number, wd: number): number {
  const today = startOfDay(now);
  const diff = (wd - weekday(today) + 7) % 7;
  return addDays(today, diff);
}

function parseClock(h: string, m?: string, ap?: string): number {
  let hour = Number(h) % 24;
  const minute = m ? Number(m) : 0;
  if (ap === "pm" && hour < 12) hour += 12;
  if (ap === "am" && hour === 12) hour = 0;
  if (!ap && hour > 0 && hour < 7) hour += 12; // "gym at 6" means 18:00
  return hour * 60 + minute;
}

function guessEffort(title: string, type: TaskType): number {
  const t = title.toLowerCase();
  if (/(proposal|essay|thesis|report)/.test(t)) return 240;
  if (/(slides|presentation|deck)/.test(t)) return 180;
  if (/(exam|test|revise|revision)/.test(t)) return 300;
  if (/(email|call|book|pay|buy|groceries|laundry|tidy|clean)/.test(t)) return 30;
  if (type === "learning") return 120;
  if (type === "routine") return 45;
  return 120;
}

export function classify(title: string): TaskType {
  const t = title.toLowerCase();
  if (/(study|learn|read|revise|revision|exam|course|practice|practise|chapter|lesson|spanish|vocab)/.test(t)) return "learning";
  if (/(groceries|email|call|clean|laundry|pay|book|buy|tidy|cook|errand|bank|reply|plan tomorrow)/.test(t)) return "routine";
  return "focus";
}

export function parseTask(text: string, now: number): Parsed {
  const lower = text.toLowerCase();
  const cut: [number, number][] = [];
  const hl: [number, number][] = [];
  const mark = (start: number, core: string, full: string) => {
    cut.push([start, start + full.length]);
    const at = start + full.toLowerCase().indexOf(core.toLowerCase());
    if (core) hl.push([at, at + core.length]);
  };

  let estimate: number | undefined;
  let deadline: number | undefined;
  let deadlineState: Parsed["deadlineState"] = "missing";
  let past = false;
  let priority: Priority = "normal";
  let priorityState: ChipState = "assumed";
  let urgent = false;
  let commitment: Parsed["commitment"];

  // ---- repeating commitment: "every Tuesday 18:00 to 19:00"
  const ev = new RegExp(`\\bevery\\s+((?:(?:${WD_RE})(?:s)?(?:\\s*(?:,|and)\\s*)?)+|day|weekday)\\b(?:\\s*(?:at|from)?\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?(?:\\s*(?:-|–|to|until)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?)?)?`, "i").exec(text);
  if (ev) {
    const word = ev[1].toLowerCase();
    const days = word === "day" ? [0, 1, 2, 3, 4, 5, 6] : word === "weekday" ? [1, 2, 3, 4, 5]
      : [...new Set((word.match(new RegExp(WD_RE, "g")) ?? []).map((w) => WEEKDAYS[w]))];
    const timeGiven = !!ev[2];
    const start = timeGiven ? parseClock(ev[2], ev[3], ev[4]?.toLowerCase()) : 18 * 60;
    let end = ev[5] ? parseClock(ev[5], ev[6], ev[7]?.toLowerCase() ?? ev[4]?.toLowerCase()) : start + 60;
    if (!timeGiven) {
      // no time said: HALO guesses 18:00 and shows it as a guess; a stated length ("for 30 minutes") sets the duration
      const len = /\b(?:for\s+)?(\d+)\s*(minutes|mins|min|hours|hour|hrs|hr|h)\b/i.exec(text);
      if (len) { const n = Number(len[1]); end = start + (/^h/i.test(len[2]) ? n * 60 : n); mark(len.index, len[0], len[0]); }
    }
    commitment = { days, start, end: end > start ? end : start + 60, timeAssumed: !timeGiven };
    mark(ev.index, ev[0].replace(/^every\s+/i, ""), ev[0]);
  }

  // ---- a one-off fixed time: "Team meeting Thursday 3pm to 4pm" (needs am/pm or minutes, so "2-3 hours" is not a time)
  const rng = !commitment ? /\b(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b(?!\s*(?:hours?|hrs?|h\b|minutes?|mins?|m\b))/i.exec(text) : null;
  const oneOff = !!rng && !!(rng[2] || rng[3] || rng[5] || rng[6]);

  // ---- effort
  // "1 hr 15" counts the bare 15 as minutes, but only at the end of a phrase ("3 hours 10 pages" stays 3 h)
  const H_RE = /\b(?:about|around|roughly|approx\.?|~)?\s*(\d+(?:\.\d+)?)\s*(?:hours|hour|hrs|hr|h)(?![a-z])(?:\s*(?:and\s*)?(?:(\d{1,2})\s*(?:minutes|mins|min|m)(?![a-z])|(\d{1,2})(?=\s*(?:$|[,.;!?)]))))?/gi;
  const M_RE = /\b(?:about|around|roughly|~)?\s*(\d+)\s*(?:minutes|mins|min|m)(?![a-z])/gi;
  // "50 min each, so 100 minutes": a total after "so" / "in total" wins over the first number
  const pick = (re: RegExp) => {
    const all = [...text.matchAll(re)];
    return all.find((m) => /\b(so|total|in total|altogether|overall)\s*[:=]?\s*$/i.test(text.slice(0, m.index))) ?? all[0] ?? null;
  };
  const durH = pick(H_RE);
  const durM = pick(M_RE);
  // spoken lengths: "two hours", "two and a half hours", "forty five minutes"
  const durNum = new RegExp(`\\b(?:about\\s+|around\\s+)?(${NUM_RE})(\\s+and\\s+a\\s+half)?\\s+(hours?|hrs?|minutes?|mins?)\\b`, "i").exec(text);
  const durWord = /\b(?:about\s+|around\s+)?(three quarters of an hour|a quarter of an hour|quarter of an hour|half an hour|an hour and a half|an hour and a quarter|an hour and (?:fifteen|twenty|thirty|forty[- ]five|\d{1,2}) min(?:ute)?s|an hour|a couple of hours|a couple hours|a few hours)\b/i.exec(text);
  if (durH && !commitment) {
    estimate = Math.round(Number(durH[1]) * 60 + (durH[2] ? Number(durH[2]) : durH[3] ? Number(durH[3]) : 0));
    mark(durH.index, durH[0].replace(/^\s*(about|around|roughly|approx\.?|~)\s*/i, "").trim(), durH[0]);
  } else if (durM && !commitment) {
    estimate = Number(durM[1]);
    mark(durM.index, durM[0].replace(/^\s*(about|around|roughly|~)\s*/i, "").trim(), durM[0]);
  } else if (durWord) {
    const w = durWord[1].toLowerCase();
    const plus = /an hour and ([a-z0-9]+(?:[- ]five)?) min/.exec(w);
    estimate = w.startsWith("three quarters") ? 45 : w.includes("quarter of an hour") ? 15 : w === "half an hour" ? 30 : w === "an hour" ? 60
      : w === "an hour and a half" ? 90 : w === "an hour and a quarter" ? 75
      : plus ? 60 + (WORD_NUM[plus[1].replace("-", " ")] ?? Number(plus[1])) : w.startsWith("a couple") ? 120 : 180;
    mark(durWord.index, durWord[1], durWord[0]);
  } else if (durNum && !commitment) {
    const n = WORD_NUM[durNum[1].toLowerCase().replace("-", " ")] ?? 0;
    const hours = /^h/i.test(durNum[3]);
    estimate = Math.round((n + (durNum[2] ? 0.5 : 0)) * (hours ? 60 : 1));
    mark(durNum.index, durNum[0].replace(/^\s*(about|around)\s*/i, "").trim(), durNum[0]);
  }

  // ---- deadline
  if (!commitment) {
    const rel = /\b(?:(?:by|before|due|until|for)\s+)?(today|tonight|tomorrow|yesterday)\b/i.exec(text);
    const wdm = new RegExp(`\\b(?:(?:by|before|on|due|until|for)\\s+)?(?:(this|next|coming)\\s+)?(${WD_RE})\\b`, "i").exec(text);
    const inN = /\b(?:in|within)\s+(\d+|a|an|one|two|three|four)\s+(days?|weeks?)\b/i.exec(text);
    const ord = /\b(?:(?:by|before|on|due|until)\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)\b/i.exec(text);
    const num = /\b(?:(?:by|before|on|due|until)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i.exec(text);
    const dm = new RegExp(`\\b(?:(?:by|before|on|due|until)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MON_RE})\\b`, "i").exec(text);
    const md = new RegExp(`\\b(?:(?:by|before|on|due|until)\\s+)?(${MON_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i").exec(text);
    const vague = /\b(?:(?:by|before|sometime)\s+)?(next week|this week|end of (?:the )?week|soon|later this week)\b/i.exec(text);
    if (rel) {
      const w = rel[1].toLowerCase();
      deadline = endOfDay(w === "tomorrow" ? addDays(now, 1) : now);
      deadlineState = w === "yesterday" ? "check" : "solid"; mark(rel.index, rel[1], rel[0]);
      if (w === "yesterday") past = true;   // QA decision 5: a date in the past is never planned silently; HALO asks
    } else if (dm || md) {
      const m = (dm ?? md)!;
      const day = Number(dm ? dm[1] : md![2]);
      const mon = MONTH[(dm ? dm[2] : md![1]).toLowerCase()];
      const y = new Date(now).getFullYear();
      let d = new Date(y, mon, day).getTime();
      if (d < startOfDay(now)) d = new Date(y + 1, mon, day).getTime();
      deadline = endOfDay(d); deadlineState = "solid";
      mark(m.index, m[0].replace(/^(by|before|on|due|until)\s+/i, ""), m[0]);
    } else if (num && Number(num[1]) >= 1 && Number(num[2]) >= 1 && (Number(num[1]) <= 12 || Number(num[2]) <= 12)) {
      // day first ("15/12"), as written in Bangladesh and the UK; US order or an ambiguous pair is asked about
      const a = Number(num[1]), b = Number(num[2]);
      const us = b > 12;
      const day = us ? b : a, mon = (us ? a : b) - 1;
      const y = num[3] ? (num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3])) : new Date(now).getFullYear();
      let d = new Date(y, mon, day).getTime();
      if (!num[3] && d < startOfDay(now)) d = new Date(y + 1, mon, day).getTime();
      deadline = endOfDay(d); deadlineState = us || (a <= 12 && b <= 12 && a !== b) ? "check" : "solid";
      mark(num.index, num[0].replace(/^(by|before|on|due|until)\s+/i, ""), num[0]);
    } else if (ord) {
      const now0 = new Date(now);
      let d = new Date(now0.getFullYear(), now0.getMonth(), Number(ord[1])).getTime();
      if (d < startOfDay(now)) d = new Date(now0.getFullYear(), now0.getMonth() + 1, Number(ord[1])).getTime();
      deadline = endOfDay(d); deadlineState = "solid";
      mark(ord.index, ord[0].replace(/^(by|before|on|due|until)\s+/i, ""), ord[0]);
    } else if (wdm) {
      let d = nextWeekday(now, WEEKDAYS[wdm[2].toLowerCase()]);
      const qual = wdm[1]?.toLowerCase();
      // "next Tuesday": next week's Tuesday when this week's is still to come; said after it, the coming one. Ask either way.
      if (qual === "next") { if (mondayOf(d) === mondayOf(now)) d = addDays(d, 7); deadlineState = "check"; }
      // "Monday" said on a Monday usually means next week: ask. Not in the small hours, when it is still the night before.
      else if (sameDay(d, now) && qual !== "this" && minutesOfDay(now) >= DAY_TURNS) { d = addDays(d, 7); deadlineState = "check"; }   // "Monday" said on a Monday usually means next week: ask
      else deadlineState = "solid";
      deadline = endOfDay(d);
      // "slides for Monday meeting": the weekday describes the next word, so it stays in the title (still highlighted)
      const after = text.slice(wdm.index + wdm[0].length);
      if (/^for\s/i.test(wdm[0]) && /^\s+(?!(?:at|by|before|and|or|about|around|morning|afternoon|evening|night|noon)\b)[a-z]/i.test(after)) {
        const at = wdm.index + wdm[0].toLowerCase().lastIndexOf(wdm[2].toLowerCase());
        hl.push([at, at + wdm[2].length]);
      } else mark(wdm.index, (wdm[1] ? `${wdm[1]} ` : "") + wdm[2], wdm[0]);
    } else if (inN) {
      const k = /^\d+$/.test(inN[1]) ? Number(inN[1]) : ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 } as Record<string, number>)[inN[1].toLowerCase()];
      deadline = endOfDay(addDays(now, /^w/i.test(inN[2]) ? k * 7 : k)); deadlineState = "solid"; mark(inN.index, inN[0], inN[0]);
    } else if (vague) {
      const w = vague[1].toLowerCase();
      const sunday = nextWeekday(now, 0);
      deadline = endOfDay(w === "next week" ? addDays(sunday, 7) : w === "soon" ? addDays(now, 3) : sunday);
      deadlineState = "check"; mark(vague.index, vague[1], vague[0]);
    }
  }

  // ---- a time of day: "tomorrow at 5pm", "by Thursday 6pm", "at 17:00"
  if (!commitment && !oneOff) {
    const tod = /\b(?:(?:at|by|before)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text) ?? /\b(?:at|by|before)\s+(\d{1,2}):(\d{2})\b/i.exec(text);
    if (tod) {
      const mins = parseClock(tod[1], tod[2], tod[3]?.toLowerCase());
      if (deadline != null) deadline = atMinutes(startOfDay(deadline), mins);
      else {
        const today = atMinutes(startOfDay(now), mins);
        deadline = today > now ? today : atMinutes(addDays(startOfDay(now), 1), mins);
        deadlineState = "solid";
      }
      mark(tod.index, tod[0].replace(/^(at|by|before)\s+/i, ""), tod[0]);
    }
  }
  // a time that has already passed today ("today at 5pm" said at 7pm) is asked about too
  if (deadline != null && deadline < now) { past = true; deadline = endOfDay(now); deadlineState = "check"; }
  if (oneOff && rng && !commitment) {
    const ap2 = rng[6]?.toLowerCase();
    const ap1 = rng[3]?.toLowerCase() ?? ap2;
    const start = parseClock(rng[1], rng[2], ap1);
    const end = parseClock(rng[4], rng[5], ap2 ?? ap1);
    const day = deadline != null ? startOfDay(deadline) : startOfDay(now);
    commitment = { days: [], date: dayKey(day), start, end: end > start ? end : start + 60, timeAssumed: false };
    deadline = undefined; deadlineState = "missing";
    mark(rng.index, rng[0], rng[0]);
  }

  // ---- priority
  const urg = /\b(urgent|asap|as soon as possible)\b/i.exec(text);
  const hi = /\b(important|high priority)\b/i.exec(text);
  const lo = /\b(low priority|no rush|whenever)\b/i.exec(text);
  if (urg) { urgent = true; priority = "high"; priorityState = "solid"; mark(urg.index, urg[1], urg[0]); }
  else if (hi) { priority = "high"; priorityState = "solid"; mark(hi.index, hi[1], hi[0]); }
  else if (lo) { priority = "low"; priorityState = "solid"; mark(lo.index, lo[1], lo[0]); }

  // ---- title = what is left
  let rest = "";
  const sorted = [...cut].sort((a, b) => a[0] - b[0]);
  let pos = 0;
  for (const [s, e] of sorted) { if (s > pos) rest += text.slice(pos, s) + " "; pos = Math.max(pos, e); }
  rest += text.slice(pos);
  rest = rest.replace(/[,.;:!]+/g, " ")
    .replace(/\b(by|before|due|on|about|around|for|it|takes?|will take|and|at|from|to|until|in)\s*$/i, "")
    .replace(/\s+(by|before|due|on|about|around|for|takes?|and|at|in)(\s+(by|before|due|on|about|around|for|takes?|and|at|in))*\s*$/i, "")
    .replace(/^\s*(i need to|i have to|need to|have to|remember to|please)\s+/i, "")
    .replace(/\s+/g, " ").trim();
  const title = rest ? rest[0].toUpperCase() + rest.slice(1) : commitment ? "Fixed time" : "New task";
  if (rest && !commitment) {
    let cursor = 0;
    let prev: [number, number] | null = null;
    for (const w of rest.toLowerCase().split(" ")) {
      const i = lower.indexOf(w, cursor);
      if (i < 0) continue;
      if (prev && i === prev[1] + 1) prev[1] = i + w.length;
      else { prev = [i, i + w.length]; hl.push(prev); }
      cursor = i + w.length;
    }
  }

  const type = classify(title);
  let effortState: ChipState = "solid";
  if (estimate == null && !commitment) { estimate = guessEffort(title, type); effortState = "assumed"; }

  return {
    kind: commitment ? "commitment" : "task",
    title, deadline, deadlineState, past, estimate, effortState, priority, priorityState, urgent, type,
    highlights: mergeRanges(hl), commitment,
  };
}

function mergeRanges(r: [number, number][]): [number, number][] {
  const s = [...r].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]); else out.push([...x] as [number, number]);
  }
  return out;
}
