import { Redirect, router } from "expo-router";
import { CalendarDays, Check, Clock, Flag, Play, X } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Halo } from "../../mascot/Halo";
import type { HaloState } from "../../mascot/types";
import { DEMO_TOOLS } from "../../state/demo";
import { Badge } from "../../ui/Badge";
import { contrast } from "../../ui/color";
import { DotPulse } from "../../ui/DotPulse";
import { Chip, Pill, SectionTitle, SettingRow, SettingsCard, Stepper } from "../../ui/kit";
import { Segmented } from "../../ui/Segmented";
import { SignalLoader } from "../../ui/SignalLoader";
import { Btn } from "../../ui/task/parts";
import { useTheme } from "../../ui/ThemeProvider";
import { TimeScrubber } from "../../ui/TimeScrubber";
import { motion, radius, space, TOUCH, type as T, type Mode, type Palette } from "../../ui/theme";

/**
 * The design system on the phone (Plan 1.7): every colour, type style and component in the current theme, with the
 * contrast of each text pair checked live. Switch Light, Dark and Pitch black at the top.
 * A demo tool: production builds send a link here to Today.
 */
export default function DesignRoute() {
  return DEMO_TOOLS ? <Design /> : <Redirect href="/" />;
}

const STATES: { id: HaloState; use: string }[] = [
  { id: "hello", use: "First launch and greetings" },
  { id: "happy", use: "A task or the day is done" },
  { id: "explaining", use: "After the plan changes" },
  { id: "quiet", use: "Resting in the header" },
  { id: "listening", use: "While you speak a task" },
  { id: "thinking", use: "While the plan is built" },
  { id: "puzzled", use: "He didn't understand what you said or typed" },
  { id: "worried", use: "A deadline is at risk" },
  { id: "focus", use: "During a focus session" },
  { id: "pause", use: "The break between focus rounds" },
];

const BRAND = [
  { name: "Foam", hex: "#F1F7F7", use: "Background", ink: "#0E2A2E" },
  { name: "Seafoam", hex: "#DCEDEC", use: "Tonal fills", ink: "#0E2A2E" },
  { name: "Mint", hex: "#5FC1BE", use: "HALO, routine", ink: "#0E2A2E" },
  { name: "Teal", hex: "#17797A", use: "Primary", ink: "#FFFFFF" },
  { name: "Deep Teal", hex: "#0E2A2E", use: "Text, hero", ink: "#FFFFFF" },
  { name: "Apricot", hex: "#FF9F6B", use: "At risk, halo", ink: "#0E2A2E" },
];

/** Text pairs need 4.5:1; outlines (ui) need 3:1. */
const PAIRS: { label: string; fg: keyof Palette; bg: keyof Palette; ui?: boolean }[] = [
  { label: "Text on background", fg: "ink", bg: "bg" },
  { label: "Secondary text on card", fg: "ink2", bg: "surface" },
  { label: "Hint on background", fg: "ink3", bg: "bg" },
  { label: "Button label on primary", fg: "onPrimary", bg: "primary" },
  { label: "On track label", fg: "onPrimarySoft", bg: "primarySoft" },
  { label: "At risk label", fg: "onAccentSoft", bg: "accentSoft" },
  { label: "Moved label", fg: "onNeutralSoft", bg: "neutralSoft" },
  { label: "Control outline on card", fg: "lineStrong", bg: "surface", ui: true },
];

const TYPES: { key: keyof typeof T; name: string; sample: string }[] = [
  { key: "display", name: "Display", sample: "Hi, I'm HALO." },
  { key: "title", name: "Title", sample: "Today" },
  { key: "heading", name: "Heading", sample: "Add a task" },
  { key: "subhead", name: "Subhead", sample: "Client proposal" },
  { key: "body", name: "Body", sample: "I planned 3 sessions before Friday." },
  { key: "small", name: "Small", sample: "Wednesday evening is now busy." },
  { key: "caption", name: "Caption", sample: "Wednesday, 9 December" },
  { key: "numeral", name: "Numeral", sample: "4 h 30 m" },
];

const VOICE = [
  ["You missed 2 tasks.", "Moved 'Draft intro' to tomorrow, 10:00."],
  ["You should start now!", "19:00 · Client proposal. First step: write the headings."],
  ["Oops! Something went wrong", "Couldn't save. Your text is still here."],
];

function Design() {
  const { c, mode, setMode } = useTheme();
  const [face, setFace] = useState<HaloState>("hello");
  const [pick, setPick] = useState("Tomorrow");
  const [look, setLook] = useState<"light" | "dark" | "black">("light");
  const [n, setN] = useState(3);
  const [pct, setPct] = useState(60);
  const use = STATES.find((x) => x.id === face)!.use;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={s.wrap}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>HALO design system</Text>
          <Text style={[s.sub, { color: c.ink2 }]}>Calm Teal and Plus Jakarta Sans. Everything below is the real component, in the theme you pick.</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}><X size={22} color={c.ink2} /></Pressable>
      </View>
      <Segmented label="Theme" value={mode} onChange={(m: Mode) => setMode(m)}
        options={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "black", label: "Pitch black" }]} />

      <SectionTitle>HALO</SectionTitle>
      <SettingsCard>
        <View style={s.mascot}>
          <Halo state={face} size={120} />
          <Text style={[T.subhead, { color: c.ink }]}>HALO · {face}</Text>
          <Text style={[T.small, { color: c.ink2 }]}>{use}</Text>
        </View>
        <View style={s.faces} accessibilityRole="radiogroup" accessibilityLabel="Mascot state">
          {STATES.map((x) => (
            <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: x.id === face }} accessibilityLabel={x.id} onPress={() => setFace(x.id)}
              style={[s.face, { borderColor: x.id === face ? c.primary : c.line, backgroundColor: x.id === face ? c.primarySoft : "transparent" }]}>
              <Halo state={x.id} size={34} />
            </Pressable>
          ))}
        </View>
        <Text style={[T.small, s.rules, { color: c.ink2 }]}>Appears only at natural pauses, never while you type. Short bubbles, quieter over time. Never on errors.</Text>
      </SettingsCard>

      <SectionTitle>Colour</SectionTitle>
      <View style={s.palette}>
        {BRAND.map((b) => (
          <View key={b.name} style={[s.swatch, { backgroundColor: b.hex, borderColor: c.line }]}>
            <Text style={[s.swName, { color: b.ink }]}>{b.name}</Text>
            <Text style={[s.swHex, { color: b.ink }]}>{b.hex}</Text>
            <Text style={[s.swUse, { color: b.ink }]}>{b.use}</Text>
          </View>
        ))}
      </View>
      <SettingsCard>
        {PAIRS.map((p, i) => {
          const fg = c[p.fg] as string, bg = c[p.bg] as string, r = contrast(fg, bg), need = p.ui ? 3 : 4.5;
          return (
            <View key={p.label} style={[s.pair, i < PAIRS.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.line }]}
              accessible accessibilityLabel={`${p.label}: ${r.toFixed(1)} to 1, ${r >= need ? "passes" : "fails"} ${need} to 1`}>
              <View style={[s.sample, { backgroundColor: bg, borderColor: p.ui ? fg : c.line, borderWidth: p.ui ? 2 : 1 }]}>
                {!p.ui && <Text style={[s.sampleTxt, { color: fg }]}>Aa</Text>}
              </View>
              <Text style={[T.small, { flex: 1, color: c.ink }]}>{p.label}</Text>
              <Text style={[s.ratio, { color: c.ink }]}>{r.toFixed(1)}:1</Text>
              <View style={{ alignSelf: "center" }}><Badge status={r >= need ? "ontrack" : "risk"} label={r >= need ? "Pass" : "Fail"} /></View>
            </View>
          );
        })}
      </SettingsCard>

      <SectionTitle>Type</SectionTitle>
      <SettingsCard>
        {TYPES.map((t, i) => (
          <View key={t.key} style={[s.typeRow, i < TYPES.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.line }]}>
            <Text style={[s.typeMeta, { color: c.ink3 }]}>{t.name} · {T[t.key].fontSize} / {T[t.key].lineHeight}</Text>
            <Text style={[T[t.key], { color: c.ink }]}>{t.sample}</Text>
          </View>
        ))}
      </SettingsCard>

      <SectionTitle>Space, shape and motion</SectionTitle>
      <SettingsCard>
        <Spec title="Spacing" note="4-point steps; screens use 20 side padding">
          {([1, 2, 3, 4, 5, 6, 8, 10] as const).map((k) => (
            <View key={k} style={s.spaceRow}><Text style={[s.spaceN, { color: c.ink2 }]}>{space[k]}</Text><View style={{ height: 8, width: space[k] * 3, borderRadius: 2, backgroundColor: c.primary }} /></View>
          ))}
        </Spec>
        <Spec title="Corners" note="Rounder for bigger surfaces">
          <View style={s.radii}>
            {(["xs", "sm", "md", "lg", "xl"] as const).map((k) => (
              <View key={k} style={{ alignItems: "center", gap: 4 }}>
                <View style={{ width: 44, height: 44, borderRadius: radius[k], borderWidth: 1.5, borderColor: c.lineStrong, backgroundColor: c.surfaceTint }} />
                <Text style={[s.spaceN, { color: c.ink2 }]}>{radius[k]}</Text>
              </View>
            ))}
          </View>
        </Spec>
        <Spec title="Motion" note="Off when the phone asks for less motion" last>
          {([["Fast", motion.fast, "Press"], ["Base", motion.base, "Chips, toggles, cards"], ["Slow", motion.slow, "Sheets, screen changes"]] as const).map(([name, ms, u]) => (
            <Text key={name} style={[T.small, { color: c.ink2 }]}><Text style={{ color: c.ink, fontFamily: "PlusJakartaSans_700Bold" }}>{name}</Text> · {ms} ms · {u}</Text>
          ))}
          <Text style={[T.small, { color: c.ink2 }]}>Every tap target is at least {TOUCH} dp.</Text>
        </Spec>
      </SettingsCard>

      <SectionTitle>Components</SectionTitle>
      <SettingsCard>
        <Spec title="Buttons" note="Verb first; one filled button per screen">
          <Btn icon={Play} onPress={() => {}}>Start focus</Btn>
          <View style={s.row}><Btn kind="tonal" grow onPress={() => {}}>Review</Btn><Btn kind="outline" grow onPress={() => {}}>Keep old plan</Btn></View>
        </Spec>
        <Spec title="Field chips" note="Solid: from your words · dashed: HALO's guess · apricot: please check">
          <View style={s.wrapRow}>
            <Chip icon={CalendarDays} label="Fri 11 Dec, 23:59" />
            <Chip icon={Clock} state="assumed" label="~2 h" note="my guess" />
            <Chip icon={CalendarDays} state="check" label="Next week?" />
            <Chip icon={Flag} label="High" />
          </View>
        </Spec>
        <Spec title="Quick picks and choices" note="Pills for one-tap answers; segments for modes">
          <View style={s.wrapRow}>{["Today", "Tomorrow", "This week", "No deadline"].map((p) => <Pill key={p} pressed={p === pick} onPress={() => setPick(p)}>{p}</Pill>)}</View>
          <Segmented label="Mode" value={look} onChange={setLook} options={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "black", label: "Pitch black" }]} />
        </Spec>
        <Spec title="Status" note="Never red or green; always a word and an icon">
          <View style={s.wrapRow}><Badge status="ontrack" /><Badge status="risk" /><Badge status="full" /><Badge status="risk" label="Needs a look" /></View>
        </Spec>
        <Spec title="Stepper and ruler" note="Adjustable with screen-reader swipes">
          <SettingRow title="Number of sessions" last><Stepper label="Number of sessions" value={n} canMinus={n > 1} canPlus={n < 8} onMinus={() => setN(n - 1)} onPlus={() => setN(n + 1)} /></SettingRow>
          <Text style={[T.subhead, { color: c.ink }]}>{pct}% done</Text>
          <TimeScrubber label="How much is done" value={pct} onChange={setPct} percent compact />
        </Spec>
        <Spec title="HALO is working" note="Stands still when the phone asks for less motion" last>
          <View style={s.row}><SignalLoader color={c.primary} /><Text style={[T.small, { color: c.ink2 }]}>HALO is reading it again</Text></View>
          <View style={s.row}><DotPulse color={c.primary} label="Tidying the title" /><Text style={[T.small, { color: c.ink2 }]}>Tidying the title</Text></View>
        </Spec>
      </SettingsCard>

      <SectionTitle>How HALO speaks</SectionTitle>
      <SettingsCard>
        <Spec title="Short, plain and kind" note="One or two sentences. No guilt words: must, should, overdue, missed, failed." last>
          {VOICE.map(([bad, good]) => (
            <View key={bad} style={[s.voice, { borderColor: c.line }]}>
              <View style={s.row}><X size={15} color={c.ink3} /><Text style={[T.small, { flex: 1, color: c.ink3, textDecorationLine: "line-through" }]}>{bad}</Text></View>
              <View style={s.row}><Check size={15} color={c.primary} /><Text style={[T.small, { flex: 1, color: c.ink }]}>{good}</Text></View>
            </View>
          ))}
        </Spec>
      </SettingsCard>
    </ScrollView>
  );
}

function Spec({ title, note, children, last }: { title: string; note?: string; children: ReactNode; last?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[s.spec, !last && { borderBottomWidth: 1, borderBottomColor: c.line }]}>
      <Text style={[T.subhead, { color: c.ink }]}>{title}</Text>
      {note && <Text style={[s.note, { color: c.ink2 }]}>{note}</Text>}
      <View style={{ gap: space[3], marginTop: space[2] }}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: space.screen, paddingTop: space[6], paddingBottom: space[10], gap: space[3] },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  title: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold" },
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium", marginTop: 2 },
  close: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10, marginTop: -10 },
  mascot: { alignItems: "center", gap: 4, paddingTop: space[4] },
  faces: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, paddingVertical: space[3] },
  face: { width: TOUCH, height: TOUCH, borderRadius: radius.md, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  rules: { textAlign: "center", paddingBottom: space[4] },
  palette: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  swatch: { width: "31.5%", minHeight: 84, padding: 10, borderRadius: radius.md, borderWidth: 1, justifyContent: "flex-end" },
  swName: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  swHex: { fontSize: 11, fontFamily: "PlusJakartaSans_600SemiBold", opacity: 0.85 },
  swUse: { fontSize: 11, lineHeight: 14, fontFamily: "PlusJakartaSans_500Medium", opacity: 0.85 },
  pair: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 6 },
  sample: { width: 40, height: 32, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  sampleTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold" },
  ratio: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  typeRow: { paddingVertical: space[3], gap: 2 },
  typeMeta: { fontSize: 11, fontFamily: "PlusJakartaSans_600SemiBold" },
  spec: { paddingVertical: space[4] },
  note: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium", marginTop: 2 },
  spaceRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 16 },
  spaceN: { width: 24, fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  radii: { flexDirection: "row", justifyContent: "space-between" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  voice: { borderWidth: 1, borderRadius: radius.md, padding: space[3], gap: 6 },
});
