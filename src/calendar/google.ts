/*
  The user's Google Calendar, through Google's sign-in (on the phone) and the Calendar REST API.
  Two permissions: read the user's calendars (to plan around them), and manage only the calendars HALO itself
  makes (its "HALO" calendar). HALO never changes the user's own events.
*/
import { googleCall, leave, resumeSignIn, SCOPES, signInFor } from "../google/auth";
import type { GCalendar, GEvent } from "./normalize";
import type { CalendarSource, EventBody } from "./source";

const WRITE_SCOPE = SCOPES.calendar[1];
const API = "https://www.googleapis.com/calendar/v3";
/** only the fields HALO uses: less data on a phone connection, and nothing it does not need */
const EVENT_FIELDS = "nextPageToken,items(id,status,summary,start,end,transparency,eventType,recurringEventId,attendees(self,responseStatus),extendedProperties)";
const CAL_FIELDS = "nextPageToken,items(id,summary,summaryOverride,backgroundColor,primary,accessRole,description,deleted,hidden)";

const call = <T,>(path: string, init?: RequestInit) => googleCall<T>("calendar", `${API}${path}`, init);

/** Every page of a list. */
async function all<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let page: string | undefined;
  for (let i = 0; i < 20; i++) {   // 20 pages of 250–2500 is far more than any calendar holds in 90 days
    const r = await call<{ items?: T[]; nextPageToken?: string }>(`${path}${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`);
    out.push(...(r.items ?? []));
    page = r.nextPageToken;
    if (!page) break;
  }
  return out;
}

const enc = encodeURIComponent;
const bodyOf = (b: EventBody) => JSON.stringify({
  summary: b.summary, start: b.start, end: b.end, description: b.description,
  // no Google reminders: HALO reminds the user itself, so nothing rings twice
  reminders: { useDefault: false, overrides: [] },
  transparency: "transparent",   // HALO's own plan never shows the user as busy to other people
  extendedProperties: { private: { halo: b.key } },
});

export const googleSource: CalendarSource = {
  async signIn() {
    const { account, scopes } = await signInFor("calendar");
    return { account, canWrite: scopes.includes(WRITE_SCOPE) };
  },
  resume: resumeSignIn,
  signOut: () => leave("calendar"),
  calendars: () => all<GCalendar>(`/users/me/calendarList?maxResults=250&fields=${enc(CAL_FIELDS)}`),
  events: (calId, from, to) => all<GEvent>(`/calendars/${enc(calId)}/events?singleEvents=true&maxResults=2500&timeMin=${enc(new Date(from).toISOString())}&timeMax=${enc(new Date(to).toISOString())}&fields=${enc(EVENT_FIELDS)}`),
  async makeCalendar(name, description) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
    const r = await call<{ id: string }>("/calendars", { method: "POST", body: JSON.stringify({ summary: name, description, timeZone: tz }) });
    return r.id;
  },
  async removeCalendar(calId) { await call(`/calendars/${enc(calId)}`, { method: "DELETE" }); },
  async insert(calId, b) { await call(`/calendars/${enc(calId)}/events?sendUpdates=none`, { method: "POST", body: bodyOf(b) }); },
  async patch(calId, id, b) { await call(`/calendars/${enc(calId)}/events/${enc(id)}?sendUpdates=none`, { method: "PATCH", body: bodyOf(b) }); },
  async remove(calId, id) { await call(`/calendars/${enc(calId)}/events/${enc(id)}?sendUpdates=none`, { method: "DELETE" }); },
};
