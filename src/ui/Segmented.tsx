import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { feel } from "./feel";
import { SNAP, snap } from "./motion";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH, type } from "./theme";

/**
 * A segmented control with a sliding thumb (all segmented controls in HALO slide).
 * The thumb starts in place and moves snappily to a new option, never past its track.
 */
export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const i = Math.max(0, options.findIndex((o) => o.id === value));
  const seg = w / options.length;
  const x = useSharedValue(0);
  const placed = useRef(false);
  const target = useRef(-1);   // where the thumb is already heading, so a move is never restarted mid-way
  useEffect(() => {
    if (!seg) return;
    const to = i * seg;
    // the first time the control has a size, put the thumb in place without sliding in from the edge
    if (!placed.current) { x.value = to; placed.current = true; }
    else if (target.current !== to) x.value = snap(to);
    target.current = to;
  }, [i, seg, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // the thumb moves the instant it's tapped; the change itself (saving, re-planning) runs once the slide has landed,
  // so slow work can never stall or skip the motion
  const pick = (id: T, idx: number) => {
    if (id === value) return;
    feel("light");
    if (seg) { target.current = idx * seg; x.value = snap(idx * seg); }
    setTimeout(() => onChange(id), SNAP.duration);
  };
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={(e) => setW(e.nativeEvent.layout.width - 8)}
      style={[s.wrap, { backgroundColor: c.surfaceSunk }]}
    >
      {/* dark themes have no shadows, and the thumb's fill is close to the track's: an outline of at least 3:1 marks the choice (found on the S22, 9 Dec) */}
      {w > 0 && <Animated.View testID={`seg-thumb-${label}`} style={[s.thumb, { width: seg, backgroundColor: c.flat ? c.surfaceTint : c.surface, borderColor: c.flat ? c.lineStrong : c.line, borderWidth: c.flat ? 1.5 : StyleSheet.hairlineWidth }, thumb]} />}
      {options.map((o, idx) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => pick(o.id, idx)} hitSlop={{ top: 4, bottom: 4 }} style={s.opt}>
            <Text style={[type.small, { color: on ? c.ink : c.ink2, fontFamily: on ? "PlusJakartaSans_700Bold" : type.small.fontFamily }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: "row", borderRadius: radius.full, padding: 4, minHeight: TOUCH, overflow: "hidden" },
  thumb: { position: "absolute", top: 4, bottom: 4, left: 4, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth },
  opt: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: TOUCH - 8 },
});
