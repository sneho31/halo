import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import * as copy from "../copy";
import { CalendarDays, Clock, Keyboard, Mic, Repeat, X } from "lucide-react-native";
import { parseTask } from "../ai/ruleParser";
import { fmtDayDate, fmtDur, fmtSpan, WD } from "../engine/time";
import { appNow } from "../state/clock";
import { VoiceWave } from "./VoiceWave";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { useVoice } from "../ai/useVoice";
import { prepareVoice, type VoiceProblem } from "../ai/voice";
import { sheetLeft } from "../launch/scenes";
import { stage } from "../launch/stage";
import { Halo } from "../mascot/Halo";
import { usePlan } from "../state/store";
import { barHeight, barPad } from "./barSize";
import { feel } from "./feel";
import { PlusIcon, TabIcon, type TabId } from "./icons";
import { snap } from "./motion";
import { useTheme } from "./ThemeProvider";
import { type } from "./theme";

/** Drawn a little past the screen edges, so rounding never leaves a gap where the page shows through. */
const BLEED = 2;
const ORDER: TabId[] = ["today", "week", "tasks", "you"];
/** Grid slot of each tab: the + takes slot 2 in the middle. */
const SLOT: Record<TabId, number> = { today: 0, week: 1, tasks: 3, you: 4 };

/** The cradle outline for a bar of width w: a round notch of radius 34 holds the + (design option D2). */
export function cradlePath(w: number, h: number): string {
  const c = w / 2;
  return `M0 22 Q0 12 12 12 H${c - 50} C${c - 41} 12 ${c - 37} 13 ${c - 34} 18 A34 34 0 0 0 ${c + 34} 18 C${c + 37} 13 ${c + 41} 12 ${c + 50} 12 H${w - 12} Q${w} 12 ${w} 22 V${h} H0 Z`;
}

/** A problem with voice, in the plain system voice. */
export const sayVoiceProblem = (p: VoiceProblem) => usePlan.getState().say({ text: copy.voice[p === "no-speech" ? "noSpeech" : p], state: p === "no-speech" ? "puzzled" : "quiet", kind: "system" });

/**
 * Tap + to type a task. Hold + to talk, like a voice note: release to add, slide away to cancel.
 * `onSpoken` takes the words instead of opening the Add sheet (the first run fills its own field).
 * The phone's recogniser needs a moment to start hearing, and words said before that are lost. So a press that lasts
 * starts it early (before the hold registers), and the card says "Getting ready…" until it really hears; then it says
 * "Listening…" and the + buzzes once: talk now.
 */
function AddButton({ onTap = () => router.push("/add"), onSpoken }: { onTap?: () => void; onSpoken?: (text: string) => void }) {
  const { c } = useTheme();
  const voice = useVoice(sayVoiceProblem);
  useEffect(() => { prepareVoice(); }, []);
  const [mode, setMode] = useState<"idle" | "listen" | "cancel">("idle");
  const pressed = useSharedValue(0);
  const away = useSharedValue(false);
  const held = useSharedValue(false);   // this press became a hold

  const warm = () => voice.warm();
  // over without becoming a hold (a tap, or the touch went elsewhere): stop the early start
  const drop = () => voice.drop();
  const begin = () => { setMode("listen"); void voice.start(); };
  const end = async (cancel: boolean) => {
    setMode("idle");
    if (cancel) { voice.drop(); return; }
    const text = (await voice.finish()).trim();
    if (onSpoken) { if (text) onSpoken(text); return; }
    if (text) router.push({ pathname: "/add", params: { prefill: text } });
  };
  const tap = useTapGesture({
    maxDuration: 340,
    onDeactivate: (e) => { "worklet"; if (!e.canceled) scheduleOnRN(onTap); },
  });
  const hold = usePanGesture({
    activateAfterLongPress: 350,
    onActivate: () => { "worklet"; away.value = false; held.value = true; scheduleOnRN(begin); },
    onUpdate: (e) => {
      "worklet";
      const far = Math.hypot(e.translationX, e.translationY) > 72;
      if (far !== away.value) { away.value = far; scheduleOnRN(setMode, far ? "cancel" : "listen"); }
    },
    // let go: add; slid away, or the system took the touch: cancel
    onDeactivate: (e) => { "worklet"; scheduleOnRN(end, away.value || e.canceled); },
    // every press ends here, held or not (also when the tap wins)
    onFinalize: () => { "worklet"; if (!held.value) scheduleOnRN(drop); held.value = false; },
    onTouchesDown: () => { "worklet"; pressed.value = withTiming(1, { duration: 90 }); scheduleOnRN(warm); },
    onTouchesUp: () => { "worklet"; pressed.value = withTiming(0, { duration: 120 }); },
    onTouchesCancel: () => { "worklet"; pressed.value = withTiming(0, { duration: 120 }); },
  });
  const gesture = useCompetingGestures(hold, tap);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: 1 - pressed.value * 0.06 }] }));
  const live = mode !== "idle";
  // one buzz for "talk now": once the hold has registered and the recogniser hears, whichever comes last
  const hearing = live && voice.listening && !voice.starting;
  useEffect(() => { if (hearing) feel("listen"); }, [hearing]);
  return (
    <View style={s.addSlot}>
      {live && <ListenCard cancel={mode === "cancel"} starting={voice.starting} text={voice.text} levels={voice.levels} />}
      <View style={[s.ring, { backgroundColor: c.surface, borderColor: live ? c.accentStrong : c.mascot + "BF" }, live && { borderStyle: "dashed" }]} />
      <GestureDetector gesture={gesture}>
        <Animated.View
          accessible accessibilityRole="button" accessibilityLabel={copy.add.addA11y} accessibilityHint={copy.add.addHint}
          accessibilityActions={[{ name: "activate" }, { name: "longpress", label: copy.add.sayTask }]}
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === "longpress" ? router.push({ pathname: "/add", params: { voice: "1" } }) : onTap())}
          style={[s.add, { backgroundColor: mode === "cancel" ? c.ink3 : live ? c.accentStrong : c.primary }, !c.flat && !live && [s.addShadow, { shadowColor: c.primary }], press]}
        >
          {mode === "cancel" ? <X size={26} color="#FFFFFF" /> : live ? <Mic size={26} color="#FFFFFF" /> : <PlusIcon color={c.onPrimary} />}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/**
 * What is being heard, above the + while it is held: the words, how loud, and what HALO understands so far.
 * `starting`: the recogniser isn't hearing yet; the card says so, with no wave, until it is.
 */
function ListenCard({ cancel, starting, text, levels }: { cancel: boolean; starting: boolean; text: string; levels: SharedValue<number[]> }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const w = Math.min(320, width - 32);
  const p = useMemo(() => (text ? parseTask(text, appNow()) : null), [text]);
  const chips: { icon: typeof Clock; label: string }[] = [];
  if (p?.kind === "task") {
    if (p.deadline != null && p.deadlineState !== "missing") chips.push({ icon: CalendarDays, label: fmtDayDate(p.deadline) });
    if (p.estimate != null) chips.push({ icon: Clock, label: `${p.effortState === "assumed" ? "~" : ""}${fmtDur(p.estimate)}` });
  } else if (p?.commitment) {
    chips.push({ icon: Repeat, label: p.commitment.date ? fmtDayDate(new Date(p.commitment.date + "T12:00").getTime()) : `Every ${p.commitment.days.map((d) => WD[d]).join(", ")}` });
    chips.push({ icon: Clock, label: fmtSpan(p.commitment.start, p.commitment.end) });
  }
  return (
    <View accessibilityLiveRegion="polite" style={[s.listen, { width, left: (68 - width) / 2, backgroundColor: c.surface, borderColor: c.flat ? c.lineStrong : c.line, opacity: cancel ? 0.82 : 1 }, !c.flat && s.listenShadow]}>
      <View style={s.listenTop}>
        <View style={s.listenHalo}><Halo state={starting || cancel ? "quiet" : "listening"} size={34} says="" /></View>
        <Text style={[s.listenTitle, { color: cancel ? c.ink2 : starting ? c.ink2 : c.primaryPress }]}>{cancel ? copy.voice.release : starting ? copy.voice.getReady : copy.voice.listening}</Text>
        {!cancel && !starting && <VoiceWave levels={levels} color={c.accentStrong} width={86} height={22} bar={2.5} gap={2.5} />}
      </View>
      <Text style={[s.listenText, { color: text ? c.ink : c.ink3, fontFamily: text ? "PlusJakartaSans_700Bold" : "PlusJakartaSans_500Medium" }]}>{text || copy.voice.hint}</Text>
      {!cancel && chips.length > 0 && (
        <View style={s.listenChips}>
          {chips.map(({ icon: I, label }) => (
            <View key={label} style={[s.listenChip, { backgroundColor: c.primarySoft }]}><I size={13} color={c.onPrimarySoft} /><Text style={[s.listenChipTxt, { color: c.onPrimarySoft }]}>{label}</Text></View>
          ))}
        </View>
      )}
      {!cancel && <Text style={[s.listenHint, { color: c.ink3 }]}>{starting ? copy.voice.wait : copy.voice.howTo}</Text>}
    </View>
  );
}

/** First run: the real + in its cradle, with its lesson either side (tap to type, hold to talk). */
export function LessonBar({ onTap, onSpoken }: { onTap: () => void; onSpoken: (text: string) => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(360);
  const h = barHeight(insets.bottom);
  return (
    <View style={{ height: h }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      <Svg style={s.shape} width={w + 2 * BLEED} height={h + BLEED}>
        <Path d={cradlePath(w + 2 * BLEED, h + BLEED)} fill={c.surface} stroke={c.flat ? c.line : "none"} strokeWidth={1} />
      </Svg>
      <View style={[s.row, { paddingBottom: barPad(insets.bottom) }]}>
        <View style={s.lesson}><Keyboard size={18} color={c.primary} /><Text style={[s.lessonTxt, { color: c.ink2 }]}>{copy.onboarding.tapPlus}</Text></View>
        <View style={s.center}><AddButton onTap={onTap} onSpoken={onSpoken} /></View>
        <View style={s.lesson}><Mic size={18} color={c.primary} /><Text style={[s.lessonTxt, { color: c.ink2 }]}>{copy.onboarding.holdPlus}</Text></View>
      </View>
    </View>
  );
}

export function BottomBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(360);
  const current = state.routes[state.index]?.name as TabId;
  const x = useSharedValue(0);
  const lastW = useRef(0);
  const lineX = (id: TabId) => (SLOT[id] ?? 0) * (w / 5) + w / 10 - 14;
  useEffect(() => {
    const to = lineX(current);
    // on first layout (or a width change, e.g. rotation) the line jumps into place; switching tabs slides it snappily
    if (lastW.current !== w) { x.value = to; lastW.current = w; return; }
    // Attaching the new page is one heavy frame. Start the line just after it: started at the tap, it stalled and jumped.
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { x.value = snap(to); }); });
    return () => cancelAnimationFrame(raf);
  }, [current, w, x]);   // eslint-disable-line react-hooks/exhaustive-deps
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const h = barHeight(insets.bottom);

  const tab = (id: TabId) => {
    const route = state.routes.find((r) => r.name === id);
    const on = id === current;
    const color = on ? c.primary : c.ink2;
    return (
      <Pressable
        key={id}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => {
          if (!route) return;
          const e = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!on && !e.defaultPrevented) navigateToTab(route.key);
        }}
        style={s.tab}
      >
        <View style={on && s.iconOn}><TabIcon id={id} on={on} color={color} /></View>
        <Text style={[s.label, { color, fontFamily: on ? "PlusJakartaSans_800ExtraBold" : type.caption.fontFamily }]}>{copy.tabs[id]}</Text>
      </Pressable>
    );
  };

  // the opening: it rides up with Today's sheet
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: stage.drop.get() * sheetLeft(stage.slide.get()) }] }));
  return (
    <Animated.View style={[s.bar, { height: h }, rise]} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      <Svg style={s.shape} width={w + 2 * BLEED} height={h + BLEED}>
        <Path d={cradlePath(w + 2 * BLEED, h + BLEED)} fill={c.surface} stroke={c.flat ? c.line : "none"} strokeWidth={1} />
      </Svg>
      {!c.flat && <View pointerEvents="none" style={[s.shadow, { width: w }]} />}
      <Animated.View testID="tab-line" style={[s.line, { backgroundColor: c.primary }, lineStyle]} />
      <View style={[s.row, { paddingBottom: barPad(insets.bottom) }]}>
        {ORDER.slice(0, 2).map(tab)}
        <View style={s.center}><AddButton /></View>
        {ORDER.slice(2).map(tab)}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  bar: { position: "absolute", left: 0, right: 0, bottom: 0 },
  shadow: { position: "absolute", top: 12, height: 1, shadowColor: "#0F393E", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 0 },
  line: { position: "absolute", top: 16, left: 0, width: 28, height: 3, borderRadius: 3 },
  row: { flex: 1, flexDirection: "row", alignItems: "flex-end" },
  tab: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 4 },
  iconOn: { transform: [{ translateY: -1 }, { scale: 1.08 }] },
  label: { fontSize: 11, lineHeight: 13 },
  shape: { position: "absolute", left: -BLEED, top: 0 },
  lesson: { flex: 2, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 6 },
  lessonTxt: { fontSize: 12, lineHeight: 15, fontFamily: "PlusJakartaSans_700Bold" },
  center: { flex: 1, alignItems: "center", alignSelf: "flex-start" },
  addSlot: { width: 68, height: 68, marginTop: -10, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", top: -6 + 6, width: 68, height: 68, borderRadius: 34, borderWidth: 2.5 },
  add: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  listen: { position: "absolute", bottom: 84, padding: 14, paddingTop: 12, borderRadius: 20, borderWidth: 1, zIndex: 9 },
  listenTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  listenHalo: { marginLeft: 10, marginTop: 4 },   // room for the marks beside his head
  listenChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  listenChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 },
  listenChipTxt: { fontSize: 12, lineHeight: 15, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  listenShadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  listenTitle: { flex: 1, fontSize: 13.5, lineHeight: 17, fontFamily: "PlusJakartaSans_800ExtraBold" },
  listenText: { marginTop: 8, fontSize: 16, lineHeight: 22 },
  listenHint: { marginTop: 8, fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  addShadow: { shadowColor: "#17797A", shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
});
