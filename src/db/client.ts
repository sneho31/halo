/*
  Opens the database on the phone (expo-sqlite) and brings it up to date.
  Only this file is phone-specific; tests use the same schema and repository with sql.js.
*/
import { drizzle } from "drizzle-orm/expo-sqlite";
import { openDatabaseAsync, openDatabaseSync } from "expo-sqlite";
import { Platform } from "react-native";
import { migrate } from "./migrations";
import * as schema from "./schema";
import type { HaloDb } from "./types";

let db: HaloDb | null = null;
const NAME = "halo.db";

/**
 * Call once at app start, before anything reads the database.
 * On web the database runs in a worker that needs a moment to load; on the phone this resolves at once.
 */
export async function initDb(): Promise<void> {
  if (Platform.OS === "web") await openOnWeb();
  getDb();
}

/** Right after a reload the page before still holds the file for a moment, so wait for it to let go. */
async function openOnWeb(): Promise<void> {
  for (let left = 10; ; left--) {
    try {
      await openDatabaseAsync(NAME);
      return;
    } catch (e) {
      if (left === 0) throw e;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

/** The app's database, opened once and migrated on first use. */
export function getDb(): HaloDb {
  if (!db) {
    const sqlite = openDatabaseSync(NAME);
    sqlite.execSync("PRAGMA journal_mode = WAL");
    db = drizzle(sqlite, { schema }) as unknown as HaloDb;
    migrate(db);
  }
  return db;
}
