import { Tabs } from "expo-router/tabs";
import { BottomBar } from "../../ui/BottomBar";

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <BottomBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="today" />
      <Tabs.Screen name="week" />
      <Tabs.Screen name="tasks" />
      <Tabs.Screen name="you" />
    </Tabs>
  );
}
