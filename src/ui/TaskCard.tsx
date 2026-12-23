import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { corrected, isActive, ownShort } from "../engine/planner";
import { fmtDur, fmtTime, relDayLower, relSessionLower } from "../engine/time";
import type { Session, Task } from "../engine/types";
import * as copy from "../copy";
import { Badge } from "./Badge";
import { Tidying } from "./Tidying";
import { useTheme } from "./ThemeProvider";
import { FADED, radius } from "./theme";
import { typeLabel } from "./today/model";

/** A task's sessions still to come, in time order. */
export const plannedOf = (sessions: Session[], id: string) => sessions.filter((x) => x.taskId === id && isActive(x)).sort((a, b) => a.start - b.start);

/** "At risk" when what is planned plus what is done no longer covers the user's own hours. A smaller margin is not a risk. */
export function taskStatus(t: Task, sessions: Session[]): "done" | "risk" | "ontrack" {
  if (t.done) return "done";
  if (t.open) return "ontrack";   // no deadline: the rest simply goes in the weeks after
  return ownShort(t, sessions) > 0 ? "risk" : "ontrack";
}

/** One task: title and status, due date, type and next session, and a progress bar. */
export function TaskCard({ task: t, sessions, now, onPress }: { task: Task; sessions: Session[]; now: number; onPress?: () => void }) {
  const { c } = useTheme();
  const big = useWindowDimensions().fontScale >= 1.5;   // large text: the title may take two lines next to its badge
  const st = taskStatus(t, sessions);
  const next = plannedOf(sessions, t.id).find((x) => x.end > now);
  const total = corrected(t);
  const strip = t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning;
  const meta = `${t.open ? copy.taskPage.noDeadline : `Due ${relDayLower(t.deadline - 1, now)}`} · ${typeLabel[t.type]}`;
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [s.card, { backgroundColor: c.surface, opacity: (t.done ? FADED : 1) * (pressed ? 0.92 : 1) }, c.flat ? { borderWidth: 1, borderColor: c.line } : !t.done && s.shadow]}>
      <View style={[s.strip, { backgroundColor: strip }]} />
      <View style={s.top}>
        <Text style={[s.title, { color: c.ink }]} numberOfLines={big ? 2 : 1}>{t.title}</Text>
        <Tidying id={t.id} />
        {/* no "On track" on every card: a tag here means the task needs a look, or is done */}
        {st === "done" ? <Badge status="ontrack" label="Done" /> : st === "risk" && <Badge status="risk" />}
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

/** Room for the dot between two parts of a line. When "Next…" goes to a second line, its dot is left of the text, cut off. */
const DOT = 9;

const s = StyleSheet.create({
  card: { paddingTop: 14, paddingBottom: 14, paddingLeft: 18, paddingRight: 16, borderRadius: radius.lg, overflow: "hidden" },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  strip: { position: "absolute", left: 0, top: 14, bottom: 14, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
  metaClip: { marginTop: 4, overflow: "hidden" },
  metaRow: { flexDirection: "row", flexWrap: "wrap", marginLeft: -DOT },
  next: { flexDirection: "row", flexShrink: 1 },
  meta: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  dot: { width: DOT, flexShrink: 0, textAlign: "center" },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  track: { flex: 1, height: 8, borderRadius: 999, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999 },
  barTxt: { fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
});
