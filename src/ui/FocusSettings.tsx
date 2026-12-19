import { StyleSheet, Text, View } from "react-native";
import * as copy from "../copy";
import { usePlan } from "../state/store";
import { Segmented } from "./Segmented";
import { useTheme } from "./ThemeProvider";

/** Focus rounds and breaks. Shared by focus mode and the You tab. */
export function FocusSettings() {
  const { c } = useTheme();
  const cfg = usePlan((s) => s.prefs.focus);
  const set = usePlan.getState().setFocusCfg;
  const row = (label: string, child: React.ReactNode) => (
    <View style={[s.row, { borderTopColor: c.line }]}><Text style={[s.label, { color: c.ink }]}>{label}</Text>{child}</View>
  );
  return (
    <View>
      <View style={s.head}>
        <Text style={[s.label, { color: c.ink }]}>{copy.focus.breaks}</Text>
        <Text style={[s.sub, { color: c.ink2 }]}>{cfg.breaks ? copy.focus.breaksOn : copy.focus.breaksOff}</Text>
        <Segmented label={copy.focus.breaks} value={cfg.breaks ? "on" : "off"} options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} onChange={(v) => set({ breaks: v === "on" })} />
      </View>
      <View style={{ opacity: cfg.breaks ? 1 : 0.4 }} pointerEvents={cfg.breaks ? "auto" : "none"}>
        {row(copy.focus.rounds, <Segmented label={copy.focus.rounds} value={String(cfg.focusMin)} options={[25, 45, 50].map((m) => ({ id: String(m), label: `${m} min` }))} onChange={(v) => set({ focusMin: Number(v) })} />)}
        {row(copy.focus.shortBreak, <Segmented label={copy.focus.shortBreak} value={String(cfg.breakMin)} options={[5, 10].map((m) => ({ id: String(m), label: `${m} min` }))} onChange={(v) => set({ breakMin: Number(v) })} />)}
        {row(copy.focus.longEvery, <Segmented label={copy.focus.longEvery} value={String(cfg.longEvery)} options={[{ id: "0", label: "Off" }, { id: "3", label: "Every 3" }, { id: "4", label: "Every 4" }]} onChange={(v) => set({ longEvery: Number(v) })} />)}
        {cfg.longEvery > 0 && row(copy.focus.longLen, <Segmented label={copy.focus.longLen} value={String(cfg.longMin)} options={[15, 20].map((m) => ({ id: String(m), label: `${m} min` }))} onChange={(v) => set({ longMin: Number(v) })} />)}
      </View>
      <Text style={[s.note, { color: c.ink3 }]}>{copy.focus.note}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingBottom: 14 },
  row: { gap: 8, paddingVertical: 12, borderTopWidth: 1 },
  label: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  sub: { marginTop: -6, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  note: { marginTop: 10, fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" },
});
