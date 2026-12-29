/* The web preview has no Google sign-in: backups there go to a pretend Drive in this browser. */
import { demoDrive } from "./demo";

const KEY = "halo-demo-drive";
export const drive = demoDrive({
  read: () => globalThis.localStorage?.getItem(KEY) ?? null,
  write: (v) => globalThis.localStorage?.setItem(KEY, v),
});
