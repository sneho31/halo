import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { getSettings, listChangeSets, listSessions, loadPlanInput, saveSettings } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { parseTask } from "../../ai/ruleParser";
import { problems } from "../../engine/testing/invariants";
import { addTask, changeAndReplan, taskFromParsed } from "../service";

const now = new Date(2026, 10, 30, 19, 20).getTime();
const text = "Client proposal by Friday, about 5 hours";

async function answered(fresh: boolean) {
  const SQL = await initSqlJs();
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  addTask(db, taskFromParsed(parseTask(text, now), text, now)!, now);
  const before = listSessions(db).map((s) => s.start);
  const settings = getSettings(db, now);
  // no fixed hours: daytime becomes free, but nothing already planned is broken by it
  changeAndReplan(db, now, "Your day changed", (tx) => saveSettings(tx, { ...settings, profile: { ...settings.profile, workDays: [] } }), fresh);
  return { db, before, after: listSessions(db).map((s) => s.start) };
}

test("first run: an answer re-plans everything, with no move history", async () => {
  const { db, before, after } = await answered(true);
  expect(after).not.toEqual(before);
  expect(listChangeSets(db)).toHaveLength(0);
  expect(problems(loadPlanInput(db, now), listSessions(db))).toEqual([]);
});

test("later: the same change leaves sessions that still fit where they are", async () => {
  const { before, after } = await answered(false);
  expect(after).toEqual(before);
});
