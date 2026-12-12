import { DEFAULT_FOCUS } from "../focus";
import { boundaries, pauseRun, reshapeRun, resumeRun, runState, skipRun, startRun, totalMs } from "../focusRun";

const t0 = 1_000_000;
const M = 60_000;

test("a 60 min session: rounds and a break, time left and focused time follow the clock", () => {
  const r = startRun("s", 60, DEFAULT_FOCUS, t0);
  expect(r.segs.map((g) => g.kind)).toEqual(["focus", "break", "focus"]);
  expect(totalMs(r.segs)).toBe(60 * M);
  const a = runState(r, t0 + 10 * M);
  expect([a.seg, a.left, a.focused, a.round, a.rounds]).toEqual([0, 15 * 60, 10 * 60, 1, 2]);
  const b = runState(r, t0 + 27 * M);   // in the break: focused stays at 25 min
  expect([b.seg, b.focused]).toEqual([1, 25 * 60]);
  expect(runState(r, t0 + 61 * M).finished).toBe(true);
});

test("pause stops the clock; resume continues where it was", () => {
  let r = startRun("s", 60, DEFAULT_FOCUS, t0);
  r = pauseRun(r, t0 + 5 * M);
  expect(runState(r, t0 + 50 * M).focused).toBe(5 * 60);
  expect(runState(r, t0 + 50 * M).paused).toBe(true);
  r = resumeRun(r, t0 + 50 * M);
  expect(runState(r, t0 + 52 * M).focused).toBe(7 * 60);
});

test("skipping focus doesn't count it as focused; skipping a break is free", () => {
  let r = startRun("s", 60, DEFAULT_FOCUS, t0);
  r = skipRun(r, t0 + 5 * M);
  const a = runState(r, t0 + 5 * M);
  expect([a.seg, a.focused]).toEqual([1, 5 * 60]);
  r = skipRun(r, t0 + 6 * M);
  const b = runState(r, t0 + 6 * M);
  expect([b.seg, b.focused]).toEqual([2, 5 * 60]);
});

test("faster demo timer, and notifications at each coming part", () => {
  const r = startRun("s", 60, DEFAULT_FOCUS, t0, 60);
  expect(runState(r, t0 + 25_000).seg).toBe(1);   // 25 min in 25 s
  const marks = boundaries(r, t0);
  expect(marks.map((b) => [b.kind, (b.at - t0) / 1000])).toEqual([["break", 25], ["focus", 30], ["end", 60]]);
  expect(boundaries(pauseRun(r, t0), t0)).toEqual([]);
});

test("new settings mid-session keep what's done and split the rest again", () => {
  const r = startRun("s", 90, DEFAULT_FOCUS, t0);
  const at = t0 + 10 * M;
  const r2 = reshapeRun(r, { ...DEFAULT_FOCUS, breaks: false }, at);
  expect(totalMs(r2.segs)).toBeCloseTo(90 * M, -2);
  const st = runState(r2, at);
  expect(st.focused).toBe(10 * 60);
  expect(r2.segs.slice(1).map((g) => g.kind)).toEqual(["focus"]);
});
