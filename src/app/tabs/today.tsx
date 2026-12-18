import { router } from "expo-router";
import { Play, Plus } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { fmtDur, fmtLong, planDay } from "../../engine/time";
import { planInputOf, usePlan } from "../../state/store";
import { emptyToday } from "../../state/voice";
import { Badge } from "../../ui/Badge";
import { Screen, ScreenTitle } from "../../ui/Screen";
import { useTheme } from "../../ui/ThemeProvider";
import { radius, space } from "../../ui/theme";
import { buildDay, nextLabel, nextUp, statusLine } from "../../ui/today/model";
import { NowCard } from "../../ui/today/NowCard";
import { Timeline } from "../../ui/today/Timeline";

/** The clock format is part of the screen's identity: switching 12/24-hour re-draws every time on it.
    (Times are formatted outside React, so the compiler's caching can't see the setting change.) */
export default function TodayRoute() {
  const clock = usePlan((st) => st.prefs.clock);
  return <Today key={clock} />;
}

function Today() {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const { now } = plan;
  const up = nextUp(plan.sessions, now);
  const upTask = up && plan.tasks.find((t) => t.id === up.taskId);
  const status = statusLine(plan.sessions, now);
  const parts = useMemo(() => (input ? buildDay(input, now) : []), [input, now]);
  const hasTasks = plan.tasks.length > 0;
  const label = up ? nextLabel(up, now) : "";

  const header = (
    <View>
      <ScreenTitle onHero kicker={fmtLong(planDay(now))} title={copy.tabs.today} face onFaceLongPress={__DEV__ ? () => router.push("/demo") : undefined} />
      {hasTasks && (
        <View style={[s.status, { borderBottomColor: "rgba(255,255,255,0.12)" }]}>
          <Text style={[s.statusTxt, { color: c.onHero2 }]} numberOfLines={1}>
            {status.count
              ? <><Text style={s.statusStrong}>{status.count} session{status.count === 1 ? "" : "s"} left</Text> · {fmtDur(status.minutes)}</>
              : <Text style={s.statusStrong}>{copy.today.nothingLeft}</Text>}
          </Text>
          <Badge status="ontrack" onHero />
        </View>
      )}
      {up && upTask ? (
        <NowCard session={up} task={upTask} label={label} onDone={() => usePlan.getState().finishSession(up.id, true)} />
      ) : (
        <View style={s.empty}>
          <Text style={[s.emptyTxt, { color: "#DCEDEC" }]}>{emptyToday(hasTasks)}</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push("/add")} style={({ pressed }) => [s.go, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
            <View style={[s.goIcon, { backgroundColor: c.primary }]}><Plus size={16} color={c.onPrimary} strokeWidth={2.4} /></View>
            <Text style={s.goTxt}>{copy.add.addATask}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  const minibar = up && upTask ? (
    <View style={s.mini}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.miniTitle} numberOfLines={1}>{upTask.title}</Text>
        <Text style={[s.miniSub, { color: c.onHero2 }]} numberOfLines={1}>{label === "Now" ? copy.today.focusingNow : label.replace("Next · ", "")}</Text>
      </View>
      <Pressable accessibilityRole="button" style={s.miniBtn}>
        <Play size={14} color="#0E2A2E" fill="#0E2A2E" />
        <Text style={s.miniBtnTxt}>{label === "Now" ? "Open" : "Start"}</Text>
      </Pressable>
    </View>
  ) : undefined;

  return (
    <Screen hero="today" header={header} minibar={minibar} minibarAfter={150}>
      {hasTasks ? <Timeline parts={parts} now={now} /> : <Text style={[s.placeholder, { color: c.ink2 }]}>{copy.today.planAppears}</Text>}
    </Screen>
  );
}

const s = StyleSheet.create({
  status: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2], paddingTop: 2, paddingBottom: space[4], marginBottom: space[4], borderBottomWidth: 1 },
  statusTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  statusStrong: { color: "#FFFFFF", fontFamily: "PlusJakartaSans_700Bold" },
  empty: { gap: 14, paddingTop: 4, paddingBottom: 2 },
  emptyTxt: { fontSize: 16, lineHeight: 23, fontFamily: "PlusJakartaSans_600SemiBold" },
  go: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, height: 54, borderRadius: radius.full, backgroundColor: "#FFFFFF" },
  goIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  goTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", color: "#0E2A2E" },
  placeholder: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium", marginTop: space[1] },
  mini: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 20, paddingRight: 12 },
  miniTitle: { fontSize: 15, lineHeight: 18, fontFamily: "PlusJakartaSans_700Bold", color: "#FFFFFF" },
  miniSub: { fontSize: 12.5, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  miniBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "#FFFFFF" },
  miniBtnTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_800ExtraBold", color: "#0E2A2E" },
});
