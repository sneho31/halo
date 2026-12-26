/*
  The add sheet over the home screen, opened by the Quick add widget (modules/halo-live QuickAddActivity, registered as
  "quickadd" in index.ts). Type or say one sentence; HALO plans it and the sheet shows what it did, with Undo.
  Anything that needs more than one sentence (no deadline yet, a change to the plan, the first run) opens HALO's own
  Add sheet with the words already in it.
*/
import {
  PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, useFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import { Check, Mic, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { closeQuickAdd } from "../../modules/halo-live";
import { parseCommand } from "../ai/commands";
import { parseTask } from "../ai/ruleParser";
import { useVoice } from "../ai/useVoice";
import * as copy from "../copy";
import { getDb, initDb } from "../db/client";
import { ownShort } from "../engine/planner";
import { fmtDayDate, fmtDur, fmtRange, fmtSpan, fmtTime, WD } from "../engine/time";
import { appNow } from "../state/clock";
import { ringsAt, usualLead } from "../state/mine";
import { usePlan } from "../state/store";
import { mineSnapshot, restoreSnapshot, takeSnapshot, type Snapshot } from "../state/taskActions";
import { feel } from "../ui/feel";
import { typingColors } from "../ui/typing";
import { ThemeProvider, useTheme } from "../ui/ThemeProvider";
import { useWidgets } from "./useWidgets";

const W = copy.widgets;
const F = { m: "PlusJakartaSans_500Medium", s: "PlusJakartaSans_600SemiBold", b: "PlusJakartaSans_700Bold", x: "PlusJakartaSans_800ExtraBold" };

interface Result {
  heading: string;
  sub: string;
  rows: { day: string; time: string }[];
  summary: string;
  note: string | null;
  taskId: string | null;
}

export function QuickAddRoot({ mode }: { mode?: string }) {
  const [fonts] = useFonts({ PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  const [plan, setPlan] = useState<"opening" | "open" | "failed">("opening");
  useEffect(() => {
    // HALO may not be running: open the plan first (when it is, this just reads it again)
    initDb().then(() => { usePlan.getState().load(); setPlan("open"); }).catch(() => setPlan("failed"));
  }, []);
  if (!fonts || plan === "opening") return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {plan === "open" && <WidgetsInStep />}
        <Sheet voice={mode === "voice"} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Only with the plan open: without it, an empty day would go to the widgets. */
function WidgetsInStep() { useWidgets(); return null; }

/** How long the sheet listens for the first words before it offers typing instead. */
const WAIT_MS = 12_000;

function Sheet({ voice }: { voice: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<"type" | "listen" | "result">(voice ? "listen" : "type");
  const [text, setText] = useState("");
  const [hint, setHint] = useState<string>(W.sheetHint);
  const [result, setResult] = useState<Result | null>(null);
  const [kb, setKb] = useState(0);
  const snap = useRef<Snapshot | null>(null);
  const sent = useRef(false);
  const wasListening = useRef(false);

  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", (e) => setKb(e.endCoordinates.height));
    const b = Keyboard.addListener("keyboardDidHide", () => setKb(0));
    return () => { a.remove(); b.remove(); };
  }, []);

  const voiceIn = useVoice(() => { setPhase("type"); });
  // nobody is holding a button here, so wait a while for the first words instead of stopping at once
  const listen = () => { setPhase("listen"); void voiceIn.start({ waitMs: WAIT_MS }); };
  useEffect(() => { if (voice) listen(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  // the recogniser stops by itself after a pause: plan what was said. Only a listening that was going on can end: opened
  // from the widget's microphone, the sheet is drawn once before it starts, and that is not "nothing heard"
  useEffect(() => {
    const ended = wasListening.current && !voiceIn.listening;
    wasListening.current = voiceIn.listening;
    if (!ended || phase !== "listen") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it answers the recogniser, which stopped by itself
    if (voiceIn.text.trim()) submit(voiceIn.text); else { setHint(W.notHeard); setPhase("type"); }
  }, [voiceIn.listening]);   // eslint-disable-line react-hooks/exhaustive-deps

  const handoff = (t: string) => {
    void Linking.openURL(`halo://add?prefill=${encodeURIComponent(t)}`);
    closeQuickAdd();
  };

  function submit(raw: string) {
    const t = raw.trim();
    if (!t || sent.current) return;
    sent.current = true;
    const s = usePlan.getState(), now = appNow();
    if (s.welcome !== "done" || parseCommand(t, now, s.tasks)) { handoff(t); return; }
    const p = parseTask(t, now);
    const canPlan = p.kind === "commitment" ? !!(p.commitment?.days.length || p.commitment?.date) : p.deadline != null && p.deadlineState !== "check" && !p.past;
    if (!canPlan || (p.remind && !p.said.time)) { handoff(t); return; }
    if (p.remind) {   // a reminder: only a name and a time
      const at = p.deadline!, lead = usualLead(p.title, at, now), rings = ringsAt({ id: "", title: p.title, at, lead });
      snap.current = mineSnapshot(getDb());
      s.addMine({ title: p.title, at, lead }, true);
      show({ heading: copy.mine.widgetSet, sub: p.title, rows: [{ day: fmtDayDate(rings), time: fmtTime(rings) }], summary: lead ? copy.mine.lead(lead, "") : "", note: null, taskId: null });
      return;
    }
    snap.current = takeSnapshot(getDb(), true);
    const r = s.plan(p, t);
    if (!r) { handoff(t); return; }
    const after = usePlan.getState();
    let res: Result;
    if (r.kind === "task") {
      const ses = after.sessions.filter((x) => x.taskId === r.taskId && x.state === "planned").sort((a, b) => a.start - b.start);
      const min = ses.reduce((n, x) => n + (x.end - x.start) / 60_000, 0);
      const added = after.tasks.find((x) => x.id === r.taskId);
      const late = added ? ownShort(added, after.sessions) : 0;   // the user's own hours without a place; the margin may simply be shorter
      res = {
        heading: W.planned,
        sub: p.deadline != null ? `${r.title} · ${W.dueOn(fmtDayDate(p.deadline))}` : r.title,
        rows: ses.slice(0, 5).map((x) => ({ day: fmtDayDate(x.start), time: fmtRange(x.start, x.end) })),
        summary: ses.length ? W.sessions(fmtDur(min), ses.length) : "",
        note: late > 0 ? W.partFit(fmtDur(late)) : added?.margin === 0 ? W.noMargin(fmtDur(added.estimate)) : null,
        taskId: r.taskId,
      };
    } else {
      const cm = p.commitment!;
      const days = cm.date ? fmtDayDate(new Date(`${cm.date}T12:00`).getTime()) : cm.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ");
      res = { heading: W.added, sub: r.title, rows: [{ day: days, time: fmtSpan(cm.start, cm.end) }], summary: "", note: null, taskId: null };
    }
    show(res);
  }

  function show(res: Result) {
    Keyboard.dismiss();
    feel("planned");
    setResult(res);
    setPhase("result");
  }

  const undo = () => {
    if (snap.current) { restoreSnapshot(getDb(), snap.current, appNow()); usePlan.getState().load(); }
    feel("removed");
    snap.current = null;
    sent.current = false;
    setResult(null);
    setHint(W.undone);
    setPhase("type");
  };
  const open = () => { void Linking.openURL(result?.taskId ? `halo://task/${result.taskId}` : "halo://today"); closeQuickAdd(); };
  const close = () => { voiceIn.cancel(); closeQuickAdd(); };

  const pad = kb + insets.bottom + 20;   // Android gives the keyboard's height without the navigation bar below it
  const btn = (fill: boolean) => [s.btn, fill ? { backgroundColor: c.primary } : { borderWidth: 1.5, borderColor: c.line, backgroundColor: c.surface }];

  return (
    <View style={s.root}>
      <Pressable accessibilityLabel={W.close} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
      <View style={[s.sheet, { backgroundColor: c.surface, paddingBottom: pad }]}>
        <View style={[s.grab, { backgroundColor: c.line }]} />

        {phase === "type" && (
          <View style={{ gap: 12 }}>
            <View style={s.row}>
              <Text accessibilityRole="header" style={[s.h, { color: c.ink }]}>{W.sheetTitle}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={W.close} hitSlop={12} onPress={close}><X size={22} color={c.ink2} /></Pressable>
            </View>
            <TextInput
              autoFocus multiline value={text} onChangeText={setText}
              placeholder={copy.add.placeholder} placeholderTextColor={c.ink3} {...typingColors(c)}
              accessibilityLabel={W.sheetTitle} onSubmitEditing={() => submit(text)} blurOnSubmit returnKeyType="done"
              style={[s.field, { color: c.ink, borderColor: c.primary, fontFamily: F.m }]}
            />
            <Text style={[s.hint, { color: c.ink2 }]}>{hint}</Text>
            <View style={s.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={W.byVoice} onPress={() => { feel("light"); listen(); }}
                style={[s.mic, { backgroundColor: c.primarySoft }]}><Mic size={22} color={c.onPrimarySoft} /></Pressable>
              <Pressable accessibilityRole="button" disabled={!text.trim()} onPress={() => submit(text)} style={[...btn(true), { opacity: text.trim() ? 1 : 0.5 }]}>
                <Text style={[s.btnTxt, { color: c.onPrimary }]}>{W.add}</Text>
              </Pressable>
            </View>
          </View>
        )}

        {phase === "listen" && (
          <View style={{ gap: 18, alignItems: "center" }}>
            <View style={[s.row, { alignSelf: "stretch", justifyContent: "flex-start", gap: 8 }]}>
              <View style={[s.live, { backgroundColor: voiceIn.starting ? c.lineStrong : c.accent }]} />
              <Text accessibilityRole="header" style={[s.h, { color: c.ink }]}>{voiceIn.starting ? W.getReady : W.listening}</Text>
            </View>
            <View style={[s.ring3, { backgroundColor: c.bg }]}><View style={[s.ring2, { backgroundColor: c.primarySoft }]}><View style={[s.ring1, { backgroundColor: c.primary }]}><Mic size={36} color={c.onPrimary} /></View></View></View>
            <Text style={[s.heard, { color: voiceIn.text ? c.ink : c.ink3 }]}>{voiceIn.text || W.sheetHint}</Text>
            <View style={[s.row, { alignSelf: "stretch", gap: 10 }]}>
              <Pressable accessibilityRole="button" onPress={() => { const t = voiceIn.text; setPhase("type"); voiceIn.cancel(); setText(t); }} style={[...btn(false), { flex: 1 }]}>
                <Text style={[s.btnTxt, { color: c.ink }]}>{W.typeInstead}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => { void voiceIn.finish().then((t) => { if (t.trim()) submit(t); else setPhase("type"); }); }} style={[...btn(true), { flex: 1 }]}>
                <Text style={[s.btnTxt, { color: c.onPrimary }]}>{W.stop}</Text>
              </Pressable>
            </View>
          </View>
        )}

        {phase === "result" && result && (
          <View style={{ gap: 16 }}>
            <View style={[s.row, { justifyContent: "flex-start", gap: 12 }]}>
              <View style={[s.tick, { backgroundColor: c.primarySoft }]}><Check size={22} color={c.onPrimarySoft} strokeWidth={2.6} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text accessibilityRole="header" style={[s.h2, { color: c.ink }]}>{result.heading}</Text>
                <Text numberOfLines={2} style={[s.sub, { color: c.ink2 }]}>{result.sub}</Text>
              </View>
            </View>
            {result.rows.length > 0 && (
              <View style={[s.card, { backgroundColor: c.bg }]}>
                {result.rows.map((r, i) => (
                  <View key={i} style={[s.item, i < result.rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }]}>
                    <View style={[s.dot, { backgroundColor: c.primary }]} />
                    <Text style={[s.day, { color: c.ink }]}>{r.day}</Text>
                    <Text style={[s.time, { color: c.ink2 }]}>{r.time}</Text>
                  </View>
                ))}
              </View>
            )}
            {!!result.summary && <Text style={[s.sub, { color: c.ink2 }]}>{result.summary}</Text>}
            {!!result.note && <Text style={[s.sub, { color: c.onAccentSoft }]}>{result.note}</Text>}
            <View style={[s.row, { gap: 10 }]}>
              <Pressable accessibilityRole="button" onPress={undo} hitSlop={6} style={s.text}><Text style={[s.btnTxt, { color: c.primaryPress }]}>{W.undo}</Text></Pressable>
              <View style={{ flex: 1 }} />
              <Pressable accessibilityRole="button" onPress={open} style={btn(!!result.note)}><Text style={[s.btnTxt, { color: result.note ? c.onPrimary : c.ink }]}>{W.openHalo}</Text></Pressable>
              {!result.note && <Pressable accessibilityRole="button" onPress={() => closeQuickAdd()} style={btn(true)}><Text style={[s.btnTxt, { color: c.onPrimary }]}>{W.close}</Text></Pressable>}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10 },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 14 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  h: { fontSize: 18, lineHeight: 24, fontFamily: F.x },
  h2: { fontSize: 20, lineHeight: 26, fontFamily: F.x },
  field: { borderWidth: 2, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, lineHeight: 23, minHeight: 76, textAlignVertical: "top" },
  hint: { fontSize: 13, lineHeight: 18, fontFamily: F.m },
  mic: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  btn: { height: 48, paddingHorizontal: 24, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  btnTxt: { fontSize: 15, fontFamily: F.b },
  text: { height: 48, paddingHorizontal: 6, justifyContent: "center" },
  live: { width: 8, height: 8, borderRadius: 4 },
  ring3: { width: 168, height: 168, borderRadius: 84, alignItems: "center", justifyContent: "center" },
  ring2: { width: 128, height: 128, borderRadius: 64, alignItems: "center", justifyContent: "center" },
  ring1: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  heard: { fontSize: 20, lineHeight: 28, fontFamily: F.s, textAlign: "center", minHeight: 56 },
  tick: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  sub: { fontSize: 14, lineHeight: 20, fontFamily: F.m },
  card: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  day: { flex: 1, fontSize: 15, fontFamily: F.s },
  time: { fontSize: 14, fontFamily: F.m, fontVariant: ["tabular-nums"] },
});
