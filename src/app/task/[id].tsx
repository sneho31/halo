import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft, Check, ChevronDown, Flag, Pencil, RotateCcw, Trash2 } from "lucide-react-native";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { corrected, isActive } from "../../engine/planner";
import { daysBetween, fmtDate, fmtDur, fmtRange, fmtTime, planDay, relDay, relSession, startOfDay, WD, weekday } from "../../engine/time";
import type { Priority, Task } from "../../engine/types";
import { usePlan } from "../../state/store";
import { Badge } from "../../ui/Badge";
import { Segmented } from "../../ui/Segmented";
import { SessionCount } from "../../ui/SessionCount";
import { byDay, isDone, lenMin, sessionsOf } from "../../ui/task/model";
import { Btn, Card, DayStrip, MarginCard, p, PlanCard } from "../../ui/task/parts";
import { taskStatus } from "../../ui/TaskCard";
import { useTheme } from "../../ui/ThemeProvider";
import { TOUCH } from "../../ui/theme";
import { typeLabel } from "../../ui/today/model";

/** The optional first action of a task, edited in place. */
function FirstStep({ t }: { t: Task }) {
  const { c } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => { if (draft !== null) usePlan.getState().editTask(t.id, { firstStep: draft }); setDraft(null); };
  if (draft !== null) {
    return (
      <View style={s.stepRow}>
        <TextInput autoFocus value={draft} onChangeText={setDraft} onSubmitEditing={save} accessibilityLabel="First step" placeholder="e.g. write the 3 main headings" placeholderTextColor={c.ink3}
          style={[s.stepInput, { color: c.ink, borderColor: c.lineStrong, backgroundColor: c.surface }]} />
        <Btn onPress={save}>Save</Btn>
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="button" onPress={() => setDraft(t.firstStep ?? "")} style={[s.step, { borderColor: c.line, backgroundColor: c.surface }]}>
      <Text style={[s.stepTxt, { color: t.firstStep ? c.ink : c.ink3 }]}>{t.firstStep ?? copy.add.firstStep}</Text>
      <Pencil size={16} color={c.ink3} />
    </Pressable>
  );
}

/** Edit plan: priority and the number of sessions. Shown in the page, under the plan card. */
function EditPlan({ t, total, onClose }: { t: Task; total: number; onClose: () => void }) {
  const { c } = useTheme();
  const { editTask } = usePlan.getState();
  return (
    <Card>
      <Text style={[p.h3, { color: c.ink }]}>Edit plan</Text>
      <View style={s.editRow}>
        <Text style={[s.stepTxt, { color: c.ink }]}>Priority</Text>
        <View style={{ width: 216 }}>
          <Segmented label="Task priority" value={t.priority} onChange={(v: Priority) => editTask(t.id, { priority: v })}
            options={[{ id: "low", label: "Low" }, { id: "normal", label: "Normal" }, { id: "high", label: "High" }]} />
        </View>
      </View>
      <SessionCount type={t.type} effort={total} asked={t.estimate} value={t.sessions} onChange={(n) => editTask(t.id, { sessions: n ?? null })} />
      <Btn kind="tonal" onPress={onClose}>Close</Btn>
    </Card>
  );
}

export default function TaskRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const clock = usePlan((st) => st.prefs.clock);
  return <TaskPage key={`${id}${clock}`} id={id} />;
}

/** A task's full page: the plan as a picture first, then the next session, then everything else. */
function TaskPage({ id }: { id: string }) {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { now, tasks, sessions } = usePlan(useShallow((x) => ({ now: x.now, tasks: x.tasks, sessions: x.sessions })));
  const { finishTask, deleteTask } = usePlan.getState();
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [shown, setShown] = useState<number[]>([]);
  const scroller = useRef<ScrollViewInstance>(null);
  const dayY = useRef<Record<number, number>>({});
  const listY = useRef(0);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/tasks"));

  const t = tasks.find((x) => x.id === id);
  const bar = (
    <View style={[s.bar, { paddingTop: insets.top, backgroundColor: c.bg, borderBottomColor: scrolled ? c.line : "transparent" }]}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={s.icon}><ArrowLeft size={22} color={c.ink} /></Pressable>
      <Text numberOfLines={1} style={[s.barTitle, { color: c.ink, opacity: scrolled ? 1 : 0 }]}>{t?.title}</Text>
    </View>
  );
  if (!t) return <View style={{ flex: 1, backgroundColor: c.bg }}>{bar}<Text style={[s.gone, { color: c.ink2 }]}>{copy.taskPage.gone}</Text></View>;

  const total = corrected(t);
  const st = taskStatus(t, sessions);
  const all = sessionsOf(sessions, id);
  const next = all.find((x) => isActive(x) && x.end > now);
  const left = daysBetween(now, t.deadline - 1);
  const strip = t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning;
  const jump = (day: number) => {
    setShown((x) => (x.includes(day) ? x : [...x, day]));
    setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, listY.current + (dayY.current[day] ?? 0) - 12), animated: true }), 60);
  };
  const h = (text: string, sub?: string) => <Text accessibilityRole="header" style={[s.h, { color: c.ink3 }]}>{text.toUpperCase()}{sub && <Text style={s.hSub}> · {sub}</Text>}</Text>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      {bar}
      <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={s.wrap} scrollEventThrottle={32} onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 70)}>
        <View style={s.head}>
          <View style={[s.kicker, { borderLeftColor: strip }]}><Text style={[s.kickerTxt, { color: c.ink2 }]}>{typeLabel[t.type]}</Text></View>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{t.title}</Text>
          <Text style={[s.due, { color: c.ink2 }]}>
            Due {WD[weekday(t.deadline - 1)]} {fmtDate(t.deadline - 1)}, {fmtTime(t.deadline)}
            {!t.done && <> · <Text style={{ color: c.ink, fontFamily: "PlusJakartaSans_800ExtraBold" }}>{left < 0 ? copy.taskPage.dateGone : left === 0 ? "today" : `${left} day${left > 1 ? "s" : ""} left`}</Text></>}
          </Text>
          {st === "done" ? <Badge status="ontrack" label="Done" /> : <Badge status={st} />}
        </View>

        {st === "risk" && (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/fit/[id]", params: { id: t.id } })}
            style={({ pressed }) => [s.fitBtn, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
            <Text style={[s.fitTxt, { color: c.onPrimary }]}>{copy.fit.open}</Text>
          </Pressable>
        )}

        <PlanCard t={t} all={all} total={total} now={now} onDay={jump} onEdit={() => setEditing(!editing)} />
        {editing && !t.done && <EditPlan t={t} total={total} onClose={() => setEditing(false)} />}

        {next && !t.done && (
          <Card soft>
            <View style={s.nextLabel}><View style={[s.nextDot, { borderColor: c.accentStrong }]} /><Text style={[s.kickerTxt, { color: c.onPrimarySoft }]}>{next.start <= now ? "Now" : `Next · ${relSession(next.start, now)}`}</Text></View>
            <Text style={[s.nextTime, { color: c.ink }]}>{fmtRange(next.start, next.end)}</Text>
            <Text style={[p.read, { color: c.ink2 }]}>{fmtDur(lenMin(next))} · session {all.indexOf(next) + 1} of {all.length}</Text>
          </Card>
        )}

        <MarginCard t={t} total={total} />

        <View style={s.list} onLayout={(e) => { listY.current = e.nativeEvent.layout.y; }}>
          {h("Sessions", "tap one for details")}
          {byDay(all).map((g) => {
            const label = relDay(g.day, planDay(now));
            const near = ["Today", "Tomorrow", "Yesterday"].includes(label);
            const n = g.list.filter(isDone).length;
            const past = g.day < planDay(now) && g.list.every((x) => !isActive(x));
            return (
              <View key={g.day} onLayout={(e) => { dayY.current[g.day] = e.nativeEvent.layout.y; }}>
                {past && !shown.includes(g.day) ? (
                  <Pressable accessibilityRole="button" onPress={() => setShown([...shown, g.day])} style={[s.past, { backgroundColor: c.surface, borderColor: c.line }]}>
                    <Check size={16} color={c.primary} strokeWidth={3} />
                    <Text style={[p.read, { flex: 1, color: c.ink2 }]}><Text style={[p.bold, { color: c.ink }]}>{label}</Text> · {n} session{n === 1 ? "" : "s"} done</Text>
                    <ChevronDown size={18} color={c.ink3} />
                  </Pressable>
                ) : <DayStrip day={g.day} label={label} near={near} list={g.list} all={all} nextId={next?.id} now={now} open={open} onOpen={(x) => setOpen(open === x ? null : x)} />}
              </View>
            );
          })}
          {!all.length && <Text style={[p.read, { color: c.ink2 }]}>{copy.taskPage.noSessions}</Text>}
        </View>

        {h("First step")}
        <FirstStep t={t} />
        <Text style={[s.said, { color: c.ink3 }]}>You said: “{t.source}”</Text>
      </ScrollView>
      <View style={[s.foot, { paddingBottom: insets.bottom + 12, backgroundColor: c.surface, borderTopColor: c.line }]}>
        {t.done ? <Btn grow kind="outline" icon={RotateCcw} onPress={() => finishTask(id, false)}>Reopen task</Btn>
          : <Btn grow icon={Check} onPress={() => finishTask(id, true)}>Mark task done</Btn>}
        <Btn kind="outline" icon={Trash2} onPress={() => { deleteTask(id); back(); }}>Delete</Btn>
      </View>
    </KeyboardAvoidingView>
  );
}

const B = "PlusJakartaSans_700Bold", X = "PlusJakartaSans_800ExtraBold";
const s = StyleSheet.create({
  fitBtn: { minHeight: 48, borderRadius: 999, alignItems: "center", justifyContent: "center", marginTop: -4 },
  fitTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold" },
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, borderBottomWidth: 1 },
  barTitle: { flex: 1, fontSize: 16, fontFamily: X }, icon: { width: TOUCH, height: 52, alignItems: "center", justifyContent: "center" },
  wrap: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 96, gap: 12 }, head: { alignItems: "flex-start", gap: 8, paddingBottom: 4 },
  kicker: { paddingLeft: 10, borderLeftWidth: 4 }, kickerTxt: { fontSize: 13, fontFamily: B }, title: { fontSize: 27, lineHeight: 32, fontFamily: X },
  due: { fontSize: 14.5, lineHeight: 20, fontFamily: "PlusJakartaSans_600SemiBold" },
  h: { marginTop: 12, fontSize: 13, letterSpacing: 0.8, fontFamily: X }, hSub: { letterSpacing: 0, fontFamily: "PlusJakartaSans_600SemiBold" },
  list: { gap: 12 }, past: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 },
  nextLabel: { flexDirection: "row", alignItems: "center", gap: 8 }, nextDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5 }, nextTime: { marginTop: 8, fontSize: 24, lineHeight: 30, fontFamily: X },
  editRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 60 },
  step: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 }, stepTxt: { flex: 1, fontSize: 15, fontFamily: B },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 8 }, stepInput: { flex: 1, height: TOUCH, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_500Medium" },
  said: { marginTop: 6, fontSize: 12.5, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" }, gone: { padding: 20, fontSize: 15, fontFamily: "PlusJakartaSans_500Medium" },
  foot: { flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1 },
});
