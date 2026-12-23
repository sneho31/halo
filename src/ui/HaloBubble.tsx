import { router, usePathname } from "expo-router";
import { X } from "lucide-react-native";
import { useEffect } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { runState } from "../engine/focusRun";
import { useLaunching } from "../launch/stage";
import { Halo } from "../mascot/Halo";
import { usePlan } from "../state/store";
import { placeOn, route, showFor, type HaloMsg } from "../state/voice";
import { barHeight } from "./barSize";
import { mix } from "./color";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

const useVoice = () => usePlan(useShallow((s) => ({ m: s.halo, view: s.haloView })));
/** in the header while nothing is said: focused during a focus round, resting on its break, quiet otherwise */
const useRestingMood = () => usePlan((s) => {
  const run = s.focusRun;
  if (!run) return "quiet" as const;
  const st = runState(run, s.now);
  if (st.finished) return "quiet" as const;
  return run.segs[st.seg].kind === "focus" ? "focus" as const : "pause" as const;
});

/** HALO's face in the header. Tapping it shows the last message again; a dot means one went by unread. */
export function HaloFace({ onHero, onLongPress, onPress }: { onHero?: boolean; onLongPress?: () => void; onPress?: () => void }) {
  const { c } = useTheme();
  const { m, view } = useVoice();
  const resting = useRestingMood();
  // his message waits until the opening is over
  const launching = useLaunching();
  const mine = !!m && route(m) === "bubble";
  const speaking = mine && view === "shown" && !launching, unread = mine && view === "unread";
  const { hideHalo, showHalo } = usePlan.getState();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={unread ? copy.halo.hasMessage : "HALO"} accessibilityHint={onLongPress ? copy.history.holdHint : undefined}
      onPress={() => { if (mine) { if (speaking) hideHalo(false); else showHalo(); } else onPress?.(); }} onLongPress={onLongPress} delayLongPress={500}
      style={[s.face, speaking && { backgroundColor: c.mascot + "2E" }]}>
      <Halo state={speaking ? m.state : resting} size={44} onHero={onHero} />
      {unread && <View style={[s.dot, { backgroundColor: c.accent, borderColor: c.heroA }]} />}
    </Pressable>
  );
}

function Bubble({ m, docked }: { m: HaloMsg; docked: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { hideHalo, undo } = usePlan.getState();
  const shown = useSharedValue(0);
  useEffect(() => { shown.value = withTiming(1, { duration: 220, reduceMotion: ReduceMotion.System }); }, [shown]);
  const pop = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: -6 * (1 - shown.value) }, { scale: 0.92 + 0.08 * shown.value }] }));
  const box = { backgroundColor: c.surface, borderColor: c.flat ? c.lineStrong : c.line };
  return (
    <Animated.View accessibilityLiveRegion="polite" style={[s.bubble, { top: insets.top + (docked ? 76 : 8) }, pop]}>
      {docked && <View style={[s.tail, box]} />}
      <Pressable onPress={() => { if (!m.ask) hideHalo(false); }} accessible={false} style={[s.box, box, !c.flat && s.shadow, docked && { borderTopRightRadius: 6 }]}>
        {docked && <View style={[s.tailCover, { backgroundColor: c.surface }]} />}
        {!docked && <Halo state={m.state} size={28} />}
        <View style={{ flex: 1 }}>
          <Text style={[s.text, { color: c.ink }]}>{m.text}</Text>
          {!m.ask && m.undo && (
            <View style={s.actions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={undo} style={[s.small, { backgroundColor: c.primarySoft }]}><Text style={[s.smallTxt, { color: c.onPrimarySoft }]}>{copy.halo.undo}</Text></Pressable>
            </View>
          )}
          {m.ask && (
            <View style={s.actions}>
              {m.ask.options.map((o, i) => (
                <Pressable key={o.label} accessibilityRole="button" onPress={() => { usePlan.getState().answer(m.ask!, o); if (o.open) router.navigate(o.open); }}
                  style={[s.big, { backgroundColor: i === 0 ? c.primary : c.primarySoft }]}>
                  <Text style={[s.smallTxt, { color: i === 0 ? c.onPrimary : c.onPrimarySoft }]}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
        {!m.ask && <Pressable accessibilityRole="button" accessibilityLabel={copy.halo.dismiss} hitSlop={11} onPress={() => hideHalo(false)} style={s.x}><X size={15} color={c.ink3} /></Pressable>}
      </Pressable>
    </Animated.View>
  );
}

/** A plain note above the navigation (or above a page's buttons). */
function Snack({ m, page }: { m: HaloMsg; page: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { hideHalo, undo } = usePlan.getState();
  const fg = c.flat ? c.onPale : "#FFFFFF";
  const bg = c.flat ? c.pale : c.heroA;
  return (
    <View accessibilityLiveRegion="polite" style={[s.snack, { bottom: page ? insets.bottom + 84 : barHeight(insets.bottom) + 14, backgroundColor: bg }]}>
      <Text style={[s.snackTxt, { color: fg }]}>{m.text}</Text>
      {m.undo && <Pressable accessibilityRole="button" onPress={undo} style={s.snackBtn}><Text style={[s.smallTxt, { color: c.flat ? c.paleAction : c.accentPale }]}>{copy.halo.undo}</Text></Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel={copy.halo.dismiss} onPress={() => hideHalo(false)} style={s.snackBtn}><X size={16} color={mix(fg, bg, 0.25)} /></Pressable>
    </View>
  );
}

/** Everything HALO says, once for the whole app. It floats above the screens, so nothing in the layout moves. */
export function HaloBubble() {
  const path = usePathname();
  const { m, view } = useVoice();
  const scrolled = usePlan((x) => x.todayScrolled);
  const id = usePlan((x) => x.haloId);
  // nothing pops up over the launch animation; the message waits for it (its timer too)
  const launching = useLaunching();
  const shown = !!m && view === "shown" && !launching;
  const place = m ? placeOn(path, m) : "none";

  // a new screen, or coming back to the app, is a new visit
  useEffect(() => { usePlan.getState().newVisit(); }, [path]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") usePlan.getState().newVisit(); });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!shown || !m) return;
    // where it can't show: a moment's grace for a sheet that is closing, then it waits as the dot instead of popping up later
    const ms = place === "none" ? 1500 : showFor(m, place);
    if (ms == null) return;
    const t = setTimeout(() => usePlan.getState().hideHalo(place !== "snack"), ms);
    return () => clearTimeout(t);
  }, [shown, m, place, id]);

  if (!shown || !m || place === "none") return null;
  return place === "bubble" ? <Bubble key={id} m={m} docked={path === "/today" && !scrolled} /> : <Snack key={id} m={m} page={path.startsWith("/task/")} />;
}

const B = "PlusJakartaSans_800ExtraBold", M = "PlusJakartaSans_600SemiBold";
const s = StyleSheet.create({
  face: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", marginRight: -4 },
  dot: { position: "absolute", right: 4, top: 6, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5 },
  bubble: { position: "absolute", right: 12, zIndex: 20, width: 262, elevation: 8 },
  box: { flexDirection: "row", gap: 10, alignItems: "flex-start", paddingTop: 12, paddingBottom: 12, paddingLeft: 14, paddingRight: 10, borderRadius: 18, borderWidth: 1 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  tail: { position: "absolute", right: 18, top: -7, width: 16, height: 16, borderRadius: 3, borderWidth: 1, transform: [{ rotate: "45deg" }] },
  tailCover: { position: "absolute", right: 14, top: 0, width: 24, height: 10 },
  text: { fontSize: 15, lineHeight: 21, fontFamily: M },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  small: { minHeight: 34, paddingHorizontal: 14, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  big: { minHeight: TOUCH, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  smallTxt: { fontSize: 13.5, lineHeight: 18, fontFamily: B },
  x: { width: 26, height: 26, marginTop: -4, marginRight: -2, alignItems: "center", justifyContent: "center" },
  snack: { position: "absolute", left: 12, right: 12, zIndex: 20, flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: 16, paddingRight: 4, borderRadius: 14, elevation: 8 },
  snackTxt: { flex: 1, paddingVertical: 8, fontSize: 13.5, lineHeight: 19, fontFamily: M },
  snackBtn: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
});
