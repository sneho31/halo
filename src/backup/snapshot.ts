/*
  A backup as one JSON document: HALO's tables, and the settings that belong to the user and not to the phone.
  Left out on purpose: calendar events (Google has them), the change history, a running focus timer, and what only
  makes sense on this phone. Restoring replaces everything in one transaction: it works completely or changes nothing.
*/
import { eq, getTableColumns } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { SCHEMA_VERSION } from "../db/migrations";
import { getCal, getMeta, getMine, getSettings, loadPlanInput, setMeta } from "../db/repo";
import { appMeta, changeItems, changeSets, commitments, profile, sessions, tasks } from "../db/schema";
import type { HaloDb } from "../db/types";

/** Raised only when an older HALO could no longer read the document. New columns don't need it: `schema` covers those. */
export const FORMAT = 1;

/** in the order they are put back: a session needs its task */
const TABLES = { profile, commitments, tasks, sessions } as const;
type TableName = keyof typeof TABLES;
const NAMES = Object.keys(TABLES) as TableName[];

/** The user's settings and what HALO learned. Anything not on this list stays on the phone. */
export const META_KEYS = [
  "clock", "mode", "theme", "haptics", "sounds", "gemma", "focusCfg",
  "checkinAt", "checkedIn", "remindSessions", "remindScope", "remindCheckin",
  "mine", "overrides", "late", "learned", "calibration",
  // what was asked and explained already, so a new phone doesn't start over; and the last day HALO was open
  "workGuess", "asked", "learnedTold", "stepLessons", "weekExplained", "greyTip", "weekAsked", "lastOpenDay",
] as const;
/** belongs to the plan that is replaced */
const DROP_KEYS = ["focusRun", "snooze", "haloLog", "firstTask", "calSig", "demoData"];

type Row = Record<string, unknown>;
export interface Snapshot {
  app: "halo";
  format: number;
  schema: number;
  /** when it was made (ms, real time) */
  at: number;
  tables: Record<TableName, Row[]>;
  meta: Record<string, string>;
  /** a Google calendar was connected: it has to be connected again on a new phone */
  calendar?: boolean;
}

/** Why a backup can't be used: made by a newer HALO, or not readable. */
export class SnapshotError extends Error {
  constructor(public code: "newer" | "broken", message: string = code) { super(message); this.name = "SnapshotError"; }
}

export function takeBackup(db: HaloDb, at = Date.now()): Snapshot {
  getSettings(db);   // makes the profile row if there is none yet
  const meta: Record<string, string> = {};
  for (const k of META_KEYS) { const v = getMeta(db, k); if (v !== undefined) meta[k] = v; }
  const cal = getCal(db);
  return {
    app: "halo", format: FORMAT, schema: SCHEMA_VERSION, at,
    tables: Object.fromEntries(NAMES.map((n) => [n, db.select().from(TABLES[n] as SQLiteTable).all()])) as Snapshot["tables"],
    meta, ...(cal.connected && !cal.demo ? { calendar: true } : {}),
  };
}

/** A fingerprint of everything but the time it was made. */
export function sumOf(s: Snapshot): string {
  const text = JSON.stringify([s.tables, s.meta, s.calendar]);
  let a = 5381, b = 52711;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Nothing of the user's yet: a phone like this is not worth a backup. */
export function isBlank(db: HaloDb): boolean {
  return !db.select().from(tasks).limit(1).all().length && !db.select().from(commitments).limit(1).all().length
    && !getMine(db).length && getSettings(db).profile.workDays.length === 0;
}

const isRecord = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const TYPE_OK: Record<string, (v: unknown) => boolean> = {
  number: (v) => typeof v === "number" && Number.isFinite(v),
  string: (v) => typeof v === "string",
  boolean: (v) => typeof v === "boolean",
  json: Array.isArray,   // every JSON column holds a list
};

/** Check a downloaded document before anything on the phone is touched. */
export function checkBackup(raw: unknown): Snapshot {
  if (!isRecord(raw) || raw.app !== "halo" || typeof raw.format !== "number" || typeof raw.schema !== "number") throw new SnapshotError("broken", "not a HALO backup");
  if (raw.format > FORMAT || raw.schema > SCHEMA_VERSION) throw new SnapshotError("newer");
  if (!isRecord(raw.tables) || !isRecord(raw.meta)) throw new SnapshotError("broken", "parts are missing");
  for (const n of NAMES) {
    const rows = raw.tables[n];
    if (!Array.isArray(rows)) throw new SnapshotError("broken", `${n} is missing`);
    for (const row of rows as unknown[]) {
      if (!isRecord(row)) throw new SnapshotError("broken", `${n} has a broken row`);
      for (const [key, col] of Object.entries(getTableColumns(TABLES[n] as SQLiteTable))) {
        const v = row[key];
        // a column that is newer than the backup is filled with its default
        if (v == null ? col.notNull && !col.hasDefault : !(TYPE_OK[col.dataType] ?? (() => true))(v)) throw new SnapshotError("broken", `${n}.${key}`);
      }
    }
  }
  if (raw.tables.profile && (raw.tables.profile as unknown[]).length !== 1) throw new SnapshotError("broken", "profile");
  if (Object.values(raw.meta).some((v) => typeof v !== "string")) throw new SnapshotError("broken", "meta");
  return raw as unknown as Snapshot;
}

/** Replace the plan and settings with a checked backup. If any of it doesn't fit, the phone keeps what it had. */
export function applyBackup(db: HaloDb, snap: Snapshot): void {
  try {
    db.transaction((t) => {
      const tx = t as unknown as HaloDb;
      for (const table of [changeItems, changeSets, sessions, tasks, commitments, profile]) tx.delete(table).run();
      for (const k of [...META_KEYS, ...DROP_KEYS]) tx.delete(appMeta).where(eq(appMeta.key, k)).run();
      for (const n of NAMES) for (const row of snap.tables[n]) {
        // nulls are left out, so a column that can't be empty gets its default
        tx.insert(TABLES[n] as SQLiteTable).values(Object.fromEntries(Object.entries(row).filter(([, v]) => v != null))).run();
      }
      for (const k of META_KEYS) if (snap.meta[k] !== undefined) setMeta(tx, k, snap.meta[k]);
      loadPlanInput(tx);   // and HALO can read it back
    });
  } catch (e) {
    throw new SnapshotError("broken", String((e as Error)?.message ?? e));
  }
}
