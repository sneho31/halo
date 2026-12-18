import { router } from "expo-router";
import { CalendarDays, CircleCheck, Palette, Plus, Timer, Trash2 } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { addDays, fmtClock, fmtDayDate, fmtDur, mondayOf, MIN, planDay, WD } from "../../engine/time";
import { Halo } from "../../mascot/Halo";
import { usePlan } from "../../state/store";
import { AssumedTag, SectionTitle, SettingRow, SettingsCard } from "../../ui/kit";
import { Screen, ScreenTitle } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { feel } from "../../ui/feel";
import { TimeField } from "../../ui/TimeScrubber";
import { fixSleep, fixWorkEnd, fixWorkStart } from "../../onboarding/steps";
import { useTheme } from "../../ui/ThemeProvider";
import { space, TOUCH, type Mode } from "../../ui/theme";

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

/** This week's running totals, on the header: focused time, finished tasks, and the busiest day with a mini chart. */
function WeekStats() {
  const { c } = useTheme();
  const st = usePlan(useShallow((s) => ({ now: s.now, sessions: s.sessions, tasks: s.tasks })));
  const mon = mondayOf(planDay(st.now));
  const done = st.sessions.filter((x) => (x.state === "done" || x.state === "part") && planDay(x.start) >= mon && planDay(x.start) < addDays(mon, 7));
  const focused = done.reduce((a, x) => a + ((x.end - x.start) / MIN) * (x.state === "part" ? 0.5 : 1), 0);
  const load = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).map((d) => ({ d, m: st.sessions.filter((x) => planDay(x.start) === d && x.state !== "moved").reduce((a, x) => a + (x.end - x.start) / MIN, 0) }));
  const busiest = [...load].sort((x, y) => y.m - x.m)[0];
  const max = Math.max(1, ...load.map((x) => x.m));
  const finished = st.tasks.filter((t) => t.done).length;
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

function You() {
  const { c, mode, setMode } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((x) => (x === id ? null : id));
  const st = usePlan(useShallow((s) => ({ profile: s.profile, commitments: s.commitments, voice: s.voice, boldness: s.boldness, prefs: s.prefs })));
  const { updateProfile, setHalo, removeCommitment, setPref } = usePlan.getState();
  const appearanceY = useRef(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const p = st.profile;
  const chrono = useMemo(() => (p?.chronotype === "morning" ? "morning" : p?.chronotype === "evening" ? "evening" : "intermediate"), [p]);
  if (!p) return null;
  const assumed = (f: string) => (p.assumed.includes(f) ? <AssumedTag /> : null);

  const header = (
    <View>
      <ScreenTitle onHero kicker={copy.you.kicker} title={copy.you.title} />
      <View style={s.review}>
        <Pressable accessibilityRole="button" accessibilityLabel={copy.you.changeLook} onPress={() => scroller.current?.scrollTo({ y: appearanceY.current, animated: true })} style={s.face}>
          <Halo state="happy" size={40} onHero />
          <View style={[s.faceBadge, { backgroundColor: c.surface, borderColor: c.heroA }]}><Palette size={10} color={c.primary} strokeWidth={2.4} /></View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[s.reviewTitle, { color: c.onHero }]}>{copy.you.weekSoFar}</Text>
          <Text style={[s.reviewSub, { color: c.onHero2 }]}>{copy.you.runningTotals}</Text>
        </View>
      </View>
      <WeekStats />
    </View>
  );

  return (
    <Screen hero="you" header={header} scrollRef={scroller}>
      <SectionTitle>{copy.you.yourDay}</SectionTitle>
      <SettingsCard>
        <SettingRow title="Daily limit" sub={<View><Text style={[s.sub, { color: c.ink2 }]}>Most work HALO plans in one day</Text>{assumed("dailyLimit")}</View>}>
          <View style={s.mini}>
            <Pressable accessibilityRole="button" accessibilityLabel="Less" onPress={() => updateProfile({ dailyLimit: Math.max(60, p.dailyLimit - 30) }, ["dailyLimit"])} style={[s.miniBtn, { backgroundColor: c.surfaceSunk }]}>
              <Text style={[s.miniSign, { color: c.ink }]}>−</Text>
            </Pressable>
            <Text style={[s.miniVal, { color: c.ink }]}>{fmtDur(p.dailyLimit)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => updateProfile({ dailyLimit: Math.min(600, p.dailyLimit + 30) }, ["dailyLimit"])} style={[s.miniBtn, { backgroundColor: c.surfaceSunk }]}>
              <Text style={[s.miniSign, { color: c.ink }]}>+</Text>
            </Pressable>
          </View>
        </SettingRow>
        <SettingRow title="Sleep" sub={assumed("sleep")} stack>
          <TimeField plain label="Bedtime" value={p.sleep} open={open === "sleep"} onOpen={() => toggle("sleep")} settle={(v) => fixSleep(p, "sleep", v)} onChange={(v) => updateProfile({ sleep: v }, ["sleep"])} />
          <TimeField plain label="Wake up" value={p.wake} open={open === "wake"} onOpen={() => toggle("wake")} settle={(v) => fixSleep(p, "wake", v)} onChange={(v) => updateProfile({ wake: v }, ["sleep"])} />
        </SettingRow>
        <SettingRow title="Work hours" sub={assumed("work")} stack>
          <View style={s.days}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = p.workDays.includes(d);
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityLabel={`Work on ${WD[d]}`} accessibilityState={{ selected: on }}
                  onPress={() => { feel("light"); updateProfile({ workDays: on ? p.workDays.filter((x) => x !== d) : [...p.workDays, d] }, ["work"]); }}
                  style={[s.dayPill, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.surface }]}>
                  <Text style={[s.dayTxt, { color: on ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 2)}</Text>
                </Pressable>
              );
            })}
          </View>
          {p.workDays.length > 0 && <TimeField plain label="Starts" value={p.workStart} open={open === "start"} onOpen={() => toggle("start")} settle={(v) => fixWorkStart(v, p.workEnd)} onChange={(v) => updateProfile({ workStart: v }, ["work"])} />}
          {p.workDays.length > 0 && <TimeField plain label="Ends" value={p.workEnd} open={open === "end"} onOpen={() => toggle("end")} settle={(v) => fixWorkEnd(v, p.workStart)} onChange={(v) => updateProfile({ workEnd: v }, ["work"])} />}
        </SettingRow>
        <SettingRow title="Best time for focus" sub={assumed("chronotype")} stack>
          <Segmented label="Best time for focus" value={chrono} onChange={(v) => updateProfile({ chronotype: v }, ["chronotype"])}
            options={[{ id: "morning", label: "Morning" }, { id: "intermediate", label: "In between" }, { id: "evening", label: "Evening" }]} />
        </SettingRow>
        <SettingRow title="Rest days" sub={assumed("restDays")} stack>
          <View style={s.days}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = p.restDays.includes(d);
              return (
                <Pressable key={d} accessibilityRole="button" accessibilityLabel={WD[d]} accessibilityState={{ selected: on }}
                  onPress={() => updateProfile({ restDays: on ? p.restDays.filter((x) => x !== d) : [...p.restDays, d] }, ["restDays"])}
                  style={[s.dayPill, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.surface }]}>
                  <Text style={[s.dayTxt, { color: on ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 2)}</Text>
                </Pressable>
              );
            })}
          </View>
        </SettingRow>
        <SettingRow title="Free time kept open" sub="For surprises and rest" stack last>
          <Segmented label="Free time kept open" value={String(Math.round(p.reservePct * 100))} onChange={(v) => updateProfile({ reservePct: Number(v) / 100 })}
            options={[{ id: "20", label: "20%" }, { id: "30", label: "30%" }, { id: "40", label: "40%" }]} />
        </SettingRow>
      </SettingsCard>

      <SectionTitle>{copy.you.fixedTimes}</SectionTitle>
      <SettingsCard>
        {p.workDays.length > 0 && <SettingRow title="Work" sub={`${p.workDays.map((d) => WD[d]).join(", ")} · ${fmtClock(p.workStart)} – ${fmtClock(p.workEnd)}`} />}
        {st.commitments.map((cm) => (
          <SettingRow key={cm.id} title={cm.title}
            sub={`${cm.date ? fmtDayDate(new Date(cm.date + "T12:00").getTime()) : cm.days.map((d) => WD[d]).join(", ")} · ${fmtClock(cm.start)} – ${fmtClock(cm.end)}`}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${cm.title}`} onPress={() => removeCommitment(cm.id)} style={s.iconBtn}>
              <Trash2 size={18} color={c.ink2} />
            </Pressable>
          </SettingRow>
        ))}
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/add", params: { prefill: copy.you.fixedExample } })} style={s.addFixed}>
          <Plus size={18} color={c.primaryPress} strokeWidth={2.4} /><Text style={[s.addFixedTxt, { color: c.primaryPress }]}>{copy.you.addFixed}</Text>
        </Pressable>
      </SettingsCard>

      <SectionTitle>HALO</SectionTitle>
      <SettingsCard>
        <SettingRow title="HALO's voice" sub={copy.you.voice[st.voice]} stack>
          <Segmented label="HALO's voice" value={st.voice} onChange={(v) => setHalo({ voice: v })}
            options={[{ id: "chatty", label: "Chatty" }, { id: "quiet", label: "Quiet" }, { id: "off", label: "Off" }]} />
        </SettingRow>
        <SettingRow title="Rescheduling" sub={copy.you.boldness[st.boldness]} stack last>
          <Segmented label="Rescheduling" value={st.boldness} onChange={(v) => setHalo({ boldness: v })}
            options={[{ id: "ask", label: "Ask me" }, { id: "balanced", label: "Balanced" }, { id: "auto", label: "Just handle it" }]} />
        </SettingRow>
      </SettingsCard>

      <View onLayout={(e) => { appearanceY.current = e.nativeEvent.layout.y - 80; }}>
        <SectionTitle>{copy.you.appearance}</SectionTitle>
      </View>
      <SettingsCard>
        <SettingRow title="Mode" stack>
          <Segmented label="Mode" value={mode} onChange={(m: Mode) => setMode(m)}
            options={(["light", "dark", "black"] as const).map((id) => ({ id, label: copy.you.mode[id] }))} />
        </SettingRow>
        <SettingRow title="Clock" sub={st.prefs.clock === "12h" ? "5:30 PM" : "17:30"} stack>
          <Segmented label="Clock" value={st.prefs.clock} onChange={(v) => setPref("clock", v)}
            options={[{ id: "24h", label: "24-hour" }, { id: "12h", label: "12-hour" }]} />
        </SettingRow>
        <SettingRow title="Haptics" sub={copy.you.haptics} stack>
          <Segmented label="Haptics" value={st.prefs.haptics ? "on" : "off"} onChange={(v) => setPref("haptics", v === "on")} options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} />
        </SettingRow>
        <SettingRow title="Sounds" sub={copy.you.sounds} stack last>
          <Segmented label="Sounds" value={st.prefs.sounds ? "on" : "off"} onChange={(v) => setPref("sounds", v === "on")} options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} />
        </SettingRow>
      </SettingsCard>
    </Screen>
  );
}

const s = StyleSheet.create({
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
  mini: { flexDirection: "row", alignItems: "center", gap: 10 },
  miniBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  miniSign: { fontSize: 20, lineHeight: 22, fontFamily: "PlusJakartaSans_600SemiBold" },
  miniVal: { minWidth: 44, textAlign: "center", fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  dayPill: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  dayTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  iconBtn: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", marginRight: -10 },
  addFixed: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingHorizontal: 4 },
  addFixedTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
