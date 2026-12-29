/* What this phone remembers about its backup (app_meta "backup"). Never part of a backup itself. */
import { getMeta, newId, setMeta } from "../db/repo";
import type { HaloDb } from "../db/types";

export type BackupStatus = "ok" | "offline" | "signIn" | "full" | "error";

export interface BackupState {
  on: boolean;
  /** the Google account's email address */
  account: string;
  /** this phone, so its copies are told apart from another phone's */
  device: string;
  /** when the last backup was made (ms, real time) */
  at?: number;
  /** a fingerprint of what was in it: nothing is sent again while the plan is the same */
  sum?: string;
  status: BackupStatus;
}

export function getBackup(db: HaloDb): BackupState {
  let v: Partial<BackupState> = {};
  try { v = (JSON.parse(getMeta(db, "backup") || "{}") as Partial<BackupState> | null) ?? {}; } catch { /* broken value */ }
  return { on: false, account: "", status: "ok", ...v, device: v.device || "" };
}

export function setBackup(db: HaloDb, patch: Partial<BackupState>): BackupState {
  const s = { ...getBackup(db), ...patch };
  if (!s.device) s.device = newId();
  setMeta(db, "backup", JSON.stringify(s));
  return s;
}
