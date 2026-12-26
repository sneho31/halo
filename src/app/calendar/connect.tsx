import { router } from "expo-router";
import { ArrowLeft, CalendarCheck, CalendarPlus, Check, CloudCheck, ShieldCheck } from "lucide-react-native";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as copy from "../../copy";
import type { CalErrorCode } from "../../calendar/source";
import type { ShowMode } from "../../calendar/types";
import { addDays, MONTHS } from "../../engine/time";
import { Halo } from "../../mascot/Halo";
import { appNow } from "../../state/clock";
import { usePlan } from "../../state/store";
import { Button } from "../../ui/Button";
import { CalList, CalPreview, RadioCard } from "../../ui/calendar/parts";
import { CloseSheet } from "../../ui/Header";
import { sheetTop } from "../../ui/reach";
import { Steps } from "../../ui/Steps";
import { TallTitle } from "../../ui/TallTitle";
import { useTheme } from "../../ui/ThemeProvider";
import { radius } from "../../ui/theme";

type IconT = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
const MODES: ShowMode[] = ["off", "deadlines", "sessions"];

/**
 * Connect a calendar in three steps: what it does (and Google's sign-in), which calendars to plan around,
 * and whether to show the plan on the calendar. Nothing is saved until "Connect"; closing the sheet signs out again.
 */
export default function Connect() {
  const { c } = useTheme();
  const draft = usePlan((s) => s.calDraft);
  const [step, setStep] = useState(draft ? 1 : 0);
  const [busy, setBusy] = useState<"google" | "demo" | "connect" | null>(null);
  const [err, setErr] = useState<CalErrorCode | null>(null);
  const [use, setUse] = useState<Record<string, boolean>>({});
  const [show, setShow] = useState<ShowMode>("deadlines");
  const today = useMemo(() => appNow(), []);

  // leaving before "Connect" forgets the sign-in
  useEffect(() => () => usePlan.getState().calCancel(), []);

  const cals = (draft?.calendars ?? []).map((x) => ({ ...x, use: use[x.id] ?? x.use }));
  const anyOn = cals.some((x) => x.use);
  const canWrite = draft?.canWrite ?? true;

  const start = async (demo: boolean) => {
    setErr(null);
    setBusy(demo ? "demo" : "google");
    const e = await usePlan.getState().calStart(demo);
    setBusy(null);
    if (!e) { setUse({}); setStep(1); }
    else if (e !== "cancelled") setErr(e);   // closing Google's screen is not an error: nothing is said
  };
  const connect = async () => {
    setErr(null);
    setBusy("connect");
    const r = await usePlan.getState().calConnect(Object.fromEntries(cals.map((x) => [x.id, x.use])), canWrite ? show : "off");
    setBusy(null);
    if ("error" in r) { setErr(r.error); return; }
    if (r.ask > 0) router.replace("/calendar/ask");
    else router.back();
  };

  const errText = err && err !== "cancelled" ? copy.calendar.err[(err in copy.calendar.err ? err : "other") as keyof typeof copy.calendar.err] : null;
  // the demo calendar: always in the web preview and development, and on a phone where Google can't be used
  const demoOk = Platform.OS === "web" || __DEV__ || err === "notSetUp" || err === "noPlay";
  const above = sheetTop(useWindowDimensions().height, useSafeAreaInsets().top) + GAP;

  /** HALO and the calendar, linked. */
  const hero = (
    <View style={s.hero} importantForAccessibility="no-hide-descendants">
      <View style={[s.tile, { backgroundColor: c.primarySoft }, !c.flat && s.shadow]}><Halo state="happy" size={46} /></View>
      <View style={s.link}>{[0.35, 0.6, 0.9].map((o) => <View key={o} style={[s.linkDot, { backgroundColor: c.primary, opacity: o }]} />)}</View>
      <View style={[s.tile, s.calTile, { backgroundColor: c.surface, borderColor: c.line }, !c.flat && s.shadow]}>
        <View style={[s.month, { backgroundColor: c.primary }]}><Text style={[s.monthTxt, { color: c.onPrimary }]}>{MONTHS[new Date(today).getMonth()].toUpperCase()}</Text></View>
        <Text style={[s.dayNum, { color: c.ink }]}>{new Date(today).getDate()}</Text>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView key={step} contentContainerStyle={s.wrap}>
        {step === 0 && (
          <>
            <TallTitle above={above} figure={hero} title={copy.calendar.connectTitle} />
            <View style={{ gap: 14 }}>
              <Perk icon={CalendarCheck} title={copy.calendar.perkPlanTitle} body={copy.calendar.perkPlan} />
              <Perk icon={CalendarPlus} title={copy.calendar.perkShowTitle} body={copy.calendar.perkShow} />
              <Perk icon={ShieldCheck} title={copy.calendar.perkPrivateTitle} body={copy.calendar.perkPrivate} />
            </View>
          </>
        )}

        {step === 1 && draft && (
          <>
            <TallTitle above={above} title={copy.calendar.pickTitle} sub={copy.calendar.pickSub}>
              <View style={[s.signed, { backgroundColor: c.surfaceTint }]}>
                <CloudCheck size={15} color={c.primary} />
                <Text numberOfLines={1} style={[s.signedTxt, { color: c.ink2 }]}>{copy.calendar.signedAs} <Text style={{ color: c.ink, fontFamily: "PlusJakartaSans_700Bold" }}>{draft.account}</Text></Text>
              </View>
            </TallTitle>
            {cals.length ? (
              <View style={[s.card, { backgroundColor: c.surface }, c.flat ? { borderWidth: 1, borderColor: c.line } : s.shadow]}>
                <CalList cals={cals} onChange={(id, on) => setUse((u) => ({ ...u, [id]: on }))} />
              </View>
            ) : <Text style={[s.sub, { color: c.ink }]}>{copy.calendar.noCalendars}</Text>}
            <Text style={[s.sub, { color: anyOn || !cals.length ? c.ink3 : c.ink }]}>{anyOn || !cals.length ? copy.calendar.neverOwn : copy.calendar.noneOn}</Text>
          </>
        )}

        {step === 2 && <TallTitle above={above} title={copy.calendar.showTitle} sub={canWrite ? undefined : copy.calendar.noWrite} />}
        {step === 2 && canWrite && (
          <>
            <View accessibilityRole="radiogroup" accessibilityLabel={copy.calendar.showOn} style={{ gap: 8, marginTop: 4 }}>
              {MODES.map((m) => (
                <RadioCard key={m} on={show === m} title={copy.calendar.modeTitle[m]} sub={copy.calendar.modeSub[m]}
                  tag={m === "deadlines" ? copy.calendar.recommended : undefined} onPress={() => setShow(m)} />
              ))}
            </View>
            <CalPreview show={show} day={addDays(today, 1)} />
            <Text style={[s.sub, { color: c.ink2 }]}>{show === "off" ? copy.calendar.showNoteOff : copy.calendar.showNote}</Text>
          </>
        )}

        {errText && <View accessibilityLiveRegion="polite" style={[s.err, { backgroundColor: c.accentSoft }]}><Text style={[s.errTxt, { color: c.onAccentSoft }]}>{errText}</Text></View>}
      </ScrollView>
      <CloseSheet />

      <View style={[s.foot, { borderTopColor: c.line, backgroundColor: c.bg }]}>
        {step === 0 ? (
          <>
            <Button size="lg" icon={GMark} disabled={!!busy} onPress={() => { void start(false); }}>{busy === "google" ? copy.calendar.waiting : copy.calendar.google}</Button>
            {demoOk && Platform.OS !== "web" && <Button kind="ghost" disabled={!!busy} onPress={() => { void start(true); }}>{copy.calendar.demo}</Button>}
            <Text style={[s.fine, { color: c.ink3 }]}>{copy.calendar.fine}</Text>
          </>
        ) : (
          <View style={s.split}>
            <Button kind="ghost" icon={ArrowLeft} disabled={!!busy} onPress={() => { setErr(null); if (step === 1) { usePlan.getState().calCancel(); setStep(0); } else setStep(1); }}>{copy.calendar.back}</Button>
            <Steps at={step + 1} of={3} label={copy.calendar.steps(step + 1, 3)} />
            {step === 1
              ? <Button disabled={!anyOn} onPress={() => setStep(2)}>{copy.calendar.next}</Button>
              : <Button icon={Check} disabled={!!busy} onPress={() => { void connect(); }}>{busy === "connect" ? copy.calendar.reading : copy.calendar.connect}</Button>}
          </View>
        )}
      </View>
    </View>
  );
}

function Perk({ icon: Icon, title, body }: { icon: IconT; title: string; body: string }) {
  const { c } = useTheme();
  return (
    <View style={s.perk}>
      <View style={[s.perkIc, { backgroundColor: c.surfaceTint }]}><Icon size={18} color={c.primary} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[s.perkTitle, { color: c.ink }]}>{title}</Text>
        <Text style={[s.perkBody, { color: c.ink2 }]}>{body}</Text>
      </View>
    </View>
  );
}

/** Google's "G" on the sign-in button (a plain letter: Google's logo is theirs to draw). */
function GMark({ color }: { size?: number; color?: string }) {
  const { c } = useTheme();
  return <View style={[s.g, { backgroundColor: c.surface }]}><Text style={[s.gTxt, { color: color === c.ink3 ? c.ink3 : c.primary }]}>G</Text></View>;
}

const GAP = 12;
const s = StyleSheet.create({
  wrap: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 20, gap: GAP },
  hero: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 12 },
  tile: { width: 76, height: 76, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  calTile: { borderWidth: 1, justifyContent: "flex-start", overflow: "hidden" },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  month: { alignSelf: "stretch", height: 24, alignItems: "center", justifyContent: "center" },
  monthTxt: { fontSize: 11, letterSpacing: 1.3, fontFamily: "PlusJakartaSans_800ExtraBold" },
  dayNum: { flex: 1, textAlignVertical: "center", lineHeight: 50, fontSize: 28, fontFamily: "PlusJakartaSans_800ExtraBold" },
  link: { flexDirection: "row", gap: 5 },
  linkDot: { width: 6, height: 6, borderRadius: 3 },
  perk: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 2 },
  perkIc: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  perkTitle: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  perkBody: { marginTop: 2, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  signed: { flexDirection: "row", alignItems: "center", maxWidth: "100%", gap: 6, marginTop: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full },
  signedTxt: { flexShrink: 1, fontSize: 13, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" },
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  card: { borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 4 },
  err: { padding: 12, borderRadius: radius.md },
  errTxt: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  foot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1, gap: 4 },
  fine: { textAlign: "center", marginTop: 6, fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" },
  split: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  g: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  gTxt: { fontSize: 13, lineHeight: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
