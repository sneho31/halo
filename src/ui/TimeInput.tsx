import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentRef, type Ref, type RefObject } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import * as copy from "../copy";
import { fmtClock, fmtEnd, isClock12 } from "../engine/time";
import { feel } from "./feel";
import { useKeepAbove } from "./KeyboardScroll";
import { useTheme } from "./ThemeProvider";
import { isWhole, readTime, typeTime, type How } from "./timeText";
import { radius } from "./theme";
import { typingColors } from "./typing";

type Took = "nothing" | "taken" | "refused";
/** Takes in the time that is still being typed. Only one box has the keyboard, so one is enough. */
let typing: RefObject<() => Took> | null = null;

/**
 * For a button that saves: a time still being typed is taken in first, and the button does its work once the page has it.
 * When it can't be that time the page says so, and nothing is saved.
 */
export function useAfterTyping(run: () => void): () => void {
  const [taken, setTaken] = useState(0);
  const latest = useRef(run);
  useLayoutEffect(() => { latest.current = run; });
  useEffect(() => { if (taken) latest.current(); }, [taken]);
  return () => {
    const got = typing?.current() ?? "nothing";
    if (got === "nothing") run(); else if (got === "taken") setTaken((n) => n + 1);
  };
}

/**
 * Closing the keyboard with Back leaves the field too (Android would keep it focused). A moment later, because going from
 * letters to digits can close and open the keyboard as well.
 */
export function useLeaveWithKeyboard(focused: boolean, input: RefObject<ComponentRef<typeof TextInput> | null>): void {
  useEffect(() => {
    if (!focused) return;
    let t: ReturnType<typeof setTimeout>;
    const sub = Keyboard.addListener("keyboardDidHide", () => { t = setTimeout(() => { if (!Keyboard.isVisible()) input.current?.blur(); }, 120); });
    return () => { clearTimeout(t); sub.remove(); };
  }, [focused, input]);
}

export interface TimeInputHandle { focus: () => void }

/** How far the times grow with the phone's text size: 24 px in a row, 38 px in the big box. */
export const MAX_SCALE = 1.6;

/**
 * A time to type. The digits take the place of the time that is there, and the colon comes by itself. It counts as soon
 * as it is whole, or when the box is left. On a 12-hour clock AM or PM is a button in the same box.
 */
export function TimeInput({ label, labelId, value, onTime, large, active, onActive, onNext, ref }: {
  label: string;
  /** the nativeID of the label on screen (the big box has it inside). A field with a label of its own hides what is typed in it from Android's screen reader */
  labelId: string;
  value: number;
  /** a time was typed, "exact" when only one time of the day can be meant; false when it can't be that time (then the old one stays) */
  onTime: (m: number, how: How) => boolean | void;
  /** the big box of a page that is about this time */ large?: boolean;
  /** the ruler under it is this one's */ active?: boolean;
  onActive?: () => void;
  /** the keyboard's Next key instead of Done */ onNext?: () => void;
  ref?: Ref<TimeInputHandle>;
}) {
  const { c } = useTheme();
  const scale = Math.min(useWindowDimensions().fontScale, MAX_SCALE);
  const keepAbove = useKeepAbove();
  const h12 = isClock12(), pm = value % 1440 >= 720;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }), []);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);   // what is being typed, until it is taken in
  const shown = draft ?? (h12 ? fmtClock(value).slice(0, -3) : fmtEnd(value));

  const take = (text: string | null, half = pm, chosen = false): Took => {
    typing = null;
    const m = text == null ? null : readTime(text, h12, half), hour = parseInt(text ?? "", 10);
    setDraft(null);
    if (m == null || m % 1440 === value % 1440) return "nothing";
    // "5" can be both halves of the day, also on a 24-hour clock; 0, 13 and up, or a pressed AM or PM can't
    const exact = chosen || hour === 0 || hour > 12 || (!h12 && m > 720);
    return onTime(m, exact ? "exact" : "typed") === false ? "refused" : "taken";
  };
  const late = useRef<() => Took>(() => "nothing");
  useLayoutEffect(() => { late.current = () => take(draft); });
  // the page or the row goes away while a time is half typed: it counts too
  useEffect(() => () => { if (typing === late) late.current(); }, []);

  const change = (raw: string) => {
    // one more key on a time that is whole starts a new one, wherever the cursor is (a whole time pasted or spoken is just taken)
    const at = [...raw].findIndex((k, i) => k !== shown[i]);
    const more = draft == null && raw.slice(0, at) + raw.slice(at + 1) === shown ? raw[at] : null;
    if (more && !/\d/.test(more)) return;
    const t = more ?? typeTime(raw, shown, h12);
    if (isWhole(t, h12)) { take(t); return; }
    setDraft(t);
    typing = late;
  };
  useLeaveWithKeyboard(focused, input);

  const size = large ? 24 : 16;
  const box = (
    <>
      <TextInput
        ref={input} value={shown} onChangeText={change} keyboardType="number-pad" autoComplete="off" selectTextOnFocus
        maxFontSizeMultiplier={MAX_SCALE} accessibilityLabelledBy={labelId} accessibilityLabel={Platform.OS === "ios" ? label : undefined} {...typingColors(c)}
        returnKeyType={onNext ? "next" : "done"} submitBehavior={onNext ? "submit" : "blurAndSubmit"} onSubmitEditing={onNext}
        onFocus={() => { setFocused(true); onActive?.(); if (input.current) keepAbove(input.current); }}
        onBlur={() => { setFocused(false); take(draft); }}
        style={[s.time, large && s.largeTime, { color: c.ink, fontSize: size, width: Math.ceil(size * 3.1 * scale) }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]}
      />
      {h12 && (
        <Pressable accessibilityRole="button" accessibilityLabel={copy.time.half(label, pm)} accessibilityHint={copy.time.flip(pm)} hitSlop={{ top: 8, bottom: 8, right: 6 }}
          onPress={() => { feel("light"); take(shown, !pm, true); }} style={[s.half, { backgroundColor: active ? c.surface : c.primarySoft }]}>
          <Text maxFontSizeMultiplier={1.3} style={[s.halfTxt, { color: c.onPrimarySoft }]}>{pm ? "PM" : "AM"}</Text>
        </Pressable>
      )}
    </>
  );
  return (
    <Pressable accessible={false} focusable={false} onPress={() => input.current?.focus()} hitSlop={large ? 0 : 4}
      style={[s.box, large ? s.large : s.small, { borderColor: focused || active ? c.primary : c.lineStrong, backgroundColor: active ? c.primarySoft : large ? c.surface : c.bg }]}>
      {large ? <><Text nativeID={labelId} style={[s.caption, { color: active ? c.onPrimarySoft : c.ink2 }]}>{label}</Text><View style={s.inside}>{box}</View></> : box}
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { borderWidth: 1.5 },
  small: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 40, borderRadius: radius.sm, paddingHorizontal: 5, gap: 1 },
  large: { flex: 1, borderRadius: radius.md + 2, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 5 },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  inside: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  largeTime: { textAlign: "left" },
  time: { minHeight: 36, padding: 0, textAlign: "center", textAlignVertical: "center", includeFontPadding: false, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  half: { minWidth: 40, minHeight: 30, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  halfTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
});
