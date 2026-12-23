import { Redirect, router, useLocalSearchParams } from "expo-router";
import { BellRing, BrainCircuit, ClipboardCheck, CalendarClock, CalendarPlus, Clock, Palette, RotateCcw, Sparkles, TriangleAlert, X } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import { addDays, atMinutes, fmtClock, fmtDur, fmtLong, fmtTime, MIN, startOfDay } from "../engine/time";
import { clockOffset } from "../state/clock";
import { demoAddEvent } from "../calendar/demo";
import { getDb } from "../db/client";
import { getMeta, setMeta } from "../db/repo";
import { isActive } from "../engine/planner";
import { DEMO_TOOLS } from "../state/demo";
import { testReminders } from "../state/notify";
import { planReminders } from "../state/reminders";
import { planInputOf, usePlan } from "../state/store";
import { Pill, SectionTitle, SettingRow, SettingsCard } from "../ui/kit";
import { Segmented } from "../ui/Segmented";
import { useTheme } from "../ui/ThemeProvider";
import { radius, space, TOUCH, type Mode } from "../ui/theme";

type IconT = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * Demo tools (development and preview builds, see DEMO_TOOLS): simulate time and situations on a real phone, like the prototype's demo panel.
 * Everything here goes through the same code a user's actions do; only the clock is faked.
 */
/** Production builds have no demo tools: a deep link here goes to Today. */
export default function DemoRoute() {
  return DEMO_TOOLS ? <DemoTools /> : <Redirect href="/" />;
}

function DemoTools() {
  const { c, mode, setMode } = useTheme();
  const st = usePlan(useShallow((s) => ({ now: s.now, tasks: s.tasks.length, prefs: s.prefs, cal: s.cal })));
  const { travel, demoWeek, demoMeeting, demoReset, demoFresh, setPref } = usePlan.getState();
  const [note, setNote] = useState<string | null>(null);
  // halo://demo?fresh=1 (npm run demo): a ready demo phone in one step, then straight to Today
  const { fresh } = useLocalSearchParams<{ fresh?: string }>();
  const ran = useRef(false);
  useEffect(() => {
    if (fresh !== "1" || ran.current) return;
    ran.current = true;
    demoFresh();
    router.replace("/today");
  }, [fresh, demoFresh]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmFresh, setConfirmFresh] = useState(false);
  const off = clockOffset();
  const now = st.now;
  const today = startOfDay(now);

  const go = (ms: number | null, label: string) => { travel(ms); setNote(label); };

  const Action = ({ icon: Icon, title, sub, onPress, danger }: { icon: IconT; title: string; sub: string; onPress: () => void; danger?: boolean }) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.action, { borderBottomColor: c.line, opacity: pressed ? 0.7 : 1 }]}>
      <View style={[s.actionIcon, { backgroundColor: danger ? c.accentSoft : c.primarySoft }]}>
        <Icon size={18} color={danger ? c.onAccentSoft : c.onPrimarySoft} strokeWidth={2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.actionTitle, { color: c.ink }]}>{title}</Text>
        <Text style={[s.actionSub, { color: c.ink2 }]}>{sub}</Text>
      </View>
    </Pressable>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={s.wrap}>
      <View style={s.head}>
        <View>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Demo tools</Text>
          <Text style={[s.sub, { color: c.ink3 }]}>Only in test builds. Hold HALO on Today, then Demo tools at the bottom of the log.</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}><X size={22} color={c.ink2} /></Pressable>
      </View>

      {note && (
        <View style={[s.note, { backgroundColor: c.primarySoft }]}>
          <Text style={[s.noteTxt, { color: c.onPrimarySoft }]}>{note}</Text>
        </View>
      )}

      <SectionTitle>Time</SectionTitle>
      <SettingsCard>
        <View style={s.clock}>
          <Text style={[s.clockBig, { color: c.ink }]}>{fmtTime(now)}</Text>
          <Text style={[s.clockDay, { color: c.ink2 }]}>{fmtLong(now)}</Text>
          <View style={[s.badge, { backgroundColor: off ? c.accentSoft : c.primarySoft }]}>
            <Text style={[s.badgeTxt, { color: off ? c.onAccentSoft : c.onPrimarySoft }]}>
              {off === 0 ? "Real time" : `${off > 0 ? "" : "−"}${fmtDur(Math.abs(off) / MIN)} ${off > 0 ? "ahead" : "behind"} (simulated)`}
            </Text>
          </View>
        </View>
        <View style={s.pills}>
          <Pill onPress={() => go(now + 60 * MIN, "Moved forward 1 hour.")}>+1 hour</Pill>
          <Pill onPress={() => go(now + 3 * 60 * MIN, "Moved forward 3 hours.")}>+3 hours</Pill>
          <Pill onPress={() => go(addDays(now, 1), "Moved forward 1 day.")}>+1 day</Pill>
          <Pill onPress={() => go(atMinutes(today, 18 * 60 + 42), `Jumped to this evening, ${fmtClock(18 * 60 + 42)}.`)}>This evening</Pill>
          <Pill onPress={() => go(atMinutes(addDays(today, 1), 8 * 60), `Jumped to tomorrow, ${fmtClock(8 * 60)}.`)}>Tomorrow {fmtClock(8 * 60)}</Pill>
          <Pill pressed={off === 0} onPress={() => go(null, "Back to the real time.")}>Real time</Pill>
        </View>
        <View style={{ height: space[3] }} />
      </SettingsCard>

      <SectionTitle>Focus timer</SectionTitle>
      <SettingsCard>
        <SettingRow title="Timer speed" sub="For demos: 60× runs a 25 min round in 25 seconds. Applies to the next timer you start." stack last>
          <Segmented label="Timer speed" value={String(st.prefs.focusSpeed)} options={[{ id: "1", label: "Real time" }, { id: "60", label: "60× faster" }]} onChange={(v) => setPref("focusSpeed", Number(v))} />
        </SettingRow>
      </SettingsCard>

      <SectionTitle>Situations</SectionTitle>
      <SettingsCard>
        <Action icon={Sparkles} title={confirmFresh ? "Tap again to replace your tasks" : "A busy week"}
          sub={st.tasks ? "Clears tasks and fixed times (settings stay), then adds the sample week" : "Twelve tasks, gym, a class and a meeting"}
          onPress={() => {
            if (!st.tasks) { demoWeek(); setNote("Sample week added."); return; }
            if (!confirmFresh) { setConfirmFresh(true); return; }
            demoFresh(); setConfirmFresh(false); setNote("Fresh sample week added.");
          }} />
        <Action icon={CalendarPlus} title="A meeting appears" sub="A 1-hour meeting lands on your next session"
          onPress={() => {
            const r = demoMeeting();
            setNote(!r ? "No session later today or this week to clash with. Add a task first." : r.moved.length
              ? `Team meeting added. ${r.moved.length} session${r.moved.length === 1 ? "" : "s"} moved: ${r.moved.map((m) => `${m.title} ${fmtTime(m.from)} → ${m.to ? fmtTime(m.to) : "no room"}`).join("; ")}.`
              : "Team meeting added. Nothing had to move.");
          }} />
        {!st.cal.connected ? (
          <Action icon={CalendarClock} title="Demo calendar" sub="Connect made-up events (meetings, a birthday, a long offsite), no Google account"
            onPress={() => {
              void usePlan.getState().calStart(true).then((e) => { if (e) setNote(`Couldn't start the demo calendar (${e}).`); else router.push("/calendar/connect"); });
            }} />
        ) : st.cal.demo ? (
          <Action icon={CalendarClock} title="A calendar invite appears" sub="A 1-hour meeting lands on your next session in the demo calendar"
            onPress={() => {
              const s = usePlan.getState();
              const next = s.sessions.filter((x) => isActive(x) && x.start > s.now).sort((a, b) => a.start - b.start)[0];
              if (!next) { setNote("No session coming up to clash with. Add a task first."); return; }
              const db = getDb();
              const ok = demoAddEvent({ read: () => getMeta(db, "calDemo"), write: (v) => setMeta(db, "calDemo", v) }, next.start, next.start + 60 * MIN, "Design sync");
              if (!ok) { setNote("The demo calendar isn't connected."); return; }
              void s.calSync(true).then(() => setNote(`"Design sync" added at ${fmtTime(next.start)}. HALO re-planned around it.`));
            }} />
        ) : null}
        <Action icon={TriangleAlert} title="A task that won't fit" sub="20 hours due tomorrow"
          onPress={() => router.push({ pathname: "/add", params: { prefill: "Write the thesis by tomorrow, 20 hours" } })} />
        <Action icon={ClipboardCheck} title="Evening check-in" sub="Open the check-in now, for today's sessions so far" onPress={() => router.push("/checkin")} />
        <Action icon={BellRing} title="Test reminders" sub="A session reminder in 10 s, the check-in in 20 s. Lock the phone to see them."
          onPress={async () => {
            const input = planInputOf(usePlan.getState());
            const all = input ? planReminders(input, now, { sessions: true, checkin: true, checkinAt: st.prefs.checkinAt, checkedIn: null }) : [];
            const pick = [all.find((r) => r.kind === "session"), all.find((r) => r.kind === "checkin")].filter((r) => !!r);
            if (!pick.length) { setNote("Nothing to remind about yet. Add a task or the busy week first."); return; }
            setNote((await testReminders(pick)) ? "Sent. Lock the phone and wait 10 seconds." : "Notifications are off for HALO, or this build has none.");
          }} />
        <Action icon={TriangleAlert} title="Test the error screen" sub="Opens a screen that fails on purpose" onPress={() => router.push("/crash")} />
        <Action icon={Palette} title="Design system" sub="Every colour, type style and component, in each theme" onPress={() => router.push("/design")} />
        <Action icon={BrainCircuit} title="Gemma test" sub="On-phone AI: speed and accuracy" onPress={() => router.push("/gemma")} />
        <Action icon={RotateCcw} danger title={confirmReset ? "Tap again to delete everything" : "First launch"} sub="Deletes all tasks and settings on this phone"
          onPress={() => {
            if (!confirmReset) { setConfirmReset(true); return; }
            demoReset(); setConfirmReset(false); setNote("Everything is cleared. The app starts like a new install.");
          }} />
      </SettingsCard>

      <SectionTitle>Look</SectionTitle>
      <SettingsCard>
        <SettingRow title="Mode" stack>
          <Segmented label="Mode" value={mode} onChange={(m: Mode) => setMode(m)}
            options={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "black", label: "Pitch black" }]} />
        </SettingRow>
        <SettingRow title="Clock" stack last>
          <Segmented label="Clock" value={st.prefs.clock} onChange={(v) => setPref("clock", v)}
            options={[{ id: "12h", label: "12-hour" }, { id: "24h", label: "24-hour" }]} />
        </SettingRow>
      </SettingsCard>

      <SectionTitle>Coming with their features</SectionTitle>
      <View style={s.later}>
        {[
                    [CalendarClock, "A big change that needs approval"],
        ].map(([Icon, label]) => {
          const I = Icon as IconT;
          return (
            <View key={label as string} style={s.laterRow}>
              <I size={16} color={c.ink3} />
              <Text style={[s.laterTxt, { color: c.ink3 }]}>{label as string}</Text>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: space.screen, paddingTop: space[6], paddingBottom: space[10], gap: space[3] },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  title: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold" },
  sub: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium", marginTop: 2 },
  close: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10, marginTop: -10 },
  note: { padding: space[3], borderRadius: radius.md },
  noteTxt: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  clock: { paddingTop: space[4], paddingBottom: space[3], gap: 2 },
  clockBig: { fontSize: 34, lineHeight: 40, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  clockDay: { fontSize: 13.5, fontFamily: "PlusJakartaSans_600SemiBold" },
  badge: { alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeTxt: { fontSize: 12, fontFamily: "PlusJakartaSans_700Bold" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
  actionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actionTitle: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  actionSub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  later: { gap: 8, paddingHorizontal: 4 },
  laterRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  laterTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
});
