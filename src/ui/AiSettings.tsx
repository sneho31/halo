import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../copy";
import { unloadModel } from "../ai/gemma";
import { costsData, deleteModel, getModel, MODEL_BYTES, useModel, type ModelState } from "../ai/model";
import { notifyAllowed } from "../state/notify";
import { usePlan } from "../state/store";
import { SettingRow, ToggleRow } from "./kit";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";

const mb = (bytes: number) => Math.round(bytes / 1e6);
const percent = (got: number) => Math.min(99, Math.floor((got / MODEL_BYTES) * 100));

/** Download, use or delete the on-phone AI (You, HALO). Without it, the rule parser does everything as before. */
export function AiSettings() {
  const { c } = useTheme();
  const on = usePlan((s) => s.prefs.gemma);
  const m = useModel();
  const [ask, setAsk] = useState(false);   // it would cost mobile data: the user decides before it starts
  const [removed, setRemoved] = useState(false);
  // the phone's own question about notifications comes now, when there is one to show (the download doesn't wait for it)
  const get = (mobile = false) => { setAsk(false); setRemoved(false); if (getModel(mobile)) void notifyAllowed(true); };
  const remove = async () => { await unloadModel(); deleteModel(); setRemoved(true); };
  const note = m.at === "failed" ? (m.why === "space" ? copy.ai.noRoom : copy.ai.failed(percent(m.got))) : m.at === "none" && removed ? copy.ai.removed : null;
  return (
    <>
      <SettingRow title={copy.ai.title} sub={copy.ai.sub} stack last={m.at !== "here"}>
        {m.at === "getting" ? <Getting m={m} onData={() => get(true)} />
          : m.at === "here" ? null
          : ask ? (
            <>
              <Text style={[s.sub, s.above, { color: c.ink }]}>{copy.ai.askData(mb(MODEL_BYTES))}</Text>
              <View style={s.choice}>
                <Fill label={copy.ai.waitWifi} onPress={() => get()} />
                <Quiet label={copy.ai.useData} onPress={() => get(true)} />
              </View>
            </>
          ) : (
            <>
              {note && <Text style={[s.sub, s.above, { color: c.ink }]}>{note}</Text>}
              <View style={s.choice}>
                <Fill label={m.at === "failed" ? copy.ai.tryAgain : copy.ai.download(mb(MODEL_BYTES))} onPress={() => (costsData() ? setAsk(true) : get())} />
              </View>
            </>
          )}
      </SettingRow>
      {m.at === "here" && (
        <>
          <ToggleRow title={copy.ai.use} sub={copy.ai.ready} value={on} onChange={(v) => usePlan.getState().setPref("gemma", v)} />
          <Quiet label={copy.ai.remove} onPress={() => void remove()} />
        </>
      )}
    </>
  );
}

/** The download on its way: how far, whether HALO may be closed, and what it waits for when it stands still. */
function Getting({ m, onData }: { m: Extract<ModelState, { at: "getting" }>; onData: () => void }) {
  const { c } = useTheme();
  const pct = percent(m.got);
  const waits = m.wait === "wifi" || m.wait === "network" ? m.wait : null;
  const heading = waits ? copy.ai.waiting[waits] : m.got ? copy.ai.downloading(pct) : copy.ai.starting;
  return (
    <>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={heading} accessibilityValue={{ min: 0, max: 100, now: pct }} style={s.above}>
        <View style={s.line}>
          <Text style={[s.sub, s.strong, { flexShrink: 1, color: c.ink }]}>{heading}</Text>
          {m.got > 0 && <Text style={[s.sub, { color: c.ink2 }]}>{copy.ai.sofar(mb(m.got), mb(MODEL_BYTES))}</Text>}
        </View>
        <View style={[s.bar, { backgroundColor: c.flat ? c.line : c.surfaceSunk }]}><View style={{ width: `${pct}%`, height: "100%", borderRadius: 3, backgroundColor: c.primary }} /></View>
      </View>
      <Text style={[s.sub, s.above, { color: c.ink2 }]}>{m.by === "halo" ? copy.ai.stay : waits ? copy.ai.later[waits](m.got > 0) : copy.ai.away}</Text>
      <View style={s.links}>
        {m.wait === "wifi" && <Quiet label={copy.ai.useData} onPress={onData} />}
        <Quiet label={copy.ai.cancel} onPress={deleteModel} />
      </View>
    </>
  );
}

function Fill({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.btn, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
      <Text style={[s.btnTxt, { color: c.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

function Quiet({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]}>
      <Text style={[s.linkTxt, { color: c.ink2 }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  sub: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  strong: { fontFamily: "PlusJakartaSans_700Bold" },
  above: { marginTop: 8 },
  line: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12 },
  bar: { height: 6, marginTop: 8, borderRadius: 3, overflow: "hidden" },
  choice: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, marginTop: 8 },
  btn: { flexGrow: 1, minHeight: TOUCH, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  btnTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold" },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 24, marginBottom: -8 },
  link: { minHeight: TOUCH, justifyContent: "center", alignSelf: "flex-start" },
  linkTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
});
