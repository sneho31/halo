import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowRight, Check, ChevronDown, Pause, Play, Settings2, SkipForward, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { clock } from "../engine/focus";
import { runState } from "../engine/focusRun";
import { fmtDur, MIN } from "../engine/time";
import { liveSupported } from "../../modules/halo-live";
import { Halo } from "../mascot/Halo";
import { notifyAllowed } from "../state/notify";
import { quote } from "../state/voice";
import { usePlan } from "../state/store";
import { mix } from "../ui/color";
import { feel } from "../ui/feel";
import { FocusSettings } from "../ui/FocusSettings";
import { useTheme } from "../ui/ThemeProvider";
import { useClock } from "../ui/useClock";

const INK = "#0E2A2E";

/** Full-screen focus mode (W10): rounds of focus with breaks inside the planned session. No mascot while you focus (M6). */
export default function FocusMode() {
  const { c, mode: theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { run, sessions, tasks } = usePlan(useShallow((s) => ({ run: s.focusRun, sessions: s.sessions, tasks: s.tasks })));
  const [panel, setPanel] = useState<null | "settings" | "end" | "reset">(null);
  const now = useClock(run?.speed && run.speed > 1 ? 200 : 500, !!run);
  const st = run ? runState(run, now) : null;
  // a soft buzz and chime when one part ends and the next begins
  const lastSeg = useRef<string | null>(null);
  const segKey = st ? `${st.seg}:${st.finished}` : null;
  useEffect(() => {
    if (segKey && lastSeg.current && lastSeg.current !== segKey) feel("done");
    lastSeg.current = segKey;
  }, [segKey]);
  // the session ended or was finished somewhere else
  useEffect(() => { if (!run) router.back(); }, [run]);
  // Finish on the focus pill opens this screen with the finish sheet (once the session is over, the screen itself asks)
  const { panel: askedPanel } = useLocalSearchParams<{ panel?: string }>();
  const [seenAsk, setSeenAsk] = useState<string | undefined>(undefined);
  if (askedPanel !== seenAsk) {
    setSeenAsk(askedPanel);
    if (askedPanel === "end" && st && !st.finished) setPanel("end");
  }
  useEffect(() => { if (askedPanel) router.setParams({ panel: undefined }); }, [askedPanel]);
  // the focus pill is a notification: ask once, the first time focus mode opens
  useEffect(() => { if (liveSupported) void notifyAllowed(true); }, []);

  const ses = run && sessions.find((x) => x.id === run.sessionId);
  const t = ses && tasks.find((x) => x.id === ses.taskId);
  if (!run || !st || !ses || !t) return <View style={{ flex: 1, backgroundColor: c.heroA }} />;

  const { pauseFocus, skipFocus, endFocus } = usePlan.getState();
  const g = run.segs[st.seg];
  const onBreak = g.kind !== "focus" && !st.finished;
  const light = onBreak && theme === "light";
  const fg = light ? INK : "#FFFFFF";
  const dim = light ? "rgba(14,42,46,0.66)" : "rgba(255,255,255,0.72)";
  const soft = light ? "rgba(14,42,46,0.07)" : "rgba(255,255,255,0.1)";
  const next = run.segs[st.seg + 1];
  const until = next ? (next.kind === "focus" ? copy.focus.untilRound(st.round + 1) : copy.focus.untilBreak(next.min, next.kind === "long")) : copy.focus.untilEnd;
  const title = st.finished ? copy.focus.complete : onBreak ? (g.kind === "long" ? copy.focus.longBreak : copy.focus.breakTitle) : copy.focus.round(st.round, st.rounds);
  const focused = fmtDur(Math.round(st.focused / 60));
  const finish = (r: "done" | "part" | "task") => { setPanel(null); endFocus(r); };
  // Pitch black stays black, break or not; only the light theme gets the light break screen
  const bg = theme === "black" ? ["#000000", "#000000", "#000000"] : onBreak
    ? c.rest
    : [mix(c.heroA, c.glow, 0.28), c.heroA, mix(c.heroA, "#000000", 0.45)];

  return (
    <View style={{ flex: 1, backgroundColor: bg[1] }} accessibilityViewIsModal>
      <StatusBar style={light ? "dark" : "light"} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <RadialGradient id="fmbg" cx="50%" cy="34%" rx="90%" ry="55%" fx="50%" fy="34%">
            <Stop offset="0" stopColor={bg[0]} /><Stop offset="0.55" stopColor={bg[1]} /><Stop offset="1" stopColor={bg[2]} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#fmbg)" />
      </Svg>

      <View style={[s.wrap, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
        <View style={s.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel={copy.focus.minimize} onPress={() => router.back()} style={[s.icon, { backgroundColor: soft }]}><ChevronDown size={22} color={fg} /></Pressable>
          <Text style={[s.mode, { color: dim }]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={copy.focus.settings} onPress={() => setPanel("settings")} style={[s.icon, { backgroundColor: soft }]}><Settings2 size={20} color={fg} /></Pressable>
        </View>

        {st.finished ? (
          <View style={s.done}>
            <Halo state="happy" size={120} onHero />
            <Text accessibilityRole="header" style={[s.doneTitle, { color: fg }]}>{copy.focus.doneTitle}</Text>
            <Text style={[s.doneText, { color: dim }]}>{st.focused >= 60 ? copy.focus.doneText(focused, quote(t.title)) : copy.focus.earlyText(quote(t.title))}</Text>
            <View style={s.doneBtns}>
              <Big onPress={() => finish("done")} icon={Check}>{copy.focus.doneBtn}</Big>
              <Big kind="tonal" onPress={() => finish("task")}>{copy.focus.taskBtn}</Big>
              <Text style={[s.keepLbl, { color: dim }]}>{copy.focus.keepGoing}</Text>
              <View style={s.plusRow}>
                {[5, 15, 30].map((n) => (
                  <Pressable key={n} accessibilityRole="button" accessibilityLabel={copy.focus.plusLabel(n)} onPress={() => { feel("light"); usePlan.getState().extendFocus(n); }}
                    style={({ pressed }) => [s.plus, { borderColor: "rgba(255,255,255,0.3)", opacity: pressed ? 0.8 : 1 }]}>
                    <Text style={[s.plusTxt, { color: fg }]}>{copy.focus.plus(n)}</Text>
                  </Pressable>
                ))}
              </View>
              <Big kind="ghost" onPress={() => finish("part")}>{copy.focus.partBtn}</Big>
            </View>
          </View>
        ) : (
          <>
            <View style={s.task}>
              <Text style={[s.taskTitle, { color: fg }]} numberOfLines={2}>{t.title}</Text>
              {!!t.firstStep && !onBreak && st.round === 1 && (
                <View style={s.step}><ArrowRight size={16} color={dim} /><Text style={[s.stepTxt, { color: dim }]}><Text style={{ fontFamily: B, color: fg }}>{copy.focus.startWith}</Text> {t.firstStep}</Text></View>
              )}
            </View>

            <Pressable style={s.dial} onPress={() => { feel("light"); pauseFocus(); }} onLongPress={() => { feel("warn"); setPanel("reset"); }} delayLongPress={600} accessibilityRole="button" accessibilityHint={copy.focus.holdHint} accessibilityLabel={`${clock(st.left)} ${st.paused ? copy.focus.paused : until}`}>
              <Dial progress={st.progress} onBreak={onBreak} paused={st.paused} light={light} />
              <View style={s.dialIn} pointerEvents="none">
                {onBreak && <Halo state="pause" size={44} onHero={!light} />}
                <Text style={[s.time, { color: fg }]}>{clock(st.left)}</Text>
                <Text style={[s.cap, { color: dim }]}>{st.paused ? copy.focus.paused : until}</Text>
              </View>
            </Pressable>

            {onBreak
              ? <Text style={[s.tip, { color: fg }]}>{copy.focus.tips[st.seg % copy.focus.tips.length]}</Text>
              : <Text style={[s.tip, s.tipQuiet, { color: dim }]}>{copy.focus.quiet}</Text>}

            <View style={s.rhythmWrap}>
              <View style={s.rhythm}>
                {run.segs.map((x, i) => {
                  const past = i < st.seg, cur = i === st.seg;
                  const base = x.kind === "focus" ? (light ? "rgba(14,42,46,0.12)" : "rgba(255,255,255,0.16)") : light ? "rgba(255,159,107,0.6)" : "rgba(255,159,107,0.45)";
                  const done = light ? c.primary : "#FFFFFF";
                  return (
                    <View key={i} style={[s.seg, { flexGrow: x.min, backgroundColor: past ? done : base }]}>
                      {cur && <View style={{ width: `${Math.round(st.progress * 100)}%`, height: "100%", backgroundColor: done }} />}
                    </View>
                  );
                })}
              </View>
              <View style={s.rhythmCap}>
                <Text style={[s.rcTxt, { color: dim }]}>{copy.focus.focused(focused)}</Text>
                <Text style={[s.rcTxt, { color: dim }]}>{copy.focus.session(fmtDur((ses.end - ses.start) / MIN))}</Text>
              </View>
            </View>

            <View style={s.ctl}>
              <Pressable accessibilityRole="button" accessibilityLabel={onBreak ? copy.focus.skipBreak : copy.focus.skip} onPress={() => { feel("light"); skipFocus(); }} style={s.side}>
                <View style={[s.sideBtn, { backgroundColor: soft }]}><SkipForward size={22} color={fg} /></View>
                <Text style={[s.sideTxt, { color: fg }]}>{onBreak ? copy.focus.skipBreak : copy.focus.skip}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={st.paused ? copy.focus.resume : copy.focus.pause} onPress={() => { feel("light"); pauseFocus(); }}
                style={({ pressed }) => [s.main, { backgroundColor: light ? c.primary : "#FFFFFF", transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
                {st.paused ? <Play size={30} color={light ? "#FFFFFF" : INK} fill={light ? "#FFFFFF" : INK} style={{ marginLeft: 4 }} /> : <Pause size={30} color={light ? "#FFFFFF" : INK} fill={light ? "#FFFFFF" : INK} />}
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={copy.focus.finish} onPress={() => setPanel("end")} style={s.side}>
                <View style={[s.sideBtn, { backgroundColor: soft }]}><Check size={22} color={fg} /></View>
                <Text style={[s.sideTxt, { color: fg }]}>{copy.focus.finish}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      {panel && (
        <View style={[StyleSheet.absoluteFill, s.scrim]}>
          {/* the backdrop closes the sheet; it is not one big button, so screen readers reach each button in the sheet */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPanel(null)} accessible={false} importantForAccessibility="no" />
          <View style={[s.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 20 }]} accessibilityViewIsModal>
            <View style={[s.handle, { backgroundColor: c.lineStrong }]} />
            <View style={s.sheetHead}>
              <Text accessibilityRole="header" style={[s.sheetTitle, { color: c.ink }]}>{panel === "settings" ? copy.focus.settingsTitle : panel === "reset" ? copy.focus.resetTitle : copy.focus.finishTitle}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setPanel(null)} style={s.close}><X size={20} color={c.ink2} /></Pressable>
            </View>
            {panel === "settings" ? <ScrollView style={{ maxHeight: 460 }}><FocusSettings /></ScrollView> : panel === "reset" ? (
              <View style={{ gap: 8 }}>
                <Text style={[s.sheetSub, { color: c.ink2 }]}>{copy.focus.resetSub}</Text>
                <Big onPress={() => { setPanel(null); usePlan.getState().cancelFocus(); }} solid>{copy.focus.reset}</Big>
                <Big kind="ghost" onPress={() => setPanel(null)} solid>{copy.focus.keep}</Big>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                <Text style={[s.sheetSub, { color: c.ink2 }]}>{st.focused >= 60 ? copy.focus.soFar(focused) : copy.focus.justStarted}</Text>
                <Big onPress={() => finish("done")} icon={Check} solid>{copy.focus.doneBtn}</Big>
                <Big kind="tonal" onPress={() => finish("task")} solid>{copy.focus.taskBtn}</Big>
                <Big kind="outline" onPress={() => finish("part")} solid>{copy.focus.partBtn}</Big>
                <Big kind="ghost" onPress={() => setPanel(null)} solid>{copy.focus.keep}</Big>
                <Pressable accessibilityRole="button" onPress={() => setPanel("reset")} style={s.discard}>
                  <Text style={[s.discardTxt, { color: c.ink2 }]}>{copy.focus.discard}</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

/** A full-width button. On the dark focus screen by default; `solid` for the light sheet. */
function Big({ children, onPress, kind = "primary", icon: I, solid }: { children: string; onPress: () => void; kind?: "primary" | "tonal" | "ghost" | "outline"; icon?: typeof Check; solid?: boolean }) {
  const { c } = useTheme();
  const bg = kind === "primary" ? (solid ? c.primary : "#FFFFFF") : kind === "tonal" ? (solid ? c.primarySoft : "rgba(255,255,255,0.12)") : "transparent";
  const color = kind === "primary" ? (solid ? c.onPrimary : INK) : kind === "tonal" ? (solid ? c.onPrimarySoft : "#FFFFFF") : solid ? c.primaryPress : "#FFFFFF";
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [s.big, { backgroundColor: bg, opacity: pressed ? 0.85 : 1 }, kind === "outline" && { borderWidth: 1.5, borderColor: c.lineStrong }]}>
      {I && <I size={18} color={color} />}
      <Text style={[s.bigTxt, { color }]}>{children}</Text>
    </Pressable>
  );
}

function Dial({ progress, onBreak, paused, light }: { progress: number; onBreak: boolean; paused: boolean; light: boolean }) {
  const { c } = useTheme();
  const arc = onBreak ? c.arcBreak : c.arcFocus;
  const size = 264, r = 112, len = 2 * Math.PI * r, mid = size / 2;
  const tick = light ? "rgba(14,42,46,0.2)" : "rgba(255,255,255,0.24)";
  const track = light ? "rgba(14,42,46,0.08)" : "rgba(255,255,255,0.09)";
  return (
    <Svg width={size} height={size}>
      <Defs>
        <LinearGradient id="arc" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={arc[0]} />
          <Stop offset="1" stopColor={arc[1]} />
        </LinearGradient>
      </Defs>
      {Array.from({ length: 60 }, (_, i) => {
        const a = (i / 60) * Math.PI * 2 - Math.PI / 2, long = i % 5 === 0;
        const r1 = 128, r2 = long ? 121 : 124;
        return <Line key={i} x1={mid + r1 * Math.cos(a)} y1={mid + r1 * Math.sin(a)} x2={mid + r2 * Math.cos(a)} y2={mid + r2 * Math.sin(a)} stroke={tick} strokeWidth={long ? 2 : 1} />;
      })}
      <Circle cx={mid} cy={mid} r={r} fill="none" stroke={track} strokeWidth={12} />
      <Circle cx={mid} cy={mid} r={r} fill="none" stroke="url(#arc)" strokeWidth={12} strokeLinecap="round" opacity={paused ? 0.45 : 1}
        strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - Math.min(1, Math.max(0.002, progress)))} transform={`rotate(-90 ${mid} ${mid})`} />
    </Svg>
  );
}

const B = "PlusJakartaSans_700Bold", XB = "PlusJakartaSans_800ExtraBold", M = "PlusJakartaSans_500Medium", S = "PlusJakartaSans_600SemiBold";
const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", paddingHorizontal: 20 },
  bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", alignSelf: "stretch" },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  mode: { fontSize: 13.5, fontFamily: B },
  task: { marginTop: 18, maxWidth: 300, alignItems: "center" },
  taskTitle: { fontSize: 24, lineHeight: 30, fontFamily: XB, textAlign: "center", letterSpacing: -0.2 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 8 },
  stepTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: M },
  dial: { width: 264, height: 264, marginTop: 14 },
  dialIn: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 6 },
  time: { fontSize: 60, lineHeight: 64, fontFamily: XB, letterSpacing: -2, fontVariant: ["tabular-nums"] },
  cap: { fontSize: 13.5, fontFamily: S },
  tip: { marginTop: 8, maxWidth: 270, textAlign: "center", fontSize: 15, lineHeight: 22, fontFamily: S },
  tipQuiet: { fontSize: 13.5, fontFamily: M },
  rhythmWrap: { alignSelf: "stretch", marginTop: "auto" },
  rhythm: { flexDirection: "row", gap: 3, height: 10 },
  seg: { flexBasis: 0, minWidth: 6, borderRadius: 5, overflow: "hidden" },
  rhythmCap: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  rcTxt: { fontSize: 12, fontFamily: S, fontVariant: ["tabular-nums"] },
  ctl: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", marginTop: 20, marginBottom: 20 },
  // the labels hang below, so the three circles share one centre line
  side: { flex: 1, height: 82, alignItems: "center", justifyContent: "center" },
  sideBtn: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center" },
  sideTxt: { position: "absolute", top: 74, fontSize: 12, fontFamily: B },
  keepLbl: { marginTop: 6, textAlign: "center", fontSize: 13.5, fontFamily: B },
  plusRow: { flexDirection: "row", gap: 8 },
  plus: { flex: 1, minHeight: 48, borderRadius: 999, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  plusTxt: { fontSize: 15, fontFamily: XB, fontVariant: ["tabular-nums"] },
  main: { width: 82, height: 82, borderRadius: 41, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  done: { flex: 1, alignSelf: "stretch", alignItems: "center", justifyContent: "center", gap: 10 },
  doneTitle: { marginTop: 10, fontSize: 28, lineHeight: 34, fontFamily: XB, letterSpacing: -0.5 },
  doneText: { maxWidth: 290, textAlign: "center", fontSize: 15, lineHeight: 22, fontFamily: M },
  doneBtns: { alignSelf: "stretch", gap: 8, marginTop: 18 },
  big: { flexDirection: "row", gap: 8, minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  bigTxt: { fontSize: 15, fontFamily: XB },
  scrim: { backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: { paddingHorizontal: 20, paddingTop: 8, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginBottom: 8 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sheetTitle: { fontSize: 19, fontFamily: XB },
  sheetSub: { fontSize: 13.5, lineHeight: 19, fontFamily: M, marginBottom: 4 },
  discard: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  discardTxt: { fontSize: 13.5, fontFamily: B, textDecorationLine: "underline" },
  close: { width: 44, height: 44, marginRight: -10, alignItems: "center", justifyContent: "center" },
});
