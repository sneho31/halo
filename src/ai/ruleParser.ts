/* Rule-based task parser (step 1 of parseTask). The on-device and cloud models
   fill the gaps later; until then a small keyword list guesses, and its answers are marked "my guess". */

import type { TaskType } from "../engine/types";
import { addDays, atMinutes, dayKey, minutesOfDay, mondayOf, sameDay, startOfDay, weekday } from "../engine/time";

export type ChipState = "solid" | "assumed" | "check";
export type Range = [number, number];

export interface Parsed {
  kind: "task" | "commitment";
  title: string;
  deadline?: number;
  deadlineState: ChipState | "missing";
  estimate?: number;
  effortState: ChipState;
  urgent: boolean;
  type: TaskType;
  highlights: [number, number][];
  /** Where the day, the time of day and the length sit in the text ("by Friday", "at 5pm", "about 3 hours"): a tapped answer is written over them. */
  said: Partial<Record<"day" | "time" | "length", Range>>;
  /** No words were left for a name ("by Friday, 3 hours"). */
  unnamed?: boolean;
  /** "Remind me to …" with no length: a reminder at a time, not work to plan. */
  remind?: boolean;
  /** The words named a time that has already passed ("by yesterday"): the deadline is set to today and HALO asks. */
  past?: boolean;
  commitment?: { days: number[]; start: number; end: number; date?: string; timeAssumed?: boolean };
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
  // common misspellings, so "by wensday" is still a date
  mondy: 1, monady: 1, tuseday: 2, tusday: 2, teusday: 2, wensday: 3, wendsday: 3, wednsday: 3, wedensday: 3, wednesay: 3,
  thurday: 4, thrusday: 4, thursady: 4, firday: 5, fridy: 5, saterday: 6, satuday: 6, saturaday: 6, sundy: 0,
};
const WD_RE = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");
/** Short and misspelled ways to say today, tonight and tomorrow. */
const REL: Record<string, "today" | "tonight" | "tomorrow"> = {
  today: "today", tdy: "today", "2day": "today", tonight: "tonight", tonite: "tonight", "2nite": "tonight",
  tomorrow: "tomorrow", tmrw: "tomorrow", tmr: "tomorrow", tmrow: "tomorrow", tmw: "tomorrow", tomorow: "tomorrow",
  tommorow: "tomorrow", tommorrow: "tomorrow", tomorrrow: "tomorrow", "2moro": "tomorrow", "2morrow": "tomorrow",
};
const REL_RE = [...Object.keys(REL), "yesterday"].sort((a, b) => b.length - a.length).join("|");

/** Typos in common task words, fixed in the title at once (the on-phone AI fixes the rest). Never changes a highlight. */
const TYPOS: Record<string, string> = {
  reprot: "report", rport: "report", repot: "report", raport: "report",
  presentaton: "presentation", presentaion: "presentation", presntation: "presentation", presetation: "presentation", presenation: "presentation",
  assigment: "assignment", assignmnet: "assignment", asignment: "assignment", assignemnt: "assignment",
  homwork: "homework", homewrok: "homework", hoemwork: "homework",
  meetng: "meeting", meting: "meeting", meeitng: "meeting",
  emial: "email", emali: "email", eamil: "email",
  excercise: "exercise", exersice: "exercise", exercize: "exercise",
  studdy: "study", stuyd: "study", sutdy: "study",
  chapetr: "chapter", chaptr: "chapter", chpater: "chapter",
  finsh: "finish", finsih: "finish", fnish: "finish",
  revison: "revision", revsion: "revision",
  projcet: "project", porject: "project", projet: "project",
  grocerys: "groceries", groceires: "groceries",
  laundary: "laundry", landry: "laundry",
  apointment: "appointment", appointmnet: "appointment",
  practce: "practice", pratice: "practice",
  wirte: "write", wrtie: "write", reaserch: "research", reseach: "research", resarch: "research",
  teh: "the", adn: "and", wiht: "with",
};
/** The title with known typos fixed, keeping a capital letter where there was one. */
export function fixTypos(title: string): string {
  return title.replace(/[A-Za-z]+/g, (w) => {
    const fix = TYPOS[w.toLowerCase()];
    if (!fix) return w;
    return w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
  });
}

const DAY_WORDS = "today|tdy|tonight|tonite|tomorrow|tmrw|tmr|tomorow|tommorow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thurs?|fri|sat|sun";
const LENGTH_WORDS = "(?:\\d+(?:\\.\\d+)?\\s*(?:hours?|hrs?|h|minutes?|mins?|m)\\b|(?:one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty(?:[- ]five)?|fifty|ninety)(?:\\s+and\\s+a\\s+half)?\\s+(?:hours?|hrs?|minutes?|mins?)\\b|(?:three quarters|a quarter|quarter|half) (?:of )?an hour|an hour\\b|a couple (?:of )?hours|a few hours)";
/** The small words people put around a name, in the order they are taken out. */
const SMALL_WORDS: [RegExp, string][] = [
  [/^\s*(?:(?:ok|okay|hey|hi|so|um+|uh+|ugh|well|please|pls)\b[\s,]*)+/i, ""],
  [/^\s*(?:(?:can|could) you (?:please )?)?(?:remind me (?:to|about)|(?:set|add) (?:me )?(?:a |an )?reminder (?:to|for|about)|reminder(?: to| for| about|:)|don'?t (?:let me )?forget to|remember to)\s+/i, ""],
  [/^\s*(?:(?:i|we)(?:'ve|'m|'d|'ll| have| am| would| will)?\s+)?(?:(?:really|still|also|just|finally)\s+)*(?:need(?:s)? to|have to|has to|got to|gotta|want to|wanna|like to|going to|gonna|plan to|must|should)\s+(?:(?:really|still|also|just|finally)\s+)*/i, ""],
  [new RegExp(`\\b(${DAY_WORDS})\\s+(?:early\\s+)?(?:morning|afternoon|evening|night|noon)\\b`, "gi"), "$1"],
  [/\bby (?:the )?end of (?=this week|the week|next week|today|tomorrow)/gi, "by "],
  // "and it will probably take me about" in front of a length
  [new RegExp(`(?:[\\s,;.]+(?:and|but|which|that|it|this|its|it's|it'll|that'll|i|we|should|shouldn't|will|would|might|may|could|can|probably|maybe|perhaps|likely|like|think|guess|say|i'd|take|takes|taking|need|needs|be|is|me|us|for|total|about|around|roughly|approximately|some|only|just|more|than))+(?=[\\s,]+${LENGTH_WORDS})`, "gi"), ""],
  [/\s+(?:is|are|it's|its|which is|that is|and it's|and is)(?=\s+(?:due|needed|for|on|by|before)\b)/gi, ""],
];
/** "Remind me to call mum at 5pm", "Set a reminder for the exam", "Reminder: pay rent" */
const REMIND = /\bremind me\b|\b(?:set|add) (?:me )?(?:a |an )?reminder\b|^\s*reminder\b/i;
/** The same words left in front of a name once the time between them is taken out ("Remind me at 5pm to call mum"). */
export const withoutRemind = (name: string) => name.replace(/^\s*(?:(?:can|could) you (?:please )?)?(?:remind me|(?:set|add) (?:me )?(?:a |an )?reminder|reminder)\b[\s,:]*(?:(?:to|about|for|that)\s+)?/i, "");
/** A typed or spoken sentence without its small words ("I gotta", "which will take", "is due"), so the name comes out clean. */
export const tidyWords = (text: string) => SMALL_WORDS.reduce((t, [find, put]) => t.replace(find, put), text.replace(/[’`]/g, "'"));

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

/** "at 5", "at 5 o'clock", "at 5 in the morning": an hour alone. Only before the end, a comma or a small word, so "at 5 Lake Road" stays in the name. */
const BARE_HOUR = new RegExp(`(?<!\\blook(?:ing)?\\s+)\\bat\\s+([01]?\\d|2[0-3])(?:\\s*o['’]?clock)?(?:\\s+(?:in the|at|this)\\s+(?:morning|afternoon|evening|night)\\b)?(?=\\s*(?:$|[,;!?)]|\\.(?!\\d))|\\s+(?:to(?!\\s+\\d)|about|on|by|for|and|that|this|next|every|urgent|asap|${DAY_WORDS})\\b)`, "i");
/** The part of the day in "tomorrow morning", "in the evening", "tonight". Not in "the morning report". */
const DAY_PART = new RegExp(`\\b(?:(?:in the|this|at|${DAY_WORDS})\\s+(?:early\\s+)?(morning|afternoon|evening|night)|(tonight|tonite|2nite))\\b`, "i");

/** Minutes for an hour said alone. The part of the day decides; without one, "at 8" said at 14:00 for today is 20:00. */
function parseBareHour(h: string, text: string, today: boolean, now: number): number {
  const hour = Number(h), part = DAY_PART.exec(text), word = (part?.[1] ?? (part ? "night" : "")).toLowerCase();
  if (hour === 0 || hour > 12) return hour * 60;
  if (word === "morning") return (hour % 12) * 60;
  if (word === "afternoon") return (hour % 12 + 12) * 60;
  if (word) return (hour % 12 + (hour === 12 || (word === "night" && hour < 5) ? 24 : 12)) * 60;   // "tonight at 1" is after midnight
  const mins = parseClock(h);
  return today && hour < 12 && mins < 720 && mins <= minutesOfDay(now) ? mins + 720 : mins;
}

/**
 * Two times with "to" between them, in minutes from the 0:00 of the day it starts on (over 1440 when it ends the next
 * day). "9pm to 1" and "9 to 1am" both end at 1:00 the next morning, "9 to 5" at 17:00: a time that can mean both
 * halves of the day is the one that keeps it short.
 */
function parseRange(h1: string, m1: string | undefined, ap1: string | undefined, h2: string, m2: string | undefined, ap2: string | undefined): { start: number; end: number } {
  const clock24 = (h: string) => Number(h) === 0 || Number(h) > 12;
  const until = (from: number, to: number) => (to - from + 1440) % 1440 || 1440;
  const nearer = (m: number, far: (m: number) => number) => [m, (m + 720) % 1440].sort((x, y) => far(x) - far(y))[0];
  let start = parseClock(h1, m1, ap1), end = parseClock(h2, m2, ap2);
  if (!ap1 && !clock24(h1) && ap2) start = nearer(start, (x) => until(x, end));
  else if (!ap1 && !clock24(h1) && clock24(h2)) start = Number(h1) * 60 + Number(m1 ?? 0);   // "6 to 18:00" is a 24-hour clock
  else if (!ap2 && !clock24(h2)) end = nearer(end, (x) => until(start, x));
  return { start, end: start + (start === end ? 60 : until(start, end)) };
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

/** Reads the dates, the length and the flags. `rest` is what is left over: the words of the name. */
function scan(text: string, now: number, remind = false) {
  const cut: Range[] = [];
  const hl: Range[] = [];
  const said: Parsed["said"] = {};
  const mark = (start: number, core: string, full: string, part?: keyof Parsed["said"]) => {
    cut.push([start, start + full.length]);
    const at = start + full.toLowerCase().indexOf(core.toLowerCase());
    if (core) hl.push([at, at + core.length]);
    if (part) said[part] = [start + full.length - full.trimStart().length, start + full.trimEnd().length];
  };

  let estimate: number | undefined;
  let deadline: number | undefined;
  let deadlineState: Parsed["deadlineState"] = "missing";
  let past = false;
  let urgent = false;
  let commitment: Parsed["commitment"];

  // ---- repeating commitment: "every Tuesday 18:00 to 19:00"
  const ev = new RegExp(`\\bevery\\s+((?:(?:${WD_RE})(?:s)?(?:\\s*(?:,|and)\\s*)?)+|day|weekday)\\b(?:\\s*(?:at|from)?\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?(?:\\s*(?:-|–|to|until)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?)?)?`, "i").exec(text);
  if (ev) {
    const word = ev[1].toLowerCase();
    const days = word === "day" ? [0, 1, 2, 3, 4, 5, 6] : word === "weekday" ? [1, 2, 3, 4, 5]
      : [...new Set((word.match(new RegExp(WD_RE, "g")) ?? []).map((w) => WEEKDAYS[w]))];
    const timeGiven = !!ev[2];
    const range = ev[5] ? parseRange(ev[2], ev[3], ev[4]?.toLowerCase(), ev[5], ev[6], ev[7]?.toLowerCase()) : null;
    const start = range?.start ?? (timeGiven ? parseClock(ev[2], ev[3], ev[4]?.toLowerCase()) : 18 * 60);
    let end = range?.end ?? start + 60;
    if (!timeGiven) {
      // no time said: HALO guesses 18:00 and shows it as a guess; a stated length ("for 30 minutes") sets the duration
      const len = /\b(?:for\s+)?(\d+)\s*(minutes|mins|min|hours|hour|hrs|hr|h)\b/i.exec(text);
      if (len) { const n = Number(len[1]); end = start + (/^h/i.test(len[2]) ? n * 60 : n); mark(len.index, len[0], len[0]); }
    }
    commitment = { days, start, end: end > start ? Math.min(end, start + 1440) : start + 60, timeAssumed: !timeGiven };
    mark(ev.index, ev[0].replace(/^every\s+/i, ""), ev[0]);
  }

  // ---- a one-off fixed time: "Team meeting Thursday 3pm to 4pm" (needs am/pm or minutes, so "2-3 hours" is not a time)
  const rng = !commitment ? /\b(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b(?!\s*(?:hours?|hrs?|h\b|minutes?|mins?|m\b))/i.exec(text) : null;
  const oneOff = !!rng && !!(rng[2] || rng[3] || rng[5] || rng[6]);

  // ---- "remind me in 20 minutes", "in half an hour": a time from now, not a length
  const soon = remind && !commitment ? new RegExp(`\\bin\\s+(?:(half an hour)|(an?|\\d+(?:\\.\\d+)?|${NUM_RE})\\s*(hours?|hrs?|h|minutes?|mins?|m)\\b)`, "i").exec(text) : null;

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
  if (soon) {
    const w = soon[2]?.toLowerCase().replace("-", " ") ?? "", n = /^an?$/.test(w) ? 1 : WORD_NUM[w] ?? Number(w);
    deadline = now + (soon[1] ? 30 : /^h/i.test(soon[3]) ? n * 60 : n) * 60_000;
    deadlineState = "solid";
    mark(soon.index, soon[0], soon[0], "time");
  } else if (durH && !commitment) {
    estimate = Math.round(Number(durH[1]) * 60 + (durH[2] ? Number(durH[2]) : durH[3] ? Number(durH[3]) : 0));
    mark(durH.index, durH[0].replace(/^\s*(about|around|roughly|approx\.?|~)\s*/i, "").trim(), durH[0], "length");
  } else if (durM && !commitment) {
    estimate = Number(durM[1]);
    mark(durM.index, durM[0].replace(/^\s*(about|around|roughly|~)\s*/i, "").trim(), durM[0], "length");
  } else if (durWord) {
    const w = durWord[1].toLowerCase();
    const plus = /an hour and ([a-z0-9]+(?:[- ]five)?) min/.exec(w);
    estimate = w.startsWith("three quarters") ? 45 : w.includes("quarter of an hour") ? 15 : w === "half an hour" ? 30 : w === "an hour" ? 60
      : w === "an hour and a half" ? 90 : w === "an hour and a quarter" ? 75
      : plus ? 60 + (WORD_NUM[plus[1].replace("-", " ")] ?? Number(plus[1])) : w.startsWith("a couple") ? 120 : 180;
    mark(durWord.index, durWord[1], durWord[0], "length");
  } else if (durNum && !commitment) {
    const n = WORD_NUM[durNum[1].toLowerCase().replace("-", " ")] ?? 0;
    const hours = /^h/i.test(durNum[3]);
    estimate = Math.round((n + (durNum[2] ? 0.5 : 0)) * (hours ? 60 : 1));
    mark(durNum.index, durNum[0].replace(/^\s*(about|around)\s*/i, "").trim(), durNum[0], "length");
  }

  // ---- deadline
  if (!commitment && !soon) {
    const rel = new RegExp(`\\b(?:(?:by|before|due|until|for)\\s+)?(${REL_RE})\\b`, "i").exec(text);
    const wds = [...text.matchAll(new RegExp(`\\b(?:(?:by|before|on|due|until|for)\\s+)?(?:(this|next|coming)\\s+)?(${WD_RE})\\b`, "gi"))];
    // "slides for Monday meeting", "Monday's meeting": the day describes the next word and stays in the name.
    // In "slides for Monday meeting by Thursday" the date is Thursday.
    const describes = (m: RegExpMatchArray) => {
      const next = text.slice(m.index! + m[0].length);
      return /^['’]s\s+[a-z]/i.test(next) || (/^for\s/i.test(m[0]) && /^\s+(?!(?:at|by|before|and|or|about|around|morning|afternoon|evening|night|noon)\b)[a-z]/i.test(next));
    };
    const keep = (m: RegExpMatchArray, day: string) => { const at = m.index! + m[0].toLowerCase().lastIndexOf(day.toLowerCase()); hl.push([at, at + day.length]); };
    const wdm = wds.find((m) => !describes(m)) ?? wds[0];
    const inN = /\b(?:in|within)\s+(\d+|a|an|one|two|three|four)\s+(days?|weeks?)\b/i.exec(text);
    const ord = /\b(?:(?:by|before|on|due|until)\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)\b/i.exec(text);
    const num = /\b(?:(?:by|before|on|due|until)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i.exec(text);
    const dm = new RegExp(`\\b(?:(?:by|before|on|due|until)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MON_RE})\\b`, "i").exec(text);
    const md = new RegExp(`\\b(?:(?:by|before|on|due|until)\\s+)?(${MON_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "i").exec(text);
    const vague = /\b(?:(?:by|before|sometime|over|on)\s+)?(next week|this week|end of (?:the )?week|soon|later this week|next weekend|(?:this |the )?weekend)\b/i.exec(text);
    // "tomorrow's agenda by Friday": the other date is the one that counts
    const relIsDate = rel && !(describes(rel) && (dm || md || num || ord || inN || wds.some((m) => !describes(m))));
    if (relIsDate) {
      const said = rel[1].toLowerCase();
      const w = said === "yesterday" ? said : REL[said];
      deadline = endOfDay(w === "tomorrow" ? addDays(now, 1) : now);
      deadlineState = w === "yesterday" ? "check" : "solid";
      if (describes(rel)) keep(rel, rel[1]); else mark(rel.index, rel[1], rel[0], "day");
      if (w === "yesterday") past = true;   // a date in the past is never planned silently; HALO asks
    } else if (dm || md) {
      const m = (dm ?? md)!;
      const day = Number(dm ? dm[1] : md![2]);
      const mon = MONTH[(dm ? dm[2] : md![1]).toLowerCase()];
      const y = new Date(now).getFullYear();
      let d = new Date(y, mon, day).getTime();
      if (d < startOfDay(now)) d = new Date(y + 1, mon, day).getTime();
      deadline = endOfDay(d); deadlineState = "solid";
      mark(m.index, m[0].replace(/^(by|before|on|due|until)\s+/i, ""), m[0], "day");
    } else if (num && Number(num[1]) >= 1 && Number(num[2]) >= 1 && (Number(num[1]) <= 12 || Number(num[2]) <= 12)) {
      // day first ("15/12"), as written in Bangladesh and the UK; US order or an ambiguous pair is asked about
      const a = Number(num[1]), b = Number(num[2]);
      const us = b > 12;
      const day = us ? b : a, mon = (us ? a : b) - 1;
      const y = num[3] ? (num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3])) : new Date(now).getFullYear();
      let d = new Date(y, mon, day).getTime();
      if (!num[3] && d < startOfDay(now)) d = new Date(y + 1, mon, day).getTime();
      deadline = endOfDay(d); deadlineState = us || (a <= 12 && b <= 12 && a !== b) ? "check" : "solid";
      mark(num.index, num[0].replace(/^(by|before|on|due|until)\s+/i, ""), num[0], "day");
    } else if (ord) {
      const now0 = new Date(now);
      let d = new Date(now0.getFullYear(), now0.getMonth(), Number(ord[1])).getTime();
      if (d < startOfDay(now)) d = new Date(now0.getFullYear(), now0.getMonth() + 1, Number(ord[1])).getTime();
      deadline = endOfDay(d); deadlineState = "solid";
      mark(ord.index, ord[0].replace(/^(by|before|on|due|until)\s+/i, ""), ord[0], "day");
    } else if (wdm) {
      let d = nextWeekday(now, WEEKDAYS[wdm[2].toLowerCase()]);
      const qual = wdm[1]?.toLowerCase();
      // "next Tuesday": next week's Tuesday when this week's is still to come; said after it, the coming one. Ask either way.
      if (qual === "next") { if (mondayOf(d) === mondayOf(now)) d = addDays(d, 7); deadlineState = "check"; }
      // "Monday" said on a Monday usually means next week: ask. Not in the small hours, when it is still the night before.
      else if (sameDay(d, now) && qual !== "this" && minutesOfDay(now) >= DAY_TURNS) { d = addDays(d, 7); deadlineState = "check"; }   // "Monday" said on a Monday usually means next week: ask
      else deadlineState = "solid";
      deadline = endOfDay(d);
      if (describes(wdm)) keep(wdm, wdm[2]);
      else mark(wdm.index!, (wdm[1] ? `${wdm[1]} ` : "") + wdm[2], wdm[0], "day");
    } else if (inN) {
      const k = /^\d+$/.test(inN[1]) ? Number(inN[1]) : ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 } as Record<string, number>)[inN[1].toLowerCase()];
      deadline = endOfDay(addDays(now, /^w/i.test(inN[2]) ? k * 7 : k)); deadlineState = "solid"; mark(inN.index, inN[0], inN[0], "day");
    } else if (vague) {
      const w = vague[1].toLowerCase();
      const sunday = nextWeekday(now, 0);
      // "weekend" ends on Sunday here; HALO asks (check), since some weekends are Friday and Saturday
      deadline = endOfDay(w === "next week" || w === "next weekend" ? addDays(sunday, 7) : w === "soon" ? addDays(now, 3) : sunday);
      deadlineState = "check"; mark(vague.index, vague[1], vague[0], "day");
    }
  }

  // ---- a time of day: "tomorrow at 5pm", "by Thursday 6pm", "at 17:00"
  if (!commitment && !oneOff && !soon) {
    const tod = /\b(?:(?:at|by|before)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text) ?? /\b(?:at|by|before)\s+(\d{1,2}):(\d{2})\b/i.exec(text);
    const bare = tod ? null : BARE_HOUR.exec(text), time = tod ?? bare;
    if (time) {
      const mins = bare ? parseBareHour(bare[1], text, deadline == null || sameDay(deadline, now), now) : parseClock(time[1], time[2], time[3]?.toLowerCase());
      if (deadline != null) deadline = atMinutes(startOfDay(deadline), mins);
      else {
        const today = atMinutes(startOfDay(now), mins);
        deadline = today > now ? today : atMinutes(addDays(startOfDay(now), 1), mins);
        deadlineState = "solid";
      }
      mark(time.index, time[0].replace(/^(at|by|before)\s+/i, ""), time[0], "time");
    }
  }
  // a time that has already passed today ("today at 5pm" said at 7pm) is asked about too
  if (deadline != null && deadline < now) { past = true; deadline = endOfDay(now); deadlineState = "check"; }
  if (oneOff && rng && !commitment) {
    const day = deadline != null ? startOfDay(deadline) : startOfDay(now);
    commitment = { days: [], date: dayKey(day), ...parseRange(rng[1], rng[2], rng[3]?.toLowerCase(), rng[4], rng[5], rng[6]?.toLowerCase()), timeAssumed: false };
    deadline = undefined; deadlineState = "missing";
    mark(rng.index, rng[0], rng[0]);
  }

  // ---- urgent: the one flag that changes the plan (its sessions are never pushed later)
  const urg = /\b(urgent|asap|as soon as possible)\b/i.exec(text);
  if (urg) { urgent = true; mark(urg.index, urg[1], urg[0]); }

  // ---- what is left: the words of the name
  let rest = "";
  const sorted = [...cut].sort((a, b) => a[0] - b[0]);
  let pos = 0;
  for (const [s, e] of sorted) { if (s > pos) rest += text.slice(pos, s) + " "; pos = Math.max(pos, e); }
  rest += text.slice(pos);
  rest = rest.replace(/[,.;:!]+/g, " ").replace(/(^|\s)'s\b/g, "")
    .replace(/\b(by|before|due|on|about|around|for|it|takes?|will take|and|at|from|to|until|in)\s*$/i, "")
    .replace(/\s+(by|before|due|on|about|around|for|takes?|and|at|in)(\s+(by|before|due|on|about|around|for|takes?|and|at|in))*\s*$/i, "")
    .replace(/^\s*(i need to|i have to|need to|have to|remember to|please)\s+/i, "")
    .replace(/\s+/g, " ").trim();
  return { rest, hl, said, estimate, deadline, deadlineState, past, urgent, commitment };
}

export function parseTask(text: string, now: number): Parsed {
  const asked = REMIND.test(text);
  const { hl, said, deadline, deadlineState, past, urgent, commitment, ...all } = scan(text, now, asked);
  // the name comes from the sentence without its small words; everything else from the sentence as typed
  const name = scan(tidyWords(text), now, asked).rest, rest = asked ? withoutRemind(name) : name;
  let { estimate } = all;
  const fixed = fixTypos(rest);
  const title = fixed ? fixed[0].toUpperCase() + fixed.slice(1) : commitment ? "Fixed time" : "New task";
  if (rest && !commitment) {   // highlights follow the words as typed, typos and all
    const lower = text.toLowerCase().replace(/[’`]/g, "'");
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
    title, deadline, deadlineState, past, estimate, effortState, urgent, type,
    highlights: mergeRanges(hl), said, unnamed: !fixed || undefined, commitment,
    ...(asked && !commitment && effortState === "assumed" ? { remind: true } : {}),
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
