import { atMinutes } from "../../engine/time";
import { parseCommand } from "../commands";
import { plainTimes } from "../plainTimes";
import { parseTask } from "../ruleParser";

const now = new Date(2026, 11, 26, 14).getTime();   // Saturday 26 Dec, 14:00
const at = (d: number, h = 23, m = 59) => atMinutes(new Date(2026, 11, d).getTime(), h * 60 + m);

test.each<[string, string, number, boolean]>([
  // the sentence, its name, its time, whether a time of day was said
  ["Remind me to house clean on Monday 9:00 a.m.", "House clean", at(28, 9, 0), true],
  ["Remind me to house clean on Monday 9:00 a.m", "House clean", at(28, 9, 0), true],
  ["Remind me to house clean on Monday 9 A.M.", "House clean", at(28, 9, 0), true],
  ["Remind me to bring back my jacket at 3 P.M", "Bring back my jacket", at(26, 15, 0), true],
  ["remind me Monday at 9 A M to clean", "Clean", at(28, 9, 0), true],
  ["remind me to call mum at 5 p.m. tomorrow", "Call mum", at(27, 17, 0), true],
  ["remind me to call mum tomorrow at five pm", "Call mum", at(27, 17, 0), true],
  ["remind me to call mum tomorrow at nine", "Call mum", at(27, 9, 0), true],
  ["remind me to call mum tomorrow at nine thirty", "Call mum", at(27, 9, 30), true],
  ["remind me to call mum tomorrow at 9.30", "Call mum", at(27, 9, 30), true],
  ["call mum Monday 9:30", "Call mum", at(28, 9, 30), true],
  ["call mum 9:30 tomorrow", "Call mum", at(27, 9, 30), true],
  ["call mum on 28 December 9:30", "Call mum", at(28, 9, 30), true],
  ["remind me to call mum tomorrow at noon", "Call mum", at(27, 12, 0), true],
  ["remind me to call mum at midnight", "Call mum", at(26, 23, 59), true],
  ["remind me to call mum at half past five", "Call mum", at(26, 17, 30), true],
  ["remind me to call mum tomorrow at quarter to six", "Call mum", at(27, 17, 45), true],
  ["remind me to call mum tomorrow at ten past nine", "Call mum", at(27, 9, 10), true],
  ["remind me Monday 9 in the morning to clean", "Clean", at(28, 9, 0), true],
  ["remind me to run at 6:30 in the morning", "Run", at(27, 6, 30), true],
  ["remind me to run tomorrow morning at 6:30", "Run", at(27, 6, 30), true],
  ["remind me to run Monday six o'clock", "Run", at(28, 18, 0), true],
  ["submit the form by 5 o'clock tomorrow", "Submit the form", at(27, 17, 0), true],
  ["remind me to clean the day after tomorrow at 9am", "Clean", at(28, 9, 0), true],
  ["finish the poster by the day after tomorrow", "Finish the poster", at(28), false],
  ["remind me to clean a week from Monday", "Clean", at(35), false],
  ["finish the poster two weeks from tomorrow", "Finish the poster", at(41), false],
  ["finish the poster in five days", "Finish the poster", at(31), false],
  ["finish the poster three days from now", "Finish the poster", at(29), false],
  ["pay rent on the 28th of December at 9am", "Pay rent", at(28, 9, 0), true],
  ["pay rent on 28th at 9am", "Pay rent", at(28, 9, 0), true],
  ["report by Monday 9:00 a.m., 3 hours", "Report", at(28, 9, 0), true],
])("%s", (text, title, when, timed) => {
  const p = parseTask(text, now);
  expect([p.title, new Date(p.deadline!).toString(), !!p.said.time]).toEqual([title, new Date(when).toString(), timed]);
});

test("two times with dots are a fixed time", () => {
  expect(parseTask("Team meeting Monday 9 a.m. to 11 a.m.", now)).toMatchObject({ kind: "commitment", title: "Team meeting", commitment: { date: "2026-12-28", start: 540, end: 660 } });
  expect(parseTask("Team meeting Monday nine to eleven am", now).commitment).toMatchObject({ start: 540, end: 660 });
  expect(parseTask("Gym every Monday 6 p.m. to 7 p.m.", now).commitment).toMatchObject({ days: [1], start: 1080, end: 1140 });
});

test("numbers that are not a time stay in the name", () => {
  for (const [t, name] of [
    ["Look at one of the desks", "Look at one of the desks"], ["Meet at five guys", "Meet at five guys"], ["Read chapter 9 in the morning report", "Read chapter 9 in the morning report"],
    ["Sell shares at 5.50", "Sell shares at 5 50"], ["Read John 3:16", "Read John 3:16"], ["Buy 5 apples", "Buy 5 apples"], ["Buy a quarter to half of the shares", "Buy a quarter to half of the shares"],
    ["Write about life after midnight", "Write about life after midnight"], ["Walk on 5th Avenue", "Walk on 5th Avenue"],
  ]) { const p = parseTask(t, now); expect([p.said.time, p.said.day, p.title.replace(":", " ")]).toEqual([undefined, undefined, name.replace(":", " ")]); }
});

test("the marked words are the ones that were typed", () => {
  const cut = (t: string, r?: [number, number]) => (r ? t.slice(...r) : null);
  const t = "Remind me to house clean on Monday 9:00 a.m.", p = parseTask(t, now);
  expect([cut(t, p.said.day), cut(t, p.said.time)]).toEqual(["on Monday", "9:00 a.m."]);
  expect(p.highlights.map((r) => t.slice(...r))).toEqual(["house clean", "Monday", "9:00 a.m."]);
  const h = "Call mum at half past five tomorrow, two hours", q = parseTask(h, now);
  expect([cut(h, q.said.time), cut(h, q.said.day), cut(h, q.said.length)]).toEqual(["at half past five", "tomorrow", "two hours"]);
  expect(q.highlights.map((r) => h.slice(...r))).toEqual(["Call mum", "half past five", "tomorrow", "two hours"]);
  const d = "Clean the day after tomorrow at nine", e = parseTask(d, now);
  expect([cut(d, e.said.day), cut(d, e.said.time)]).toEqual(["the day after tomorrow", "at nine"]);
});

test("a sentence already in plain forms is left alone", () => {
  for (const t of ["", "Finish report by Friday, about 3 hours", "Call mum tomorrow at 5pm", "Gym every Tuesday 18:00 to 19:00"]) expect(plainTimes(t, now).text).toBe(t);
});

test("commands read the same days and times", () => {
  const to = (t: string) => { const c = parseCommand(t, now, []); return c?.kind === "due" ? [c.day, c.min] : c; };
  expect(to("move the report to the day after tomorrow")).toEqual([at(28, 0, 0), null]);
  expect(to("move the report to a week from tomorrow")).toEqual([at(34, 0, 0), null]);
  expect(to("move the report to Monday 9:00 a.m.")).toEqual([at(28, 0, 0), 540]);
});
