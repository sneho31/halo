import { View } from "react-native";
import { useTheme } from "../ui/ThemeProvider";
import { MARK_INK } from "./art";
import { Doodles } from "./Doodles";
import { palFor } from "./pal";
import { Round } from "./Round";
import type { HaloState } from "./types";

/**
 * HALO: round, with a crooked halo. On the teal header (`onHero`) and in the dark modes he is drawn light; on light
 * surfaces dark. `landing` and `start` are for the launch animation (see Round).
 * `says` is his line, where he is small and talks: pen marks pop up beside his head to go with it (see Doodles).
 */
export function Halo({ state = "hello", size = 96, onHero, label = `HALO, ${state}`, landing, start, says }: {
  state?: HaloState; size?: number; onHero?: boolean; label?: string; landing?: boolean; start?: number; says?: string;
}) {
  const { mode, theme } = useTheme();
  const pal = palFor(theme, mode, onHero);
  const him = <Round mood={state} size={size} pal={pal} label={label} landing={landing} start={start} />;
  if (says == null) return him;
  return <View>{him}<Doodles mood={state} says={says} size={size * 0.62} color={pal[MARK_INK[state]]} /></View>;
}
