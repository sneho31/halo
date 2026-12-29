import { router } from "expo-router";
import { Mic, Sparkles, X } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { parseCommand } from "../ai/commands";
import { suggestFirstStep } from "../ai/firstStep";
import { recall } from "../ai/learned";
import { worthAsking } from "../ai/refine";
import { parseTask, type Parsed } from "../ai/ruleParser";
import { ahead, nextWords } from "../ai/nextWords";
import { dayAnswers, eventIn, LENGTH_ANSWERS, nextPart, practiceIn, without, writeIn, type Answer, type Part } from "../ai/sentence";
import { useGemma, warmGemma } from "../ai/useGemma";
import { useVoice } from "../ai/useVoice";
import * as copy from "../copy";
import { corrected } from "../engine/planner";
import { atMinutes, fmtDate, fmtDay, fmtDayDate, fmtDur, fmtSpan, fmtTime, isClock12, relDay, startOfDay, WD, whole } from "../engine/time";
import type { Task } from "../engine/types";
import type { HaloState } from "../mascot/types";
import { appNow } from "../state/clock";
import { clockText, leadsFor, usualLead, whenLower } from "../state/mine";
import { openWindow, type AddResult, type TaskEdit } from "../state/service";
import { usePlan } from "../state/store";
import { Answers, type Choice } from "./add/Answers";
import { Boxes, type Box } from "./add/Boxes";
import { GreyWords, PAD, useGreyTip, useSwipeToTake } from "./add/GreyWords";
import { ASKS, HaloAsks } from "./add/HaloAsks";
import { barHeight } from "./barSize";
import { LessonBar, sayVoiceProblem } from "./BottomBar";
import { Button } from "./Button";
import { CommandCard } from "./CommandCard";
import { feel } from "./feel";
import { FitCard } from "./FitCard";
import { SheetHeader } from "./Header";
import { KeyboardScroll } from "./KeyboardScroll";
import { PickBoxes } from "./pick/PickBoxes";
import { PickDate } from "./pick/PickDate";
import { PickTime } from "./pick/PickTime";
import { sheetTop, useNearMiddle } from "./reach";
import { SessionCount } from "./SessionCount";
import { BALANCED, inTwo } from "./TallTitle";
import { useTheme } from "./ThemeProvider";
import { useAfterTyping } from "./TimeInput";
import { TimeField } from "./TimeScrubber";
import { endAt, startAt } from "./timeText";
import { VoiceWave } from "./VoiceWave";
import { radius, space, TOUCH, type } from "./theme";
import { typingColors, wordTint } from "./typing";

/** Times of day to tap for a reminder. */
const HOURS = [9, 12, 15, 18, 21];

/** The end of a day: a task due "by Friday" has all of Friday. */
const DAY_END = 1439;

/** Text that is laid out but not seen. Not "transparent": Android reads that as no colour at all and paints it black. */
const UNSEEN = "#00000001";

/** The sentence with the words HALO understood highlighted (nested text inside the field). */
function Marked({ text, hl, color, mark }: { text: string; hl: [number, number][]; color: string; mark: { bg: string; fg: string } }) {
  const out: ReactNode[] = [];
  let pos = 0;
  [...hl].sort((a, b) => a[0] - b[0]).forEach(([a, b], i) => {
    if (a < pos) return;
    if (a > pos) out.push(<Text key={`t${i}`} style={{ color }}>{text.slice(pos, a)}</Text>);
    out.push(<Text key={`m${i}`} style={{ color: mark.fg, backgroundColor: mark.bg, fontFamily: "PlusJakartaSans_700Bold" }}>{text.slice(a, b)}</Text>);
    pos = b;
  });
  if (pos < text.length) out.push(<Text key="end" style={{ color }}>{text.slice(pos)}</Text>);
  return <>{out}</>;
}

/** What was set by hand stays while they type on, until the words for that part change. */
function keepEdit(e: TaskEdit, was: Parsed | null, is: Parsed): TaskEdit {
  const length = (p: Parsed | null) => (p?.effortState === "solid" ? p.estimate : undefined);
  return {
    ...e,
    ...(was?.deadline !== is.deadline && { deadline: undefined, open: undefined }),
    ...(length(was) !== length(is) && { estimate: undefined, sessions: undefined }),
    ...(!!was?.urgent !== is.urgent && { urgent: undefined }),
  };
}

/** A fixed time's days, short enough for a box: "Every day", "Mon – Fri", "Tue, Thu", "Mo, We, Fr". */
function dayNames(days: number[]): string {
  const week = [...days].sort((a, b) => (a + 6) % 7 - (b + 6) % 7);
  return days.length === 7 ? copy.addAsk.everyDay : week.join() === "1,2,3,4,5" ? `${WD[1]} – ${WD[5]}` : week.map((d) => (days.length > 2 ? WD[d].slice(0, 2) : WD[d])).join(", ");
}
/** Its hours, short enough too: "18:00 – 19:00", or "6:30–8 PM" and "9 AM–1 PM" on a 12-hour clock. */
function shortSpan(start: number, end: number): string {
  const all = fmtSpan(start, end);
  return isClock12() ? all.replace(/:00/g, "").replace(" – ", "–") : all;
}

/**
 * Add a task: one sentence, typed or spoken. HALO stands on the field and asks for one thing at a time, with a way to go
 * on in grey behind the words; the three boxes fill in, and every answer can be tapped: it is written into the sentence.
 * All of it waits near the middle of the screen with his question big above it, and moves up when the keyboard opens.
 * Used by the Add sheet and by the first run. onDone gets the new task's id (null for a fixed time).
 */
export function AddForm({ prefill, voice, firstRun, onDone }: { /** First run: a page of its own, and the + below replaces the mic in the field. */ firstRun?: boolean; prefill?: string; voice?: boolean; onDone: (taskId: string | null) => void }) {
  const { c } = useTheme();
  const plan = usePlan((st) => st.plan);
  const [now] = useState(() => appNow());
  const [text, setText] = useState(prefill ?? "");
  const [calm, setCalm] = useState(true);   // false while a word is being typed
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pause.current), []);
  const [focused, setFocused] = useState(!firstRun);
  const [edit, setEdit] = useState<TaskEdit>({});
  const [notSure, setNotSure] = useState(false);   // his guess of the length is fine
  const [times, setTimes] = useState<{ start: number; end: number } | null>(null);
  const [timeOpen, setTimeOpen] = useState<"start" | "end" | null>(null);   // whose ruler is open; the boxes are for typing
  const [pick, setPick] = useState<"day" | "time" | null>(null);   // the calendar or the clock is open
  const [open, setOpen] = useState<"due" | "length" | null>(null);   // a box they tapped, to answer it or change it
  const [stepOpen, setStepOpen] = useState(false);
  /** "Set as a reminder": turned on or off by hand (null: as the words say), and how long before it rings */
  const [remind, setRemind] = useState<boolean | null>(null);
  const [lead, setLead] = useState<number | null>(null);
  /** the name they typed in its box, and the one the sentence had then */
  const [named, setNamed] = useState<{ name: string; of: string } | null>(null);
  const [naming, setNaming] = useState(false);
  const [nudge, setNudge] = useState<{ part: Part; n: number } | null>(null);
  /** After "Plan it", when it doesn't all fit: what it did (told when the form closes), with the ways to fit it in. */
  const [after, setAfter] = useState<{ r: AddResult; id: string } | null>(null);

  // a sentence that changes the plan ("can't work Sunday", "move the report to Monday") instead of adding a task
  const tasks = usePlan((st) => st.tasks);
  const command = useMemo(() => (firstRun ? null : parseCommand(text, now, tasks)), [text, now, tasks, firstRun]);
  const rules: Parsed | null = useMemo(() => (text.trim() && !command ? parseTask(text, now) : null), [text, now, command]);
  // Gemma's second look, when it is on the phone (not in the first run: no 800 MB question on day one)
  const gemmaOn = usePlan((st) => st.prefs.gemma) && !firstRun;
  useEffect(() => { warmGemma(gemmaOn); }, [gemmaOn]);
  const { parsed: read, ai: aiAll, thinking, answered } = useGemma(text, rules, gemmaOn, { effort: edit.estimate != null });
  const ownName = named?.name.trim();   // theirs beats every reading
  const pg = read && ownName ? { ...read, title: ownName } : read;
  // a length the user corrected before, for a task like this one: theirs beats any guess, Gemma's too
  const learnedBook = usePlan((st) => st.learned);
  const learned = pg && pg.kind === "task" && rules?.effortState !== "solid" ? recall(learnedBook, pg.title) : null;
  const p = pg && learned ? { ...pg, estimate: learned.minutes, effortState: "solid" as const } : pg;
  const ai = learned ? aiAll.filter((f) => f !== "effort") : aiAll;

  const fixed = p?.commitment;
  const isTask = !!p && !fixed;
  // only a reminder: a name, a day and a time. Nothing to plan, so no length either
  const rem = isTask && !firstRun && (remind ?? !!rules?.remind);
  // no day said: a reminder is for today, so he only asks for its time
  const forToday = rem && edit.deadline == null && p.deadline == null;
  const deadline = forToday ? atMinutes(startOfDay(now), DAY_END) : edit.deadline ?? p?.deadline;
  const dated = forToday || edit.deadline != null || p?.deadlineState === "solid";
  const unsureDate = isTask && !dated && deadline != null;   // "next week", or a day that has passed: he asks
  const estimate = edit.estimate ?? p?.estimate;
  const guessed = edit.estimate == null && p?.effortState === "assumed";
  const urgent = edit.urgent ?? !!p?.urgent;
  const total = estimate != null ? corrected({ estimate, effortSource: "words" } as Task) : 0;
  const span = times ?? { start: fixed?.start ?? 540, end: fixed?.end ?? 600 };
  const timeGuessed = !!fixed?.timeAssumed && !times;
  const timed = deadline != null && dueMinutes(deadline) !== DAY_END, late = timed && deadline <= now;
  const leads = rem && timed ? leadsFor(deadline, now) : [];
  const before = lead != null && leads.includes(lead) ? lead : rem && timed ? usualLead(p.title, deadline, now) : 0;
  const known = { due: !!fixed || dated, length: fixed ? !timeGuessed : rem ? timed && !late : !guessed || notSure };
  const missing = nextPart(p, known);
  const canPlan = missing === null || (missing === "length" && !rem);   // his guess of the length is good enough
  // he waits for a pause before he goes on to the next question
  const next: Part | null = !calm && missing === "due" ? "what" : missing;
  const asked = open ?? next;

  const voiceIn = useVoice(sayVoiceProblem);
  // ---- the grey words behind the sentence: what he asks for, to tap or to type. They wait for the same pause, and stay
  // while the same letters are typed.
  const [going, setGoing] = useState<string | null>(null);   // the sentence with the grey words, once letters follow them
  const [room, setRoom] = useState(0);
  const tip = useGreyTip();
  const grey = voiceIn.listening || command || (rem && asked !== "due") ? null : ahead(going, text) ?? (calm && !(open && known[open]) ? nextWords(text, rules && { ...rules, estimate }, asked, now) : null);

  /** The sentence changed: typed, spoken, or an answer written into it. */
  const change = (t: string, typing = false) => {
    const is = t.trim() ? parseTask(t, now) : null;
    setGoing(typing && grey && t.length > text.length && ahead(text + grey, t) ? text + grey : null);
    setText(t);
    setEdit((e) => (is ? keepEdit(e, rules, is) : {}));
    // the name typed in its box stays while they write on, until the sentence is about something else
    setNamed((n) => (n && is?.title.toLowerCase().startsWith(n.of.toLowerCase()) ? n : null));
    if (!is) { setNotSure(false); setStepOpen(false); setRemind(null); setLead(null); }
    if (!is?.commitment) setTimes(null);
    setOpen(null);
    clearTimeout(pause.current);
    setCalm(!typing);
    if (typing) pause.current = setTimeout(() => setCalm(true), 420);
    return is;
  };
  const said = rules?.said ?? {};
  const pickDay = (a: Answer) => {
    feel("light");
    const is = change(writeIn(text, said, "day", a.words));
    // the words may say something else ("today at 5pm", and it is six): the tap is what counts
    const read = is?.deadlineState === "solid" && startOfDay(is.deadline!) === a.value;
    // a reminder keeps the time picked for it when only its day changes
    const time = rem && timed && !said.time ? dueMinutes(deadline) : null;
    setEdit((e) => ({ ...e, open: undefined, deadline: time != null ? atMinutes(a.value, time) : read ? undefined : atMinutes(a.value, DAY_END) }));
  };
  /** Picked on the calendar: written into the sentence like the days to tap. */
  const pickDate = (d: number, min?: number) => {
    pickDay({ label: "", words: `${rem ? "on" : "by"} ${fmtDate(d)}`, value: d });
    if (min != null) setEdit((e) => ({ ...e, deadline: atMinutes(d, min) }));
  };
  const pickLength = (a: Answer) => {
    feel("light");
    change(writeIn(text, said, "length", a.words));
    setNotSure(false);
    setEdit((e) => ({ ...e, estimate: a.value, sessions: undefined }));
  };
  const noDeadline = () => {
    feel("light");
    change(without(text, said, "day", "time"));
    setEdit((e) => ({ ...e, deadline: openWindow(now), open: true }));
  };
  const takeGrey = () => { if (grey == null) return; feel("light"); tip.done(); change(`${text}${grey} `); };
  const swipe = useSwipeToTake(grey != null, takeGrey);
  const goWithGuess = () => {
    feel("light");
    change(without(text, said, "length"));
    setEdit((e) => ({ ...e, estimate: undefined, sessions: undefined }));
    setNotSure(true);
  };

  const close = (id: string | null, r: AddResult) => { onDone(id); usePlan.getState().tellAdded(r, id, p?.title ?? "task"); };
  const input = useRef<ComponentRef<typeof TextInput>>(null), nameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const { height } = useWindowDimensions(), insets = useSafeAreaInsets();
  const place = useNearMiddle({
    top: firstRun ? insets.top : sheetTop(height, insets.top), lead: ASKS, pad: space[8], typing: !firstRun,
    first: firstRun ? { view: height - insets.top - barHeight(insets.bottom), y: space[6], h: 320 } : { view: height - sheetTop(height, insets.top), y: 80, h: 320 },
  });
  // the keyboard was put away: leave the field too, or the next tap on the + would not bring it back
  useEffect(() => { if (Platform.OS !== "web" && !place.typing) { input.current?.blur(); nameInput.current?.blur(); } }, [place.typing]);
  const onPlan = useAfterTyping(() => {
    if (!p || !canPlan) {   // too early: point at what is missing
      feel("light");
      const part = missing ?? "what";
      setOpen(null);
      setNudge((n) => ({ part, n: (n?.n ?? 0) + 1 }));
      if (part === "what") input.current?.focus();
      return;
    }
    if (rem) {
      onDone(null);
      usePlan.getState().addMine({ title: p.title, at: deadline!, lead: before });
      return;
    }
    const r = plan(p.commitment && times ? { ...p, commitment: { ...p.commitment, ...times, timeAssumed: false } } : p, text, { ...edit, deadline });
    if (!r) return;
    if (r.kind !== "task" || !r.taskId) { close(r.taskId, r); return; }
    // Gemma hasn't answered yet: don't wait, it tidies the title afterwards
    if (gemmaOn && !answered && !ownName && rules && worthAsking(rules, text)) usePlan.getState().tidyLater(r.taskId, text);
    if (r.unplaced > 0 && r.needed) setAfter({ r, id: r.taskId }); else close(r.taskId, r);
  });

  // what is heard goes straight into the field, so the boxes fill in as you speak
  useEffect(() => { if (voiceIn.text) change(voiceIn.text, true); }, [voiceIn.text]);   // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => { if (voice) void voiceIn.start(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const native = Platform.OS !== "web";

  const tipping = tip.on && !!grey && asked === "due";
  useEffect(() => { if (tipping) tip.seen(); }, [tipping]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- HALO's line: what he asks now, or what he says back
  const [line, mood] = ((): [string, HaloState] => {
    if (voiceIn.listening) return voiceIn.starting ? [copy.voice.inFieldWait, "quiet"] : [copy.voice.inField, "listening"];
    if (command) return [copy.addAsk.command, "explaining"];
    if (!p || asked === "what") return [p?.unnamed ? copy.addAsk.name : copy.addAsk.what, "hello"];
    if (asked === "due") {
      if (unsureDate) return [p.past ? copy.chips.past : copy.add.checkDate(whole(fmtDayDate(deadline))), "puzzled"];
      if (rem) return [copy.mine.askDay, "explaining"];
      const event = eventIn(p.title), ask = event ? copy.addAsk.dueEvent(event) : copy.addAsk.due;
      return [tipping ? `${ask} ${copy.addAsk.tapGrey}` : ask, "explaining"];
    }
    if (rem && asked === "length") return [late ? copy.mine.timePast : copy.mine.askTime, late ? "puzzled" : "explaining"];
    if (asked === "length") return [!fixed ? copy.addAsk.length(practiceIn(p.title), (estimate ?? 0) >= 120) : timeGuessed ? copy.addAsk.fixedTime(whole(fmtSpan(span.start, span.end))) : copy.addAsk.fixedWhen, "explaining"];
    if (fixed) return [copy.addAsk.fixed, "happy"];
    if (rem) return [copy.mine.willRing(whenLower(deadline! - before * 60_000, now), copy.mine.before(before)), "happy"];
    return [urgent ? copy.addAsk.urgent : guessed ? copy.addAsk.guess(whole(fmtDur(estimate ?? 0))) : copy.addAsk.ready, "happy"];
  })();

  const [ask, more] = inTwo(line), under = firstRun ? 0 : space[6] + TOUCH - space[4];   // under the X of the sheet

  // ---- the three boxes
  const names = rem ? copy.mine.box : fixed ? copy.addAsk.fixedBox : copy.addAsk.box;
  const what: Box = { part: "what", name: names.what, state: next === "what" ? "ask" : "empty", ...(p && !p.unnamed && { value: p.title, state: "ok", by: ownName ? "you" : thinking ? "reading" : ai.includes("title") ? "ai" : "you" }) };
  const due: Box = { part: "due", name: names.due, state: next === "due" || unsureDate ? "ask" : "empty" };
  const length: Box = { part: "length", name: names.length, state: next === "length" ? "ask" : "empty" };
  if (fixed) {
    const day = fixed.date ? new Date(fixed.date + "T12:00").getTime() : null, near = day != null && relDay(day, now);
    Object.assign(due, { state: "ok", ...(day == null ? { value: dayNames(fixed.days), note: fixed.days.length < 7 ? copy.addAsk.weekly : undefined } : { value: near === fmtDayDate(day) ? fmtDay(day) : near, note: fmtDate(day) }) });
    Object.assign(length, { value: shortSpan(span.start, span.end), ...(!timeGuessed ? { state: "ok" } : next !== "length" && { state: "guess", note: copy.addAsk.myGuess }) });
  } else if (p) {
    if (deadline != null) {
      const time = fmtTime(deadline).replace(isClock12() ? ":00" : "", "");
      Object.assign(due, { value: edit.open ? copy.taskPage.noDeadline : relDay(deadline, now), note: !rem && dueMinutes(deadline) < DAY_END && !edit.open ? copy.addAsk.by(time) : undefined, ...(dated && { state: "ok" }) });
    }
    const time = fmtDur(estimate ?? 0);
    if (rem) { if (timed && !late) Object.assign(length, { state: "ok", value: fmtTime(deadline) }); }
    else if (!guessed) Object.assign(length, { state: "ok", value: time, by: ai.includes("effort") ? "ai" : "you", note: learned && edit.estimate == null ? copy.addAsk.learned : undefined });
    else if (!p.unnamed && next === "length") length.note = copy.addAsk.iGuess(time);
    else if (!p.unnamed && next !== "what") Object.assign(length, { state: "guess", value: `~${time}`, note: copy.addAsk.myGuess });
  }
  const onBox = (part: Part) => {
    feel("light");
    if (part === "what" && what.value) { setOpen(null); setNaming(true); return; }   // typed in the box itself
    if (naming) input.current?.focus();   // the keyboard stays
    // the first name is typed in the sentence, and so are the days of a fixed time
    if (part === "what" || (fixed && part === "due")) { setOpen(null); input.current?.focus(); } else setOpen(open === part ? null : part);
  };

  // ---- quick answers to his question; when nothing is missing, two extras
  // the auxiliary one: offered at the end of the line, and on by itself after "Remind me to …"
  const asReminder: Choice[] = firstRun ? [] : [{ label: copy.mine.set, pressed: rem, onPress: () => { feel("light"); setOpen(null); setStepOpen(false); setRemind(!rem); } }];
  const choices: Choice[] = fixed ? (timeGuessed && open !== "length" ? [{ label: copy.addAsk.changeTime, onPress: () => setOpen("length") }] : [])
    : asked === "due" ? [
      ...(unsureDate ? [{ label: copy.add.yesDate(fmtDayDate(deadline)), onPress: () => { feel("light"); setOpen(null); setEdit((e) => ({ ...e, deadline })); } }] : []),
      ...dayAnswers(now).map((a) => ({ label: a.label, pressed: dated && !edit.open && deadline != null && startOfDay(deadline) === a.value, onPress: () => pickDay(a) })),
      { label: copy.pick.aDate, onPress: () => { feel("light"); setPick("day"); } },
      ...(rem ? [] : [{ label: copy.taskPage.noDeadline, pressed: !!edit.open, onPress: noDeadline }]),
    ] : asked === "length" && rem && deadline != null ? [
      ...HOURS.map((h) => atMinutes(startOfDay(deadline), h * 60)).filter((at) => at > now).map((at) => ({ label: clockText(at), pressed: at === deadline, onPress: () => { feel("light"); setOpen(null); setEdit((e) => ({ ...e, deadline: at })); } })),
      { label: copy.pick.aTime, onPress: () => { feel("light"); setPick("time"); } },
      ...asReminder,
    ] : asked === "length" ? [
      ...LENGTH_ANSWERS.map((a) => ({ label: a.label, pressed: !!p && !guessed && estimate === a.value, onPress: () => pickLength(a) })),
      { label: copy.addAsk.notSure, pressed: notSure && guessed, onPress: goWithGuess },
      ...asReminder,
    ] : next === null && rem && deadline != null ? [
      ...asReminder,
      ...leads.map((l) => ({ label: copy.mine.lead(l, clockText(deadline)), pressed: l === before, onPress: () => { feel("light"); setLead(l); } })),
    ] : next === null ? [
      { label: copy.add.urgent, pressed: urgent, onPress: () => { feel("light"); setEdit((e) => ({ ...e, urgent: !urgent })); } },
      { label: copy.addAsk.firstStep, pressed: stepOpen, onPress: () => { feel("light"); setStepOpen(!stepOpen); if (stepOpen) setEdit((e) => ({ ...e, firstStep: undefined })); } },
      ...asReminder,
    ] : [];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: firstRun ? c.bg : c.surface }}>
      <KeyboardScroll contentContainerStyle={s.wrap} onLayout={place.onView} settle={300}>
        {!firstRun && <View style={s.head}><SheetHeader title={copy.add.title} titleStyle={after ? undefined : place.beside} onClose={() => onDone(null)} /></View>}
        {/* his question, big in the room above the controls while there is some; read out once, by the row he stands in */}
        {!after && (
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.big, { top: under, height: place.room - ABOVE - under }, place.title]}>
            <Animated.View key={line} entering={FadeIn.duration(200)} style={s.said}>
              <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.4} style={[s.ask, BALANCED, { color: c.ink }]}>{ask}</Text>
              {more && <Text textBreakStrategy="balanced" style={[s.more, BALANCED, { color: c.ink2 }]}>{more}</Text>}
            </Animated.View>
          </Animated.View>
        )}

        {/* it is in the plan now: only the answer to "Plan it" is left */}
        {after ? (
          <FitCard taskId={after.id} onChosen={(opt, now) => {
            // "Plan what fits": the usual message with Undo; any other option says what it did itself
            if (opt.acceptRisk) close(after.id, { ...after.r, unplaced: opt.left ?? after.r.unplaced }); else onDone(after.id);
            if (now) setTimeout(() => router.push("/focus"), 350);
          }} />
        ) : (
          <Animated.View style={place.controls} onLayout={place.onBlock}>
            <HaloAsks text={line} mood={thinking && !voiceIn.listening ? "thinking" : mood} middle={place.mid} beside={place.beside} />
            <GestureDetector gesture={swipe.gesture}>
            <View collapsable={false} style={[s.field, { backgroundColor: c.surface, borderColor: voiceIn.listening ? c.accentStrong : focused ? c.primary : c.lineStrong }]}>
              <TextInput
                ref={input} testID="add-field" autoFocus={!firstRun} multiline submitBehavior="submit" returnKeyType="done" onSubmitEditing={onPlan}
                value={native ? undefined : text} textBreakStrategy="simple"
                onChangeText={(t) => change(t, true)}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                placeholder={firstRun ? copy.addAsk.typeHere : copy.addAsk.typeOrSay} placeholderTextColor={c.ink3}
                accessibilityLabel={copy.addAsk.what}
                {...typingColors(c)}
                style={[s.input, { color: c.ink }, grey != null && room > 74 && { minHeight: room }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]}
              >
                {native ? <Marked text={text} hl={p?.highlights ?? []} color={c.ink} mark={{ bg: wordTint(c), fg: c.onPrimarySoft }} /> : undefined}
              </TextInput>
              {grey != null && (
                <GreyWords key={(text + grey).toLowerCase()} words={grey} style={s.input} pull={swipe.pull} onTake={takeGrey} onHeight={setRoom}
                  typed={<Marked text={text} hl={native ? p?.highlights ?? [] : []} color={UNSEEN} mark={{ bg: "transparent", fg: UNSEEN }} />} />
              )}
              {!firstRun && <Pressable accessibilityRole="button" accessibilityLabel={voiceIn.listening ? copy.voice.stop : copy.add.sayTask} hitSlop={4}
                onPress={() => { feel("light"); if (voiceIn.listening) void voiceIn.finish(); else void voiceIn.start(); }}
                style={[s.mic, { backgroundColor: voiceIn.listening ? c.accentStrong : c.primarySoft }]}>
                {voiceIn.listening && !voiceIn.starting ? <VoiceWave levels={voiceIn.levels} color="#FFFFFF" width={22} height={18} bar={2.5} gap={2} /> : <Mic size={20} color={voiceIn.listening ? "#FFFFFF" : c.onPrimarySoft} strokeWidth={2} />}
              </Pressable>}
            </View>
            </GestureDetector>

            {command ? <CommandCard key={text} cmd={command} onDone={() => onDone(null)} /> : (
              <>
                <Boxes boxes={[what, due, length]} fixed={!!fixed} open={open} nudge={nudge} onPress={onBox} nameInput={nameInput}
                  naming={naming && what.value ? { value: named?.name ?? what.value, onChange: (name) => setNamed({ name, of: rules?.title ?? "" }), onDone: () => { setNaming(false); if (!ownName) setNamed(null); } } : null} />
                {!(open === "length" && fixed) && <Answers id={asked ?? "extras"} choices={choices} />}

                {open === "due" && isTask && !rem && dated && deadline != null && !edit.open && (
                  <View style={s.times}>
                    <PickBoxes day={startOfDay(deadline)} min={dueMinutes(deadline)} now={now} dayLabel={copy.add.dueDate} timeLabel={copy.add.dueTime}
                      refuse={(m) => (atMinutes(startOfDay(deadline), m || DAY_END) <= now ? copy.taskPage.timePast : null)} onDay={pickDate}
                      onTime={(m) => setEdit({ ...edit, deadline: atMinutes(startOfDay(deadline), m || DAY_END) })} />
                  </View>
                )}
                {open === "length" && fixed && (
                  <View style={[s.times, { marginTop: space[3] }]}>
                    <TimeField label={copy.add.starts} value={span.start} open={timeOpen === "start"} onOpen={() => setTimeOpen(timeOpen === "start" ? null : "start")}
                      onChange={(v) => setTimes(startAt(span, v, true))} />
                    <TimeField label={copy.add.ends} value={span.end} open={timeOpen === "end"} onOpen={() => setTimeOpen(timeOpen === "end" ? null : "end")}
                      onChange={(v, how) => setTimes(endAt(span, v, how))} />
                  </View>
                )}
                {pick === "day" && <PickDate title={rem ? copy.mine.day : copy.add.dueDate} value={dated && !edit.open ? deadline! : null} now={now} onPick={pickDate} onClose={() => setPick(null)} />}
                {pick === "time" && deadline != null && (
                  <PickTime title={copy.mine.time} value={timed ? dueMinutes(deadline) : startOfDay(deadline) === startOfDay(now) ? Math.min(23, Math.floor(dueMinutes(now) / 60) + 1) * 60 : 540} refuse={(m) => (atMinutes(startOfDay(deadline), m) <= now ? copy.taskPage.timePast : null)}
                    onPick={(m) => { setOpen(null); setEdit((e) => ({ ...e, deadline: atMinutes(startOfDay(deadline), m) })); }} onClose={() => setPick(null)} />
                )}
                {/* how many sittings: part of "how long", so it lives here and not as a row of its own */}
                {open === "length" && isTask && !rem && estimate != null && (
                  <SessionCount type={p.type} effort={total} asked={estimate} value={edit.sessions} onChange={(n) => setEdit({ ...edit, sessions: n })} />
                )}
                {stepOpen && isTask && (
                  <View style={s.step}>
                    <TextInput autoFocus multiline submitBehavior="blurAndSubmit" returnKeyType="done"
                      value={edit.firstStep ?? ""} onChangeText={(v) => setEdit({ ...edit, firstStep: v.replace(/\n/g, " ") })}
                      placeholder={copy.add.stepExample} placeholderTextColor={c.ink3} accessibilityLabel={copy.taskPage.firstStepHead}
                      style={[s.stepInput, { color: c.ink, borderColor: c.lineStrong }]} />
                    <Pressable accessibilityRole="button" accessibilityLabel={copy.add.suggest} onPress={() => { feel("light"); setEdit({ ...edit, firstStep: suggestFirstStep(p.title, p.type) }); }} style={s.stepBtn}>
                      <Sparkles size={18} color={c.primaryPress} />
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={copy.add.removeStep} onPress={() => { setStepOpen(false); setEdit({ ...edit, firstStep: undefined }); }} style={s.stepBtn}>
                      <X size={18} color={c.ink2} />
                    </Pressable>
                  </View>
                )}

                <Button size="lg" waiting={!canPlan} style={s.cta} onPress={onPlan}>{rem ? copy.mine.save : fixed ? copy.add.saveFixed : copy.add.planIt}</Button>
              </>
            )}
          </Animated.View>
        )}
      </KeyboardScroll>
      {firstRun && !after && <LessonBar onTap={() => input.current?.focus()} onSpoken={(t) => change(t)} />}
    </KeyboardAvoidingView>
  );
}

/** HALO's head stands out above his row. */
const ABOVE = 14;

const dueMinutes = (ms: number) => Math.round((ms - startOfDay(ms)) / 60_000);

const s = StyleSheet.create({
  // as tall as the page, so the controls stay inside it when they wait lower down (a screen reader skips what sticks out)
  wrap: { flexGrow: 1, paddingHorizontal: space.screen, paddingTop: space[6], paddingBottom: space[8] },
  head: { marginBottom: space[2] },
  big: { position: "absolute", left: space.screen, right: space.screen, justifyContent: "center" },
  said: { alignItems: "center", gap: 6 },
  ask: { textAlign: "center", ...type.display },
  more: { textAlign: "center", ...type.body },
  field: { borderRadius: radius.md, borderWidth: 2, minHeight: 78, paddingRight: PAD.mic },
  input: { minHeight: 74, paddingHorizontal: PAD.x, paddingVertical: PAD.y, fontSize: 16, lineHeight: 24, fontFamily: "PlusJakartaSans_500Medium", textAlignVertical: "top" },
  mic: { position: "absolute", right: 8, top: 8, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  times: { gap: space[2], marginTop: 4 },
  step: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  stepInput: { flex: 1, minHeight: TOUCH, paddingHorizontal: 14, paddingVertical: 11, textAlignVertical: "center", borderRadius: 14, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_500Medium" },
  stepBtn: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10 },
  cta: { marginTop: space[2] },
});
