/*
  Google's sign-in, shared by the calendar and the backup. The phone keeps one signed-in Google account per app, so the
  two features use the same account, and leaving one of them must not cut off the other: Google can only take back
  everything an app was allowed at once.
*/
import { CalError } from "../calendar/source";
import { getBackup } from "../backup/saved";
import { getDb } from "../db/client";
import { getCal } from "../db/repo";

export type Feature = "calendar" | "backup";
/** what each feature asks Google for: the first one is needed, the rest the user may untick */
export const SCOPES: Record<Feature, string[]> = {
  calendar: ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/calendar.app.created"],
  // only a hidden folder that belongs to HALO: the user's own files stay out of reach
  backup: ["https://www.googleapis.com/auth/drive.appdata"],
};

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

/** The account a feature is using now, or null when it is off. */
function accountOf(f: Feature): string | null {
  const s = f === "calendar" ? getCal(getDb()) : getBackup(getDb());
  return ("connected" in s ? s.connected && !s.demo : s.on) ? s.account : null;
}
const FEATURES: Feature[] = ["calendar", "backup"];
/** The account the other feature is signed in with: this one has to use it too. */
export const sharedAccount = (f: Feature): string | null => accountOf(f === "calendar" ? "backup" : "calendar");

let configured = "";
/** Ask only for what is in use, plus the feature being connected: asking for more would make the quiet sign-in fail. */
function configure(adding?: Feature): void {
  const { GoogleSignin } = lib();
  const scopes = FEATURES.filter((f) => f === adding || accountOf(f)).flatMap((f) => SCOPES[f]);
  const accountName = (adding && sharedAccount(adding)) || undefined;
  const key = JSON.stringify([scopes, accountName]);
  if (key === configured) return;
  configured = key;
  // the web client id is only needed for an id token; the calendar and Drive work with the Android client alone
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined;
  GoogleSignin.configure({ scopes, ...(accountName ? { accountName } : {}), ...(webClientId ? { webClientId } : {}) });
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

/** Google's sign-in screen, for one feature. Returns the account and everything it allows. */
export async function signInFor(feature: Feature): Promise<{ account: string; scopes: string[] }> {
  const [needed] = SCOPES[feature];
  try {
    configure(feature);
    const { GoogleSignin, isSuccessResponse } = lib();
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const r = await GoogleSignin.signIn();
    if (!isSuccessResponse(r)) throw new CalError("cancelled");
    let scopes = r.data.scopes ?? [];
    // Google lets the user untick permissions: ask once more for the one this can't do without
    if (!scopes.includes(needed)) {
      const again = await GoogleSignin.addScopes({ scopes: [needed] });
      scopes = again && isSuccessResponse(again) ? again.data.scopes : scopes;
      if (!scopes.includes(needed)) { await leave(feature); throw new CalError("noAccess"); }
    }
    return { account: r.data.user.email, scopes };
  } catch (e) { throw fromSignIn(e); }
}

/**
 * A feature stops using Google. The other one keeps its sign-in; when neither is left, HALO signs out. `revoke` also
 * gives back its access to the account. Only for when no backup is left there: the hidden folder belongs to that access,
 * and may be deleted with it. Another phone's backup counts too, and HALO can't see it from here, so it is never the default.
 */
export async function leave(feature: Feature, revoke = false): Promise<void> {
  const other = sharedAccount(feature);
  if (other) { configured = ""; return; }
  try {
    configure(feature);
    const { GoogleSignin } = lib();
    if (revoke) await GoogleSignin.revokeAccess().catch(() => {});
    await GoogleSignin.signOut().catch(() => {});
  } catch { /* no sign-in in this build */ }
  configured = "";
}

/** On app start: still signed in? (no screen) */
export async function resumeSignIn(): Promise<boolean> {
  try {
    configure();
    const { GoogleSignin } = lib();
    return GoogleSignin.hasPreviousSignIn() && (await GoogleSignin.signInSilently()).type === "success";
  } catch { return false; }
}

let asking: Promise<string> | null = null;
/** The access token. Calls at the same moment share one request: the library answers only one at a time. */
function token(feature: Feature, fresh: boolean): Promise<string> {
  if (asking && !fresh) return asking;
  const next = (asking ?? Promise.resolve("")).catch(() => "").then(async () => {
    const { GoogleSignin } = lib();
    try {
      if (!GoogleSignin.getCurrentUser()) {
        configure(feature);
        const r = await GoogleSignin.signInSilently();
        if (r.type !== "success") throw new CalError("signIn");
      }
      let t = await GoogleSignin.getTokens();
      if (fresh) { await GoogleSignin.clearCachedAccessToken(t.accessToken); t = await GoogleSignin.getTokens(); }
      return t.accessToken;
    } catch (e) { throw fromSignIn(e); }
  });
  asking = next;
  const over = () => { if (asking === next) asking = null; };
  next.then(over, over);
  return next;
}

/** One call to a Google API. A stale token is renewed once; when Google asks to slow down, it waits and tries twice more. */
export async function googleCall<T>(feature: Feature, url: string, init: RequestInit = {}, timeoutMs = 20_000, tries = 0, fresh = false): Promise<T> {
  const tok = await token(feature, fresh);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: ctl.signal, headers: { "Content-Type": "application/json", ...(init.headers ?? {}), Authorization: `Bearer ${tok}` } });
    } catch { throw new CalError("offline"); }
    if (res.ok) {
      if (res.status === 204) return undefined as T;
      // the connection can also break half-way through the answer
      const text = await res.text().catch(() => { throw new CalError("offline"); });
      try { return JSON.parse(text) as T; } catch { throw new CalError("other", "Google's answer could not be read"); }
    }
    let reason = "";
    try { reason = ((await res.json()) as { error?: { errors?: { reason?: string }[] } }).error?.errors?.[0]?.reason ?? ""; } catch { /* no body */ }
    if (res.status === 401 && !fresh) return await googleCall<T>(feature, url, init, timeoutMs, tries, true);
    if (res.status === 401) throw new CalError("signIn");
    if (reason === "storageQuotaExceeded") throw new CalError("full");
    if (reason === "accessNotConfigured") throw new CalError("notSetUp", "This API is not turned on in the Google Cloud project");
    const slow = res.status === 429 || (res.status === 403 && /rateLimit|quota/i.test(reason)) || res.status >= 500;
    if (slow && tries < 2) { await new Promise((r) => setTimeout(r, 1000 * 2 ** tries)); return await googleCall<T>(feature, url, init, timeoutMs, tries + 1, fresh); }
    if (slow) throw new CalError(res.status >= 500 ? "offline" : "busy");
    if (res.status === 403) throw new CalError("noAccess", reason);
    if (res.status === 404 || res.status === 410) throw new CalError("gone");
    throw new CalError("other", `${res.status} ${reason}`);
  } finally { clearTimeout(timer); }
}

/** Forget which account was picked, so the next sign-in asks again. HALO's access stays as it is. */
export async function signOutOnly(): Promise<void> {
  try { configure("backup"); await lib().GoogleSignin.signOut(); } catch { /* nobody was signed in */ }
  configured = "";
}
