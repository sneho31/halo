import { router } from "expo-router";
import { ChevronLeft, ChevronRight, CircleCheck, Lock } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { dayCapacity } from "../../engine/planner";
import { addDays, fmtDate, fmtDur, mondayOf, planDay, WD, MIN } from "../../engine/time";
import { planInputOf, usePlan } from "../../state/store";
import { Badge } from "../../ui/Badge";
import { Hatch } from "../../ui/Hatch";
import { Screen, ScreenTitle } from "../../ui/Screen";
import { TaskCard, taskStatus } from "../../ui/TaskCard";
import { useTheme } from "../../ui/ThemeProvider";
import { radius, space } from "../../ui/theme";

/** "0 h", "2 h", "3 h 15 m": the load rows always show hours. */
const fmtH = (min: number) => { const m = Math.round(min); return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ""}`; };

/** One day: a bar from a shared left edge, a tick at the day's limit, and the numbers in words. */
function LoadRow({ day, date, load, cap, scale, today, rest, risk }: {
  day: string; date: string; load: number; cap: number; scale: number; today: boolean; rest: boolean; risk: boolean;
}) {
  const { c } = useTheme();
  const full = load >= cap && cap > 0;
  return (
    <View accessible accessibilityLabel={`${day} ${date}, ${rest ? copy.week.rest : `${fmtH(load)} of ${fmtH(cap)}${full ? ", full" : ""}`}`}
      style={[s.load, today && [{ backgroundColor: c.surface }, c.flat ? { borderWidth: 1, borderColor: c.line } : s.shadow]]}>
      <View style={{ minWidth: 48 }}>
        <Text style={[s.day, { color: c.ink }]}>{day}</Text>
        <Text style={[s.date, { color: c.ink3 }]}>{date}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={[s.track, { backgroundColor: rest ? "transparent" : c.surfaceSunk }, rest && { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, overflow: "hidden" }]}>
          {rest ? (
            <Hatch color={c.surfaceSunk} period={10} stripe={6} />
          ) : (
            <>
              <View style={[s.fill, { width: `${Math.min(100, (load / scale) * 100)}%`, backgroundColor: risk ? c.accent : c.primary }]} />
              <View style={[s.cap, { left: `${Math.min(100, (cap / scale) * 100)}%`, backgroundColor: c.ink2 }]} />
            </>
          )}
        </View>
        <View style={s.text}>
          <Text style={[s.num, { color: c.ink2 }]}>{rest ? copy.week.rest : `${fmtH(load)} of ${fmtH(cap)}`}</Text>
          {!rest && (risk ? <Badge status="risk" /> : full ? (
            <View style={s.state}><Lock size={13} color={c.ink2} strokeWidth={2} /><Text style={[s.num, { color: c.ink2 }]}>Full</Text></View>
          ) : (
            <View style={s.state}><CircleCheck size={13} color={c.onOkSoft} strokeWidth={2} /><Text style={[s.num, { color: c.onOkSoft }]}>On track</Text></View>
          ))}
        </View>
      </View>
    </View>
  );
}

/** The clock format is part of the screen's identity: switching 12/24-hour re-draws every time on it.
    (Times are formatted outside React, so the compiler's caching can't see the setting change.) */
export default function WeekRoute() {
  const clock = usePlan((st) => st.prefs.clock);
  return <Week key={clock} />;
}

function Week() {
  const { c } = useTheme();
  const plan = usePlan(useShallow((st) => ({ now: st.now, profile: st.profile, tasks: st.tasks, sessions: st.sessions, commitments: st.commitments })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const [offset, setOffset] = useState(0);
  const { now } = plan;
  const mon = addDays(mondayOf(planDay(now)), offset * 7);

  const rows = useMemo(() => {
    if (!input) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      const load = plan.sessions.filter((x) => planDay(x.start) === d && x.state !== "moved").reduce((a, x) => a + (x.end - x.start) / MIN, 0);
      const cap = dayCapacity(d, input);
      return { d, load, cap: cap.capacity, rest: cap.rest && load === 0 };
    });
  }, [input, mon, plan.sessions]);
  const total = rows.reduce((a, r) => a + r.load, 0);
  const capTotal = rows.reduce((a, r) => a + r.cap, 0);
  const scale = Math.max(8 * 60, ...rows.map((r) => Math.max(r.load, r.cap)));
  const due = plan.tasks.filter((t) => !t.done && t.deadline >= mon && t.deadline < addDays(mon, 7)).sort((a, b) => a.deadline - b.deadline);
  // tasks due this week that don't fully fit: their deadline day shows "At risk" (3.9), in apricot, never red
  const risky = due.filter((t) => taskStatus(t, plan.sessions) === "risk");
  const riskDays = new Set(risky.map((t) => planDay(t.deadline - 1)));

  const nav = (
    <View style={s.nav}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous week" disabled={offset <= 0} onPress={() => setOffset(offset - 1)} style={[s.iconBtn, offset <= 0 && { opacity: 0.35 }]}>
        <ChevronLeft size={20} color={c.ink2} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Next week" disabled={offset >= 2} onPress={() => setOffset(offset + 1)} style={[s.iconBtn, offset >= 2 && { opacity: 0.35 }]}>
        <ChevronRight size={20} color={c.ink2} />
      </Pressable>
    </View>
  );

  return (
    <Screen header={<ScreenTitle kicker={`${fmtDate(mon)} – ${fmtDate(addDays(mon, 6))}`} title={offset === 0 ? "This week" : offset === 1 ? "Next week" : "Week"} right={nav} />}>
      <View style={s.sum}>
        <Text>
          <Text style={[s.big, { color: c.ink }]}>{fmtDur(total)}</Text>
          <Text style={[s.small, { color: c.ink2 }]}> planned of {fmtDur(capTotal)}</Text>
        </Text>
        <Text style={[s.small, { color: c.ink2 }]}>{copy.week.explain}</Text>
      </View>
      {total === 0 && due.length === 0 && (
        <View style={[s.emptyCard, { backgroundColor: c.surface, borderColor: c.line }, c.flat && { borderWidth: 1 }]}>
          {offset === 0 && <Text style={[s.emptyTitle, { color: c.ink }]}>{copy.empty.week.title}</Text>}
          <Text style={[s.emptyTxt, { color: c.ink2 }]}>{offset === 0 ? copy.empty.week.body : copy.empty.weekNext}</Text>
          {offset === 0 && (
            <Pressable accessibilityRole="button" onPress={() => router.push("/add")} style={({ pressed }) => [s.emptyBtn, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
              <Text style={[s.emptyBtnTxt, { color: c.onPrimary }]}>{copy.empty.week.action}</Text>
            </Pressable>
          )}
        </View>
      )}
      {risky.length > 0 && (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/fit/[id]", params: { id: risky[0].id } })}
          style={({ pressed }) => [s.riskNote, { backgroundColor: c.accentSoft, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[s.riskTxt, { color: c.onAccentSoft }]}>{copy.week.riskNote(risky.length, risky[0].title)}</Text>
          <Text style={[s.riskLink, { color: c.onAccentSoft }]}>{copy.fit.open} ›</Text>
        </Pressable>
      )}
      <View style={{ gap: 2 }}>
        {rows.map((r) => (
          <LoadRow key={r.d} day={WD[new Date(r.d).getDay()]} date={fmtDate(r.d)} load={r.load} cap={r.cap} scale={scale}
            today={r.d === planDay(now)} rest={r.rest && !riskDays.has(r.d)} risk={riskDays.has(r.d)} />
        ))}
      </View>
      {due.length > 0 && (
        <>
          <View style={s.partHead}>
            <Text accessibilityRole="header" style={[s.partTxt, { color: c.ink2 }]}>{copy.week.dueThisWeek}</Text>
            <View style={[s.partLine, { backgroundColor: c.line }]} />
          </View>
          <View style={{ gap: space[3] }}>
            {due.map((t) => <TaskCard key={t.id} task={t} sessions={plan.sessions} now={now} onPress={() => router.push({ pathname: "/task/[id]", params: { id: t.id } })} />)}
          </View>
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  nav: { flexDirection: "row", gap: 2 },
  emptyCard: { gap: 12, padding: 16, borderRadius: radius.lg, marginBottom: 6 },
  emptyTitle: { fontSize: 17, lineHeight: 23, fontFamily: "PlusJakartaSans_800ExtraBold" },
  emptyTxt: { fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
  emptyBtn: { minHeight: 46, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  emptyBtnTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold" },
  riskNote: { gap: 4, padding: 14, borderRadius: radius.md + 2, marginBottom: 6 },
  riskTxt: { fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_600SemiBold" },
  riskLink: { fontSize: 14, fontFamily: "PlusJakartaSans_800ExtraBold" },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  sum: { gap: 2, marginTop: -space[3] },
  big: { fontSize: 30, lineHeight: 36, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.9, fontVariant: ["tabular-nums"] },
  small: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  load: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  day: { fontSize: 15, lineHeight: 17, fontFamily: "PlusJakartaSans_800ExtraBold" },
  date: { fontSize: 12, lineHeight: 15, fontFamily: "PlusJakartaSans_600SemiBold" },
  track: { height: 10, borderRadius: 999 },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 999 },
  cap: { position: "absolute", top: -4, bottom: -4, width: 2, marginLeft: -1, borderRadius: 2 },
  text: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 7 },
  num: { fontSize: 12.5, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  state: { flexDirection: "row", alignItems: "center", gap: 4 },
  partHead: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: space[2] },
  partTxt: { fontSize: 13, fontFamily: "PlusJakartaSans_700Bold" },
  partLine: { flex: 1, height: 1 },
});
