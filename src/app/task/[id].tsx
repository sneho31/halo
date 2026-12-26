import { router, useLocalSearchParams } from "expo-router";
import { Check, ChevronDown, Pencil, RotateCcw, Trash2 } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { corrected, isActive } from "../../engine/planner";
import { addDays, atMinutes, daysBetween, fmtDate, fmtDur, fmtRange, fmtTime, MIN, planDay, relDay, relSession, startOfDay, WD, weekday } from "../../engine/time";
import type { Task } from "../../engine/types";
import { usePlan } from "../../state/store";
import { Badge } from "../../ui/Badge";
import { PageBar } from "../../ui/Header";
import { Button } from "../../ui/Button";
import { Pill, ToggleRow } from "../../ui/kit";
import { feel } from "../../ui/feel";
import { KeyboardScroll, useKeepAbove } from "../../ui/KeyboardScroll";
import { openWindow } from "../../state/service";
import { SessionCount } from "../../ui/SessionCount";
import { PickBoxes } from "../../ui/pick/PickBoxes";
import { LengthInput } from "../../ui/task/Fields";
import { byDay, isDone, lenMin, sessionsOf } from "../../ui/task/model";
import { Btn, Card, DayStrip, MarginCard, p, PlanCard } from "../../ui/task/parts";
import { taskStatus } from "../../ui/TaskCard";
import { useTheme } from "../../ui/ThemeProvider";
import { TOUCH } from "../../ui/theme";
import { typingColors } from "../../ui/typing";
import { typeLabel } from "../../ui/today/model";

/** The task's name. Only the pen starts renaming, so a stray tap on the title does nothing. */
function Title({ t }: { t: Task }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const name = useRef<string | null>(null);   // what is typed, until it is saved
  const save = useCallback(() => {
    const v = name.current?.replace(/\s+/g, " ").trim();
    name.current = null;
    if (v && v !== usePlan.getState().tasks.find((x) => x.id === t.id)?.title) usePlan.getState().editTask(t.id, { title: v });   // left empty: the old name stays
  }, [t.id]);
  useEffect(() => save, [save]);   // going back while typing keeps the new name too
  const close = () => { save(); setOpen(false); };
  if (open) {
    return (
      <View style={s.titleRow}>
        <TextInput autoFocus selectTextOnFocus multiline submitBehavior="blurAndSubmit" defaultValue={t.title} onChangeText={(v) => { name.current = v; }} onBlur={close} returnKeyType="done"
          accessibilityLabel={copy.taskPage.name} {...typingColors(c)} style={[s.titleInput, { color: c.ink, borderColor: c.primary, backgroundColor: c.surface }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={copy.taskPage.save} onPress={close} style={s.pen}><Check size={22} color={c.primary} strokeWidth={2.6} /></Pressable>
      </View>
    );
  }
  return (
    <View style={s.titleRow}>
      <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{t.title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.taskPage.rename} onPress={() => { feel("light"); setOpen(true); }} style={({ pressed }) => [s.pen, s.penUp, pressed && { opacity: 0.5 }]}>
        <Pencil size={19} color={c.ink3} />
      </Pressable>
    </View>
  );
}

/** The optional first action of a task, edited in place. */
function FirstStep({ t }: { t: Task }) {
  const { c } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => { if (draft !== null) usePlan.getState().editTask(t.id, { firstStep: draft }); setDraft(null); };
  if (draft !== null) {
    return (
      <View style={s.stepRow}>
        <TextInput autoFocus value={draft} onChangeText={setDraft} onSubmitEditing={save} accessibilityLabel={copy.taskPage.firstStepHead} placeholder={copy.add.stepExample} placeholderTextColor={c.ink3}
          style={[s.stepInput, { color: c.ink, borderColor: c.lineStrong, backgroundColor: c.surface }]} />
        <Btn onPress={save}>{copy.taskPage.save}</Btn>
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

/** The lengths to tap; any other is typed. */
const EFFORTS = [30, 60, 120, 180];
/** The end of a day: a task due on Friday has all of Friday. */
const DAY_END = 1439;

/** Edit the task: its name, when it's due, how long it takes, urgent and the number of sessions. Shown under the plan card. */
function EditTask({ t, total, now, onClose }: { t: Task; total: number; now: number; onClose: () => void }) {
  const { c } = useTheme();
  const { editTask } = usePlan.getState();
  const [name, setName] = useState(t.title);
  const saveName = () => { const v = name.trim(); if (v && v !== t.title) editTask(t.id, { title: v }); else setName(t.title); };
  const keepAbove = useKeepAbove();
  const nameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const today = startOfDay(now);
  const dueMin = Math.round((t.deadline - startOfDay(t.deadline)) / MIN) || DAY_END;
  const day = startOfDay(t.deadline - 1);
  /** Picking a day keeps the time of day, unless that is over already. */
  const setDue = (d: number, min = dueMin) => {
    const at = atMinutes(d, min);
    if (at !== t.deadline || t.open) editTask(t.id, { deadline: at > now ? at : atMinutes(d, DAY_END), open: false });
  };
  return (
    <Card>
      <Text style={[p.h3, { color: c.ink }]}>{copy.taskPage.editTitle}</Text>
      <Text style={[s.editLabel, { color: c.ink2 }]}>{copy.taskPage.name}</Text>
      <TextInput value={name} onChangeText={setName} onEndEditing={saveName} onSubmitEditing={saveName} returnKeyType="done" accessibilityLabel={copy.taskPage.name}
        ref={nameInput} onFocus={() => { if (nameInput.current) keepAbove(nameInput.current); }}
        style={[s.nameInput, { color: c.ink, borderColor: c.lineStrong, backgroundColor: c.surface }]} />
      <PickBoxes day={t.open ? null : day} min={t.open ? null : dueMin} now={now} dayLabel={copy.add.dueDate} timeLabel={copy.add.dueTime}
        refuse={(m) => (atMinutes(day, m || DAY_END) <= now ? copy.taskPage.timePast : null)} onDay={setDue} onTime={(m) => setDue(day, m || DAY_END)} />
      <View style={s.pills}>
        <Pill tight pressed={!t.open && day === today} onPress={() => { feel("light"); setDue(today); }}>{copy.add.dueToday}</Pill>
        <Pill tight pressed={!t.open && day === addDays(today, 1)} onPress={() => { feel("light"); setDue(addDays(today, 1)); }}>{copy.add.dueTomorrow}</Pill>
        <Pill tight pressed={!!t.open} onPress={() => { feel("light"); if (!t.open) editTask(t.id, { deadline: openWindow(now), open: true }); }}>{copy.taskPage.noDeadline}</Pill>
      </View>
      <Text style={[s.editLabel, { color: c.ink2 }]}>{copy.add.howLong}</Text>
      <LengthInput value={t.estimate} onChange={(m) => editTask(t.id, { estimate: m, sessions: null })} />
      <View style={s.pills}>
        {EFFORTS.map((m) => (
          <Pill tight key={m} pressed={t.estimate === m} onPress={() => { feel("light"); if (m !== t.estimate) editTask(t.id, { estimate: m, sessions: null }); }}>{fmtDur(m)}</Pill>
        ))}
      </View>
      <SessionCount type={t.type} effort={total} asked={t.estimate} value={t.sessions} onChange={(n) => editTask(t.id, { sessions: n ?? null })} />
      <ToggleRow title={copy.add.urgent} sub={copy.add.urgentSub} value={!!t.urgent} onChange={(v) => editTask(t.id, { urgent: v })} last />
      <Btn kind="tonal" onPress={onClose}>{copy.taskPage.close}</Btn>
    </Card>
  );
}

export default function TaskRoute() {
  const { id, session } = useLocalSearchParams<{ id: string; session?: string }>();
  const clock = usePlan((st) => st.prefs.clock);
  return <TaskPage key={`${id}${clock}`} id={id} session={session} />;
}

/** A task's full page: the plan as a picture first, then the next session, then everything else. `session`: the one it was opened from, its buttons open. */
function TaskPage({ id, session }: { id: string; session?: string }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { now, tasks, sessions } = usePlan(useShallow((x) => ({ now: x.now, tasks: x.tasks, sessions: x.sessions })));
  const { finishTask, deleteTask } = usePlan.getState();
  const [open, setOpen] = useState<string | null>(session ?? null);
  const [editing, setEditing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [shown, setShown] = useState<number[]>([]);
  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const y = useSharedValue(0);
  useAnimatedReaction(() => y.get() > 70, (now, was) => { if (now !== was) scheduleOnRN(setScrolled, now); });
  const dayY = useRef<Record<number, number>>({});
  const listY = useRef(0);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/tasks"));

  const t = tasks.find((x) => x.id === id);
  const bar = <PageBar title={t?.title ?? ""} scrolled={scrolled} onBack={back} />;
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
      <KeyboardScroll scroller={scroller} offset={y} contentContainerStyle={s.wrap}>
        <View style={s.head}>
          <View style={[s.kicker, { borderLeftColor: strip }]}><Text style={[s.kickerTxt, { color: c.ink2 }]}>{typeLabel[t.type]}</Text></View>
          <Title t={t} />
          <Text style={[s.due, { color: c.ink2 }]}>
            {t.open ? copy.taskPage.noDeadline : `Due ${WD[weekday(t.deadline - 1)]} ${fmtDate(t.deadline - 1)}, ${fmtTime(t.deadline)}`}
            {!t.done && !t.open && <> · <Text style={{ color: c.ink, fontFamily: "PlusJakartaSans_800ExtraBold" }}>{left < 0 ? copy.taskPage.dateGone : left === 0 ? copy.taskPage.dueToday : copy.taskPage.daysLeft(left)}</Text></>}
          </Text>
          {st === "done" ? <Badge status="ontrack" label={copy.taskPage.doneBadge} /> : st === "risk" && <Badge status="risk" />}
        </View>

        {st === "risk" && (
          <Button size="lg" onPress={() => router.push({ pathname: "/fit/[id]", params: { id: t.id } })}>{copy.fit.open}</Button>
        )}

        <PlanCard t={t} all={all} total={total} now={now} onDay={jump} onEdit={() => setEditing(!editing)} />
        {editing && !t.done && <EditTask t={t} total={total} now={now} onClose={() => setEditing(false)} />}

        {next && !t.done && (
          <Card soft>
            <View style={s.nextLabel}><View style={[s.nextDot, { borderColor: c.accentStrong }]} /><Text style={[s.kickerTxt, { color: c.onPrimarySoft }]}>{next.start <= now ? "Now" : `Next · ${relSession(next.start, now)}`}</Text></View>
            <Text style={[s.nextTime, { color: c.ink }]}>{fmtRange(next.start, next.end)}</Text>
            <Text style={[p.read, { color: c.ink2 }]}>{fmtDur(lenMin(next))} · session {all.indexOf(next) + 1} of {all.length}</Text>
          </Card>
        )}

        <MarginCard t={t} all={all} total={total} />

        <View style={s.list} onLayout={(e) => { listY.current = e.nativeEvent.layout.y; }}>
          {h(copy.taskPage.sessionsHead, copy.taskPage.sessionsHint)}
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

        {h(copy.taskPage.firstStepHead)}
        <FirstStep t={t} />
        <Text style={[s.said, { color: c.ink3 }]}>{copy.taskPage.youSaid(t.source)}</Text>
      </KeyboardScroll>
      <View style={[s.foot, { paddingBottom: insets.bottom + 12, backgroundColor: c.surface, borderTopColor: c.line }]}>
        {t.done ? <Btn grow kind="outline" icon={RotateCcw} onPress={() => finishTask(id, false)}>{copy.taskPage.reopen}</Btn>
          : <Btn grow icon={Check} onPress={() => finishTask(id, true)}>{copy.taskPage.wholeDone}</Btn>}
        <Btn kind="outline" icon={Trash2} onPress={() => { deleteTask(id); back(); }}>{copy.taskPage.delete}</Btn>
      </View>
    </KeyboardAvoidingView>
  );
}

const B = "PlusJakartaSans_700Bold", X = "PlusJakartaSans_800ExtraBold";
const s = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 96, gap: 12 }, head: { alignItems: "flex-start", gap: 8, paddingBottom: 4 },
  kicker: { paddingLeft: 10, borderLeftWidth: 4 }, kickerTxt: { fontSize: 13.5, fontFamily: B }, title: { flexShrink: 1, fontSize: 28, lineHeight: 34, fontFamily: X },
  // the pen's 48 dp box is centred on the title's first line
  titleRow: { flexDirection: "row", alignItems: "flex-start", alignSelf: "stretch" }, pen: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" }, penUp: { marginVertical: (34 - TOUCH) / 2 },
  titleInput: { flex: 1, minWidth: 0, minHeight: TOUCH, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, borderWidth: 2, fontSize: 22, lineHeight: 28, fontFamily: X },
  due: { fontSize: 15, lineHeight: 21, fontFamily: "PlusJakartaSans_600SemiBold" },
  h: { marginTop: 12, fontSize: 13.5, letterSpacing: 0.8, fontFamily: X }, hSub: { letterSpacing: 0, fontFamily: "PlusJakartaSans_600SemiBold" },
  list: { gap: 12 }, past: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 },
  nextLabel: { flexDirection: "row", alignItems: "center", gap: 8 }, nextDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5 }, nextTime: { marginTop: 8, fontSize: 24, lineHeight: 30, fontFamily: X },
  step: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 }, stepTxt: { flex: 1, fontSize: 15, fontFamily: B },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 8 }, stepInput: { flex: 1, height: TOUCH, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_500Medium" },
  editLabel: { marginTop: 14, marginBottom: 6, fontSize: 13.5, fontFamily: B },
  nameInput: { height: TOUCH, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_500Medium" },
  pills: { flexDirection: "row", flexWrap: "wrap", columnGap: 6, rowGap: 8, marginTop: 8, marginBottom: 2 },   // "Today", "Tomorrow" and "No deadline" fit one line of a 360 dp phone
  said: { marginTop: 6, fontSize: 12, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" }, gone: { padding: 20, fontSize: 15, fontFamily: "PlusJakartaSans_500Medium" },
  foot: { flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1 },
});
