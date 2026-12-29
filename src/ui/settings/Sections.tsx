import { router } from "expo-router";
import { ChevronRight, Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { addDays, dayKey, fmtClock, fmtDayDate, fmtDur, fmtSpan, startOfDay, WD, WD_LONG, weekday } from "../../engine/time";
import { fixSleep } from "../../onboarding/steps";
import { readBook, timedCount } from "../../state/calibration";
import { getDb } from "../../db/client";
import { usePlan } from "../../state/store";
import { AiSettings } from "../AiSettings";
import { BackupSettings } from "./BackupSettings";
import { CalendarSettings } from "./CalendarSettings";
import { contrast, mix } from "../color";
import { bookings, clashesOn, daysOn, fixFor, freeOn, isWholeDay, laterNight, lineOf, MAX_SLEEP, MIN_SLEEP, occupancy, on, overlapOn, partOn, targetsOf, upcoming, type Booking, type Clash } from "../../engine/dayClash";
import { DayDial, dialSpan, type DialBlock } from "../dial/DayDial";
import { span, type DialNote, type Limits } from "../dial/geometry";
import { days, middle, noteText } from "../dial/notes";
import { WeekStrip } from "../dial/WeekStrip";
import { feel, previewSound } from "../feel";
import { FocusSettings } from "../FocusSettings";
import { AssumedTag, SectionTitle, SettingRow, SettingsCard, Stepper, ToggleRow } from "../kit";
import { LaterBed, laterFor, type Later } from "../LaterBed";
import { placeTime } from "../placeTime";
import { Segmented } from "../Segmented";
import { useTheme } from "../ThemeProvider";
import { TimeField } from "../TimeScrubber";
import type { How } from "../timeText";
import { THEMES, TOUCH, type Mode } from "../theme";
import { ThemePicker } from "./LookPickers";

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

/** Edit details and Remove, under an opened fixed time. */
function FixedActions({ id, onRemove }: { id: string; onRemove: () => void }) {
  const { c } = useTheme();
  return (
    <View style={s.actions}>
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/fixed", params: { id } })} style={s.action}>
        <Text style={[s.actionTxt, { color: c.primaryPress }]}>{copy.you.editDetails}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => { feel("removed"); onRemove(); }} style={s.action}>
        <Text style={[s.actionTxt, { color: c.ink2 }]}>{copy.you.remove}</Text>
      </Pressable>
    </View>
  );
}

/** Fixed times: sleep, work and everything else fixed in the week, on the dial and in a list. `pick` is the one shown first. */
export function FixedTimes({ pick: first }: { pick?: string }) {
  const { c, mode } = useTheme();
  const { p, commitments, now } = usePlan(useShallow((x) => ({ p: x.profile, commitments: x.commitments, now: x.now })));
  const { updateProfile, saveFixed, removeCommitment } = usePlan.getState();
  const [day, setDay] = useState(() => weekday(now));
  const [sel, setSel] = useState<string | null>(first ?? null);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<{ n: DialNote; held: boolean } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  /** a time runs into the night: offer a later one, under the dial or under the time's own row */
  const [later, setLater] = useState<Later & { id: string; row: boolean } | null>(null);
  const { width } = useWindowDimensions();
  if (!p) return null;

  const quiet = () => { setNote(null); setWhy(null); setLater(null); };
  const toggle = (id: string) => { quiet(); setOpen((x) => (x === id ? null : id)); };
  const assumed = (f: string) => (p.assumed.includes(f) ? <AssumedTag /> : null);
  // the day shown is the next one with that weekday (today if it is today), so one-off fixed times show on their date
  const keyOf = (d: number) => dayKey(addDays(startOfDay(now), (d - weekday(now) + 7) % 7));
  const here = { d: day, key: keyOf(day) };
  const rest = p.restDays.includes(day);
  // everything booked in the week (work leaves out rest days), and what is on the day shown
  const all = bookings(p, upcoming(commitments, now), { sleep: copy.you.sleepTitle, work: copy.you.workTitle });
  const today = all.filter((b) => on(b, here));
  // a whole day off is about the day, not a block on the ring
  const offsOn = (d: number) => upcoming(commitments, now).filter((x) => isWholeDay(x) && (x.date ? x.date === keyOf(d) : x.days.includes(d)));
  const offs = offsOn(day);
  const pairs = clashesOn(all, here);

  // colours: sleep is a quiet grey, work the brand colour, other fixed times the accent or the glow (picked by id, so a
  // time keeps its colour when it is saved again)
  const ink = (bg: string) => [c.ink, c.bg, "#FFFFFF", "#0A0A0A"].reduce((a, b) => (contrast(b, bg) > contrast(a, bg) ? b : a));
  const sleepColor = mix(c.lineStrong, mode === "light" ? c.surface : c.bg, 0.45);
  const tones = [c.accent, c.glow];
  const colorOf = (b: Booking) => (b.id === "sleep" ? sleepColor : b.id === "work" ? c.primary : tones[[...b.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % tones.length]);
  const fgOf = (b: Booking) => (b.id === "work" ? c.onPrimary : ink(colorOf(b)));
  /** the part of b that sits on something that was there first, marked outside the ring (that may be from the day before, or the day after) */
  const hotOf = (b: Booking) => {
    const pr = pairs.find((x) => x.b.id === b.id && b.id !== "sleep");
    if (!pr) return null;
    const [s0, e0] = lineOf(pr.a);
    return [0, -1440, 1440].map((k) => ({ s: Math.max(s0 + k, b.s), e: Math.min(e0 + k, b.e) })).find((x) => x.e > x.s) ?? null;
  };
  const items: DialBlock[] = [
    ...today.filter((b) => b.id === "sleep"),
    ...today.filter((b) => b.id === "work"),
    ...today.filter((b) => b.id !== "sleep" && b.id !== "work").sort((x, y) => x.s - y.s),
  ].map((b) => ({ id: b.id, title: b.title, s: b.s, e: b.e, wraps: b.wraps, color: colorOf(b), fg: fgOf(b), hot: hotOf(b) }));
  const picked = items.find((x) => x.id === sel) ?? null;
  // sleep drags without being picked: while it runs into something, its other days show too
  const pickedB = picked ? all.find((b) => b.id === picked.id) ?? null : note && "hit" in note.n ? all.find((b) => b.id === "sleep") ?? null : null;
  // the picked block's other days: what is booked there shows as a dashed ghost, since it can't move into it either. So
  // does what is left this morning of a time that began the day before.
  const ghosts: DialBlock[] = all.filter((b) => b.id !== pickedB?.id && !on(b, here)).flatMap((b) => {
    const there = pickedB ? targetsOf(pickedB) : [], part = partOn(b, there) ?? partOn(b, [here]);
    return part ? [{ id: `ghost-${b.id}`, title: b.title, ...part, wraps: b.wraps, color: "transparent", fg: c.ink3, ghost: true, label: `${b.title} · ${days(daysOn(b, partOn(b, there) ? there : [here]))}` }] : [];
  });

  /** What a block may not cover: everything booked on any of its days, not only the day shown. */
  const limitsFor = (id: string): Limits => {
    const b = all.find((x) => x.id === id);
    const occ = occupancy(all, b ? targetsOf(b) : [here], id);
    return id === "sleep" ? { occ, min: MIN_SLEEP, max: MAX_SLEEP } : { occ, min: 15, max: 1440 };
  };
  const commit = (id: string, s: number, e: number) => {
    if (id === "sleep") updateProfile({ sleep: s, wake: e }, ["sleep"]);
    else if (id === "work") updateProfile({ workStart: s, workEnd: e }, ["work"]);
    else { const cm = commitments.find((x) => x.id === id); if (cm) saveFixed({ ...cm, start: s, end: e }, cm.id); }
  };
  /** Bedtime was in the way of this one: the night moves first, then the time is there. */
  const sleepLater = ({ id, night, t }: Pick<Later, "night" | "t"> & { id: string }) => {
    quiet();
    if (id === "work") { updateProfile({ ...night, workStart: t.start, workEnd: t.end }, ["sleep", "work"]); return; }
    updateProfile(night, ["sleep"]);
    const b = all.find((x) => x.id === id);
    if (b && (b.s !== t.start || b.e !== t.end)) commit(id, t.start, t.end);
  };
  const offer = (id: string | null | undefined, n: DialNote | null, row: boolean) => {
    const b = id && id !== "sleep" ? all.find((x) => x.id === id) : null, l = b ? laterFor(p, all, b, n) : null;
    // a second try that runs into the same night (AM or PM pressed) keeps the first one's way out
    const same = n && "hit" in n && n.hit.id === "sleep" && later?.id === id && later?.row === row ? later : null;
    setLater(l && b ? { ...l, id: b.id, row } : same);
  };
  const onNote = (n: DialNote | null, held: boolean) => { setNote(n && { n, held }); if (held) setLater(null); else offer(sel, n, false); };
  // ---- from a box or a ruler: a booked time goes to the nearest free one, as a block does on the dial, and `why` says so
  const tell = (n: DialNote | null) => { if (n) feel("removed"); setNote(null); setLater(null); setWhy(n && noteText(n, false)); };
  const place = (id: string, which: "start" | "end", v: number, how: How) => {
    const b = all.find((x) => x.id === id);
    if (!b) return;
    // what it already lies over (a meeting during work) is not in its way
    const others = all.filter((x) => x.id !== id && !targetsOf(b).some((t) => overlapOn(x, b, t) > 0));
    const r = placeTime({ start: b.s, end: b.e }, which, v, others, targetsOf(b), { how, keepEnd: true });
    tell(r.note);
    offer(id, r.note, true);
    if (r.t.start !== b.s || r.t.end !== b.e) commit(id, r.t.start, r.t.end);
  };
  /** The night gets longer only up to the nearest thing booked on any day. */
  const placeSleep = (which: "sleep" | "wake", v: number) => {
    const at = p[which], longer = (m: number) => (((which === "sleep" ? at - m : m - at) % 1440) + 1440) % 1440;
    const [next] = all.filter((b) => b.id !== "sleep").map((b) => ({ b, m: which === "sleep" ? b.e : b.s })).sort((x, y) => longer(x.m) - longer(y.m));
    const stop = next && longer(v) < 720 && longer(v) > longer(next.m), to = stop ? next.m % 1440 : v;
    tell(stop ? { kind: "stop", hit: { id: next.b.id, title: next.b.title, days: next.b.days }, at: to } : null);
    if (to !== at) updateProfile({ [which]: to }, ["sleep"]);
  };
  const fix = (pr: Clash) => { const f = fixFor(pr); if (f) { feel("light"); commit(f.id, f.s, f.e); } };

  const free = freeOn(all, [here]);
  // counted as the ring shows it: what runs past midnight stands in this day's own first hours there
  const past = Math.max(0, ...today.filter((b) => !b.wraps).map((b) => b.e - 1440));
  const freeMin = free.reduce((n, f) => n + Math.max(0, Math.min(f.end, 1440) - Math.max(f.start, past)), 0);
  const center = picked
    ? middle(picked.title, picked.s, picked.e)
    : rest || offs.length ? { top: WD_LONG[day], big: offs[0]?.title ?? copy.you.restDay, sub: copy.you.restDayNote }
    : { top: WD_LONG[day], big: fmtDur(freeMin), sub: copy.you.freeFor };
  const addNew = () => {
    // the first free hour from 8:00 on
    const hour = free.map((f) => ({ s: Math.max(8 * 60, Math.ceil(f.start / 15) * 15), end: f.end })).find((f) => f.end - f.s >= 60);
    router.push({ pathname: "/fixed", params: { day: String(day), ...(hour ? { start: String(hour.s), end: String(hour.s + 60) } : {}) } });
  };
  const choose = (id: string | null) => { setOpen(null); quiet(); setSel(id); };
  const pick = (id: string) => { feel("light"); choose(sel === id ? null : id); };
  const goDay = (d: number) => {
    setDay(d); setOpen(null); quiet();
    // keep the picked block when it runs on the new day too
    const b = sel ? all.find((x) => x.id === sel) : null;
    if (!b || !on(b, { d, key: keyOf(d) })) setSel(null);
  };
  const reason = why && (
    <View style={s.why}>
      <Text accessibilityLiveRegion="polite" style={[s.sub, { color: c.onAccentSoft }]}>{why}</Text>
      {later?.row && <LaterBed p={p} night={later.night} onPress={() => sleepLater(later)} />}
    </View>
  );
  const hint = note ? noteText(note.n, note.held) : picked ? (ghosts.length ? copy.you.ghostHint(picked.title) : picked.id === "sleep" ? copy.you.dialHint : copy.you.pickedHint) : copy.you.dialHint;

  return (
    <>
      <View style={s.dayRow} accessibilityRole="tablist">
        {ORDER.map((d) => {
          const isOn = d === day, off = offsOn(d)[0]?.title, isRest = p.restDays.includes(d), bad = clashesOn(all, { d, key: keyOf(d) }).length > 0;
          return (
            <Pressable key={d} accessibilityRole="tab" accessibilityLabel={WD_LONG[d] + (off ? `, ${off}` : isRest ? `, ${copy.you.restDay.toLowerCase()}` : "")} accessibilityState={{ selected: isOn }}
              onPress={() => { if (!isOn) { feel("light"); goDay(d); } }}
              style={[s.dayBtn, { backgroundColor: isOn ? c.primary : "transparent", borderColor: isOn ? c.primary : c.line }]}>
              <Text style={[s.dayLetter, { color: isOn ? c.onPrimary : c.ink }]}>{WD[d].slice(0, 1)}</Text>
              <View style={[s.restDot, { backgroundColor: bad ? c.accent : off || isRest ? (isOn ? c.onPrimary : c.ink3) : "transparent" }]} />
            </Pressable>
          );
        })}
      </View>

      <DayDial width={width} items={[...ghosts, ...items]} selected={sel} onSelect={choose} limitsFor={limitsFor} onCommit={commit} onNote={onNote} movable={(id) => id !== "sleep"} center={center}
        label={copy.you.dialLabel(WD_LONG[day], items.map((it) => `${it.title} ${dialSpan(it.s, it.e)}`).join(", "))} />
      <Text accessibilityLiveRegion="polite" style={[s.hint, { color: note ? c.ink : c.ink2 }, note && s.hintStop]}>{hint}</Text>
      {later && !later.row && <View style={s.later}><LaterBed p={p} night={later.night} onPress={() => sleepLater(later)} /></View>}

      <SettingsCard>
        {offs.map((x) => {
          const on = sel === x.id;
          return (
            <View key={x.id} style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => pick(x.id)} style={s.itemRow}>
                <View style={[s.dot, { borderWidth: 2, borderColor: c.ink3 }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[s.itemTitle, { color: c.ink }]}>{x.title}</Text>
                  <Text style={[s.sub, { color: c.ink2 }]}>{`${fmtSpan(x.start, x.end)} · ${copy.you.restDayNote}`}</Text>
                </View>
              </Pressable>
              {on && (
                <View style={s.panel}>
                  <Text style={[s.sub, { color: c.ink2 }]}>{x.date ? copy.you.onlyOn(fmtDayDate(new Date(x.date + "T12:00").getTime())) : days(x.days)}</Text>
                  <FixedActions id={x.id} onRemove={() => { setSel(null); removeCommitment(x.id); }} />
                </View>
              )}
            </View>
          );
        })}
        {items.map((it, i) => {
          const on = sel === it.id, cm = commitments.find((x) => x.id === it.id);
          return (
            <View key={it.id} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => pick(it.id)} style={s.itemRow}>
                <View style={[s.dot, { backgroundColor: it.color }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={s.titleRow}><Text style={[s.itemTitle, { color: c.ink }]}>{it.title}</Text>{it.id === "sleep" && assumed("sleep")}</View>
                  <Text style={[s.sub, { color: c.ink2 }]}>{it.wraps ? `${fmtClock(it.s)} – ${fmtClock(it.e)}` : fmtSpan(it.s, it.e)}</Text>
                </View>
                <Text style={[s.itemDur, { color: c.ink2 }]}>{fmtDur(span(it.s, it.e))}</Text>
              </Pressable>
              {on && (
                <View style={s.panel}>
                  {it.id === "sleep" ? (
                    <>
                      <TimeField plain label={copy.you.bedtime} value={p.sleep} open={open === "a"} onOpen={() => toggle("a")} settle={(v) => fixSleep(p, "sleep", v)} onChange={(v) => placeSleep("sleep", v)} />
                      <TimeField plain label={copy.you.wakeUp} value={p.wake} open={open === "b"} onOpen={() => toggle("b")} settle={(v) => fixSleep(p, "wake", v)} onChange={(v) => placeSleep("wake", v)} />
                      {reason}
                      <Text style={[s.sub, { color: c.ink2, paddingTop: 6 }]}>{copy.you.everyNight}</Text>
                    </>
                  ) : it.id === "work" ? (
                    <>
                      <TimeField plain label={copy.you.starts} value={p.workStart} open={open === "a"} onOpen={() => toggle("a")} onChange={(v, how) => place("work", "start", v, how)} />
                      <TimeField plain label={copy.you.ends} value={p.workEnd} open={open === "b"} onOpen={() => toggle("b")} onChange={(v, how) => place("work", "end", v, how)} />
                      {reason}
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
                      <TimeField plain label={copy.you.starts} value={cm.start} open={open === "a"} onOpen={() => toggle("a")} onChange={(v, how) => place(cm.id, "start", v, how)} />
                      <TimeField plain label={copy.you.ends} value={cm.end} open={open === "b"} onOpen={() => toggle("b")} onChange={(v, how) => place(cm.id, "end", v, how)} />
                      {reason}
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
                      <FixedActions id={cm.id} onRemove={() => { setSel(null); removeCommitment(cm.id); }} />
                    </>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}
        {pairs.map((pr) => {
          const f = fixFor(pr), night = pr.a.id === "sleep" ? laterNight(p, all, pr.b) : null;
          return (
            <View key={`${pr.a.id}-${pr.b.id}`} style={[s.flag, { borderTopColor: c.line }]}>
              <View style={[s.dot, { backgroundColor: c.accent }]} />
              <Text style={[s.flagTxt, { color: c.onAccentSoft }]}>{copy.you.overlaps(pr.b.title, pr.a.title, fmtDur(pr.minutes))}</Text>
              {night ? <LaterBed p={p} night={night} onPress={() => sleepLater({ id: pr.b.id, night, t: { start: pr.b.s, end: pr.b.e } })} /> : f && (
                <Pressable accessibilityRole="button" hitSlop={6} onPress={() => fix(pr)} style={[s.flagBtn, { borderColor: c.onAccentSoft }]}>
                  <Text style={[s.flagBtnTxt, { color: c.onAccentSoft }]}>{f.s !== all.find((b) => b.id === f.id)?.s ? copy.you.startAt(fmtClock(f.s)) : copy.you.endAt(fmtClock(f.e % 1440))}</Text>
                </Pressable>
              )}
            </View>
          );
        })}
        {items.length === 1 && !offs.length && <Text style={[s.sub, { color: c.ink2, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>{rest ? copy.you.restEmpty : copy.you.noneOn(WD_LONG[day])}</Text>}
        <Pressable accessibilityRole="button" onPress={addNew} style={[s.addFixed, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Plus size={18} color={c.primaryPress} strokeWidth={2.4} /><Text style={[s.addFixedTxt, { color: c.primaryPress }]}>{copy.you.addFixed}</Text>
        </Pressable>
      </SettingsCard>

      <View style={{ height: 22 }} />
      <WeekStrip all={all} keyOf={keyOf} rest={p.restDays} offOn={(d) => offsOn(d)[0]?.title} day={day} selected={sel} colorOf={colorOf} onDay={goDay} />

      <Head>{copy.you.plansTitle}</Head>
      <SettingsCard>
        <SettingRow title="Rest days" sub={copy.you.restSub} tag={assumed("restDays")} stack>
          <DayPills on={p.restDays} label={(d) => WD[d]} toggle={(d) => updateProfile({ restDays: p.restDays.includes(d) ? p.restDays.filter((x) => x !== d) : [...p.restDays, d] }, ["restDays"])} />
        </SettingRow>
        <SettingRow title="Daily limit" tag={assumed("dailyLimit")} stack last>
          <View style={s.limitRow}>
            <Text style={[s.sub, { flex: 1, color: c.ink2 }]}>{copy.you.limitSub}</Text>
            <Stepper label="Daily limit" value={fmtDur(p.dailyLimit)} valueWidth={86} canMinus={p.dailyLimit > 60} canPlus={p.dailyLimit < 600}
              onMinus={() => updateProfile({ dailyLimit: Math.max(60, p.dailyLimit - 30) }, ["dailyLimit"])}
              onPlus={() => updateProfile({ dailyLimit: Math.min(600, p.dailyLimit + 30) }, ["dailyLimit"])} />
          </View>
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
  return (
    <>
      <SettingsCard>
        <ToggleRow title={copy.remind.sessions} sub={copy.remind.sessionsSub} value={prefs.remindSessions}
          onChange={(on) => { if (on) void turnOnReminders("sessions"); else setPref("remindSessions", false); }} />
        <ToggleRow title={copy.remind.checkin} sub={copy.remind.checkinSub} value={prefs.remindCheckin} last
          onChange={(on) => { if (on) void turnOnReminders("checkin"); else setPref("remindCheckin", false); }}>
          <TimeField plain label="Time" value={prefs.checkinAt} open={open} onOpen={() => setOpen(!open)}
            settle={(v) => Math.min(Math.max(v, 17 * 60), 23 * 60 + 30)} onChange={(v) => setPref("checkinAt", v)} />
        </ToggleRow>
      </SettingsCard>
      <Text style={[s.foot, { color: c.ink3 }]}>{copy.remind.quiet}</Text>
    </>
  );
}

export function Focus() {
  return <SettingsCard><FocusSettings /></SettingsCard>;
}

/** HALO: what it has learned, the on-phone AI, and the log of what it changed. */
export function HaloSettings() {
  const { c } = useTheme();
  const learnedN = usePlan((x) => x.learned.length);
  const [timed, setTimed] = useState(() => timedCount(readBook(getDb())));
  const any = learnedN + timed > 0;
  return (
    <>
      <SettingsCard>
        <SettingRow title={copy.you.learned} sub={any ? copy.you.learnedSub(learnedN, timed) : copy.you.learnedNone}>
          {any && (
            <Pressable accessibilityRole="button" onPress={() => { usePlan.getState().forgetLearned(); setTimed(0); }} style={s.forget}>
              <Text style={[s.forgetTxt, { color: c.primaryPress }]}>{copy.you.forget}</Text>
            </Pressable>
          )}
        </SettingRow>
        <Pressable accessibilityRole="button" onPress={() => router.push("/history")}>
          <SettingRow title={copy.history.row} sub={copy.history.rowSub} last><ChevronRight size={18} color={c.ink3} /></SettingRow>
        </Pressable>
      </SettingsCard>
      <Head>{copy.ai.section}</Head>
      <SettingsCard><AiSettings /></SettingsCard>
    </>
  );
}

/** Look and feel: the colour theme, mode, clock, vibrations and sounds. */
export function Look() {
  const { mode, theme, setMode } = useTheme();
  const prefs = usePlan((x) => x.prefs);
  const { setPref } = usePlan.getState();
  return (
    <>
      <SettingsCard>
        <SettingRow title={copy.you.theme} sub={mode === "black" ? copy.you.blackNote : THEMES[theme].note} stack>
          <ThemePicker />
        </SettingRow>
        <SettingRow title="Mode" stack>
          <Segmented label="Mode" value={mode} onChange={(m: Mode) => setMode(m)} options={(["light", "dark", "black"] as const).map((id) => ({ id, label: copy.you.mode[id] }))} />
        </SettingRow>
        <SettingRow title="Clock" sub={prefs.clock === "12h" ? "5:30 PM" : "17:30"} stack last>
          <Segmented label="Clock" value={prefs.clock} onChange={(v) => setPref("clock", v)} options={[{ id: "12h", label: "12-hour" }, { id: "24h", label: "24-hour" }]} />
        </SettingRow>
      </SettingsCard>
      <Head>{copy.you.feelTitle}</Head>
      <SettingsCard>
        <ToggleRow title="Haptics" sub={copy.you.haptics} value={prefs.haptics} onChange={(on) => setPref("haptics", on)} />
        <ToggleRow title="Sounds" sub={copy.you.sounds} value={prefs.sounds} last onChange={(on) => { setPref("sounds", on); if (on) previewSound(); }} />
      </SettingsCard>
    </>
  );
}

export const SECTIONS = {
  fixed: { title: copy.you.dayTitle, Body: FixedTimes },
  calendar: { title: copy.calendar.section, Body: CalendarSettings },
  reminders: { title: copy.remind.section, Body: Reminders },
  focus: { title: copy.focus.settingsTitle, Body: Focus },
  backup: { title: copy.backup.section, Body: BackupSettings },
  halo: { title: "HALO", Body: HaloSettings },
  look: { title: copy.you.lookTitle, Body: Look },
} as const;
export type SectionId = keyof typeof SECTIONS;

const s = StyleSheet.create({
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  foot: { marginTop: 10, paddingHorizontal: 6, fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
  limitRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  days: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  dayPill: { flexGrow: 0, flexShrink: 1, flexBasis: 40, maxWidth: 40, aspectRatio: 1, borderRadius: 20, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  dayTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  addFixed: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingHorizontal: 4 },
  dayRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  dayBtn: { width: 42, height: 52, borderRadius: 21, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 3 },
  dayLetter: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  restDot: { width: 5, height: 5, borderRadius: 3 },
  hintStop: { fontFamily: "PlusJakartaSans_600SemiBold" },
  flag: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  flagTxt: { flex: 1, minWidth: 150, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  flagBtn: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  flagBtnTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  why: { alignItems: "flex-start", gap: 8, paddingTop: 6 },
  later: { alignItems: "center", marginTop: -8, marginBottom: 16 },
  hint: { minHeight: 34, textAlign: "center", fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium", marginTop: 6, marginBottom: 16, paddingHorizontal: 12 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemTitle: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  itemDur: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  panel: { paddingBottom: 12 },
  panelLabel: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", marginTop: 10, marginBottom: 8 },
  actions: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  action: { minHeight: TOUCH, paddingHorizontal: 10, justifyContent: "center" },
  actionTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  addFixedTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  forget: { minHeight: TOUCH, paddingHorizontal: 8, justifyContent: "center" },
  forgetTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
