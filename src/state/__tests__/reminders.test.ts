import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { listSessions, listTasks, loadPlanInput } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes, dayKey, MIN } from "../../engine/time";
import { seedDemo } from "../demo";
import { asleep, LEAD_MIN, MAX_REMINDERS, planReminders, WINDOW_DAYS, type ReminderPrefs } from "../reminders";
import { moveSession, startSession } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const mon = new Date(2026, 10, 30).getTime();
const at = (d: number, h: number, m = 0) => atMinutes(addDays(mon, d), h * 60 + m);
const now = at(1, 8);
const on: ReminderPrefs = { sessions: true, checkin: true, checkinAt: 21 * 60 + 30, checkedIn: null };

function busy() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  seedDemo(db, now);
  return db;
}

test("one reminder 5 minutes before each planned session, for the next 3 days only", () => {
  const db = busy();
  const input = loadPlanInput(db, now);
  const list = planReminders(input, now, { ...on, checkin: false });
  expect(list.length).toBeGreaterThan(0);
  for (const r of list) {
    const s = input.sessions.find((x) => x.id === r.sessionId)!;
    expect(r.at).toBe(s.start - LEAD_MIN * MIN);
    expect(r.at).toBeGreaterThan(now);
    expect(r.at).toBeLessThanOrEqual(now + WINDOW_DAYS * 1440 * MIN);
    expect(asleep(r.at, input.profile)).toBe(false);
  }
  const want = input.sessions.filter((s) => s.state === "planned" && s.start - LEAD_MIN * MIN > now && s.start - LEAD_MIN * MIN <= now + WINDOW_DAYS * 1440 * MIN);
  expect(list.length).toBe(Math.min(MAX_REMINDERS, want.length));
  expect(list.map((r) => r.at)).toEqual([...list.map((r) => r.at)].sort((a, b) => a - b));
});

test("nothing while the user sleeps, nothing for done tasks, and off means off", () => {
  const db = busy();
  const input = loadPlanInput(db, now);
  expect(planReminders(input, now, { ...on, sessions: false, checkin: false })).toEqual([]);
  const p = { ...input.profile, sleep: 23 * 60, wake: 7 * 60 };
  expect(asleep(atMinutes(mon, 23 * 60 + 30), p)).toBe(true);
  expect(asleep(atMinutes(mon, 6 * 60 + 59), p)).toBe(true);
  expect(asleep(atMinutes(mon, 7 * 60), p)).toBe(false);
  const owl = { ...p, sleep: 150, wake: 690 };
  expect(asleep(atMinutes(mon, 60), owl)).toBe(false);
  expect(asleep(atMinutes(mon, 5 * 60), owl)).toBe(true);
  const doneTask = input.tasks[0];
  const list = planReminders({ ...input, tasks: input.tasks.map((t) => (t.id === doneTask.id ? { ...t, done: true } : t)) }, now, on);
  expect(list.some((r) => r.taskId === doneTask.id)).toBe(false);
});

test("the check-in note: at the chosen time, only on days with sessions, not after checking in", () => {
  const db = busy();
  const input = loadPlanInput(db, now);
  const list = planReminders(input, now, { ...on, sessions: false });
  expect(list.length).toBeGreaterThan(0);
  for (const r of list) expect(new Date(r.at).getHours() * 60 + new Date(r.at).getMinutes()).toBe(21 * 60 + 30);
  expect(list[0].at).toBe(at(1, 21, 30));
  const after = planReminders(input, now, { ...on, sessions: false, checkedIn: dayKey(addDays(mon, 1)) });
  expect(after.some((r) => r.at === at(1, 21, 30))).toBe(false);
  // an empty plan has nothing to ask about
  expect(planReminders({ ...input, sessions: [] }, now, { ...on, sessions: false })).toEqual([]);
});

test("In 15 min: the session is reminded again at the new time, once", () => {
  const db = busy();
  const input = loadPlanInput(db, now);
  const s = input.sessions.filter((x) => x.state === "planned" && x.start > now).sort((a, b) => a.start - b.start)[0];
  const later = s.start + 10 * MIN;
  const list = planReminders(input, s.start - 4 * MIN, { ...on, snooze: { sessionId: s.id, at: later } });
  expect(list.filter((r) => r.sessionId === s.id).map((r) => r.at)).toEqual([later]);
});

test("Move: the session gives up its time and the work goes later, never into the same slot", () => {
  const db = busy();
  const s = listSessions(db).filter((x) => x.state === "planned" && x.start > now).sort((a, b) => a.start - b.start)[0];
  const t0 = s.start - LEAD_MIN * MIN;
  const next = moveSession(db, s.id, t0);
  const after = listSessions(db);
  expect(after.find((x) => x.id === s.id)!.state).toBe("moved");
  if (next) {
    expect(next.start).toBeGreaterThanOrEqual(s.end);
    expect(next.movedFrom).toBe(s.start);
  }
  const t = listTasks(db).find((k) => k.id === s.taskId)!;
  const left = after.filter((x) => x.taskId === t.id && isActive(x)).reduce((m, x) => m + (x.end - x.start) / MIN, 0);
  expect(left).toBeLessThanOrEqual(corrected(t) - t.doneMin);
  expect(problems(loadPlanInput(db, t0), after.filter((x) => x.end > t0))).toEqual([]);
});

test("Start marks the session as under way", () => {
  const db = busy();
  const s = listSessions(db).find((x) => x.state === "planned" && x.start > now)!;
  startSession(db, s.id, s.start);
  expect(listSessions(db).find((x) => x.id === s.id)!.state).toBe("started");
});

test("how early, and only the first session of each day", () => {
  const db = busy();
  const input = loadPlanInput(db, now);
  const all = planReminders(input, now, { ...on, checkin: false, lead: 15 });
  for (const r of all) expect(input.sessions.find((x) => x.id === r.sessionId)!.start - r.at).toBe(15 * MIN);
  const first = planReminders(input, now, { ...on, checkin: false, scope: "first" });
  expect(first.length).toBeLessThan(all.length);
  const days = first.map((r) => new Date(r.at).toDateString());
  expect(new Set(days).size).toBe(days.length);   // one a day at most
});
