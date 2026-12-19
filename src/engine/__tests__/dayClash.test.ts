import { bookings, clashesOf, clashesOn, dayList, fixFor, occupancy, overlapMinutes, slotsOf, totalOverlap } from "../dayClash";
import type { Commitment } from "../types";

const WD = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const profile = { sleep: 23 * 60, wake: 7 * 60, workDays: [0, 1, 2, 3, 4, 5, 6], workStart: 570, workEnd: 855, restDays: [0] };
const gym: Commitment = { id: "gym", title: "Gym", days: [2, 4], start: 8 * 60, end: 9 * 60 + 30 };
const meet: Commitment = { id: "meet", title: "Team meeting", days: [], date: "2026-12-12", start: 14 * 60, end: 18 * 60 };   // a Saturday

describe("what is booked in a week", () => {
  const all = bookings(profile, [gym, meet]);

  it("leaves work out on rest days", () => {
    expect(all.find((b) => b.id === "work")?.days).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("rounds odd times outward to whole slots", () => {
    expect(slotsOf(9 * 60 + 10, 9 * 60 + 50, false)).toEqual([36, 37, 38, 39]);
    expect(slotsOf(23 * 60, 60, true)).toHaveLength(8);
  });

  it("knows who holds a slot, and on which of the asked days", () => {
    const occ = occupancy(all, [{ d: 1 }, { d: 2 }], "run");
    expect(occ[33].map((o) => o.id)).toEqual(["gym"]);    // 8:15
    expect(occ[33][0].days).toEqual([2]);
    expect(occ[40].map((o) => o.id)).toEqual(["work"]);   // 10:00
  });

  it("counts a one-off only on its own date when the date is known", () => {
    expect(occupancy(all, [{ d: 6, key: "2026-12-19" }])[60]).toHaveLength(0);
    expect(occupancy(all, [{ d: 6, key: "2026-12-12" }])[60].map((o) => o.id)).toEqual(["meet"]);
    expect(occupancy(all, [{ d: 6 }])[60].map((o) => o.id)).toEqual(["meet"]);   // any Saturday: a weekly time would meet it
  });

  it("measures overlap, also across midnight", () => {
    expect(overlapMinutes({ s: 570, e: 855, wraps: false }, { s: 840, e: 1080, wraps: false })).toBe(15);
    expect(overlapMinutes({ s: 23 * 60, e: 7 * 60, wraps: true }, { s: 6 * 60, e: 8 * 60, wraps: false })).toBe(60);
    expect(overlapMinutes({ s: 23 * 60, e: 7 * 60, wraps: true }, { s: 22 * 60, e: 23 * 60 + 30, wraps: false })).toBe(30);
  });

  it("finds Saturday's meeting on top of work, and the fix", () => {
    const pairs = clashesOn(all, { d: 6, key: "2026-12-12" });
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ a: { id: "work" }, b: { id: "meet" }, minutes: 15 });
    expect(fixFor(pairs[0])).toEqual({ id: "meet", s: 855, e: 18 * 60 });
  });

  it("moves a block off sleep, never sleep itself", () => {
    const early = bookings(profile, [{ id: "run", title: "Run", days: [3], start: 6 * 60 + 30, end: 7 * 60 + 30 }]);
    const p = clashesOn(early, { d: 3 });
    expect(fixFor(p[0])).toEqual({ id: "run", s: 7 * 60, e: 7 * 60 + 30 });
  });

  it("sees a weekly time on top of something on only one of its days", () => {
    const run = { id: "run", title: "Run", days: [1, 2], s: 8 * 60, e: 9 * 60, wraps: false };
    const hits = clashesOf(run, all);
    expect(hits.map((c) => [c.a.id, c.days])).toEqual([["gym", [2]]]);
  });

  it("adds up all the overlap in a week", () => {
    expect(totalOverlap(all)).toBe(15);
    expect(totalOverlap(bookings(profile, [gym]))).toBe(0);
  });

  it("names days the short way", () => {
    expect(dayList([2, 4], WD)).toBe("Tu Th");
    expect(dayList([1, 2, 3, 4, 5], WD)).toBe("Mo–Fr");
    expect(dayList([0, 1, 2, 3, 4, 5, 6], WD)).toBe("every day");
  });
});
