import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "./schema";

/**
 * Any synchronous Drizzle SQLite database with HALO's schema.
 * On the phone it is expo-sqlite (client.ts); in tests it is sql.js. The repository works with both.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type HaloDb = BaseSQLiteDatabase<"sync", any, typeof schema>;
