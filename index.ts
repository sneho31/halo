/*
  The app's entry: Expo Router runs HALO itself ("main"), and the add sheet that the Quick add widget opens over the
  home screen is a second screen on the same JavaScript ("quickadd", see modules/halo-live QuickAddActivity).
*/
import "expo-router/entry";
import { AppRegistry } from "react-native";
import { QuickAddRoot } from "./src/widgets/QuickAddRoot";

AppRegistry.registerComponent("quickadd", () => QuickAddRoot);
