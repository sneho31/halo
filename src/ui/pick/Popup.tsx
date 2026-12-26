import { Keyboard as Keys, type LucideIcon } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as copy from "../../copy";
import { Button } from "../Button";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";
import { radius, TOUCH } from "../theme";

/** The card both pickers stand on: what is asked, the tool, why a choice can't be, and Cancel and OK. The button on the left goes to typing and back. */
export function Popup({ title, typing, toolIcon: Tool, typeLabel, toolLabel, onTyping, problem, ready = true, onOk, onClose, children }: {
  title: string; typing: boolean; toolIcon: LucideIcon; typeLabel: string; toolLabel: string; onTyping: (on: boolean) => void;
  /** its line is always there, so the card keeps its height */ problem?: string | null; ready?: boolean; onOk: () => void; onClose: () => void; children: ReactNode;
}) {
  const { c } = useTheme();
  useEffect(() => { Keyboard.dismiss(); }, []);
  const Icon = typing ? Tool : Keys;
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={s.page}>
        <Pressable accessibilityLabel={copy.pick.cancel} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View accessibilityViewIsModal style={[s.card, { backgroundColor: c.surface }, c.flat && { borderWidth: 1, borderColor: c.line }]}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.inside}>
            <Text accessibilityRole="header" style={[s.title, { color: c.ink2 }]}>{title}</Text>
            {children}
            <Text accessibilityLiveRegion="polite" style={[s.problem, { color: c.onAccentSoft }]}>{problem ?? ""}</Text>
          </ScrollView>
          <View style={s.foot}>
            <Pressable accessibilityRole="button" accessibilityLabel={typing ? toolLabel : typeLabel} onPress={() => { feel("light"); if (typing) Keyboard.dismiss(); onTyping(!typing); }} style={({ pressed }) => [s.icon, pressed && { opacity: 0.6 }]}>
              <Icon size={21} color={c.ink2} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Button kind="ghost" onPress={onClose}>{copy.pick.cancel}</Button>
            <Button waiting={!ready} onPress={onOk} style={s.ok}>{copy.pick.ok}</Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const NO_OUTLINE = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : undefined;

const s = StyleSheet.create({
  page: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 360, maxHeight: "100%", borderRadius: 28, overflow: "hidden" },
  inside: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 6 },
  title: { fontSize: 13.5, lineHeight: 19, paddingHorizontal: 4, fontFamily: "PlusJakartaSans_700Bold" },
  problem: { minHeight: 19, marginTop: 6, paddingHorizontal: 4, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  foot: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 14 },
  icon: { width: TOUCH, height: TOUCH, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  ok: { minWidth: 76 },
});
