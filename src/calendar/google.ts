/*
  The user's Google Calendar, through Google's sign-in (on the phone) and the Calendar REST API.
  Two permissions: read the user's calendars (to plan around them), and manage only the calendars HALO itself
  makes (its "HALO" calendar). HALO never changes the user's own events.
*/
import { CalError, type CalendarSource, type EventBody } from "./source";
import type { GCalendar, GEvent } from "./normalize";

export const READ_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
export const WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const API = "https://www.googleapis.com/calendar/v3";
/** only the fields HALO uses: less data on a phone connection, and nothing it does not need */
const EVENT_FIELDS = "nextPageToken,items(id,status,summary,start,end,transparency,eventType,recurringEventId,attendees(self,responseStatus),extendedProperties)";
const CAL_FIELDS = "nextPageToken,items(id,summary,summaryOverride,backgroundColor,primary,accessRole,description,deleted,hidden)";
const TIMEOUT_MS = 20_000;

type SignInLib = typeof import("@react-native-google-signin/google-signin");
let mod: SignInLib | null | undefined;
/**
 * Google's sign-in library, loaded on first use: a build without its native part (a development build made
 * before it was added, or the tests) says "not set up" instead of crashing when the app opens.
 */
function lib(): SignInLib {
  if (mod === undefined) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use, and only where the module exists
    try { mod = require("@react-native-google-signin/google-signin") as SignInLib; } catch { mod = null; }
  }
  if (!mod) throw new CalError("notSetUp", "Google sign-in is not part of this build");
  return mod;
}

let configured = false;
function configure() {
  const { GoogleSignin } = lib();
  if (configured) return;
  configured = true;
  // the web client id is only needed for an id token; reading the calendar works with the Android client alone
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined;
  GoogleSignin.configure({ scopes: [READ_SCOPE, WRITE_SCOPE], ...(webClientId ? { webClientId } : {}) });
}

/** Google sign-in's errors, as the app's own. */
function fromSignIn(e: unknown): CalError {
  if (e instanceof CalError) return e;
  const { isErrorWithCode, statusCodes } = lib();
  if (isErrorWithCode(e)) {
    if (e.code === statusCodes.SIGN_IN_CANCELLED) return new CalError("cancelled");
    if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return new CalError("noPlay");
    if (e.code === statusCodes.SIGN_IN_REQUIRED) return new CalError("signIn");
    if (e.code === statusCodes.IN_PROGRESS) return new CalError("cancelled");
    if (e.code === "10") return new CalError("notSetUp", "DEVELOPER_ERROR: the app's SHA-1 or package name is not registered with Google");
    if (e.code === "7") return new CalError("offline");
  }
  return new CalError("other", String((e as Error)?.message ?? e));
}

async function token(fresh = false): Promise<string> {
  configure();
  const { GoogleSignin } = lib();
  try {
    if (!GoogleSignin.getCurrentUser()) {
      const r = await GoogleSignin.signInSilently();
      if (r.type !== "success") throw new CalError("signIn");
    }
    let t = await GoogleSignin.getTokens();
    if (fresh) { await GoogleSignin.clearCachedAccessToken(t.accessToken); t = await GoogleSignin.getTokens(); }
    return t.accessToken;
  } catch (e) { throw fromSignIn(e); }
}

/** One API call. A stale token is renewed once; when Google asks to slow down, it waits and tries twice more. */
async function call<T>(path: string, init: RequestInit = {}, tries = 0, fresh = false): Promise<T> {
  const tok = await token(fresh);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, signal: ctl.signal, headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  } catch {
    throw new CalError("offline");
  } finally { clearTimeout(timer); }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  let reason = "";
  try { reason = ((await res.json()) as { error?: { errors?: { reason?: string }[] } }).error?.errors?.[0]?.reason ?? ""; } catch { /* no body */ }
  if (res.status === 401 && !fresh) return call<T>(path, init, tries, true);
  if (res.status === 401) throw new CalError("signIn");
  const slow = res.status === 429 || (res.status === 403 && /rateLimit|quota/i.test(reason)) || res.status >= 500;
  if (slow && tries < 2) { await new Promise((r) => setTimeout(r, 1000 * 2 ** tries)); return call<T>(path, init, tries + 1, fresh); }
  if (slow) throw new CalError(res.status >= 500 ? "offline" : "busy");
  if (res.status === 403) throw new CalError("noAccess", reason);
  if (res.status === 404 || res.status === 410) throw new CalError("gone");
  throw new CalError("other", `${res.status} ${reason}`);
}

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
    configure();
    const { GoogleSignin, isSuccessResponse } = lib();
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const r = await GoogleSignin.signIn();
      if (!isSuccessResponse(r)) throw new CalError("cancelled");
      let scopes = r.data.scopes ?? [];
      // Google lets the user untick permissions: reading is needed, HALO's own calendar is optional
      if (!scopes.includes(READ_SCOPE)) {
        const again = await GoogleSignin.addScopes({ scopes: [READ_SCOPE] });
        scopes = again && isSuccessResponse(again) ? again.data.scopes : scopes;
        if (!scopes.includes(READ_SCOPE)) { await GoogleSignin.signOut().catch(() => {}); throw new CalError("noAccess"); }
      }
      return { account: r.data.user.email, canWrite: scopes.includes(WRITE_SCOPE) };
    } catch (e) { throw fromSignIn(e); }
  },
  async resume() {
    try {
      configure();
      const { GoogleSignin } = lib();
      return GoogleSignin.hasPreviousSignIn() && (await GoogleSignin.signInSilently()).type === "success";
    } catch { return false; }
  },
  async signOut() {
    try { configure(); } catch { return; }
    const { GoogleSignin } = lib();
    await GoogleSignin.revokeAccess().catch(() => {});
    await GoogleSignin.signOut().catch(() => {});
  },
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
