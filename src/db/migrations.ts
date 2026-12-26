/*
  Database migrations: numbered steps that build and update the tables.
  Each step runs once, in order. SQLite's own `user_version` number records the last step done,
  so an app update only runs the new steps and keeps the user's data.
  Rules: never edit a step that has shipped; add a new one. One SQL statement per string.
*/
import { sql } from "drizzle-orm";
import type { HaloDb } from "./types";

export const MIGRATIONS: string[][] = [
  // 1: first tables
  [
    `CREATE TABLE profile (
      id TEXT PRIMARY KEY NOT NULL,
      wake_min INTEGER NOT NULL, sleep_min INTEGER NOT NULL,
      work_days TEXT NOT NULL, work_start_min INTEGER NOT NULL, work_end_min INTEGER NOT NULL,
      daily_limit_min INTEGER NOT NULL, rest_days TEXT NOT NULL, reserve_pct REAL NOT NULL,
      chronotype TEXT, assumed_fields TEXT NOT NULL,
      voice TEXT NOT NULL, boldness TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE commitments (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL,
      days TEXT NOT NULL, date TEXT, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE tasks (
      id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, source_text TEXT NOT NULL,
      deadline_at INTEGER NOT NULL, deadline_tz TEXT NOT NULL,
      effort_min INTEGER NOT NULL, effort_source TEXT NOT NULL, task_type TEXT NOT NULL,
      priority TEXT NOT NULL, urgent INTEGER NOT NULL DEFAULT 0, sessions_wanted INTEGER,
      first_step TEXT, status TEXT NOT NULL DEFAULT 'open', progress_min INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`,
    `CREATE INDEX tasks_deadline ON tasks (deadline_at)`,
    `CREATE TABLE sessions (
      id TEXT PRIMARY KEY NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      start_at INTEGER NOT NULL, end_at INTEGER NOT NULL, state TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0, moved_from INTEGER, worked_min INTEGER,
      reason TEXT NOT NULL, reason_detail TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`,
    `CREATE INDEX sessions_start ON sessions (start_at)`,
    `CREATE INDEX sessions_task ON sessions (task_id)`,
    `CREATE TABLE change_sets (
      id TEXT PRIMARY KEY NOT NULL, "trigger" TEXT NOT NULL,
      applied INTEGER NOT NULL, created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE change_items (
      id TEXT PRIMARY KEY NOT NULL,
      change_set_id TEXT NOT NULL REFERENCES change_sets(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL, task_id TEXT NOT NULL,
      old_start_at INTEGER NOT NULL, old_end_at INTEGER NOT NULL,
      new_start_at INTEGER, new_end_at INTEGER, reason TEXT NOT NULL
    )`,
    `CREATE TABLE app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)`,
  ],
  // 2: effort calibration (focus timer minutes, learned factor)
  [
    `ALTER TABLE tasks ADD COLUMN learned_factor REAL`,
    `ALTER TABLE sessions ADD COLUMN timed_min INTEGER`,
  ],
  // 3: tasks with no deadline
  [
    `ALTER TABLE tasks ADD COLUMN open_ended INTEGER NOT NULL DEFAULT 0`,
  ],
  // 4: a margin the user trimmed or left out
  [
    `ALTER TABLE tasks ADD COLUMN margin_min INTEGER`,
  ],
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Bring the database up to the latest schema. Safe to call on every app start. */
export function migrate(db: HaloDb): { from: number; to: number } {
  db.run(sql.raw("PRAGMA foreign_keys = ON"));
  const from = db.get<{ user_version: number }>(sql.raw("PRAGMA user_version"))?.user_version ?? 0;
  if (from > SCHEMA_VERSION) throw new Error(`Database is newer (v${from}) than this app (v${SCHEMA_VERSION}).`);
  for (let v = from; v < SCHEMA_VERSION; v++) {
    db.transaction((tx) => {
      for (const stmt of MIGRATIONS[v]) tx.run(sql.raw(stmt));
      tx.run(sql.raw(`PRAGMA user_version = ${v + 1}`));
    });
  }
  return { from, to: SCHEMA_VERSION };
}
