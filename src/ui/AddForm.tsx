import { CalendarDays, Clock, Flag, Lock, Mic, Plus, Repeat, X } from "lucide-react-native";
import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { parseTask, type Parsed } from "../ai/ruleParser";
import * as copy from "../copy";
import { corrected } from "../engine/planner";
import { addDays, atMinutes, fmtClock, fmtDayDate, fmtDur, fmtTime, startOfDay, WD, weekday } from "../engine/time";
import type { Priority, Task } from "../engine/types";
import { Halo } from "../mascot/Halo";
import type { AddResult, TaskEdit } from "../state/service";
import { appNow } from "../state/clock";
import { usePlan } from "../state/store";
import { LessonBar } from "./BottomBar";
import { Chip, HaloLine, Pill } from "./kit";
import { Segmented } from "./Segmented";
import { SessionCount } from "./SessionCount";
import { feel } from "./feel";
import { TimeField } from "./TimeScrubber";
import { useTheme } from "./ThemeProvider";
import { radius, space, TOUCH } from "./theme";

const EXAMPLE = "Client proposal by Friday, about 5 hours";
const EFFORTS = [30, 60, 120, 180, 240, 360, 480];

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

/**
 * Add a task: type (or say) a sentence, check what HALO understood, adjust it, then "Plan it".
 * Used by the Add sheet and by the first run. onDone gets the new task's id (null for a fixed time).
 */
export function AddForm({ header, prefill, voice, firstRun, onDone }: { header: ReactNode; /** First run: the + below replaces the mic in the field. */ firstRun?: boolean; prefill?: string; voice?: boolean; onDone: (taskId: string | null) => void }) {
  const { c } = useTheme();
  const plan = usePlan((st) => st.plan);
  const noFace = usePlan((st) => st.voice === "off");
  const taskCount = usePlan((st) => st.tasks.length);
  const [now] = useState(() => appNow());
  const [text, setText] = useState(prefill ?? "");
  const [focused, setFocused] = useState(!firstRun);
  const [edit, setEdit] = useState<TaskEdit>({});
  const [editor, setEditor] = useState<"due" | "effort" | "time" | null>(null);
  const [dueOpen, setDueOpen] = useState(false);
  const [times, setTimes] = useState<{ start: number; end: number } | null>(null);
  const [timeOpen, setTimeOpen] = useState<"start" | "end">("start");
  const [stepOpen, setStepOpen] = useState(false);
  const [done, setDone] = useState<AddResult | null>(null);   // what "Plan it" did, told when the form closes
  const [offer, setOffer] = useState<{ id: string; moves: number } | null>(null);
  const [shortfall, setShortfall] = useState<{ fits: number; needed: number; id: string | null } | null>(null);

  const p: Parsed | null = useMemo(() => (text.trim() ? parseTask(text, now) : null), [text, now]);
  const isTask = p?.kind === "task";
  const deadline = edit.deadline ?? p?.deadline;
  const dueState = edit.deadline != null ? "solid" : p?.deadlineState ?? "missing";
  const estimate = edit.estimate ?? p?.estimate;
  const effortState = edit.estimate != null ? "solid" : p?.effortState ?? "assumed";
  const priority: Priority = edit.priority ?? p?.priority ?? "normal";
  const total = estimate != null ? corrected({ estimate, effortSource: "words" } as Task) : 0;
  const canPlan = !!p && (p.kind === "commitment" ? !!(p.commitment?.days.length || p.commitment?.date) : deadline != null && dueState !== "check");
  const dayChoices = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(startOfDay(now), i)), [now]);
  const dueMin = deadline != null ? Math.round((deadline - startOfDay(deadline)) / 60_000) : 1439;
  const fixed = times ?? { start: p?.commitment?.start ?? 540, end: p?.commitment?.end ?? 600 };
  const changeText = (t: string) => { setText(t); setEdit({}); setEditor(null); setTimes(null); setDueOpen(false); setShortfall(null); setOffer(null); setDone(null); };
  const close = (id: string | null, r: AddResult | null) => { onDone(id); if (r) usePlan.getState().tellAdded(r, id, p?.title ?? "task"); };
  const show = (r: AddResult, id: string | null) => {
    setOffer(null);
    if (r.unplaced > 0 && r.needed) { setDone(r); setShortfall({ fits: r.needed - r.unplaced, needed: r.needed, id }); }
    else close(id, r);
  };
  const onMove = () => { const r = offer && usePlan.getState().makeRoom(offer.id); if (offer && r) show(r, offer.id); else onKeep(); };
  const onKeep = () => { if (offer && done) show({ ...done, offer: undefined }, offer.id); };

  const onPlan = () => {
    if (!p || !canPlan) return;
    const r = plan(p.commitment && times ? { ...p, commitment: { ...p.commitment, ...times, timeAssumed: false } } : p, text, { ...edit, deadline });
    if (!r) return;
    if (r.offer && r.taskId) { setDone(r); setOffer({ id: r.taskId, moves: r.offer.length }); }
    else if (r.kind === "task") show(r, r.taskId);
    else close(r.taskId, r);
  };

  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [voiceNote, setVoiceNote] = useState(false);
  const native = Platform.OS !== "web";

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: firstRun ? c.bg : c.surface }}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <View style={s.head}>{header}</View>

        <View style={[s.field, { backgroundColor: c.surface, borderColor: focused ? c.primary : c.lineStrong, borderWidth: focused ? 2 : 1.5 }]}>
          <TextInput
            ref={input} autoFocus={!firstRun} multiline
            value={native ? undefined : text}
            onChangeText={changeText}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            placeholder={copy.add.placeholder}
            placeholderTextColor={c.ink3}
            accessibilityLabel="What do you need to get done?"
            selectionColor={c.primary}
            style={[s.input, { color: c.ink }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]}
          >
            {native ? <Marked text={text} hl={p?.highlights ?? []} color={c.ink} mark={{ bg: c.primarySoft, fg: c.onPrimarySoft }} /> : undefined}
          </TextInput>
          {!firstRun && <Pressable accessibilityRole="button" accessibilityLabel={copy.add.sayTask} style={[s.mic, { backgroundColor: voice ? c.accent : c.primarySoft }]}>
            <Mic size={20} color={voice ? c.onAccent : c.onPrimarySoft} strokeWidth={2} />
          </Pressable>}
        </View>
        {voiceNote && <Text style={[s.hintTxt, { color: c.ink2, marginTop: 10 }]}>{copy.onboarding.voiceSoon}</Text>}

        {taskCount < 3 && !p && (
          <View style={s.hint}>{!noFace && <Halo state="explaining" size={22} />}<Text style={[s.hintTxt, { color: c.ink2 }]}>{copy.add.tip}</Text></View>
        )}

        {!text && (
          <Pressable accessibilityRole="button" onPress={() => changeText(EXAMPLE)} style={[s.try, { borderColor: c.lineStrong }]}>
            <Text style={[s.tryCap, { color: c.ink3 }]}>{copy.add.tryOne}</Text>
            <Text style={[s.tryTxt, { color: c.ink }]}>{EXAMPLE}</Text>
          </Pressable>
        )}

        {p && (
          <>
            <Text style={[s.caption, { color: c.ink3 }]}>{copy.add.understood}</Text>
            <View style={s.chips}>
              {isTask ? (
                <>
                  <Chip label={p.title} grow />
                  {dueState !== "missing" && deadline != null && (
                    <Chip icon={CalendarDays} state={dueState} open={editor === "due"} onPress={() => setEditor(editor === "due" ? null : "due")}
                      label={`${fmtDayDate(deadline)}, ${fmtTime(deadline)}`} note={dueState === "check" ? copy.chips.check : undefined} />
                  )}
                  <Chip icon={Clock} state={effortState} open={editor === "effort"} onPress={() => setEditor(editor === "effort" ? null : "effort")}
                    label={`${effortState === "assumed" ? "~" : ""}${fmtDur(estimate ?? 0)}`} note={effortState === "assumed" ? copy.chips.guess : undefined} />
                  {p.urgent && <Chip icon={Flag} label="Urgent" />}
                </>
              ) : p.commitment && (
                <>
                  <Chip icon={Lock} label={p.title} grow />
                  {p.commitment.date
                    ? <Chip icon={CalendarDays} label={`${fmtDayDate(new Date(p.commitment.date + "T12:00").getTime())}, once`} />
                    : <Chip icon={Repeat} label={`Every ${p.commitment.days.length === 7 ? "day" : p.commitment.days.map((d) => WD[d]).join(", ")}`} />}
                  <Chip icon={Clock} state={p.commitment.timeAssumed && !times ? "assumed" : "solid"} open={editor === "time"} onPress={() => setEditor(editor === "time" ? null : "time")} label={`${fmtClock(fixed.start)} – ${fmtClock(fixed.end)}`}
                    note={p.commitment.timeAssumed && !times ? copy.chips.guess : undefined} />
                </>
              )}
            </View>

            {isTask && dueState === "missing" && (
              <View style={[s.box, { backgroundColor: c.surfaceSunk }]}>
                <HaloLine>{copy.add.whenDue}</HaloLine>
                <View style={s.pills}>
                  <Pill onPress={() => setEdit({ ...edit, deadline: atMinutes(now, 1439) })}>Today</Pill>
                  <Pill onPress={() => setEdit({ ...edit, deadline: atMinutes(addDays(now, 1), 1439) })}>Tomorrow</Pill>
                  <Pill onPress={() => setEdit({ ...edit, deadline: atMinutes(addDays(now, (7 - weekday(now)) % 7), 1439) })}>This week</Pill>
                  <Pill onPress={() => setEditor("due")}>Pick date</Pill>
                  <Pill onPress={() => setEdit({ ...edit, deadline: atMinutes(addDays(now, 14), 1439) })}>No deadline</Pill>
                </View>
              </View>
            )}
            {isTask && dueState === "check" && editor !== "due" && deadline != null && (
              <View style={[s.box, { backgroundColor: c.accentSoft }]}>
                <HaloLine>{p.past ? copy.chips.past : `Please check the date. Did you mean ${fmtDayDate(deadline)}?`}</HaloLine>
                <View style={s.pills}>
                  <Pill onPress={() => setEdit({ ...edit, deadline })}>Yes, {fmtDayDate(deadline)}</Pill>
                  <Pill onPress={() => setEditor("due")}>Pick a date</Pill>
                </View>
              </View>
            )}
            {editor === "due" && (
              <View style={[s.box, { backgroundColor: c.surfaceSunk }]}>
                <Text style={[s.boxTitle, { color: c.ink2 }]}>Due date</Text>
                <View style={s.pills}>
                  {dayChoices.map((d, i) => (
                    <Pill key={d} pressed={deadline != null && startOfDay(deadline) === d} onPress={() => { feel("light"); setEdit({ ...edit, deadline: atMinutes(d, dueMin) }); if (!dueOpen) setEditor(null); }}>
                      {i === 0 ? "Today" : i === 1 ? "Tomorrow" : fmtDayDate(d)}
                    </Pill>
                  ))}
                  <Pill onPress={() => { setEdit({ ...edit, deadline: atMinutes(addDays(now, 14), 1439) }); setEditor(null); }}>No deadline</Pill>
                </View>
                {deadline != null && <TimeField label={copy.add.dueTime} value={dueMin} open={dueOpen} onOpen={() => setDueOpen(!dueOpen)} ground={c.surface}
                  settle={(v) => v || 1439} onChange={(v) => setEdit({ ...edit, deadline: atMinutes(startOfDay(deadline), v) })} />}
              </View>
            )}
            {editor === "time" && p.commitment && (
              <View style={[s.box, { backgroundColor: c.surfaceSunk }]}>
                <TimeField label={copy.add.starts} value={fixed.start} open={timeOpen === "start"} onOpen={() => setTimeOpen("start")}
                  settle={(v) => Math.min(v, 1425)} onChange={(v) => setTimes({ start: v, end: Math.min(1440, v + Math.max(15, fixed.end - fixed.start)) })} />
                <TimeField label={copy.add.ends} value={fixed.end} open={timeOpen === "end"} onOpen={() => setTimeOpen("end")}
                  settle={(v) => Math.max(v || 1440, fixed.start + 15)} onChange={(v) => setTimes({ ...fixed, end: v })} />
              </View>
            )}
            {editor === "effort" && (
              <View style={[s.box, { backgroundColor: c.surfaceSunk }]}>
                <Text style={[s.boxTitle, { color: c.ink2 }]}>How long will it take?</Text>
                <View style={s.pills}>
                  {EFFORTS.map((m) => (
                    <Pill key={m} pressed={estimate === m} onPress={() => { setEdit({ ...edit, estimate: m, sessions: undefined }); setEditor(null); }}>{m === 240 ? "Half a day" : fmtDur(m)}</Pill>
                  ))}
                </View>
              </View>
            )}

            {isTask && (
              <View style={[s.tune, { borderTopColor: c.line }]}>
                <View style={[s.tuneRow, { borderBottomColor: c.line }]}>
                  <View style={s.tuneLabel}><Flag size={18} color={c.ink3} /><Text style={[s.tuneTxt, { color: c.ink }]}>Priority</Text></View>
                  <View style={{ width: 216 }}>
                    <Segmented label="Priority" value={priority} onChange={(v) => setEdit({ ...edit, priority: v })}
                      options={[{ id: "low", label: "Low" }, { id: "normal", label: "Normal" }, { id: "high", label: "High" }]} />
                  </View>
                </View>
                {estimate != null && (
                  <SessionCount type={p.type} effort={total} value={edit.sessions} onChange={(n) => setEdit({ ...edit, sessions: n })} />
                )}
              </View>
            )}

            {isTask && (stepOpen ? (
              <View style={s.step}>
                <TextInput autoFocus value={edit.firstStep ?? ""} onChangeText={(v) => setEdit({ ...edit, firstStep: v })}
                  placeholder="e.g. write the 3 main headings" placeholderTextColor={c.ink3} accessibilityLabel="First step"
                  style={[s.stepInput, { color: c.ink, borderColor: c.lineStrong }]} />
                <Pressable accessibilityRole="button" accessibilityLabel="Remove first step" onPress={() => { setStepOpen(false); setEdit({ ...edit, firstStep: undefined }); }} style={s.close}>
                  <X size={18} color={c.ink2} />
                </Pressable>
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setStepOpen(true)} style={[s.addStep, { borderTopColor: c.line }]}>
                <Plus size={16} color={c.primaryPress} strokeWidth={2.4} />
                <Text style={[s.addStepTxt, { color: c.primaryPress }]}>{copy.add.firstStep}</Text>
              </Pressable>
            ))}
          </>
        )}

        {offer ? (
          <View style={[s.notice, { backgroundColor: c.accentSoft }]}>
            <Text style={[s.noticeTxt, { color: c.onAccentSoft }]}>{copy.add.offer(offer.moves)}</Text>
            <Pressable accessibilityRole="button" onPress={onMove} style={[s.cta, { backgroundColor: c.primary }]}><Text style={[s.ctaTxt, { color: c.onPrimary }]}>{copy.add.moveThem}</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={onKeep} style={[s.cta, { marginTop: 0 }]}><Text style={[s.ctaTxt, { color: c.onAccentSoft }]}>{copy.add.keepPlan}</Text></Pressable>
          </View>
        ) : shortfall ? (
          <View style={[s.notice, { backgroundColor: c.accentSoft }]}>
            <Text style={[s.noticeTxt, { color: c.onAccentSoft }]}>{copy.add.partFits(fmtDur(shortfall.fits), fmtDur(shortfall.needed))}</Text>
            <Text style={[s.noticeSmall, { color: c.onAccentSoft }]}>{copy.add.partFitsMore}</Text>
            <Pressable accessibilityRole="button" onPress={() => close(shortfall.id, done)} style={[s.cta, { backgroundColor: c.primary }]}>
              <Text style={[s.ctaTxt, { color: c.onPrimary }]}>{copy.add.ok}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable disabled={!canPlan} onPress={onPlan} accessibilityRole="button" accessibilityState={{ disabled: !canPlan }}
            style={({ pressed }) => [s.cta, { backgroundColor: pressed ? c.primaryPress : c.primary, opacity: canPlan ? 1 : 0.42 }]}>
            <Text style={[s.ctaTxt, { color: c.onPrimary }]}>{p?.kind === "commitment" ? copy.add.saveFixed : copy.add.planIt}</Text>
          </Pressable>
        )}
      </ScrollView>
      {firstRun && <LessonBar onTap={() => input.current?.focus()} onHold={() => setVoiceNote(true)} />}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: space.screen, paddingTop: space[6], paddingBottom: space[8] },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space[4] },
  title: { fontSize: 22, lineHeight: 28, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.3 },
  close: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10 },
  field: { borderRadius: radius.md, minHeight: 78, paddingRight: 56 },
  input: { minHeight: 74, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, lineHeight: 24, fontFamily: "PlusJakartaSans_500Medium", textAlignVertical: "top" },
  mic: { position: "absolute", right: 8, top: 8, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  hint: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  hintTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  try: { gap: 4, marginTop: 14, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, borderWidth: 1.5, borderStyle: "dashed" },
  tryCap: { fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold" },
  tryTxt: { fontSize: 14.5, lineHeight: 20, fontFamily: "PlusJakartaSans_600SemiBold" },
  caption: { marginTop: 16, marginBottom: 8, fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  box: { gap: 10, marginTop: 12, padding: 12, borderRadius: 16 },
  boxTitle: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tune: { marginTop: 14, borderTopWidth: 1 },
  tuneRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 60, borderBottomWidth: 1 },
  tuneLabel: { flexDirection: "row", alignItems: "center", gap: 8 },
  tuneTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  step: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 },
  stepInput: { flex: 1, height: TOUCH, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_500Medium" },
  addStep: { flexDirection: "row", alignItems: "center", gap: 8, height: 52, marginTop: 8, borderTopWidth: 1 },
  addStepTxt: { fontSize: 14.5, fontFamily: "PlusJakartaSans_700Bold" },
  notice: { gap: space[2], marginTop: space[4], padding: space[4], borderRadius: radius.md },
  noticeTxt: { fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
  noticeSmall: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  cta: { minHeight: 54, marginTop: space[4], borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  ctaTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
