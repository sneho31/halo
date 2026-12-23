import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Pill } from "../kit";
import { space, TOUCH } from "../theme";

export interface Choice { label: string; pressed?: boolean; onPress: () => void }

/**
 * One line of quick answers to what HALO asks; it scrolls sideways, out to the edges of the sheet.
 * The line keeps its place when there is nothing to offer, so the button under it never jumps.
 */
export function Answers({ id, choices }: { /** which question these answer: a new one starts at the beginning again */ id: string; choices: Choice[] }) {
  return (
    <View style={s.line}>
      {choices.length > 0 && (
        <Animated.View key={id} entering={FadeIn.duration(140)}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.pills}>
            {choices.map((a) => <Pill key={a.label} pressed={a.pressed} onPress={a.onPress}>{a.label}</Pill>)}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  line: { minHeight: TOUCH, marginTop: 6, marginHorizontal: -space.screen },
  pills: { alignItems: "center", gap: 8, minHeight: TOUCH, paddingHorizontal: space.screen },
});
