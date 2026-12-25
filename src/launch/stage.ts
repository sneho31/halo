import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import { makeMutable } from "react-native-reanimated";
import { FIRST, SLIDE, type Spot } from "./scenes";

export { FIRST, SLIDE, type Spot };

/*
  What the launch animations share with the screens under them.
  The numbers that move every frame are shared values (read on the UI thread); the rest is plain state with a hook.
*/

export const stage = {
  /** 1 while the first launch's flying HALO covers his landing spot (the real one waits, hidden); 0 once he has landed */
  cover: makeMutable(0),
  /** the opening's clock: below 0 still waiting, SLIDE and up done. Today's header and sheet and the tab bar follow it */
  slide: makeMutable(SLIDE),
  /** how far below its place Today's sheet starts, in points */
  drop: makeMutable(0),
  /** the first launch's clock: the welcome text comes in with it (FIRST: done) */
  intro: makeMutable(FIRST),
};

/** the splash screen's colour, as the phone draws it (it follows the phone's dark setting) */
export const splashColor = () => (Appearance.getColorScheme() === "dark" ? "#12302F" : "#12393E");

type Measure<T> = (done: (v: T | null) => void) => void;

let spot: Measure<Spot> | null = null;
let sheet: Measure<number> | null = null;
let state = { launching: false, intro: false };
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());

/** The welcome HALO, where the first launch lands, offers a way to measure itself. Returns the way to take it back. */
export function offerSpot(measure: Measure<Spot>): () => void {
  spot = measure;
  return () => { if (spot === measure) spot = null; };
}
export function measureSpot(done: (s: Spot | null) => void) {
  if (!spot) { done(null); return; }
  spot(done);
}
/** Today's sheet offers its top edge (on the screen), so the opening can slide it up from below. */
export function offerSheet(measure: Measure<number>): () => void {
  sheet = measure;
  return () => { if (sheet === measure) sheet = null; };
}
export function measureSheet(done: (y: number | null) => void) {
  if (!sheet) { done(null); return; }
  sheet(done);
}

export function setLaunch(next: Partial<typeof state>) { state = { ...state, ...next }; ping(); }
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** true while a launch animation is on screen: the HALOs under it wait, and his bubble holds its message */
export function useLaunching(): boolean { return useSyncExternalStore(subscribe, () => state.launching); }
/** true when the first launch played: the welcome screen picks up where it ended */
export function useIntroPlayed(): boolean { return useSyncExternalStore(subscribe, () => state.intro); }
