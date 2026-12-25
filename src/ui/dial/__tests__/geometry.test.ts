import { occupancy, type Booking, type Occ } from "../../../engine/dayClash";
import { C, fits, gripPaths, hitTest, layoutLabels, LABEL_ROOM, minuteAt, moveTo, pointAt, R, roomForGrips, slots, span, stepTo, VIEW, wrapLabel, type DialItem, type Limits } from "../geometry";

const sleep: DialItem = { id: "sleep", title: "Sleep", s: 22 * 60, e: 8 * 60, wraps: true };
const work: DialItem = { id: "work", title: "Work", s: 9 * 60, e: 17 * 60, wraps: false };
const gym: DialItem = { id: "gym", title: "Gym", s: 18 * 60, e: 19 * 60, wraps: false };
/** These every day, seen from a Tuesday. */
const occOf = (others: DialItem[]): Occ => occupancy(others.map((x) => ({ ...x, days: [0, 1, 2, 3, 4, 5, 6] })), [{ d: 2 }]);
/** These on their own days (0 = Sunday), seen from a Tuesday. */
const onDays = (others: [DialItem, number[]][]): Occ => occupancy(others.map(([x, days]): Booking => ({ ...x, days })), [{ d: 2 }]);
const lim = (others: DialItem[], min = 15, max = 1440): Limits => ({ occ: occOf(others), min, max });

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
    expect(r).toMatchObject({ s: 17 * 60, e: 19 * 60, stopped: true });
    expect(r.hit?.id).toBe("work");   // says what it ran into
  });

  it("moves freely in open time, in 15-minute steps", () => {
    expect(stepTo(gym, "e", 20 * 60 + 30, lim([sleep, work]))).toMatchObject({ s: 18 * 60, e: 20 * 60 + 30, stopped: false });
  });

  it("brings a time typed to the minute back onto the steps", () => {
    const cls: DialItem = { id: "c", title: "Class", s: 9 * 60 + 51, e: 11 * 60 + 10, wraps: false };
    expect(stepTo(cls, "e", 11 * 60 + 30, lim([]))).toMatchObject({ s: 9 * 60 + 51, e: 11 * 60 + 30 });
    expect(stepTo(cls, "e", 11 * 60, lim([])).e).toBe(11 * 60);
    expect(stepTo(cls, "s", 9 * 60 + 45, lim([])).s).toBe(9 * 60 + 45);
    expect(stepTo(cls, "s", 9 * 60 + 15, lim([])).s).toBe(9 * 60 + 15);
  });

  it("never lets a fixed time shrink below 15 minutes", () => {
    expect(stepTo(gym, "e", 17 * 60, lim([])).e).toBe(18 * 60 + 15);
  });

  describe("past midnight", () => {
    const late: DialItem = { id: "x", title: "X", s: 23 * 60, e: 23 * 60 + 30, wraps: false };
    const night: DialItem = { id: "sleep", title: "Sleep", s: 2 * 60, e: 9 * 60, wraps: true };

    it("drags an end over midnight and back", () => {
      const over = stepTo(late, "e", 60, lim([night]));
      expect(over).toMatchObject({ s: 23 * 60, e: 25 * 60, stopped: false });
      expect(stepTo({ ...late, ...over }, "e", 23 * 60 + 45, lim([night]))).toMatchObject({ e: 23 * 60 + 45 });
      expect(stepTo({ ...late, ...over }, "e", 3 * 60, lim([night]))).toMatchObject({ e: 26 * 60, stopped: true, hit: { id: "sleep" } });
    });

    it("drags a start over midnight: the time belongs to the day it starts on", () => {
      expect(stepTo({ ...late, e: 25 * 60 }, "s", 15, lim([]))).toMatchObject({ s: 15, e: 60 });
      expect(stepTo({ ...late, s: 30, e: 90 }, "s", 23 * 60, lim([]))).toMatchObject({ s: 23 * 60, e: 25 * 60 + 30 });
    });

    it("meets what is booked early the next day, and what still runs from the day before", () => {
      const call: DialItem = { id: "call", title: "Night call", s: 0, e: 60, wraps: false };
      const next = onDays([[call, [3]]]);      // Wednesday, from a Tuesday
      expect(stepTo(late, "e", 45, { occ: next, min: 15, max: 1440 })).toMatchObject({ e: 1440, stopped: true, hit: { id: "call", days: [3] } });
      const shift: DialItem = { id: "shift", title: "Shift", s: 22 * 60, e: 26 * 60, wraps: false };
      const early: DialItem = { id: "e", title: "E", s: 4 * 60, e: 5 * 60, wraps: false };
      expect(stepTo(early, "s", 60, { occ: onDays([[shift, [1]]]), min: 15, max: 1440 })).toMatchObject({ s: 2 * 60, stopped: true, hit: { id: "shift", days: [1] } });
    });

    it("moves a whole block on into the night, up to bedtime", () => {
      const job: DialItem = { id: "job", title: "Job", s: 17 * 60, e: 21 * 60, wraps: false }, occ = occOf([night]);
      expect(moveTo(job, 21 * 60, 22 * 60, occ, 240)).toEqual({ s: 21 * 60, e: 25 * 60, note: null });
      expect(moveTo(job, 21 * 60, 45, occ, 240)).toMatchObject({ s: 21 * 60, e: 25 * 60, note: null });      // held near its end, after midnight
      expect(moveTo(job, 23 * 60, 60, occ, 240)).toEqual({ s: 22 * 60, e: 26 * 60, note: { kind: "stop", at: 26 * 60, hit: expect.objectContaining({ id: "sleep" }), want: { start: 23 * 60, end: 27 * 60 } } });
      expect(moveTo(job, 23 * 60 + 30, 3 * 60, occ, 240)).toMatchObject({ s: 22 * 60, note: { kind: "jump", hit: { id: "sleep" } } });
      expect(moveTo(job, 7 * 60, 7 * 60 + 15, occ, 240)).toMatchObject({ s: 9 * 60, note: { kind: "jump" } });
    });

    it("stays in one piece at midnight, never on the day after", () => {
      const run: DialItem = { id: "run", title: "Run", s: 10 * 60, e: 11 * 60, wraps: false };
      expect(moveTo(run, 23 * 60 + 30, 23 * 60 + 45, occOf([]), 60)).toEqual({ s: 23 * 60 + 30, e: 24 * 60 + 30, note: null });
      expect(moveTo(run, 0, 15, occOf([]), 60)).toEqual({ s: 0, e: 60, note: null });
      expect(moveTo(run, 22 * 60, 9 * 60 + 30, occOf([night]), 14 * 60)).toMatchObject({ s: 9 * 60, e: 23 * 60 });   // the finger is on tomorrow's morning
      const every = [...Array(96).keys()].map((i) => moveTo(run, i * 15, i * 15 + 20, occOf([night]), 60).s);
      expect(every.every((s) => s >= 0 && s < 1440)).toBe(true);
    });
  });

  it("keeps sleep between its limits, wrapping midnight", () => {
    const r = stepTo(sleep, "e", 12 * 60, lim([work], 180, 840));
    expect(r.e).toBe(9 * 60);   // work starts at 9: sleep can touch it, not cross it
    expect(stepTo(sleep, "s", 1 * 60, lim([], 180, 840))).toMatchObject({ s: 60, e: 8 * 60, stopped: false });
    expect(stepTo(sleep, "s", 6 * 60, lim([], 180, 840)).stopped).toBe(true);   // under 3 h
  });

  it("lets blocks that already overlap shrink", () => {
    const clash: DialItem = { id: "c", title: "C", s: 16 * 60, e: 18 * 60, wraps: false };
    expect(fits(clash, 16 * 60 + 30, 18 * 60, lim([work])).ok).toBe(true);
    expect(fits(clash, 15 * 60, 18 * 60, lim([work])).ok).toBe(false);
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


  describe("moving a whole block", () => {
    const run: DialItem = { id: "run", title: "Run", s: 10 * 60, e: 11 * 60, wraps: false };
    const others = occOf([sleep, work, gym]);   // free: 8–9, 17–18, 19–22

    it("follows the finger in free time, kept inside the gap", () => {
      expect(moveTo(run, 19 * 60 + 30, 20 * 60, others, 60)).toMatchObject({ s: 19 * 60 + 30, e: 20 * 60 + 30, note: null });
      expect(moveTo(run, 21 * 60 + 30, 21 * 60 + 45, others, 60)).toMatchObject({ s: 21 * 60, e: 22 * 60, note: { kind: "stop", hit: { id: "sleep" }, at: 22 * 60 } });   // held back by sleep, and it says so
      expect(moveTo(run, 16 * 60 + 45, 17 * 60 + 15, others, 60)).toMatchObject({ s: 17 * 60, note: { kind: "stop", hit: { id: "work" }, at: 17 * 60 } });
    });

    it("fills a gap that is too short, and gets its length back in a bigger one", () => {
      const r = moveTo(run, 8 * 60, 8 * 60 + 15, occOf([sleep, work, gym]), 90);
      expect(r).toMatchObject({ s: 8 * 60, e: 9 * 60, note: { kind: "fill", len: 60, full: 90 } });
      expect(moveTo({ ...run, s: r.s, e: r.e }, 19 * 60 + 30, 20 * 60, others, 90)).toMatchObject({ s: 19 * 60 + 30, e: 21 * 60, note: null });
    });

    it("waits in the gap nearest the finger when the finger is on something", () => {
      // Gym 18–19: the finger just past 18 is nearer the 17–18 gap; past the middle it jumps to 19
      expect(moveTo(run, 18 * 60, 18 * 60 + 15, others, 30)).toMatchObject({ s: 17 * 60 + 30, e: 18 * 60, note: { kind: "jump", hit: { id: "gym" } } });
      expect(moveTo(run, 18 * 60, 18 * 60 + 45, others, 30)).toMatchObject({ s: 19 * 60, e: 19 * 60 + 30, note: { kind: "jump", at: 19 * 60 } });
    });


    it("says when there is no free time at all", () => {
      expect(moveTo(run, 0, 0, occOf([{ id: "x", title: "X", s: 0, e: 0, wraps: true }]), 60).note).toEqual({ kind: "none" });
    });
  });

  describe("names outside the ring", () => {
    it("wraps to two lines at the dot or at spaces", () => {
      expect(wrapLabel("Gym · Tu Th")).toEqual(["Gym", "Tu Th"]);
      expect(wrapLabel("Spanish class")).toEqual(["Spanish", "class"]);
      expect(wrapLabel("Team meeting · Sa")).toEqual(["Team", "meeting", "Sa"]);
      expect(wrapLabel("Work")).toEqual(["Work"]);
      const long = wrapLabel("Weekly planning with the whole team");
      expect(long).toHaveLength(2);
      expect(long.every((l) => l.length <= LABEL_ROOM)).toBe(true);
      expect(long[1].endsWith("…")).toBe(true);
    });

    it("never cuts a long word: near the top it reaches in over the ring, beside the ring it breaks (the phone showed Electro…, 24 Dec)", () => {
      const [top, side] = layoutLabels([
        { id: "night", s: 21 * 60, e: 25 * 60, text: "Electronics" },
        { id: "evening", s: 17 * 60, e: 19 * 60, text: "Electronics" },
      ]);
      expect(top.lines).toEqual(["Electronics"]);
      expect(Math.hypot(top.x - C, Math.abs(top.y - C) - 11)).toBeGreaterThan(R + 14);   // clear of the ring
      expect(side.lines).toEqual(["Electro-", "nics"]);
    });

    it("a name at the top doesn't push one at the bottom out of the picture", () => {
      const [low] = layoutLabels([{ id: "m", s: 14 * 60, e: 15 * 60, text: "Team meeting" }, { id: "e", s: 21 * 60, e: 25 * 60, text: "Electronics" }]);
      expect(low.y + 18).toBeLessThanOrEqual(VIEW.y + VIEW.h);
    });

    it("puts names on the side of their block and keeps them apart", () => {
      const out = layoutLabels([
        { id: "a", s: 9 * 60, e: 10 * 60, text: "A" },
        { id: "b", s: 10 * 60, e: 10 * 60 + 15, text: "B" },
        { id: "c", s: 20 * 60, e: 21 * 60, text: "C" },
      ]);
      const [a, b, c] = out;
      expect(a.right && b.right && !c.right).toBe(true);
      expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(13.5);
      for (const l of out) expect(l.y).toBeGreaterThanOrEqual(VIEW.y);
    });
  });
});
