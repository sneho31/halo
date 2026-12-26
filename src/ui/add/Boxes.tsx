import { Check, Sparkles } from "lucide-react-native";
import { useEffect, useRef, type ComponentRef, type RefObject } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import type { Part } from "../../ai/sentence";
import * as copy from "../../copy";
import { snap } from "../motion";
import { SignalLoader } from "../SignalLoader";
import { useTheme } from "../ThemeProvider";
import { radius } from "../theme";
import { typingColors } from "../typing";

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

/** The name while it is typed in its own box. */
export interface Naming { value: string; onChange: (name: string) => void; onDone: () => void }

/** What, by when, how long: each fills in from the sentence, and tapping one opens its answers. The name is never cut. */
export function Boxes({ boxes, fixed, open, nudge, naming, nameInput, onPress }: {
  boxes: Box[]; /** a fixed time: what, when, its hours */ fixed?: boolean; open: Part | null;
  /** a box to shake a little, and how often that was asked */ nudge: { part: Part; n: number } | null; naming: Naming | null; nameInput: RefObject<ComponentRef<typeof TextInput> | null>; onPress: (part: Part) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const share = fixed ? FIXED : TASK;
  const box = (i: 0 | 1 | 2) => {
    const b = boxes[i];
    return <OneBox key={b.part} b={b} flex={share[i]} open={open === b.part} nudged={nudge?.part === b.part ? nudge.n : 0} naming={i === 0 ? naming : null} nameInput={nameInput} onPress={() => onPress(b.part)} />;
  };
  // a name that needs more than three lines beside the others gets a line of its own above them. Only the direction
  // changes: Android gets the heights of a row that wraps wrong, and a box that moved would lose the keyboard
  const long = (boxes[0].value?.length ?? 0) * fontScale > (width / 360) * 38;
  return (
    <View style={[s.boxes, { flexDirection: long ? "column" : "row" }]}>
      {box(0)}
      <View style={[s.row, { flex: share[1] + share[2] + GAP }]}>{box(1)}{box(2)}</View>
    </View>
  );
}

function OneBox({ b, flex, open, nudged, naming, nameInput, onPress }: { b: Box; flex: number; open: boolean; nudged: number; naming: Naming | null; nameInput: RefObject<ComponentRef<typeof TextInput> | null>; onPress: () => void }) {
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
  if (naming) return (
    <Animated.View style={[{ flex }, move]}>
      <View style={[s.box, { backgroundColor: c.surface, borderColor: c.primary }]}>
        <Text numberOfLines={1} style={[s.small, { color: c.ink2 }]}>{b.name}</Text>
        <TextInput ref={nameInput} autoFocus multiline submitBehavior="blurAndSubmit" returnKeyType="done" accessibilityLabel={copy.addAsk.editName} {...typingColors(c)}
          value={naming.value} onChangeText={(t) => naming.onChange(t.replace(/\n/g, " "))} onBlur={naming.onDone}
          style={[s.big, s.name, { color: c.ink }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]} />
      </View>
    </Animated.View>
  );
  return (
    <Animated.View style={[{ flex }, move]}>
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
const TASK = [1.2, 1, 0.92], FIXED = [1.28, 1, 1.26], GAP = 0.06;   // GAP: the space between the second and the third
const s = StyleSheet.create({
  boxes: { gap: 6, marginTop: 12 },
  row: { flexDirection: "row", gap: 6 },
  box: { flexGrow: 1, minHeight: 58, gap: 2, paddingHorizontal: 7, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1.5 },
  prompt: { justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 4 },
  small: { flexShrink: 1, fontSize: 12, lineHeight: 17, fontFamily: "PlusJakartaSans_600SemiBold" },
  name: { padding: 0 },
  big: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
});
