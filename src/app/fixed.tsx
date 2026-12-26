import { router, useLocalSearchParams } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { useId, useRef, useState, type ComponentRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { bookings, clashesOf, daysOn, freeOn, isWholeDay, laterNight, occupancy, overlapOn, partOn, upcoming, type Booking, type Target } from "../engine/dayClash";
import { addDays, dayKey, fmtClock, fmtDayDate, startOfDay, WD, WD_LONG } from "../engine/time";
import type { Profile } from "../engine/types";
import { usePlan } from "../state/store";
import { newCommitmentId } from "../state/service";
import { mix } from "../ui/color";
import { DayDial, type DialBlock } from "../ui/dial/DayDial";
import type { DialNote } from "../ui/dial/geometry";
import { clockSpan, days as dayNames, middle, noteText, shortDay } from "../ui/dial/notes";
import { feel } from "../ui/feel";
import { PageBar } from "../ui/Header";
import { Button } from "../ui/Button";
import { KeyboardScroll } from "../ui/KeyboardScroll";
import { LaterBed, laterFor, type Later } from "../ui/LaterBed";
import { Segmented } from "../ui/Segmented";
import { useTheme } from "../ui/ThemeProvider";
import { MAX_SCALE, TimeInput, useAfterTyping, type TimeInputHandle } from "../ui/TimeInput";
import { placeTime } from "../ui/placeTime";
import { TimeScrubber } from "../ui/TimeScrubber";
import { nearestFree, type How, type Span } from "../ui/timeText";
import { radius, TOUCH } from "../ui/theme";

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const weekdayOf = (key: string) => new Date(key + "T12:00").getDay();

/*
  Add or change a fixed time by hand, on one page without scrolling: what, which days (or one date), and when, on a dial
  of its own, on a ruler, or typed. The three always show the same time, also while a finger is still dragging.

  Everything already booked on the picked days shows on the dial in grey, with its name. Nothing may overlap, and nothing
  is refused for it either: a time that lands on grey goes to the nearest free time, and the line under the dial says what
  was there. A time belongs to the day it starts on and may run past midnight; when only bedtime is in its way, bedtime
  can move with one tap. Only a day that is busy at this time can't be picked (its chip is dashed and says why). Old data
  that already overlaps can't be saved until moved.
*/
export default function FixedTime() {
  const p = usePlan((x) => x.profile);
  return p && <Form p={p} />;
}

type Side = "start" | "end";

function Form({ p }: { p: Profile }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const half = { minWidth: 130 * Math.min(fontScale, MAX_SCALE) };   // From and To go under each other with large text
  // from the Your day dial: the day shown and its first free hour. From HALO's question about work: its name
  const { id, day, start: start0, end: end0, title: title0 } = useLocalSearchParams<{ id?: string; day?: string; start?: string; end?: string; title?: string }>();
  const { commitments, now } = usePlan(useShallow((x) => ({ commitments: x.commitments, now: x.now })));
  const old = commitments.find((x) => x.id === id);
  const [title, setTitle] = useState(old?.title ?? title0 ?? "");
  const [repeat, setRepeat] = useState<"weekly" | "once">(old?.date ? "once" : "weekly");
  const [days, setDays] = useState<number[]>(old?.days.length ? old.days : day != null ? [Number(day)] : []);
  const [date, setDate] = useState<string>(old?.date ?? dayKey(now));
  const [time, setTime] = useState<Span>({ start: old?.start ?? (start0 != null ? Number(start0) : 18 * 60), end: old?.end ?? (end0 != null ? Number(end0) : 19 * 60) });
  /** where it would go, while a finger is on the ring or the ruler */
  const [live, setLive] = useState<{ t: Span; ruler: boolean } | null>(null);
  const [side, setSide] = useState<Side>("start");   // whose ruler it is
  const name = useRef<ComponentRef<typeof TextInput>>(null), to = useRef<TimeInputHandle>(null);
  const whatId = useId(), fromId = useId(), toId = useId();
  const [line, setLine] = useState<string | null>(null);
  /** a busy day the user tried to add: offer to find a time that fits it too */
  const [want, setWant] = useState<number | null>(null);
  /** the time runs into the night: offer a later one */
  const [later, setLater] = useState<Later | null>(null);

  const { start, end } = time, len = end - start, shown = live?.t ?? time;
  const others = bookings(p, upcoming(commitments, now).filter((x) => x.id !== old?.id), { sleep: copy.you.sleepTitle, work: copy.you.workTitle });
  const dates = Array.from({ length: 14 }, (_, i) => addDays(startOfDay(now), i));
  const targets: Target[] = repeat === "weekly" ? days.map((d) => ({ d })) : [{ d: weekdayOf(date), key: date }];
  const me: Booking = { id: old?.id ?? "draft", title: title.trim() || copy.fixed.newName, days: repeat === "weekly" ? days : [weekdayOf(date)], date: repeat === "once" ? date : undefined, s: start, e: end, wraps: false };
  const whole = isWholeDay(time);   // a day off is never in the way of anything
  const clashes = targets.length && !whole ? clashesOf(me, others) : [];
  /** what a day (or date) already has at this time, if anything */
  const busyOn = (t: Target) => (whole ? null : others.find((b) => overlapOn(b, me, t) > 0) ?? null);

  const reset = () => { setLine(null); setWant(null); setLater(null); };
  const sleepLater = ({ night, t }: Later) => { usePlan.getState().updateProfile(night, ["sleep"]); reset(); setTime(t); };
  const toggleDay = (d: number) => {
    if (days.includes(d)) { feel("light"); reset(); setDays(days.filter((x) => x !== d)); return; }
    const hit = busyOn({ d });
    if (hit) { feel("removed"); reset(); setWant(d); setLine(copy.fixed.busyDay(shortDay(d), hit.title, clockSpan(hit.s, hit.e))); return; }
    feel("light"); reset(); setDays([...days, d]);
  };
  const pickDate = (key: string) => {
    const t = { d: weekdayOf(key), key }, hit = busyOn(t);
    if (hit) { feel("removed"); reset(); setLine(copy.fixed.busyDay(fmtDayDate(new Date(key + "T12:00").getTime()), hit.title, clockSpan(hit.s, hit.e)) + ` ${copy.fixed.moveToPick}`); return; }
    feel("light"); reset(); setDate(key);
  };
  const fitToo = (d: number) => {
    const t = nearestFree(freeOn(others, [...targets, { d }]), start, len);
    if (!t) { feel("removed"); setWant(null); setLine(copy.fixed.noFit(shortDay(d))); return; }
    feel("light"); setTime(t); setDays([...days, d]); setWant(null);
    setLine(copy.fixed.movedToFit(fmtClock(t.start), dayNames([...days, d])));
  };
  const nextFree = () => {
    const t = nearestFree(freeOn(others, targets), start, len);
    if (!t) { feel("removed"); setLine(copy.you.noRoom); return; }
    feel("light"); reset(); setTime(t);
  };

  // ---- a new From or To, typed or from the ruler
  const place = (which: Side, v: number, how: How = "dragged") => placeTime(time, which, v, others, targets, { how });
  /** The line that says what is in the way; once the finger is off, a way out when that is only bedtime. A second try that runs into the same night (AM or PM pressed) keeps the first one's way out. */
  const say = (n: DialNote | null, held: boolean) => {
    setLine(n && noteText(n, held));
    setLater((was) => (held ? null : laterFor(p, others, me, n) ?? (n && "hit" in n && n.hit.id === "sleep" ? was : null)));
  };
  const bumped = useRef("");
  /** The same for the ruler and typed times, with one bump each time it runs into something. */
  const tell = (n: DialNote | null, held: boolean) => {
    const key = n ? n.kind + ("hit" in n ? n.hit.id : "") : "";
    if (key && key !== bumped.current) feel("removed");
    bumped.current = held ? key : "";
    say(n, held);
  };
  /** Take it in. False when HALO had to change it: Save waits then, so nothing they haven't seen is saved. */
  const take = (which: Side, v: number, how?: How) => {
    const r = place(which, v, how);
    setTime(r.t); setLive(null); setWant(null); tell(r.note, false);
    return !r.note;
  };

  const named = title.trim().length > 0, dayed = repeat === "once" || days.length > 0;
  const ok = named && dayed && end > start && clashes.length === 0;
  const save = useAfterTyping(() => {
    if (!named) { feel("light"); name.current?.focus(); return; }   // too early: go to what is missing
    if (!ok) { feel("removed"); return; }
    const saved = usePlan.getState().saveFixed({ id: old?.id ?? newCommitmentId(), title: title.trim(), days: repeat === "weekly" ? [...days].sort((a, b) => a - b) : [], ...(repeat === "once" ? { date } : {}), start, end }, old?.id);
    if (saved) router.back();
  });

  // the dial: everything booked on the picked days in grey, and the time being set on top
  const grey = mix(c.lineStrong, c.surfaceSunk, 0.5);
  const booked: DialBlock[] = others.flatMap((b) => {
    const part = partOn(b, targets);
    return part ? [{
      id: `booked-${b.id}`, title: b.title, ...part, wraps: b.wraps, color: grey, fg: c.ink2, locked: true,
      label: targets.length > 1 || part.e !== b.e ? `${b.title} · ${dayNames(daysOn(b, targets))}` : b.title,
    }] : [];
  });
  const mine: DialBlock = { id: "draft", title: me.title, s: shown.start, e: shown.end, wraps: false, color: clashes.length ? c.accent : c.primary, fg: clashes.length ? c.onAccent : c.onPrimary };
  const when = repeat === "weekly" ? (days.length ? dayNames(days) : copy.fixed.pickDay) : fmtDayDate(new Date(date + "T12:00").getTime());
  const cta = !named ? copy.fixed.nameToSave : !dayed ? copy.fixed.pickDay : clashes.length ? copy.fixed.moveToSave : copy.fixed.save;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PageBar title={old ? copy.fixed.edit : copy.fixed.add} right={old && (
        <Pressable accessibilityRole="button" accessibilityLabel={copy.fixed.remove} onPress={() => { usePlan.getState().removeCommitment(old.id); router.back(); }} style={s.remove}>
          <Trash2 size={20} color={c.ink2} />
        </Pressable>
      )} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <KeyboardScroll contentContainerStyle={s.wrap}>
          <Pressable accessible={false} focusable={false} onPress={() => name.current?.focus()} style={[s.what, { borderColor: c.lineStrong, backgroundColor: c.surface }]}>
            <Text nativeID={whatId} style={[s.caption, { color: c.ink2 }]}>{copy.fixed.what}</Text>
            <TextInput ref={name} value={title} onChangeText={setTitle} placeholder={copy.fixed.placeholder} placeholderTextColor={c.ink3} accessibilityLabelledBy={whatId}
              accessibilityLabel={Platform.OS === "ios" ? copy.fixed.what : undefined} returnKeyType="done"
              style={[s.name, { color: c.ink }, Platform.OS === "web" && ({ outlineStyle: "none" } as object)]} />
          </Pressable>

          <Segmented label={copy.fixed.when} value={repeat} onChange={(v) => { reset(); setRepeat(v); }} options={[{ id: "weekly", label: copy.fixed.weekly }, { id: "once", label: copy.fixed.once }]} />
          {repeat === "weekly" ? (
            <View style={s.days}>
              {ORDER.map((d) => {
                const isOn = days.includes(d), busy = !isOn && !!busyOn({ d }), bad = isOn && clashes.some((x) => x.at.includes(d));
                return (
                  <Pressable key={d} hitSlop={{ top: 3, bottom: 3, left: 2, right: 2 }} accessibilityRole="button" accessibilityLabel={WD_LONG[d] + (busy ? ", busy at this time" : "")} accessibilityState={{ selected: isOn }} onPress={() => toggleDay(d)}
                    style={[s.dayPill, {
                      borderColor: want === d ? c.accent : isOn ? c.primary : busy ? c.lineStrong : c.line,
                      borderStyle: busy ? "dashed" : "solid",
                      backgroundColor: isOn ? c.primary : c.surface,
                    }]}>
                    <Text style={[s.dayTxt, { color: isOn ? c.onPrimary : busy ? c.ink3 : c.ink }]}>{WD[d].slice(0, 2)}</Text>
                    <View style={[s.dayDot, { backgroundColor: bad ? c.accent : "transparent" }]} />
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.datesRow} contentContainerStyle={s.dates}>
              {dates.map((d) => {
                const key = dayKey(d), isOn = key === date, busy = !isOn && !!busyOn({ d: weekdayOf(key), key });
                return (
                  <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: isOn }} onPress={() => pickDate(key)}
                    style={[s.date, { backgroundColor: isOn ? c.primary : busy ? "transparent" : c.surfaceSunk }, busy && { borderWidth: 1.5, borderStyle: "dashed", borderColor: c.lineStrong }]}>
                    <Text style={[s.dateName, { color: isOn ? c.onPrimary : busy ? c.ink3 : c.ink2 }]}>{d === startOfDay(now) ? "Today" : WD[new Date(d).getDay()]}</Text>
                    <Text style={[s.dateNum, { color: isOn ? c.onPrimary : busy ? c.ink3 : c.ink }]}>{new Date(d).getDate()}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View style={s.dial}>
            <DayDial width={width} items={[...booked, mine]} selected="draft" onSelect={() => {}} sleepId={null} movable={(x) => x === "draft"}
              limitsFor={() => ({ occ: occupancy(others, targets, null), min: 15, max: 1440 })}
              onCommit={(_, s0, e0) => { setTime({ start: s0, end: e0 }); setWant(null); }}
              onMove={(t) => setLive(t && { t, ruler: false })} onNote={say}
              center={middle(when, shown.start, shown.end)}
              label={copy.fixed.dialLabel(booked.map((b) => `${b.title} ${clockSpan(b.s, b.e)}`).join(", "))} />
          </View>
          <View style={s.says}>
            <Text accessibilityLiveRegion="polite" style={[s.line, { color: line ? c.onAccentSoft : c.ink2 }, line != null && s.lineOn]}>{line ?? copy.fixed.dialHint}</Text>
            {want != null && !days.includes(want) && (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => fitToo(want)}>
                <Text style={[s.cardBtn, { color: c.onAccentSoft, borderColor: c.onAccentSoft }]}>{copy.fixed.fitsToo(shortDay(want))}</Text>
              </Pressable>
            )}
            {later && <LaterBed p={p} night={later.night} onPress={() => sleepLater(later)} />}
          </View>
          {clashes.map((x) => {
            const night = x.a.id === "sleep" ? laterNight(p, others, me) : null;
            return (
              <View key={x.a.id} style={[s.card, { backgroundColor: c.accentSoft }]}>
                <Text style={[s.cardTxt, { color: c.onAccentSoft }]}>{copy.fixed.clashCard(x.a.title, dayNames(x.days), clockSpan(x.a.s, x.a.e))}</Text>
                {night && <LaterBed p={p} night={night} onPress={() => sleepLater({ night, t: time })} />}
                <Pressable accessibilityRole="button" hitSlop={6} onPress={nextFree}>
                  <Text style={[s.cardBtn, { color: c.onAccentSoft, borderColor: c.onAccentSoft }]}>{copy.fixed.nextFree}</Text>
                </Pressable>
              </View>
            );
          })}

          <View style={s.times}>
            <View style={[s.time, half]}>
              <TimeInput large label={copy.fixed.from} labelId={fromId} value={shown.start} active={side === "start"} onActive={() => setSide("start")} onTime={(v, how) => take("start", v, how)} onNext={() => to.current?.focus()} />
            </View>
            <View style={[s.time, half]}>
              <TimeInput ref={to} large label={copy.fixed.to} labelId={toId} value={shown.end} active={side === "end"} onActive={() => setSide("end")} onTime={(v, how) => take("end", v, how)} />
            </View>
          </View>
          {/* one ruler, for the time picked above it. While it is dragged it stays with the finger; the boxes and the dial show where that ends up */}
          <TimeScrubber compact label={copy.time.ruler(side === "start" ? copy.fixed.from : copy.fixed.to)} ground={c.bg} value={(live && !live.ruler ? live.t : time)[side]}
            onMove={(v) => { const r = place(side, v); setLive({ t: r.t, ruler: true }); tell(r.note, true); }}
            onChange={(v) => { Keyboard.dismiss(); take(side, v); }} />
        </KeyboardScroll>
        <View style={[s.foot, { borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Button size="lg" disabled={named && !ok} waiting={!named} onPress={save}>{cta}</Button>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  // all of it, down to the ruler's hours, just fits a 780 dp phone with Android's three buttons
  wrap: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 4, gap: 8 },
  what: { borderRadius: radius.md + 2, borderWidth: 1.5, paddingHorizontal: 14, paddingTop: 6 },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  name: { minHeight: 32, padding: 0, paddingBottom: 4, fontSize: 16, fontFamily: "PlusJakartaSans_700Bold" },
  days: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  dayPill: { flexGrow: 0, flexShrink: 1, flexBasis: 42, maxWidth: 42, aspectRatio: 1, borderRadius: 21, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  dayTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  dayDot: { position: "absolute", bottom: 5, width: 4, height: 4, borderRadius: 2 },
  datesRow: { flexGrow: 0, marginHorizontal: -20 },
  dates: { gap: 6, paddingHorizontal: 20 },
  date: { minWidth: 54, paddingHorizontal: 6, paddingVertical: 5, alignItems: "center", borderRadius: 16 },
  dateName: { fontSize: 12, fontFamily: "PlusJakartaSans_700Bold" },
  dateNum: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
  dial: { marginHorizontal: -20 },
  says: { minHeight: 38, alignItems: "center", justifyContent: "center", gap: 6, marginTop: -8 },   // two lines, so nothing under it moves
  line: { textAlign: "center", fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium", paddingHorizontal: 8 },
  lineOn: { fontFamily: "PlusJakartaSans_600SemiBold" },
  card: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, padding: 12, borderRadius: 14 },
  cardTxt: { flex: 1, minWidth: 160, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  cardBtn: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", overflow: "hidden" },
  times: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  time: { flex: 1 },
  remove: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  foot: { paddingHorizontal: 20, paddingTop: 8, borderTopWidth: 1 },
});
