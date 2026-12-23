import { Layers } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SESSION_LEN, sessionRange } from "../engine/planner";
import type { TaskType } from "../engine/types";
import { Stepper } from "./kit";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";
import { typeLabel } from "./today/model";

const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

/**
 * How many sessions a task is split into: Auto (HALO decides) or a number the user picks.
 * The range follows the engine's rules (C5/C6), so every session stays inside its type's length range.
 */
export function SessionCount({ type, effort, asked, value, onChange }: { type: TaskType; effort: number; asked?: number; value?: number; onChange: (n?: number) => void }) {
  const { c } = useTheme();
  const r = sessionRange(type, effort);
  const L = SESSION_LEN[type];
  const n = value ? Math.min(r.hi, Math.max(r.lo, value)) : undefined;
  const shown = n ?? r.auto;
  const each = Math.max(5, Math.round(effort / shown / 5) * 5);
  const only = r.lo === r.hi;
  // the user said 3 h but 4 h is planned: say so, or "5 sessions of 50 min" looks like a mistake
  const extra = asked != null && effort > asked ? ` (${fmtMin(effort)} with margin)` : "";
  const strong = shown === 1 ? `One session of about ${fmtMin(each)}` : n ? `${shown} sessions of about ${fmtMin(each)}` : `About ${shown} sessions of ${fmtMin(each)}`;
  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <View style={s.label}><Layers size={18} color={c.ink3} /><Text style={[s.labelTxt, { color: c.ink }]}>Sessions</Text></View>
        {only ? <Text style={[s.fixed, { color: c.ink2 }]}>{shown} session{shown === 1 ? "" : "s"}</Text> : (
          <View style={s.ctl}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: !n }} onPress={() => onChange(undefined)}
              style={[s.auto, { borderColor: !n ? c.primary : c.lineStrong, backgroundColor: !n ? c.primary : "transparent" }]}>
              <Text style={[s.autoTxt, { color: !n ? c.onPrimary : c.ink2 }]}>Auto</Text>
            </Pressable>
            <Stepper label="Number of sessions" value={shown} dim={!n} canMinus={shown > r.lo} canPlus={shown < r.hi}
              onMinus={() => onChange(shown - 1)} onPlus={() => onChange(shown + 1)} />
          </View>
        )}
      </View>
      <Text style={[s.hint, { color: c.ink2 }]}>
        {only && shown === 1 ? (
          <>One sitting of about <Text style={{ color: c.ink, fontFamily: "PlusJakartaSans_700Bold" }}>{fmtMin(each)}</Text>. Short tasks are never split.</>
        ) : (
          <>
            <Text style={{ color: c.ink, fontFamily: "PlusJakartaSans_700Bold" }}>{strong}</Text>{extra}
            {n || shown === 1 ? "" : ", spread before the deadline"}. {typeLabel[type]} sessions stay between {L.min} and {L.max} min
            {effort <= 120 && r.hi === 2 ? ", and tasks of 2 h or less get at most 2" : ""}.
          </>
        )}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 60 },
  label: { flexDirection: "row", alignItems: "center", gap: 8 },
  labelTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  fixed: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  ctl: { flexDirection: "row", alignItems: "center", gap: 6 },
  auto: { height: TOUCH - 8, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5 },
  autoTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  hint: { fontSize: 13.5, lineHeight: 19.5, fontFamily: "PlusJakartaSans_500Medium" },
});
