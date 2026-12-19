import { Redirect } from "expo-router";
import { usePlan } from "../state/store";

export default function Index() {
  const done = usePlan((s) => s.welcome === "done");
  return <Redirect href={done ? "/today" : "/welcome"} />;
}
