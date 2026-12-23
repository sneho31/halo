/*
  Google Calendar's event format -> HALO's CalEvent. Pure, so every odd case is tested
  (cancelled, declined, all-day over several days, time zones, repeating events, "show as free").
*/
import type { CalEvent, CalendarInfo } from "./types";

/** The parts of a Google Calendar event HALO reads (see the `fields` list in google.ts). */
export interface GEvent {
  id?: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  transparency?: string;
  eventType?: string;
  recurringEventId?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

/** The parts of a calendar list entry HALO reads. */
export interface GCalendar {
  id?: string;
  summary?: string;
  summaryOverride?: string;
  backgroundColor?: string;
  primary?: boolean;
  accessRole?: string;
  description?: string;
  deleted?: boolean;
  hidden?: boolean;
}

/** HALO's own calendar carries this description, so HALO finds it again after a reinstall and never reads it as busy. */
export const HALO_MARK = "Made by HALO. Your plan, kept in step by the HALO app.";

/** Local midnight of a yyyy-mm-dd date, or NaN. */
export function localDate(d: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return NaN;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

const DAY = 24 * 60 * 60 * 1000;

/** One Google event as HALO sees it, or null when it takes no time from the user (cancelled, declined, a work location). */
export function fromGoogle(g: GEvent, calId: string): CalEvent | null {
  if (!g.id || g.status === "cancelled") return null;
  // "working from home" markers and similar take no time
  if (g.eventType === "workingLocation") return null;
  const me = g.attendees?.find((a) => a.self);
  if (me?.responseStatus === "declined") return null;

  const allDay = !!g.start?.date && !g.start?.dateTime;
  let start: number, end: number;
  if (allDay) {
    start = localDate(g.start!.date!);
    end = g.end?.date ? localDate(g.end.date) : NaN;
    if (!Number.isFinite(end) || end <= start) end = start + DAY;   // a one-day event with no (or a broken) end
  } else {
    start = g.start?.dateTime ? Date.parse(g.start.dateTime) : NaN;
    end = g.end?.dateTime ? Date.parse(g.end.dateTime) : NaN;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;   // nothing to plan around

  const kind = g.eventType === "outOfOffice" || g.eventType === "focusTime" || g.eventType === "birthday" ? g.eventType : undefined;
  const maybe = g.status === "tentative" || me?.responseStatus === "tentative" || me?.responseStatus === "needsAction";
  return {
    id: g.id, calId, title: (g.summary ?? "").trim(), start, end,
    ...(g.recurringEventId ? { seriesId: g.recurringEventId } : {}),
    ...(allDay ? { allDay: true } : {}),
    ...(g.transparency === "transparent" ? { free: true } : {}),
    ...(maybe ? { maybe: true } : {}),
    ...(kind ? { kind } : {}),
  };
}

/**
 * The user's calendars, with HALO's own left out. Turned on at first: the ones the user owns or can edit.
 * Shared, read-only and subscribed calendars (holidays, birthdays, a colleague's) start off: the user turns them on.
 */
export function calendarsFrom(list: GCalendar[], before: CalendarInfo[], haloCalId?: string): CalendarInfo[] {
  const was = new Map(before.map((c) => [c.id, c]));
  return list
    .filter((g) => g.id && !g.deleted && g.id !== haloCalId && g.description !== HALO_MARK)
    .map((g) => {
      const shared = g.accessRole !== "owner" && g.accessRole !== "writer";
      const old = was.get(g.id!);
      return {
        id: g.id!, name: (g.summaryOverride || g.summary || "Calendar").trim(), color: g.backgroundColor || "#3F86A8",
        use: old ? old.use : !shared && !g.hidden,
        ...(g.primary ? { primary: true } : {}),
        ...(shared ? { shared: true } : {}),
        ...(old?.unreadable ? { unreadable: true } : {}),
      };
    })
    // the main calendar first, then the user's own, then shared ones, each by name
    .sort((a, b) => Number(!!b.primary) - Number(!!a.primary) || Number(!!a.shared) - Number(!!b.shared) || a.name.localeCompare(b.name));
}
