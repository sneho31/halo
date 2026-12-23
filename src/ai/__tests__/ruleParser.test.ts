import { parseTask } from "../ruleParser";

const now = new Date(2026, 10, 30, 19, 20).getTime(); // Mon 30 Nov 2026, 19:20
const at = (m: number, d: number, h = 23, min = 59) => new Date(2026, m, d, h, min).getTime();
const p = (text: string) => parseTask(text, now);

describe("rule parser: tasks", () => {
  test("weekday deadline and effort in hours", () => {
    const r = p("Finish report by Friday, about 3 hours");
    expect(r).toMatchObject({ kind: "task", title: "Finish report", deadline: at(11, 4), deadlineState: "solid", estimate: 180, effortState: "solid" });
  });
  test("a time of day sets the deadline and leaves the title", () => {
    expect(p("Submit assignment tomorrow at 5pm")).toMatchObject({ title: "Submit assignment", deadline: at(11, 1, 17, 0) });
  });
  test("minutes and the routine type", () => {
    expect(p("Call the bank tomorrow, 20 minutes")).toMatchObject({ title: "Call the bank", estimate: 20, type: "routine" });
  });
  test("ordinal day, day-first numeric date, and 'in N weeks'", () => {
    expect(p("Pay rent by the 1st").deadline).toBe(at(11, 1));
    expect(p("Finish thesis draft by 15/12, 30 hours")).toMatchObject({ deadline: at(11, 15), estimate: 1800 });
    expect(p("Learn React in 2 weeks, 20 hours")).toMatchObject({ deadline: at(11, 14), type: "learning" });
  });
  test("urgent words mark it urgent", () => {
    expect(p("Urgent: fix the website bug today, 1 hour")).toMatchObject({ urgent: true, deadline: at(10, 30) });
  });
  test("a weekday said on that weekday means next week, and HALO asks", () => {
    expect(p("Prepare slides for Monday meeting 90 min")).toMatchObject({ title: "Prepare slides for Monday meeting", deadline: at(11, 7), deadlineState: "check" });
  });
  test("no effort given: a guess, marked as assumed", () => {
    expect(p("Clean the room")).toMatchObject({ deadlineState: "missing", effortState: "assumed" });
  });
  test("empty and nonsense input never throw", () => {
    expect(() => p("")).not.toThrow();
    expect(p("asdfgh").kind).toBe("task");
  });
});

describe("rule parser: past dates (QA decision 5)", () => {
  test("'by yesterday' is caught: deadline today, marked to check", () => {
    expect(p("Revise maths by yesterday, 2 hours")).toMatchObject({ title: "Revise maths", past: true, deadline: at(10, 30), deadlineState: "check" });
  });
  test("a time that already passed today is caught", () => {
    expect(p("Send the invoice today at 5pm")).toMatchObject({ past: true, deadlineState: "check" });
  });
  test("future dates are not flagged", () => {
    expect(p("Finish report by Friday").past).toBeFalsy();
  });
});

describe("rule parser: fixed commitments", () => {
  test("weekly commitment", () => {
    expect(p("Gym every Tuesday 18:00 to 19:00")).toMatchObject({ kind: "commitment", title: "Gym", commitment: { days: [2], start: 1080, end: 1140, timeAssumed: false } });
  });
  test("one-off event on a date", () => {
    expect(p("Team meeting Thursday 3pm to 4pm")).toMatchObject({ kind: "commitment", commitment: { date: "2026-12-03", start: 900, end: 960 } });
  });
  test("two times with 'to' between them, on both clocks and past midnight", () => {
    const hours = (s: string) => { const c = p(`Shift every Monday ${s}`).commitment!; return [c.start / 60, c.end / 60]; };
    const cases: [string, number, number][] = [
      ["9pm to 1am", 21, 25], ["9pm to 1", 21, 25], ["9 to 1am", 21, 25], ["21:00 to 1:00", 21, 25], ["22:00 to 6:00", 22, 30], ["11pm to 7", 23, 31],
      ["9pm to 12am", 21, 24], ["9pm to 0:00", 21, 24], ["12am to 6am", 0, 6], ["0:30 to 1:30", 0.5, 1.5],
      ["9 to 5", 9, 17], ["9 to 5pm", 9, 17], ["9am to 5", 9, 17], ["9:00 to 17:00", 9, 17], ["7 to 20:00", 7, 20], ["6 to 18:00", 6, 18],
      ["11 to 1pm", 11, 13], ["3 to 4pm", 15, 16], ["6 to 7", 18, 19], ["6:30 to 8", 18.5, 20], ["12 to 1", 12, 13], ["18 to 19", 18, 19], ["5pm to 5pm", 17, 18],
    ];
    for (const [said, start, end] of cases) expect([said, ...hours(said)]).toEqual([said, start, end]);
  });
  test("a one-off that runs past midnight belongs to the day it starts on", () => {
    expect(p("Party Saturday 9pm to 2am")).toMatchObject({ kind: "commitment", title: "Party", commitment: { date: "2026-12-05", start: 1260, end: 1560 } });
    expect(p("Lunch tomorrow 11 to 1pm").commitment).toMatchObject({ start: 660, end: 780 });
  });
  test("a habit without a time gets a guessed time", () => {
    expect(p("Practice guitar for 30 minutes every day").commitment).toMatchObject({ days: [0, 1, 2, 3, 4, 5, 6], timeAssumed: true });
  });
});

describe("spoken lengths, totals and weekday edge cases (fixed 9 Dec)", () => {
  const wed = new Date(2026, 11, 2, 10).getTime();   // Wednesday 2 Dec
  const len = (t: string) => { const p = parseTask(t, wed); return p.effortState === "solid" ? p.estimate : null; };
  test("lengths in words", () => {
    expect(len("practice guitar, maybe three quarters of an hour")).toBe(45);
    expect(len("go over chapters 3 to 5, two hours should do it")).toBe(120);
    expect(len("sort out the car insurance, a couple hours")).toBe(120);
    expect(len("fix the bike, forty five minutes")).toBe(45);
    expect(len("read the paper, two and a half hours")).toBe(150);
    expect(len("call the bank, a quarter of an hour")).toBe(15);
    expect(len("clean up, an hour and fifteen minutes")).toBe(75);
  });
  test("bare minutes after hours, and totals", () => {
    expect(len("hoover the flat and change the sheets, 1 hr 15")).toBe(75);
    expect(len("write 3 hours 10 pages")).toBe(180);
    expect(len("watch the two lectures, 50 min each so 100 minutes")).toBe(100);
  });
  test("next Tuesday, said on a Wednesday, is the coming Tuesday; next Friday is next week's", () => {
    const due = (t: string, now = wed) => new Date(parseTask(t, now).deadline! - 1).getDate();
    expect(due("report next tuesday")).toBe(8);
    expect(due("report next friday")).toBe(11);
    expect(due("report friday")).toBe(4);
  });
  test("a weekday said in the small hours of that day means the coming day", () => {
    const friNight = new Date(2026, 11, 4, 1, 59).getTime();   // Friday 4 Dec, 1:59
    const p = parseTask("history presentation for friday, 4 hrs", friNight);
    expect(new Date(p.deadline! - 1).getDate()).toBe(4);
    const friDay = new Date(2026, 11, 4, 10).getTime();
    expect(new Date(parseTask("presentation for friday", friDay).deadline! - 1).getDate()).toBe(11);
  });
});
