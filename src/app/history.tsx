import { router } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../copy";
import { getDb } from "../db/client";
import { getMeta, listChangeSets } from "../db/repo";
import { DEMO_TOOLS } from "../state/demo";
import { logItems, readLog } from "../state/haloLog";
import { UNDO_FRESH_MS } from "../state/voice";
import { addDays, fmtTime, planDay, relSession, WD_LONG, weekday } from "../engine/time";
import { usePlan } from "../state/store";
import { TallPage } from "../ui/TallPage";
import { useTheme } from "../ui/ThemeProvider";
import { radius, TOUCH } from "../ui/theme";

/**
 * HALO's log (5.13, grown from Recent changes 3.2): everything HALO said in the last 7 days, newest first, with the
 * sessions it moved and why. Opened by holding HALO on Today, or from You → HALO. The newest message keeps its Undo
 * while it still applies (the same 10 minutes as tapping HALO).
 */
function loadItems(..._changed: unknown[]) {
  const db = getDb();
  return logItems(readLog(getMeta(db, "haloLog")), listChangeSets(db));
}

export default function History() {
  const { c } = useTheme();
  const now = usePlan((s) => s.now);
  const sessions = usePlan((s) => s.sessions);   // re-read when the plan changes
  const halo = usePlan((s) => s.halo);
  const haloAt = usePlan((s) => s.haloAt);
  const haloId = usePlan((s) => s.haloId);
  // haloId and sessions are passed in so the compiler keeps them: a new message (Undo's too) or a new plan re-reads
  const items = useMemo(() => loadItems(haloId, sessions), [haloId, sessions]);
  // Undo stays on the newest message only while HALO itself still offers it
  const [opened] = useState(() => Date.now());
  const canUndo = !!halo?.undo && opened - haloAt < UNDO_FRESH_MS && items[0]?.text === halo.text;
  const dayName = (ms: number) => { const d = planDay(ms), t = planDay(now); return d === t ? copy.history.today : d === addDays(t, -1) ? copy.history.yesterday : WD_LONG[weekday(d)]; };
  return (
    <TallPage title={copy.history.title} sub={copy.history.lead} gap={12}>
        {!items.length && <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}><Text style={[s.body, { color: c.ink2 }]}>{copy.history.none}</Text></View>}
        {items.map((it, i) => {
          const d = dayName(it.at);
          const head = i === 0 || dayName(items[i - 1].at) !== d ? d : null;
          return (
            <View key={`${it.at}-${i}`} style={{ gap: 8 }}>
              {head && <Text style={[s.day, { color: c.ink2 }]}>{head}</Text>}
              <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }, c.flat && { borderWidth: 1 }]}>
                <View style={s.setHead}>
                  <Text style={[s.trigger, { color: c.ink }]}>{it.text}</Text>
                  <Text style={[s.when, { color: c.ink3 }]}>{fmtTime(it.at)}</Text>
                </View>
                {it.moves.map((m) => (
                  <View key={m.oldId} style={[s.item, { borderTopColor: c.line }]}>
                    <Text numberOfLines={1} style={[s.itemTitle, { color: c.ink }]}>{m.title}</Text>
                    <View style={s.moveRow}>
                      <Text style={[s.from, { color: c.ink3 }]}>{relSession(m.from, now)} {fmtTime(m.from)}</Text>
                      <ArrowRight size={13} color={c.ink3} />
                      {m.to != null ? <Text style={[s.to, { color: c.ink }]}>{relSession(m.to, now)} {fmtTime(m.to)}</Text> : <Text style={[s.to, { color: c.onAccentSoft }]}>{copy.change.noTime}</Text>}
                    </View>
                    <Text style={[s.why, { color: c.ink2 }]}>{m.why}</Text>
                  </View>
                ))}
                {i === 0 && canUndo && (
                  <Pressable accessibilityRole="button" onPress={() => usePlan.getState().undo()} style={s.undo}>
                    <Text style={[s.undoTxt, { color: c.primaryPress }]}>{copy.halo.undo}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
        {DEMO_TOOLS && (
          <Pressable accessibilityRole="button" onPress={() => router.push("/demo")} style={s.undo}>
            <Text style={[s.undoTxt, { color: c.ink3 }]}>{copy.history.demo}</Text>
          </Pressable>
        )}
    </TallPage>
  );
}

const s = StyleSheet.create({
  day: { marginTop: 8, fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  card: { padding: 14, gap: 4, borderRadius: radius.lg + 4 },
  setHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8, paddingBottom: 6 },
  trigger: { flex: 1, fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold" },
  when: { fontSize: 13.5, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  item: { gap: 2, paddingTop: 8, paddingBottom: 4, borderTopWidth: 1 },
  itemTitle: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  moveRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  from: { fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold", textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  to: { fontSize: 12, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  why: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
  undo: { minHeight: TOUCH, justifyContent: "center", alignSelf: "flex-start", marginBottom: -8 },   // the tap area may hang into the card's padding
  undoTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  body: { fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
});
