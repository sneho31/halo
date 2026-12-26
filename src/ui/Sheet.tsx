import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetHeader } from "./Header";
import { SHEET } from "./reach";
import { useTheme } from "./ThemeProvider";

/**
 * A sheet about one small thing: only as tall as what is in it, so all of it is near the thumb and the page it is about
 * stays in view. From the height of a tall sheet on, its middle part scrolls. Its screen has `sheetAllowedDetents:
 * "fitToContents"` (app/_layout).
 */
export function Sheet({ title, right, onClose = () => router.back(), foot, children }: { title: string; right?: ReactNode; onClose?: () => void; foot?: ReactNode; children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [is, setIs] = useState({ view: 0, list: 0 });
  return (
    <View testID="sheet" style={{ maxHeight: (height - insets.top) * SHEET, backgroundColor: c.bg }}>
      <View style={s.head}><SheetHeader title={title} right={right} onClose={onClose} /></View>
      <ScrollView style={s.list} contentContainerStyle={s.wrap} onLayout={(e) => { const view = e.nativeEvent.layout.height; setIs((was) => ({ ...was, view })); }} onContentSizeChange={(_, list) => setIs((was) => ({ ...was, list }))}>
        {children}
      </ScrollView>
      {/* a line over the buttons only where the list goes on under them */}
      {foot && <View style={[s.foot, { borderTopColor: is.list > is.view + 1 ? c.line : "transparent" }]}>{foot}</View>}
    </View>
  );
}

const s = StyleSheet.create({
  head: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  list: { flexGrow: 0, flexShrink: 1 },
  wrap: { paddingHorizontal: 20, paddingBottom: 16, gap: 12 },
  foot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1 },
});
