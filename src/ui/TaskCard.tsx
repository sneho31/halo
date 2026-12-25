import { Check } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { corrected, isActive, ownShort } from "../engine/planner";
import { fmtDur, fmtTime, relDayLower, relSessionLower } from "../engine/time";
import type { Session, Task } from "../engine/types";
import * as copy from "../copy";
import { Badge } from "./Badge";
import { feel } from "./feel";
import { snap } from "./motion";
import { Tidying } from "./Tidying";
import { useTheme } from "./ThemeProvider";
import { FADED, radius, TOUCH } from "./theme";
import { typeLabel } from "./today/model";

/** A task's sessions still to come, in time order. */
export const plannedOf = (sessions: Session[], id: string) => sessions.filter((x) => x.taskId === id && isActive(x)).sort((a, b) => a.start - b.start);

/** "At risk" when what is planned plus what is done no longer covers the user's own hours. A smaller margin is not a risk. */
export function taskStatus(t: Task, sessions: Session[]): "done" | "risk" | "ontrack" {
  if (t.done) return "done";
  if (t.open) return "ontrack";   // no deadline: the rest simply goes in the weeks after
  return ownShort(t, sessions) > 0 ? "risk" : "ontrack";
}

/** The button is seen turning before the card moves to its other group. */
const SEEN = 260;

/** "Mark done" finishes the whole task (or a reminder); on a done one it says "Done" and opens it again. HALO's message offers Undo. */
export function DoneButton({ title, done, onDone, round }: { title: string; done: boolean; onDone: (done: boolean) => void; /** only the tick, where there is no room for the words */ round?: boolean }) {
  const { c } = useTheme();
  const [turning, setTurning] = useState(false);
  const on = done !== turning;
  const fill = useAnimatedStyle(() => ({ opacity: snap(on ? 1 : 0) }));
  const press = () => {
    if (turning) return;   // a second tap while the first is still showing
    feel("light");
    setTurning(true);
    setTimeout(() => { onDone(!done); setTurning(false); }, SEEN);
  };
  const face = (text: string, color: string) => (
    <>
      <Check size={round ? 17 : 15} color={color} strokeWidth={2.6} />
      {!round && <Text style={[s.pillTxt, { color }]} numberOfLines={1}>{text}</Text>}
    </>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={on ? copy.taskPage.reopenLabel(title) : copy.taskPage.finishLabel(title)} onPress={press} style={[s.tap, round && s.tapRound]}>
      <View style={[s.pill, round && s.round, { backgroundColor: c.primarySoft }]}>
        {face(done ? copy.taskPage.done : copy.taskPage.markDone, c.onPrimarySoft)}
        {/* laid over it, so the button keeps its width while it turns */}
        <Animated.View style={[s.pill, round && s.round, s.full, { backgroundColor: c.primary }, fill]}>{face(copy.taskPage.done, c.onPrimary)}</Animated.View>
      </View>
    </Pressable>
  );
}

/** One task: title and status, due date, type and next session, then its progress and the button that finishes it. */
export function TaskCard({ task: t, sessions, now, onPress, onDone }: { task: Task; sessions: Session[]; now: number; onPress?: () => void; onDone: (done: boolean) => void }) {
  const { c } = useTheme();
  const st = taskStatus(t, sessions);
  const next = plannedOf(sessions, t.id).find((x) => x.end > now);
  const total = corrected(t);
  const progress = `${fmtDur(t.doneMin)} of ${fmtDur(total)}`;
  // progress and button share a line; with very large text the button gets one of its own (dp measured at normal size)
  const { width, fontScale } = useWindowDimensions();
  const stack = (progress.length * 5.6 + 66) * fontScale + 106 > width - 74;
  const strip = t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning;
  const meta = `${t.open ? copy.taskPage.noDeadline : `Due ${relDayLower(t.deadline - 1, now)}`} · ${typeLabel[t.type]}`;
  const text = (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [t.done && s.grow, pressed && { opacity: 0.7 }]}>
      <View style={s.top}>
        <Text style={[s.title, { color: c.ink }]} numberOfLines={2}>{t.title}</Text>
        <Tidying id={t.id} />
        {/* no "On track" on every card: a tag here means the task needs a look */}
        {st === "risk" && <Badge status="risk" />}
      </View>
      <View style={s.metaClip}>
        <View style={s.metaRow}>
          <Text style={[s.meta, { color: c.ink2, paddingLeft: DOT }]}>{meta}</Text>
          {next && !t.done && (
            <View style={s.next}>
              <Text style={[s.meta, s.dot, { color: c.ink2 }]}>·</Text>
              <Text style={[s.meta, { color: c.ink2 }]}>{`Next ${relSessionLower(next.start, now)} ${fmtTime(next.start)}`}</Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
  return (
    <View style={[s.card, t.done && s.cardDone, { backgroundColor: c.surface, opacity: t.done ? FADED : 1 }, c.flat ? { borderWidth: 1, borderColor: c.line } : !t.done && s.shadow]}>
      <View style={[s.strip, { backgroundColor: strip }]} />
      {text}
      {/* the button stands beside the parts that open the task, not in them: a screen reader reaches both */}
      {t.done ? <DoneButton title={t.title} done onDone={onDone} /> : (
        <View style={stack ? s.stack : s.foot}>
          <Pressable accessible={false} onPress={onPress} style={[s.bar, !stack && s.grow1]}>
            <View style={[s.track, { backgroundColor: c.flat ? c.line : c.surfaceSunk }]}>
              <View style={[s.fill, { backgroundColor: c.primary, width: `${Math.min(100, (t.doneMin / total) * 100)}%` }]} />
            </View>
            <Text style={[s.barTxt, { color: c.ink2 }]}>{progress}</Text>
          </Pressable>
          <DoneButton title={t.title} done={false} onDone={onDone} />
        </View>
      )}
    </View>
  );
}

/** Room for the dot between two parts of a line. When "Next…" goes to a second line, its dot is left of the text, cut off. */
const DOT = 9;

/** The button looks 36 high but can be hit over 48: this much above and below it. */
const SLACK = 6;

const s = StyleSheet.create({
  card: { paddingTop: 14, paddingBottom: 14 - SLACK, paddingLeft: 20, paddingRight: 14, borderRadius: radius.lg, overflow: "hidden" },
  cardDone: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 14 - SLACK },
  grow: { flex: 1, paddingVertical: SLACK },
  tap: { minHeight: TOUCH, justifyContent: "center" },
  pill: { minHeight: TOUCH - 2 * SLACK, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingLeft: 11, paddingRight: 14, borderRadius: 999, overflow: "hidden" },
  tapRound: { minWidth: TOUCH, alignItems: "center" },
  round: { width: TOUCH - 2 * SLACK, paddingLeft: 0, paddingRight: 0 },
  full: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  pillTxt: { fontSize: 13, fontFamily: "PlusJakartaSans_700Bold" },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  strip: { position: "absolute", left: 0, top: 14, bottom: 14, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
  metaClip: { marginTop: 4, overflow: "hidden" },
  metaRow: { flexDirection: "row", flexWrap: "wrap", marginLeft: -DOT },
  next: { flexDirection: "row", flexShrink: 1 },
  meta: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  dot: { width: DOT, flexShrink: 0, textAlign: "center" },
  foot: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 - SLACK },
  stack: { alignItems: "flex-end", marginTop: 10 - SLACK },
  bar: { alignSelf: "stretch", minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10 },
  grow1: { flex: 1, alignSelf: "auto" },
  track: { flex: 1, height: 6, borderRadius: 999, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999 },
  barTxt: { fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
});
