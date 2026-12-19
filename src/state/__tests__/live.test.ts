import { clock, DEFAULT_FOCUS } from "../../engine/focus";
import { pauseRun, skipRun, startRun } from "../../engine/focusRun";
import { fmtDur, fmtTime } from "../../engine/time";
import { DROP_GLYPH, HALO_GLYPH, HOOD_GLYPH } from "../../mascot/glyph";
import { livePayload, liveRedirect, onLiveAct, takeLiveAct } from "../live";

const t0 = new Date(2026, 11, 9, 9, 0).getTime();
const M = 60_000;
const real = 5_000_000;

test("a 60 min session: one line per part, saying what comes next and when", () => {
  const p = livePayload(startRun("s", 60, DEFAULT_FOCUS, t0), "Write the report", "chatty", t0, real);
  expect(p.parts).toEqual([{ focus: true, long: false, ms: 25 * M }, { focus: false, long: false, ms: 5 * M }, { focus: true, long: false, ms: 30 * M }]);
  expect(p.lines).toEqual([
    `Focusing · round 1 of 2 · break at ${fmtTime(t0 + 25 * M)}`,
    `On a break · back to focus at ${fmtTime(t0 + 30 * M)}`,
    `Focusing · round 2 of 2 · ends at ${fmtTime(t0 + 60 * M)}`,
  ]);
  expect([p.title, p.at, p.elapsed, p.focused, p.focusTotal, p.paused, p.speed]).toEqual(["Write the report", real, 0, 0, 55 * M, false, 1]);
  expect(p.doneLine).toBe(`That's the session. ${fmtDur(55)} focused.`);
  expect(p.url).toBe("halo://focus");
  expect(JSON.parse(JSON.stringify(p))).toEqual(p);   // goes to the phone as JSON
});

test("focus done so far is counted; skipped focus is not, so the session's total shrinks", () => {
  let r = startRun("s", 60, DEFAULT_FOCUS, t0);
  const a = livePayload(r, "x", "chatty", t0 + 10 * M, real);
  expect([a.elapsed, a.focused, a.focusTotal]).toEqual([10 * M, 10 * M, 55 * M]);
  r = skipRun(r, t0 + 10 * M);   // the last 15 min of round 1 are skipped
  const b = livePayload(r, "x", "chatty", t0 + 10 * M, real);
  expect([b.elapsed, b.focused, b.focusTotal]).toEqual([25 * M, 10 * M, 40 * M]);
  expect(b.lines[1]).toBe(`On a break · back to focus at ${fmtTime(t0 + 15 * M)}`);
});

test("paused: the timer stands still and the line says how much is left", () => {
  const r = pauseRun(startRun("s", 60, DEFAULT_FOCUS, t0), t0 + 5 * M);
  const p = livePayload(r, "x", "chatty", t0 + 50 * M, real);
  expect([p.paused, p.elapsed, p.focused]).toEqual([true, 5 * M, 5 * M]);
  expect(p.pausedLine).toBe(`Paused · ${clock(20 * 60)} left in this round`);
  const onBreak = livePayload(pauseRun(startRun("s", 60, DEFAULT_FOCUS, t0), t0 + 27 * M), "x", "chatty", t0 + 40 * M, real);
  expect(onBreak.pausedLine).toBe(`Paused · ${clock(3 * 60)} left in this break`);
});

test("one round only: no round count, just when it ends", () => {
  const p = livePayload(startRun("s", 25, DEFAULT_FOCUS, t0), "x", "chatty", t0, real);
  expect(p.lines).toEqual([`Focusing · ends at ${fmtTime(t0 + 25 * M)}`]);
});

test("a faster demo timer: the times are on the demo clock", () => {
  const p = livePayload(startRun("s", 60, DEFAULT_FOCUS, t0, 60), "x", "chatty", t0, real);
  expect(p.speed).toBe(60);
  expect(p.lines[2]).toBe(`Focusing · round 2 of 2 · ends at ${fmtTime(t0 + M)}`);
});

test("the mascot's outline, or a drop when the mascot is off", () => {
  const r = startRun("s", 60, DEFAULT_FOCUS, t0);
  expect(livePayload(r, "x", "chatty", t0, real).glyph).toBe(HALO_GLYPH);
  expect(livePayload(r, "x", "quiet", t0, real).glyph).toBe(HALO_GLYPH);
  expect(livePayload(r, "x", "chatty", t0, real, "hood").glyph).toBe(HOOD_GLYPH);
  expect(livePayload(r, "x", "off", t0, real, "hood").glyph).toBe(DROP_GLYPH);
  expect(livePayload(r, "x", "off", t0, real).glyph).toBe(DROP_GLYPH);
});

test("the pill's buttons: open the focus screen, and the action waits to be done once", () => {
  const heard = jest.fn();
  onLiveAct(heard);
  expect(liveRedirect("halo://focus?act=pause")).toBe("/focus");
  expect(heard).toHaveBeenCalledTimes(1);
  expect(takeLiveAct()).toBe("pause");
  expect(takeLiveAct()).toBeNull();
  expect(liveRedirect("halo://focus?x=1&act=skip")).toBe("/focus");
  expect(takeLiveAct()).toBe("skip");
  expect(liveRedirect("halo://focus?act=finish")).toBe("/focus?panel=end");
  expect(takeLiveAct()).toBeNull();
  onLiveAct(null);
});

test("other links pass through unchanged", () => {
  for (const path of ["halo://today", "halo://focus", "halo://focus?act=explode", "/task/abc", "halo://refocus?act=pause"]) {
    expect(liveRedirect(path)).toBe(path);
  }
  expect(takeLiveAct()).toBeNull();
});
