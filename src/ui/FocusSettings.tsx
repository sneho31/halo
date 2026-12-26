import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as copy from "../copy";
import { usePlan } from "../state/store";
import { SettingRow, Stepper, ToggleRow } from "./kit";
import { Segmented } from "./Segmented";
import { useTheme } from "./ThemeProvider";

/** The two ready-made rhythms: 25 min with 5 min breaks, or 50 with 10. Anything else is Custom. */
const PRESETS = { "25": { focusMin: 25, breakMin: 5 }, "50": { focusMin: 50, breakMin: 10 } } as const;
const FOCUS = { min: 10, max: 90, step: 5 }, BREAK = { min: 5, max: 30, step: 5 };

/**
 * Focus rounds and breaks. Shared by focus mode and the You tab. Breaks on or off; with breaks, a round of 25 or 50 min,
 * or Custom for any round and break length. A long break (15 min after every 4 rounds) is always on.
 */
export function FocusSettings() {
  const { c } = useTheme();
  const cfg = usePlan((s) => s.prefs.focus);
  const set = usePlan.getState().setFocusCfg;
  const preset = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((k) => PRESETS[k].focusMin === cfg.focusMin && PRESETS[k].breakMin === cfg.breakMin);
  // Custom stays open once picked, even when its numbers happen to match a preset
  const [custom, setCustom] = useState(!preset);
  const value = custom || !preset ? "custom" : preset;
  const pick = (v: string) => {
    if (v === "custom") { setCustom(true); return; }
    setCustom(false);
    set(PRESETS[v as keyof typeof PRESETS]);
  };
  const step = (key: "focusMin" | "breakMin", lim: typeof FOCUS, d: number) => set({ [key]: Math.min(lim.max, Math.max(lim.min, cfg[key] + d * lim.step)) });
  return (
    <>
      <ToggleRow title={copy.focus.breaks} sub={cfg.breaks ? copy.focus.breaksOn : copy.focus.breaksOff} value={cfg.breaks} onChange={(on) => set({ breaks: on })} />
      {cfg.breaks && (
        <SettingRow title={copy.focus.rounds} stack>
          <Segmented label={copy.focus.rounds} value={value} onChange={pick}
            options={[{ id: "25", label: "25 min" }, { id: "50", label: "50 min" }, { id: "custom", label: copy.focus.custom }]} />
          {value === "custom" && (
            <View style={s.custom}>
              {([["focusMin", copy.focus.roundLen, FOCUS], ["breakMin", copy.focus.shortBreak, BREAK]] as const).map(([key, label, lim]) => (
                <View key={key} style={s.line}>
                  <Text style={[s.label, { color: c.ink }]}>{label}</Text>
                  <Stepper label={label} value={`${cfg[key]} min`} valueWidth={64}
                    onMinus={() => step(key, lim, -1)} onPlus={() => step(key, lim, 1)} canMinus={cfg[key] > lim.min} canPlus={cfg[key] < lim.max} />
                </View>
              ))}
            </View>
          )}
        </SettingRow>
      )}
      <Text style={[s.note, { color: c.ink3 }]}>{cfg.breaks ? `${copy.focus.longFixed} ${copy.focus.note}` : copy.focus.note}</Text>
    </>
  );
}

const s = StyleSheet.create({
  custom: { gap: 10, marginTop: 12 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { flexShrink: 1, fontSize: 15, fontFamily: "PlusJakartaSans_600SemiBold" },
  note: { paddingVertical: 14, fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
});
