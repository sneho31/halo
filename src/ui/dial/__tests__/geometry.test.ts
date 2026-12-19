import { C, firstFree, fits, gripPaths, hitTest, minuteAt, pointAt, R, roomForGrips, slots, span, stepTo, type DialItem, type Limits } from "../geometry";

const sleep: DialItem = { id: "sleep", title: "Sleep", s: 22 * 60, e: 8 * 60, wraps: true };
const work: DialItem = { id: "work", title: "Work", s: 9 * 60, e: 17 * 60, wraps: false };
const gym: DialItem = { id: "gym", title: "Gym", s: 18 * 60, e: 19 * 60, wraps: false };
const lim = (others: DialItem[], min = 15, max = 1380): Limits => {
  const blocked = new Set<number>();
  others.forEach((o) => slots(o.s, o.e, blocked));
  return { blocked, min, max };
};

describe("dial geometry", () => {
  it("measures spans across midnight", () => {
    expect(span(22 * 60, 8 * 60)).toBe(600);
    expect(span(540, 1020)).toBe(480);
    expect(slots(22 * 60, 8 * 60).size).toBe(40);
  });

  it("puts midnight at the top and 6 AM on the right", () => {
    const [x0, y0] = pointAt(0, R), [x6, y6] = pointAt(360, R);
    expect(Math.round(x0)).toBe(C); expect(Math.round(y0)).toBe(C - R);
    expect(Math.round(x6)).toBe(C + R); expect(Math.round(y6)).toBe(C);
    expect(minuteAt(C + R, C)).toBe(360);
    expect(minuteAt(C, C - R)).toBe(0);
  });

  it("stops a block where its neighbour starts", () => {
    const r = stepTo(gym, "s", 15 * 60, lim([sleep, work]));
    expect(r).toEqual({ s: 17 * 60, e: 19 * 60, stopped: true });
  });

  it("moves freely in open time, in 15-minute steps", () => {
    expect(stepTo(gym, "e", 20 * 60 + 30, lim([sleep, work]))).toEqual({ s: 18 * 60, e: 20 * 60 + 30, stopped: false });
  });

  it("never lets a fixed time run past midnight, or shrink below 15 minutes", () => {
    const late: DialItem = { id: "x", title: "X", s: 23 * 60, e: 23 * 60 + 30, wraps: false };
    expect(stepTo(late, "e", 30, lim([])).e).toBe(1440);
    expect(stepTo(gym, "e", 17 * 60, lim([])).e).toBe(18 * 60 + 15);
  });

  it("keeps sleep between its limits, wrapping midnight", () => {
    const r = stepTo(sleep, "e", 12 * 60, lim([work], 180, 840));
    expect(r.e).toBe(9 * 60);   // work starts at 9: sleep can touch it, not cross it
    expect(stepTo(sleep, "s", 1 * 60, lim([], 180, 840))).toEqual({ s: 60, e: 8 * 60, stopped: false });
    expect(stepTo(sleep, "s", 6 * 60, lim([], 180, 840)).stopped).toBe(true);   // under 3 h
  });

  it("lets blocks that already overlap shrink", () => {
    const clash: DialItem = { id: "c", title: "C", s: 16 * 60, e: 18 * 60, wraps: false };
    expect(fits(clash, 16 * 60 + 30, 18 * 60, lim([work]))).toBe(true);
    expect(fits(clash, 15 * 60, 18 * 60, lim([work]))).toBe(false);
  });

  it("finds the handle nearest the finger, and blocks under it", () => {
    const [x, y] = pointAt(17 * 60, R);
    expect(hitTest(x, y, [work], [{ item: work, sleepKnobs: false }])).toEqual({ kind: "handle", id: "work", end: "e" });
    const [bx, by] = pointAt(13 * 60, R);
    expect(hitTest(bx, by, [sleep, work, gym], [])).toEqual({ kind: "block", id: "work" });
    expect(hitTest(C, C, [sleep, work], [])).toBeNull();
  });

  it("can grab either end of a short block", () => {
    const [sx, sy] = pointAt(18 * 60 - 10, R), [ex, ey] = pointAt(19 * 60 + 10, R);
    const h = [{ item: gym, sleepKnobs: false }];
    expect(hitTest(sx, sy, [gym], h)).toEqual({ kind: "handle", id: "gym", end: "s" });
    expect(hitTest(ex, ey, [gym], h)).toEqual({ kind: "handle", id: "gym", end: "e" });
  });

  it("draws grips on an hour block but not on a 15-minute one", () => {
    expect(roomForGrips(gym.s, gym.e)).toBe(false);
    expect(gripPaths(gym.s, gym.e)[0]).toMatch(/^M /);
    expect(gripPaths(work.s, work.e)[0]).toMatch(/^M /);
    expect(gripPaths(600, 615)).toEqual(["", ""]);
  });

  it("finds the first free hour", () => {
    expect(firstFree(lim([sleep, work, gym]).blocked)).toEqual({ s: 8 * 60, e: 9 * 60 });
    expect(firstFree(slots(0, 0))).toBeNull();
  });
});
