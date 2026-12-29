/* You › Calendar: connect a Google calendar, choose which calendars count, what HALO adds to it, and disconnect. */
import { router } from "expo-router";
import { CalendarCheck, CalendarDays, CloudCheck, CloudOff, RefreshCw, ShieldCheck, Unplug } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { pendingEvents } from "../../calendar/rules";
import type { CalSettings, ShowMode } from "../../calendar/types";
import { fmtDayDate, fmtTime, sameDay } from "../../engine/time";
import { usePlan } from "../../state/store";
import { Button } from "../Button";
import { CalList, SignInButton } from "../calendar/parts";
import { SettingRow, SettingsCard, ToggleRow } from "../kit";
import { Segmented } from "../Segmented";
import { useTheme } from "../ThemeProvider";
import { radius } from "../theme";

/** The real time, every half minute (the demo clock can run ahead; sync times are real). */
export function useRealNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  return now;
}

const MODES: { id: ShowMode; label: string }[] = (["off", "deadlines", "sessions"] as const).map((id) => ({ id, label: copy.calendar.modeShort[id] }));

/** "Synced just now", "Synced at 14:05", "Synced Tue 1 Dec" (real time: the demo clock never touches this). */
function syncLine(s: CalSettings, realNow: number): string {
  const t = s.syncedAt;
  if (!t) return copy.calendar.neverSynced;
  const when = realNow - t < 10 * 60_000 ? copy.calendar.justNow : sameDay(t, realNow) ? copy.calendar.at(fmtTime(t)) : fmtDayDate(t);
  return s.status === "offline" || s.status === "error" ? copy.calendar.offline(when) : copy.calendar.synced(when);
}

export function CalendarSettings() {
  const { c } = useTheme();
  const st = usePlan(useShallow((x) => ({
    cal: x.cal, syncing: x.calSyncing,
    pending: x.cal.connected ? pendingEvents(x.calEvents, x.cal, x.calChoices, x.calLater, x.now).length : 0,
  })));
  const realNow = useRealNow();
  const [leaving, setLeaving] = useState(false);
  const [removeHalo, setRemoveHalo] = useState(true);
  const { calSync, calUse, calShow, calDisconnect } = usePlan.getState();
  const s = st.cal;

  if (!s.connected) {
    return (
      <SettingsCard>
        <View style={k.head}>
          <View style={[k.mark, { backgroundColor: c.surfaceSunk }]}><CalendarDays size={18} color={c.ink2} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[k.title, { color: c.ink }]}>{copy.calendar.googleName}</Text>
            <Text style={[k.sub, { color: c.ink2 }]}>{copy.calendar.connectRowSub}</Text>
          </View>
          <Button onPress={() => router.push("/calendar/connect")}>{copy.calendar.connect}</Button>
        </View>
      </SettingsCard>
    );
  }

  const off = s.status === "offline" || s.status === "error";
  const Status = off ? CloudOff : CloudCheck;
  return (
    <>
      <SettingsCard>
        <View style={[k.head, { borderBottomWidth: 1, borderBottomColor: c.line }]}>
          <View style={[k.mark, { backgroundColor: c.primarySoft }]}><CalendarCheck size={18} color={c.onPrimarySoft} /></View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[k.title, { color: c.ink }]}>{s.demo ? copy.calendar.demoTool : copy.calendar.googleName}</Text>
            <Text numberOfLines={1} style={[k.sub, { color: c.ink2 }]}>{s.account}</Text>
            <View style={k.okLine}>
              <Status size={14} color={off ? c.ink3 : c.primaryPress} />
              <Text style={[k.small, { color: off ? c.ink3 : c.primaryPress }]}>{st.syncing ? copy.calendar.syncing : syncLine(s, realNow)}</Text>
            </View>
          </View>
        </View>

        {s.status === "signIn" && (
          <SettingRow title={copy.calendar.signInCard} sub={copy.calendar.signInSub}>
            <SignInButton kind="tonal" />
          </SettingRow>
        )}

        <SettingRow stack title={copy.calendar.planAround} sub={copy.calendar.planAroundSub}>
          <View style={{ marginTop: 4 }}>
            <CalList cals={s.calendars} onChange={(id, on) => { void calUse(id, on); }} disabled={st.syncing} />
            {s.calendars.length === 0 && <Text style={[k.sub, { color: c.ink2 }]}>{copy.calendar.noCalendars}</Text>}
          </View>
        </SettingRow>

        {st.pending > 0 && (
          <SettingRow title={copy.calendar.toCheck(st.pending)} sub={copy.calendar.cardSub(st.pending)}>
            <Button kind="tonal" onPress={() => router.push("/calendar/ask")}>{copy.calendar.choose}</Button>
          </SettingRow>
        )}

        <SettingRow stack last title={copy.calendar.showOn}
          sub={s.noWrite ? copy.calendar.noWrite : `${copy.calendar.modeLong[s.show]}${s.show !== "off" ? copy.calendar.inHalo : ""}.`}>
          {!s.noWrite && (
            <View style={{ marginTop: 8, gap: 8 }}>
              <Segmented label={copy.calendar.showOn} options={MODES} value={s.show} onChange={calShow} />
              {s.show !== "off" && <Text style={[k.small, { color: c.ink3 }]}>{copy.calendar.owns}</Text>}
            </View>
          )}
        </SettingRow>
      </SettingsCard>

      <View style={k.privacy}>
        <ShieldCheck size={14} color={c.ink3} />
        <Text style={[k.small, { flex: 1, color: c.ink3 }]}>{s.demo ? copy.calendar.demoNote : copy.calendar.privacy}</Text>
      </View>

      {leaving ? (
        <View style={{ marginTop: 14 }}>
          <SettingsCard>
            <View style={{ paddingTop: 14, gap: 4 }}>
              <Text accessibilityRole="header" style={[k.title, { color: c.ink }]}>{copy.calendar.disconnectTitle}</Text>
              <Text style={[k.sub, { color: c.ink2 }]}>{copy.calendar.disconnectBody}</Text>
            </View>
            {s.haloCalId ? <ToggleRow title={copy.calendar.removeHalo} value={removeHalo} onChange={setRemoveHalo} last /> : <View style={{ height: 10 }} />}
            <View style={k.btnRow}>
              <Button kind="ghost" grow onPress={() => setLeaving(false)}>{copy.calendar.cancel}</Button>
              <Button grow disabled={st.syncing} onPress={() => { void calDisconnect(removeHalo && !!s.haloCalId).then(() => setLeaving(false)); }}>{copy.calendar.disconnect}</Button>
            </View>
          </SettingsCard>
        </View>
      ) : (
        <View style={k.actions}>
          <Button kind="tonal" icon={RefreshCw} disabled={st.syncing} onPress={() => { void calSync(true); }}>{st.syncing ? copy.calendar.syncing : copy.calendar.syncNow}</Button>
          <Button kind="ghost" icon={Unplug} onPress={() => setLeaving(true)}>{copy.calendar.disconnect}</Button>
        </View>
      )}
    </>
  );
}

const k = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, minHeight: 72 },
  mark: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_700Bold" },
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  small: { fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_600SemiBold" },
  okLine: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 1 },
  privacy: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 10, paddingHorizontal: 6 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  btnRow: { flexDirection: "row", gap: 8, paddingTop: 4, paddingBottom: 14, borderRadius: radius.md },
});
