/*
  Backup as the screens use it: connect, back up by itself after changes, restore, turn off, delete.
  The phone always holds the main copy; a backup is a snapshot of it, never a live sync between two phones.
*/
import { Platform } from "react-native";
import { create } from "zustand";
import { codeOf, type CalErrorCode } from "../calendar/source";
import { serial } from "../calendar/sync";
import * as copy from "../copy";
import { getDb } from "../db/client";
import { getMeta } from "../db/repo";
import { dayKey } from "../engine/time";
import { clockOffset } from "../state/clock";
import { usePlan } from "../state/store";
import { drive } from "./drive";
import { getBackup, setBackup, type BackupState, type BackupStatus } from "./saved";
import { applyBackup, checkBackup, isBlank, SnapshotError, sumOf, takeBackup, type Snapshot } from "./snapshot";
import type { BackupFile } from "./source";

/** After a change HALO waits a moment, and backs up at most this often. */
export const SOON_MS = 5_000, EVERY_MS = 30 * 60_000;
/** Copies kept for each phone: the newest of each of its last days. */
export const KEEP_DAYS = 3;

export type BackupError = CalErrorCode | "newer" | "broken" | "demo";
const errorOf = (e: unknown): BackupError => (e instanceof SnapshotError ? e.code : codeOf(e));
const statusOf = (e: BackupError): BackupStatus =>
  e === "offline" || e === "busy" ? "offline" : e === "signIn" || e === "noAccess" ? "signIn" : e === "full" ? "full" : "error";

/** The copies of one phone that are no longer needed: all but the newest of each of its last three days. */
export function outdated(files: BackupFile[], device: string): BackupFile[] {
  const days = new Set<string>();
  return files.filter((f) => f.device === device).sort((a, b) => b.at - a.at).filter((f) => {
    const day = dayKey(f.at);
    if (days.has(day) || days.size >= KEEP_DAYS) return true;
    days.add(day);
    return false;
  });
}

const phoneName = (): string => {
  const p = Platform.constants as { Model?: string; Brand?: string } | undefined;
  return Platform.OS === "web" ? "Browser" : p?.Model || p?.Brand || "Phone";
};
/** Made-up data or a moved clock (demo tools) must never replace a real backup. The web preview's Drive is pretend too. */
const isDemo = () => Platform.OS !== "web" && (clockOffset() !== 0 || !!getMeta(getDb(), "demoData"));

interface BackupStore {
  saved: BackupState;
  busy: "connect" | "backup" | "restore" | "delete" | null;
  /** the backups in the account, newest first; null until they were read */
  files: BackupFile[] | null;
  /** signed in, but nothing is turned on yet */
  draft: string | null;
  refresh: () => void;
  /** Google's sign-in, then the backups found there. Null when it worked. */
  connect: (other?: boolean) => Promise<BackupError | null>;
  /** Left before choosing: sign out again. */
  cancel: () => void;
  /** Back up to the account from now on, starting at once. */
  turnOn: () => Promise<BackupError | null>;
  look: () => Promise<BackupError | null>;
  /** Back up if anything changed. */
  backUp: () => Promise<BackupError | null>;
  /** Replace this phone's plan and settings with a backup, and go on backing up to that account. */
  restore: (id: string) => Promise<{ error: BackupError } | { error: null; calendar: boolean }>;
  /** Stop backing up. What is in Drive stays there. */
  turnOff: (revoke?: boolean) => Promise<void>;
  /** Delete every HALO backup in the account, and stop. */
  removeAll: () => Promise<BackupError | null>;
}

const OFF: BackupState = { on: false, account: "", device: "", status: "ok" };

export const useBackup = create<BackupStore>((set, get) => {
  const save = (patch: Partial<BackupState>) => set({ saved: setBackup(getDb(), patch) });

  /** Send the plan as it is now, then tidy up older copies. Runs inside `serial`. */
  const send = async (): Promise<void> => {
    const db = getDb();
    const snap = takeBackup(db), sum = sumOf(snap);
    const had = getBackup(db);
    if (had.at && had.sum === sum) { save({ status: "ok" }); return; }
    const me = had.device || setBackup(db, {}).device;
    const file = await drive.save({ device: me, phone: phoneName(), tasks: snap.tables.tasks.length }, JSON.stringify(snap));
    save({ at: Date.now(), sum, status: "ok" });
    // tidying up is not part of the backup: when it doesn't work, the next backup does it
    try {
      const files = await drive.list(), old = outdated(files, me).filter((f) => f.id !== file.id);
      for (const f of old) await drive.remove(f.id);
      set({ files: files.filter((f) => !old.includes(f)) });
    } catch { set({ files: null }); }
  };

  return {
    saved: OFF, busy: null, files: null, draft: null,

    refresh: () => set({ saved: getBackup(getDb()) }),

    connect: async (other) => {
      if (get().busy) return "cancelled";
      set({ busy: "connect" });
      try {
        const account = await serial(() => drive.signIn(other));
        set({ draft: account, files: null });
        set({ files: await serial(() => drive.list()) });
        return null;
      } catch (e) {
        const code = errorOf(e);
        // another account was asked for and not picked: the first one is signed out already
        if (get().draft && code !== "cancelled") get().cancel();
        else if (other) set({ draft: null, files: null });
        return code;
      } finally { set({ busy: null }); }
    },

    cancel: () => {
      if (!get().draft) return;
      set({ draft: null, files: null });
      if (!getBackup(getDb()).on) void serial(() => drive.signOut()).catch(() => {});
    },

    turnOn: async () => {
      const account = get().draft;
      if (!account) return "signIn";
      // another account than before has none of the copies yet
      const was = getBackup(getDb());
      save({ on: true, account, status: "ok", ...(was.account !== account ? { at: undefined, sum: undefined } : {}) });
      set({ draft: null });
      return get().backUp();
    },

    look: async () => {
      try { set({ files: await serial(() => drive.list()) }); return null; } catch (e) { return errorOf(e); }
    },

    backUp: async () => {
      if (!getBackup(getDb()).on) return null;
      if (isDemo()) return "demo";
      if (!getBackup(getDb()).at && isBlank(getDb())) return null;   // nothing to keep yet
      if (get().busy) return null;
      set({ busy: "backup" });
      const before = getBackup(getDb()).status;
      try { await serial(send); return null; } catch (e) {
        const code = errorOf(e);
        save({ status: statusOf(code) });
        // a backup that has quietly stopped is no backup: said once, and it stays on the You page
        const now = getBackup(getDb()).status;
        if (now !== before && (now === "signIn" || now === "full") && usePlan.getState().welcome === "done") {
          usePlan.getState().say({ text: now === "full" ? copy.backup.saidFull : copy.backup.saidSignIn, state: "explaining", kind: "system" });
        }
        return code;
      } finally { set({ busy: null }); }
    },

    restore: async (id) => {
      if (get().busy) return { error: "busy" };
      set({ busy: "restore" });
      try {
        const db = getDb();
        const snap: Snapshot = checkBackup(await serial(() => drive.read(id)));
        // what is on this phone now is backed up first, so a restore by mistake can be taken back
        if (getBackup(db).on && !isBlank(db) && !isDemo()) await serial(send);
        applyBackup(db, snap);
        const account = get().draft;
        if (account) { save({ on: true, account, status: "ok", at: undefined, sum: undefined }); set({ draft: null }); }
        usePlan.setState({ change: null, halo: null, missedAsk: null, missedSeen: [], calFresh: false });
        usePlan.getState().load();
        void usePlan.getState().calSync(true);   // a calendar connected on this phone still counts
        soon();
        return { error: null, calendar: !!snap.calendar && !usePlan.getState().cal.connected };
      } catch (e) {
        return { error: errorOf(e) };
      } finally { set({ busy: null }); }
    },

    turnOff: async (revoke) => {
      save({ on: false, account: "", at: undefined, sum: undefined, status: "ok" });
      set({ files: null, draft: null });
      await serial(() => drive.signOut(revoke)).catch(() => {});
    },

    removeAll: async () => {
      if (get().busy) return "busy";
      set({ busy: "delete" });
      try {
        await serial(async () => { for (const f of await drive.list()) await drive.remove(f.id); });
        await get().turnOff(true);
        return null;
      } catch (e) {
        set({ files: null });
        return errorOf(e);
      } finally { set({ busy: null }); }
    },
  };
});

/* ---------------- by itself ---------------- */

let timer: ReturnType<typeof setTimeout> | undefined;
/** Back up a moment from now, or when half an hour has passed since the last one. A change while it waits changes nothing. */
function soon(): void {
  if (timer) return;
  const s = getBackup(getDb());
  if (!s.on || s.status === "signIn") return;
  const wait = Math.max(SOON_MS, (s.at ?? 0) + EVERY_MS - Date.now());
  timer = setTimeout(() => {
    timer = undefined;
    if (usePlan.getState().welcome !== "done") return;
    void useBackup.getState().backUp();
  }, Math.min(wait, EVERY_MS));
}

/** Once the plan is loaded: follow its changes. Opening HALO loads the plan again, so that is a moment to back up too. */
export function watchBackup(): () => void {
  useBackup.getState().refresh();
  soon();
  const off = usePlan.subscribe((s, was) => {
    if (s.tasks !== was.tasks || s.sessions !== was.sessions || s.profile !== was.profile || s.prefs !== was.prefs || s.learned !== was.learned || s.welcome !== was.welcome) soon();
  });
  return () => { off(); if (timer) clearTimeout(timer); timer = undefined; };
}
