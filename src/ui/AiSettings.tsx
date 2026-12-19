import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../copy";
import { deleteModel, downloadModel, hasModel, MODEL_BYTES, unloadModel } from "../ai/gemma";
import { usePlan } from "../state/store";
import { Segmented } from "./Segmented";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";

/** Download, use or delete Gemma (You tab). Without it, the rule parser does everything as before. */
export function AiSettings() {
  const { c } = useTheme();
  const on = usePlan((s) => s.prefs.gemma);
  const [have, setHave] = useState(hasModel);
  const [pct, setPct] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const get = async () => {
    setNote(null); setPct(0);
    let last = -1;
    try {
      await downloadModel((f) => { const p = Math.floor(f * 100); if (p !== last) { last = p; setPct(p); } });
      setHave(true);
    } catch (e) { setNote(e instanceof Error && e.message.includes("GB") ? e.message : copy.ai.failed); }
    setPct(null);
  };
  const remove = async () => { await unloadModel(); deleteModel(); setHave(false); setNote(copy.ai.removed); };
  return (
    <View style={{ gap: 10 }}>
      <Text style={[s.title, { color: c.ink }]}>{copy.ai.title}</Text>
      <Text style={[s.sub, { color: c.ink2 }]}>{copy.ai.sub}</Text>
      {have ? (
        <>
          <Text style={[s.sub, { color: c.primaryPress }]}>{copy.ai.ready}</Text>
          <Segmented label={copy.ai.use} value={on ? "on" : "off"} options={[{ id: "on", label: "On" }, { id: "off", label: "Off" }]} onChange={(v) => usePlan.getState().setPref("gemma", v === "on")} />
          <Pressable accessibilityRole="button" onPress={remove} style={s.link}><Text style={[s.linkTxt, { color: c.ink2 }]}>{copy.ai.remove}</Text></Pressable>
        </>
      ) : pct != null ? (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
          <Text style={[s.sub, { color: c.ink }]}>{copy.ai.downloading(pct)}</Text>
          <View style={[s.bar, { backgroundColor: c.surfaceSunk }]}><View style={{ width: `${pct}%`, height: "100%", borderRadius: 3, backgroundColor: c.primary }} /></View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={get} style={({ pressed }) => [s.btn, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
          <Text style={[s.btnTxt, { color: c.onPrimary }]}>{copy.ai.download(Math.round(MODEL_BYTES / 1e6))}</Text>
        </Pressable>
      )}
      {note && <Text style={[s.sub, { color: c.ink2 }]}>{note}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  bar: { height: 6, marginTop: 8, borderRadius: 3, overflow: "hidden" },
  btn: { minHeight: TOUCH, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  btnTxt: { fontSize: 14.5, fontFamily: "PlusJakartaSans_800ExtraBold" },
  link: { minHeight: 40, justifyContent: "center", alignSelf: "flex-start" },
  linkTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_700Bold" },
});
