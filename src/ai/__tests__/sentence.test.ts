import { addDays, startOfDay } from "../../engine/time";
import { parseTask } from "../ruleParser";
import { dayAnswers, eventIn, LENGTH_ANSWERS, nextPart, practiceIn, without, writeIn } from "../sentence";

/** Tuesday 22 December 2026, 14:00. */
const now = new Date(2026, 11, 22, 14).getTime();
const read = (t: string) => parseTask(t, now);
const day = (t: string, words: string) => writeIn(t, read(t).said, "day", words);
const length = (t: string, words: string) => writeIn(t, read(t).said, "length", words);

test("one thing is asked at a time: what, by when, how long", () => {
  const ask = (t: string) => { const p = t ? read(t) : null; return nextPart(p, { due: !!p && p.deadlineState === "solid", length: !!p && p.effortState === "solid" }); };
  expect(ask("")).toBe("what");
  expect(ask("by Friday")).toBe("what");
  expect(ask("Finish report")).toBe("due");
  expect(ask("Finish report next week")).toBe("due");   // a date to check is not an answer yet
  expect(ask("Finish report by Friday")).toBe("length");
  expect(ask("Finish report by Friday, about 3 hours")).toBeNull();
});

test("tapped answers build the whole sentence, and it reads back as the same answers", () => {
  const a = day("Finish report", "by Friday");
  expect(a).toBe("Finish report by Friday ");
  const b = length(a, "about 3 hours");
  expect(b).toBe("Finish report by Friday, about 3 hours ");
  expect(read(b)).toMatchObject({ title: "Finish report", estimate: 180, effortState: "solid", deadlineState: "solid" });
});

test("every quick answer is read as what its label says, at any hour", () => {
  for (const h of [1, 9, 14, 23]) {
    const at = new Date(2026, 11, 22, h, 30).getTime();
    for (const a of dayAnswers(at)) {
      const p = parseTask(writeIn("Finish report", {}, "day", a.words), at);
      expect([a.label, p.title, p.deadlineState, startOfDay(p.deadline!)]).toEqual([a.label, "Finish report", "solid", a.value]);
    }
  }
  for (const a of LENGTH_ANSWERS) expect(read(length("Finish report by Friday", a.words))).toMatchObject({ title: "Finish report", estimate: a.value, effortState: "solid" });
  expect(dayAnswers(now).map((a) => a.label)).toEqual(["Today", "Tomorrow", "Thu", "Fri", "Sat", "Sun", "Mon"]);
  expect(dayAnswers(now)[6].value).toBe(addDays(startOfDay(now), 6));
});

test("a new answer is written over the old one", () => {
  expect(day("Finish report by Friday, about 3 hours", "tomorrow")).toBe("Finish report tomorrow, about 3 hours");
  expect(day("Essay due on 5 January, please", "tomorrow")).toBe("Essay due tomorrow, please");
  expect(length("Finish report by Friday, about 3 hours", "about 1 hour")).toBe("Finish report by Friday, about 1 hour");
  expect(length("30 min walk today", "about 15 minutes")).toBe("about 15 minutes walk today");
});

test("the day goes in front of a time of day that is already there", () => {
  const t = day("Submit the form at 5pm", "by Thursday");
  expect(t).toBe("Submit the form by Thursday at 5pm");
  expect(new Date(read(t).deadline!).toString()).toContain("Thu Dec 24 2026 17:00");
});

test("loose ends are tidied before an answer is added", () => {
  expect(day("Finish report by", "by Thursday")).toBe("Finish report by Thursday ");
  expect(day("Finish report, ", "today")).toBe("Finish report today ");
  expect(length("Finish report by Friday, about", "about 2 hours")).toBe("Finish report by Friday, about 2 hours ");
  expect(length("Finish report by Friday, it takes", "about 2 hours")).toBe("Finish report by Friday, it takes about 2 hours ");
  expect(day("", "today")).toBe("today ");
});

test("No deadline takes the day and its time out of the sentence", () => {
  const out = (t: string) => without(t, read(t).said, "day", "time");
  expect(out("Finish report by Friday, about 3 hours")).toBe("Finish report, about 3 hours ");
  expect(out("Finish report by Friday at 5pm")).toBe("Finish report ");
  expect(out("Tomorrow: call the bank")).toBe("call the bank ");
  expect(out("Finish report")).toBe("Finish report ");
  expect(out("by Friday")).toBe("");
  // "Not sure" takes the length out the same way
  expect(without("Finish report by Friday, about 3 hours", read("Finish report by Friday, about 3 hours").said, "length")).toBe("Finish report by Friday ");
});

test("HALO asks about the event itself, but not when the task is something else about it", () => {
  for (const [t, e] of [["Exam", "exam"], ["Math exam", "exam"], ["Study for the final exam", "exam"], ["Prepare for my job interview", "interview"], ["Team meeting", "meeting"]]) expect([t, eventIn(t)]).toEqual([t, e]);
  for (const t of ["Finish report", "Cancel the meeting", "Plan the trip", "Test the app", "Book flights for the trip to Dhaka", "Contest", "Exam notes"]) expect([t, eventIn(t)]).toEqual([t, null]);
});

test("things done for a while are asked about differently", () => {
  expect([practiceIn("Practice guitar"), practiceIn("Study biology"), practiceIn("Read chapter 4"), practiceIn("Studying")]).toEqual(["practice", "study", null, null]);
});
