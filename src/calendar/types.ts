/*
  Calendar connection (feature set: User Setup > Calendar): the shapes HALO keeps about the user's calendar.
  Event titles stay on the phone. Nothing here is ever sent to the AI.
*/

/** What HALO puts on the user's calendar: nothing, task deadlines, or deadlines and every work session. */
export type ShowMode = "off" | "deadlines" | "sessions";

/** The user's answer for an unclear event: keep its time free ("busy"), or let HALO plan over it ("free"). */
export type Choice = "busy" | "free";

/** One of the user's calendars. */
export interface CalendarInfo {
  id: string;
  name: string;
  color: string;
  /** HALO plans around this calendar's events */
  use: boolean;
  primary?: boolean;
  /** shared with the user, or a subscription (holidays, birthdays): off until the user turns it on */
  shared?: boolean;
  /** Google listed it but would not give its events (seen with a family group's calendar): HALO turned it off */
  unreadable?: boolean;
}

/** Why HALO is unsure about an event (null: a normal timed event, which is simply busy). */
export type Unclear = "allDay" | "free" | "maybe" | "focus" | "long";

/** One calendar event, as HALO keeps it: already in local time. Each instance of a repeating event is its own event. */
export interface CalEvent {
  id: string;
  calId: string;
  /** the repeating event this is one instance of: answers are remembered for the whole series */
  seriesId?: string;
  title: string;
  /** ms; for all-day events, local midnight of the first day and of the day after the last (end is exclusive) */
  start: number;
  end: number;
  allDay?: boolean;
  /** "Show as free" in the calendar */
  free?: boolean;
  /** the user said maybe, or has not answered the invitation yet */
  maybe?: boolean;
  /** what kind of event Google says it is, when it is not a plain one */
  kind?: "outOfOffice" | "focusTime" | "birthday";
}

/** Where the connection stands. */
export type CalStatus = "ok" | "offline" | "signIn" | "error";

/** The connection, saved in app_meta "calendar". */
export interface CalSettings {
  connected: boolean;
  /** the Google account's email address */
  account: string;
  calendars: CalendarInfo[];
  show: ShowMode;
  /** HALO's own calendar in the user's Google account (made when the user first chooses to show something) */
  haloCalId?: string;
  /** last time HALO read the calendar successfully (ms, real time) */
  syncedAt?: number;
  /** last time HALO tried (ms, real time): so opening the app again and again does not read it every time */
  triedAt?: number;
  status: CalStatus;
  /** the user allowed HALO to read but not to add a calendar (Google lets them untick it) */
  noWrite?: boolean;
  /** the demo calendar (web preview and demo tools): no Google account */
  demo?: boolean;
}

export const NO_CALENDAR: CalSettings = { connected: false, account: "", calendars: [], show: "deadlines", status: "ok" };

/** The user's answers, by event or series id. */
export type Choices = Record<string, Choice>;

/** Events the user said "Ask me later" about: key -> the time to ask again (ms). */
export type Later = Record<string, number>;
