import { fmtDayDate, startOfDay } from "../../../engine/time";
import { readDate } from "../typed";

const now = new Date(2026, 11, 24, 12).getTime();   // Thursday
const say = (t: string) => { const got = readDate(t, now); return got && got !== "past" ? fmtDayDate(got.day) : got; };

test.each([
  ["28 dec", "Mon 28 Dec"], ["Mon 28 Dec", "Mon 28 Dec"], ["dec 28", "Mon 28 Dec"], ["28/12", "Mon 28 Dec"], ["28.12", "Mon 28 Dec"], ["28 12", "Mon 28 Dec"],
  ["28", "Mon 28 Dec"], ["3", "Sun 3 Jan"], ["3rd", "Sun 3 Jan"], ["5/1", "Tue 5 Jan"], ["15 jan 2027", "Fri 15 Jan"],
  ["today", "Thu 24 Dec"], ["tomorrow", "Fri 25 Dec"], ["saturday", "Sat 26 Dec"], ["in 3 days", "Sun 27 Dec"], ["3 days", null],
])("%s is %s", (text, day) => { expect(say(text)).toBe(day); });

test.each(["20 dec", "20/12", "yesterday"])("%s is over, not next year's", (text) => { expect(say(text)).toBe("past"); });
test.each(["", "blah", "31 feb", "99"])("%s is not a date", (text) => { expect(say(text)).toBeNull(); });

test("a time typed with it counts too", () => {
  expect(readDate("28 dec 5pm", now)).toEqual({ day: startOfDay(new Date(2026, 11, 28).getTime()), min: 17 * 60 });
});
