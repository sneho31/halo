/* The whole calendar flow through the app's state, as the screens use it: connect, answer, re-plan, write, disconnect. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));

/* eslint-disable import/first */
import { calendarBlocks, getMeta, listSessions, loadPlanInput, setMeta } from "../../db/repo";
import { isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { appNow, clockOffset, travelTo } from "../../state/clock";
import { seedDemo } from "../../state/demo";
import { usePlan } from "../../state/store";
import { keyOf, pendingEvents } from "../rules";

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const overlapsBusy = () => {
  const input = loadPlanInput(mockDb, appNow());
  const busy = input.commitments.filter((c) => c.cal && c.date);
  return listSessions(mockDb).filter(isActive).filter((x) => busy.some((b) => {
    const d = new Date(`${b.date}T00:00`).getTime();
    return x.start < d + b.end * 60_000 && x.end > d + b.start * 60_000;
  }));
};

afterEach(async () => {
  // nothing left waiting to write once a test is over
  await usePlan.getState().calDisconnect(false);
  await tick();
});

beforeEach(async () => {
  const SQL = await initSqlJs();
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  // always a Tuesday at noon: sessions of the next hour stay where they are, so in the evening one could stay on an event
  travelTo(new Date(2026, 11, 1, 12).getTime());
  setMeta(mockDb, "clockOffset", String(clockOffset()));
  seedDemo(mockDb, appNow());
  setMeta(mockDb, "welcome", "done");
  usePlan.getState().load();
});

test("connect, answer the unclear events, and the plan is made around the calendar once", async () => {
  const st = () => usePlan.getState();
  expect(await st().calStart(true)).toBeNull();
  const draft = st().calDraft!;
  expect(draft.calendars.map((c) => c.name)).toContain("Work");
  const before = listSessions(mockDb);

  const r = await st().calConnect({}, "deadlines");
  expect("ask" in r && r.ask).toBeGreaterThan(0);
  // waiting for the answers: nothing moved yet, and coming back to the app doesn't re-plan either
  expect(st().calFresh).toBe(true);
  await st().calSync(true);
  expect(listSessions(mockDb)).toEqual(before);

  const queue = pendingEvents(st().calEvents, st().cal, st().calChoices, st().calLater, st().now);
  const [first, ...rest] = queue;
  st().calAnswer({ [keyOf(first)]: "busy" }, rest.map(keyOf));
  expect(st().calFresh).toBe(false);
  // answered or put off until tomorrow: nothing is left to ask today
  expect(pendingEvents(st().calEvents, st().cal, st().calChoices, st().calLater, st().now)).toEqual([]);
  // a big re-plan waits for the user's OK on the change card, like any other big change
  const card = st().change!;
  expect(card.trigger).toBe("Your calendar is connected");
  if (card.pending) { expect(overlapsBusy().length).toBeGreaterThan(0); st().approveChange(); }
  expect(overlapsBusy()).toEqual([]);
  expect(problems(loadPlanInput(mockDb, appNow()), listSessions(mockDb).filter((x) => x.end > appNow() && isActive(x)))).toEqual([]);
  expect(calendarBlocks(mockDb).length).toBeGreaterThan(0);

  // HALO's calendar gets the deadlines a moment later (quick changes in a row make one write)
  await tick(4300);
  const demo = JSON.parse(getMeta(mockDb, "calDemo")!);
  expect(demo.halo.length).toBeGreaterThan(0);
  expect(demo.halo.every((g: { summary: string }) => g.summary.startsWith("Due: "))).toBe(true);

  // nothing changed: syncing again moves nothing
  const after = listSessions(mockDb);
  await st().calSync(true);
  expect(listSessions(mockDb)).toEqual(after);
}, 20_000);

test("a calendar turned off stops counting at once; disconnecting forgets the calendar and removes HALO's", async () => {
  const st = () => usePlan.getState();
  await st().calStart(true);
  await st().calConnect({}, "deadlines");
  st().calAnswer({}, []);
  const n = st().calBlocks.length;
  await st().calUse("work", false);
  expect(st().calBlocks.length).toBeLessThan(n);
  expect(st().calBlocks.some((b) => b.title === "Client call")).toBe(false);

  await st().calDisconnect(true);
  expect(st().cal.connected).toBe(false);
  expect(st().calBlocks).toEqual([]);
  expect(st().calEvents).toEqual([]);
  expect(getMeta(mockDb, "calDemo") ?? "").toBe("");
});

test("closing the connect sheet before Connect leaves nothing behind", async () => {
  const st = () => usePlan.getState();
  await st().calStart(true);
  st().calCancel();
  expect(st().calDraft).toBeNull();
  expect(st().cal.connected).toBe(false);
  expect(getMeta(mockDb, "calDemo") ?? "").toBe("");
});
