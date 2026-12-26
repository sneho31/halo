import type { Mine, PlanInput } from "../../engine/types";
import { DEFAULT_PROFILE } from "../../db/repo";
import { atMinutes, MIN } from "../../engine/time";
import { buildDay } from "../../ui/today/model";
import { kept, leadsFor, ringsAt, usualLead } from "../mine";
import { MAX_REMINDERS, planReminders } from "../reminders";

const now = new Date(2026, 11, 25, 14).getTime();
const at = (d: number, h: number) => atMinutes(new Date(2026, 11, d).getTime(), h * 60);
const r = (id: string, when: number, more: Partial<Mine> = {}): Mine => ({ id, title: id, at: when, lead: 0, ...more });
const input: PlanInput = { now, profile: DEFAULT_PROFILE, commitments: [], tasks: [], sessions: [], overrides: {} };
const notes = (mine: Mine[]) => planReminders(input, now, { sessions: false, checkin: false, checkinAt: 0, checkedIn: null, mine }).map((n) => [n.mineId, n.at]);

test("the phone is told about every reminder still to come: weeks ahead and at night too, with everything else off", () => {
  const list = [r("far", new Date(2027, 0, 20, 9).getTime()), r("night", at(26, 3)), r("early", at(27, 11), { lead: 60 }), r("over", at(25, 13)), r("done", at(26, 9), { done: true })];
  expect(notes(list)).toEqual([["night", at(26, 3)], ["early", at(27, 10)], ["far", list[0].at]]);
});

test("In 15 min rings again, and a day full of them never pushes past the phone's limit", () => {
  expect(notes([r("a", at(25, 13), { snoozed: now + 15 * MIN })])).toEqual([["a", now + 15 * MIN]]);
  expect(notes(Array.from({ length: 80 }, (_, i) => r(`${i}`, now + (i + 1) * MIN)))).toHaveLength(MAX_REMINDERS);
});

test("how long before: only what is still to come; an hour before for somewhere to be, when there is an hour", () => {
  expect(leadsFor(now + 90 * MIN, now)).toEqual([0, 15, 60]);
  expect([usualLead("Attend my UGA", at(27, 11), now), usualLead("Maths exam", at(27, 11), now), usualLead("Call the bank", at(27, 11), now), usualLead("Maths exam", now + 30 * MIN, now)]).toEqual([60, 60, 0, 0]);
  expect(ringsAt(r("a", at(27, 11), { lead: 1440 }))).toBe(at(26, 11));
});

test("a finished one is kept until its day is over; one that was missed stays until it is marked", () => {
  expect(kept([r("old done", at(24, 9), { done: true }), r("today done", at(25, 9), { done: true }), r("later", at(28, 9)), r("missed", at(23, 9))], now).map((x) => x.id)).toEqual(["missed", "later", "today done"]);
});

test("Today shows it at its time, also inside a fixed time, and only on its own day", () => {
  const work = { id: "w", title: "Work", days: [], date: "2026-12-25", start: 15 * 60, end: 18 * 60 };
  const items = buildDay({ ...input, commitments: [work] }, now, [r("call", at(25, 16)), r("other", at(26, 16))]).flatMap((p) => p.segs).flatMap((g) => (g.item ? [g.item.kind] : []));
  expect(items.filter((k) => k === "mine")).toHaveLength(1);
  expect(items.slice(0, 2)).toEqual(["fixed", "mine"]);
});
