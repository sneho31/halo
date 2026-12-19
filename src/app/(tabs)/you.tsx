import { router } from "expo-router";
import { CalendarDays, ChevronRight, CircleCheck, Palette, Timer } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { fmtClock, fmtDur, WD } from "../../engine/time";
import { Halo } from "../../mascot/Halo";
import { weekReview } from "../../state/review";
import { usePlan } from "../../state/store";
import { SectionTitle, SettingsCard } from "../../ui/kit";
import { Screen, ScreenTitle } from "../../ui/Screen";
import { feel } from "../../ui/feel";
import { hasModel } from "../../ai/gemma";
import { SettingIcon, type SettingKind } from "../../ui/settings/SettingIcon";
import { type SectionId } from "../../ui/settings/Sections";
import { useTheme } from "../../ui/ThemeProvider";
import { space, THEMES, TOUCH } from "../../ui/theme";

/** A duration with quieter units, e.g. 2h 30m. */
function Dur({ min, big, small }: { min: number; big: object; small: object }) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return (
    <Text>
      {h > 0 && <><Text style={big}>{h}</Text><Text style={small}>h </Text></>}
      {(m > 0 || h === 0) && <><Text style={big}>{m}</Text><Text style={small}>m</Text></>}
    </Text>
  );
}

/** This week's running totals, on the header: focused time, finished tasks, and the busiest day with a mini chart.
 *  The same numbers as "See your week in full" (weekReview), so the two never disagree. */
function WeekStats() {
  const { c } = useTheme();
  const st = usePlan(useShallow((s) => ({ now: s.now, sessions: s.sessions, tasks: s.tasks })));
  const r = useMemo(() => weekReview(st.tasks, st.sessions, st.now), [st.tasks, st.sessions, st.now]);
  const focused = r.focused;
  const load = r.days.map((x) => ({ d: x.day, m: x.minutes }));
  const busiest = r.busiest == null ? undefined : load.find((x) => x.d === r.busiest);
  const max = Math.max(1, ...load.map((x) => x.m));
  const finished = r.finished.length;
  const big = [s.statBig, { color: c.onHero }];
  const small = [s.statSmall, { color: c.onHero2 }];
  const label = (Icon: typeof Timer, text: string) => (
    <View style={s.statLabel}><Icon size={13} color={c.onHero2} strokeWidth={2.2} /><Text style={[s.statLabelTxt, { color: c.onHero2 }]}>{text}</Text></View>
  );
  return (
    <View style={[s.stats, { borderColor: "rgba(255,255,255,0.12)" }]}>
      <View style={s.stat}>{label(Timer, "Focused")}<Dur min={focused} big={big} small={small} /></View>
      <View style={[s.stat, s.statMid]}>{label(CircleCheck, "Finished")}<Text><Text style={big}>{finished}</Text><Text style={small}> {finished === 1 ? "task" : "tasks"}</Text></Text></View>
      <View style={s.stat}>
        {label(CalendarDays, "Busiest")}
        <View style={s.busy}>
          <Text style={big}>{busiest && busiest.m ? WD[new Date(busiest.d).getDay()] : "–"}</Text>
          <View style={s.spark}>
            {load.map((x) => (
              <View key={x.d} style={[s.sparkBar, { height: `${Math.max(12, (x.m / max) * 100)}%`, backgroundColor: busiest && x.d === busiest.d && x.m ? c.onHero : "rgba(255,255,255,0.35)" }]} />
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

/** Re-draw the page when the clock format changes (see TodayRoute). */
export default function YouRoute() {
  const clock = usePlan((st) => st.prefs.clock);
  return <You key={clock} />;
}

/** A row on You: what the section is, and its current state in one line. */
function Row({ icon, title, sub, to, dot, last }: { icon: SettingKind; title: string; sub: string; to: SectionId; dot?: string; last?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${sub}${dot ? `. ${dot}` : ""}`} onPress={() => { feel("light"); router.push({ pathname: "/settings/[section]", params: { section: to } }); }}
      style={({ pressed }) => [s.row, !last && { borderBottomWidth: 1, borderBottomColor: c.line }, pressed && { opacity: 0.6 }]}>
      <SettingIcon kind={icon} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={s.rowHead}>
          <Text style={[s.rowTitle, { color: c.ink }]}>{title}</Text>
          {dot && <View style={[s.dotTag, { borderColor: c.lineStrong }]}><Text style={[s.dotTxt, { color: c.ink2 }]}>{dot}</Text></View>}
        </View>
        <Text numberOfLines={1} style={[s.rowSub, { color: c.ink2 }]}>{sub}</Text>
      </View>
      <ChevronRight size={18} color={c.ink3} />
    </Pressable>
  );
}

function You() {
  const { c, mode } = useTheme();
  const st = usePlan(useShallow((s) => ({ profile: s.profile, commitments: s.commitments, voice: s.voice, boldness: s.boldness, prefs: s.prefs })));
  const [ai] = useState(hasModel);
  const p = st.profile;
  if (!p) return null;
  const days = (list: number[]) => (list.length ? [...list].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ") : "none");
  const guesses = p.assumed.length;
  const fx = st.prefs.focus;
  const header = (
    <View>
      <ScreenTitle onHero kicker={copy.you.kicker} title={copy.you.title} />
      <View style={s.review}>
        <Pressable accessibilityRole="button" accessibilityLabel={copy.you.changeLook} onPress={() => router.push({ pathname: "/settings/[section]", params: { section: "look" } })} style={s.face}>
          <Halo state="happy" size={40} onHero />
          <View style={[s.faceBadge, { backgroundColor: c.surface, borderColor: c.heroA }]}><Palette size={10} color={c.primary} strokeWidth={2.4} /></View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[s.reviewTitle, { color: c.onHero }]}>{copy.you.weekSoFar}</Text>
          <Text style={[s.reviewSub, { color: c.onHero2 }]}>{copy.you.runningTotals}</Text>
        </View>
      </View>
      <WeekStats />
      <Pressable accessibilityRole="button" onPress={() => router.push("/review")} style={s.reviewLink}>
        <Text style={[s.reviewLinkTxt, { color: c.onHero }]}>{copy.review.open}</Text><ChevronRight size={16} color={c.onHero} />
      </Pressable>
    </View>
  );
  return (
    <Screen hero="you" header={header}>
      <SectionTitle>{copy.you.planGroup}</SectionTitle>
      <SettingsCard>
        <Row icon="day" to="day" title={copy.you.yourDay} dot={guesses ? copy.you.toCheck(guesses) : undefined}
          sub={[`Sleep ${fmtClock(p.sleep)}–${fmtClock(p.wake)}`, p.workDays.length ? `Work ${fmtClock(p.workStart)}–${fmtClock(p.workEnd)}` : "", st.commitments.length ? copy.you.nFixedTimes(st.commitments.length) : "", `Rest ${days(p.restDays)}`].filter(Boolean).join(" · ")} />
        <Row icon="remind" to="reminders" title={copy.remind.section}
          sub={st.prefs.remindSessions || st.prefs.remindCheckin ? [st.prefs.remindSessions ? copy.you.beforeSessions : "", st.prefs.remindCheckin ? `Check-in ${fmtClock(st.prefs.checkinAt)}` : ""].filter(Boolean).join(" · ") : copy.you.off} />
        <Row icon="focus" to="focus" title={copy.focus.settingsTitle} last
          sub={fx.breaks ? `${fx.focusMin} min focus · ${fx.breakMin} min breaks` : copy.you.noBreaks} />
      </SettingsCard>

      <SectionTitle>{copy.you.appGroup}</SectionTitle>
      <SettingsCard>
        <Row icon="halo" to="halo" title="HALO" sub={`${copy.you.voiceName[st.voice]} · ${copy.you.boldName[st.boldness]}`} />
        <Row icon="ai" to="ai" title={copy.ai.section} sub={ai ? (st.prefs.gemma ? copy.you.aiOn : copy.you.off) : copy.you.aiNone} />
        <Row icon="look" to="look" title={copy.you.lookTitle} last
          sub={`${THEMES[st.prefs.theme].name} · ${copy.you.mode[mode]} · ${st.prefs.clock === "12h" ? "12-hour" : "24-hour"}`} />
      </SettingsCard>
    </Screen>
  );
}

const s = StyleSheet.create({
  reviewLink: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, minHeight: TOUCH, marginTop: 4 },
  reviewLinkTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_700Bold" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 68, paddingVertical: 12 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
  rowSub: { fontSize: 13.5, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  dotTag: { paddingHorizontal: 7, height: 20, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", justifyContent: "center" },
  dotTxt: { fontSize: 11.5, lineHeight: 14, includeFontPadding: false, fontFamily: "PlusJakartaSans_700Bold" },
  forget: { minHeight: TOUCH, paddingHorizontal: 8, justifyContent: "center" },
  forgetTxt: { fontSize: 14.5, fontFamily: "PlusJakartaSans_700Bold" },
  note: { fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" },
  review: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: space[4] },
  face: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  faceBadge: { position: "absolute", right: 0, bottom: 2, width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  reviewTitle: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold" },
  reviewSub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  stats: { flexDirection: "row", marginTop: 14, borderRadius: 18, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.06)", overflow: "hidden" },
  stat: { flex: 1, gap: 6, paddingVertical: 12, paddingHorizontal: 12 },
  statMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  statLabel: { flexDirection: "row", alignItems: "center", gap: 5 },
  statLabelTxt: { fontSize: 12.5, fontFamily: "PlusJakartaSans_700Bold" },
  statBig: { fontSize: 24, lineHeight: 28, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  statSmall: { fontSize: 13, fontFamily: "PlusJakartaSans_700Bold" },
  busy: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 6 },
  spark: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 22, width: 30 },
  sparkBar: { flex: 1, borderRadius: 1.5 },
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  limitRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  mini: { flexDirection: "row", alignItems: "center", gap: 10 },
  miniBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  miniSign: { fontSize: 20, lineHeight: 22, fontFamily: "PlusJakartaSans_600SemiBold" },
  miniVal: { minWidth: 44, textAlign: "center", fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  days: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  dayPill: { flexGrow: 0, flexShrink: 1, flexBasis: 40, maxWidth: 40, aspectRatio: 1, borderRadius: 20, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  dayTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  iconBtn: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10 },
  addFixed: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingHorizontal: 4 },
  addFixedTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
