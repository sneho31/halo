import { useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, type StyleProp, type TextLayoutEvent, type TextStyle } from "react-native";
import { usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import * as copy from "../../copy";
import { getDb } from "../../db/client";
import { getMeta, setMeta } from "../../db/repo";
import { useTheme } from "../ThemeProvider";

/** How often HALO says what the grey words are for, unless they were tapped before that. */
const TIMES = 3;

/** Does he still say it? `seen` counts one more time, `done` ends it. */
export function useGreyTip() {
  const [before] = useState(() => Number(getMeta(getDb(), "greyTip") ?? 0));
  const [done, setDone] = useState(false);
  const save = (n: number) => setMeta(getDb(), "greyTip", String(n));
  return { on: before < TIMES && !done, seen: () => save(before + 1), done: () => { if (before < TIMES && !done) { save(TIMES); setDone(true); } } };
}

/** A swipe to the right anywhere on the field adds the grey words. They follow the finger a little; a short swipe lets them back. */
export function useSwipeToTake(on: boolean, take: () => void) {
  const pull = useSharedValue(0);
  const gesture = usePanGesture({
    enabled: on,
    activeOffsetX: 14, failOffsetX: -10, failOffsetY: [-12, 12],   // scrolling, and moving the cursor back, are never caught
    onUpdate: (e) => { "worklet"; pull.value = Math.min(18, Math.max(0, e.translationX) / 4); },
    onDeactivate: (e) => {
      "worklet";
      const far = !e.canceled && (e.translationX > 48 || (e.translationX > 20 && e.velocityX > 500));
      pull.value = withSpring(0, { duration: 300, dampingRatio: 1, reduceMotion: ReduceMotion.System });
      if (far) scheduleOnRN(take);
    },
  });
  return { gesture, pull };
}

/**
 * What HALO would write next, in grey right behind the typed words, and an arrow: a swipe or a tap writes it. The
 * sentence is drawn here once more, unseen, so the grey words begin exactly where it ends and move to the next line with it.
 */
export function GreyWords({ words, typed, style, pull, onTake, onHeight }: {
  words: string; /** the sentence as the field draws it, unseen */ typed: ReactNode; /** the field's own text style */ style: StyleProp<TextStyle>;
  /** how far a swipe has them */ pull: SharedValue<number>; onTake: () => void; /** the room the sentence needs with these words */ onHeight: (h: number) => void;
}) {
  const { c } = useTheme();
  const along = useAnimatedStyle(() => ({ transform: [{ translateX: pull.value }] }));
  const [last, setLast] = useState<TextLayoutEvent["nativeEvent"]["lines"][number]>();
  const web = Platform.OS === "web";
  // they stay together on one line, with their arrow; only the space in front of them may break
  const at = words.search(/\s/) + 1, whole = words.slice(0, at) + words.slice(at).replace(/ /g, "\u00a0") + "\u00a0";
  // the words' share of the last line: that is where a finger can be
  const share = last ? Math.min(1, (whole.length + ARROW.length) / Math.max(1, last.text.length)) : 0;
  return (
    <>
      <Animated.View entering={FadeIn.duration(140)} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={s.over}>
        <Animated.View style={along}>
          <Text testID="grey-words" textBreakStrategy="simple" onLayout={(e) => onHeight(e.nativeEvent.layout.height)} onTextLayout={(e) => setLast(e.nativeEvent.lines.at(-1))} style={style}>
            {typed}
            <Text onPress={web ? onTake : undefined} style={[{ color: c.ink3 }, web && ({ pointerEvents: "auto" } as object)]}>{whole}</Text>
            <Text style={{ color: c.primary, fontFamily: "PlusJakartaSans_700Bold" }}>{ARROW}</Text>
          </Text>
        </Animated.View>
      </Animated.View>
      {last && (
        <Pressable accessibilityRole="button" accessibilityLabel={copy.addAsk.addWords(words.replace(/^[\s,]+/, ""))} onPress={onTake} hitSlop={4}
          style={{ position: "absolute", left: PAD.x + last.x + last.width * (1 - share) - 6, top: PAD.y + last.y - 8, width: last.width * share + 12, height: last.height + 16 }} />
      )}
    </>
  );
}

const ARROW = "\u2192";
/** The room around the field's text, and right of it for the microphone: the grey words need the same to line up. */
export const PAD = { x: 14, y: 12, mic: 54 };
const s = StyleSheet.create({ over: { position: "absolute", left: 0, right: PAD.mic, top: 0 } });
