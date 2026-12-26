import { feel } from "./feel";
/* Small shared pieces from the design system: pills, field chips, HALO's one-line prompt, the round stepper. */
import { Minus, Plus } from "lucide-react-native";
import { useEffect, type ComponentType, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { snap } from "./motion";
import { Halo } from "../mascot/Halo";
import type { HaloState } from "../mascot/types";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

type IconT = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** A choice pill (36 px look, 48 dp tap area). Pressed = filled teal. `tight`: a little narrower, for three in a row. */
export function Pill({ children, pressed, onPress, tight }: { children: ReactNode; pressed?: boolean; onPress?: () => void; tight?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!pressed }} onPress={onPress} hitSlop={6}
      style={[s.pill, tight && s.tight, { borderColor: pressed ? c.primary : c.line, backgroundColor: pressed ? c.primary : c.surface }]}>
      <Text style={[s.pillTxt, { color: pressed ? c.onPrimary : c.ink }]}>{children}</Text>
    </Pressable>
  );
}

export type ChipState = "solid" | "assumed" | "check";

/** A detail HALO understood. Solid = from your words; dashed = HALO's guess; apricot ring = please check. */
export function Chip({ label, icon: Icon, state = "solid", note, open, onPress, grow }: {
  label: string; icon?: IconT; state?: ChipState; note?: string; open?: boolean; onPress?: () => void; grow?: boolean;
}) {
  const { c } = useTheme();
  const bg = state === "solid" ? c.primarySoft : state === "assumed" ? c.surfaceSunk : c.surface;
  const fg = state === "solid" ? c.onPrimarySoft : state === "assumed" ? c.ink2 : c.ink;
  const border = state === "assumed" ? c.lineStrong : state === "check" ? c.accentStrong : "transparent";
  const body = (
    <>
      {Icon && <Icon size={16} color={fg} strokeWidth={2} />}
      <Text style={[s.chipTxt, { color: fg }, grow && { flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      {note && <Text style={[s.chipNote, { color: c.ink3 }]}>· {note}</Text>}
      {state === "check" && <View style={[s.chipDot, { backgroundColor: c.accentStrong }]} />}
    </>
  );
  const style = [s.chip, { backgroundColor: bg, borderColor: border, borderStyle: state === "assumed" ? ("dashed" as const) : ("solid" as const) },
    open && { shadowColor: c.mascot, shadowOpacity: 0.5, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, borderColor: c.primary }];
  if (!onPress) return <View style={[style, grow && { maxWidth: "100%" }]}>{body}</View>;
  const stateLabel = state === "solid" ? "from your words" : state === "assumed" ? "HALO's guess" : "please check";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${stateLabel}. Tap to change.`} hitSlop={6} onPress={onPress} style={style}>{body}</Pressable>
  );
}

/** HALO says one short line (small face + text); `state` is his mood (explaining unless told). */
export function HaloLine({ children, state = "explaining" }: { children: ReactNode; state?: HaloState }) {
  const { c } = useTheme();
  return (
    <View style={s.haloLine}>
      <Halo state={state} size={22} />
      <Text style={[s.haloTxt, { color: c.ink }]}>{children}</Text>
    </View>
  );
}

/** A round − n + stepper. */
export function Stepper({ value, onMinus, onPlus, canMinus = true, canPlus = true, dim, label, valueWidth }: {
  value: ReactNode; onMinus: () => void; onPlus: () => void; canMinus?: boolean; canPlus?: boolean; dim?: boolean; label: string;
  /** a fixed width for the value, so the control doesn't change size as it goes from "8 h" to "8 h 30 m" */
  valueWidth?: number;
}) {
  const { c } = useTheme();
  return (
    // one control for screen readers: "Number of sessions, 5, adjustable"; swipe up or down to change it
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: typeof value === "string" || typeof value === "number" ? String(value) : undefined }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "increment" && canPlus) onPlus(); if (e.nativeEvent.actionName === "decrement" && canMinus) onMinus(); }}
      style={[s.stepper, { backgroundColor: c.surfaceSunk }]}>
      <Pressable hitSlop={4} accessibilityRole="button" accessibilityLabel="Less" disabled={!canMinus} onPress={() => { feel("light"); onMinus(); }} style={[s.stepBtn, !canMinus && { opacity: 0.45 }]}>
        <Minus size={18} color={canMinus ? c.ink : c.ink3} />
      </Pressable>
      <Text numberOfLines={1} style={[s.stepN, { color: dim ? c.ink2 : c.ink }, valueWidth != null && { width: valueWidth }]}>{value}</Text>
      <Pressable hitSlop={4} accessibilityRole="button" accessibilityLabel="More" disabled={!canPlus} onPress={() => { feel("light"); onPlus(); }} style={[s.stepBtn, !canPlus && { opacity: 0.45 }]}>
        <Plus size={18} color={canPlus ? c.ink : c.ink3} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  pill: { minHeight: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1.5 },
  tight: { paddingHorizontal: 12 },
  pillTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_600SemiBold" },
  // 48 dp tall: Android's rule for touch targets
  chip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1.5 },
  chipTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_600SemiBold" },
  chipNote: { fontSize: 13.5, fontFamily: "PlusJakartaSans_500Medium" },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  haloLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  haloTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  stepper: { flexDirection: "row", alignItems: "center", height: TOUCH, padding: 4, borderRadius: radius.full },
  stepBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  stepN: { minWidth: 30, textAlign: "center", fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
});

/** A section title with a hairline to the right ("Morning", "Your day", "Due this week"). */
export function SectionTitle({ children }: { children: string }) {
  const { c } = useTheme();
  return (
    <View style={k.section}>
      <Text accessibilityRole="header" style={[k.sectionTxt, { color: c.ink2 }]}>{children}</Text>
      <View style={[k.sectionLine, { backgroundColor: c.line }]} />
    </View>
  );
}

/** A white card of settings rows, separated by hairlines. */
export function SettingsCard({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={[k.card, { backgroundColor: c.surface }, c.flat ? { borderWidth: 1, borderColor: c.line } : k.shadow]}>{children}</View>;
}

/** One setting: title and a short line under it; a control on the right, or below it (`stack`). `tag` sits at the end of the title line. */
export function SettingRow({ title, sub, children, stack, last, tag }: { title: string; sub?: ReactNode; children?: ReactNode; stack?: boolean; last?: boolean; tag?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={[k.row, stack && k.rowStack, !last && { borderBottomWidth: 1, borderBottomColor: c.line }]}>
      <View style={{ flex: stack ? undefined : 1, gap: 2 }}>
        <View style={k.titleLine}>
          <Text style={[k.rowTitle, { flexShrink: 1, color: c.ink }]}>{title}</Text>
          {tag}
        </View>
        {sub != null && sub !== false && (typeof sub === "string" ? <Text style={[k.rowSub, { color: c.ink2 }]}>{sub}</Text> : sub)}
      </View>
      {children}
    </View>
  );
}

/**
 * A setting that is only on or off: the whole row is the switch. `children` show under it while it is on
 * (for example the time of the evening check-in).
 */
export function ToggleRow({ title, sub, value, onChange, last, children }: { title: string; sub?: string; value: boolean; onChange: (on: boolean) => void; last?: boolean; children?: ReactNode }) {
  const { c } = useTheme();
  const flip = (v: boolean) => { feel("light"); onChange(v); };
  return (
    <View style={!last && { borderBottomWidth: 1, borderBottomColor: c.line }}>
      <Pressable accessibilityRole="switch" accessibilityLabel={title} accessibilityHint={sub} accessibilityState={{ checked: value }} onPress={() => flip(!value)} style={k.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[k.rowTitle, { color: c.ink }]}>{title}</Text>
          {sub ? <Text style={[k.rowSub, { color: c.ink2 }]}>{sub}</Text> : null}
        </View>
        <Toggle on={value} />
      </Pressable>
      {value && children ? <View style={{ paddingBottom: 14 }}>{children}</View> : null}
    </View>
  );
}

/**
 * The on/off switch, drawn like the segmented control: the same sunk pill track and the same white thumb,
 * which slides across with the app's motion. On, the track fills with the theme colour.
 * Only a picture: the row around it is what the finger and the screen reader use.
 */
function Toggle({ on }: { on: boolean }) {
  const { c } = useTheme();
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => { p.value = snap(on ? 1 : 0); }, [on, p]);
  const fill = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, p.value)) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: p.value * TG.travel }] }));
  return (
    <View importantForAccessibility="no-hide-descendants" style={[k.tgTrack, { backgroundColor: c.surfaceSunk, borderColor: c.flat ? c.lineStrong : c.line }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.primary, borderRadius: radius.full }, fill]} />
      <Animated.View style={[k.tgThumb, { backgroundColor: c.flat ? c.surfaceTint : c.surface, borderColor: c.flat ? c.lineStrong : c.line, borderWidth: c.flat ? 1.5 : StyleSheet.hairlineWidth, overflow: "hidden" }, thumb]}>
        {/* on, the thumb takes the theme's on-colour, so it stands out on a light track too (Pitch black's is near-white) */}
        <Animated.View style={[StyleSheet.absoluteFill, k.tgOn, { backgroundColor: c.onPrimary }, fill]} />
      </Animated.View>
    </View>
  );
}
const TG = { w: 64, h: 36, pad: 4, thumb: 28, travel: 64 - 28 - 8 - 2 } as const;

/** "assumed": this value is HALO's default until the user confirms it. */
export function AssumedTag() {
  const { c } = useTheme();
  return (
    <View style={[k.assumed, { borderColor: c.lineStrong }]}>
      <Text style={[k.assumedTxt, { color: c.ink2 }]}>assumed</Text>
    </View>
  );
}

const k = StyleSheet.create({
  tgTrack: { width: TG.w, height: TG.h, borderRadius: radius.full, paddingHorizontal: TG.pad, borderWidth: 1, justifyContent: "center", overflow: "hidden" },
  tgOn: { borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  tgThumb: { width: TG.thumb, height: TG.thumb, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  section: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  sectionTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  sectionLine: { flex: 1, height: 1 },
  card: { borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 4 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, minHeight: 64 },
  rowStack: { flexDirection: "column", alignItems: "stretch" },
  rowTitle: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_700Bold" },
  rowSub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  titleLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  // a fixed height and no font padding: the letters sit in the true middle, not low
  assumed: { minHeight: 22, justifyContent: "center", paddingHorizontal: 7, borderRadius: 6, borderWidth: 1.5, borderStyle: "dashed" },
  assumedTxt: { fontSize: 11, lineHeight: 13, includeFontPadding: false, textAlignVertical: "center", fontFamily: "PlusJakartaSans_700Bold" },
});
