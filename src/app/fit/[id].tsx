import { router, useLocalSearchParams } from "expo-router";
import { X } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as copy from "../../copy";
import { FitCard } from "../../ui/FitCard";
import { useTheme } from "../../ui/ThemeProvider";
import { TOUCH } from "../../ui/theme";

/** "Make it fit" for a task that is already At risk (3.3, 3.9). */
export default function FitSheet() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={s.head}>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{copy.fit.title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}><X size={22} color={c.ink2} /></Pressable>
        </View>
        <FitCard taskId={id} onChosen={(_opt, now) => { router.back(); if (now) setTimeout(() => router.push("/focus"), 350); }}
          whenFits={<Text style={[s.fits, { color: c.ink2 }]}>{copy.empty.fitsNow}</Text>} />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 24, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  title: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold" },
  fits: { fontSize: 15.5, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium", paddingHorizontal: 4 },
  close: { width: TOUCH, height: TOUCH, marginRight: -10, alignItems: "center", justifyContent: "center" },
});
