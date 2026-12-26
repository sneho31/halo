import { LinearGradient } from "expo-linear-gradient";
import { ChevronDown } from "lucide-react-native";
import { useEffect, useId, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation, ReduceMotion, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { fmtClock, fmtDur, fmtEnd, fmtShort, isClock12 } from "../engine/time";
import { feel } from "./feel";
import { DAY, digitsOf, landing, nearestTurn, PX, tickPath, wrapDay } from "./scrub";
import { useTheme } from "./ThemeProvider";
import { TimeInput } from "./TimeInput";
import { allowed, type How } from "./timeText";
import { radius } from "./theme";

/*
  A time over a ruler: drag the ruler under the centre mark, or throw it and it coasts to the nearest step.
  Written for React Native after Bencho's "Time scrubber" (bencho.dev, MIT): its interaction and spring numbers are kept.

  One spring for the throw and the snap: the landing is decided on release, and one spring carries the ruler there with
  the hand's own speed, so there is no seam between gliding and snapping. Everything that moves runs on the UI thread
  (the ticks are one path, the digits are four strips), so a busy app never makes it stutter.
*/
const AnimatedPath = Animated.createAnimatedComponent(Path);
const CELL = 45;   // each digit has room above and below it, so it arrives through the fade rather than past an edge
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
// near-critical: glides in and lands with a hint of give (Bencho's 0.022 and 0.26 per frame, as per-second values)
const SPRING = { stiffness: 79, damping: 15.6, mass: 1, energyThreshold: 1e-4, reduceMotion: ReduceMotion.System } as const;

function Digit({ value, hideZero, gone, color }: { value: SharedValue<number>; hideZero?: boolean; /** 0 = take no room */ gone?: SharedValue<number>; color: string }) {
  const roll = useAnimatedStyle(() => ({ transform: [{ translateY: withTiming(-value.value * CELL, { duration: 180, reduceMotion: ReduceMotion.System }) }] }));
  const box = useAnimatedStyle(() => ({ width: (hideZero && value.value === 0) || (gone && gone.value === 0) ? 0 : 19 }));
  return (
    <Animated.View style={[s.digit, box]}>
      <Animated.View style={roll}>{DIGITS.map((n) => <Text key={n} maxFontSizeMultiplier={1} style={[s.num, { color }]}>{n}</Text>)}</Animated.View>
    </Animated.View>
  );
}

/**
 * Minutes of the day in, minutes of the day out (on release). `settle` may correct a landing, e.g. to a time that is allowed.
 * With `max`, it measures a length of time instead: 0 to max minutes, read as hours and minutes, no wrapping at midnight.
 */
export function TimeScrubber({ label, value: given, onChange: report, onMove, settle, step = 15, ground, max, percent, compact }: {
  label: string; value: number; onChange: (m: number) => void; settle?: (m: number) => number; step?: number; ground?: string; max?: number;
  /** each step a finger drags it over, before it lets go */ onMove?: (m: number) => void;
  /** 0–100 %, in 5 % steps (inside, 1 % is 3 units, so the ruler's 15-unit steps and 60-unit labels fit) */ percent?: boolean;
  /** the ruler only: the value is shown by the caller */ compact?: boolean;
}) {
  const k = percent ? 3 : 1;
  const value = given * k;
  const onChange = (m: number) => report(percent ? Math.round(m / k) : m);
  const span = max != null || !!percent;
  const hi = percent ? 300 : max ?? 0;
  const { c } = useTheme();
  const bg = ground ?? c.surface;
  const h12 = isClock12();
  const [w, setW] = useState(0);
  const pos = useSharedValue(value);
  const from = useSharedValue(value);
  const touched = useSharedValue(false);
  const dragged = useSharedValue(false);
  const lastMove = useSharedValue(0);
  const target = useRef(value);
  const [landed, setLanded] = useState(0);

  // the time changed from outside, or a landing was corrected or refused: go there by the shortest way round
  useEffect(() => {
    if (span ? target.current === value : wrapDay(target.current) === wrapDay(value)) return;
    target.current = span ? value : nearestTurn(target.current, value);
    pos.value = withSpring(target.current, SPRING);
  }, [value, pos, landed, span]);

  const land = (to0: number) => {
    const to = span ? Math.min(hi, Math.max(0, to0)) : to0;
    if (to !== to0) pos.value = withSpring(to, SPRING);
    const m = span ? to : wrapDay(to);
    const ok = settle ? settle(m) : m;
    target.current = to;
    if (ok !== m) { target.current = span ? ok : nearestTurn(to, ok); pos.value = withSpring(target.current, SPRING); }
    onChange(ok);
    setLanded((n) => n + 1);
  };
  const bump = (dir: 1 | -1) => {
    const to = (dir > 0 ? Math.floor(target.current / step) + 1 : Math.ceil(target.current / step) - 1) * step;
    pos.value = withSpring(to, SPRING);
    land(to);
  };

  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],   // scrolling the page past it is never caught
    onActivate: () => { "worklet"; cancelAnimation(pos); from.value = pos.value; touched.value = true; dragged.value = true; },
    // left is later: the ruler moves under a fixed mark
    onUpdate: (e) => {
      "worklet";
      const p = from.value - e.translationX / PX;
      // a duration stops at its ends, with a little give
      pos.value = span ? (p < 0 ? p / 4 : p > hi ? hi + (p - hi) / 4 : p) : p;
      lastMove.value = Date.now();
    },
    onDeactivate: (e) => {
      "worklet";
      dragged.value = false;
      // a hand that stopped before letting go threw nothing
      const v = Date.now() - lastMove.value > 80 ? 0 : -e.velocityX / PX;
      const to0 = landing(pos.value, v, step);
      const to = span ? Math.min(hi, Math.max(0, to0)) : to0;
      // the landing already includes the throw, so the spring starts with only part of the hand's speed
      const cap = Math.min(840, Math.max(-840, v));
      pos.value = withSpring(to, { ...SPRING, velocity: cap * 0.6 });
      scheduleOnRN(land, to);
    },
  });
  // a tap beside the mark moves one step, so dragging is never the only way
  const tap = useTapGesture({
    onDeactivate: (e) => {
      "worklet";
      if (e.canceled || Math.abs(e.x - w / 2) < 12) return;
      touched.value = true;
      scheduleOnRN(bump, e.x > w / 2 ? 1 : -1);
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  // a light tick for every step crossed, a firmer one on the hour; only when a hand moved it
  const crossed = (k: number, held: boolean) => { feel((k * step) % 60 === 0 ? "hour" : "tick"); if (held) onMove?.(span ? k * step : wrapDay(k * step)); };
  useAnimatedReaction(() => Math.round(pos.value / step), (k, prev) => {
    if (prev !== null && k !== prev && touched.value) scheduleOnRN(crossed, k, dragged.value);
  });

  const shown = useDerivedValue(() => (span ? Math.min(hi, Math.max(0, pos.value)) : pos.value));
  const d0 = useDerivedValue(() => digitsOf(shown.value, h12 && !span)[0]);
  const d1 = useDerivedValue(() => digitsOf(shown.value, h12 && !span)[1]);
  const d2 = useDerivedValue(() => digitsOf(shown.value, h12 && !span)[2]);
  const d3 = useDerivedValue(() => digitsOf(shown.value, h12 && !span)[3]);
  const pm = useDerivedValue(() => digitsOf(shown.value, h12 && !span)[4]);
  const pct = useDerivedValue(() => Math.round(shown.value / 3));
  const p0 = useDerivedValue(() => Math.floor(pct.value / 100));
  const p1 = useDerivedValue(() => Math.floor(pct.value / 10) % 10);
  const p2 = useDerivedValue(() => pct.value % 10);
  const p1Hidden = useDerivedValue((): number => (pct.value < 10 ? 0 : 1));
  const amStyle = useAnimatedStyle(() => ({ opacity: pm.value ? 0 : 1 }));
  const pmStyle = useAnimatedStyle(() => ({ opacity: pm.value ? 1 : 0 }));
  const ticks = useAnimatedProps(() => ({ d: span ? tickPath(pos.value, w || 1, 0, hi) : tickPath(pos.value, w || 1) }));
  // labels for one day and a bit either side; jumping a whole day at midnight is invisible because they repeat
  const strip = useAnimatedStyle(() => ({ transform: [{ translateX: w / 2 - (span ? pos.value : wrapDay(pos.value)) * PX }] }));
  const clear = bg + "00";

  return (
    <View
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: percent ? `${given}%` : span ? fmtDur(value) : fmtClock(value) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => bump(e.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      {compact ? null : percent ? (
        <View style={s.read}>
          <Digit value={p0} hideZero color={c.ink} /><Digit value={p1} hideZero={false} gone={p1Hidden} color={c.ink} /><Digit value={p2} color={c.ink} />
          <Text maxFontSizeMultiplier={1} style={[s.colon, { color: c.ink, marginLeft: 2 }]}>%</Text>
          <LinearGradient pointerEvents="none" colors={[bg, clear]} style={[s.fadeY, { top: 0 }]} />
          <LinearGradient pointerEvents="none" colors={[clear, bg]} style={[s.fadeY, { bottom: 0 }]} />
        </View>
      ) : (
      <View style={s.read}>
        <Digit value={d0} hideZero color={c.ink} /><Digit value={d1} color={c.ink} />
        <Text maxFontSizeMultiplier={1} style={[s.colon, { color: c.ink }]}>:</Text>
        <Digit value={d2} color={c.ink} /><Digit value={d3} color={c.ink} />
        {span && <Text maxFontSizeMultiplier={1} style={[s.unit, { color: c.ink2 }]}>{"h"}</Text>}
        {h12 && !span && <View style={s.mer}><Animated.Text maxFontSizeMultiplier={1} style={[s.merTxt, { color: c.ink2 }, amStyle]}>AM</Animated.Text><Animated.Text maxFontSizeMultiplier={1} style={[s.merTxt, s.merPm, { color: c.ink2 }, pmStyle]}>PM</Animated.Text></View>}
        <LinearGradient pointerEvents="none" colors={[bg, clear]} style={[s.fadeY, { top: 0 }]} />
        <LinearGradient pointerEvents="none" colors={[clear, bg]} style={[s.fadeY, { bottom: 0 }]} />
      </View>
      )}
      <GestureDetector gesture={gesture}>
        <View testID={`ruler-${label}`} collapsable={false} style={[s.ruler, compact && { marginTop: 0 }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && (
            <>
              <Svg width={w} height={36} style={StyleSheet.absoluteFill}><AnimatedPath animatedProps={ticks} stroke={c.ink} strokeWidth={2} strokeLinecap="round" fill="none" /></Svg>
              <Animated.View style={[s.strip, strip]}>
                {(span ? Array.from({ length: Math.floor(hi / 60) + 1 }, (_, i) => i) : Array.from({ length: 33 }, (_, i) => i - 4)).map((h) => (
                  <Text key={h} maxFontSizeMultiplier={1} numberOfLines={1} style={[s.hour, { color: c.ink2, left: h * 60 * PX - 30 }]}>
                    {percent ? `${h * 20}%` : span ? `${h} h` : fmtShort(wrapDay(h * 60))}
                  </Text>
                ))}
              </Animated.View>
              <LinearGradient pointerEvents="none" colors={[bg, clear]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.fadeX, { left: 0, width: w * 0.28 }]} />
              <LinearGradient pointerEvents="none" colors={[clear, bg]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.fadeX, { right: 0, width: w * 0.28 }]} />
              <View pointerEvents="none" style={[s.mark, { left: w / 2 - 1.5, backgroundColor: c.accentStrong }]} />
            </>
          )}
        </View>
      </GestureDetector>
    </View>
  );
}

/** A row with a time in a box, to type; tapping the rest of the row opens the scrubber underneath. */
export function TimeField({ label, value, open, onOpen, onChange, settle, ground, plain }: {
  label: string; value: number; open: boolean; onOpen: () => void; ground?: string; /** no card of its own (inside a settings card) */ plain?: boolean;
  /** typed in the box, to the minute, or dragged on the ruler, in quarters */ onChange: (m: number, how: How) => void; settle?: (m: number) => number;
}) {
  const { c } = useTheme();
  const id = useId();
  const bg = ground ?? c.surface;
  const toggle = () => { feel("light"); onOpen(); };
  return (
    <View style={[s.field, !plain && { backgroundColor: bg, borderColor: c.line, borderWidth: 1, paddingHorizontal: 16 }]}>
      <View style={s.fieldRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${fmtEnd(value)}`} accessibilityState={{ expanded: open }} onPress={toggle} style={s.fieldName}>
          <Text nativeID={id} style={[s.fieldTxt, { color: c.ink }]}>{label}</Text>
        </Pressable>
        <TimeInput label={label} labelId={id} value={value} onTime={(m, how) => onChange(settle ? allowed(m, settle) : m, how)} />
        {/* the same button as the label, for a finger only */}
        <Pressable accessible={false} focusable={false} importantForAccessibility="no-hide-descendants" onPress={toggle} style={s.fieldArrow}>
          <ChevronDown size={18} color={c.ink3} style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
        </Pressable>
      </View>
      {open && <View style={{ paddingBottom: 12 }}><TimeScrubber label={label} value={value} onChange={(m) => onChange(m, "dragged")} settle={settle} ground={bg} /></View>}
    </View>
  );
}

const X = "PlusJakartaSans_800ExtraBold";
const s = StyleSheet.create({
  read: { flexDirection: "row", alignItems: "center", justifyContent: "center", height: CELL, overflow: "hidden" },
  digit: { height: CELL, overflow: "hidden" },
  num: { width: 19, height: CELL, lineHeight: CELL, textAlign: "center", fontSize: 30, fontFamily: X, includeFontPadding: false, fontVariant: ["tabular-nums"] },
  colon: { height: CELL, lineHeight: CELL - 4, fontSize: 30, fontFamily: X, includeFontPadding: false },
  mer: { width: 30, height: 18, marginLeft: 8, marginTop: 8 },
  merTxt: { fontSize: 13.5, lineHeight: 17, fontFamily: "PlusJakartaSans_700Bold" },
  merPm: { position: "absolute", left: 0, top: 0 },
  unit: { marginLeft: 6, marginTop: 8, fontSize: 13.5, lineHeight: 17, fontFamily: "PlusJakartaSans_700Bold" },
  fadeY: { position: "absolute", left: 0, right: 0, height: 10 },
  ruler: { height: 58, marginTop: 8, overflow: "hidden" },
  strip: { position: "absolute", left: 0, top: 37, width: (DAY / 60) * 60 * PX, height: 18 },
  hour: { position: "absolute", width: 60, textAlign: "center", fontSize: 11, lineHeight: 15, fontFamily: "PlusJakartaSans_600SemiBold" },
  fadeX: { position: "absolute", top: 0, bottom: 0 },
  mark: { position: "absolute", top: 2, width: 3, height: 34, borderRadius: 2 },
  field: { borderRadius: radius.lg },
  fieldRow: { flexDirection: "row", alignItems: "center", minHeight: 56 },
  fieldName: { flex: 1, minHeight: 56, justifyContent: "center", paddingRight: 8 },
  fieldTxt: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  fieldArrow: { width: 40, height: 56, alignItems: "flex-end", justifyContent: "center" },
});
