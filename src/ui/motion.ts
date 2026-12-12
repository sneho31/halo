/*
  One motion style for the whole app: quick with a light bounce.
  A firm spring settles fast with one small overshoot (about 5% of the distance) instead of a long wobble.
  (The first springs were looser: about 12% overshoot and slow to settle, which felt "liquidy".)
  It follows the phone's "reduce motion" setting automatically.
*/
import { ReduceMotion, withSpring } from "react-native-reanimated";

/**
 * energyThreshold: stop when less than about 1% of the distance is left. The default keeps running for twice as
 * long with nothing to see, and every frame of it costs a full layout commit.
 */
/** Damping ratio ≈ 0.7: one small overshoot, settled in about 0.2 s. */
export const SNAP = { stiffness: 380, damping: 27, mass: 1, energyThreshold: 1e-4, reduceMotion: ReduceMotion.System, duration: 180 } as const;

/** Animate a value to `to` with the app's motion. Use inside Reanimated worklets and styles. */
export function snap(to: number) {
  "worklet";
  return withSpring(to, { stiffness: SNAP.stiffness, damping: SNAP.damping, mass: SNAP.mass, energyThreshold: SNAP.energyThreshold, reduceMotion: SNAP.reduceMotion });
}
