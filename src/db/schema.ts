/*
  HALO's local database (SQLite). The phone holds the main copy of all data.
  Times are epoch milliseconds (UTC by nature); "minutes of day" fields are local clock minutes (0–1440).
  A time belongs to the day it starts on, so an end may be past 1440: 9 PM to 1 AM is 1260–1500.
  Lists (weekdays, assumed fields, reason details) are stored as JSON text.
  Any change here needs a new step in migrations.ts.
*/
import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const stamps = {
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
};

/** One row: the user's day, limits and HALO settings. */
export const profile = sqliteTable("profile", {
  id: text("id").primaryKey(),
  wakeMin: integer("wake_min").notNull(),
  sleepMin: integer("sleep_min").notNull(),
  workDays: text("work_days", { mode: "json" }).$type<number[]>().notNull(),
  workStartMin: integer("work_start_min").notNull(),
  workEndMin: integer("work_end_min").notNull(),
  dailyLimitMin: integer("daily_limit_min").notNull(),
  restDays: text("rest_days", { mode: "json" }).$type<number[]>().notNull(),
  reservePct: real("reserve_pct").notNull(),
  chronotype: text("chronotype").$type<"morning" | "intermediate" | "evening">(),
  assumedFields: text("assumed_fields", { mode: "json" }).$type<string[]>().notNull(),
  voice: text("voice").$type<"chatty" | "quiet" | "off">().notNull(),
  boldness: text("boldness").$type<"ask" | "balanced" | "auto">().notNull(),
  ...stamps,
});

/** Fixed times: work, classes, gym. Repeats on weekdays, or happens once on a date. */
export const commitments = sqliteTable("commitments", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  days: text("days", { mode: "json" }).$type<number[]>().notNull(),
  date: text("date"),   // yyyy-mm-dd for a one-off event
  startMin: integer("start_min").notNull(),
  endMin: integer("end_min").notNull(),
  ...stamps,
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  sourceText: text("source_text").notNull(),
  deadlineAt: integer("deadline_at").notNull(),
  deadlineTz: text("deadline_tz").notNull(),
  effortMin: integer("effort_min").notNull(),
  effortSource: text("effort_source").$type<"words" | "guess" | "assumed" | "learned" | "check">().notNull(),
  taskType: text("task_type").$type<"focus" | "routine" | "learning">().notNull(),
  priority: text("priority").$type<"low" | "normal" | "high">().notNull(),
  urgent: integer("urgent", { mode: "boolean" }).notNull().default(false),
  sessionsWanted: integer("sessions_wanted"),   // null = Auto
  firstStep: text("first_step"),
  status: text("status").$type<"open" | "done">().notNull().default("open"),
  progressMin: integer("progress_min").notNull().default(0),
  learnedFactor: real("learned_factor"),
  openEnded: integer("open_ended", { mode: "boolean" }).notNull().default(false),   // "No deadline"
  marginMin: integer("margin_min"),   // the margin the user chose (0 = none); null = HALO's usual one
  ...stamps,
}, (t) => [index("tasks_deadline").on(t.deadlineAt)]);

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  startAt: integer("start_at").notNull(),
  endAt: integer("end_at").notNull(),
  state: text("state").$type<"planned" | "started" | "done" | "part" | "moved">().notNull(),
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  movedFrom: integer("moved_from"),
  workedMin: integer("worked_min"),
  timedMin: integer("timed_min"),
  reason: text("reason").notNull(),
  reasonDetail: text("reason_detail", { mode: "json" }).$type<string[]>().notNull(),
  ...stamps,
}, (t) => [index("sessions_start").on(t.startAt), index("sessions_task").on(t.taskId)]);

/** One re-plan: what triggered it and whether it was applied or is waiting for approval. Kept 7 days for Undo. */
export const changeSets = sqliteTable("change_sets", {
  id: text("id").primaryKey(),
  trigger: text("trigger").notNull(),
  applied: integer("applied", { mode: "boolean" }).notNull(),
  createdAt: integer("created_at").notNull(),
});

/** One moved session inside a change set, with its old and new time. */
export const changeItems = sqliteTable("change_items", {
  id: text("id").primaryKey(),
  changeSetId: text("change_set_id").notNull().references(() => changeSets.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  taskId: text("task_id").notNull(),
  oldStartAt: integer("old_start_at").notNull(),
  oldEndAt: integer("old_end_at").notNull(),
  newStartAt: integer("new_start_at"),   // null = could not be placed
  newEndAt: integer("new_end_at"),
  reason: text("reason").notNull(),
});

/** Small key/value facts about the app: last open date, last backup time. */
export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
