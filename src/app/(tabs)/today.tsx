import { router } from "expo-router";
import { Play, Plus } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { addDays, dayKey, fmtDur, fmtLong, MIN, planDay, weekday } from "../../engine/time";
import { stripEvents } from "../../calendar/rules";
import { CalendarCards, CalStrip } from "../../ui/calendar/parts";
import { planInputOf, usePlan } from "../../state/store";
import { checkInDue } from "../../state/checkin";
import { clock } from "../../engine/focus";
import { runState, type FocusRun } from "../../engine/focusRun";
import { useClock } from "../../ui/useClock";
import type { NowLive } from "../../ui/today/NowCard";
import type { Session } from "../../engine/types";
import { emptyToday } from "../../state/voice";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { taskStatus } from "../../ui/TaskCard";
import { Screen, ScreenTitle } from "../../ui/Screen";
import { useTheme } from "../../ui/ThemeProvider";
import { withClock } from "../../ui/withClock";
import { radius, space } from "../../ui/theme";
import { buildDay, nextLabel, nextUp, statusLine } from "../../ui/today/model";
import { NowCard } from "../../ui/today/NowCard";
import { openTask, Timeline } from "../../ui/today/Timeline";

/** The clock format is part of the screen's identity: switching 12/24-hour re-draws every time on it.
    (Times are formatted outside React, so the compiler's caching can't see the setting change.) */

function Today() {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments, calBlocks: s.calBlocks })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const { now } = plan;
  const reminders = usePlan((s) => s.mine);
  const up = nextUp(plan.sessions, now);
  const upTask = up && plan.tasks.find((t) => t.id === up.taskId);
  const status = statusLine(plan.sessions, now);
  // any task that doesn't fully fit before its deadline: the badge says so and opens Make it fit
  const risky = useMemo(() => plan.tasks.filter((t) => taskStatus(t, plan.sessions) === "risk"), [plan.tasks, plan.sessions]);
  const parts = useMemo(() => (input ? buildDay(input, now, reminders) : []), [input, now, reminders]);
  const hasTasks = plan.tasks.length > 0;
  const label = up ? nextLabel(up, now) : "";
  const run = usePlan((st) => st.focusRun);
  const mine = !!up && run?.sessionId === up.id;
  const clockNow = useClock(1000, mine || up?.state === "started");
  const { live, liveLabel } = liveOf(up, mine ? run : null, clockNow);
  const prefs = usePlan(useShallow((st) => ({ checkinAt: st.prefs.checkinAt, checkedIn: st.prefs.checkedIn })));
  const checkDue = !!input && checkInDue(input, now, prefs.checkinAt, prefs.checkedIn);
  const cal = usePlan(useShallow((st) => ({ s: st.cal, events: st.calEvents, choices: st.calChoices })));
  const today = planDay(now);
  // a rest day with open work: one tap makes it a work day, just this once
  const restToday = !!input && hasTasks && input.profile.restDays.includes(weekday(today)) && !(input.overrides[dayKey(today)] > 0) && plan.tasks.some((t) => !t.done);
  const strip = useMemo(() => (cal.s.connected ? stripEvents(cal.events, cal.s, cal.choices, today, addDays(today, 1)) : []), [cal, today]);

  const header = (
    <View>
      <ScreenTitle onHero kicker={fmtLong(planDay(now))} title={copy.tabs.today} face onFaceLongPress={() => router.push("/history")} />
      {hasTasks && (
        <View style={[s.status, { borderBottomColor: "rgba(255,255,255,0.12)" }]}>
          <Text style={[s.statusTxt, { color: c.onHero2 }]} numberOfLines={2}>
            {status.count
              ? <><Text style={s.statusStrong}>{status.count} session{status.count === 1 ? "" : "s"} left</Text> · {fmtDur(status.minutes)}</>
              : <Text style={s.statusStrong}>{copy.today.nothingLeft}</Text>}
          </Text>
          {risky.length ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${copy.today.needsLook}. ${copy.week.riskNote(risky.length, risky[0].title)}`} hitSlop={12}
              onPress={() => router.push({ pathname: "/fit/[id]", params: { id: risky[0].id } })}>
              <Badge status="risk" label={copy.today.needsLook} onHero />
            </Pressable>
          ) : <Badge status="ontrack" onHero />}
        </View>
      )}
      {up && upTask ? (
        <NowCard session={up} task={upTask} label={liveLabel ?? label} live={live} onOpen={() => openTask(upTask.id, up.id)}
          onStart={() => { usePlan.getState().startFocus(up.id); router.push("/focus"); }}
          onDone={() => usePlan.getState().finishSession(up.id, true)} onMove={() => router.push({ pathname: "/move/[id]", params: { id: up.id } })} />
      ) : (
        <View style={s.empty}>
          <Text style={[s.emptyTxt, { color: c.pale }]}>{emptyToday(hasTasks)}</Text>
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
      <Pressable accessibilityRole="button" hitSlop={{ top: 10, bottom: 10 }} onPress={() => openTask(upTask.id, up.id)} style={({ pressed }) => [s.miniName, pressed && { opacity: 0.7 }]}>
        <Text style={s.miniTitle} numberOfLines={1} maxFontSizeMultiplier={MINI_MAX}>{upTask.title}</Text>
        <Text style={[s.miniSub, { color: c.onHero2 }]} numberOfLines={1} maxFontSizeMultiplier={MINI_MAX}>{label === "Now" ? (live?.paused ? copy.today.focusPaused : copy.today.focusingNow) : label.replace("Next · ", "")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label === "Now" ? "Open" : "Start"} ${upTask.title}`} hitSlop={{ top: 5, bottom: 5 }}
        onPress={() => { if (usePlan.getState().focusRun?.sessionId !== up.id) usePlan.getState().startFocus(up.id); router.push("/focus"); }} style={s.miniBtn}>
        <Play size={14} color="#0E2A2E" fill="#0E2A2E" />
        <Text style={s.miniBtnTxt} maxFontSizeMultiplier={MINI_MAX}>{label === "Now" ? "Open" : "Start"}</Text>
      </Pressable>
    </View>
  ) : undefined;

  return (
    <Screen hero="today" header={header} minibar={minibar} minibarAfter={150}>
      {restToday && (
        <View style={[s.check, { backgroundColor: c.surfaceTint }, c.flat && { borderWidth: 1, borderColor: c.line }]}>
          <View style={{ flex: 1 }}>
            <Text style={[s.checkTitle, { color: c.ink }]}>{copy.today.restTitle}</Text>
            <Text style={[s.checkSub, { color: c.ink2 }]}>{copy.today.restBody}</Text>
          </View>
          <Button kind="tonal" onPress={() => usePlan.getState().workToday()}>{copy.today.workToday}</Button>
        </View>
      )}
      {checkDue && (
        <View style={[s.check, { backgroundColor: c.surfaceTint }, c.flat && { borderWidth: 1, borderColor: c.line }]}>
          <View style={{ flex: 1 }}>
            <Text style={[s.checkTitle, { color: c.ink }]}>{copy.checkIn.title}</Text>
            <Text style={[s.checkSub, { color: c.ink2 }]}>{copy.checkIn.card}</Text>
          </View>
          <Button onPress={() => router.push("/checkin")}>{copy.checkIn.open}</Button>
        </View>
      )}
      <CalendarCards />
      <CalStrip items={strip} />
      {hasTasks || cal.s.connected || reminders.some((r) => planDay(r.at) === today) ? <Timeline parts={parts} now={now} /> : <Text style={[s.placeholder, { color: c.ink2 }]}>{copy.today.planAppears}</Text>}
    </Screen>
  );
}

/** the slim bar keeps its 56 dp height: its text grows with the phone's text size, up to this much */
const MINI_MAX = 1.3;

const s = StyleSheet.create({
  status: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2], paddingTop: 2, paddingBottom: space[4], marginBottom: space[4], borderBottomWidth: 1 },
  statusTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  statusStrong: { color: "#FFFFFF", fontFamily: "PlusJakartaSans_700Bold" },
  empty: { gap: 14, paddingTop: 4, paddingBottom: 2 },
  emptyTxt: { fontSize: 16, lineHeight: 23, fontFamily: "PlusJakartaSans_600SemiBold" },
  go: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 52, paddingVertical: 6, borderRadius: radius.full, backgroundColor: "#FFFFFF" },
  goIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  goTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", color: "#0E2A2E" },
  check: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 20, marginBottom: 2 },
  checkTitle: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_700Bold" },
  checkSub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  placeholder: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium", marginTop: space[1] },
  mini: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 20, paddingRight: 12 },
  miniName: { flex: 1, minWidth: 0 },
  miniTitle: { fontSize: 15, lineHeight: 18, fontFamily: "PlusJakartaSans_700Bold", color: "#FFFFFF" },
  miniSub: { fontSize: 12, lineHeight: 15, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  miniBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "#FFFFFF" },
  miniBtnTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_800ExtraBold", color: "#0E2A2E" },
});

/** The Today card while a session's timer runs, or while a session is under way without it. */
function liveOf(up: Session | undefined, run: FocusRun | null, now: number): { live?: NowLive; liveLabel?: string } {
  if (!up) return {};
  const { pauseFocus, endFocus, startFocus, finishSession } = usePlan.getState();
  const open = () => router.push("/focus");
  if (run) {
    const st = runState(run, now);
    const g = run.segs[st.seg];
    const focused = fmtDur(Math.round(st.focused / 60));
    return {
      liveLabel: st.finished ? copy.focus.complete : g.kind === "focus" ? copy.focus.liveRound(st.round, st.rounds) : copy.focus.liveBreak,
      live: { time: clock(st.left), progress: st.finished ? 1 : st.progress, paused: st.paused, over: st.finished, caption: st.finished ? copy.focus.focused(focused) : g.kind === "focus" ? copy.focus.leftRound(focused) : copy.focus.leftBreak(focused),
        onOpen: open, onPause: pauseFocus, onDone: () => endFocus("done") },
    };
  }
  if (up.state === "started") {
    const len = (up.end - up.start) / MIN, left = Math.max(0, (up.end - now) / MIN);
    const go = () => { startFocus(up.id); open(); };
    return { liveLabel: copy.focus.inProgress, live: { time: fmtDur(Math.round(left)), caption: copy.focus.leftPlanned, progress: 1 - left / len, onOpen: go, onPause: go, onDone: () => finishSession(up.id, true) } };
  }
  return {};
}

export default withClock(Today);
