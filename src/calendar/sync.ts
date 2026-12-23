/*
  Reading the user's calendar and keeping HALO's own calendar in step. Works with any CalendarSource (Google, or
  the demo calendar) and any database. Calls never overlap: a second sync waits for the one under way.

  Failures never lose anything: the last events read stay in use (the plan keeps working offline), and writes
  that did not go through are simply made again on the next sync, because each sync compares the whole calendar.
*/
import { calendarsFrom, fromGoogle, HALO_MARK, localDate } from "./normalize";
import { calCommitments } from "./rules";
import { CalError, codeOf, type CalendarSource, type CalErrorCode } from "./source";
import type { CalEvent, CalSettings, Choices } from "./types";
import { diffEvents, haveFrom, opCount, wanted, WRITE_DEADLINE_DAYS, type WriteText } from "./write";
import { getCal, getCalChoices, getCalEvents, getMeta, setCal, setCalEvents, setMeta } from "../db/repo";
import type { HaloDb } from "../db/types";
import { addDays, atMinutes, startOfDay } from "../engine/time";
import type { Commitment, Session, Task } from "../engine/types";

/** HALO reads from yesterday (an event may run past midnight into today) to 90 days ahead. */
export const READ_DAYS = 90;
/** Coming back to the app reads the calendar again at most this often (a pull or "Sync now" always does). */
export const READ_EVERY_MS = 5 * 60_000;

let chain: Promise<unknown> = Promise.resolve();
/** Run calendar work one call at a time. */
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

/** The connection's state after a failure: offline keeps working from what was read; a lost sign-in asks the user. */
function statusFor(code: CalErrorCode): CalSettings["status"] {
  return code === "offline" || code === "busy" ? "offline" : code === "signIn" || code === "noAccess" ? "signIn" : "error";
}

/** The user's calendars (HALO's own left out). Also finds HALO's calendar again, for example after a reinstall. */
export async function listCalendars(src: CalendarSource, s: CalSettings): Promise<{ calendars: CalSettings["calendars"]; haloCalId?: string }> {
  const list = await src.calendars();
  const halo = s.haloCalId && list.some((g) => g.id === s.haloCalId) ? s.haloCalId : list.find((g) => g.description === HALO_MARK && !g.deleted)?.id;
  return { calendars: calendarsFrom(list, s.calendars, halo), ...(halo ? { haloCalId: halo } : {}) };
}

/**
 * Read the calendars HALO plans around and keep the events. Returns null when it worked, or why it did not
 * (the old events stay in use). `realNow` is the phone's own clock, for "synced at".
 */
export async function readCalendar(db: HaloDb, src: CalendarSource, now: number, realNow = Date.now()): Promise<CalErrorCode | null> {
  const s = getCal(db);
  if (!s.connected) return null;
  setCal(db, { ...s, triedAt: realNow });
  try {
    const found = await listCalendars(src, s);
    const from = addDays(startOfDay(now), -1), to = addDays(startOfDay(now), READ_DAYS);
    const used = found.calendars.filter((c) => c.use);
    // each calendar on its own: one Google won't share (a family group's calendar can do this) must not stop the rest
    const got = await Promise.allSettled(used.map((c) => src.events(c.id, from, to).then((gs) => gs.map((g) => fromGoogle(g, c.id)).filter((e): e is CalEvent => !!e))));
    const lost = got.flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
    // no connection, a lost sign-in, or nothing readable at all: that is the account, not one calendar
    const whole = lost.find((e) => ["offline", "busy", "signIn"].includes(codeOf(e)));
    if (whole !== undefined || (used.length > 0 && lost.length === used.length)) throw whole ?? lost[0];
    const bad = new Set(used.filter((_, i) => got[i].status === "rejected").map((c) => c.id));
    found.calendars = found.calendars.map((c) => {
      if (bad.has(c.id)) return { ...c, use: false, unreadable: true };
      if (!c.use || !c.unreadable) return c;   // not read this time: keeps what was known
      const { unreadable: _, ...ok } = c;      // the user turned it on again and it reads fine now
      return ok;
    });
    setCalEvents(db, got.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
    // HALO's calendar went missing (the user deleted it in Google): stop writing rather than make it again.
    // A calendar made a moment ago may not be listed yet, so ask for it directly before deciding.
    let lostHalo = false;
    if (s.haloCalId && !found.haloCalId) {
      lostHalo = await src.events(s.haloCalId, from, addDays(from, 1)).then(() => false, (e) => codeOf(e) === "gone");
      if (!lostHalo) found.haloCalId = s.haloCalId;
    }
    setCal(db, { ...getCal(db), calendars: found.calendars, haloCalId: found.haloCalId, syncedAt: realNow, triedAt: realNow, status: "ok", ...(lostHalo ? { show: "off" as const } : {}) });
    return lostHalo ? "gone" : null;
  } catch (e) {
    const code = codeOf(e);
    setCal(db, { ...getCal(db), status: statusFor(code), triedAt: realNow });
    return code;
  }
}

/** The text of HALO's events. */
export interface WriteCopy extends WriteText { description: string; calendarName: string }

/**
 * Bring HALO's calendar in step with the plan: made when first needed, removed when the user turns showing off.
 * Returns null when everything is in step, or why it is not (it is tried again next time).
 */
export async function writeCalendar(db: HaloDb, src: CalendarSource, tasks: Task[], sessions: Session[], now: number, text: WriteCopy): Promise<CalErrorCode | null> {
  let s = getCal(db);
  if (!s.connected || s.status === "signIn") return null;
  try {
    if (s.show === "off" || s.noWrite) {
      if (s.haloCalId) {
        await src.removeCalendar(s.haloCalId).catch((e) => { if (codeOf(e) !== "gone") throw e; });
        setCal(db, { ...getCal(db), haloCalId: undefined });
      }
      return null;
    }
    if (!s.haloCalId) {
      // look for one made before (another install) before making a new one
      const found = await listCalendars(src, s);
      const id = found.haloCalId ?? (await src.makeCalendar(text.calendarName, HALO_MARK));
      s = { ...getCal(db), haloCalId: id };
      setCal(db, s);
    }
    const calId = s.haloCalId!;
    let have;
    try {
      have = haveFrom(await src.events(calId, startOfDay(now), addDays(now, WRITE_DEADLINE_DAYS + 1)));
    } catch (e) {
      if (codeOf(e) !== "gone") throw e;
      // the user deleted HALO's calendar in Google: they don't want it, so HALO stops showing the plan there
      setCal(db, { ...getCal(db), haloCalId: undefined, show: "off" });
      return "gone";
    }
    const ops = diffEvents(have, wanted(tasks, sessions, s.show, now, text));
    if (!opCount(ops)) return null;
    for (const id of ops.remove) await src.remove(calId, id).catch((e) => { if (codeOf(e) !== "gone") throw e; });
    for (const p of ops.patch) {
      const body = { ...p.want, description: text.description };
      // deleted in Google since it was read: add it again
      await src.patch(calId, p.id, body).catch((e) => { if (codeOf(e) === "gone") return src.insert(calId, body); throw e; });
    }
    for (const w of ops.insert) await src.insert(calId, { ...w, description: text.description });
    return null;
  } catch (e) {
    const code = codeOf(e);
    if (code === "noAccess") setCal(db, { ...getCal(db), noWrite: true, show: "off" });
    else if (code === "signIn") setCal(db, { ...getCal(db), status: "signIn" });
    return code;
  }
}

/* ---------------- what changed, for the change card ---------------- */

/** The busy calendar blocks the plan was last made around, saved so a change can be found and named. */
export interface Sig { list: string[]; titles: Record<string, string> }

export function sigOf(blocks: Commitment[]): Sig {
  const titles: Record<string, string> = {};
  for (const b of blocks) if (b.cal) titles[b.cal] = b.title;
  return { list: blocks.filter((b) => b.cal).map((b) => `${b.cal}|${b.date}|${b.start}|${b.end}`).sort(), titles };
}
export const sameSig = (a: Sig, b: Sig) => a.list.length === b.list.length && a.list.every((x, i) => x === b.list[i]);
export function savedSig(db: HaloDb): Sig {
  try { const v = JSON.parse(getMeta(db, "calSig") || "null"); if (v && Array.isArray(v.list)) return v; } catch { /* old value */ }
  return { list: [], titles: {} };
}
export const saveSig = (db: HaloDb, s: Sig) => setMeta(db, "calSig", JSON.stringify(s));

/** The times that became busy between two calendar states (for moving sessions out and saying why). */
export function newlyBusy(before: Sig, after: Sig): [number, number][] {
  const had = new Set(before.list);
  return after.list.filter((x) => !had.has(x)).map((x) => {
    const [, date, a, b] = x.split("|");
    const day = localDate(date);
    return [atMinutes(day, Number(a)), atMinutes(day, Number(b))] as [number, number];
  }).filter(([a, b]) => Number.isFinite(a) && b > a);
}

/** The one event that was added or went away, if only one did: so the change card can name it. */
export function oneChange(before: Sig, after: Sig): { kind: "added" | "gone" | "moved"; title: string } | null {
  const ids = (s: Sig) => new Set(s.list.map((x) => x.split("|")[0]));
  const a = ids(before), b = ids(after);
  const added = [...b].filter((x) => !a.has(x)), gone = [...a].filter((x) => !b.has(x));
  if (added.length === 1 && !gone.length) return { kind: "added", title: after.titles[added[0]] };
  if (gone.length === 1 && !added.length) return { kind: "gone", title: before.titles[gone[0]] };
  if (!added.length && !gone.length) {
    const changed = [...b].filter((id) => before.list.filter((x) => x.startsWith(`${id}|`)).join() !== after.list.filter((x) => x.startsWith(`${id}|`)).join());
    if (changed.length === 1) return { kind: "moved", title: after.titles[changed[0]] };
  }
  return null;
}

/** The busy blocks for a given set of events and answers (to compare before and after a change). */
export const blocksFor = (events: CalEvent[], s: CalSettings, choices: Choices) => calCommitments(events, s, choices);

export { CalError, getCalChoices, getCalEvents };
