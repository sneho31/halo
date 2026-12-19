import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { usePlan } from "../state/store";
import { paletteFor, type Mode, type Palette, type ThemeKey } from "./theme";

interface ThemeValue {
  mode: Mode;
  /** the colour theme (Pitch black looks the same in all of them) */
  theme: ThemeKey;
  c: Palette;
  /** null = follow the phone's light/dark setting */
  setMode: (m: Mode | null) => void;
}

const Ctx = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  // the chosen mode is saved with the user's preferences, so it survives a restart
  const chosen = usePlan((st) => st.prefs.mode) || null;
  const setMode = (m: Mode | null) => usePlan.getState().setPref("mode", m);
  const theme = usePlan((st) => st.prefs.theme);
  const mode: Mode = chosen ?? (system === "dark" ? "dark" : "light");
  const value = useMemo(() => ({ mode, theme, c: paletteFor(theme, mode), setMode }), [mode, theme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme must be used inside <ThemeProvider>");
  return v;
}
