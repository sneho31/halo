/* The two steps of the first run about backup: bringing one back, and turning it on. */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import { useBackup, type BackupError } from "../backup/store";
import type { BackupFile } from "../backup/source";
import { backup as copy } from "../copy";
import { notifyAllowed } from "../state/notify";
import { usePlan } from "../state/store";
import { RadioCard } from "../ui/calendar/parts";
import { backupError, backupWhen } from "../ui/settings/BackupSettings";
import { TallTitle } from "../ui/TallTitle";
import { useTheme } from "../ui/ThemeProvider";
import { radius } from "../ui/theme";
import { Big, Frame, GAP } from "./parts";

/** what was restored a moment ago, for HALO to say once the first run is over */
let restored: { calendar: boolean } | null = null;
const keepForLater = (r: { calendar: boolean }) => { restored = r; };
export function sayRestored(): void {
  if (!restored) return;
  usePlan.getState().say({ text: restored.calendar ? copy.restoredCalendar : copy.restored, state: "happy", kind: "system", feel: "planned" });
  restored = null;
}

/** The newest backup of each phone, newest first. */
export function newestOfEach(files: BackupFile[]): BackupFile[] {
  return files.filter((f, i) => files.findIndex((x) => x.device === f.device) === i);
}

function Problem({ code }: { code: BackupError | null }) {
  const { c } = useTheme();
  const text = backupError(code);
  if (!text) return null;
  return <View accessibilityLiveRegion="polite" style={[s.err, { backgroundColor: c.accentSoft }]}><Text style={[s.errTxt, { color: c.onAccentSoft }]}>{text}</Text></View>;
}

/** "I've used HALO before": sign in, see what is there, and bring it back or start fresh. */
export function BringBack({ onFresh, onRestored }: { onFresh: () => void; /** `allowed`: this phone lets HALO send reminders already */ onRestored: (allowed: boolean) => void }) {
  const { c } = useTheme();
  const above = useSafeAreaInsets().top + GAP;
  const { draft, files, busy, mine } = useBackup(useShallow((x) => ({ draft: x.draft, files: x.files, busy: x.busy, mine: x.saved.on ? x.saved.device : null })));
  const hasTasks = usePlan((x) => x.tasks.length > 0);
  const [err, setErr] = useState<BackupError | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  // going back before choosing forgets the sign-in
  useEffect(() => () => useBackup.getState().cancel(), []);

  const list = newestOfEach((files ?? []).filter((f) => f.device !== mine));   // not the plan made here a moment ago
  const one = list.find((f) => f.id === pick) ?? list[0];
  const signIn = async (other: boolean) => { setErr(null); setPick(null); setErr(await useBackup.getState().connect(other)); };
  const bring = async () => {
    setErr(null);
    // a plan was made here already: it is backed up before it is replaced
    if (hasTasks && useBackup.getState().draft) { const e = await useBackup.getState().turnOn(); if (e) { setErr(e); return; } }
    const r = await useBackup.getState().restore(one.id);
    if (r.error) { setErr(r.error); return; }
    keepForLater(r);
    onRestored(await notifyAllowed(false));
  };
  const fresh = () => { if (useBackup.getState().draft) void useBackup.getState().turnOn(); onFresh(); };

  if (!files || (!draft && !one)) {
    return (
      <Frame foot={<><Big disabled={!!busy} onPress={() => { void signIn(false); }}>{busy ? copy.waiting : copy.google}</Big><Big ghost disabled={!!busy} onPress={fresh}>{copy.fresh}</Big></>}>
        <TallTitle key="ask" above={above} halo="hello" title={copy.backTitle} sub={copy.backSub} />
        <Problem code={err} />
        <Text style={[s.note, { color: c.ink3 }]}>{copy.privacy}</Text>
      </Frame>
    );
  }
  if (!one) {
    return (
      <Frame foot={<><Big disabled={!!busy} onPress={() => { void signIn(true); }}>{busy ? copy.waiting : copy.other}</Big><Big ghost disabled={!!busy} onPress={fresh}>{copy.fresh}</Big></>}>
        <TallTitle key="none" above={above} halo="explaining" title={copy.noneTitle} sub={copy.noneSub(draft ?? "")} />
        <Problem code={err} />
        <Text style={[s.note, { color: c.ink3 }]}>{copy.noneNote}</Text>
      </Frame>
    );
  }
  return (
    <Frame foot={<><Big disabled={!!busy} onPress={() => { void bring(); }}>{busy ? copy.restoring : copy.restore}</Big><Big ghost disabled={!!busy} onPress={fresh}>{hasTasks ? copy.keepThis : copy.fresh}</Big></>}>
      <TallTitle key="found" above={above} halo="happy" title={copy.foundTitle(list.length)} sub={list.length === 1 ? copy.found(backupWhen(one.at), one.tasks) : copy.pick} />
      {list.length > 1 && (
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {list.map((f) => <RadioCard key={f.id} on={f.id === one.id} title={`${f.phone} · ${copy.tasks(f.tasks)}`} sub={copy.last(backupWhen(f.at))} onPress={() => setPick(f.id)} />)}
        </View>
      )}
      <Problem code={err} />
      <Text style={[s.note, { color: c.ink3 }]}>{hasTasks ? copy.keepNote : copy.freshNote}</Text>
    </Frame>
  );
}

/** "Keep your plan safe?": the last step, for someone new. */
export function KeepSafe({ onDone, onFound }: { onDone: () => void; /** the account has a backup already: let them choose */ onFound: () => void }) {
  const { c } = useTheme();
  const above = useSafeAreaInsets().top + GAP;
  const busy = useBackup((x) => x.busy);
  const [err, setErr] = useState<BackupError | null>(null);
  const yes = async () => {
    setErr(null);
    const e = await useBackup.getState().connect();
    if (e) { setErr(e); return; }
    if (useBackup.getState().files?.length) { onFound(); return; }
    void useBackup.getState().turnOn();   // the first backup goes on by itself; You › Backup shows how it went
    onDone();
  };
  return (
    <Frame foot={<><Big disabled={!!busy} onPress={() => { void yes(); }}>{busy ? copy.waiting : copy.yes}</Big><Big ghost disabled={!!busy} onPress={onDone}>{copy.notNow}</Big></>}>
      <TallTitle above={above} halo="hello" title={copy.offerTitle} sub={copy.offerSub} />
      <Problem code={err} />
      <Text style={[s.note, { color: c.ink3 }]}>{copy.privacy}</Text>
    </Frame>
  );
}

const s = StyleSheet.create({
  note: { textAlign: "center", fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  err: { padding: 12, borderRadius: radius.md },
  errTxt: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
});
