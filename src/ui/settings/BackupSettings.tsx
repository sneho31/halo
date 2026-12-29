/* You › Backup: turn it on, see when the last one was, bring one back, and turn it off or delete everything. */
import { CloudCheck, CloudOff, CloudUpload, RefreshCw, ShieldCheck } from "lucide-react-native";
import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import type { BackupState } from "../../backup/saved";
import type { BackupFile } from "../../backup/source";
import { useBackup, type BackupError } from "../../backup/store";
import { backup as copy } from "../../copy";
import { fmtDayDate, fmtTime, sameDay } from "../../engine/time";
import { usePlan } from "../../state/store";
import { Button } from "../Button";
import { SettingRow, SettingsCard, ToggleRow } from "../kit";
import { useTheme } from "../ThemeProvider";
import { useRealNow } from "./CalendarSettings";

/** "just now", "today at 14:05", "Sun 27 Dec at 17:30" (real time: the demo clock never touches this). */
export function backupWhen(at: number, now = Date.now()): string {
  if (Math.abs(now - at) < 2 * 60_000) return copy.justNow;
  return sameDay(at, now) ? copy.today(fmtTime(at)) : copy.day(fmtDayDate(at), fmtTime(at));
}

/** A problem in words; null when there is nothing to say (closing Google's screen is not a problem). */
export function backupError(code: BackupError | null): string | null {
  if (!code || code === "cancelled") return null;
  return code in copy.err ? copy.err[code as keyof typeof copy.err] : copy.err.other;
}
const sayError = (code: BackupError | null) => {
  const text = backupError(code);
  if (text) usePlan.getState().say({ text, state: "explaining", kind: "system" });
};

function statusLine(s: BackupState, now: number): string {
  if (!s.at) return copy.never;
  const when = backupWhen(s.at, now);
  return s.status === "offline" ? copy.offline(when) : s.status === "error" ? copy.trouble(when) : copy.last(when);
}

export function BackupSettings() {
  const { c } = useTheme();
  const { saved: b, busy, files } = useBackup(useShallow((x) => ({ saved: x.saved, busy: x.busy, files: x.files })));
  const now = useRealNow();
  const [listed, setListed] = useState(false);
  const [asked, setAsked] = useState<BackupFile | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [removeToo, setRemoveToo] = useState(false);
  const say = (text: string) => usePlan.getState().say({ text, state: "happy", kind: "system", feel: "light" });

  /** Google's sign-in, for turning it on and for signing in again. */
  const start = async () => {
    const st = useBackup.getState();
    const e = await st.connect();
    if (e) { sayError(e); return; }
    // backups from another phone are worth seeing at once
    setListed(!!useBackup.getState().files?.some((f) => f.device !== b.device));
    const sent = await st.turnOn();
    if (sent) sayError(sent); else say(copy.saidOn);
  };
  const show = () => {
    setAsked(null);
    setListed(!listed);
    if (!listed && !files) void useBackup.getState().look().then((e) => { if (e) { setListed(false); sayError(e); } });
  };
  const bring = async (f: BackupFile) => {
    const r = await useBackup.getState().restore(f.id);
    setAsked(null);
    if (r.error) { sayError(r.error); return; }
    setListed(false);
    say(r.calendar ? copy.restoredCalendar : copy.restored);
  };
  const stop = async () => {
    if (removeToo) { const e = await useBackup.getState().removeAll(); if (e) { sayError(e); return; } }
    else await useBackup.getState().turnOff();
    setLeaving(false);
    setRemoveToo(false);
    say(removeToo ? copy.saidRemoved : copy.saidOff);
  };

  const note = (text: string) => (
    <View style={k.privacy}><ShieldCheck size={14} color={c.ink3} /><Text style={[k.small, { flex: 1, color: c.ink3 }]}>{text}</Text></View>
  );
  const privacy = Platform.OS === "web" ? copy.demoNote : copy.privacy;

  if (!b.on) {
    return (
      <>
        <SettingsCard>
          <View style={k.head}>
            <View style={[k.mark, { backgroundColor: c.surfaceSunk }]}><CloudUpload size={18} color={c.ink2} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[k.title, { color: c.ink }]}>{copy.googleName}</Text>
              <Text style={[k.sub, { color: c.ink2 }]}>{copy.connectSub}</Text>
            </View>
            <Button disabled={!!busy} onPress={() => { void start(); }}>{busy ? copy.waiting : copy.turnOn}</Button>
          </View>
        </SettingsCard>
        {note(privacy)}
      </>
    );
  }

  const bad = b.status !== "ok";
  const Status = bad ? CloudOff : CloudCheck;
  return (
    <>
      <SettingsCard>
        <View style={[k.head, { borderBottomWidth: 1, borderBottomColor: c.line }]}>
          <View style={[k.mark, { backgroundColor: c.primarySoft }]}><CloudUpload size={18} color={c.onPrimarySoft} /></View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[k.title, { color: c.ink }]}>{Platform.OS === "web" ? copy.demoName : copy.googleName}</Text>
            <Text numberOfLines={1} style={[k.sub, { color: c.ink2 }]}>{b.account}</Text>
            <View style={k.okLine}>
              <Status size={14} color={bad ? c.ink3 : c.primaryPress} />
              <Text accessibilityLiveRegion="polite" style={[k.small, { flex: 1, color: bad ? c.ink3 : c.primaryPress }]}>{busy === "backup" ? copy.saving : statusLine(b, now)}</Text>
            </View>
          </View>
        </View>

        {b.status === "signIn" && (
          <SettingRow title={copy.signInTitle} sub={copy.signInSub}>
            <Button kind="tonal" disabled={!!busy} onPress={() => { void start(); }}>{copy.signIn}</Button>
          </SettingRow>
        )}
        {b.status === "full" && <SettingRow title={copy.fullTitle} sub={copy.fullSub} />}

        <SettingRow title={copy.bring} sub={copy.bringSub} last={!listed}>
          <Button kind="tonal" disabled={!!busy} onPress={show}>{listed ? copy.hide : copy.show}</Button>
        </SettingRow>
        {listed && !files?.length && <Text style={[k.sub, k.empty, { color: c.ink2 }]}>{files ? copy.noFiles : copy.looking}</Text>}
        {listed && files?.map((f, i) => asked?.id === f.id ? (
          <View key={f.id} style={[k.ask, i < files.length - 1 && { borderBottomWidth: 1, borderBottomColor: c.line }]}>
            <Text accessibilityRole="header" style={[k.title, { color: c.ink }]}>{copy.replaceTitle(backupWhen(f.at, now))}</Text>
            <Text style={[k.sub, { color: c.ink2 }]}>{copy.replaceBody}</Text>
            <View style={k.btnRow}>
              <Button kind="ghost" grow disabled={!!busy} onPress={() => setAsked(null)}>{copy.cancel}</Button>
              <Button grow disabled={!!busy} onPress={() => { void bring(f); }}>{busy === "restore" ? copy.restoring : copy.restore}</Button>
            </View>
          </View>
        ) : (
          <SettingRow key={f.id} last={i === files.length - 1} title={backupWhen(f.at, now).replace(/^./, (x) => x.toUpperCase())}
            sub={`${f.device === b.device ? copy.thisPhone : f.phone} · ${copy.tasks(f.tasks)}`}>
            <Button kind="ghost" disabled={!!busy} onPress={() => setAsked(f)}>{copy.restore}</Button>
          </SettingRow>
        ))}
      </SettingsCard>

      {note(copy.how)}
      {note(privacy)}

      {leaving ? (
        <View style={{ marginTop: 14 }}>
          <SettingsCard>
            <View style={{ paddingTop: 14, gap: 4 }}>
              <Text accessibilityRole="header" style={[k.title, { color: c.ink }]}>{copy.offTitle}</Text>
              <Text style={[k.sub, { color: c.ink2 }]}>{copy.offBody}</Text>
            </View>
            <ToggleRow title={copy.removeToo} sub={copy.removeTooSub} value={removeToo} onChange={setRemoveToo} last />
            <View style={k.btnRow}>
              <Button kind="ghost" grow disabled={!!busy} onPress={() => setLeaving(false)}>{copy.cancel}</Button>
              <Button grow disabled={!!busy} onPress={() => { void stop(); }}>{copy.off}</Button>
            </View>
          </SettingsCard>
        </View>
      ) : (
        <View style={k.actions}>
          <Button kind="tonal" icon={RefreshCw} disabled={!!busy || b.status === "signIn"} onPress={() => { void useBackup.getState().backUp().then(sayError); }}>{busy === "backup" ? copy.saving : copy.now}</Button>
          <Button kind="ghost" icon={CloudOff} disabled={!!busy} onPress={() => setLeaving(true)}>{copy.off}</Button>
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
  empty: { paddingVertical: 14 },
  ask: { paddingTop: 14, gap: 4 },
  privacy: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 10, paddingHorizontal: 6 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  btnRow: { flexDirection: "row", gap: 8, paddingTop: 8, paddingBottom: 14 },
});
