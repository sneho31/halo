import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text } from "react-native";
import * as copy from "../../copy";
import { FitCard } from "../../ui/FitCard";
import { Sheet } from "../../ui/Sheet";
import { useTheme } from "../../ui/ThemeProvider";

/** "Make it fit" for a task that is already At risk (3.3, 3.9). */
export default function FitSheet() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Sheet title={copy.fit.title}>
      <FitCard taskId={id} onChosen={(_opt, now) => { router.back(); if (now) setTimeout(() => router.push("/focus"), 350); }}
        whenFits={<Text style={[s.fits, { color: c.ink2 }]}>{copy.empty.fitsNow}</Text>} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  fits: { fontSize: 15, lineHeight: 21, fontFamily: "PlusJakartaSans_500Medium" },
});
