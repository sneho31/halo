import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type ReactNode } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import { onboarding as copy, remind } from "../copy";
import { corrected, isActive } from "../engine/planner";
import { fmtClock, fmtDayDate, fmtDur, fmtRange, fmtTime, MIN, relSession, WD } from "../engine/time";
import type { Chronotype, Profile } from "../engine/types";
import { Halo } from "../mascot/Halo";
import type { HaloState } from "../mascot/types";
import { usePlan } from "../state/store";
import { AddForm } from "../ui/AddForm";
import { Pill } from "../ui/kit";
import { TimeField } from "../ui/TimeScrubber";
import { useTheme } from "../ui/ThemeProvider";
import { radius, space, TOUCH } from "../ui/theme";
import { previousStep, fixSleep, fixWorkEnd, fixWorkStart, type Step } from "./steps";

const go = (step: Step) => usePlan.getState().setWelcome(step);
const finish = () => go("done");

/** Change an answer and re-plan from scratch, so the small plan on screen follows every answer. */
const answer = (patch: Partial<Profile>, field: string) => usePlan.getState().updateProfile(patch, [field], true);

function Big({ children, onPress, ghost }: { children: string; onPress: () => void; ghost?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.big, { backgroundColor: ghost ? "transparent" : c.primary, opacity: pressed ? 0.85 : 1 }]}>
      <Text style={[s.bigTxt, { color: ghost ? c.primaryPress : c.onPrimary }]}>{children}</Text>
    </Pressable>
  );
}

function Says({ children, state = "explaining" }: { children: string; state?: HaloState }) {
  const { c } = useTheme();
  return <View style={s.says}><Halo state={state} size={44} /><Text style={[s.saysTxt, { color: c.ink }]}>{children}</Text></View>;
}

/** The first task (or the earliest one) and its sessions. */
function useFirst() {
  const { tasks, sessions, firstTask, now } = usePlan(useShallow((x) => ({ tasks: x.tasks, sessions: x.sessions, firstTask: x.firstTask, now: x.now })));
  const t = tasks.find((x) => x.id === firstTask) ?? tasks[0];
  return { t, now, mine: t ? sessions.filter((x) => x.taskId === t.id && isActive(x)) : [] };
}

function MiniPlan({ max }: { max?: number }) {
  const { c } = useTheme();
  const { t, now, mine } = useFirst();
  if (!t) return null;
  const strip = t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning;
  const list = max ? mine.slice(0, max) : mine;
  return (
    <View style={[s.mini, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={s.between}>
        <Text numberOfLines={1} style={[s.miniTitle, { color: c.ink }]}>{t.title}</Text>
        <Text style={[s.small, { color: c.ink3 }]}>Due {fmtDayDate(t.deadline - 1)}</Text>
      </View>
      {list.map((x) => (
        <View key={x.id} style={[s.miniRow, { borderTopColor: c.line }]}>
          <View style={[s.strip, { backgroundColor: strip }]} />
          <Text numberOfLines={1} style={[s.miniDay, { color: c.ink }]}>{relSession(x.start, now)}</Text>
          <Text style={[s.small, { flex: 1, color: c.ink2 }]}>{fmtRange(x.start, x.end)}</Text>
          <Text style={[s.small, { color: c.ink2 }]}>{fmtDur((x.end - x.start) / MIN)}</Text>
        </View>
      ))}
      {mine.length > list.length && <Text style={[s.small, { color: c.ink3 }]}>{copy.more(mine.length - list.length)}</Text>}
      {!mine.length && <Text style={[s.small, { color: c.ink2 }]}>{copy.noneFit}</Text>}
    </View>
  );
}

function Frame({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[s.frame, { paddingTop: insets.top + 20 }]}>{children}</ScrollView>
      {foot && <View style={[s.foot, { paddingBottom: insets.bottom + 16 }]}>{foot}</View>}
    </View>
  );
}

function Hello() {
  const { c, mode } = useTheme();
  return (
    <Frame foot={<><Big onPress={() => go("task")}>{copy.addFirst}</Big><Big ghost onPress={finish}>{copy.skip}</Big></>}>
      {mode === "light" && (
        <Svg pointerEvents="none" width={320} height={320} style={s.glow}>
          <Defs><RadialGradient id="glow"><Stop offset="0" stopColor={c.mascot} stopOpacity={0.3} /><Stop offset="0.65" stopColor={c.mascot} stopOpacity={0} /></RadialGradient></Defs>
          <Circle cx={160} cy={160} r={160} fill="url(#glow)" />
        </Svg>
      )}
      <View style={s.center}>
        <Halo state="hello" size={150} />
        <Text accessibilityRole="header" style={[s.display, { color: c.ink }]}>{copy.hi}</Text>
        <Text style={[s.lead, { color: c.ink2 }]}>{copy.what}</Text>
        <Text style={[s.small, { color: c.ink3 }]}>{copy.control}</Text>
      </View>
    </Frame>
  );
}

function FirstTask() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: c.bg }}>
      <AddForm
        firstRun
        header={<View style={s.taskHead}><Halo state="hello" size={44} /><Text accessibilityRole="header" style={[s.h1, { color: c.ink }]}>{copy.firstTask}</Text></View>}
        onDone={(id) => { if (id) usePlan.getState().setFirstTask(id); go(id ? "preview" : "q1"); }}
      />
    </View>
  );
}

function Preview() {
  const { c } = useTheme();
  const { t, mine } = useFirst();
  const margin = t ? corrected(t) - t.estimate : 0;
  return (
    <Frame>
      <View style={s.centerTop}>
        <Halo state="happy" size={96} />
        <Text accessibilityRole="header" style={[s.h1, s.mid, { color: c.ink }]}>{copy.planned(mine.length, t?.title ?? "")}</Text>
        {t && margin > 0 && <Text style={[s.small, s.mid, { color: c.ink2 }]}>{copy.margin(fmtDur(t.estimate), fmtDur(margin))}</Text>}
      </View>
      <MiniPlan />
      <View style={[s.offer, { backgroundColor: c.primarySoft }]}>
        <Says>{copy.offer}</Says>
        <View style={s.offerBtns}>
          <Pressable accessibilityRole="button" onPress={() => go("q1")} style={[s.offerBtn, { backgroundColor: c.primary }]}><Text style={[s.linkTxt, { color: c.onPrimary }]}>{copy.yes}</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => go("reminders")} style={s.offerBtn}><Text style={[s.linkTxt, { color: c.onPrimarySoft }]}>{copy.later}</Text></Pressable>
        </View>
      </View>
    </Frame>
  );
}

const CHRONO: Chronotype[] = ["morning", "morning", "intermediate", "evening", "evening"];

function Question({ q }: { q: 1 | 2 | 3 }) {
  const { c } = useTheme();
  const p = usePlan((x) => x.profile);
  const [pick, setPick] = useState<number | null>(null);
  const [open, setOpen] = useState<"a" | "b" | null>(q === 1 ? "a" : null);
  if (!p) return null;
  const next = () => go(q === 1 ? "q2" : q === 2 ? "q3" : "reminders");
  const work = p.workDays.length > 0;
  return (
    <Frame foot={<Big onPress={next}>{q === 3 ? copy.done : copy.next}</Big>}>
      <View style={s.between}>
        <View style={s.dots}><Text style={[s.small, { color: c.ink2 }]}>{q} of 3</Text>{[1, 2, 3].map((i) => <View key={i} style={[s.dot, { backgroundColor: i <= q ? c.primary : c.surfaceSunk }]} />)}</View>
        <Pressable accessibilityRole="button" onPress={next} style={s.link}><Text style={[s.linkTxt, { color: c.primaryPress }]}>{copy.skipOne}</Text></Pressable>
      </View>
      <Text style={[s.small, { color: c.ink3 }]}>{copy.live}</Text>
      <MiniPlan max={3} />
      <Says>{q === 1 ? copy.sleep : q === 2 ? copy.work : copy.best}</Says>
      {q === 1 && (
        <>
          <TimeField label="Bedtime" value={p.sleep} open={open === "a"} onOpen={() => setOpen(open === "a" ? null : "a")} settle={(v) => fixSleep(p, "sleep", v)} onChange={(v) => answer({ sleep: v }, "sleep")} />
          <TimeField label="Wake up" value={p.wake} open={open === "b"} onOpen={() => setOpen(open === "b" ? null : "b")} settle={(v) => fixSleep(p, "wake", v)} onChange={(v) => answer({ wake: v }, "sleep")} />
        </>
      )}
      {q === 2 && (
        <>
          <View style={s.days}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = p.workDays.includes(d);
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityLabel={WD[d]} accessibilityState={{ selected: on }} hitSlop={4}
                  onPress={() => answer({ workDays: on ? p.workDays.filter((x) => x !== d) : [...p.workDays, d] }, "work")}
                  style={[s.day, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.surface }]}>
                  <Text style={[s.dayTxt, { color: on ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 2)}</Text>
                </Pressable>
              );
            })}
          </View>
          {work && <TimeField label="Starts" value={p.workStart} open={open === "a"} onOpen={() => setOpen(open === "a" ? null : "a")} settle={(v) => fixWorkStart(v, p.workEnd)} onChange={(v) => answer({ workStart: v }, "work")} />}
          {work && <TimeField label="Ends" value={p.workEnd} open={open === "b"} onOpen={() => setOpen(open === "b" ? null : "b")} settle={(v) => fixWorkEnd(v, p.workStart)} onChange={(v) => answer({ workEnd: v }, "work")} />}
          <View style={{ alignItems: "flex-start" }}><Pill pressed={!work} onPress={() => answer({ workDays: work ? [] : [1, 2, 3, 4, 5] }, "work")}>{copy.noHours}</Pill></View>
        </>
      )}
      {q === 3 && (
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {copy.people.map((label, i) => (
            <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: pick === i }} onPress={() => { setPick(i); answer({ chronotype: CHRONO[i] }, "chronotype"); }}
              style={[s.option, { borderColor: pick === i ? c.primary : c.line, backgroundColor: pick === i ? c.primarySoft : c.surface }]}>
              <View style={[s.radio, { borderColor: pick === i ? c.primary : c.lineStrong, borderWidth: pick === i ? 6 : 2 }]} />
              <Text style={[s.optionTxt, { color: c.ink }]}>{label}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => { answer({ chronotype: null }, "chronotype"); next(); }} style={[s.link, { alignSelf: "center" }]}><Text style={[s.linkTxt, { color: c.primaryPress }]}>{copy.notSure}</Text></Pressable>
        </View>
      )}
    </Frame>
  );
}

/** The reminder soft-ask (R1): a sample of what would arrive, before the phone's own permission question. */
function Reminders() {
  const { c } = useTheme();
  const { t, mine } = useFirst();
  const first = [...mine].sort((a, b) => a.start - b.start)[0];
  const [busy, setBusy] = useState(false);
  const yes = async () => { setBusy(true); await usePlan.getState().turnOnReminders("both"); finish(); };
  return (
    <Frame foot={<><Big onPress={busy ? () => {} : yes}>{remind.yes}</Big><Big ghost onPress={finish}>{remind.notNow}</Big></>}>
      <View style={s.centerTop}>
        <Halo state="hello" size={96} />
        <Text accessibilityRole="header" style={[s.h1, s.mid, { color: c.ink }]}>{remind.ask}</Text>
        <Text style={[s.small, s.mid, { color: c.ink2 }]}>{remind.askSub}</Text>
      </View>
      <View accessible accessibilityLabel="Example reminder" style={[s.note, { backgroundColor: c.surface, borderColor: c.line }]}>
        <View style={s.noteApp}>
          <View style={[s.noteIcon, { backgroundColor: c.primary }]}><Halo state="hello" size={14} onHero /></View>
          <Text style={[s.noteMeta, { color: c.ink3 }]}>HALO · now</Text>
        </View>
        <Text numberOfLines={1} style={[s.noteTitle, { color: c.ink }]}>{first && t ? remind.sessionTitle(fmtTime(first.start), t.title, fmtDur((first.end - first.start) / MIN)) : remind.sessionTitle(fmtTime(19 * 60 * MIN + new Date(2026, 0, 1).getTime()), "Client proposal", "2 h")}</Text>
        <Text style={[s.small, { color: c.ink2 }]}>{t?.firstStep ? remind.firstStep(t.firstStep) : remind.tapStart}</Text>
        <View style={s.noteBtns}>{[remind.start, remind.snooze, remind.move].map((b) => <Text key={b} style={[s.noteBtn, { color: c.primaryPress }]}>{b}</Text>)}</View>
      </View>
    </Frame>
  );
}

/** First launch (W1): hello → first task → its plan → three questions → reminders, with the plan updating as you answer. */
export function Welcome() {
  const { c, mode } = useTheme();
  const { step, hasTasks } = usePlan(useShallow((x) => ({ step: x.welcome, hasTasks: x.tasks.length > 0 })));
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const prev = previousStep(step, hasTasks);
      if (prev) go(prev);
      return !!prev;
    });
    return () => sub.remove();
  }, [step, hasTasks]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      {step === "hello" && <Hello />}
      {step === "task" && <FirstTask />}
      {step === "preview" && <Preview />}
      {step === "q1" && <Question key="q1" q={1} />}
      {step === "q2" && <Question key="q2" q={2} />}
      {step === "q3" && <Question key="q3" q={3} />}
      {step === "reminders" && <Reminders />}
    </View>
  );
}

const B = "PlusJakartaSans_700Bold", X = "PlusJakartaSans_800ExtraBold", M = "PlusJakartaSans_500Medium";
const s = StyleSheet.create({
  frame: { flexGrow: 1, paddingHorizontal: space.screen, paddingBottom: 24, gap: 14 }, foot: { paddingHorizontal: space.screen, paddingTop: 10, gap: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }, centerTop: { alignItems: "center", gap: 10, paddingTop: 12 }, mid: { textAlign: "center" },
  display: { marginTop: 10, fontSize: 30, lineHeight: 36, fontFamily: X }, h1: { fontSize: 23, lineHeight: 30, fontFamily: X },
  lead: { fontSize: 17, lineHeight: 25, textAlign: "center", fontFamily: M }, small: { fontSize: 13.5, lineHeight: 19, fontFamily: M },
  big: { minHeight: 54, borderRadius: radius.full, alignItems: "center", justifyContent: "center" }, bigTxt: { fontSize: 16, fontFamily: X },
  says: { flexDirection: "row", alignItems: "center", gap: 10 }, saysTxt: { flex: 1, fontSize: 16, lineHeight: 23, fontFamily: B },
  glow: { position: "absolute", top: 60, alignSelf: "center" }, taskHead: { flexShrink: 1, gap: 12 }, dots: { flexDirection: "row", alignItems: "center", gap: 5 }, dot: { width: 22, height: 5, borderRadius: 5 },
  offer: { padding: 14, gap: 10, borderRadius: 20 }, offerBtns: { flexDirection: "row", gap: 6 }, offerBtn: { minHeight: TOUCH, paddingHorizontal: 16, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  note: { padding: 14, gap: 4, borderRadius: 20, borderWidth: 1 }, noteApp: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  noteIcon: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" }, noteMeta: { fontSize: 12.5, fontFamily: M },
  noteTitle: { fontSize: 15, lineHeight: 21, fontFamily: B, fontVariant: ["tabular-nums"] }, noteBtns: { flexDirection: "row", gap: 22, marginTop: 8 }, noteBtn: { fontSize: 14, fontFamily: B },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  mini: { paddingVertical: 12, paddingHorizontal: 14, gap: 4, borderRadius: 18, borderWidth: 1 }, miniTitle: { flexShrink: 1, fontSize: 15, fontFamily: X },
  miniRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 34, paddingLeft: 12, borderTopWidth: 1 }, strip: { position: "absolute", left: 0, top: 8, bottom: 8, width: 3, borderRadius: 3 }, miniDay: { width: 88, fontSize: 13.5, fontFamily: B },
  link: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" }, linkTxt: { fontSize: 15, fontFamily: B },
  time: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 64, paddingLeft: 16, paddingRight: 8, borderRadius: 16, borderWidth: 1 }, timeLabel: { fontSize: 15.5, fontFamily: B },
  days: { flexDirection: "row", justifyContent: "space-between" }, day: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, alignItems: "center", justifyContent: "center" }, dayTxt: { fontSize: 13.5, fontFamily: B },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1.5 }, radio: { width: 20, height: 20, borderRadius: 10 }, optionTxt: { flex: 1, fontSize: 15, fontFamily: B },
});
