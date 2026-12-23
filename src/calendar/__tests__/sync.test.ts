import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { calendarBlocks, getCal, getCalChoices, getCalEvents, listSessions, loadPlanInput, savePlan, setCal, setCalChoices } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { isActive, planAll } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes, MIN } from "../../engine/time";
import type { Task } from "../../engine/types";
import { replanForCalendar } from "../../state/service";
import { DEMO_ACCOUNT, demoSource } from "../demo";
import { HALO_MARK } from "../normalize";
import { CalError, type CalendarSource } from "../source";
import { newlyBusy, oneChange, readCalendar, sigOf, writeCalendar, type WriteCopy } from "../sync";
import { NO_CALENDAR } from "../types";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const NOW = atMinutes(new Date(2026, 11, 2).getTime(), 18 * 60);   // Wed 2 Dec, 18:00
const TEXT: WriteCopy = { due: (t) => `Due: ${t}`, done: (t) => `✓ ${t}`, description: "Planned by HALO.", calendarName: "HALO" };

function setup() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  let saved: string | undefined;
  const src = demoSource({ read: () => saved, write: (v) => { saved = v; } }, () => NOW);
  return { db, src };
}

async function connect(db: HaloDb, src: CalendarSource, show: "off" | "deadlines" | "sessions" = "deadlines") {
  const r = await src.signIn();
  setCal(db, { ...NO_CALENDAR, connected: true, account: r.account, show, status: "ok", demo: true });
  return readCalendar(db, src, NOW, NOW);
}

const task = (over: Partial<Task> = {}): Task => ({ id: "t1", title: "Report", source: "Report by Friday", deadline: atMinutes(addDays(NOW, 2), 1439), estimate: 300, effortSource: "words", type: "focus", createdAt: NOW, doneMin: 0, ...over });

test("connecting reads the user's own calendars; shared ones stay off; busy events become fixed blocks", async () => {
  const { db, src } = setup();
  expect(await connect(db, src)).toBeNull();
  const s = getCal(db);
  expect(s.account).toBe(DEMO_ACCOUNT);
  expect(s.calendars.map((c) => [c.name, c.use])).toEqual([["Personal", true], ["Work", true], ["Family", false], ["Holidays in Bangladesh", false]]);
  const events = getCalEvents(db);
  expect(events.some((e) => e.calId === "family")).toBe(false);   // calendars that are off are not even read
  const blocks = calendarBlocks(db);
  expect(blocks.some((b) => b.title === "Call with Mum")).toBe(true);
  expect(blocks.some((b) => b.title === "Badminton with Sam")).toBe(false);   // shown as free: open until the user says
  // past midnight: one event, two days
  expect(blocks.filter((b) => b.title === "Movie night").map((b) => [b.start, b.end])).toEqual([[22 * 60, 1440], [0, 30]]);
  expect(s.syncedAt).toBe(NOW);
});

test("the plan moves out of a new meeting, and the change can be named", async () => {
  const { db, src } = setup();
  const t = task();
  const before = planAll({ ...loadPlanInput(db, NOW), tasks: [t] }, { keepExisting: false });
  savePlan(db, { tasks: [t], sessions: before.sessions }, NOW);
  const sig0 = sigOf(calendarBlocks(db));
  const r = replanForCalendar(db, NOW, "Your calendar is connected", []);
  expect(r.moved).toEqual([]);   // nothing connected yet: nothing changes
  await connect(db, src);
  const busy = newlyBusy(sig0, sigOf(calendarBlocks(db)));
  expect(busy.length).toBeGreaterThan(5);
  const r2 = replanForCalendar(db, NOW, "Your calendar is connected", busy);
  const input = loadPlanInput(db, NOW);
  expect(problems(input, listSessions(db).filter((x) => x.end > NOW && isActive(x)))).toEqual([]);
  for (const x of listSessions(db).filter(isActive)) {
    for (const b of input.commitments.filter((c) => c.cal && c.date)) {
      const d0 = atMinutes(new Date(`${b.date}T12:00`).getTime(), b.start), d1 = atMinutes(new Date(`${b.date}T12:00`).getTime(), b.end);
      expect(x.start < d1 && x.end > d0).toBe(false);
    }
  }
  expect(r2.unplaced).toBeGreaterThanOrEqual(0);
  expect(oneChange(sig0, sigOf(calendarBlocks(db)))).toBeNull();   // many events: not one to name
  // one answer: "keep my birthday free" adds one event
  const sig1 = sigOf(calendarBlocks(db));
  setCalChoices(db, { ...getCalChoices(db), bday: "busy" });
  expect(oneChange(sig1, sigOf(calendarBlocks(db)))).toEqual({ kind: "added", title: "Ayesha's birthday" });
});

test("HALO's calendar: made on first need, kept in step with few changes, removed when showing is off", async () => {
  const { db, src } = setup();
  await connect(db, src, "sessions");
  const t = task();
  const plan = planAll({ ...loadPlanInput(db, NOW), tasks: [t] }, { keepExisting: false });
  expect(await writeCalendar(db, src, [t], plan.sessions, NOW, TEXT)).toBeNull();
  const id = getCal(db).haloCalId!;
  expect(id).toBeTruthy();
  const written = await src.events(id, NOW - 86400000, addDays(NOW, 100));
  expect(written.map((g) => g.summary).sort()).toEqual(["Due: Report", ...plan.sessions.map(() => "Report")].sort());
  // HALO's own calendar is never read as busy
  await readCalendar(db, src, NOW, NOW);
  expect(getCal(db).calendars.some((c) => c.id === id)).toBe(false);
  expect(getCalEvents(db).some((e) => e.calId === id)).toBe(false);
  // nothing changed: nothing is written
  const spy = jest.spyOn(src, "insert");
  expect(await writeCalendar(db, src, [t], plan.sessions, NOW, TEXT)).toBeNull();
  expect(spy).not.toHaveBeenCalled();
  // the user moved a HALO event by hand: it is put back
  const g = written.find((x) => x.summary === "Due: Report")!;
  await src.patch(id, g.id!, { key: "d:t1", summary: "Due: Report", start: { date: "2026-12-10" }, end: { date: "2026-12-11" } });
  await writeCalendar(db, src, [t], plan.sessions, NOW, TEXT);
  expect((await src.events(id, NOW - 86400000, addDays(NOW, 100))).find((x) => x.summary === "Due: Report")!.start).toEqual({ date: "2026-12-04" });
  // the task is finished: its events go
  await writeCalendar(db, src, [{ ...t, done: true }], [], NOW, TEXT);
  expect(await src.events(id, NOW - 86400000, addDays(NOW, 100))).toEqual([]);
  // off: HALO's calendar is removed from the account
  setCal(db, { ...getCal(db), show: "off" });
  await writeCalendar(db, src, [t], plan.sessions, NOW, TEXT);
  expect(getCal(db).haloCalId).toBeUndefined();
  expect((await src.calendars()).some((c) => c.description === HALO_MARK)).toBe(false);
});

test("the user deleted HALO's calendar in Google: HALO stops showing the plan there instead of making it again", async () => {
  const { db, src } = setup();
  await connect(db, src, "deadlines");
  await writeCalendar(db, src, [task()], [], NOW, TEXT);
  await src.removeCalendar(getCal(db).haloCalId!);
  expect(await readCalendar(db, src, NOW, NOW)).toBe("gone");
  expect(getCal(db).show).toBe("off");
  expect(getCal(db).haloCalId).toBeUndefined();
});

test("offline: the events already read stay in use and the plan keeps working; signed out: the user is asked", async () => {
  const { db, src } = setup();
  await connect(db, src);
  const blocks = calendarBlocks(db);
  const down: CalendarSource = { ...src, calendars: async () => { throw new CalError("offline"); } };
  expect(await readCalendar(db, down, NOW, NOW + MIN)).toBe("offline");
  expect(getCal(db).status).toBe("offline");
  expect(getCal(db).syncedAt).toBe(NOW);
  expect(calendarBlocks(db)).toEqual(blocks);
  const out: CalendarSource = { ...src, calendars: async () => { throw new CalError("signIn"); } };
  expect(await readCalendar(db, out, NOW, NOW)).toBe("signIn");
  expect(getCal(db).status).toBe("signIn");
  // a later read that works clears it
  expect(await readCalendar(db, src, NOW, NOW)).toBeNull();
  expect(getCal(db).status).toBe("ok");
});

test("a calendar turned off is no longer read and its events stop blocking time", async () => {
  const { db, src } = setup();
  await connect(db, src);
  setCal(db, { ...getCal(db), calendars: getCal(db).calendars.map((c) => (c.name === "Work" ? { ...c, use: false } : c)) });
  await readCalendar(db, src, NOW, NOW);
  expect(calendarBlocks(db).some((b) => b.title === "Client call")).toBe(false);
  expect(getCal(db).calendars.find((c) => c.name === "Work")!.use).toBe(false);   // the user's choice is kept on later reads
});

test("a calendar Google won't give is turned off and marked; the others still connect", async () => {
  const { db, src } = setup();
  // seen on a real account: a family group's calendar is listed as the user's own, but its events are refused
  const refuse = (code: "noAccess" | "gone" | "offline", ids: string[]): CalendarSource => ({ ...src, events: async (id, a, b) => { if (ids.includes(id)) throw new CalError(code); return src.events(id, a, b); } });
  const r = await src.signIn();
  setCal(db, { ...NO_CALENDAR, connected: true, account: r.account, show: "deadlines", status: "ok", demo: true });
  expect(await readCalendar(db, refuse("noAccess", ["work"]), NOW, NOW)).toBeNull();
  const work = () => getCal(db).calendars.find((c) => c.id === "work")!;
  expect(work()).toMatchObject({ use: false, unreadable: true });
  expect(getCal(db).status).toBe("ok");
  expect(calendarBlocks(db).some((b) => b.title === "Call with Mum")).toBe(true);    // Personal was read
  expect(calendarBlocks(db).some((b) => b.title === "Client call")).toBe(false);
  // still marked on the next read (it is off, so it is not tried)
  expect(await readCalendar(db, src, NOW, NOW)).toBeNull();
  expect(work().unreadable).toBe(true);
  // the user turns it on again and now it reads: the mark goes
  setCal(db, { ...getCal(db), calendars: getCal(db).calendars.map((c) => (c.id === "work" ? { ...c, use: true } : c)) });
  expect(await readCalendar(db, src, NOW, NOW)).toBeNull();
  expect(work().use).toBe(true);
  expect(work().unreadable).toBeUndefined();
  expect(calendarBlocks(db).some((b) => b.title === "Client call")).toBe(true);
  // no connection is the account, not one calendar: nothing is turned off and the old events stay
  const blocks = calendarBlocks(db);
  expect(await readCalendar(db, refuse("offline", ["work"]), NOW, NOW)).toBe("offline");
  expect(work().use).toBe(true);
  expect(calendarBlocks(db)).toEqual(blocks);
  // nothing readable at all: the read does not count as working
  expect(await readCalendar(db, refuse("gone", ["personal", "work"]), NOW, NOW)).toBe("gone");
  expect(getCal(db).status).toBe("error");
  expect(work().use).toBe(true);
});

test("a session the user placed by hand still moves when a meeting lands on it", async () => {
  const { db, src } = setup();
  const t = task();
  const plan = planAll({ ...loadPlanInput(db, NOW), tasks: [t] }, { keepExisting: false });
  // pinned tomorrow at 18:00, where the demo calendar has "Client call" (18:00–18:45)
  const first = plan.sessions[0];
  const at = atMinutes(addDays(NOW, 1), 18 * 60);
  const pinned = { ...first, start: at, end: at + (first.end - first.start), pinned: true };
  savePlan(db, { tasks: [t], sessions: [pinned, ...plan.sessions.slice(1)] }, NOW);
  const sig0 = sigOf(calendarBlocks(db));
  await connect(db, src);
  const r = replanForCalendar(db, NOW, "Your calendar is connected", newlyBusy(sig0, sigOf(calendarBlocks(db))));
  expect(r.moved.some((m) => m.oldId === pinned.id)).toBe(true);
  const now = listSessions(db).filter(isActive);
  expect(now.some((x) => x.start < at + 45 * MIN && x.end > at)).toBe(false);
  expect(problems(loadPlanInput(db, NOW), now.filter((x) => x.end > NOW))).toEqual([]);
});
