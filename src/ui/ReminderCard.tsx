import { router } from "expo-router";
import { Bell } from "lucide-react-native";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import * as copy from "../copy";
import { whole } from "../engine/time";
import type { Mine } from "../engine/types";
import { clockText, whenText } from "../state/mine";
import { usePlan } from "../state/store";
import { DoneButton } from "./TaskCard";
import { useTheme } from "./ThemeProvider";
import { FADED, radius } from "./theme";

export const openReminder = (id: string) => router.push({ pathname: "/remind/[id]", params: { id } });

/** A reminder the user set: a bell, its name and when. No strip, progress or length: it is not a task. `day`: its day is known already, so only the time.
 * `narrow`: on the timeline, where the name needs the room, so the button is only its tick. */
export function ReminderCard({ r, now, day, narrow }: { r: Mine; now: number; day?: boolean; narrow?: boolean }) {
  const big = useWindowDimensions().fontScale > 1.2;
  const { c } = useTheme();
  const when = day ? clockText(r.at) : whenText(r.at, now);
  return (
    <View style={[s.card, { backgroundColor: c.surface, opacity: r.done ? FADED : 1 }, narrow && s.narrow, c.flat ? { borderWidth: 1, borderColor: c.line } : !r.done && s.shadow]}>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.mine.rowLabel(r.title, when, !!r.done)} onPress={() => openReminder(r.id)} style={({ pressed }) => [s.open, pressed && { opacity: 0.7 }]}>
        {!narrow && <View style={[s.bell, { backgroundColor: c.accentSoft }]}><Bell size={17} color={c.onAccentSoft} strokeWidth={2.2} /></View>}
        <View style={s.words}>
          <Text style={[s.title, { color: r.done ? c.ink2 : c.ink }]}>{r.title}</Text>
          <View style={s.line}>
            {narrow && <Bell size={14} color={c.ink2} strokeWidth={2.2} />}
            <Text style={[s.when, { color: c.ink2 }]}>{when}{r.lead > 0 && !r.done ? ` · ${whole(copy.mine.lead(r.lead, ""))}` : ""}</Text>
          </View>
        </View>
      </Pressable>
      <DoneButton round={narrow || big} title={r.title} done={!!r.done} onDone={(d) => usePlan.getState().finishMine(r.id, d)} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 12, paddingRight: 12, borderRadius: radius.lg },
  narrow: { paddingLeft: 18, paddingRight: 6, gap: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  open: { flex: 1, minHeight: 60, flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 10 },
  bell: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, gap: 1 },
  title: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  when: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium", fontVariant: ["tabular-nums"] },
});
