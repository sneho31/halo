import { blocksOn, dayCapacity, planAll } from "../../engine/planner";
import { addDays, atMinutes, dayKey, MIN, startOfDay } from "../../engine/time";
import type { PlanInput, Session, Task } from "../../engine/types";
import { calendarsFrom, fromGoogle, HALO_MARK, localDate, type GEvent } from "../normalize";
import { calCommitments, daySlices, isBusy, keyOf, pendingEvents, stripEvents, unclearWhy } from "../rules";
import type { CalEvent, CalSettings } from "../types";
import { diffEvents, haveFrom, wanted, type Wanted } from "../write";

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();   // December 2026, local time
const NOW = at(2, 18, 0);   // Wed 2 Dec, 18:00
const T = { due: (t: string) => `Due: ${t}`, done: (t: string) => `✓ ${t}` };
const settings = (over: Partial<CalSettings> = {}): CalSettings => ({
  connected: true, account: "me@example.com", show: "deadlines", status: "ok",
  calendars: [{ id: "me", name: "Personal", color: "#2E9E6A", use: true, primary: true }, { id: "fam", name: "Family", color: "#E07B39", use: false, shared: true }],
  ...over,
});
const ev = (over: Partial<CalEvent>): CalEvent => ({ id: "e", calId: "me", title: "Meeting", start: at(3, 10), end: at(3, 11), ...over });

describe("reading Google events", () => {
  const g = (over: GEvent): GEvent => ({ id: "g1", status: "confirmed", summary: " Client call ", start: { dateTime: "2026-12-03T10:00:00+06:00" }, end: { dateTime: "2026-12-03T11:00:00+06:00" }, ...over });

  test("a timed event, in any time zone, becomes the same instant", () => {
    const e = fromGoogle(g({}), "me")!;
    expect(e).toMatchObject({ id: "g1", calId: "me", title: "Client call" });
    expect(e.start).toBe(Date.parse("2026-12-03T04:00:00Z"));
    expect(e.end - e.start).toBe(60 * MIN);
    expect(fromGoogle(g({ start: { dateTime: "2026-12-03T04:00:00Z" }, end: { dateTime: "2026-12-03T05:00:00Z" } }), "me")!.start).toBe(e.start);
  });

  test("cancelled, declined, work-location and zero-length events take no time", () => {
    expect(fromGoogle(g({ status: "cancelled" }), "me")).toBeNull();
    expect(fromGoogle(g({ attendees: [{ self: true, responseStatus: "declined" }] }), "me")).toBeNull();
    expect(fromGoogle(g({ eventType: "workingLocation" }), "me")).toBeNull();
    expect(fromGoogle(g({ end: { dateTime: "2026-12-03T10:00:00+06:00" } }), "me")).toBeNull();
    expect(fromGoogle(g({ start: { dateTime: "nonsense" } }), "me")).toBeNull();
    expect(fromGoogle({ ...g({}), id: undefined }, "me")).toBeNull();
  });

  test("all-day events use local midnights; the end date is exclusive; a missing end is one day", () => {
    const e = fromGoogle(g({ start: { date: "2026-12-04" }, end: { date: "2026-12-06" } }), "me")!;
    expect(e.allDay).toBe(true);
    expect(e.start).toBe(new Date(2026, 11, 4).getTime());
    expect(e.end).toBe(new Date(2026, 11, 6).getTime());
    const one = fromGoogle(g({ start: { date: "2026-12-04" }, end: undefined }), "me")!;
    expect(one.end).toBe(new Date(2026, 11, 5).getTime());
  });

  test("free, maybe, unanswered, focus time, out of office and repeating events are marked", () => {
    expect(fromGoogle(g({ transparency: "transparent" }), "me")!.free).toBe(true);
    expect(fromGoogle(g({ status: "tentative" }), "me")!.maybe).toBe(true);
    expect(fromGoogle(g({ attendees: [{ self: true, responseStatus: "tentative" }] }), "me")!.maybe).toBe(true);
    expect(fromGoogle(g({ attendees: [{ self: true, responseStatus: "needsAction" }] }), "me")!.maybe).toBe(true);
    expect(fromGoogle(g({ attendees: [{ self: true, responseStatus: "accepted" }, { responseStatus: "declined" }] }), "me")!.maybe).toBeUndefined();
    expect(fromGoogle(g({ eventType: "focusTime" }), "me")!.kind).toBe("focusTime");
    expect(fromGoogle(g({ eventType: "outOfOffice" }), "me")!.kind).toBe("outOfOffice");
    expect(fromGoogle(g({ recurringEventId: "series1" }), "me")!.seriesId).toBe("series1");
  });

  test("calendars: HALO's own is left out; shared ones start off; the user's choices are kept", () => {
    const list = calendarsFrom([
      { id: "team", summary: "Team", accessRole: "reader" },
      { id: "me", summary: "me@example.com", summaryOverride: "Personal", accessRole: "owner", primary: true, backgroundColor: "#123456" },
      { id: "halo", summary: "HALO", accessRole: "owner", description: HALO_MARK },
      { id: "work", summary: "Work", accessRole: "writer" },
      { id: "gone", summary: "Old", accessRole: "owner", deleted: true },
    ], [{ id: "work", name: "Work", color: "#000", use: false }]);
    expect(list.map((c) => [c.id, c.name, c.use])).toEqual([["me", "Personal", true], ["work", "Work", false], ["team", "Team", false]]);
    expect(list[0].color).toBe("#123456");
    expect(calendarsFrom([{ id: "x", summary: "X", accessRole: "owner" }], [], "x")).toEqual([]);
  });
});

describe("which events take the user's time", () => {
  test("only unclear events are asked about; each has a reason", () => {
    expect(unclearWhy(ev({}))).toBeNull();
    expect(unclearWhy(ev({ allDay: true }))).toBe("allDay");
    expect(unclearWhy(ev({ free: true }))).toBe("free");
    expect(unclearWhy(ev({ maybe: true }))).toBe("maybe");
    expect(unclearWhy(ev({ kind: "focusTime" }))).toBe("focus");
    expect(unclearWhy(ev({ end: at(3, 14) }))).toBe("long");
    expect(unclearWhy(ev({ kind: "outOfOffice", end: at(3, 18) }))).toBeNull();
    expect(unclearWhy(ev({ kind: "birthday", allDay: true }))).toBeNull();
  });

  test("before an answer: free, all-day and focus time leave time open; maybe and long keep it; answers win", () => {
    expect(isBusy(ev({}), {})).toBe(true);
    expect(isBusy(ev({ allDay: true }), {})).toBe(false);
    expect(isBusy(ev({ free: true }), {})).toBe(false);
    expect(isBusy(ev({ kind: "focusTime" }), {})).toBe(false);
    expect(isBusy(ev({ maybe: true }), {})).toBe(true);
    expect(isBusy(ev({ end: at(3, 15) }), {})).toBe(true);
    expect(isBusy(ev({ kind: "outOfOffice", allDay: true }), {})).toBe(true);
    expect(isBusy(ev({ free: true }), { e: "busy" })).toBe(true);
    expect(isBusy(ev({ seriesId: "s", id: "e2" }), { s: "free" })).toBe(false);   // an answer covers the whole series
  });

  test("an event over midnight and an event over several days are split by day", () => {
    expect(daySlices(at(3, 22), at(4, 1))).toEqual([{ date: "2026-12-03", start: 22 * 60, end: 1440 }, { date: "2026-12-04", start: 0, end: 60 }]);
    expect(daySlices(at(3, 9), at(5, 17)).map((x) => [x.date, x.start, x.end])).toEqual([["2026-12-03", 540, 1440], ["2026-12-04", 0, 1440], ["2026-12-05", 0, 1020]]);
    expect(daySlices(new Date(2026, 11, 4).getTime(), new Date(2026, 11, 5).getTime())).toEqual([{ date: "2026-12-04", start: 0, end: 1440 }]);
    expect(daySlices(at(3, 10, 7), at(3, 10, 52))).toEqual([{ date: "2026-12-03", start: 607, end: 652 }]);
  });

  test("busy events on used calendars become fixed blocks the planner works around", () => {
    const events = [
      ev({ id: "a" }),
      ev({ id: "b", calId: "fam" }),                          // a calendar that is off
      ev({ id: "c", free: true }),                            // open until the user says otherwise
      ev({ id: "d", allDay: true, start: localDate("2026-12-05"), end: localDate("2026-12-06") }),
      ev({ id: "e", title: "" }),
    ];
    const s = settings();
    expect(calCommitments(events, s, {}).map((c) => c.cal)).toEqual(["a", "e"]);
    expect(calCommitments(events, s, {})[1].title).toBe("Busy");
    const kept = calCommitments(events, s, { d: "busy" }).find((c) => c.cal === "d")!;
    expect(kept).toMatchObject({ date: "2026-12-05", start: 0, end: 1440, allDay: true });
    expect(calCommitments(events, { ...s, connected: false }, {})).toEqual([]);
    const blocks = blocksOn(at(3, 0), { wake: 420, sleep: 1380, workDays: [], workStart: 0, workEnd: 0, dailyLimit: 240, restDays: [], reservePct: 0.3, chronotype: null, assumed: [] }, calCommitments(events, s, {}));
    expect(blocks[0]).toMatchObject({ start: at(3, 10), end: at(3, 11), cal: "a" });
  });

  test("the planner never places a session on a busy calendar event, and an all-day 'keep free' empties the day", () => {
    const profile = { wake: 7 * 60, sleep: 23 * 60, workDays: [], workStart: 0, workEnd: 0, dailyLimit: 600, restDays: [], reservePct: 0, chronotype: null, assumed: [] };
    const task: Task = { id: "t", title: "Report", source: "", deadline: at(4, 23, 59), estimate: 300, effortSource: "words", type: "focus", createdAt: NOW, doneMin: 0 };
    const events = [ev({ id: "m", start: at(3, 9), end: at(3, 21) }), ev({ id: "x", allDay: true, start: localDate("2026-12-04"), end: localDate("2026-12-05") })];
    const commitments = calCommitments(events, settings(), { x: "busy" });
    const input: PlanInput = { now: NOW, profile, commitments, tasks: [task], sessions: [], overrides: {} };
    const r = planAll(input, { keepExisting: false });
    for (const s of r.sessions) expect(s.start >= at(3, 21) || s.end <= at(3, 9) || s.start >= at(5, 0)).toBe(true);
    expect(r.sessions.some((s) => dayKey(s.start) === "2026-12-04")).toBe(false);
    expect(dayCapacity(startOfDay(at(4, 12)), input).freeMin).toBe(0);
  });

  test("questions: unclear, unanswered, soon, not over, not put off, one per series, soonest first", () => {
    const events = [
      ev({ id: "late", allDay: true, start: localDate("2026-12-20"), end: localDate("2026-12-21") }),   // more than 2 weeks away
      ev({ id: "over", free: true, start: at(1, 9), end: at(1, 10) }),
      ev({ id: "s1", seriesId: "gym", free: true, start: at(6, 19), end: at(6, 20) }),
      ev({ id: "s2", seriesId: "gym", free: true, start: at(13, 19), end: at(13, 20) }),
      ev({ id: "maybe", maybe: true, start: at(4, 19), end: at(4, 21) }),
      ev({ id: "clear" }),
      ev({ id: "said", free: true }),
      ev({ id: "later", maybe: true, start: at(8, 19), end: at(8, 20) }),
      ev({ id: "off", calId: "fam", allDay: true, start: localDate("2026-12-04"), end: localDate("2026-12-05") }),
    ];
    const list = pendingEvents(events, settings(), { said: "free" }, { later: addDays(NOW, 1) }, NOW);
    expect(list.map((e) => e.id)).toEqual(["maybe", "s1"]);   // "later" waits until tomorrow
    expect(keyOf(list[1])).toBe("gym");
    // the day after "Ask me later", it is asked again
    expect(pendingEvents(events, settings(), { said: "free" }, { later: addDays(NOW, 1) }, addDays(NOW, 2)).map((e) => e.id)).toContain("later");
  });

  test("the strip above a day shows its all-day events and the events HALO may plan over", () => {
    const events = [ev({ id: "meet" }), ev({ id: "free", free: true }), ev({ id: "bday", allDay: true, start: localDate("2026-12-03"), end: localDate("2026-12-04") }), ev({ id: "other", allDay: true, start: localDate("2026-12-07"), end: localDate("2026-12-08") })];
    const strip = stripEvents(events, settings(), { bday: "busy" }, atMinutes(at(3, 0), 0), addDays(at(3, 0), 1));
    expect(strip.map((x) => [x.event.id, x.busy])).toEqual([["bday", true], ["free", false]]);
  });
});

describe("HALO's calendar", () => {
  const task = (over: Partial<Task> = {}): Task => ({ id: "t1", title: "Report", source: "", deadline: at(4, 23, 59), estimate: 120, effortSource: "words", type: "focus", createdAt: NOW, doneMin: 0, ...over });
  const ses = (over: Partial<Session> = {}): Session => ({ id: "s1", taskId: "t1", start: at(3, 19), end: at(3, 20), state: "planned", reason: "", more: [], ...over });

  test("off writes nothing; deadlines only writes due dates; sessions adds the work", () => {
    expect(wanted([task()], [ses()], "off", NOW, T)).toEqual([]);
    const d = wanted([task()], [ses()], "deadlines", NOW, T);
    expect(d).toEqual([{ key: "d:t1", summary: "Due: Report", start: { date: "2026-12-04" }, end: { date: "2026-12-05" } }]);
    const all = wanted([task()], [ses()], "sessions", NOW, T);
    expect(all.map((w) => w.key)).toEqual(["d:t1", "s:s1"]);
    expect(all[1]).toMatchObject({ summary: "Report", start: { dateTime: new Date(at(3, 19)).toISOString() } });
  });

  test("a deadline at a time is a short event at that time; finished, open-ended and past tasks have none", () => {
    expect(wanted([task({ deadline: at(4, 17) })], [], "deadlines", NOW, T)[0]).toMatchObject({ start: { dateTime: new Date(at(4, 17)).toISOString() }, end: { dateTime: new Date(at(4, 17, 15)).toISOString() } });
    expect(wanted([task({ done: true }), task({ id: "o", open: true }), task({ id: "p", deadline: at(1, 23, 59) })], [], "deadlines", NOW, T)).toEqual([]);
  });

  test("sessions: moved ones and earlier days are left out; done ones today are ticked", () => {
    const list = wanted([task()], [ses({ id: "m", state: "moved" }), ses({ id: "old", start: at(1, 19), end: at(1, 20) }), ses({ id: "d", state: "done", start: at(2, 9), end: at(2, 10) }), ses({ id: "x", taskId: "gone" })], "sessions", NOW, T);
    expect(list.map((w) => [w.key, w.summary])).toEqual([["d:t1", "Due: Report"], ["s:d", "✓ Report"]]);
  });

  test("diff: adds what is missing, updates what changed (also moved by hand), removes what the plan dropped and duplicates", () => {
    const want: Wanted[] = [
      { key: "s:a", summary: "A", start: { dateTime: "2026-12-03T13:00:00.000Z" }, end: { dateTime: "2026-12-03T14:00:00.000Z" } },
      { key: "s:b", summary: "B", start: { dateTime: "2026-12-04T13:00:00.000Z" }, end: { dateTime: "2026-12-04T14:00:00.000Z" } },
      { key: "d:c", summary: "Due: C", start: { date: "2026-12-05" }, end: { date: "2026-12-06" } },
    ];
    const have = haveFrom([
      // the same instant in another format: no change needed
      { id: "1", summary: "A", start: { dateTime: "2026-12-03T19:00:00+06:00" }, end: { dateTime: "2026-12-03T20:00:00+06:00" }, extendedProperties: { private: { halo: "s:a" } } },
      { id: "2", summary: "A", start: { dateTime: "2026-12-03T13:00:00Z" }, end: { dateTime: "2026-12-03T14:00:00Z" }, extendedProperties: { private: { halo: "s:a" } } },
      { id: "3", summary: "B", start: { dateTime: "2026-12-04T15:00:00Z" }, end: { dateTime: "2026-12-04T16:00:00Z" }, extendedProperties: { private: { halo: "s:b" } } },
      { id: "4", summary: "Old", start: { dateTime: "2026-12-04T15:00:00Z" }, end: { dateTime: "2026-12-04T16:00:00Z" }, extendedProperties: { private: { halo: "s:gone" } } },
      { id: "5", summary: "Mine", start: { dateTime: "2026-12-04T15:00:00Z" }, end: { dateTime: "2026-12-04T16:00:00Z" } },
      { id: "6", status: "cancelled", summary: "C", extendedProperties: { private: { halo: "d:c" } } },
    ]);
    const ops = diffEvents(have, want);
    expect(ops.remove.sort()).toEqual(["2", "4"]);
    expect(ops.patch.map((p) => p.id)).toEqual(["3"]);
    expect(ops.insert.map((w) => w.key)).toEqual(["d:c"]);
    expect(diffEvents(haveFrom([]), want, 2)).toMatchObject({ insert: [{ key: "s:a" }, { key: "s:b" }] });
    expect(diffEvents(have, want).insert.length + diffEvents(have, want).patch.length + diffEvents(have, want).remove.length).toBe(4);
  });
});
