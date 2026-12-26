import { HOUR, MIN } from "../../engine/time";
import type { Session } from "../../engine/types";
import { focusOf, status } from "../sessionStatus";

const t0 = new Date(2026, 11, 1, 21, 0).getTime();
const ses = (from: number, len: number, state: Session["state"] = "planned"): Session => ({ id: `${from}`, taskId: "t", start: t0 + from * MIN, end: t0 + (from + len) * MIN, state, reason: "", more: [] });
const evening = [ses(0, 45, "done"), ses(60, 60, "done"), ses(135, 60), ses(210, 45)];   // 21:00 … 1:15
const now = t0 + 170 * MIN;   // 23:50

test("what is read out first: running, then next, then last", () => {
  expect(focusOf(evening, now)).toBe(2);
  expect(focusOf(evening, t0 + 200 * MIN)).toBe(3);
  expect(focusOf(evening, t0 + 9 * HOUR)).toBe(3);
});

test("what is said about a session", () => {
  expect(status(evening[0], now)).toEqual({ text: "Done", tone: "done" });
  expect(status(evening[2], now)).toEqual({ text: "25 m left", tone: "now" });
  expect(status(evening[3], now)).toEqual({ text: "In 40 m", tone: "plan" });
  expect(status(ses(600, 30), now).text).toBe("Planned");
  expect(status(ses(0, 30), now).text).toBe("Not done yet");
});
