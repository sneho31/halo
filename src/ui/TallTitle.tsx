import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Halo } from "../mascot/Halo";
import type { HaloState } from "../mascot/types";
import { startLine } from "./reach";
import { useTheme } from "./ThemeProvider";
import { type } from "./theme";

/** A page and its transition have settled: nothing was opened on it yet. */
const SETTLED = 600;

/** The first sentence, which is said big, and what comes after it: "When do you work or study? I'll plan around it." */
export function inTwo(line: string): [string, string?] {
  const m = /^(.+?[.?!]) (.+)$/.exec(line);
  return m ? [m[1], m[2]] : [line];
}

/**
 * The upper part of a page that asks something: HALO, the question, big and in the middle, and a line about it. It takes
 * the room the page can spare, down to the line where controls start. That is settled once: what opens later makes the
 * page longer at its end, and never moves what is under the finger. The list it stands in needs `flexGrow: 1`.
 */
export function TallTitle({ halo, size = 96, figure, title, sub, above, long, children }: {
  halo?: HaloState; size?: number; /** in his place: a drawing of the page's own */ figure?: ReactNode; title: string; sub?: string;
  /** what is above it on the screen, in dp: the status bar, or where the sheet begins */ above: number;
  /** the page scrolls anyway: its list starts on that line too */ long?: boolean;
  /** more to look at, under the text */ children?: ReactNode;
}) {
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  const [own, setOwn] = useState(0);
  const [room, setRoom] = useState(0);
  const is = useRef(0), most = startLine(height) - above;
  useEffect(() => { const t = setTimeout(() => setRoom(is.current), SETTLED); return () => clearTimeout(t); }, []);
  return (
    <View onLayout={(e) => { is.current = e.nativeEvent.layout.height; }}
      style={[s.top, long ? { minHeight: most } : room ? { minHeight: room } : { flexGrow: 1, maxHeight: Math.max(own, most) }]}>
      <View onLayout={(e) => setOwn(e.nativeEvent.layout.height)} style={s.said}>
        {figure ?? (halo && <Halo state={halo} size={size} />)}
        <Text accessibilityRole="header" textBreakStrategy="balanced" style={[s.title, BALANCED, { color: c.ink }]}>{title}</Text>
        {sub && <Text textBreakStrategy="balanced" style={[s.sub, BALANCED, { color: c.ink2 }]}>{sub}</Text>}
        {children}
      </View>
    </View>
  );
}

/** `textBreakStrategy` for a browser: lines of about the same length, and no word on its own. */
export const BALANCED = Platform.OS === "web" ? ({ textWrap: "balance" } as object) : null;

const s = StyleSheet.create({
  top: { justifyContent: "center" },
  said: { alignItems: "center", gap: 8, paddingVertical: 20 },
  title: { textAlign: "center", ...type.title },
  sub: { textAlign: "center", ...type.body },
});
