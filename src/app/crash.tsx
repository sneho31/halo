import { Redirect } from "expo-router";
import { DEMO_TOOLS } from "../state/demo";

/** Demo tools only: a screen that fails on purpose, to show the error screen (Blueprint 5.7). Production builds go to Today. */
export default function Crash() {
  if (!DEMO_TOOLS) return <Redirect href="/" />;
  throw new Error("Test error from demo tools");
}
