/*
  Opens the database on the phone (expo-sqlite) and brings it up to date.
  Only this file is phone-specific; tests use the same schema and repository with sql.js.
*/
import { drizzle } from "drizzle-orm/expo-sqlite";
import { openDatabaseSync } from "expo-sqlite";
import { migrate } from "./migrations";
import * as schema from "./schema";
import type { HaloDb } from "./types";

let db: HaloDb | null = null;

/** The app's database, opened once and migrated on first use. */
export function getDb(): HaloDb {
  if (!db) {
    const sqlite = openDatabaseSync("halo.db");
    sqlite.execSync("PRAGMA journal_mode = WAL");
    db = drizzle(sqlite, { schema }) as unknown as HaloDb;
    migrate(db);
  }
  return db;
}
