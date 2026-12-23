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
  setWidgets?(json: string): void;
  closeQuickAdd?(): void;
  startDownload?(json: string): boolean;
  lookDownload?(name: string): DownloadLook;
  dropDownload?(name: string): void;
}

/** How the AI model's download in the background is doing (ModelDownload.kt). */
export interface DownloadLook {
  state: "none" | "waiting" | "running" | "failed";
  /** bytes so far; they are kept when it stops */
  got?: number;
  /** waiting: what for ("turn" = it is about to start). failed: why. */
  why?: "wifi" | "network" | "turn" | "space" | "stopped" | null;
  /** the connection in use may cost money: mobile data, or someone's hotspot */
  metered?: boolean;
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

/** Whether this build has the home-screen widgets (Now, Now and next, and Quick add). */
export const widgetsSupported = typeof native?.setWidgets === "function";

/** Hand the widgets a new picture of the day (a WidgetSnapshot, src/state/widgets.ts); they redraw at once. */
export function setWidgets(snapshot: object): void {
  try { native?.setWidgets?.(JSON.stringify(snapshot)); } catch (e) { console.warn("Widgets could not be updated", e); }
}

/**
 * Fetch the AI model in the background, or go on where it stopped: it keeps going with HALO closed and shows its progress
 * in a notification. False: this build or this phone can't, so HALO has to fetch it itself.
 */
export function startDownload(job: object): boolean {
  try { return native?.startDownload?.(JSON.stringify(job)) ?? false; } catch (e) { console.warn("The phone could not start the download", e); return false; }
}

/** How far that download is. */
export function lookDownload(name: string): DownloadLook {
  try { return native?.lookDownload?.(name) ?? { state: "none" }; } catch { return { state: "none" }; }
}

/** Cancel the download, or delete the model. */
export function dropDownload(name: string): void {
  try { native?.dropDownload?.(name); } catch { /* nothing there */ }
}

/** Close the add sheet the Quick add widget opened (back to the home screen). */
export function closeQuickAdd(): void {
  try { native?.closeQuickAdd?.(); } catch { /* not open */ }
}
