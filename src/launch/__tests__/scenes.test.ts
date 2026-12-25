import { BP, figure, frameOf, ICON, poseAt, toPath } from "../../mascot/art";
import { BELOW, covered, duckBy, ducked, FIRST, firstScene, headDrop, headIn, HOLD, place, sheetLeft, SLIDE, textIn, waiting, waitScene, WAIT_LOOP, type FirstCols } from "../scenes";

/** The openings: where they start and end (exactly on the splash and on the landing spot), and no jumps between. */
const from = { x: 176, y: 459, k: 0.42 }, home = { x: 176, y: 345, k: 0.42 };
const cols: FirstCols = { hero: ICON, on: BP.light, page: "#F1F7F7", hole: "#12393E", shadow: "#D4E1E1" };

test("waiting starts as the still splash", () => {
  const w = waiting(0);
  expect(w.s.h).toBeCloseTo(1);
  expect(w.s.sq).toBeCloseTo(1);
  expect(w.s.ex ?? 0).toBe(0);
  expect(w.scribble).toBe(0);
});

test("he stands still while the phone's own splash fades out on top of him, then looks around", () => {
  const eyes = (t: number) => toPath(figure(waiting(t).s).eyes);
  expect(eyes(HOLD)).toBe(eyes(0));
  expect(waiting(HOLD).s.ex ?? 0).toBe(0);
  expect(Math.abs(waiting(HOLD + 0.4).s.ex ?? 0)).toBeGreaterThan(20);
});

test("he looks down from wherever the waiting was, without a jump, and then is one still picture", () => {
  const drawn = (t: number, u: number) => toPath(figure(waitScene(t, u).s).eyes);
  const still = drawn(0, 1);
  for (let t = 0; t < WAIT_LOOP + HOLD; t += 0.07) {
    expect(waitScene(t, 0).s).toEqual(waiting(t).s);
    expect(drawn(t, 1)).toBe(still);
    expect(waitScene(t, 1).markO).toBe(0);
    for (let u = 0; u < 1; u += 0.05) expect(Math.abs((waitScene(t, u + 0.05).s.ey ?? 0) - (waitScene(t, u).s.ey ?? 0))).toBeLessThan(4);
  }
});

test("the page comes up in front of him and hides all of him, however high it stops", () => {
  const f = figure(waitScene(0, 1).s), tall = 430 - Math.min(...f.ringTop.flatMap((p) => p.filter((_, i) => i % 2 === 1)));
  for (const [h, top] of [[640, 300], [640, 400], [780, 310], [780, 470], [915, 330], [1280, 350]]) {
    const at = { x: 176, y: h / 2 + 69, k: 0.42 }, drop = h - top + BELOW, by = duckBy(at, top);
    expect(at.y + by - tall * at.k).toBeGreaterThan(top + 8);
    expect(h - covered(SLIDE, drop)).toBeCloseTo(top, 5);                    // he is cut off exactly at the page's edge
    expect([covered(-1, drop), covered(0, drop), ducked(-1), ducked(0), ducked(SLIDE)]).toEqual([0, 0, 0, 0, 1]);
  }
});

test("Today's header and sheet: hidden and below at the start, in place at the end", () => {
  expect([headIn(0), sheetLeft(0)]).toEqual([0, 1]);
  expect(headIn(SLIDE)).toBe(1);
  expect(headDrop(SLIDE)).toBeCloseTo(0, 5);
  expect(sheetLeft(SLIDE)).toBeCloseTo(0, 5);
  expect(headIn(-1)).toBe(0);
});

test("the first launch draws clean shapes all the way through", () => {
  for (let t = 0; t <= FIRST; t += 1 / 30) {
    const f = firstScene(t, from, home, 780, cols);
    for (const d of Object.values(f.d)) expect(d).not.toMatch(/NaN|Infinity/);
    expect(Number.isFinite(f.pageTop)).toBe(true);
    expect(f.fall.on).toBe(!f.page);    // the falling HALO is there until the page covers him, and not a moment longer
  }
});

test("the first launch ends exactly where the welcome HALO takes over: happy, part way into his smile", () => {
  const f = firstScene(FIRST, from, home, 780, cols);
  const mine = figure(poseAt("happy", 0.75), place(home.x, home.y, home.k));
  // the same body and eyes, within a fraction of a dp
  const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const a = nums(f.d.body), b = nums(toPath(mine.body));
  expect(a.length).toBe(b.length);
  expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(0.6);
  const e1 = nums(f.d.eyes), e2 = nums(toPath(mine.eyes));
  expect(Math.max(...e1.map((v, i) => Math.abs(v - e2[i])))).toBeLessThan(0.6);
  expect(f.d.ringTop).not.toBe("");     // the halo is back on his head
  expect(f.page).toBe(1);
  expect(frameOf("happy", poseAt("happy", 0.75), 0.75, true).m0).not.toBe("");
});

test("the welcome text comes in as he lands, and is all there at the end", () => {
  expect(textIn(0, 0).opacity).toBe(0);
  expect(textIn(FIRST, 0.15).opacity).toBe(1);
  expect(textIn(FIRST, 0.15).transform[0].translateY).toBe(0);
});
