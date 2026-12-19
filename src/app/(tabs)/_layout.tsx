import { Tabs } from "expo-router/tabs";
import { View } from "react-native";
import { BottomBar } from "../../ui/BottomBar";
import { ChangeDock } from "../../ui/ChangeDock";

export default function TabsLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Tabs tabBar={(props) => <BottomBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="today" />
        <Tabs.Screen name="week" />
        <Tabs.Screen name="tasks" />
        <Tabs.Screen name="you" />
      </Tabs>
      {/* what HALO changed by itself, above the tab bar on every tab */}
      <ChangeDock />
    </View>
  );
}
