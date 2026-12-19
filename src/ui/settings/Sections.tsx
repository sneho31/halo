import { router } from "expo-router";
import { ChevronRight, Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import type { Commitment } from "../../engine/types";
import { addDays, dayKey, fmtClock, fmtDayDate, fmtDur, fmtSpan, startOfDay, WD, WD_LONG, weekday } from "../../engine/time";
import { fixSleep, fixWorkEnd, fixWorkStart } from "../../onboarding/steps";
import { usePlan } from "../../state/store";
import { AiSettings } from "../AiSettings";
import { contrast, mix } from "../color";
import { DayDial, dialSpan, type DialBlock } from "../dial/DayDial";
import { firstFree, slots, span, type Limits } from "../dial/geometry";
import { feel, previewSound } from "../feel";
import { FocusSettings } from "../FocusSettings";
import { AssumedTag, SectionTitle, SettingRow, SettingsCard } from "../kit";
import { Segmented } from "../Segmented";
import { useTheme } from "../ThemeProvider";
import { TimeField } from "../TimeScrubber";
import { THEMES, TOUCH, type Mode } from "../theme";
import { MascotPicker, ThemePicker } from "./LookPickers";

/*
  The You tab's settings, one section per page (research: about 10–15 items a screen at most, grouped, with the
  current state shown on the overview). Each section here is a page reached from You.
*/

const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** A group heading inside a settings page, with room above it. */
const Head = ({ children }: { children: string }) => <View style={{ marginTop: 22 }}><SectionTitle>{children}</SectionTitle></View>;

function DayPills({ on, label, toggle }: { on: number[]; label: (d: number) => string; toggle: (d: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={s.days}>
      {ORDER.map((d) => {
        const sel = on.includes(d);
        return (
          <Pressable key={d} hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }} accessibilityRole="button" accessibilityLabel={label(d)} accessibilityState={{ selected: sel }} onPress={() => { feel("light"); toggle(d); }}
            style={[s.dayPill, { borderColor: sel ? c.primary : c.line, backgroundColor: sel ? c.primary : c.surface }]}>
            <Text style={[s.dayTxt, { color: sel ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 2)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Your day: sleep and fixed times on one dial, a day at a time; then rest days and how HALO plans. */
export function YourDay() {
  const { c, mode } = useTheme();
  const { p, commitments, now } = usePlan(useShallow((x) => ({ p: x.profile, commitments: x.commitments, now: x.now })));
  const { updateProfile, saveFixed, removeCommitment } = usePlan.getState();
  const [day, setDay] = useState(() => weekday(now));
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  if (!p) return null;

  const toggle = (id: string) => setOpen((x) => (x === id ? null : id));
  const assumed = (f: string) => (p.assumed.includes(f) ? <AssumedTag /> : null);
  const chrono = p.chronotype === "morning" ? "morning" : p.chronotype === "evening" ? "evening" : "intermediate";
  // the day shown is the next one with that weekday (today if it is today), so one-off fixed times show on their date
  const date = addDays(startOfDay(now), (day - weekday(now) + 7) % 7);
  const key = dayKey(date);
  const daysOf = (cm: Commitment) => (cm.date ? [weekday(new Date(cm.date + "T12:00").getTime())] : cm.days);
  const onDay = (cm: Commitment) => (cm.date ? cm.date === key : cm.days.includes(day));
  const rest = p.restDays.includes(day);
  const work = p.workDays.length > 0 && p.workEnd > p.workStart;

  // colours: sleep is a quiet grey, work the brand colour, other fixed times take turns with the accent and the glow
  const ink = (bg: string) => [c.ink, c.bg, "#FFFFFF", "#0A0A0A"].reduce((a, b) => (contrast(b, bg) > contrast(a, bg) ? b : a));
  const sleepColor = mix(c.lineStrong, mode === "light" ? c.surface : c.bg, 0.45);
  const tones = [c.accent, c.glow];
  const toneOf = (cm: Commitment) => tones[Math.max(0, commitments.findIndex((x) => x.id === cm.id)) % tones.length];
  const items: DialBlock[] = [
    { id: "sleep", title: copy.you.sleepTitle, s: p.sleep, e: p.wake, wraps: true, color: sleepColor, fg: ink(sleepColor) },
    ...(work && p.workDays.includes(day) ? [{ id: "work", title: copy.you.workTitle, s: p.workStart, e: p.workEnd, wraps: false, color: c.primary, fg: c.onPrimary }] : []),
    ...commitments.filter(onDay).sort((a, b) => a.start - b.start).map((cm) => ({ id: cm.id, title: cm.title, s: cm.start, e: cm.end, wraps: false, color: toneOf(cm), fg: ink(toneOf(cm)) })),
  ];
  const picked = items.find((x) => x.id === sel) ?? null;

  /** What a block may not cover: everything it would meet on any of its days. */
  const limitsFor = (id: string): Limits => {
    const blocked = new Set<number>();
    const mine = id === "sleep" ? null : id === "work" ? p.workDays : daysOf(commitments.find((x) => x.id === id)!);
    const meets = (days: number[]) => !mine || days.some((d) => mine.includes(d));
    if (id !== "sleep") slots(p.sleep, p.wake, blocked);
    if (id !== "work" && work && meets(p.workDays)) slots(p.workStart, p.workEnd, blocked);
    for (const cm of commitments) if (cm.id !== id && meets(daysOf(cm))) slots(cm.start, cm.end, blocked);
    return id === "sleep" ? { blocked, min: 3 * 60, max: 14 * 60 } : { blocked, min: 15, max: 1440 };
  };
  const commit = (id: string, s: number, e: number) => {
    if (id === "sleep") updateProfile({ sleep: s, wake: e }, ["sleep"]);
    else if (id === "work") updateProfile({ workStart: s, workEnd: e }, ["work"]);
    else { const cm = commitments.find((x) => x.id === id); if (cm) saveFixed({ ...cm, start: s, end: e }, cm.id); }
  };

  const taken = new Set<number>();
  items.forEach((it) => slots(it.s, it.e, taken));
  const center = picked
    ? { top: picked.title, big: fmtClock(picked.s), sub: `to ${fmtClock(picked.e % 1440)} · ${fmtDur(span(picked.s, picked.e))}` }
    : rest ? { top: WD_LONG[day], big: copy.you.restDay, sub: copy.you.restDayNote }
    : { top: WD_LONG[day], big: fmtDur(1440 - taken.size * 15), sub: copy.you.freeFor };
  const addNew = () => {
    const free = firstFree(taken);
    router.push({ pathname: "/fixed", params: { day: String(day), ...(free ? { start: String(free.s), end: String(free.e) } : {}) } });
  };
  const pick = (id: string) => { feel("light"); setOpen(null); setSel(sel === id ? null : id); };

  return (
    <>
      <View style={s.dayRow} accessibilityRole="tablist">
        {ORDER.map((d) => {
          const on = d === day;
          return (
            <Pressable key={d} accessibilityRole="tab" accessibilityLabel={WD_LONG[d] + (p.restDays.includes(d) ? `, ${copy.you.restDay.toLowerCase()}` : "")} accessibilityState={{ selected: on }}
              onPress={() => { if (!on) { feel("light"); setDay(d); setSel(null); setOpen(null); } }}
              style={[s.dayBtn, { backgroundColor: on ? c.primary : "transparent", borderColor: on ? c.primary : c.line }]}>
              <Text style={[s.dayLetter, { color: on ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 1)}</Text>
              <View style={[s.restDot, { backgroundColor: p.restDays.includes(d) ? (on ? c.onPrimary : c.accent) : "transparent" }]} />
            </Pressable>
          );
        })}
      </View>

      <DayDial size={Math.min(340, width - 40)} items={items} selected={sel} onSelect={(id) => { setOpen(null); setSel(id); }} limitsFor={limitsFor} onCommit={commit} center={center}
        label={copy.you.dialLabel(WD_LONG[day], items.map((it) => `${it.title} ${dialSpan(it.s, it.e)}`).join(", "))} />
      <Text style={[s.hint, { color: c.ink2 }]}>{copy.you.dialHint}</Text>

      <SettingsCard>
        {items.map((it, i) => {
          const on = sel === it.id, cm = commitments.find((x) => x.id === it.id);
          return (
            <View key={it.id} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => pick(it.id)} style={s.itemRow}>
                <View style={[s.dot, { backgroundColor: it.color }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={s.titleRow}><Text style={[s.itemTitle, { color: c.ink }]}>{it.title}</Text>{assumed(it.id === "sleep" ? "sleep" : it.id === "work" ? "work" : "")}</View>
                  <Text style={[s.sub, { color: c.ink2 }]}>{it.wraps ? `${fmtClock(it.s)} – ${fmtClock(it.e)}` : fmtSpan(it.s, it.e)}</Text>
                </View>
                <Text style={[s.itemDur, { color: c.ink2 }]}>{fmtDur(span(it.s, it.e))}</Text>
              </Pressable>
              {on && (
                <View style={s.panel}>
                  {it.id === "sleep" ? (
                    <>
                      <TimeField plain label={copy.you.bedtime} value={p.sleep} open={open === "a"} onOpen={() => toggle("a")} settle={(v) => fixSleep(p, "sleep", v)} onChange={(v) => updateProfile({ sleep: v }, ["sleep"])} />
                      <TimeField plain label={copy.you.wakeUp} value={p.wake} open={open === "b"} onOpen={() => toggle("b")} settle={(v) => fixSleep(p, "wake", v)} onChange={(v) => updateProfile({ wake: v }, ["sleep"])} />
                      <Text style={[s.sub, { color: c.ink2, paddingTop: 6 }]}>{copy.you.everyNight}</Text>
                    </>
                  ) : it.id === "work" ? (
                    <>
                      <TimeField plain label={copy.you.starts} value={p.workStart} open={open === "a"} onOpen={() => toggle("a")} settle={(v) => fixWorkStart(v, p.workEnd)} onChange={(v) => updateProfile({ workStart: v }, ["work"])} />
                      <TimeField plain label={copy.you.ends} value={p.workEnd} open={open === "b"} onOpen={() => toggle("b")} settle={(v) => fixWorkEnd(v, p.workStart)} onChange={(v) => updateProfile({ workEnd: v }, ["work"])} />
                      <Text style={[s.panelLabel, { color: c.ink }]}>{copy.you.workDaysLabel}</Text>
                      <DayPills on={p.workDays} label={(d) => `Work on ${WD[d]}`} toggle={(d) => {
                        const next = p.workDays.includes(d) ? p.workDays.filter((x) => x !== d) : [...p.workDays, d];
                        if (!next.includes(day)) setSel(null);
                        updateProfile({ workDays: next }, ["work"]);
                      }} />
                      <View style={s.actions}>
                        <Pressable accessibilityRole="button" onPress={() => { feel("removed"); setSel(null); updateProfile({ workDays: [] }, ["work"]); }} style={s.action}>
                          <Text style={[s.actionTxt, { color: c.ink2 }]}>{copy.you.remove}</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : cm ? (
                    <>
                      <TimeField plain label={copy.you.starts} value={cm.start} open={open === "a"} onOpen={() => toggle("a")} settle={(v) => Math.min(v, cm.end - 15)} onChange={(v) => saveFixed({ ...cm, start: v }, cm.id)} />
                      <TimeField plain label={copy.you.ends} value={cm.end} open={open === "b"} onOpen={() => toggle("b")} settle={(v) => Math.max(v, cm.start + 15)} onChange={(v) => saveFixed({ ...cm, end: v }, cm.id)} />
                      {cm.date ? (
                        <Text style={[s.sub, { color: c.ink2, paddingTop: 6 }]}>{copy.you.onlyOn(fmtDayDate(new Date(cm.date + "T12:00").getTime()))}</Text>
                      ) : (
                        <>
                          <Text style={[s.panelLabel, { color: c.ink }]}>{copy.you.daysLabel}</Text>
                          <DayPills on={cm.days} label={(d) => `${cm.title} on ${WD[d]}`} toggle={(d) => {
                            const next = cm.days.includes(d) ? cm.days.filter((x) => x !== d) : [...cm.days, d];
                            if (next.length === 0) { feel("removed"); return; }   // keep at least one day; Remove is for taking it away
                            if (!next.includes(day)) setSel(null);
                            saveFixed({ ...cm, days: next.sort((a, b) => a - b) }, cm.id);
                          }} />
                        </>
                      )}
                      <View style={s.actions}>
                        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/fixed", params: { id: cm.id } })} style={s.action}>
                          <Text style={[s.actionTxt, { color: c.primaryPress }]}>{copy.you.editDetails}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => { feel("removed"); setSel(null); removeCommitment(cm.id); }} style={s.action}>
                          <Text style={[s.actionTxt, { color: c.ink2 }]}>{copy.you.remove}</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}
        {items.length === 1 && <Text style={[s.sub, { color: c.ink2, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>{rest ? copy.you.restEmpty : copy.you.noneOn(WD_LONG[day])}</Text>}
        <Pressable accessibilityRole="button" onPress={addNew} style={[s.addFixed, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Plus size={18} color={c.primaryPress} strokeWidth={2.4} /><Text style={[s.addFixedTxt, { color: c.primaryPress }]}>{copy.you.addFixed}</Text>
        </Pressable>
      </SettingsCard>

      <View style={{ height: 22 }} />
      <SettingsCard>
        <SettingRow title="Rest days" sub={copy.you.restSub} tag={assumed("restDays")} stack last>
          <DayPills on={p.restDays} label={(d) => WD[d]} toggle={(d) => updateProfile({ restDays: p.restDays.includes(d) ? p.restDays.filter((x) => x !== d) : [...p.restDays, d] }, ["restDays"])} />
        </SettingRow>
      </SettingsCard>

      <Head>{copy.you.plansTitle}</Head>
      <SettingsCard>
        <SettingRow title="Daily limit" tag={assumed("dailyLimit")} stack>
          <View style={s.limitRow}>
            <Text style={[s.sub, { flex: 1, color: c.ink2 }]}>{copy.you.limitSub}</Text>
            <View style={s.mini}>
              <Pressable hitSlop={6} accessibilityRole="button" accessibilityLabel="Less" onPress={() => updateProfile({ dailyLimit: Math.max(60, p.dailyLimit - 30) }, ["dailyLimit"])} style={[s.miniBtn, { backgroundColor: c.surfaceSunk }]}>
                <Text style={[s.miniSign, { color: c.ink }]}>−</Text>
              </Pressable>
              <Text style={[s.miniVal, { color: c.ink }]}>{fmtDur(p.dailyLimit)}</Text>
              <Pressable hitSlop={6} accessibilityRole="button" accessibilityLabel="More" onPress={() => updateProfile({ dailyLimit: Math.min(600, p.dailyLimit + 30) }, ["dailyLimit"])} style={[s.miniBtn, { backgroundColor: c.surfaceSunk }]}>
                <Text style={[s.miniSign, { color: c.ink }]}>+</Text>
              </Pressable>
            </View>
          </View>
        </SettingRow>
        <SettingRow title="Best time for focus" tag={assumed("chronotype")} stack>
          <Segmented label="Best time for focus" value={chrono} onChange={(v) => updateProfile({ chronotype: v }, ["chronotype"])}
            options={[{ id: "morning", label: "Morning" }, { id: "intermediate", label: "In between" }, { id: "evening", label: "Evening" }]} />
        </SettingRow>
        <SettingRow title="Free time kept open" sub="For surprises and rest" stack last>
          <Segmented label="Free time kept open" value={String(Math.round(p.reservePct * 100))} onChange={(v) => updateProfile({ reservePct: Number(v) / 100 })}
            options={[{ id: "20", label: "20%" }, { id: "30", label: "30%" }, { id: "40", label: "40%" }]} />
        </SettingRow>
      </SettingsCard>
    </>
  );
}

export function Reminders() {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const prefs = usePlan((x) => x.prefs);
  const { setPref, turnOnReminders } = usePlan.getState();
  const onOff = [{ id: "on", label: "On" }, { id: "off", label: "Off" }];
  return (
    <>
      <SettingsCard>
        <SettingRow title={copy.remind.sessions} sub={copy.remind.sessionsSub} stack>
          <Segmented label={copy.remind.sessions} value={prefs.remindSessions ? "on" : "off"} options={onOff}
            onChange={(v) => { if (v === "on") void turnOnReminders("sessions"); else setPref("remindSessions", false); }} />
        </SettingRow>
        {prefs.remindSessions && (
          <>
            <SettingRow title={copy.remind.leadTitle} stack>
              <Segmented label={copy.remind.leadTitle} value={String(prefs.remindLead)} onChange={(v) => setPref("remindLead", Number(v))}
                options={[5, 10, 15].map((m) => ({ id: String(m), label: `${m} min` }))} />
            </SettingRow>
            <SettingRow title={copy.remind.scopeTitle} stack>
              <Segmented label={copy.remind.scopeTitle} value={prefs.remindScope} onChange={(v) => setPref("remindScope", v)}
                options={[{ id: "all", label: copy.remind.scopeAll }, { id: "first", label: copy.remind.scopeFirst }]} />
            </SettingRow>
          </>
        )}
        <SettingRow title={copy.remind.checkin} sub={copy.remind.checkinSub} stack last>
          <Segmented label={copy.remind.checkin} value={prefs.remindCheckin ? "on" : "off"} options={onOff}
            onChange={(v) => { if (v === "on") void turnOnReminders("checkin"); else setPref("remindCheckin", false); }} />
          <TimeField plain label="Time" value={prefs.checkinAt} open={open} onOpen={() => setOpen(!open)}
            settle={(v) => Math.min(Math.max(v, 17 * 60), 23 * 60 + 30)} onChange={(v) => setPref("checkinAt", v)} />
        </SettingRow>
      </SettingsCard>
      <Text style={[s.foot, { color: c.ink3 }]}>{copy.remind.quiet}</Text>
    </>
  );
}

export function Focus() {
  return <SettingsCard><View style={{ paddingVertical: 14 }}><FocusSettings /></View></SettingsCard>;
}

/** How HALO talks and how boldly it changes the plan. */
export function HaloSettings() {
  const { c } = useTheme();
  const { voice, boldness, learnedN } = usePlan(useShallow((x) => ({ voice: x.voice, boldness: x.boldness, learnedN: x.learned.length })));
  const { setHalo } = usePlan.getState();
  return (
    <SettingsCard>
      <SettingRow title="HALO's voice" sub={copy.you.voice[voice]} stack>
        <Segmented label="HALO's voice" value={voice} onChange={(v) => setHalo({ voice: v })}
          options={[{ id: "chatty", label: "Chatty" }, { id: "quiet", label: "Quiet" }, { id: "off", label: "Off" }]} />
      </SettingRow>
      <SettingRow title="Rescheduling" sub={copy.you.boldness[boldness]} stack>
        <Segmented label="Rescheduling" value={boldness} onChange={(v) => setHalo({ boldness: v })}
          options={[{ id: "ask", label: "Ask me" }, { id: "balanced", label: "Balanced" }, { id: "auto", label: "Just handle it" }]} />
      </SettingRow>
      <Pressable accessibilityRole="button" onPress={() => router.push("/history")}>
        <SettingRow title={copy.history.row} sub={copy.history.rowSub}><ChevronRight size={18} color={c.ink3} /></SettingRow>
      </Pressable>
      <SettingRow title={copy.you.learned} sub={learnedN ? copy.you.learnedSub(learnedN) : copy.you.learnedNone} last>
        {learnedN > 0 && (
          <Pressable accessibilityRole="button" onPress={() => usePlan.getState().forgetLearned()} style={s.forget}>
            <Text style={[s.forgetTxt, { color: c.primaryPress }]}>{copy.you.forget}</Text>
          </Pressable>
        )}
      </SettingRow>
    </SettingsCard>
  );
}

export function OnPhoneAi() {
  return <SettingsCard><View style={{ paddingVertical: 14 }}><AiSettings /></View></SettingsCard>;
}

/** Look and feel: the mascot, the colour theme, mode, clock, how sessions are drawn, vibrations and sounds. */
export function Look() {
  const { mode, theme, setMode } = useTheme();
  const prefs = usePlan((x) => x.prefs);
  const voiceOff = usePlan((x) => x.voice === "off");
  const { setPref } = usePlan.getState();
  const onOff = [{ id: "on", label: "On" }, { id: "off", label: "Off" }];
  return (
    <>
      <SettingsCard>
        <SettingRow title={copy.you.mascot} sub={voiceOff ? copy.you.mascotOff : undefined} stack>
          <MascotPicker />
        </SettingRow>
        <SettingRow title={copy.you.theme} sub={mode === "black" ? copy.you.blackNote : THEMES[theme].note} stack>
          <ThemePicker />
        </SettingRow>
        <SettingRow title="Mode" stack>
          <Segmented label="Mode" value={mode} onChange={(m: Mode) => setMode(m)} options={(["light", "dark", "black"] as const).map((id) => ({ id, label: copy.you.mode[id] }))} />
        </SettingRow>
        <SettingRow title="Clock" sub={prefs.clock === "12h" ? "5:30 PM" : "17:30"} stack>
          <Segmented label="Clock" value={prefs.clock} onChange={(v) => setPref("clock", v)} options={[{ id: "24h", label: "24-hour" }, { id: "12h", label: "12-hour" }]} />
        </SettingRow>
        <SettingRow title="Sessions" sub={copy.you.sessions} stack last>
          <Segmented label="Sessions" value={prefs.strip} onChange={(v) => setPref("strip", v)} options={[{ id: "pulse", label: "Pulse" }, { id: "agenda", label: "Agenda" }]} />
        </SettingRow>
      </SettingsCard>
      <Head>{copy.you.feelTitle}</Head>
      <SettingsCard>
        <SettingRow title="Haptics" sub={copy.you.haptics} stack>
          <Segmented label="Haptics" value={prefs.haptics ? "on" : "off"} onChange={(v) => setPref("haptics", v === "on")} options={onOff} />
        </SettingRow>
        <SettingRow title="Sounds" sub={copy.you.sounds} stack last>
          <Segmented label="Sounds" value={prefs.sounds ? "on" : "off"} onChange={(v) => { setPref("sounds", v === "on"); if (v === "on") previewSound(); }} options={onOff} />
        </SettingRow>
      </SettingsCard>
    </>
  );
}

export const SECTIONS = {
  day: { title: copy.you.yourDay, Body: YourDay },
  fixed: { title: copy.you.yourDay, Body: YourDay },   // the old Fixed times page: fixed times now live on the dial
  reminders: { title: copy.remind.section, Body: Reminders },
  focus: { title: copy.focus.settingsTitle, Body: Focus },
  halo: { title: "HALO", Body: HaloSettings },
  ai: { title: copy.ai.section, Body: OnPhoneAi },
  look: { title: copy.you.lookTitle, Body: Look },
} as const;
export type SectionId = keyof typeof SECTIONS;

const s = StyleSheet.create({
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  foot: { marginTop: 10, paddingHorizontal: 6, fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" },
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
  dayRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  dayBtn: { width: 42, height: 52, borderRadius: 21, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 3 },
  dayLetter: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  restDot: { width: 5, height: 5, borderRadius: 3 },
  hint: { textAlign: "center", fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium", marginTop: 6, marginBottom: 16, paddingHorizontal: 12 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemTitle: { fontSize: 15.5, fontFamily: "PlusJakartaSans_700Bold" },
  itemDur: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  panel: { paddingBottom: 12 },
  panelLabel: { fontSize: 14, fontFamily: "PlusJakartaSans_700Bold", marginTop: 10, marginBottom: 8 },
  actions: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  action: { minHeight: TOUCH, paddingHorizontal: 10, justifyContent: "center" },
  actionTxt: { fontSize: 14.5, fontFamily: "PlusJakartaSans_700Bold" },
  addFixedTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  forget: { minHeight: TOUCH, paddingHorizontal: 8, justifyContent: "center" },
  forgetTxt: { fontSize: 14.5, fontFamily: "PlusJakartaSans_700Bold" },
});
