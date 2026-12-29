import { router } from "expo-router";
import { CalendarDays, ChevronRight, CircleCheck, Palette, Timer } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { fmtDur, fmtShort, WD } from "../../engine/time";
import { Halo } from "../../mascot/Halo";
import { weekReview } from "../../state/review";
import { pendingEvents } from "../../calendar/rules";
import { useBackup } from "../../backup/store";
import { usePlan } from "../../state/store";
import { SectionTitle, SettingsCard } from "../../ui/kit";
import { Screen, ScreenTitle } from "../../ui/Screen";
import { feel } from "../../ui/feel";
import { MODEL_BYTES, useModel } from "../../ai/model";
import { checkNow, restartNow, useAppUpdate } from "../../ui/AppUpdate";
import { SettingIcon, type SettingKind } from "../../ui/settings/SettingIcon";
import { backupWhen } from "../../ui/settings/BackupSettings";
import { useRealNow } from "../../ui/settings/CalendarSettings";
import { type SectionId } from "../../ui/settings/Sections";
import { useTheme } from "../../ui/ThemeProvider";
import { withClock } from "../../ui/withClock";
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
 *  The same numbers as the week review it opens (weekReview), so the two never disagree. */
function WeekStats() {
  const { c } = useTheme();
  // with large text the three tiles stack into rows, so no word has to break
  const stack = useWindowDimensions().fontScale >= 1.5;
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
    <View style={[s.stats, { borderColor: "rgba(255,255,255,0.12)" }, stack && { flexDirection: "column" }]}>
      <View style={[s.stat, stack && s.statStacked]}>{label(Timer, copy.you.statFocused)}<Dur min={focused} big={big} small={small} /></View>
      <View style={[s.stat, stack ? [s.statStacked, s.statMidRow] : s.statMid]}>{label(CircleCheck, copy.you.statFinished)}<Text><Text style={big}>{finished}</Text><Text style={small}> {copy.you.tasksWord(finished)}</Text></Text></View>
      <View style={[s.stat, stack && s.statStacked]}>
        {label(CalendarDays, copy.you.statBusiest)}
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

/** HALO's row says how the on-phone AI is doing: on, or how far its download is (that goes on while you are here). */
function HaloRow() {
  const on = usePlan((s) => s.prefs.gemma);
  const m = useModel();
  const ai = m.at === "getting" ? copy.you.aiComing(Math.floor((m.got / MODEL_BYTES) * 100)) : m.at === "here" && on ? copy.you.aiOn : "";
  return <Row icon="halo" to="halo" title="HALO" sub={ai || copy.you.haloSub} />;
}

/** Backup: when the last one was, or what it needs. */
function BackupRow() {
  const now = useRealNow();
  const b = useBackup((s) => s.saved);
  const sub = !b.on ? copy.backup.rowOff : b.status === "signIn" ? copy.backup.rowSignIn : b.status === "full" ? copy.backup.rowFull : b.at ? copy.backup.rowOn(backupWhen(b.at, now)) : copy.backup.rowSoon;
  return <Row icon="backup" to="backup" title={copy.backup.section} sub={sub} />;
}

/** The app's version: how it got here, where an update stands, and a button to check or restart. */
function VersionRow() {
  const { c } = useTheme();
  const { version, since, status } = useAppUpdate();
  const sub = { off: copy.update.off, idle: since, checking: copy.update.checking, downloading: copy.update.downloading, ready: copy.update.readyRow, current: `${copy.update.current} · ${since}`, failed: copy.update.failed }[status];
  const busy = status === "checking" || status === "downloading";
  const act = status === "ready" ? copy.update.restart : copy.update.check;
  return (
    <View style={s.row} accessibilityLiveRegion="polite">
      <SettingIcon kind="app" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.rowTitle, { color: c.ink }]}>{copy.update.version(version)}</Text>
        <Text numberOfLines={1} style={[s.rowSub, { color: c.ink2 }]}>{sub}</Text>
      </View>
      {status !== "off" && (
        <Pressable accessibilityRole="button" disabled={busy} hitSlop={6} onPress={() => { feel("light"); if (status === "ready") restartNow(); else void checkNow(); }}
          style={({ pressed }) => [s.check, { borderColor: c.lineStrong }, (pressed || busy) && { opacity: 0.5 }]}>
          <Text style={[s.checkTxt, { color: c.primaryPress }]}>{act}</Text>
        </Pressable>
      )}
    </View>
  );
}

function You() {
  const { c, mode } = useTheme();
  const st = usePlan(useShallow((s) => ({ profile: s.profile, commitments: s.commitments, prefs: s.prefs, cal: s.cal, ask: s.cal.connected ? pendingEvents(s.calEvents, s.cal, s.calChoices, s.calLater, s.now).length : 0 })));
  const p = st.profile;
  if (!p) return null;
  // the guesses still to check, on the page that holds each one
  const checks = p.assumed.filter((f) => f === "sleep" || f === "restDays" || f === "dailyLimit").length;
  const fx = st.prefs.focus;
  const header = (
    <View>
      <ScreenTitle onHero kicker={copy.you.kicker} title={copy.you.title} />
      <View style={s.block}>
        <Pressable accessibilityRole="button" accessibilityHint={copy.review.open} onPress={() => { feel("light"); router.push("/review"); }} style={({ pressed }) => pressed && { opacity: 0.75 }}>
          <View style={s.review}>
            <View style={{ flex: 1 }}>
              <Text style={[s.reviewTitle, { color: c.onHero }]}>{copy.you.weekSoFar}</Text>
              <Text style={[s.reviewSub, { color: c.onHero2 }]}>{copy.you.runningTotals}</Text>
            </View>
            <ChevronRight size={22} color={c.onHero2} />
          </View>
          <WeekStats />
        </Pressable>
        {/* HALO is a button of his own (the look settings), so he sits over the block and not inside it */}
        <Pressable accessibilityRole="button" accessibilityLabel={copy.you.changeLook} onPress={() => router.push({ pathname: "/settings/[section]", params: { section: "look" } })} style={s.face}>
          <Halo state="happy" size={40} onHero />
          <View style={[s.faceBadge, { backgroundColor: c.surface, borderColor: c.heroA }]}><Palette size={10} color={c.primary} strokeWidth={2.4} /></View>
        </Pressable>
      </View>
    </View>
  );
  return (
    <Screen hero="you" header={header}>
      <SectionTitle>{copy.you.planGroup}</SectionTitle>
      <SettingsCard>
        <Row icon="fixed" to="fixed" title={copy.you.dayTitle} dot={checks ? copy.you.toCheck(checks) : undefined}
          sub={[copy.you.sleepRow(fmtShort(p.sleep), fmtShort(p.wake)), p.workDays.length ? copy.you.workRow(fmtShort(p.workStart), fmtShort(p.workEnd)) : "", copy.you.upTo(fmtDur(p.dailyLimit))].filter(Boolean).join(" · ")} />
        <Row icon="calendar" to="calendar" title={copy.calendar.section} dot={st.ask ? copy.you.toCheck(st.ask) : undefined}
          sub={!st.cal.connected ? copy.calendar.rowOff : st.cal.status === "signIn" ? copy.calendar.rowSignIn : copy.calendar.rowOn(st.cal.calendars.filter((x) => x.use).length)} />
        <Row icon="remind" to="reminders" title={copy.remind.section}
          sub={st.prefs.remindSessions || st.prefs.remindCheckin ? [st.prefs.remindSessions ? copy.you.beforeSessions : "", st.prefs.remindCheckin ? copy.you.checkinRow(fmtShort(st.prefs.checkinAt)) : ""].filter(Boolean).join(" · ") : copy.you.off} />
        <Row icon="focus" to="focus" title={copy.focus.settingsTitle} last
          sub={fx.breaks ? copy.you.focusRow(fx.focusMin, fx.breakMin) : copy.you.noBreaks} />
      </SettingsCard>

      <SectionTitle>{copy.you.appGroup}</SectionTitle>
      <SettingsCard>
        <HaloRow />
        <BackupRow />
        <Row icon="look" to="look" title={copy.you.lookTitle}
          sub={`${THEMES[st.prefs.theme].name} · ${copy.you.mode[mode]} · ${st.prefs.clock === "12h" ? copy.you.clock12 : copy.you.clock24}`} />
        <VersionRow />
      </SettingsCard>
    </Screen>
  );
}

const s = StyleSheet.create({
  block: { marginTop: space[4], marginBottom: space[1] },
  review: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH, paddingLeft: TOUCH + 12 },
  face: { position: "absolute", left: 0, top: 0, width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  faceBadge: { position: "absolute", right: 0, bottom: 2, width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  reviewTitle: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold" },
  reviewSub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  stats: { flexDirection: "row", marginTop: 14, borderRadius: 18, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.06)", overflow: "hidden" },
  stat: { flex: 1, gap: 6, paddingVertical: 12, paddingHorizontal: 12 },
  statMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  statStacked: { flex: 0 },   // in a column, flex 1 would squash each row to nothing
  statMidRow: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  statLabel: { flexDirection: "row", alignItems: "center", gap: 5 },
  statLabelTxt: { fontSize: 12, fontFamily: "PlusJakartaSans_700Bold" },
  statBig: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  statSmall: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  busy: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 6 },
  spark: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 22, width: 30 },
  sparkBar: { flex: 1, borderRadius: 1.5 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 68, paddingVertical: 12 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
  rowSub: { fontSize: 13.5, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  dotTag: { paddingHorizontal: 7, height: 20, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", justifyContent: "center" },
  check: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, justifyContent: "center" },
  checkTxt: { fontSize: 13.5, lineHeight: 18, fontFamily: "PlusJakartaSans_700Bold" },
  dotTxt: { fontSize: 11, lineHeight: 13, includeFontPadding: false, fontFamily: "PlusJakartaSans_700Bold" },
});

export default withClock(You);
