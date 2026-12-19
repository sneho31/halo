import { Pressable, StyleSheet, Text, View } from "react-native";
import { corrected, isActive } from "../engine/planner";
import { fmtDur, fmtTime, MIN, relDayLower, relSessionLower } from "../engine/time";
import type { Session, Task } from "../engine/types";
import { Badge } from "./Badge";
import { Tidying } from "./Tidying";
import { useTheme } from "./ThemeProvider";
import { radius } from "./theme";
import { typeLabel } from "./today/model";

/** A task's sessions still to come, in time order. */
export const plannedOf = (sessions: Session[], id: string) => sessions.filter((x) => x.taskId === id && isActive(x)).sort((a, b) => a.start - b.start);

/** "At risk" when what is planned plus what is done no longer covers what the task needs. */
export function taskStatus(t: Task, sessions: Session[]): "done" | "risk" | "ontrack" {
  if (t.done) return "done";
  const planned = plannedOf(sessions, t.id).reduce((a, x) => a + (x.end - x.start) / MIN, 0);
  return planned + t.doneMin + 14 < corrected(t) ? "risk" : "ontrack";
}

/** One task: title and status, due date, type and next session, and a progress bar. */
export function TaskCard({ task: t, sessions, now, onPress }: { task: Task; sessions: Session[]; now: number; onPress?: () => void }) {
  const { c } = useTheme();
  const st = taskStatus(t, sessions);
  const next = plannedOf(sessions, t.id).find((x) => x.end > now);
  const total = corrected(t);
  const strip = t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning;
  const meta = `Due ${relDayLower(t.deadline - 1, now)} · ${typeLabel[t.type]}${next && !t.done ? ` · Next ${relSessionLower(next.start, now)} ${fmtTime(next.start)}` : ""}`;
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [s.card, { backgroundColor: c.surface, opacity: pressed ? 0.92 : 1 }, c.flat ? { borderWidth: 1, borderColor: c.line } : s.shadow]}>
      <View style={[s.strip, { backgroundColor: strip }]} />
      <View style={s.top}>
        <Text style={[s.title, { color: c.ink }]} numberOfLines={1}>{t.title}</Text>
        <Tidying id={t.id} />
        {st === "done" ? <Badge status="ontrack" label="Done" /> : <Badge status={st} />}
      </View>
      <Text style={[s.meta, { color: c.ink2 }]}>{meta}</Text>
      {!t.done && (
        <View style={s.bar}>
          <View style={[s.track, { backgroundColor: c.surfaceSunk }]}>
            <View style={[s.fill, { backgroundColor: c.primary, width: `${Math.min(100, (t.doneMin / total) * 100)}%` }]} />
          </View>
          <Text style={[s.barTxt, { color: c.ink2 }]}>{fmtDur(t.doneMin)} of {fmtDur(total)}</Text>
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { paddingTop: 14, paddingBottom: 14, paddingLeft: 18, paddingRight: 16, borderRadius: radius.lg, overflow: "hidden" },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  strip: { position: "absolute", left: 0, top: 14, bottom: 14, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
  meta: { marginTop: 4, fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  track: { flex: 1, height: 8, borderRadius: 999, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999 },
  barTxt: { fontSize: 12.5, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
});
