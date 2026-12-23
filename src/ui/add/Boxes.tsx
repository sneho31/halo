import { Check, Sparkles } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import type { Part } from "../../ai/sentence";
import * as copy from "../../copy";
import { snap } from "../motion";
import { SignalLoader } from "../SignalLoader";
import { useTheme } from "../ThemeProvider";
import { radius } from "../theme";

/** `ok`: known. `guess`: HALO's own. `ask`: the one he is asking about now. `empty`: still to come. */
export interface Box {
  part: Part; name: string; state: "ok" | "guess" | "ask" | "empty";
  value?: string;
  /** the small line: over a value in place of the name, or under the name of a box he asks about */
  note?: string;
  /** who filled it in: a tick for the user's words, sparkles for the AI on the phone, bars while that one is reading */
  by?: "you" | "ai" | "reading";
}

const step = (to: number, duration: number) => withTiming(to, { duration, reduceMotion: ReduceMotion.System });

/** What, by when, how long: each fills in from the sentence, and tapping one opens its answers. The name is never cut. */
export function Boxes({ boxes, fixed, open, nudge, onPress }: {
  boxes: Box[]; /** a fixed time: what, when, its hours */ fixed?: boolean; open: Part | null;
  /** a box to shake a little, and how often that was asked */ nudge: { part: Part; n: number } | null; onPress: (part: Part) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  // a name that needs more than three lines beside the others gets a line of its own above them
  const long = (boxes[0].value?.length ?? 0) * fontScale > (width / 360) * 38;
  return (
    <View style={s.row}>
      {boxes.map((b, i) => (
        <OneBox key={b.part} b={b} size={long && i === 0 ? { flexBasis: "100%" } : { flex: (fixed ? FIXED : TASK)[i] }} open={open === b.part} nudged={nudge?.part === b.part ? nudge.n : 0} onPress={() => onPress(b.part)} />
      ))}
    </View>
  );
}

function OneBox({ b, size, open, nudged, onPress }: { b: Box; size: ViewStyle; open: boolean; nudged: number; onPress: () => void }) {
  const { c } = useTheme();
  const pop = useSharedValue(1), x = useSharedValue(0);
  // it pops a little when it fills in
  const was = useRef(b.state);
  useEffect(() => {
    if (b.state === "ok" && was.current !== "ok") { pop.set(0.94); pop.set(snap(1)); }
    was.current = b.state;
  }, [b.state, pop]);
  useEffect(() => {
    if (nudged) x.set(withSequence(step(-5, 90), step(4, 130), step(-2, 90), step(0, 50)));
  }, [nudged, x]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { scale: pop.get() }] }));

  const look = {
    ok: { bg: c.primarySoft, line: "transparent", small: c.onPrimarySoft, big: c.onPrimarySoft },
    guess: { bg: c.surfaceSunk, line: c.lineStrong, small: c.ink2, big: c.ink },
    ask: { bg: c.accentSoft, line: c.accentStrong, small: c.onAccentSoft, big: c.onAccentSoft },
    empty: { bg: "transparent", line: c.lineStrong, small: c.ink2, big: c.ink },
  }[b.state];
  const dashed = b.state === "guess" || b.state === "empty";
  const Icon = b.by === "ai" ? Sparkles : Check;
  return (
    <Animated.View style={[size, move]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={copy.addAsk.boxLabel(b.name, b.value, b.state === "guess", b.note)} onPress={onPress}
        style={({ pressed }) => [s.box, !b.value && s.prompt, { backgroundColor: look.bg, borderColor: open ? c.primary : look.line, borderStyle: dashed && !open ? "dashed" : "solid" }, pressed && { opacity: 0.8 }]}>
        {b.value ? (
          <>
            <View style={s.head}>
              {b.by === "reading" ? <SignalLoader size={13} color={look.small} /> : b.state === "ok" && <Icon size={12} color={look.small} strokeWidth={b.by === "ai" ? 2.4 : 3.4} />}
              <Text numberOfLines={1} style={[s.small, { color: look.small }]}>{b.note ?? b.name}</Text>
            </View>
            {/* a name takes the lines it needs; a day or a time stays on one, and gets smaller with large text */}
            {b.part === "what" ? <Text style={[s.big, { color: look.big }]}>{b.value}</Text>
              : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.big, { color: look.big }]}>{b.value}</Text>}
          </>
        ) : (
          <>
            <Text numberOfLines={1} style={[s.big, { color: look.big }]}>{b.name}?</Text>
            {b.note && <Text numberOfLines={1} style={[s.small, { color: look.small }]}>{b.note}</Text>}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** Measured on a 360 dp screen, so "Wed 30 Dec", "No deadline" and "18:00 – 19:00" fit whole; the name gets the rest. */
const TASK = [1.2, 1, 0.92], FIXED = [1.28, 1, 1.26];
const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  box: { flexGrow: 1, minHeight: 58, gap: 2, paddingHorizontal: 7, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1.5 },
  prompt: { justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 4 },
  small: { flexShrink: 1, fontSize: 12, lineHeight: 17, fontFamily: "PlusJakartaSans_600SemiBold" },
  big: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
});
