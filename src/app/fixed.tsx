import { router, useLocalSearchParams } from "expo-router";
import { Trash2, X } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as copy from "../copy";
import { addDays, dayKey, startOfDay, WD } from "../engine/time";
import { usePlan } from "../state/store";
import { newCommitmentId } from "../state/service";
import { feel } from "../ui/feel";
import { Segmented } from "../ui/Segmented";
import { useTheme } from "../ui/ThemeProvider";
import { TimeField } from "../ui/TimeScrubber";
import { radius, TOUCH } from "../ui/theme";

const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Add or change a fixed time by hand: what, which days (or one date), from and to. HALO never plans over it. */
export default function FixedTime() {
  const { c } = useTheme();
  // from the Your day dial: the day shown and its first free hour
  const { id, day, start: start0, end: end0 } = useLocalSearchParams<{ id?: string; day?: string; start?: string; end?: string }>();
  const old = usePlan((s) => s.commitments.find((x) => x.id === id));
  const now = usePlan((s) => s.now);
  const [title, setTitle] = useState(old?.title ?? "");
  const [repeat, setRepeat] = useState<"weekly" | "once">(old?.date ? "once" : "weekly");
  const [days, setDays] = useState<number[]>(old?.days ?? (day != null ? [Number(day)] : []));
  const [date, setDate] = useState<string>(old?.date ?? dayKey(now));
  const [start, setStart] = useState(old?.start ?? (start0 != null ? Number(start0) : 18 * 60));
  const [end, setEnd] = useState(old?.end ?? (end0 != null ? Number(end0) : 19 * 60));
  const [open, setOpen] = useState<"start" | "end" | null>(null);
  const dates = Array.from({ length: 14 }, (_, i) => addDays(startOfDay(now), i));
  const ok = title.trim().length > 0 && end > start && (repeat === "once" || days.length > 0);
  const save = () => {
    if (!ok) return;
    usePlan.getState().saveFixed({ id: old?.id ?? newCommitmentId(), title: title.trim(), days: repeat === "weekly" ? days : [], ...(repeat === "once" ? { date } : {}), start, end }, old?.id);
    router.back();
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <View style={s.head}>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{old ? copy.fixed.edit : copy.fixed.add}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}><X size={22} color={c.ink2} /></Pressable>
        </View>
        <Text style={[s.lead, { color: c.ink2 }]}>{copy.fixed.lead}</Text>

        <Text style={[s.label, { color: c.ink }]}>{copy.fixed.what}</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder={copy.fixed.placeholder} placeholderTextColor={c.ink3} accessibilityLabel={copy.fixed.what}
          style={[s.input, { color: c.ink, borderColor: c.lineStrong, backgroundColor: c.bg }]} />

        <Text style={[s.label, { color: c.ink }]}>{copy.fixed.when}</Text>
        <Segmented label={copy.fixed.when} value={repeat} onChange={setRepeat} options={[{ id: "weekly", label: copy.fixed.weekly }, { id: "once", label: copy.fixed.once }]} />
        {repeat === "weekly" ? (
          <View style={s.days}>
            {ORDER.map((d) => {
              const on = days.includes(d);
              return (
                <Pressable key={d} hitSlop={{ top: 3, bottom: 3, left: 2, right: 2 }} accessibilityRole="button" accessibilityLabel={WD[d]} accessibilityState={{ selected: on }} onPress={() => { feel("light"); setDays(on ? days.filter((x) => x !== d) : [...days, d]); }}
                  style={[s.dayPill, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.surface }]}>
                  <Text style={[s.dayTxt, { color: on ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 2)}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.dates}>
            {dates.map((d) => {
              const on = dayKey(d) === date;
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { feel("light"); setDate(dayKey(d)); }}
                  style={[s.date, { backgroundColor: on ? c.primary : c.surfaceSunk }]}>
                  <Text style={[s.dateName, { color: on ? c.onPrimary : c.ink2 }]}>{d === startOfDay(now) ? "Today" : WD[new Date(d).getDay()]}</Text>
                  <Text style={[s.dateNum, { color: on ? c.onPrimary : c.ink }]}>{new Date(d).getDate()}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        <View style={[s.times, { borderColor: c.line }]}>
          <TimeField plain label={copy.fixed.from} value={start} open={open === "start"} onOpen={() => setOpen(open === "start" ? null : "start")}
            onChange={(v) => { setStart(v); if (end <= v) setEnd(Math.min(1440, v + 60)); }} />
          <TimeField plain label={copy.fixed.to} value={end} open={open === "end"} onOpen={() => setOpen(open === "end" ? null : "end")}
            settle={(v) => (v <= start ? Math.min(1440, start + 15) : v)} onChange={setEnd} />
        </View>
        {end <= start && <Text style={[s.warn, { color: c.onAccentSoft }]}>{copy.fixed.endAfter}</Text>}

        {old && (
          <Pressable accessibilityRole="button" onPress={() => { usePlan.getState().removeCommitment(old.id); router.back(); }} style={s.remove}>
            <Trash2 size={17} color={c.ink2} /><Text style={[s.removeTxt, { color: c.ink2 }]}>{copy.fixed.remove}</Text>
          </Pressable>
        )}
      </ScrollView>
      <View style={[s.foot, { borderTopColor: c.line }]}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ok }} onPress={save}
          style={({ pressed }) => [s.cta, { backgroundColor: !ok ? c.surfaceSunk : pressed ? c.primaryPress : c.primary }]}>
          <Text style={[s.ctaTxt, { color: ok ? c.onPrimary : c.ink3 }]}>{copy.fixed.save}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, gap: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 22, lineHeight: 28, fontFamily: "PlusJakartaSans_800ExtraBold" },
  close: { width: TOUCH, height: TOUCH, marginRight: -10, alignItems: "center", justifyContent: "center" },
  lead: { fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_500Medium", marginTop: -4 },
  label: { marginTop: 10, fontSize: 14.5, fontFamily: "PlusJakartaSans_700Bold" },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: radius.md + 2, borderWidth: 1.5, fontSize: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  days: { flexDirection: "row", justifyContent: "space-between", gap: 4, marginTop: 4 },
  dayPill: { flexGrow: 0, flexShrink: 1, flexBasis: 42, maxWidth: 42, aspectRatio: 1, borderRadius: 21, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  dayTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  dates: { gap: 6, paddingVertical: 4 },
  date: { minWidth: 54, paddingHorizontal: 6, paddingVertical: 8, alignItems: "center", borderRadius: 16 },
  dateName: { fontSize: 12, fontFamily: "PlusJakartaSans_700Bold" },
  dateNum: { fontSize: 17, fontFamily: "PlusJakartaSans_800ExtraBold" },
  times: { marginTop: 8, borderTopWidth: 1 },
  warn: { fontSize: 13, fontFamily: "PlusJakartaSans_600SemiBold" },
  remove: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: TOUCH, marginTop: 8, alignSelf: "flex-start" },
  removeTxt: { fontSize: 14.5, fontFamily: "PlusJakartaSans_700Bold" },
  foot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, borderTopWidth: 1 },
  cta: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  ctaTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
