import { liveRedirect } from "../state/live";
import { widgetRedirect } from "../state/widgetLink";

/**
 * Links that open HALO from outside. The focus pill's buttons (halo://focus?act=pause) become the focus screen; the
 * task widgets' (halo://widget?act=focus&s=...) become Today, and HALO then does what was tapped.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return widgetRedirect(liveRedirect(path));
  } catch {
    return path;
  }
}
