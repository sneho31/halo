/*
  The task widgets open HALO with a link: halo://widget?act=focus&s=SESSION (start focus on it), act=done (mark it
  done) or act=checkin (how did today go?). The link becomes Today; the action waits here until HALO is ready, like the
  focus pill's.
*/
export type WidgetAct = { act: "focus" | "done"; session: string } | { act: "checkin" };

let pending: WidgetAct | null = null;
let listener: (() => void) | null = null;

/** A widget link becomes Today, with its action kept for HALO; any other link passes through unchanged. */
export function widgetRedirect(path: string): string {
  const m = /(?:^|\/)widget\?(.*)$/.exec(path);
  if (!m) return path;
  // read by hand: React Native's URLSearchParams can't .get()
  const q = Object.fromEntries(m[1].split("&").map((kv) => { const i = kv.indexOf("="); return i < 0 ? [kv, ""] : [kv.slice(0, i), decodeURIComponent(kv.slice(i + 1))]; }));
  const act = q.act, session = q.s;
  const next: WidgetAct | null = act === "checkin" ? { act } : (act === "focus" || act === "done") && session ? { act, session } : null;
  if (next) {
    pending = next;
    listener?.();
  }
  return "/today";
}

/** The widget action that hasn't been done yet (once). */
export function takeWidgetAct(): WidgetAct | null {
  const a = pending;
  pending = null;
  return a;
}

/** Called when an action arrives while HALO is already running. */
export function onWidgetAct(cb: (() => void) | null): void {
  listener = cb;
}
