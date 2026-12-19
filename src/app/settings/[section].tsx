import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SECTIONS, type SectionId } from "../../ui/settings/Sections";
import { useTheme } from "../../ui/ThemeProvider";
import { space, TOUCH } from "../../ui/theme";

/** One group of settings on its own page, reached from You (the title matches the row that opened it). */
export default function SettingsSection() {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { section } = useLocalSearchParams<{ section: SectionId }>();
  const page = SECTIONS[section] ?? SECTIONS.day;
  const { Body } = page;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      <View style={[s.bar, { paddingTop: insets.top }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.icon}><ArrowLeft size={22} color={c.ink} /></Pressable>
      </View>
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: insets.bottom + 32 }]}>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{page.title}</Text>
        <Body />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 56 },
  icon: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  wrap: { paddingHorizontal: space.screen },
  title: { fontSize: 28, lineHeight: 34, fontFamily: "PlusJakartaSans_800ExtraBold", marginBottom: 14, marginTop: 2 },
});
