import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import * as copy from "../../copy";
import { Halo } from "../../mascot/Halo";
import type { Character } from "../../mascot/types";
import { usePlan } from "../../state/store";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";
import { radius, THEME_KEYS, THEMES, TOUCH, type ThemeKey } from "../theme";

/*
  You → Look and feel: which mascot draws HALO, and the colour theme. Laid out as the prototype's Appearance card
  (character tiles, then theme tiles with a split swatch: the header colour and the button colour).
*/

const CHARACTERS: Character[] = ["halo", "hood"];

export function MascotPicker() {
  const { c } = useTheme();
  const character = usePlan((x) => x.prefs.character);
  const { setPref } = usePlan.getState();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.you.mascot} style={s.chars}>
      {CHARACTERS.map((k) => {
        const on = character === k;
        return (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={copy.you.mascotName[k]}
            onPress={() => { if (on) return; feel("light"); setPref("character", k); }}
            style={({ pressed }) => [s.char, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : c.surface }, pressed && { opacity: 0.7 }]}>
            <Halo kind={k} state="hello" size={52} label={copy.you.mascotName[k]} />
            <Text style={[s.charName, { color: on ? c.onPrimarySoft : c.ink }]}>{copy.you.mascotName[k]}</Text>
            <Text style={[s.charSub, { color: on ? c.onPrimarySoft : c.ink2 }]}>{copy.you.mascotSub[k]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A round swatch cut corner to corner: the theme's header colour, then its button colour. */
function Swatch({ a, b }: { a: string; b: string }) {
  return (
    <Svg width={30} height={30} viewBox="0 0 30 30">
      <Path d="M24.9 5.1 A14 14 0 0 0 5.1 24.9 Z" fill={a} />
      <Path d="M24.9 5.1 A14 14 0 0 1 5.1 24.9 Z" fill={b} />
      <Circle cx={15} cy={15} r={14} fill="none" stroke="rgba(0,0,0,0.12)" strokeWidth={1} />
    </Svg>
  );
}

export function ThemePicker() {
  const { c, mode, theme } = useTheme();
  const { setPref } = usePlan.getState();
  // Pitch black looks the same in every theme, so its swatches show the dark version
  const shown = mode === "light" ? "light" : "dark";
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={copy.you.theme} style={s.themes}>
      {THEME_KEYS.map((k: ThemeKey) => {
        const on = theme === k;
        const t = THEMES[k][shown];
        return (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={THEMES[k].name}
            onPress={() => { if (on) return; feel("light"); setPref("theme", k); }}
            style={({ pressed }) => [s.theme, { borderColor: on ? c.primary : c.line, backgroundColor: c.surface }, pressed && { opacity: 0.7 }]}>
            <Swatch a={t.heroA} b={t.primary} />
            <Text numberOfLines={1} style={[s.themeName, { color: on ? c.ink : c.ink2 }]}>{THEMES[k].name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  chars: { flexDirection: "row", gap: 10 },
  char: { flex: 1, alignItems: "center", gap: 2, paddingTop: 12, paddingBottom: 12, paddingHorizontal: 6, borderRadius: radius.md, borderWidth: 1.5 },
  charName: { marginTop: 6, fontSize: 14.5, lineHeight: 19, fontFamily: "PlusJakartaSans_700Bold" },
  charSub: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium", textAlign: "center" },
  themes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  theme: { flexBasis: "30%", flexGrow: 1, minHeight: TOUCH + 28, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 4, borderRadius: radius.md, borderWidth: 1.5 },
  themeName: { fontSize: 12.5, lineHeight: 16, fontFamily: "PlusJakartaSans_700Bold" },
});
