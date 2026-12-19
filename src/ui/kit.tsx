import { feel } from "./feel";
/* Small shared pieces from the design system: pills, field chips, HALO's one-line prompt, the round stepper. */
import { Minus, Plus } from "lucide-react-native";
import type { ComponentType, ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePlan } from "../state/store";
import { Halo } from "../mascot/Halo";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

type IconT = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** A choice pill (36 px look, 48 dp tap area). Pressed = filled teal. */
export function Pill({ children, pressed, onPress }: { children: ReactNode; pressed?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!pressed }} onPress={onPress} hitSlop={6}
      style={[s.pill, { borderColor: pressed ? c.primary : c.line, backgroundColor: pressed ? c.primary : c.surface }]}>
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

/** HALO says one short line (small face + text). */
export function HaloLine({ children }: { children: ReactNode }) {
  const noFace = usePlan((st) => st.voice === "off");
  const { c } = useTheme();
  return (
    <View style={s.haloLine}>
      {!noFace && <Halo state="explaining" size={22} />}
      <Text style={[s.haloTxt, { color: c.ink }]}>{children}</Text>
    </View>
  );
}

/** A round − n + stepper. */
export function Stepper({ value, onMinus, onPlus, canMinus = true, canPlus = true, dim, label }: {
  value: ReactNode; onMinus: () => void; onPlus: () => void; canMinus?: boolean; canPlus?: boolean; dim?: boolean; label: string;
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
      <Text style={[s.stepN, { color: dim ? c.ink2 : c.ink }]}>{value}</Text>
      <Pressable hitSlop={4} accessibilityRole="button" accessibilityLabel="More" disabled={!canPlus} onPress={() => { feel("light"); onPlus(); }} style={[s.stepBtn, !canPlus && { opacity: 0.45 }]}>
        <Plus size={18} color={canPlus ? c.ink : c.ink3} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  pill: { minHeight: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1.5 },
  pillTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_600SemiBold" },
  // QA decision 6: chips are 48 dp tall (the Android touch rule), not 36
  chip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1.5 },
  chipTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_600SemiBold" },
  chipNote: { fontSize: 14, fontFamily: "PlusJakartaSans_500Medium" },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  haloLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  haloTxt: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_600SemiBold" },
  stepper: { flexDirection: "row", alignItems: "center", height: TOUCH, padding: 4, borderRadius: radius.full },
  stepBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  stepN: { minWidth: 30, textAlign: "center", fontSize: 17, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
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

/** "assumed": this value is HALO's default until the user confirms it (UX principle O4). */
export function AssumedTag() {
  const { c } = useTheme();
  return (
    <View style={[k.assumed, { borderColor: c.lineStrong }]}>
      <Text style={[k.assumedTxt, { color: c.ink2 }]}>assumed</Text>
    </View>
  );
}

const k = StyleSheet.create({
  section: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  sectionTxt: { fontSize: 13, fontFamily: "PlusJakartaSans_700Bold" },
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
  assumedTxt: { fontSize: 11.5, lineHeight: 14, includeFontPadding: false, textAlignVertical: "center", fontFamily: "PlusJakartaSans_700Bold" },
});
