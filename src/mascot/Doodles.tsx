import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import type { Mood } from "./art";
import { doodleAt, picksFor, TURN, type Pick } from "./doodleArt";

const APath = Animated.createAnimatedComponent(Path);

/**
 * The pen marks that pop up beside HALO's head. While he listens or works something out they keep coming, in a random
 * order; otherwise each new thing he `says` gets one mark, once (going back to an earlier line doesn't repeat it).
 * With reduced motion one still mark shows while he is busy, and nothing else.
 */
export function Doodles({ mood, says, size, color }: { mood: Mood; says: string; size: number; color: string }) {
  const reduced = useReducedMotion();
  const busy = mood === "listening" || mood === "thinking";
  const cue = busy ? mood : `${mood}: ${says}`;
  const t = useSharedValue(0);
  const picks = useSharedValue<Pick[]>([]);
  const told = useRef(new Set<string>());
  useEffect(() => {
    const fresh = busy || !told.current.has(cue);
    // after he was busy, whatever he says next is news again
    if (busy) told.current.clear(); else told.current.add(cue);
    cancelAnimation(t);
    picks.set(fresh && (busy || !reduced) ? picksFor(mood, busy ? 21 : 1) : []);
    if (!fresh) return;
    if (reduced) { t.set(TURN / 2); return; }
    const last = busy ? 3600 : TURN;   // seconds
    t.set(0);
    t.set(withTiming(last - 0.001, { duration: last * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue, reduced]);
  const mark = useAnimatedProps(() => { const m = doodleAt(picks.get(), t.get()); return { d: m.d, fillOpacity: m.o }; });
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.at, { left: -size * 0.54, top: -size * 0.46 }]}>
      <Svg width={size} height={size} viewBox="-60 -60 120 120"><APath animatedProps={mark} fill={color} /></Svg>
    </View>
  );
}

const s = StyleSheet.create({ at: { position: "absolute" } });
