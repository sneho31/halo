import { addDays, setClock12, startOfDay } from "../../engine/time";
import { ahead, lengthInWords, likelyDay, nextWords } from "../nextWords";
import { parseTask } from "../ruleParser";
import { nextPart } from "../sentence";

/** Tuesday 22 December 2026, 14:00. */
const now = new Date(2026, 11, 22, 14).getTime();
afterEach(() => setClock12(false));

/** What the form does: ask for the first thing that is missing, and offer the words for it. */
const grey = (t: string, at = now) => {
  const p = t.trim() ? parseTask(t, at) : null;
  const known = { due: !!p?.commitment || p?.deadlineState === "solid", length: p?.commitment ? !p.commitment.timeAssumed : p?.effortState === "solid" };
  return nextWords(t, p, nextPart(p, known), at);
};
const table = (rows: [string, string | null][]) => { for (const [t, w] of rows) expect([t, grey(t)]).toEqual([t, w]); };

test("the grey words go on where the sentence stopped", () => {
  table([
    ["Project report", " by Saturday"],
    ["Project report ", "by Saturday"],
    ["Project report by Saturday", ", about 4 hours"],
    ["Project report by Saturday ", "about 4 hours"],
    ["Project report by Saturday,", " about 4 hours"],
    ["Project report by Saturday, about 4 hours", null],
    ["Buy milk", " tomorrow"],
    ["Read chapter 4", " by Friday"],
    ["Tomorrow: call the bank", ", about 30 minutes"],
    ["Maths exam", " on Saturday"],
    ["Study for the final exam", " on Saturday"],
  ]);
});

test("nothing is offered before there is a name, or for a date he only wants to check", () => {
  table([["", null], ["by Friday", null], ["Finish report next week", null], ["Finish report by yesterday", null]]);
});

test("a half-typed word is finished, with the day they are typing and not his own", () => {
  table([
    ["Project report b", "y Saturday"],
    ["Project report by", " Saturday"],
    ["Project report by ", "Saturday"],
    ["Project report by S", "aturday"],
    ["Project report by Su", "nday"],
    ["Project report by f", "riday"],
    ["Project report by t", "omorrow"],
    ["Project report by th", "ursday"],
    ["Project report by w", "ednesday"],
    ["Project report by tod", "ay"],
    ["Project report before m", "onday"],
    ["Project report due", " Saturday"],
    ["Project report due on w", "ednesday"],
    ["Project report satur", "day"],
    ["Project report tomo", "rrow"],
    ["Project report toda", "y"],
    ["Maths exam on", " Saturday"],
    ["Maths exam on m", "onday"],
  ]);
});

test("lengths are finished too, but only right behind the day", () => {
  table([
    ["Project report by Saturday ab", "out 4 hours"],
    ["Project report by Saturday, about", " 4 hours"],
    ["Project report by Saturday, it takes ", "4 hours"],
    ["Project report by Saturday for 3", " hours"],
    ["Project report by Saturday 1", " hour"],
    ["Project report by Saturday 2 ho", "urs"],
    ["Project report by Saturday, 30", " minutes"],
    ["Project report by Saturday, 90 mi", "nutes"],
    ["Call mum tomorrow 5", " minutes"],
    ["Tomorrow read chapter 4", ", about 2 hours"],
  ]);
});

test("a sentence that is still going somewhere is left alone", () => {
  table([
    ["Work on", null], ["Work on ", null], ["Report for", null], ["Email the", null], ["Read a", null],
    ["Project report by 5", null], ["Project report on 24", null], ["Project report next", null], ["Email T", null],
    ["Project report by Saturday at", null], ["Project report by Saturday at 5", null],
  ]);
  // names that only look like dates
  table([["Read the novel by Orwell", " by Friday"], ["Email Tom", " tomorrow"], ["Work on thesis", " by Saturday"]]);
});

test("fixed times: the days, then the hours he guessed, on the user's own clock", () => {
  table([
    ["Gym every", " day"], ["Gym every t", "uesday"],
    ["Gym every Tuesday", " 18:00 to 19:00"], ["Gym every Tuesday from ", "18:00 to 19:00"],
    ["Gym every Tuesday for 30 minutes", null], ["Every Tuesday gym", null], ["Gym every week", null],
  ]);
  setClock12(true);
  expect(grey("Gym every Tuesday")).toBe(" 6pm to 7pm");
});

test("typing along the grey words keeps them, in small or big letters; anything else drops them", () => {
  const whole = "Project report by Saturday";
  expect([ahead(whole, "Project report"), ahead(whole, "Project report b"), ahead(whole, "project report by s"), ahead(whole, "Project report by Saturda")]).toEqual([" by Saturday", "y Saturday", "aturday", "y"]);
  expect([ahead(whole, "Project report by F"), ahead(whole, whole), ahead(whole, whole + " "), ahead(null, "Project")]).toEqual([null, null, null, null]);
});

test("a pause after any letter offers the rest of the same words, or nothing", () => {
  for (const name of ["Project report", "Buy milk", "Maths exam", "Read chapter 4", "Practice guitar"]) {
    const whole = name + grey(name);
    for (let i = name.length + 1; i < whole.length; i++) {
      const t = whole.slice(0, i), p = parseTask(t, now);
      if (p.deadlineState === "solid") continue;   // "by Sat" says Saturday already
      expect([t, t + (grey(t) ?? whole.slice(i))]).toEqual([t, whole]);
    }
  }
});

test("whatever he offers, he understands: a name, two taps, a whole task, at any hour of any day", () => {
  for (let d = 0; d < 7; d++) for (const h of [0, 9, 14, 23]) {
    const at = addDays(new Date(2026, 11, 22, h, 40).getTime(), d);
    for (const name of ["Project report", "Buy milk", "Maths exam", "Read chapter 4", "Practice guitar", "Call Sam's school", "email the landlord about the lease"]) {
      const one = `${name}${grey(name, at)} `, two = `${one}${grey(one, at)} `, p = parseTask(two, at);
      expect(p).toMatchObject({ title: name[0].toUpperCase() + name.slice(1), deadlineState: "solid", effortState: "solid" });
      expect(startOfDay(p.deadline!)).toBe(likelyDay(at, parseTask(name, at).estimate!).value);
      expect(grey(two, at)).toBeNull();
    }
  }
});

test("lengths in words", () => {
  expect([15, 30, 45, 60, 75, 90, 120, 240].map(lengthInWords)).toEqual(["about 15 minutes", "about 30 minutes", "about 45 minutes", "about 1 hour", "about 75 minutes", "about 1.5 hours", "about 2 hours", "about 4 hours"]);
  for (const m of [15, 30, 45, 60, 75, 90, 120, 150, 240, 300]) expect(parseTask(`Read ${lengthInWords(m)}`, now).estimate).toBe(m);
});
