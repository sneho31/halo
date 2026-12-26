import { router, useLocalSearchParams } from "expo-router";
import { Check, RotateCcw, Trash2 } from "lucide-react-native";
import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as copy from "../../copy";
import { atMinutes, minutesOfDay, startOfDay } from "../../engine/time";
import type { Mine } from "../../engine/types";
import { appNow } from "../../state/clock";
import { clockText, leadsFor } from "../../state/mine";
import { usePlan } from "../../state/store";
import { Button } from "../../ui/Button";
import { feel } from "../../ui/feel";
import { SheetHeader } from "../../ui/Header";
import { KeyboardScroll } from "../../ui/KeyboardScroll";
import { Pill } from "../../ui/kit";
import { PickBoxes } from "../../ui/pick/PickBoxes";
import { useTheme } from "../../ui/ThemeProvider";
import { space, TOUCH } from "../../ui/theme";
import { typingColors } from "../../ui/typing";

/** One reminder: its name, its day and time, and how long before it rings. A change counts at once, as on a task. */
export default function ReminderSheet() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const r = usePlan((s) => s.mine.find((x) => x.id === id));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/today"));
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={s.head}><SheetHeader title={copy.mine.title} onClose={back} /></View>
      {r ? <Edit key={r.id} r={r} /> : <Text style={[s.gone, { color: c.ink2 }]}>{copy.mine.gone}</Text>}
      {r && (
        <View style={[s.foot, { paddingBottom: insets.bottom + 12, borderTopColor: c.line }]}>
          <Button grow kind={r.done ? "outline" : "fill"} icon={r.done ? RotateCcw : Check} onPress={() => { usePlan.getState().finishMine(r.id, !r.done); back(); }}>{r.done ? copy.taskPage.reopen : copy.taskPage.markDone}</Button>
          <Button kind="outline" icon={Trash2} onPress={() => { usePlan.getState().deleteMine(r.id); back(); }}>{copy.taskPage.delete}</Button>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function Edit({ r }: { r: Mine }) {
  const { c } = useTheme();
  const { editMine } = usePlan.getState();
  const [now] = useState(() => appNow());
  const name = useRef<string>(r.title), input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const saveName = () => { const v = name.current.replace(/\s+/g, " ").trim(); if (v && v !== r.title) editMine(r.id, { title: v }); };
  const day = startOfDay(r.at), min = minutesOfDay(r.at);
  /** Another day or time: it must still be to come, and so must the time it rings. */
  const move = (d: number, m: number) => {
    const at = atMinutes(d, m);
    if (at <= now) { feel("light"); setProblem(copy.taskPage.timePast); return; }
    setProblem(null);
    const leads = leadsFor(at, now);
    if (at !== r.at) editMine(r.id, { at, lead: leads.includes(r.lead) ? r.lead : 0 });
  };
  return (
    <KeyboardScroll contentContainerStyle={s.wrap}>
      <Text style={[s.label, { color: c.ink2 }]}>{copy.mine.name}</Text>
      <TextInput ref={input} multiline submitBehavior="blurAndSubmit" returnKeyType="done" defaultValue={r.title} onChangeText={(t) => { name.current = t; }}
        onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); saveName(); }} accessibilityLabel={copy.mine.name} {...typingColors(c)}
        style={[s.name, { color: c.ink, borderColor: focused ? c.primary : c.lineStrong, backgroundColor: c.surface }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]} />
      <PickBoxes day={day} min={min} now={now} dayLabel={copy.mine.day} timeLabel={copy.mine.time} refuse={(m) => (atMinutes(day, m) <= now ? copy.taskPage.timePast : null)}
        onDay={(d, m) => move(d, m ?? min)} onTime={(m) => move(day, m)} />
      {problem && <Text accessibilityLiveRegion="polite" style={[s.problem, { color: c.onAccentSoft }]}>{problem}</Text>}
      {leadsFor(r.at, now).length > 0 && (
        <>
          <Text style={[s.label, { color: c.ink2 }]}>{copy.mine.when}</Text>
          <View style={s.pills}>
            {leadsFor(r.at, now).map((l) => <Pill key={l} pressed={l === r.lead} onPress={() => { feel("light"); editMine(r.id, { lead: l }); }}>{copy.mine.lead(l, clockText(r.at))}</Pill>)}
          </View>
        </>
      )}
    </KeyboardScroll>
  );
}

const s = StyleSheet.create({
  head: { paddingHorizontal: space.screen, paddingTop: space[6] },
  wrap: { paddingHorizontal: space.screen, paddingBottom: space[8] },
  label: { marginTop: 16, marginBottom: 6, fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  name: { minHeight: TOUCH, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_700Bold" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  problem: { marginTop: 8, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  gone: { padding: space.screen, fontSize: 15, lineHeight: 21, fontFamily: "PlusJakartaSans_500Medium" },
  foot: { flexDirection: "row", gap: 10, paddingHorizontal: space.screen, paddingTop: 12, borderTopWidth: 1 },
});
