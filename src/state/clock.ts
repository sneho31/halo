/*
  The app's one source of "now". Planning and every screen read the time from here, never from the phone directly.
  Demo tools can move this clock (time travel) without touching the phone's clock; database timestamps stay real.
*/
let offset = 0;

/** The app's current time (epoch ms): the phone's time plus any demo shift. */
export function appNow(): number {
  return Date.now() + offset;
}

/** Move the app clock so it reads `ms` now; null goes back to the real time. */
export function travelTo(ms: number | null): void {
  offset = ms == null ? 0 : ms - Date.now();
}

/** How far the app clock is from the real time, in ms (0 = real time). */
export function clockOffset(): number {
  return offset;
}

export function setClockOffset(ms: number): void {
  offset = ms;
}
