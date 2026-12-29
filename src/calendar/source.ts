/*
  Where calendar data comes from: the user's Google account (google.ts), or the demo calendar (demo.ts) in the
  web preview and the demo tools. The sync (sync.ts) only talks to this interface.
*/
import type { GCalendar, GEvent } from "./normalize";

/** Why a call to Google (calendar or Drive) did not work, in the terms the app acts on. */
export type CalErrorCode =
  | "cancelled"    // the user closed Google's sign-in
  | "offline"      // no connection, or Google did not answer
  | "signIn"       // access was removed or ran out: sign in again
  | "noAccess"     // the user unticked calendar access on Google's screen
  | "notSetUp"     // this build is not registered with Google (developer setup)
  | "noPlay"       // the phone has no Google Play services
  | "gone"         // the calendar or event no longer exists
  | "full"         // the Google account has no storage left (backup)
  | "busy"         // Google asked HALO to slow down
  | "other";

export class CalError extends Error {
  constructor(public code: CalErrorCode, message: string = code) { super(message); this.name = "CalError"; }
}
export const codeOf = (e: unknown): CalErrorCode => (e instanceof CalError ? e.code : "other");

/** An event as HALO writes it to its own calendar. */
export interface EventBody {
  summary: string;
  start: { date: string } | { dateTime: string };
  end: { date: string } | { dateTime: string };
  description?: string;
  key: string;
}

export interface CalendarSource {
  /** Google's sign-in screen. The account's email, and whether the user also allowed HALO's own calendar. */
  signIn(): Promise<{ account: string; canWrite: boolean }>;
  /** On app start: still signed in? (no screen) */
  resume(): Promise<boolean>;
  /** Sign out (the backup may go on using the account). */
  signOut(): Promise<void>;
  calendars(): Promise<GCalendar[]>;
  /** Events between two times, each instance of a repeating event on its own. */
  events(calId: string, from: number, to: number): Promise<GEvent[]>;
  /** Make HALO's own calendar; returns its id. */
  makeCalendar(name: string, description: string): Promise<string>;
  removeCalendar(calId: string): Promise<void>;
  insert(calId: string, body: EventBody): Promise<void>;
  patch(calId: string, eventId: string, body: EventBody): Promise<void>;
  remove(calId: string, eventId: string): Promise<void>;
}
