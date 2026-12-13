import { liveRedirect } from "../state/live";

/** Links that open HALO from outside. The focus pill's buttons (halo://focus?act=pause) become the focus screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return liveRedirect(path);
  } catch {
    return path;
  }
}
