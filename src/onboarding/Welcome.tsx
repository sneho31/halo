import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import { onboarding as copy, remind, taskPage } from "../copy";
import { bookings, laterNight } from "../engine/dayClash";
import { corrected, isActive } from "../engine/planner";
import { fmtClock, fmtDayDate, fmtDur, fmtRange, fmtTime, MIN, relSession, WD } from "../engine/time";
import type { Chronotype, Profile } from "../engine/types";
import { textIn } from "../launch/scenes";
import { stage, useIntroPlayed } from "../launch/stage";
import { Halo } from "../mascot/Halo";
import { palFor } from "../mascot/pal";
import type { HaloState } from "../mascot/types";
import { useBackup } from "../backup/store";
import { usePlan } from "../state/store";
import { AddForm } from "../ui/AddForm";
import { Pill } from "../ui/kit";
import { LaterBed } from "../ui/LaterBed";
import { Steps } from "../ui/Steps";
import { inTwo, TallTitle } from "../ui/TallTitle";
import { TimeField } from "../ui/TimeScrubber";
import { endAt, startAt, type Span } from "../ui/timeText";
import { mix } from "../ui/color";
import { useTheme } from "../ui/ThemeProvider";
import { Button } from "../ui/Button";
import { paletteFor, TOUCH } from "../ui/theme";
import { BringBack, KeepSafe, sayRestored } from "./BackupSteps";
import { Big, Frame, GAP } from "./parts";
import { previousStep, fixSleep, type Step } from "./steps";

const go = (step: Step) => usePlan.getState().setWelcome(step);
const finish = () => { go("done"); sayRestored(); };
/** The last question is about backup; whoever just restored one, or turned it on, is done. */
const afterReminders = () => { if (useBackup.getState().saved.on) finish(); else go("backup"); };

/** Change an answer and re-plan from scratch, so the small plan on screen follows every answer. */
const answer = (patch: Partial<Profile>, field: string) => usePlan.getState().updateProfile(patch, [field], true);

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
        <Text style={[s.small, { color: c.ink3 }]}>{t.open ? taskPage.noDeadline : `Due ${fmtDayDate(t.deadline - 1)}`}</Text>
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

/**
 * The first screen. On the very first launch HALO lands here (src/launch): he arrives already smiling, so he picks up
 * the happy mood where the launch left it, and the text comes in as he lands.
 */
function Hello() {
  const { c, mode, theme } = useTheme();
  const played = useIntroPlayed();
  const t0 = useAnimatedStyle(() => textIn(stage.intro.get(), 0));
  const t1 = useAnimatedStyle(() => textIn(stage.intro.get(), 0.07));
  const t2 = useAnimatedStyle(() => textIn(stage.intro.get(), 0.15));
  const landed = useAnimatedStyle(() => ({ opacity: 1 - stage.cover.get() }));
  const on = palFor(theme, mode);
  // his shadow on the page
  const ground = mix(c.bg, mode === "light" ? on.body : "#FFFFFF", mode === "light" ? 0.15 : 0.13);
  return (
    <Frame footStyle={t2} foot={<><Big onPress={() => go("task")}>{copy.addFirst}</Big><Big ghost onPress={() => go("restore")}>{copy.usedBefore}</Big><Big ghost onPress={finish}>{copy.skip}</Big></>}>
      <View style={s.center}>
        <View style={s.home}>
          {mode === "light" && (
            <Animated.View pointerEvents="none" style={[s.glow, t0]}>
              <Svg width={320} height={320}>
                <Defs><RadialGradient id="glow"><Stop offset="0" stopColor={c.mascot} stopOpacity={0.3} /><Stop offset="0.65" stopColor={c.mascot} stopOpacity={0} /></RadialGradient></Defs>
                <Circle cx={160} cy={160} r={160} fill="url(#glow)" />
              </Svg>
            </Animated.View>
          )}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, landed]}>
            <Svg width={210} height={193.2} viewBox="0 0 500 460"><Ellipse cx={250} cy={430} rx={54 / 0.42} ry={3.4 / 0.42} fill={ground} /></Svg>
          </Animated.View>
          <Halo key={played ? "after" : "before"} state={played ? "happy" : "hello"} start={played ? 0.75 : 0} size={210} landing />
        </View>
        <Animated.Text accessibilityRole="header" style={[s.display, { color: c.ink }, t0]}>{copy.hi}</Animated.Text>
        <Animated.View style={[s.helloText, t1]}>
          <Text style={[s.lead, { color: c.ink2 }]}>{copy.what}</Text>
          <Text style={[s.small, { color: c.ink3 }]}>{copy.control}</Text>
        </Animated.View>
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
        onDone={(id) => { if (id) usePlan.getState().setFirstTask(id); go(id ? "preview" : "q1"); }}
      />
    </View>
  );
}

function Preview() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { t, mine } = useFirst();
  const margin = t ? corrected(t) - t.estimate : 0;
  // his question stays at the bottom, in reach, however long the plan above it is
  const offer = (
    <View style={[s.offer, { backgroundColor: c.primarySoft }]}>
      <Says>{copy.offer}</Says>
      <View style={s.offerBtns}>
        <Pressable accessibilityRole="button" onPress={() => go("q1")} style={[s.offerBtn, { backgroundColor: c.primary }]}><Text style={[s.linkTxt, { color: c.onPrimary }]}>{copy.yes}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => go("reminders")} style={s.offerBtn}><Text style={[s.linkTxt, { color: c.onPrimarySoft }]}>{copy.later}</Text></Pressable>
      </View>
    </View>
  );
  return (
    <Frame foot={offer}>
      <TallTitle long above={insets.top + GAP} halo="happy" title={copy.planned(mine.length, t?.title ?? "")} sub={t && margin > 0 ? copy.margin(fmtDur(t.estimate), fmtDur(margin)) : undefined} />
      <MiniPlan />
    </Frame>
  );
}

const CHRONO: Chronotype[] = ["morning", "morning", "intermediate", "evening", "evening"];

function Question({ q }: { q: 1 | 2 | 3 }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { p, fixed } = usePlan(useShallow((x) => ({ p: x.profile, fixed: x.commitments })));
  const { t } = useFirst();
  const [pick, setPick] = useState<number | null>(null);
  const [open, setOpen] = useState<"a" | "b" | null>(q === 1 ? "a" : null);
  if (!p) return null;
  const next = () => go(q === 1 ? "q2" : q === 2 ? "q3" : "reminders");
  const work = p.workDays.length > 0, noWork = !work && !p.assumed.includes("work");   // chosen, not just left empty
  const hours = { start: p.workStart, end: p.workEnd };
  const setHours = (t: Span) => answer({ workStart: t.start, workEnd: t.end }, "work");
  // work until 1:00 and bed at 23:00: one of the two is off, and it is mostly the bedtime
  const all = bookings(p, fixed), job = all.find((b) => b.id === "work"), night = job ? laterNight(p, all, job) : null;
  const line = q === 1 ? copy.sleep : q === 2 ? copy.work : copy.best, [ask, why] = inTwo(line);
  const foot = (
    <View style={s.between}>
      {q === 3 ? <Button kind="ghost" onPress={() => { answer({ chronotype: null }, "chronotype"); next(); }}>{copy.notSure}</Button> : <Button kind="ghost" onPress={next}>{copy.skipOne}</Button>}
      <Steps at={q} of={3} label={copy.step(q, 3)} />
      <Button onPress={next}>{q === 3 ? copy.done : copy.next}</Button>
    </View>
  );
  return (
    <Frame foot={foot}>
      {t ? (
        // there is a plan to look at: he asks from beside the answers
        <View style={s.live}>
          <Text style={[s.small, { color: c.ink3 }]}>{copy.live}</Text>
          {/* on a small phone the five answers of the last one need the room */}
          <MiniPlan max={q === 3 && height - insets.top - insets.bottom < 700 ? 1 : 3} />
          <Says>{line}</Says>
        </View>
      ) : <TallTitle above={insets.top + GAP} halo="explaining" title={ask} sub={why} />}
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
          {!work && !noWork && <Text style={[s.small, { color: c.ink2 }]}>{copy.tapDays}</Text>}
          {work && <TimeField label="Starts" value={p.workStart} open={open === "a"} onOpen={() => setOpen(open === "a" ? null : "a")} onChange={(v) => setHours(startAt(hours, v))} />}
          {work && <TimeField label="Ends" value={p.workEnd} open={open === "b"} onOpen={() => setOpen(open === "b" ? null : "b")} onChange={(v, how) => setHours(endAt(hours, v, how))} />}
          {night && (
            <View style={s.past}>
              <Text accessibilityLiveRegion="polite" style={[s.small, { color: c.onAccentSoft }]}>{copy.pastBed(fmtClock(p.sleep))}</Text>
              <LaterBed p={p} night={night} onPress={() => answer(night, "sleep")} />
            </View>
          )}
          <View style={{ alignItems: "flex-start" }}><Pill pressed={noWork} onPress={() => answer({ workDays: [] }, "work")}>{copy.noHours}</Pill></View>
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
        </View>
      )}
    </Frame>
  );
}

/** The reminder soft-ask: a sample of what would arrive, before the phone's own permission question. */
function Reminders() {
  const { c, theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { t, mine } = useFirst();
  const first = [...mine].sort((a, b) => a.start - b.start)[0];
  const [busy, setBusy] = useState(false);
  const { setPref, turnOnReminders } = usePlan.getState();
  // someone who restored a backup keeps the reminders they had chosen
  const had = usePlan(useShallow((x) => ({ sessions: x.prefs.remindSessions, checkin: x.prefs.remindCheckin })));
  const yes = async () => { setBusy(true); await turnOnReminders(had.sessions === had.checkin ? "both" : had.sessions ? "sessions" : "checkin"); afterReminders(); };
  const no = () => { if (had.sessions) setPref("remindSessions", false); if (had.checkin) setPref("remindCheckin", false); afterReminders(); };
  return (
    <Frame foot={<><Big onPress={busy ? () => {} : yes}>{remind.yes}</Big><Big ghost onPress={no}>{remind.notNow}</Big></>}>
      <TallTitle above={insets.top + GAP} halo="hello" title={remind.ask} sub={remind.askSub} />
      <View accessible accessibilityLabel="Example reminder" style={[s.note, { backgroundColor: c.surface, borderColor: c.line }]}>
        <View style={s.noteApp}>
          {/* the app icon's own dark ground in every mode: the button colour turns pale in the dark ones and he would fade into it */}
          <View style={[s.noteIcon, { backgroundColor: paletteFor(theme, "light").heroA }]}><Halo state="hello" size={14} onHero /></View>
          <Text style={[s.noteMeta, { color: c.ink3 }]}>HALO · now</Text>
        </View>
        <Text numberOfLines={1} style={[s.noteTitle, { color: c.ink }]}>{first && t ? remind.sessionTitle(fmtTime(first.start), t.title, fmtDur((first.end - first.start) / MIN)) : remind.sessionTitle(fmtTime(19 * 60 * MIN + new Date(2026, 0, 1).getTime()), "Client proposal", "2 h")}</Text>
        <Text style={[s.small, { color: c.ink2 }]}>{t?.firstStep ? remind.firstStep(t.firstStep) : remind.tapStart}</Text>
        <View style={s.noteBtns}>{[remind.start, remind.snooze, remind.move].map((b) => <Text key={b} style={[s.noteBtn, { color: c.primaryPress }]}>{b}</Text>)}</View>
      </View>
    </Frame>
  );
}

/** First launch: hello → first task → its plan → three questions → reminders → backup, with the plan updating as you answer. */
export function Welcome() {
  const { c, mode } = useTheme();
  const { step, hasTasks } = usePlan(useShallow((x) => ({ step: x.welcome, hasTasks: x.tasks.length > 0 })));
  const backedUp = useBackup((x) => x.saved.on);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const prev = previousStep(step, hasTasks, backedUp);
      if (prev) go(prev);
      return !!prev;
    });
    return () => sub.remove();
  }, [step, hasTasks, backedUp]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      {step === "hello" && <Hello />}
      {step === "restore" && <BringBack onFresh={() => (hasTasks ? finish() : go("task"))} onRestored={(allowed) => (allowed ? finish() : go("reminders"))} />}
      {step === "task" && <FirstTask />}
      {step === "preview" && <Preview />}
      {step === "q1" && <Question key="q1" q={1} />}
      {step === "q2" && <Question key="q2" q={2} />}
      {step === "q3" && <Question key="q3" q={3} />}
      {step === "reminders" && <Reminders />}
      {step === "backup" && <KeepSafe onDone={finish} onFound={() => go("restore")} />}
    </View>
  );
}

const B = "PlusJakartaSans_700Bold", X = "PlusJakartaSans_800ExtraBold", M = "PlusJakartaSans_500Medium";
const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }, live: { gap: GAP, paddingTop: 20 },
  display: { marginTop: 10, fontSize: 30, lineHeight: 36, fontFamily: X },
  lead: { fontSize: 16, lineHeight: 24, textAlign: "center", fontFamily: M }, small: { fontSize: 13.5, lineHeight: 19, fontFamily: M },

  says: { flexDirection: "row", alignItems: "center", gap: 10 }, saysTxt: { flex: 1, fontSize: 16, lineHeight: 23, fontFamily: B },
  glow: { position: "absolute", left: -55, top: -42 }, home: { width: 210, height: 193.2, transform: [{ translateX: -4 }] }, helloText: { alignItems: "center", gap: 10 },
  offer: { padding: 14, gap: 10, borderRadius: 20 }, offerBtns: { flexDirection: "row", gap: 6 }, offerBtn: { minHeight: TOUCH, paddingHorizontal: 16, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  note: { padding: 14, gap: 4, borderRadius: 20, borderWidth: 1 }, noteApp: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  noteIcon: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" }, noteMeta: { fontSize: 12, fontFamily: M },
  noteTitle: { fontSize: 15, lineHeight: 21, fontFamily: B, fontVariant: ["tabular-nums"] }, noteBtns: { flexDirection: "row", gap: 22, marginTop: 8 }, noteBtn: { fontSize: 13.5, fontFamily: B },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  mini: { paddingVertical: 12, paddingHorizontal: 14, gap: 4, borderRadius: 18, borderWidth: 1 }, miniTitle: { flexShrink: 1, fontSize: 15, fontFamily: X },
  miniRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 34, paddingLeft: 12, borderTopWidth: 1 }, strip: { position: "absolute", left: 0, top: 8, bottom: 8, width: 3, borderRadius: 3 }, miniDay: { width: 88, fontSize: 13.5, fontFamily: B },
  linkTxt: { fontSize: 15, fontFamily: B },
  time: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 64, paddingLeft: 16, paddingRight: 8, borderRadius: 16, borderWidth: 1 }, timeLabel: { fontSize: 15, fontFamily: B },
  past: { alignItems: "flex-start", gap: 8, paddingHorizontal: 4 },
  days: { flexDirection: "row", justifyContent: "space-between" }, day: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, alignItems: "center", justifyContent: "center" }, dayTxt: { fontSize: 13.5, fontFamily: B },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1.5 }, radio: { width: 20, height: 20, borderRadius: 10 }, optionTxt: { flex: 1, fontSize: 15, fontFamily: B },
});
