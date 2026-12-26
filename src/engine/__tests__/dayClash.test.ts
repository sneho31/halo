import { bookings, clashesOf, clashesOn, daysOn, dayList, fixFor, freeOn, laterNight, occupancy, overlapOn, partOn, slotsOf, tailOn, totalOverlap, type Booking } from "../dayClash";
import { blocksOfDay } from "../planner";
import type { Commitment, Profile } from "../types";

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
    expect(slotsOf(9 * 60 + 10, 9 * 60 + 50)).toEqual([36, 37, 38, 39]);
    expect(slotsOf(23 * 60, 25 * 60)).toEqual([92, 93, 94, 95, 96, 97, 98, 99]);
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

  it("knows what is free on all of the asked days, to the minute", () => {
    const run: Commitment = { id: "run", title: "Run", days: [1], start: 1130, end: 1165 };   // Monday 18:50 – 19:25
    expect(freeOn(bookings(profile, [gym, meet, run]), [{ d: 1 }, { d: 2 }])).toEqual([
      { start: 420, end: 480 }, { start: 855, end: 1130 }, { start: 1165, end: 1380 },
    ]);
  });

  it("measures overlap, also across midnight", () => {
    const [sleep, work] = all, at = (s: number, e: number) => ({ s, e, wraps: false });
    expect(overlapOn(work, at(840, 1080), { d: 1 })).toBe(15);
    expect(overlapOn(work, at(840, 1080), { d: 0 })).toBe(0);     // a rest day
    expect(overlapOn(sleep, at(6 * 60, 8 * 60), { d: 1 })).toBe(60);
    expect(overlapOn(sleep, at(22 * 60, 23 * 60 + 30), { d: 1 })).toBe(30);
    expect(overlapOn(sleep, at(21 * 60, 25 * 60), { d: 1 })).toBe(120);
  });

  it("finds Saturday's meeting on top of work, and the fix", () => {
    const pairs = clashesOn(all, { d: 6, key: "2026-12-12" });
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ a: { id: "work" }, b: { id: "meet" }, minutes: 15 });
    expect(fixFor(pairs[0])).toEqual({ id: "meet", s: 855, e: 18 * 60 });
  });

  it("a whole day off overlaps nothing and stops nothing", () => {
    const off: Commitment = { id: "off", title: "Day off", days: [], date: "2026-12-24", start: 0, end: 1440 };
    const t = { d: 4, key: "2026-12-24" }, cms = [{ ...gym, days: [4] }, off], booked = bookings({ ...profile, workDays: [] }, cms);
    expect(booked.map((b) => b.id)).toEqual(["sleep", "gym"]);
    expect(clashesOn(booked, t)).toEqual([]);
    expect(freeOn(booked, [t])).toEqual([{ start: 420, end: 480 }, { start: 570, end: 1380 }]);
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

  describe("a time that runs past midnight (21:00 to 1:00)", () => {
    const night = { ...profile, workDays: [1, 2, 3, 4, 5], restDays: [], workStart: 21 * 60, workEnd: 25 * 60, sleep: 2 * 60, wake: 9 * 60 };
    const block = (days: number[], s: number, e: number): Booking => ({ id: "x", title: "X", days, s, e, wraps: false });

    it("belongs to the day it starts on, and is still there the next morning", () => {
      const occ = occupancy(bookings(night, []), [{ d: 2 }], "sleep");
      expect(occ[2]).toEqual([{ id: "work", title: "Work", days: [1], date: undefined }]);   // Tuesday 0:30 is Monday's work
      expect(occ[90].map((o) => o.days)).toEqual([[2]]);                                     // 22:30
      expect(occ[98].map((o) => o.days)).toEqual([[2]]);                                     // and 0:30 the night after
      const work = bookings(night, [])[1];
      expect([tailOn(work, { d: 2 }), tailOn(work, { d: 6 }), tailOn(work, { d: 1 })]).toEqual([60, 60, 0]);
    });

    it("is in the way of the next morning, not of its own", () => {
      const all = bookings(night, []), call = { s: 30, e: 90, wraps: false };
      expect(overlapOn(all[1], call, { d: 2 })).toBe(30);
      expect(overlapOn(all[1], call, { d: 1 })).toBe(0);    // nothing on Sunday evening
      expect(daysOn(all[1], [{ d: 2 }], { s: 30, e: 90 })).toEqual([1]);
      expect(overlapOn(block([2], 60, 180), { s: 22 * 60, e: 26 * 60, wraps: false }, { d: 1 })).toBe(60);
    });

    it("sits on a bedtime before it ends, and only the evening is given back", () => {
      const all = bookings({ ...night, sleep: 23 * 60, wake: 7 * 60 }, []);
      const [clash] = clashesOf(all[1], all);
      expect(clash).toMatchObject({ a: { id: "sleep" }, minutes: 120, at: [1, 2, 3, 4, 5] });
      expect(clashesOn(all, { d: 1 })).toHaveLength(1);
      expect(clashesOn(all, { d: 6 })).toHaveLength(0);     // Saturday has no work of its own
      expect(fixFor(clashesOn(all, { d: 1 })[0])).toEqual({ id: "work", s: 21 * 60, e: 23 * 60 });
      expect(totalOverlap(all)).toBe(600);
    });

    it("stops at something early the next day, on both days it is looked at", () => {
      const all = bookings(night, [{ id: "call", title: "Night call", days: [2], start: 30, end: 90 }]);
      for (const d of [1, 2]) {
        const pairs = clashesOn(all, { d });
        expect(pairs).toHaveLength(1);
        expect(fixFor(pairs[0])).toEqual({ id: "work", s: 21 * 60, e: 24 * 60 + 30 });
      }
    });

    it("leaves free time that runs on after midnight, up to bedtime", () => {
      const none = { ...night, workDays: [] };
      expect(freeOn(bookings(none, []), [{ d: 1 }])).toEqual([{ start: 0, end: 120 }, { start: 540, end: 26 * 60 }]);
      expect(freeOn(bookings(night, []), [{ d: 2 }])).toEqual([{ start: 60, end: 120 }, { start: 540, end: 21 * 60 }]);
    });

    it("shows whole on its own day, and only its last part on the morning after", () => {
      const work = bookings(night, [])[1];
      expect([partOn(work, [{ d: 1 }]), partOn(work, [{ d: 6 }]), partOn(work, [{ d: 0 }])]).toEqual([{ s: 1260, e: 1500 }, { s: 0, e: 60 }, null]);
      expect(partOn(work, [{ d: 6 }, { d: 1 }])).toEqual({ s: 1260, e: 1500 });
    });

    describe("a later bedtime for it", () => {
      const work = block([1, 2, 3, 4, 5], 21 * 60, 25 * 60), said = { sleep: 23 * 60, wake: 7 * 60, assumed: [] }, guess = { ...said, assumed: ["sleep"] };
      const early = block([3], 7 * 60 + 30, 8 * 60);

      it("moves only the bedtime when the user gave the night, and the whole night when it was a guess", () => {
        expect(laterNight(said, [], work)).toEqual({ sleep: 60, wake: 420 });
        expect(laterNight(guess, [], work)).toEqual({ sleep: 60, wake: 540 });
        expect(laterNight(guess, [], block([1], 22 * 60, 30 * 60))).toEqual({ sleep: 360, wake: 840 });   // a night shift: sleep after it
      });
      it("never puts the night on something else", () => {
        expect(laterNight(guess, [{ ...early, id: "class" }], work)).toEqual({ sleep: 60, wake: 420 });    // sleeping until 9 would cover the class
        expect(laterNight(said, [{ ...block([2], 22 * 60, 23 * 60), id: "call" }], work)).toBeNull();       // something else is in the way too
      });
      it("offers nothing when bedtime isn't the problem, or no real night is left", () => {
        expect(laterNight(said, [], block([1], 18 * 60, 19 * 60))).toBeNull();
        expect(laterNight(said, [], block([1], 6 * 60, 8 * 60))).toBeNull();       // that is about waking up
        expect(laterNight(said, [], block([1], 21 * 60, 29 * 60))).toBeNull();     // two hours of sleep
        expect(laterNight(said, [], block([1], 23 * 60 + 30, 25 * 60))).toBeNull();
      });
    });

    it("on one date only takes the night after that date", () => {
      const party: Commitment = { id: "party", title: "Party", days: [], date: "2026-12-12", start: 21 * 60, end: 25 * 60 };
      const all = bookings({ ...night, workDays: [] }, [party]);
      expect(occupancy(all, [{ d: 0, key: "2026-12-13" }])[2].map((o) => o.id)).toEqual(["party"]);
      expect(occupancy(all, [{ d: 0, key: "2026-12-20" }])[2]).toHaveLength(0);
    });
  });

  it("names days the short way", () => {
    expect(dayList([2, 4], WD)).toBe("Tu Th");
    expect(dayList([1, 2, 3, 4, 5], WD)).toBe("Mo–Fr");
    expect(dayList([0, 1, 2, 3, 4, 5, 6], WD)).toBe("every day");
  });
});

describe("a day off with a bedtime after midnight", () => {
  it("is on its own date, not on the evening before (found on the phone, 24 Dec)", () => {
    const p: Profile = { ...profile, sleep: 60, wake: 510, workDays: [], dailyLimit: 240, reservePct: 0.3, chronotype: null, assumed: [] };
    const off: Commitment = { id: "off", title: "Day off", days: [], date: "2026-12-24", start: 0, end: 1440 };
    const on = (d: number) => blocksOfDay(new Date(2026, 11, d).getTime(), p, [off]).map((b) => b.id);
    expect([on(23), on(24), on(25)]).toEqual([[], ["off"], []]);
  });
});
