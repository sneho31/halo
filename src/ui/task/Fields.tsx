import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as copy from "../../copy";
import { useKeepAbove } from "../KeyboardScroll";
import { useTheme } from "../ThemeProvider";
import { TOUCH } from "../theme";
import { typingColors } from "../typing";
import { useLeaveWithKeyboard } from "../TimeInput";

type Input = ComponentRef<typeof TextInput>;
const NO_OUTLINE = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : undefined;

/** What is typed is taken in when the field is left, and also when it goes away while it is being typed in. */
function useDraft(take: (draft: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => { if (draft != null) { setDraft(null); take(draft); } };
  const late = useRef(done);
  useLayoutEffect(() => { late.current = done; });
  useEffect(() => () => late.current(), []);
  return { draft, setDraft, done };
}

/** A length to type, in hours and minutes. */
export function LengthInput({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const hours = Math.floor(value / 60), minutes = value % 60;
  // one box changed: the other keeps what it has. "90" minutes is fine too.
  const set = (h: number, m: number) => { const all = h * 60 + m; if (all >= SHORTEST && all !== value) onChange(all); };
  return (
    <View style={s.row}>
      <NumberBox label={copy.taskPage.hours} unit={copy.taskPage.hoursUnit} value={hours} onNumber={(n) => set(n, minutes)} />
      <NumberBox label={copy.taskPage.minutes} unit={copy.taskPage.minutesUnit} value={minutes} onNumber={(n) => set(hours, n)} />
    </View>
  );
}
const SHORTEST = 5;

function NumberBox({ label, unit, value, onNumber }: { label: string; unit: string; value: number; onNumber: (n: number) => void }) {
  const { c } = useTheme();
  const input = useRef<Input>(null);
  const [focused, setFocused] = useState(false);
  const keepAbove = useKeepAbove();
  const { draft, setDraft, done } = useDraft((t) => onNumber(Number(t) || 0));
  useLeaveWithKeyboard(focused, input);
  return (
    <Pressable accessible={false} focusable={false} onPress={() => input.current?.focus()} style={[s.box, s.number, { borderColor: focused ? c.primary : c.lineStrong, backgroundColor: c.surface }]}>
      <TextInput ref={input} value={draft ?? String(value)} onChangeText={(t) => setDraft(t.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={3} selectTextOnFocus returnKeyType="done" submitBehavior="blurAndSubmit"
        accessibilityLabel={label} {...typingColors(c)}
        onFocus={() => { setFocused(true); if (input.current) keepAbove(input.current); }} onBlur={() => { setFocused(false); done(); }}
        style={[s.digits, { color: c.ink }, NO_OUTLINE]} />
      <Text style={[s.unit, { color: c.ink2 }]}>{unit}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  box: { minHeight: TOUCH, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5 },
  number: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  digits: { flex: 1, minWidth: 0, minHeight: 44, padding: 0, fontSize: 16, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  unit: { fontSize: 13.5, fontFamily: "PlusJakartaSans_600SemiBold" },
});
