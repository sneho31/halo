/*
  Calendar pieces shared by the connect sheet, "Can I plan here?", one event's sheet, You › Calendar and Today:
  the list of calendars, an event card, the two choices, the preview of the user's calendar, and the timeline parts.
  They follow the approved prototype (prototype/src/app/Calendar.tsx).
*/
import { router } from "expo-router";
import { CalendarDays, Flag, Repeat } from "lucide-react-native";
import { StyleSheet, Text, View, Pressable } from "react-native";
import * as copy from "../../copy";
import { useShallow } from "zustand/react/shallow";
import { isBusy, pendingEvents, unclearWhy } from "../../calendar/rules";
import type { CalendarInfo, CalEvent, Choice, ShowMode } from "../../calendar/types";
import { addDays, fmtDayDate, fmtDur, fmtRange, fmtTime, isClock12, MIN, sameDay, whole } from "../../engine/time";
import { usePlan } from "../../state/store";
import { Button } from "../Button";
import { mix } from "../color";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";
import { radius, TOUCH } from "../theme";
import { useBetween } from "../today/between";

const F = { m: "PlusJakartaSans_500Medium", s: "PlusJakartaSans_600SemiBold", b: "PlusJakartaSans_700Bold", x: "PlusJakartaSans_800ExtraBold" } as const;

/** "Wed 2 Dec · all day", "Wed 2 – Fri 4 Dec · all day", "Wed 2 Dec · 18:00 – 19:00", "Sat 5 Dec, 22:00 – Sun 6 Dec, 0:30". */
export function eventWhen(e: CalEvent, opts: { bareAllDay?: boolean } = {}): string {
  if (e.allDay) {
    const last = addDays(e.end, -1);   // the end of an all-day event is the start of the day after
    const days = sameDay(e.start, last) ? fmtDayDate(e.start) : `${fmtDayDate(e.start)} – ${fmtDayDate(last)}`;
    return opts.bareAllDay ? days : `${days} · ${copy.calendar.allDay.toLowerCase()}`;
  }
  // an event that ends at midnight still belongs to its own day
  if (sameDay(e.start, e.end - 1)) return `${fmtDayDate(e.start)} · ${fmtRange(e.start, e.end)}`;
  return `${fmtDayDate(e.start)}, ${fmtTime(e.start)} – ${fmtDayDate(e.end)}, ${fmtTime(e.end)}`;
}

/** "45 minutes", "5 hours", "2 hours 30 minutes": for a sentence, where "5 h" reads badly. */
function durWords(min: number): string {
  const m = Math.round(min), h = Math.floor(m / 60), r = m % 60;
  const hs = h ? `${h} hour${h === 1 ? "" : "s"}` : "", rs = r ? `${r} minute${r === 1 ? "" : "s"}` : "";
  return [hs, rs].filter(Boolean).join(" ") || "0 minutes";
}

/** HALO's question about one unclear event: about the user ("Are you going?"), never about HALO. */
export function askLine(e: CalEvent): string {
  const why = unclearWhy(e) ?? "long";
  const a = copy.calendar.ask;
  if (why === "allDay") return a.allDay(e.title || copy.calendar.thisEvent, eventWhen(e, { bareAllDay: true }));
  if (why === "long") return a.long(durWords((e.end - e.start) / MIN));
  return a[why];
}

/** The calendar an event comes from (for its colour and name). */
export function useCalendarOf(e?: CalEvent): CalendarInfo | undefined {
  return usePlan((s) => (e ? s.cal.calendars.find((x) => x.id === e.calId) : undefined));
}

/** What HALO does with the event now: the user's answer, or the default. */
export const choiceOf = (e: CalEvent, choices: Record<string, Choice>): Choice => (isBusy(e, choices) ? "busy" : "free");

/** The user's calendars, each with its colour and an on/off switch. */
export function CalList({ cals, onChange, disabled }: { cals: CalendarInfo[]; onChange: (id: string, on: boolean) => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <View>
      {cals.map((x, i) => (
        <Pressable key={x.id} accessibilityRole="switch" accessibilityLabel={`Plan around ${x.name}`} accessibilityState={{ checked: x.use, disabled: !!disabled }} disabled={disabled}
          onPress={() => { feel("light"); onChange(x.id, !x.use); }}
          style={[p.calRow, i > 0 && { borderTopWidth: 1, borderTopColor: c.line }]}>
          <View style={[p.calDot, { backgroundColor: x.color }]} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[p.calName, { color: c.ink }]}>{x.name}</Text>
            {(x.unreadable || x.shared || x.primary) && <Text numberOfLines={2} style={[p.calNote, { color: c.ink3 }]}>{x.unreadable ? copy.calendar.unreadable : x.shared ? copy.calendar.shared : copy.calendar.primary}</Text>}
          </View>
          <MiniToggle on={x.use} />
        </Pressable>
      ))}
    </View>
  );
}

/** The app's switch, drawn small for a list (the row is what the finger and screen reader use). */
function MiniToggle({ on }: { on: boolean }) {
  const { c } = useTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[p.tg, { backgroundColor: on ? c.primary : c.surfaceSunk, borderColor: on ? c.primary : c.flat ? c.lineStrong : c.line }]}>
      <View style={[p.tgThumb, { backgroundColor: on ? c.onPrimary : c.surface, borderColor: c.line, alignSelf: on ? "flex-end" : "flex-start" }]} />
    </View>
  );
}

/** One event: outlined in its calendar's colour (like the timeline block), title, when, calendar and why HALO asks. */
export function EventCard({ e }: { e: CalEvent }) {
  const { c } = useTheme();
  const cal = useCalendarOf(e);
  const why = unclearWhy(e);
  const color = cal?.color ?? c.primary;
  return (
    <View style={[p.ev, { borderColor: mix(c.line, color, 0.45), backgroundColor: c.surface }]}>
      <Text style={[p.evTitle, { color: c.ink }]}>{e.title || copy.calendar.untitled}</Text>
      <View style={p.evWhen}>
        {e.seriesId && <Repeat size={13} color={c.ink2} />}
        <Text style={[p.evWhenTxt, { color: c.ink2 }]}>{eventWhen(e, { bareAllDay: true })}</Text>
      </View>
      <View style={p.evMeta}>
        {cal && <View style={p.evCal}><View style={[p.evCalDot, { backgroundColor: color }]} /><Text style={[p.evCalTxt, { color: c.ink2 }]}>{cal.name}</Text></View>}
        {e.seriesId && <View style={[p.tag, { backgroundColor: c.bg, borderColor: c.line }]}><Text style={[p.tagTxt, { color: c.ink2 }]}>{copy.calendar.repeats}</Text></View>}
        {(why ?? (e.allDay ? "allDay" : null)) && <View style={[p.tag, { backgroundColor: c.bg, borderColor: c.line }]}><Text style={[p.tagTxt, { color: c.ink2 }]}>{copy.calendar.tag[why ?? "allDay"]}</Text></View>}
      </View>
    </View>
  );
}

/** The two answers about one event, worded for its kind: "I'm going" / "Not going", "Busy all day" / "Just a reminder". */
export function ChoiceCards({ e, value, onChange }: { e: CalEvent; value?: Choice; onChange: (v: Choice) => void }) {
  const k = copy.calendar;
  const why = unclearWhy(e) ?? "other";
  const repeat = !!e.seriesId;
  const multi = e.allDay && !sameDay(e.start, addDays(e.end, -1));
  const when = e.allDay ? (multi ? k.thoseDays : k.thatDay) : sameDay(e.start, e.end - 1) ? fmtRange(e.start, e.end) : eventWhen(e);
  const busySub = why === "focus" ? k.focusBusySub(repeat) : k.busySub(when, repeat);
  const openSub = why === "allDay" && !repeat ? k.allDayOpenSub : why === "focus" ? k.focusOpenSub(repeat) : k.openSub(repeat);
  const opts: { id: Choice; title: string; sub: string }[] = [
    { id: "busy", title: k.busy[why], sub: busySub },
    { id: "free", title: k.open[why], sub: openSub },
  ];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.calendar.askTitle} style={{ gap: 8 }}>
      {opts.map((o) => <RadioCard key={o.id} on={value === o.id} title={o.title} sub={o.sub} onPress={() => onChange(o.id)} />)}
    </View>
  );
}

/** A choice card with a round radio: the same look as the ways to make a task fit. */
export function RadioCard({ on, title, sub, tag, onPress }: { on: boolean; title: string; sub: string; tag?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${title}. ${sub}`} onPress={() => { feel("light"); onPress(); }}
      style={[p.option, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : c.surface }]}>
      <View style={[p.radio, { borderColor: on ? c.primary : c.lineStrong }]}>{on && <View style={[p.radioDot, { backgroundColor: c.primary }]} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={p.optHead}>
          <Text style={[p.optTitle, { color: c.ink }]}>{title}</Text>
          {tag && <View style={[p.rec, { backgroundColor: c.accentSoft }]}><Text style={[p.recTxt, { color: c.onAccentSoft }]}>{tag}</Text></View>}
        </View>
        <Text style={[p.optSub, { color: c.ink2 }]}>{sub}</Text>
      </View>
    </Pressable>
  );
}

/** A small "your calendar" day, showing what each choice would add. */
export function CalPreview({ show, day }: { show: ShowMode; day: number }) {
  const { c } = useTheme();
  const own = "#2E9E6A";
  return (
    <View accessible accessibilityLabel="Preview of your calendar" style={[p.prev, { borderColor: c.line, backgroundColor: c.surface }]}>
      <View style={p.prevHead}><Text style={[p.prevDay, { color: c.ink }]}>{fmtDayDate(day)}</Text><Text style={[p.prevSmall, { color: c.ink3 }]}>{copy.calendar.previewDay}</Text></View>
      <View style={[p.prevAllDay, { borderBottomColor: c.line }]}>
        {show !== "off"
          ? <View style={[p.prevDue, { backgroundColor: c.primary }]}><Flag size={11} color={c.onPrimary} /><Text style={[p.prevEvTxt, { color: c.onPrimary }]}>{copy.calendar.previewDue}</Text></View>
          : <Text style={[p.prevSmall, { color: c.ink3 }]}>{copy.calendar.previewNone}</Text>}
      </View>
      <View style={p.prevGrid}>
        {[17, 18, 19, 20].map((h, i) => (
          <View key={h} style={[p.prevHour, i > 0 && { borderTopWidth: 1, borderTopColor: c.line }]}>
            <Text style={[p.prevHourTxt, { color: c.ink3 }]}>{fmtTime(new Date(day).setHours(h, 0, 0, 0))}</Text>
          </View>
        ))}
        <View style={[p.prevEv, { top: "25%", height: "25%", backgroundColor: mix(c.surface, own, 0.18), borderLeftColor: own }]}>
          <Text numberOfLines={1} style={[p.prevEvTxt, { color: mix(own, c.ink, 0.3) }]}>{copy.calendar.previewMine} · {fmtTime(new Date(day).setHours(18, 0, 0, 0))}</Text>
        </View>
        {show === "sessions" && (
          <View style={[p.prevEv, { top: "56%", height: "37%", backgroundColor: c.primarySoft, borderLeftColor: c.primary }]}>
            <Text numberOfLines={1} style={[p.prevEvTxt, { color: c.onPrimarySoft }]}>{copy.calendar.previewHalo} · {fmtTime(new Date(day).setHours(19, 15, 0, 0))}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/**
  A calendar event in the timeline: an outline in the calendar's colour (free time is a dashed outline, so solid
  reads as busy), one line like a fixed time. Tap to change what HALO does with it.
*/
export function CalBlock({ id, title, start, end, compact }: { id: string; title: string; start: number; end: number; compact?: boolean }) {
  const { c } = useTheme();
  const e = usePlan((s) => s.calEvents.find((x) => x.id === id));
  const cal = useCalendarOf(e);
  const color = cal?.color ?? c.typeFixed;
  // the time never breaks across lines: a long title wraps instead
  const when = `${fmtRange(start, end)}${compact && !isClock12() ? ` · ${fmtDur((end - start) / MIN)}` : ""}`;
  const between = useBetween(title, when);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${fmtRange(start, end)}, ${cal?.name ?? copy.calendar.section}. ${copy.calendar.keptFree}.`}
      onPress={() => router.push({ pathname: "/calendar/event/[id]", params: { id } })}
      style={({ pressed }) => [p.block, { borderColor: mix(c.line, color, 0.45) }, pressed && { backgroundColor: mix(c.bg, color, 0.08) }]}>
      <CalendarDays size={15} color={mix(color, c.ink, 0.25)} strokeWidth={2} />
      <Text numberOfLines={2} style={[p.blockTxt, { color: c.ink2 }]}>
        <Text style={{ fontFamily: F.b }}>{title}</Text>{between}{whole(when)}
      </Text>
    </Pressable>
  );
}

/** The colour of a calendar event's dot on the rail. */
export function useEventColor(id: string): string | undefined {
  return usePlan((s) => {
    const e = s.calEvents.find((x) => x.id === id);
    return e && s.cal.calendars.find((x) => x.id === e.calId)?.color;
  });
}

/** Above a day's timeline: all-day events, and events HALO may plan over (so the user still sees them). */
export function CalStrip({ items }: { items: { event: CalEvent; busy: boolean }[] }) {
  const { c } = useTheme();
  const cals = usePlan((s) => s.cal.calendars);
  if (!items.length) return null;
  return (
    <View style={{ gap: 6, marginTop: 14 }}>
      {items.map(({ event: e, busy }) => {
        const color = cals.find((x) => x.id === e.calId)?.color ?? c.typeFixed;
        return (
          <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${e.title || copy.calendar.untitled}, ${e.allDay ? copy.calendar.allDay : fmtRange(e.start, e.end)}. ${busy ? copy.calendar.keptFree : copy.calendar.canPlan}.`}
            onPress={() => router.push({ pathname: "/calendar/event/[id]", params: { id: e.id } })}
            style={[p.chip, busy ? { borderStyle: "solid", borderColor: mix(c.line, color, 0.45) } : { borderStyle: "dashed", borderColor: mix(c.line, color, 0.45) }]}>
            <View style={[p.chipDot, { backgroundColor: color }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={p.chipTop}>
                <Text numberOfLines={1} style={[p.chipTitle, { color: c.ink }]}>{e.title || copy.calendar.untitled}</Text>
                <Text style={[p.chipTime, { color: c.ink2 }]}>{e.allDay ? copy.calendar.allDay : fmtRange(e.start, e.end)}</Text>
              </View>
              <Text style={[p.chipSub, { color: c.ink3 }]}>{busy ? copy.calendar.keptFree : copy.calendar.canPlan}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Today's cards: events waiting for an answer, or a calendar that needs the user to sign in again. */
export function CalendarCards() {
  const { c } = useTheme();
  const { n, signIn } = usePlan(useShallow((s) => ({
    n: s.cal.connected ? pendingEvents(s.calEvents, s.cal, s.calChoices, s.calLater, s.now).length : 0,
    signIn: s.cal.connected && s.cal.status === "signIn",
  })));
  if (!n && !signIn) return null;
  const card = [p.card, { backgroundColor: c.surfaceTint }, c.flat && { borderWidth: 1, borderColor: c.line }];
  return (
    <View style={{ gap: 10 }}>
      {signIn && (
        <View style={card}>
          <View style={{ flex: 1 }}>
            <Text style={[p.cardTitle, { color: c.ink }]}>{copy.calendar.signInCard}</Text>
            <Text style={[p.cardSub, { color: c.ink2 }]}>{copy.calendar.signInSub}</Text>
          </View>
          <SignInButton />
        </View>
      )}
      {n > 0 && (
        <View style={card}>
          <View style={{ flex: 1 }}>
            <Text style={[p.cardTitle, { color: c.ink }]}>{copy.calendar.card(n)}</Text>
            <Text style={[p.cardSub, { color: c.ink2 }]}>{copy.calendar.cardSub(n)}</Text>
          </View>
          <Button onPress={() => router.push("/calendar/ask")}>{copy.calendar.choose}</Button>
        </View>
      )}
    </View>
  );
}

/** Sign in again (access ran out or was taken back); the error, if any, is said by HALO. */
export function SignInButton({ kind = "fill" }: { kind?: "fill" | "tonal" }) {
  const syncing = usePlan((s) => s.calSyncing);
  return <Button kind={kind} disabled={syncing} onPress={() => { void signInAgain(); }}>{syncing ? copy.calendar.syncing : copy.calendar.signIn}</Button>;
}

export async function signInAgain(): Promise<void> {
  const st = usePlan.getState();
  const err = await st.calReconnect();
  if (err && err !== "cancelled") st.say({ text: copy.calendar.err[err in copy.calendar.err ? (err as keyof typeof copy.calendar.err) : "other"], state: "explaining", kind: "system" });
}

const p = StyleSheet.create({
  calRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 6 },
  calDot: { width: 12, height: 12, borderRadius: 4 },
  calName: { fontSize: 14.5, lineHeight: 19, fontFamily: F.s },
  calNote: { fontSize: 12.5, lineHeight: 16, fontFamily: F.m },
  tg: { width: 46, height: 28, borderRadius: radius.full, borderWidth: 1, padding: 3, justifyContent: "center" },
  tgThumb: { width: 20, height: 20, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  ev: { marginBottom: 4, paddingVertical: 12, paddingHorizontal: 16, borderRadius: radius.md, borderWidth: 1.5 },
  evTitle: { fontSize: 16, lineHeight: 21, fontFamily: F.b },
  evWhen: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  evWhenTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 18, fontFamily: F.m, fontVariant: ["tabular-nums"] },
  evMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 8 },
  evCal: { flexDirection: "row", alignItems: "center", gap: 6 },
  evCalDot: { width: 9, height: 9, borderRadius: 3 },
  evCalTxt: { fontSize: 12.5, fontFamily: F.s },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, borderWidth: 1 },
  tagTxt: { fontSize: 11.5, fontFamily: F.b },
  option: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1.5 },
  radio: { width: 20, height: 20, marginTop: 1, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  optTitle: { fontSize: 15, lineHeight: 20, fontFamily: F.b },
  optSub: { fontSize: 13.5, lineHeight: 19, fontFamily: F.m },
  rec: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99 },
  recTxt: { fontSize: 11, fontFamily: F.b },
  prev: { marginTop: 14, borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  prevHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
  prevDay: { fontSize: 13.5, fontFamily: F.b },
  prevSmall: { fontSize: 12, fontFamily: F.m },
  prevAllDay: { minHeight: 30, paddingLeft: 52, paddingRight: 12, paddingBottom: 6, justifyContent: "center", alignItems: "flex-start", borderBottomWidth: 1 },
  prevDue: { flexDirection: "row", alignItems: "center", gap: 5, height: 22, paddingHorizontal: 8, borderRadius: 6 },
  prevGrid: { height: 128 },
  prevHour: { height: "25%" },
  prevHourTxt: { position: "absolute", left: 10, top: 4, fontSize: 11, fontFamily: F.s, fontVariant: ["tabular-nums"] },
  prevEv: { position: "absolute", left: 52, right: 10, paddingHorizontal: 8, paddingTop: 5, borderRadius: 6, borderLeftWidth: 3, overflow: "hidden" },
  prevEvTxt: { fontSize: 12, lineHeight: 15, fontFamily: F.b },
  block: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5 },
  blockTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 18, fontFamily: F.s, fontVariant: ["tabular-nums"] },
  chip: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: TOUCH, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1.5 },
  chipDot: { width: 10, height: 10, borderRadius: 3 },
  chipTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  chipTitle: { flex: 1, fontSize: 13.5, lineHeight: 18, fontFamily: F.b },
  chipTime: { fontSize: 12, fontFamily: F.s, fontVariant: ["tabular-nums"] },
  chipSub: { fontSize: 12, lineHeight: 16, fontFamily: F.m },
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 20 },
  cardTitle: { fontSize: 16, lineHeight: 22, fontFamily: F.b },
  cardSub: { fontSize: 13.5, lineHeight: 19, fontFamily: F.m },
});
