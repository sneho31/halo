import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { listCommitments, listSessions } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { atMinutes } from "../../engine/time";
import { seedDemo } from "../demo";
import { startSession, unstartSession } from "../service";

test("resetting a timer puts the session back as planned, with nothing counted", async () => {
  const SQL = await initSqlJs();
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const now = atMinutes(new Date(2026, 11, 1).getTime(), 9 * 60);
  seedDemo(db, now);
  const s = listSessions(db).find((x) => x.state === "planned")!;
  startSession(db, s.id, s.start);
  expect(listSessions(db).find((x) => x.id === s.id)!.state).toBe("started");
  unstartSession(db, s.id, s.start);
  const back = listSessions(db).find((x) => x.id === s.id)!;
  expect([back.state, back.worked, back.timed, back.start]).toEqual(["planned", undefined, undefined, s.start]);
  expect(listCommitments(db).length).toBeGreaterThan(0);
});
