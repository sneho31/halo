import { HOUR, MIN, setClock12 } from "../../engine/time";
import type { Session } from "../../engine/types";
import { focusOf, layout, shortRange, status } from "../pulse";

const t0 = new Date(2026, 11, 1, 21, 0).getTime();
const ses = (from: number, len: number, state: Session["state"] = "planned"): Session => ({ id: `${from}`, taskId: "t", start: t0 + from * MIN, end: t0 + (from + len) * MIN, state, reason: "", more: [] });
const evening = [ses(0, 45, "done"), ses(60, 60, "done"), ses(135, 60), ses(210, 45)];   // 21:00 … 1:15
const now = t0 + 170 * MIN;   // 23:50

test("one tick per step, tall in sessions and short between them, across midnight", () => {
  const l = layout(evening, now, 320, 34);
  expect(new Set(l.ticks.map((t) => t.kind))).toEqual(new Set(["done", "now", "plan", "gap"]));
  for (const t of l.ticks) expect(t.h).toBe(t.kind === "gap" ? 0 : 22);   // straight: one height, dots between
  expect([0, 1, 2, 3].every((i) => l.ticks.some((t) => t.i === i))).toBe(true);
});

test.each([220, 264, 320, 420, 700])("everything stays inside %i px, and ticks and labels never touch", (W) => {
  for (const list of [evening, [evening[0]], [ses(0, 15)], [ses(-780, 45), ses(-720, 30), ...evening]]) {
    const l = layout(list, now, W, 34);
    for (const t of l.ticks) { expect(t.x).toBeGreaterThanOrEqual(1.5); expect(t.x).toBeLessThanOrEqual(W - 1.5); }
    for (let i = 1; i < l.ticks.length; i++) expect(l.ticks[i].x - l.ticks[i - 1].x).toBeGreaterThan(3);
    for (let i = 1; i < l.labels.length; i++) expect(l.labels[i].x - l.labels[i - 1].x).toBeGreaterThanOrEqual(40);
    for (const b of l.labels) { expect(b.x - 17).toBeGreaterThanOrEqual(-2); expect(b.x + 17).toBeLessThanOrEqual(W + 2); }
    l.hits.forEach((h, i) => { expect(h.w).toBeGreaterThan(0); if (i) expect(h.x).toBeGreaterThanOrEqual(l.hits[i - 1].x + l.hits[i - 1].w - 0.01); });
  }
});

test("a long gap is cut out; the now mark only shows where the line is", () => {
  const l = layout([ses(-780, 45), ...evening], now, 320, 34);
  expect(l.breaks).toHaveLength(1);
  expect(l.nowX).not.toBeNull();
  expect(layout(evening, t0 + 6 * HOUR, 320, 34).nowX).toBeNull();
});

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
  expect(status(ses(0, 30), now).text).toBe("Not marked");
});

test("the range says AM or PM once when both ends share it", () => {
  expect(shortRange(t0, t0 + HOUR)).toBe("21:00 – 22:00");
  setClock12(true);
  expect(shortRange(t0, t0 + HOUR)).toBe("9:00 – 10:00 PM");
  expect(shortRange(t0 + 2 * HOUR, t0 + 4 * HOUR)).toBe("11:00 PM – 1:00 AM");
  setClock12(false);
});
