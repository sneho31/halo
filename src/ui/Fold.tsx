import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import * as copy from "../copy";
import { feel } from "./feel";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";

/** Details that stay closed until asked for: a line of text to open them, and to close them again. */
export function Fold({ show, headStyle, children }: { show: string; headStyle?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { feel("light"); setOpen(!open); }} style={[s.head, headStyle]}>
        <Text style={[s.txt, { color: c.primaryPress }]}>{open ? copy.fit.hideMoves : show}</Text>
        <Icon size={18} color={c.primaryPress} strokeWidth={2.4} />
      </Pressable>
      {open && children}
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: TOUCH },
  txt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
});
