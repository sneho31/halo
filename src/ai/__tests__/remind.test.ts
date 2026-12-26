import { atMinutes } from "../../engine/time";
import { nameOnly } from "../refine";
import { parseTask } from "../ruleParser";

const now = new Date(2026, 11, 25, 14).getTime();   // Friday 25 Dec, 14:00
const at = (d: number, h: number, m = 0) => atMinutes(new Date(2026, 11, d).getTime(), h * 60 + m);

test.each<[string, string, number | undefined, boolean]>([
  // the sentence, its name, its time, whether a time of day was said
  ["Remind me to attend my UGA on 27th dec 11am", "Attend my UGA", at(27, 11), true],
  ["remind me at 5pm to call the bank", "Call the bank", at(25, 17), true],
  ["remind me tomorrow at 9am about the rent", "The rent", at(26, 9), true],
  ["can you remind me to grab milk tomorrow", "Grab milk", at(26, 23, 59), false],
  ["set a reminder for the dentist on Sunday 10:30am", "The dentist", at(27, 10, 30), true],
  ["Reminder: pay rent", "Pay rent", undefined, false],
  ["remind me in 20 minutes to check the oven", "Check the oven", now + 20 * 60_000, true],
  ["remind me to check the oven in half an hour", "Check the oven", now + 30 * 60_000, true],
  ["remind me to stretch in an hour", "Stretch", now + 60 * 60_000, true],
  ["remind me to stretch in 2 hours", "Stretch", now + 120 * 60_000, true],
])("%s", (text, title, when, timed) => {
  const p = parseTask(text, now);
  expect([p.remind, p.title, p.deadline, !!p.said.time]).toEqual([true, title, when, timed]);
});

test("a length makes it work to plan, and these are ordinary tasks", () => {
  for (const t of ["Remind me to finish the report by Tuesday, 5 hours", "Send the payment reminder tomorrow", "Remember to buy milk today", "Clean the kitchen in 2 hours by Sunday"]) expect([t, parseTask(t, now).remind]).toEqual([t, undefined]);
  expect(parseTask("Remind me to finish the report by Tuesday, 5 hours", now)).toMatchObject({ title: "Finish the report", estimate: 300 });
});

test("the second reading of a name loses the same words", () => {
  const p = parseTask("Remind me to attend my UGA on 27th dec 11am", now);
  expect(nameOnly("Remind me to attend UGA", p)).toBe("Attend UGA");
});

// an hour alone is a time of day
test.each<[string, string, number]>([
  ["Remind me to call the bank at 5", "Call the bank", at(25, 17)],
  ["remind me at 5 to call the bank", "Call the bank", at(25, 17)],
  ["remind me to call mum at 8", "Call mum", at(25, 20)],
  ["remind me to call mum at 1", "Call mum", at(26, 13)],
  ["remind me to call mum tomorrow at 8", "Call mum", at(26, 8)],
  ["remind me to call mum Sunday at 3.", "Call mum", at(27, 15)],
  ["remind me at 9 tomorrow to pay rent", "Pay rent", at(26, 9)],
  ["remind me to run tomorrow morning at 6", "Run", at(26, 6)],
  ["remind me to run at 6 in the morning", "Run", at(26, 6)],
  ["remind me to call mum tonight at 9", "Call mum", at(25, 21)],
  ["remind me to lock the door tonight at 12", "Lock the door", at(26, 0)],
  ["remind me to call mum at 7 o'clock", "Call mum", at(25, 19)],
  ["remind me to call mum at 18", "Call mum", at(25, 18)],
  ["Send the slides Friday at 3", "Send the slides", at(32, 15)],   // said on a Friday, so the next one: 1 January
])("an hour alone: %s", (text, title, when) => {
  const p = parseTask(text, now);
  expect([p.title, p.deadline, !!p.said.time]).toEqual([title, when, true]);
});

test("a number after \"at\" that is not an hour stays in the name", () => {
  for (const t of ["Visit mum at 5 Lake Road", "Look at 3 and 4", "Sell shares at 5.5", "Buy pens at 5 percent off", "Meet at 45"]) expect([t, parseTask(t, now).said.time]).toEqual([t, undefined]);
});
