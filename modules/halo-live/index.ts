/*
  The focus pill on Android (a Live Update): HALO's outline filling with water in the status bar, and a card with
  the session's bar when pulled down. The native side (android/) draws the pictures, posts the notification and
  keeps it up to date about once a minute, also while HALO is closed. On the web, iOS and in tests it does nothing.
*/
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

interface HaloLiveNative {
  show(json: string): void;
  hide(): void;
}

const native: HaloLiveNative | null = Platform.OS === "android" ? requireOptionalNativeModule<HaloLiveNative>("HaloLive") : null;

/** Whether this build has the focus pill (Android, and a build made after it was added). */
export const liveSupported = native != null;

/** Show or replace the pill. `payload` is a LivePayload (src/state/live.ts). */
export function showLive(payload: object): void {
  try { native?.show(JSON.stringify(payload)); } catch (e) { console.warn("Focus pill could not be shown", e); }
}

/** Take the pill away, with its updates. */
export function hideLive(): void {
  try { native?.hide(); } catch { /* nothing to hide */ }
}
