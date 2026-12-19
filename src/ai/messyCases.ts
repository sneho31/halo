/*
  Messy sentences, the way people really type or speak. They decide whether the on-device model earns its download.
  The answers were written before any model saw them. Do not tune the prompt or the rules on these:
  that would make the score meaningless. Write new sentences instead.

  Pass rule (fixed in advance): over the 20 sentences and 3 fields (type, minutes, title = 60 points) the model must
  score at least 6 points more than the rules, and must not invent a duration more often than the rules do.
*/
import type { TaskType } from "../engine/types";

export interface MessyCase {
  text: string;
  type: TaskType;
  /** null = the text gives no duration, so none may be invented */
  minutes: number | null;
  /** words the title must keep, and words (dates, durations, filler) it must not contain */
  keep: string[];
  drop: string[];
}

export const MESSY: MessyCase[] = [
  { text: "gotta sort out the car insurance before mom visits, shouldn't take more than a couple hours", type: "routine", minutes: 120, keep: ["insurance"], drop: ["hours", "gotta"] },
  { text: "ugh i still need to do that history presentation for thursday, probably like 4 hrs", type: "focus", minutes: 240, keep: ["history", "presentation"], drop: ["hrs", "ugh", "thursday"] },
  { text: "can you remind me to grab milk and eggs on the way back tmrw", type: "routine", minutes: null, keep: ["milk"], drop: ["remind", "tmrw"] },
  { text: "practice guitar, maybe three quarters of an hour", type: "learning", minutes: 45, keep: ["guitar"], drop: ["quarters", "maybe"] },
  { text: "the landing page still looks terrible, give it an hour or so on saturday", type: "focus", minutes: 60, keep: ["landing page"], drop: ["hour", "saturday"] },
  { text: "ring the dentist first thing monday, 5 mins max", type: "routine", minutes: 5, keep: ["dentist"], drop: ["mins", "monday"] },
  { text: "go over chapters 3 to 5 for the bio quiz, two hours should do it", type: "learning", minutes: 120, keep: ["chapters", "bio"], drop: ["hours"] },
  { text: "need to finally reply to all those emails lol", type: "routine", minutes: null, keep: ["emails"], drop: ["lol", "finally"] },
  { text: "draft the grant application, it's 10 pages and due on the 18th", type: "focus", minutes: null, keep: ["grant", "application"], drop: ["18th"] },
  { text: "drop the parcel off at the post office, 25 minutes there and back", type: "routine", minutes: 25, keep: ["parcel"], drop: ["minutes"] },
  { text: "memorise the 200 spanish words we got last week", type: "learning", minutes: null, keep: ["spanish", "words"], drop: [] },
  { text: "spend half an hour on duolingo tonight", type: "learning", minutes: 30, keep: ["duolingo"], drop: ["hour", "tonight"] },
  { text: "figure out why the payment api keeps timing out, could be a 3h job", type: "focus", minutes: 180, keep: ["payment"], drop: ["3h"] },
  { text: "take the dog to the vet wednesday it usually takes around an hour", type: "routine", minutes: 60, keep: ["dog", "vet"], drop: ["hour", "wednesday"] },
  { text: "plan the surprise party for rafi by friday", type: "focus", minutes: null, keep: ["party"], drop: ["friday"] },
  { text: "watch the two linear algebra lectures i missed, 50 min each so 100 minutes", type: "learning", minutes: 100, keep: ["linear algebra"], drop: ["minutes"] },
  { text: "pay the electricity bill pls", type: "routine", minutes: null, keep: ["electricity"], drop: ["pls"] },
  { text: "write up the lab results, an hour and a half, due tomorrow at noon", type: "focus", minutes: 90, keep: ["lab", "results"], drop: ["hour", "tomorrow", "noon"] },
  { text: "hoover the flat and change the sheets before the guests come, 1 hr 15", type: "routine", minutes: 75, keep: ["flat", "sheets"], drop: ["1 hr"] },
  { text: "redo the intro of my thesis, not sure how long", type: "focus", minutes: null, keep: ["intro", "thesis"], drop: ["not sure"] },
];

export interface Answer { title: string; type: TaskType; minutes: number | null }

/** 1 or 0 for each field. A title passes when it keeps every needed word and none of the unwanted ones. */
export function score(k: MessyCase, a: Answer | null): { type: number; minutes: number; title: number; invented: number } {
  if (!a) return { type: 0, minutes: 0, title: 0, invented: 0 };
  const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9' ]/g, " ").replace(/\s+/g, " ").trim()} `;
  const t = words(a.title);
  const title = k.keep.every((w) => t.includes(words(w))) && !k.drop.some((w) => t.includes(words(w)));
  return { type: +(a.type === k.type), minutes: +(a.minutes === k.minutes), title: +title, invented: +(k.minutes === null && a.minutes !== null) };
}

export interface Total { type: number; minutes: number; title: number; invented: number; points: number }
export function total(answers: (Answer | null)[]): Total {
  const out: Total = { type: 0, minutes: 0, title: 0, invented: 0, points: 0 };
  answers.forEach((a, i) => {
    const s = score(MESSY[i], a);
    out.type += s.type; out.minutes += s.minutes; out.title += s.title; out.invented += s.invented;
    out.points += s.type + s.minutes + s.title;
  });
  return out;
}

export const passes = (model: Total, rules: Total) => model.points >= rules.points + 6 && model.invented <= rules.invented;
