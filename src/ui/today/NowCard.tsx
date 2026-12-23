import { ArrowRight, Check, Maximize2, Pause, Play } from "lucide-react-native";
import Svg, { Circle } from "react-native-svg";
import * as copy from "../../copy";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fmtDur, fmtRange, MIN } from "../../engine/time";
import type { Session, Task } from "../../engine/types";
import { useTheme } from "../ThemeProvider";
import { radius, space, TOUCH } from "../theme";
import { typeLabel } from "./model";

/**
 * The Now / Next card, bare on the deep teal header of Today: the one dominant element (UX principle L5).
 * What's next and one clear way to start (its focus rounds show in focus mode). Actions are wired in Week 3 (3.8).
 */
export interface NowLive { time: string; caption: string; progress: number; paused?: boolean; /** the timer ran out: nothing to pause */ over?: boolean; onOpen: () => void; onPause: () => void; onDone: () => void }

/** A small progress ring with a pulsing dot (running) or a pause sign. */
function MiniRing({ progress, paused, color }: { progress: number; paused?: boolean; color: string }) {
  const size = 52, r = size / 2 - 4, len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={3.5} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4.5} strokeLinecap="round"
          strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - Math.min(1, Math.max(0, progress)))} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      {paused ? <Pause size={15} color="#FFFFFF" fill="#FFFFFF" /> : <View style={[s.liveDot, { backgroundColor: color }]} />}
    </View>
  );
}

/** The task's name and when it is. Tapping it opens the task, as everywhere else a task is shown. */
function Name({ session, task, onOpen }: { session: Session; task: Task; onOpen?: () => void }) {
  const { c } = useTheme();
  const when = `${fmtRange(session.start, session.end)} · ${fmtDur((session.end - session.start) / MIN)} · ${typeLabel[task.type]}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${task.title}, ${when}`} onPress={onOpen} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      <Text style={[s.title, { color: c.onHero }]}>{task.title}</Text>
      <Text style={[s.meta, { color: c.onHero2 }]}>{when}</Text>
    </Pressable>
  );
}

export function NowCard({ session, task, label, onOpen, onStart, onDone, onMove, live: running }: {
  session: Session; task: Task; label: string; onOpen?: () => void; onStart?: () => void; onDone?: () => void; onMove?: () => void; live?: NowLive;
}) {
  const { c } = useTheme();
  const live = label === "Now" || !!running;
  if (running) {
    return (
      <View accessibilityLabel={`${label}: ${task.title}`}>
        <View style={s.labelRow}>
          <View style={[s.dot, { borderColor: c.accent }, !running.paused && { backgroundColor: c.accent }]} />
          <Text style={[s.label, { color: c.onHero2 }]}>{label}</Text>
        </View>
        <Name session={session} task={task} onOpen={onOpen} />
        <View style={s.liveBox} accessibilityRole="timer" accessibilityLabel={`${running.time} ${running.caption}${running.paused ? ", paused" : ""}`}>
          <MiniRing progress={running.progress} paused={running.paused} color={c.accent} />
          <View style={{ flex: 1 }}>
            <Text style={s.clock}>{running.time}</Text>
            <Text style={[s.capTxt, { color: c.onHero2, marginTop: 4 }]}>{running.caption}</Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" onPress={running.onOpen} style={({ pressed }) => [s.go, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
          <View style={[s.goIcon, { backgroundColor: c.primary, paddingLeft: 0 }]}><Maximize2 size={15} color={c.onPrimary} /></View>
          <Text style={s.goTxt}>{copy.focus.back}</Text>
        </Pressable>
        <View style={s.more}>
          {!running.over && (
            <>
              <Pressable accessibilityRole="button" onPress={running.onPause} style={({ pressed }) => [s.moreBtn, pressed && s.pressed]}>
                {running.paused ? <Play size={17} color="#FFFFFF" /> : <Pause size={17} color="#FFFFFF" />}<Text style={s.moreTxt}>{running.paused ? copy.focus.resume : copy.focus.pause}</Text>
              </Pressable>
              <View style={s.sep} />
            </>
          )}
          <Pressable accessibilityRole="button" onPress={running.onDone} style={({ pressed }) => [s.moreBtn, pressed && s.pressed]}>
            <Check size={17} color="#FFFFFF" strokeWidth={2.2} /><Text style={s.moreTxt}>{copy.focus.markDone}</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <View accessibilityLabel={`${live ? "Now" : label}: ${task.title}`}>
      <View style={s.labelRow}>
        <View style={[s.dot, { borderColor: c.accent }, live && { backgroundColor: c.accent }]} />
        <Text style={[s.label, { color: c.onHero2 }]}>{live ? "Now · in progress" : label}</Text>
      </View>
      <Name session={session} task={task} onOpen={onOpen} />

      <Pressable accessibilityRole="button" onPress={onStart} style={({ pressed }) => [s.go, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
        <View style={[s.goIcon, { backgroundColor: c.primary }]}><Play size={15} color={c.onPrimary} fill={c.onPrimary} /></View>
        <Text style={s.goTxt}>{copy.focus.start}</Text>
      </Pressable>

      <View style={s.more}>
        <Pressable accessibilityRole="button" onPress={onDone} style={({ pressed }) => [s.moreBtn, pressed && s.pressed]}>
          <Check size={17} color="#FFFFFF" strokeWidth={2.2} /><Text style={s.moreTxt}>Mark done</Text>
        </Pressable>
        <View style={s.sep} />
        <Pressable accessibilityRole="button" onPress={onMove} style={({ pressed }) => [s.moreBtn, pressed && s.pressed]}>
          <ArrowRight size={17} color="#FFFFFF" strokeWidth={2.2} /><Text style={s.moreTxt}>Move</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  labelRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5 },
  label: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  title: { marginTop: 12, marginBottom: 3, fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.35 },
  meta: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  liveBox: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 14, paddingVertical: 12, paddingLeft: 12, paddingRight: 16, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.08)" },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  clock: { fontSize: 30, lineHeight: 34, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.6, color: "#FFFFFF", fontVariant: ["tabular-nums"] },
  capTxt: { fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold" },
  go: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, height: 54, marginTop: space[4], borderRadius: radius.full, backgroundColor: "#FFFFFF" },
  goIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", paddingLeft: 2 },
  goTxt: { fontSize: 16, lineHeight: 22, includeFontPadding: false, fontFamily: "PlusJakartaSans_800ExtraBold", color: "#0E2A2E" },
  more: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  moreBtn: { flex: 1, flexDirection: "row", gap: 7, minHeight: TOUCH - 2, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  pressed: { backgroundColor: "rgba(255,255,255,0.08)" },
  moreTxt: { fontSize: 15, lineHeight: 21, includeFontPadding: false, fontFamily: "PlusJakartaSans_700Bold", color: "#FFFFFF" },
  sep: { width: 1, height: 22, backgroundColor: "rgba(255,255,255,0.18)" },
});
