import { router, useLocalSearchParams } from "expo-router";
import { X } from "lucide-react-native";
import { Pressable, Text } from "react-native";
import * as copy from "../copy";
import { AddForm } from "../ui/AddForm";
import { useTheme } from "../ui/ThemeProvider";
import { TOUCH } from "../ui/theme";

/** The Add sheet. */
export default function Add() {
  const { c } = useTheme();
  const { voice, prefill } = useLocalSearchParams<{ voice?: string; prefill?: string }>();
  return (
    <AddForm prefill={prefill} voice={!!voice} onDone={() => router.back()} header={
      <>
        <Text accessibilityRole="header" style={{ flex: 1, color: c.ink, fontSize: 22, lineHeight: 28, fontFamily: "PlusJakartaSans_800ExtraBold" }}>{copy.add.title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ width: TOUCH, height: TOUCH, marginRight: -10, alignItems: "center", justifyContent: "center" }}><X size={22} color={c.ink2} /></Pressable>
      </>
    } />
  );
}
